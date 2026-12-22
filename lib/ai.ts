import { assertAiAllowed } from './ai-authorize.js'
import { GoogleGenerativeAI } from '@google/generative-ai'
import { randomUUID } from 'crypto'
import type {
  CharacterVisual,
  Dialog,
  DialogLength,
  FilmDraftMode,
  DialogLine,
  DialogSection,
  FilmInventory,
  FilmRefNeeds,
  BirkenbihlWord,
  ChatMessage,
  LineImageBeat,
  SpeakerMood,
  SpeakerPortrait,
  PortraitFraming,
  PortraitGaze,
  VisualBrief,
} from '../shared/types.js'
import { inferDialogLineKind, isRtlLanguage, languageName, needsRomanization } from '../shared/types.js'
import { targetSpeechHint } from '../shared/eleven-voices.js'
import { googleCreditMessageDe } from '../shared/google-credit.js'
import {
  applyPhoneticRows,
  columnPhonetics,
  isPhoneticScript,
  lineNeedsWordPhonetic,
  playWords,
  type PhoneticRow,
} from '../shared/word-glow.js'
import {
  applyContinuityCues,
  deriveFilmInventory,
  mergeLinePropIds,
  normalizeFilmInventory,
  uniqueStable,
} from '../shared/film-inventory.js'
import { titleIsShort, titleWords } from '../shared/film-draft.js'
import { spokenSpeakerName } from '../shared/speakers.js'
import { cueMarksThought, promptMarksThought } from '../shared/thought.js'
import { inferSoundCueDe, orderTeaBeats } from '../shared/film-scene-foley.js'
import {
  applyNativeFirstDraftLine,
  applyNativeFirstDraftSections,
  applyTargetTranslationToLine,
  countFilledTargetSpeech,
  lineHasTargetSpeech,
  lineMissingSourceText,
  lineNeedsNativeFill,
  lineNeedsTargetTranslation,
  mergeTranslatedTargetLines,
  openTargetLineLabel,
  openTargetLinesMessage,
  prepareLinesForTargetTranslation,
  spokenLooksLikeSourceLanguage,
  TARGET_TRANSLATE_CHUNK,
} from '../shared/film-dialog-native.js'
import { linesFromRaw, newLineId } from './ids.js'
import { recordGeminiUsage } from './ai-usage-ledger.js'
import {
  googleErrorStatus,
  googleRetryDelayMs,
  regieBusyDe,
  regieEnvNoteDe,
  regieFallbackDe,
  regieModelProblem,
  REGIE_RETRY_MIN_LEFT_MS,
  REGIE_RETRY_WAITS_MS,
} from '../shared/regie-model.js'
import { speechTextDiffersFromLineText } from '../shared/line-speech.js'
import { CAST_APPEARANCE_GUIDE, IMAGE_ASPECT_RATIO, castIntegrityRules, paintingAppearance, paintingStyleText, PAINT_STYLE_FIRST } from './ken-burns-style.js'
import {
  referenceAnchorForPrompt,
  buildReferenceImagePrompt,
  buildCharacterPortraitPrompt,
  portraitAnchorForPrompt,
  referenceUrlsForScene,
} from './reference-image.js'
import { imagePlanningContext } from '../shared/dialog-image-context.js'
import { MOOD_PROMPT_EN, normalizeSpeakerMood, SPEAKER_MOODS } from './expression-moods.js'
import {
  buildDialogVisualScript,
  beatsForSection,
  beatsToSpeakerPortraits,
} from './visual-script.js'
import type { DialogVisualScript } from '../shared/types.js'
import { geminiImageModelCandidates, isGeminiImageUnavailable } from './gemini-image-model.js'
import { genderFromKnownName } from './speaker-gender.js'
import { dropRepeatedDialogSections } from '../shared/film-storyboard.js'
import {
  catalogForPlanner,
  extractJsonValue,
  parseStillEditPackzettel,
  stillEditPlannerChatJsonOpts,
  stillEditPlannerErrorDe,
  stillEditPlannerMessages,
  STILL_EDIT_PLANNER_INVALID_DE,
  STILL_EDIT_PLANNER_MODEL,
  STILL_EDIT_PLANNER_TIMEOUT_MS,
  type StillEditPackzettel,
  type StillEditPlannerInput,
} from '../shared/film-still-pack.js'

const TEXT_MODEL = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash'
const IMAGE_MODEL_CANDIDATES = geminiImageModelCandidates()
const IMAGE_MODEL = IMAGE_MODEL_CANDIDATES[0] ?? 'gemini-3.1-flash-image'

async function googleApiPost(url: string, body: object, timeoutMs = 90_000): Promise<Response> {
  await assertAiAllowed()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    if (res.ok) return res

    const errText = await res.text()
    throw new Error(errText)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Zeitüberschreitung bei der Bildgenerierung (${Math.round(timeoutMs / 1000)} s).`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function getApiKey(): string | null {
  return process.env.GEMINI_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? null
}

function requireGeminiKey(): string {
  const key = getApiKey()
  if (!key) {
    throw new Error(
      'GEMINI_API_KEY ist nicht gesetzt. Bitte in Vercel einen Google AI Studio Key eintragen.',
    )
  }
  return key
}

/** Same model as Dialog (`TEXT_MODEL` / GEMINI_MODEL). Never lite/tts/image. */
function stillEditPlannerModelId(): string {
  const fromEnv = process.env.GEMINI_MODEL?.trim()
  const candidate = fromEnv || STILL_EDIT_PLANNER_MODEL
  if (/tts|image|lite/i.test(candidate)) return STILL_EDIT_PLANNER_MODEL
  return candidate
}

function getTextModel(temperature = 0.7, model = TEXT_MODEL) {
  const genAI = new GoogleGenerativeAI(requireGeminiKey())
  return genAI.getGenerativeModel({
    model,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature,
    },
  })
}

function parseJson<T>(text: string): T {
  const value = extractJsonValue(text)
  if (value !== undefined) return value as T
  throw new Error('JSON der KI war ungültig.')
}

const LENGTH_HINTS: Record<DialogLength, string> = {
  short: '4–6 Zeilen',
  medium: '8–12 Zeilen',
  long: '14–20 Zeilen',
}

function isGeminiModelMissing(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '')
  return /is not found|NOT_FOUND|404 Not Found|UNKNOWN_MODEL|nicht verfügbar/i.test(msg)
}

function geminiErrorMessage(err: unknown, model = TEXT_MODEL): string {
  if (err instanceof Error) {
    if (err.message.includes('API_KEY_INVALID') || err.message.includes('API key')) {
      return 'Ungültiger GEMINI_API_KEY. Bitte in Vercel prüfen und neu deployen.'
    }
    if (isGeminiModelMissing(err)) {
      return `Gemini-Modell „${model}“ ist nicht verfügbar. Setze GEMINI_MODEL auf z. B. gemini-2.5-flash in Vercel und deploye neu.`
    }
    if (
      err.message.includes('FUNCTION_INVOCATION_FAILED') ||
      err.message.includes('FUNCTION_INVOCATION_TIMEOUT')
    ) {
      return 'Die Zielsprache ist auf dem Server abgebrochen. Bitte noch einmal «Zielsprache machen» drücken.'
    }
    return googleCreditMessageDe(err.message) ?? err.message
  }
  return 'KI-Anfrage fehlgeschlagen.'
}

const TEXT_GEN_TIMEOUT_MS = 95_000

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (err) => {
        clearTimeout(timer)
        reject(err)
      },
    )
  })
}

type ChatJsonOpts = {
  temperature?: number
  timeoutMs?: number
  timeoutMessage?: string
  model?: string
}

export async function chatJson<T>(
  system: string,
  user: string,
  opts?: ChatJsonOpts,
): Promise<T> {
  return chatJsonWithImages<T>(system, user, [], opts)
}

export async function chatJsonWithImages<T>(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }> = [],
  opts?: ChatJsonOpts,
): Promise<T> {
  const modelId = opts?.model?.trim() || TEXT_MODEL
  try {
    return await chatJsonRaw<T>(system, user, images, opts)
  } catch (err) {
    throw new Error(geminiErrorMessage(err, modelId))
  }
}

/** Wie chatJsonWithImages, aber mit der Original-Fehlermeldung von Google (für die Regie-Entscheidung). */
async function chatJsonRaw<T>(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }> = [],
  opts?: ChatJsonOpts,
): Promise<T> {
  await assertAiAllowed()
  const modelId = opts?.model?.trim() || TEXT_MODEL
  {
    const model = getTextModel(opts?.temperature ?? 0.7, modelId)
    const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
      { text: `${system}\n\n---\n\n${user}` },
    ]
    for (const img of images) {
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } })
    }
    const result = await withTimeout(
      model.generateContent({
        contents: [{ role: 'user', parts }],
      }),
      opts?.timeoutMs ?? TEXT_GEN_TIMEOUT_MS,
      opts?.timeoutMessage ?? 'Die KI hat zu lange gebraucht. Bitte noch einmal versuchen.',
    )
    recordGeminiUsage(images.length ? 'text-with-images' : 'text', modelId, result.response.usageMetadata)

    const content = result.response.text()
    if (!content) throw new Error('Keine Antwort von der KI erhalten.')
    return parseJson<T>(content)
  }
}

/** Wie chatJsonRaw, aber ohne JSON-Parse — für Teil-Reparatur (Konfig-Chat). */
async function regieContentRaw(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }> = [],
  opts?: ChatJsonOpts,
): Promise<string> {
  await assertAiAllowed()
  const modelId = opts?.model?.trim() || TEXT_MODEL
  const model = getTextModel(opts?.temperature ?? 0.7, modelId)
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [
    { text: `${system}\n\n---\n\n${user}` },
  ]
  for (const img of images) {
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } })
  }
  const result = await withTimeout(
    model.generateContent({
      contents: [{ role: 'user', parts }],
    }),
    opts?.timeoutMs ?? TEXT_GEN_TIMEOUT_MS,
    opts?.timeoutMessage ?? 'Die KI hat zu lange gebraucht. Bitte noch einmal versuchen.',
  )
  recordGeminiUsage(images.length ? 'text-with-images' : 'text', modelId, result.response.usageMetadata)
  const content = result.response.text()
  if (!content) throw new Error('Keine Antwort von der KI erhalten.')
  return content
}

/** Gemini 2.5 Pro ist für neue Nutzer abgeschaltet (Dezember 2026). Fehlt Pro, schreibt Flash (regieJson). */
const REGIE_PRO_DEFAULT = 'gemini-3.1-pro-preview'
const REGIE_MODEL_FROM_ENV = process.env.GEMINI_REGIE_MODEL?.trim() || ''

/** Die Regie denkt gründlich: Pro. Kleine Aufgaben bleiben auf TEXT_MODEL (Flash). */
export const REGIE_MODEL = REGIE_MODEL_FROM_ENV || REGIE_PRO_DEFAULT

/** Steht in Vercel ein anderes Regie-Modell als Pro, sagt die Regie es dazu. */
function regieConfigNoteDe(): string | undefined {
  return REGIE_MODEL_FROM_ENV && !/pro/i.test(REGIE_MODEL_FROM_ENV) ? regieEnvNoteDe(REGIE_MODEL_FROM_ENV) : undefined
}

const sleepMs = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Regie-Anfrage auf Pro; nur wenn Pro am Schlüssel fehlt, dieselbe Frage auf Flash. */
export async function regieJson<T>(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }> = [],
  opts?: Omit<ChatJsonOpts, 'model'>,
): Promise<T> {
  return (await regieJsonWithModel<T>(system, user, images, opts)).value
}

/**
 * Wie regieJson, sagt aber, welches Modell geantwortet hat und warum.
 * - Pro überlastet (429/503 …): kurz warten, noch einmal Pro — solange die Zeit reicht.
 * - Pro fehlt am Schlüssel (404 / kein Kontingent): Flash, mit Grund in `noteDe`.
 * - Sonst (Zeitlimit, ungültige Antwort): Fehler, kein stiller Wechsel.
 */
export async function regieJsonWithModel<T>(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }> = [],
  opts?: Omit<ChatJsonOpts, 'model'>,
): Promise<{ value: T; model: string; noteDe?: string }> {
  const budget = opts?.timeoutMs ?? TEXT_GEN_TIMEOUT_MS
  const started = Date.now()
  const left = () => budget - (Date.now() - started)
  const configNote = regieConfigNoteDe()
  let tries = 0
  let lastStatus: number | undefined
  for (;;) {
    tries += 1
    try {
      const value = await chatJsonRaw<T>(system, user, images, {
        ...opts,
        model: REGIE_MODEL,
        timeoutMs: Math.max(10_000, left()),
      })
      return configNote ? { value, model: REGIE_MODEL, noteDe: configNote } : { value, model: REGIE_MODEL }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err ?? '')
      const problem = regieModelProblem(raw)
      lastStatus = googleErrorStatus(raw)
      console.warn(`[regie] ${REGIE_MODEL} Versuch ${tries}: ${problem} ${raw.slice(0, 300)}`)
      if (problem === 'missing' || problem === 'no-quota') {
        if (REGIE_MODEL === TEXT_MODEL) throw new Error(geminiErrorMessage(err, REGIE_MODEL), { cause: err })
        const noteDe = regieFallbackDe(problem, REGIE_MODEL, TEXT_MODEL, lastStatus)
        const value = await chatJsonWithImages<T>(system, user, images, {
          ...opts,
          model: TEXT_MODEL,
          timeoutMs: Math.max(20_000, left()),
        })
        return { value, model: TEXT_MODEL, noteDe }
      }
      if (problem !== 'busy') throw new Error(geminiErrorMessage(err, REGIE_MODEL), { cause: err })
      const wait = Math.max(
        REGIE_RETRY_WAITS_MS[tries - 1] ?? Number.POSITIVE_INFINITY,
        googleRetryDelayMs(raw) ?? 0,
      )
      if (!Number.isFinite(wait) || left() - wait < REGIE_RETRY_MIN_LEFT_MS) {
        throw new Error(regieBusyDe(REGIE_MODEL, tries, lastStatus), { cause: err })
      }
      await sleepMs(wait)
    }
  }
}

/**
 * Wie regieJsonWithModel, liefert Rohtext statt JSON — selbe Pro/Flash-Logik.
 * Konfig-Chat nutzt das, wenn JSON zweimal scheitert.
 */
export async function regieContentWithModel(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }> = [],
  opts?: Omit<ChatJsonOpts, 'model'>,
): Promise<{ text: string; model: string; noteDe?: string }> {
  const budget = opts?.timeoutMs ?? TEXT_GEN_TIMEOUT_MS
  const started = Date.now()
  const left = () => budget - (Date.now() - started)
  const configNote = regieConfigNoteDe()
  let tries = 0
  let lastStatus: number | undefined
  for (;;) {
    tries += 1
    try {
      const text = await regieContentRaw(system, user, images, {
        ...opts,
        model: REGIE_MODEL,
        timeoutMs: Math.max(10_000, left()),
      })
      return configNote ? { text, model: REGIE_MODEL, noteDe: configNote } : { text, model: REGIE_MODEL }
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err ?? '')
      const problem = regieModelProblem(raw)
      lastStatus = googleErrorStatus(raw)
      console.warn(`[regie-content] ${REGIE_MODEL} Versuch ${tries}: ${problem} ${raw.slice(0, 300)}`)
      if (problem === 'missing' || problem === 'no-quota') {
        if (REGIE_MODEL === TEXT_MODEL) throw new Error(geminiErrorMessage(err, REGIE_MODEL), { cause: err })
        const noteDe = regieFallbackDe(problem, REGIE_MODEL, TEXT_MODEL, lastStatus)
        const text = await regieContentRaw(system, user, images, {
          ...opts,
          model: TEXT_MODEL,
          timeoutMs: Math.max(20_000, left()),
        })
        return { text, model: TEXT_MODEL, noteDe }
      }
      if (problem !== 'busy') throw new Error(geminiErrorMessage(err, REGIE_MODEL), { cause: err })
      const wait = Math.max(
        REGIE_RETRY_WAITS_MS[tries - 1] ?? Number.POSITIVE_INFINITY,
        googleRetryDelayMs(raw) ?? 0,
      )
      if (!Number.isFinite(wait) || left() - wait < REGIE_RETRY_MIN_LEFT_MS) {
        throw new Error(regieBusyDe(REGIE_MODEL, tries, lastStatus), { cause: err })
      }
      await sleepMs(wait)
    }
  }
}

/** Gibt es das Regie-Modell am Schlüssel? Nur Nachschlagen bei Google, kein Text, kostet nichts. */
export async function regieModelHealth(): Promise<{
  model: string
  fromEnv: boolean
  available: boolean | null
  status?: number
  noteDe?: string
}> {
  const key = getApiKey()
  const base = { model: REGIE_MODEL, fromEnv: Boolean(REGIE_MODEL_FROM_ENV), noteDe: regieConfigNoteDe() }
  if (!key) return { ...base, available: null, noteDe: 'Kein GEMINI_API_KEY.' }
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(REGIE_MODEL)}?key=${encodeURIComponent(key)}`,
      { signal: AbortSignal.timeout(8_000) },
    )
    return { ...base, available: res.ok, status: res.status }
  } catch {
    return { ...base, available: null }
  }
}

interface RawDialogResponse {
  title: string
  lines: { speaker: string; text: string }[]
}

const DIALOG_SYSTEM = `Du bist ein Assistent für Sprachlern-Dialoge.
Erstelle natürliche, alltagsnahe Dialoge für Schüler.
Antworte IMMER als JSON mit diesem Schema:
{
  "title": "Kurzer Titel",
  "lines": [
    { "speaker": "Name A", "text": "Satz in der Zielsprache" }
  ]
}
Zwei Sprecher wechseln sich ab. Keine Markdown-Formatierung.`

/**
 * Zweiter Durchgang: klingt das wie echte Muttersprachler im Alltag?
 * Mit Hinweis (`instruction`) korrigiert die KI nach diesem Wunsch, auch Erzähler- und Handlungszeilen.
 */
export async function naturalizeDialogSpeech(
  sections: DialogSection[],
  sourceLanguage: string,
  instruction = '',
): Promise<DialogSection[]> {
  const wish = instruction.trim().slice(0, 1200)
  const spoken = sections.flatMap((section) =>
    section.lines.filter((line) => {
      const kind = inferDialogLineKind(line)
      if (!(line.nativeText || line.text || '').trim()) return false
      return wish ? true : kind !== 'action' && kind !== 'narrator'
    }),
  )
  if (spoken.length < (wish ? 1 : 2)) return sections
  const rules = wish
    ? `Du bist Drehbuch-Autor und überarbeitest diesen Dialog nach dem Wunsch der Lehrperson:
«${wish}»
Ändere nur, was der Wunsch verlangt; alles andere bleibt wörtlich gleich. Gesprochene Zeilen klingen wie echte Muttersprachler im Alltag.
Erzähler- und Handlungszeilen dürfen sich ändern, wenn der Wunsch es verlangt. Keine Zeilen hinzufügen oder löschen, Namen bleiben.
JSON: {"lines":[{"id":"…","text":"…"}]} für jede Zeile, auch wenn sie gleich bleibt.
Sprache: ${languageName(sourceLanguage)}.`
    : `Du hörst Muttersprachler im Alltag. Klingen diese Sätze so?
Kurze Antworten, Füllwörter, Umgangssprache passend zur Situation.
Keine Lehrbuchsätze. Wiederhole nicht, was gerade gesagt wurde.
Namen bleiben. Nur gesprochene Zeilen.
JSON: {"lines":[{"id":"…","text":"…"}]} für jede gesprochene Zeile, auch wenn sie gleich bleibt.
Sprache: ${languageName(sourceLanguage)}.`
  const result = await regieJson<{ lines?: Array<{ id?: string; text?: string }> }>(
    rules,
    JSON.stringify(
      spoken.map((line) => ({
        id: line.id,
        kind: inferDialogLineKind(line),
        speaker: line.speaker,
        text: (line.nativeText || line.text || '').trim(),
      })),
    ),
    [],
    { temperature: 0.7 },
  )
  const byId = new Map(
    (result.lines ?? [])
      .filter((row) => row.id && row.text?.trim())
      .map((row) => [row.id as string, row.text!.trim()]),
  )
  return sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      const next = byId.get(line.id)
      const current = (line.nativeText || line.text || '').trim()
      if (!next || next === current) return line
      const kind = inferDialogLineKind(line)
      if (!wish && (kind === 'action' || kind === 'narrator')) return line
      return {
        ...line,
        nativeText: next,
        text: '',
        birkenbihl: undefined,
        audioUrl: undefined,
        wordTimes: undefined,
      }
    }),
  }))
}

export async function suggestShortFilmTitle(prompt: string): Promise<string> {
  const result = await chatJson<{ title?: string }>(
    'Ein Filmtitel auf Deutsch, 2 bis 5 Wörter, kein ganzer Satz. JSON: {"title":"…"}',
    prompt.trim().slice(0, 2000),
    { temperature: 0.4 },
  )
  const raw = (result.title || '').replace(/[.!?]+$/g, '').trim()
  const words = raw.split(/\s+/).filter(Boolean).slice(0, 5)
  if (words.length >= 2) return words.join(' ')
  const first = prompt
    .split('\n')
    .map((line) => line.trim())
    .find(Boolean)
  const fallback = (first || '').split(/\s+/).filter(Boolean).slice(0, 4)
  if (fallback.length >= 2) return fallback.join(' ')
  return 'Kurzer Film'
}

export async function generateFilmFromPrompt(
  prompt: string,
  targetLanguage: string,
  mode: FilmDraftMode,
  answers?: string,
  sourceLanguage = 'de',
): Promise<{
  title?: string
  sections?: DialogSection[]
  imageDirection?: string
  soundDirection?: string
  speechDirection?: string
  filmInventory?: FilmInventory | null
  questions?: string[]
}> {
  if (mode === 'ask' && !answers?.trim()) {
    const asked = await chatJson<{ questions?: string[] }>(
      `Du bereitest einen Kurzfilm vor. Stelle 4–8 kurze Rückfragen auf Deutsch, damit Handlung, Figuren, Ort, Ton und Sprache klar sind.
Kein Dialog schreiben. JSON: { "questions": ["…"] }
Originalfiguren, kein Petit Nicolas.`,
      prompt.trim(),
    )
    const questions = (asked.questions ?? []).map((q) => q.trim()).filter(Boolean)
    if (!questions.length) {
      throw new Error('Keine Rückfragen bekommen. Bitte den Text etwas genauer schreiben oder «auf gut Glück» wählen.')
    }
    return { questions }
  }

  const modeHint =
    mode === 'embellish'
      ? 'Schmücke gesprochene Dialoge aus, wo es dem Film hilft — aber lass nichts aus dem Prompt weg. So viele Szenen und Zeilen wie der Stoff braucht (auch ein 15-Minuten-Film). Keine künstliche 20-Zeilen-Grenze.'
      : 'Halte dich eng an den Prompt. Erfinde wenig dazu. Lücken nur so weit füllen, dass es spielbar ist. So lang wie der Text hergibt — keine künstliche Kürze, aber nicht extra aufblasen.'

  const extra = answers?.trim()
    ? `\nAntworten des Autors auf Rückfragen:\n${answers.trim()}`
    : ''

  const nativeLang = languageName(sourceLanguage)
  const system = `Du planst einen Kurzfilm als Bilderbuch-Dialog. Beliebig viele Figuren (nicht nur zwei). Originalfiguren, kein Petit Nicolas.
Sprache ALLER gesprochenen Zeilen (kind=speech und kind=narrator): NUR ${nativeLang} (${sourceLanguage}) — die Muttersprache, meist Deutsch. Noch KEINE Zielsprache (${targetLanguage}). Kein Persisch, kein Arabisch, kein Englisch in diesen Zeilen.
Handlung (kind=action) bleibt auf Deutsch — die wird NICHT gesprochen, nicht an TTS schicken.
ALLE Regie auf Deutsch: imageDirection, soundDirection, speechDirection, cueImage, cueSound, cueSpeech, captions.
Lies den Prompt selbst: was Dialog ist, was dazwischen passiert, was Erzähler, was Bild-Regie, was Ton/Sprache.
${modeHint}
JSON:
{
  "title": "2 bis 5 Wörter, kein ganzer Satz",
  "imageDirection": "Ort, Licht, wer wo steht — auf Deutsch",
  "soundDirection": "Geräusche und Musik — auf Deutsch",
  "speechDirection": "laut, flüstern, Tempo — auf Deutsch",
  "filmInventory": {
    "people": [{ "name": "Ramo" }],
    "places": [{ "key": "kitchen", "labelDe": "Küche" }, { "key": "living", "labelDe": "Wohnzimmer" }],
    "props": [{ "id": "blumen-1", "nameDe": "Blumen", "firstSeenLineHint": "Khan bringt Blumen" }, { "id": "kanne-1", "nameDe": "Kanne", "firstSeenLineHint": "Wasser in den Kessel" }]
  },
  "sections": [
    {
      "title": "Szenenname",
      "lines": [
        { "kind": "speech|action|narrator", "speaker": "Name oder Handlung oder Erzähler", "text": "Satz oder was passiert", "thought": false, "cueImage": "was die Kamera ZEIGT", "cueSound": "Wasser läuft / Kessel pfeift / Tee plätschert / Klopfen", "cueSpeech": "optional", "propIds": ["blumen-1"] }
      ]
    }
  ]
}
kind:
- speech = jemand spricht (speaker = Figurenname, text NUR in ${nativeLang})
- narrator = Erzähler erzählt (speaker "Erzähler", text NUR in ${nativeLang}). Die Einladung / Geschichte gehört hierher — in ${nativeLang}.
- action = stilles Zwischenbild, niemand spricht, wird NICHT übersetzt und nur mit Deutsch-Hilfe eingeblendet. Nur kurze Geräusch-Handlung oder Geste auf Deutsch, die nichts Neues erzählt. Beispiel: speaker "Handlung", text "Ramo füllt Wasser in den Kessel.", cueImage "EIN Ramo füllt denselben Kessel an der Spüle, Kamera auf Augenhöhe eines Stehenden, Kessel und Hahn in Arbeitshöhe, nicht die Füsse, Kessel noch nicht auf dem Herd", cueSound "Wasser läuft in den Kessel"
Niemals die Geschichte als kind=action schreiben — sonst erzählt der Erzähler nichts.
VOLLSTÄNDIG — die Zuschauer hören nur speech und narrator:
- Was man zum Verstehen braucht, ist gesprochen: wer was findet, kauft, auspackt, überreicht, wie die Stimmung kippt, wer erleichtert ist, wo man jetzt ist. Das sagt der Erzähler (kind=narrator) oder eine Figur, nicht kind=action.
- Jede wörtliche Rede und jeder Gedanke aus dem Prompt (nach Doppelpunkt, in Anführungszeichen, «sagt», «denkt», «flüstert», «betet») wird eine eigene Zeile — auch kurze wie «Jaja», «Wow», «Toll, danke». Inhalt behalten, nur im Ton anpassen.
- Gesten aus dem Prompt (umarmen, nicken, lächeln) gehören in eine Zeile: Erzähler oder Handlung.
- Jede Antwort antwortet auf eine Zeile, die es wirklich gibt. Kein «Er hat recht», «Ja, wirklich!» oder «Genau!» auf etwas, das niemand gesagt hat.
- Sprechen alle zusammen: speaker «Alle zusammen».
- Denkt jemand nur (denkt, in Gedanken, sagt sich, ohne es auszusprechen): thought true, speaker bleibt die Person, cueSpeech «in Gedanken». Nicht laut gesagt.
- Prüfe am Schluss Satz für Satz im Prompt, ob er im Film vorkommt. Fehlt etwas, füge die Zeile ein.
Niemals deutsche Handlungsnotizen (bereitet Tee vor, füllt Wasser, trägt die Kanne) als kind=narrator oder kind=speech — die bleiben still. Tee-Zubereitung ist Handlung, nicht Erzähler.
Bei Handlung cueSound immer konkret, und jede Geräusch-Handlung ist eine EIGENE Zeile (nicht auffüllen + pfeifen + eingießen in einem Satz):
Dieselbe Kanne und derselbe Herd in ALLEN Küchenzeilen (nicht mal Gasherd, mal Induktion; nicht jede Zeile eine neue Kanne).
Reihenfolge beim Tee (nicht umdrehen):
1. Wasser in den Kessel an der Spüle — Kessel ist noch NICHT auf dem Herd. cueImage "EIN Ramo füllt denselben Kessel an der Spüle, Kamera auf Augenhöhe eines Stehenden, Kessel in Arbeitshöhe, nicht die Füsse", cueSound "Wasser läuft in den Kessel"
2. denselben vollen Kessel auf denselben Herd setzen — cueImage auf Augenhöhe am Herd, nicht die Füsse
3. Kessel pfeift: cueImage "derselbe Teekessel mit Dampf auf demselben Herd, Kamera auf Augenhöhe", cueSound "Der Teekessel pfeift"
4. Tee eingießen: cueImage "Einschenken aus derselben Kanne, Arbeitshöhe, nicht die Füsse", cueSound "Tee plätschert in die Kanne"
Niemals den leeren Kessel auf den Herd stellen, bevor Wasser drin ist.
- Klopfen: cueImage "Die Wohnungstür von innen, Schloss und Klinke auf Türhöhe (etwa 1–1,2 m), Kamera auf Augenhöhe eines stehenden Erwachsenen, nicht den Boden und nicht nur Füsse", cueSound "Klopfen an der Tür"
Erzähler (kind=narrator, speaker "Erzähler") wird gesprochen IN ${nativeLang} — niemals kind=action. Handlung bleibt still, aber cueSound wird als Geräusch abgespielt. Zielsprache kommt erst später, nicht in diesem Entwurf.
Zwischen den gesprochenen Sätzen Handlung einfügen, wenn die Geschichte das hergibt.
cueImage sagt der Kamera wohin sie zeigt (Gesicht wer spricht, Tür auf Augenhöhe, Tee in Arbeitshöhe), niemals «ganzer Raum» bei jeder Zeile, niemals Kamerahöhe am Boden.
INVENTAR und KONTINUITÄT:
- Lies die Geschichte und suche JEDE wiederkehrende Figur, jeden Ort, JEDE Sache die später wieder vorkommt. Keine feste Liste (nicht nur Kanne/Tablett).
- filmInventory listet jede Figur, jeden Ort, jede wiederkehrende Requisite EINMAL, mit einer id aus der Geschichte (blumen-1, mantel-1, zeitung-1, kanne-1 — was der Stoff hergibt).
- Dieselbe Sache behält dieselbe id in ALLEN Szenen.
- Wenn Khan Blumen mitbringt und sie später auf dem Tisch stehen — dieselben Blumen. Gleiche Regel für jedes Requisit (Mantel, Zeitung, Teekanne, Tablett, Prospekt, …).
- Jede Zeile, in der der Gegenstand sichtbar ist, setzt propIds auf genau diese ids.
- Wenn ein Gegenstand schon vorkam, cueImage MUSS den englischen Satz enthalten: SAME <object> as earlier — z.B. SAME flowers as earlier, SAME kettle as earlier, SAME coat as earlier.
- Beispiel Tee: Wenn Ramo Kanne und Tablett aus der Küche ins Wohnzimmer bringt: dieselben ids, SAME kettle/tray as earlier. Das ist dieselbe Regel wie bei den Blumen, nicht eine Extra-Tee-Logik.
Die Szenen entstehen HIER im Dialog, nicht später auf dem Bild-Board.
Teile den Prompt in Szenen, wo Ort, Zeit oder Handlung wechselt.
Küche und Wohnzimmer sind zwei Szenen (nicht ein Bild mit Herd und Sitzkissen).
Jede Szene hat eigenen Verlauf (Handlung + Dialog), nicht denselben Text wie zuvor.
Niemals den Dialog der vorigen Szene kopieren. Szenen ohne neuen Inhalt weglassen.
Wenn die Handlung nach der ersten Szene fertig ist, nur eine Szene anlegen.
Figuren mit klaren Namen. Länge unbegrenzt — so viel wie die Geschichte braucht.`

  const result = await regieJson<{
    title: string
    imageDirection?: string
    soundDirection?: string
    speechDirection?: string
    filmInventory?: FilmInventory
    sections: Array<{
      title: string
      lines: Array<{
        speaker: string
        kind?: 'speech' | 'action' | 'narrator'
        text: string
        cueImage?: string
        cueSound?: string
        cueSpeech?: string
        thought?: boolean
        propIds?: string[]
      }>
    }>
  }>(system, `${prompt.trim()}${extra}`, [], { temperature: 0.7 })

  const aiInventory = normalizeFilmInventory(result.filmInventory)

  const sections: DialogSection[] = dropRepeatedDialogSections(
    (result.sections ?? []).map((sec) => ({
      id: randomUUID(),
      title: sec.title?.trim() || 'Szene',
      lines: (sec.lines ?? [])
        .map((l) => {
          const kind = inferDialogLineKind({
            kind: l.kind,
            speaker: l.speaker ?? '',
            text: l.text ?? '',
            cueImage: l.cueImage,
          })
          const speaker =
            spokenSpeakerName({
              kind,
              speaker: l.speaker ?? '',
              text: l.text ?? '',
              cueImage: l.cueImage,
            }) || (kind === 'action' ? 'Handlung' : 'Sprecher')
          const text = l.text?.trim() || (kind === 'action' ? l.cueImage?.trim() || '' : '')
          const cueImage = l.cueImage?.trim() || ''
          const propIds = mergeLinePropIds(
            {
              text,
              cueImage,
              propIds: l.propIds,
            },
            aiInventory,
          )
          const thought =
            kind === 'speech' &&
            (l.thought === true ||
              promptMarksThought(prompt, speaker, text) ||
              cueMarksThought({ cueSpeech: l.cueSpeech, text, nativeText: text }))
          return {
            id: newLineId(),
            kind,
            speaker,
            text,
            ...(thought ? { thought: true } : {}),
            cueImage: cueImage || undefined,
            cueSound:
              kind === 'action'
                ? inferSoundCueDe(l.text ?? '', l.cueSound) || undefined
                : l.cueSound?.trim() || undefined,
            cueSpeech:
              thought && !(l.cueSpeech || '').trim()
                ? 'in Gedanken'
                : l.cueSpeech?.trim() || undefined,
            propIds: propIds.length ? propIds : undefined,
          }
        })
        .filter((l) => l.text),
    }))
    .map((sec) => ({
      ...sec,
      lines: orderTeaBeats(sec.lines, (line) => `${line.text} ${line.cueImage || ''} ${line.cueSound || ''}`),
    })),
  )

  if (!sections.length || sections.every((s) => s.lines.length === 0)) {
    throw new Error('Die KI hat keinen Dialog geliefert. Bitte den Prompt etwas genauer schreiben.')
  }

  const filmInventory = deriveFilmInventory({
    sections,
    filmInventory: aiInventory,
  })
  const withContinuity = applyContinuityCues(sections, filmInventory)
  const nativeFirst = await naturalizeDialogSpeech(
    applyNativeFirstDraftSections(withContinuity),
    sourceLanguage,
  )

  let title = result.title?.trim() || ''
  if (!titleIsShort(title)) {
    try {
      title = await suggestShortFilmTitle(prompt)
    } catch {
      const words = titleWords(title).slice(0, 5)
      title = words.length >= 2 ? words.join(' ') : 'Kurzer Film'
    }
  }

  return {
    title,
    sections: nativeFirst,
    imageDirection: result.imageDirection?.trim(),
    soundDirection: result.soundDirection?.trim(),
    speechDirection: result.speechDirection?.trim(),
    filmInventory,
  }
}

function logStillEditPlannerCause(cause: unknown, model: string) {
  const raw = cause instanceof Error ? cause.message : String(cause ?? '')
  console.error('[still-edit-packzettel]', model, raw)
}

async function requestStillEditPackzettel(
  system: string,
  user: string,
  timeoutMs: number,
  model = stillEditPlannerModelId(),
): Promise<StillEditPackzettel> {
  const raw = await chatJson<unknown>(system, user, stillEditPlannerChatJsonOpts(model, timeoutMs))
  return parseStillEditPackzettel(raw)
}

/** Optional short Packzettel — same chatJson as Dialog. Caller must not hard-gate painting. */
export async function planStillEditPackzettel(
  input: StillEditPlannerInput,
): Promise<StillEditPackzettel> {
  const catalog = catalogForPlanner(input.catalog)
  const planned: StillEditPlannerInput = { ...input, catalog }
  const { system, user } = stillEditPlannerMessages(planned)
  const model = stillEditPlannerModelId()
  try {
    const pack = await requestStillEditPackzettel(
      system,
      user,
      STILL_EDIT_PLANNER_TIMEOUT_MS,
      model,
    )
    if (pack.imageIds.length === 0 && catalog.length > 0) {
      throw new Error(STILL_EDIT_PLANNER_INVALID_DE)
    }
    return pack
  } catch (err) {
    logStillEditPlannerCause(err, model)
    throw new Error(stillEditPlannerErrorDe(err))
  }
}

/** Zweite KI: nur JSON, kein Bild. Welche Vorlagen braucht jedes Standbild? */
export async function planFilmPanelRefNeeds(opts: {
  inventory: FilmInventory
  panels: Array<{
    id: string
    caption: string
    imageCue: string
    settingHint: string
    shot?: string
    people: string[]
    propIds?: string[]
  }>
}): Promise<Record<string, FilmRefNeeds>> {
  const inventory = normalizeFilmInventory(opts.inventory) || opts.inventory
  const raw = await chatJson<{
    panels?: Array<{
      id?: string
      people?: string[]
      places?: string[]
      propIds?: string[]
    }>
  }>(
    `Du prüfst Vorlagen für Standbilder. Du malst NICHT. Nur JSON.
Inventar der Geschichte — nur diese Namen/Ids verwenden:
${JSON.stringify(inventory)}
Für JEDES Bild: welche Personen, Orte, Requisiten aus dem Inventar müssen als Foto mit?
Regel Requisite: wenn propId schon in einem früheren Bild vorkam, dieses Bild braucht dieselbe id. Wenn Khan Blumen mitbringt und sie später auf dem Tisch stehen — blumen-1 bleibt blumen-1. Gleiche Regel für jedes Requisit (Kanne, Tablett, Mantel, Zeitung).
Nicht raten: ein Wohnzimmer-Weit ohne den Gegenstand ist NICHT das Requisiten-Foto.
JSON:
{ "panels": [ { "id": "panel-id", "people": ["Khan"], "places": ["living"], "propIds": ["blumen-1"] } ] }`,
    opts.panels
      .map((p, i) => {
        const props = (p.propIds ?? []).join(', ') || '—'
        const people = p.people.join(', ') || '—'
        return `${i + 1}. id=${p.id} shot=${p.shot || 'wide'} ort=${p.settingHint || '—'} leute=${people} propIds=${props}\n   caption: ${p.caption}\n   cue: ${p.imageCue}`
      })
      .join('\n'),
    { temperature: 0.2 },
  )
  const byId: Record<string, FilmRefNeeds> = {}
  for (const row of raw.panels ?? []) {
    const id = (row.id || '').trim()
    if (!id) continue
    byId[id] = {
      people: (row.people ?? []).map((n) => n.trim()).filter(Boolean),
      places: uniqueStable(row.places ?? []),
      propIds: uniqueStable(row.propIds ?? []),
    }
  }
  return byId
}

/** Echten Dialog für eine spätere Film-Szene — nicht den Text von Szene 1 kopieren. */
export async function generateFilmSceneDialog(opts: {
  sourceLanguage?: string
  targetLanguage: string
  sceneTitle: string
  sceneNote?: string
  filmPrompt?: string
  imageDirection?: string
  earlier: Array<{ title: string; lines: Array<{ speaker: string; text: string }> }>
  speakers: string[]
}): Promise<
  Array<{
    speaker: string
    text: string
    cueImage?: string
    cueSound?: string
    kind?: 'speech' | 'action' | 'narrator'
  }>
> {
  const earlierBlock = opts.earlier
    .map((scene) => {
      const lines = scene.lines.map((l) => `- ${l.speaker}: ${l.text}`).join('\n')
      return `Schon gespielt — «${scene.title}»:\n${lines || '(kein Dialog)'}`
    })
    .join('\n\n')
  const names = opts.speakers.filter(Boolean).join(', ') || 'die Figuren aus dem Prompt'
  const result = await chatJson<{
    lines?: Array<{
      speaker?: string
      text?: string
      cueImage?: string
      cueSound?: string
      kind?: 'speech' | 'action' | 'narrator'
    }>
  }>(
    `Du schreibst die NÄCHSTE Szene eines Sprachlern-Films (Dialog plus Handlung dazwischen).
Gesprochene Zeilen (kind=speech/narrator): ${languageName(opts.sourceLanguage || 'de')} (${opts.sourceLanguage || 'de'}) — Muttersprache, noch KEINE Zielsprache (${opts.targetLanguage}).
ALLE Regie (cueImage, cueSound) auf Deutsch.
kind=action auf Deutsch, wird nicht gesprochen (Tee, Klopfen, Tür) — cueSound ist das Geräusch.
kind=narrator (speaker Erzähler) wird gesprochen — niemals kind=action für den Erzähler.
Jede Geräusch-Handlung eigene Zeile, Tee in dieser Reihenfolge: Wasser in den Kessel an der Spüle (noch nicht auf dem Herd) / denselben Kessel auf denselben Herd / Kessel pfeift / Tee plätschert. Dieselbe Kanne, derselbe Herd (nicht mal Gas, mal Induktion).
Dieselben Figuren (${names}), neue Sätze. Die Geschichte geht weiter.
Niemals den vorigen Dialog wörtlich oder fast wörtlich wiederholen.
Originalfiguren, kein Petit Nicolas.
6–14 kurze Zeilen, wechselnde Sprecher, Handlung wo die Kamera ein Detail braucht.
JSON: { "lines": [ { "kind": "speech|action|narrator", "speaker": "Name oder Handlung oder Erzähler", "text": "Satz", "cueImage": "was die Kamera zeigt", "cueSound": "Wasser läuft / Kessel pfeift / Tee plätschert / Klopfen" } ] }`,
    [
      opts.filmPrompt ? `Film-Prompt:\n${opts.filmPrompt.trim()}` : '',
      opts.imageDirection ? `Bild-Regie: ${opts.imageDirection}` : '',
      `Diese Szene: «${opts.sceneTitle}»`,
      opts.sceneNote ? `Szenennotiz: ${opts.sceneNote}` : '',
      earlierBlock,
      'Schreibe nur den neuen Dialog dieser Szene.',
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
  const lines = (result.lines ?? [])
    .map((l) => {
      const kind = inferDialogLineKind({
        kind: l.kind,
        speaker: l.speaker ?? '',
        text: l.text ?? '',
        cueImage: l.cueImage,
      })
      return {
        kind,
        speaker:
          spokenSpeakerName({
            kind,
            speaker: l.speaker ?? '',
            text: l.text ?? '',
            cueImage: l.cueImage,
          }) || (kind === 'action' ? 'Handlung' : 'Sprecher'),
        text: (l.text ?? '').trim(),
        cueImage: (l.cueImage ?? '').trim() || undefined,
        cueSound:
          kind === 'action'
            ? inferSoundCueDe(l.text ?? '', l.cueSound) || undefined
            : (l.cueSound ?? '').trim() || undefined,
      }
    })
    .filter((l) => l.text)
  const ordered = orderTeaBeats(
    lines,
    (line) => `${line.text} ${line.cueImage || ''} ${line.cueSound || ''}`,
  )
  if (ordered.length === 0) {
    throw new Error('Die KI hat für diese Szene keinen Dialog geliefert.')
  }
  const earlierFp = new Set(
    opts.earlier.flatMap((s) => s.lines.map((l) => `${l.speaker.trim()}\t${l.text.trim()}`)),
  )
  const unique = ordered.filter((l) => !earlierFp.has(`${l.speaker}\t${l.text}`))
  if (unique.length < 2) {
    throw new Error('Die KI hat denselben Dialog wie zuvor geliefert. Bitte noch einmal versuchen.')
  }
  return unique
}

export async function generateDialogFromTopic(
  topic: string,
  targetLanguage: string,
  length: DialogLength,
): Promise<{ title: string; sections: DialogSection[] }> {
  const result = await chatJson<RawDialogResponse>(
    DIALOG_SYSTEM,
    `Erstelle einen Dialog auf ${targetLanguage} zum Thema „${topic}".
Länge: ${LENGTH_HINTS[length]}.`,
  )

  return {
    title: result.title,
    sections: [
      {
        id: randomUUID(),
        title: 'Hauptteil',
        lines: linesFromRaw(result.lines),
      },
    ],
  }
}

export async function generateDialogFromSentences(
  sentences: string[],
  targetLanguage: string,
  length: DialogLength,
): Promise<{ title: string; sections: DialogSection[] }> {
  const result = await chatJson<RawDialogResponse>(
    DIALOG_SYSTEM,
    `Forme diese diktierten Sätze zu einem flüssigen Dialog auf ${targetLanguage}:
${sentences.map((s, i) => `${i + 1}. ${s}`).join('\n')}

Ziel-Länge: ${LENGTH_HINTS[length]}. Ergänze bei Bedarf passende Antworten.`,
  )

  return {
    title: result.title,
    sections: [
      {
        id: randomUUID(),
        title: 'Hauptteil',
        lines: linesFromRaw(result.lines),
      },
    ],
  }
}

export async function chatForDialog(
  messages: ChatMessage[],
  targetLanguage: string,
  length: DialogLength,
): Promise<{ reply: string; dialog?: { title: string; sections: DialogSection[] } }> {
  await assertAiAllowed()
  const genAI = new GoogleGenerativeAI(requireGeminiKey())
  const model = genAI.getGenerativeModel({
    model: TEXT_MODEL,
    systemInstruction: `${DIALOG_SYSTEM}

Du führst ein Gespräch mit dem Nutzer, um einen Dialog zu planen.
Sprache des Dialogs: ${targetLanguage}. Ziel-Länge: ${LENGTH_HINTS[length]}.

Wenn genug Informationen vorliegen, liefere im JSON-Feld dialog den fertigen Dialog.

Antwortformat als JSON:
{
  "reply": "Deine Nachricht an den Nutzer",
  "dialog": null oder { "title": "...", "lines": [...] }
}`,
    generationConfig: {
      responseMimeType: 'application/json',
      temperature: 0.7,
    },
  })

  const history = messages.slice(0, -1).map((m) => ({
    role: m.role === 'user' ? ('user' as const) : ('model' as const),
    parts: [{ text: m.content }],
  }))

  const chat = model.startChat({ history })
  const last = messages[messages.length - 1]
  const result = await chat.sendMessage(last?.content ?? '')
  recordGeminiUsage('chat', TEXT_MODEL, result.response.usageMetadata)
  const content = result.response.text()
  if (!content) throw new Error('Keine Antwort von der KI erhalten.')

  const parsed = parseJson<{
    reply: string
    dialog?: RawDialogResponse | null
  }>(content)

  let dialog: { title: string; sections: DialogSection[] } | undefined
  if (parsed.dialog?.lines?.length) {
    dialog = {
      title: parsed.dialog.title,
      sections: [
        {
          id: randomUUID(),
          title: 'Hauptteil',
          lines: linesFromRaw(parsed.dialog.lines),
        },
      ],
    }
  }

  return { reply: parsed.reply.replace('[FERTIG]', '').trim(), dialog }
}

const TRANSLATE_CHUNK = TARGET_TRANSLATE_CHUNK

function jsonLineRows<T>(result: { lines?: T[] } | T[] | null | undefined): T[] {
  if (Array.isArray(result)) {
    // Manchmal kommt [{ "lines": [...] }] statt { "lines": [...] }.
    const only = result.length === 1 ? (result[0] as { lines?: unknown } | undefined) : undefined
    if (only && Array.isArray(only.lines)) return only.lines as T[]
    return result
  }
  if (result && Array.isArray(result.lines)) return result.lines
  return []
}

export async function translateDialog(
  lines: DialogLine[],
  targetLanguage: string,
  sourceLanguage = 'de',
): Promise<DialogLine[]> {
  const targetName = languageName(targetLanguage)
  const sourceName = languageName(sourceLanguage)
  const out: DialogLine[] = []
  for (let i = 0; i < lines.length; i += TRANSLATE_CHUNK) {
    const chunk = lines.slice(i, i + TRANSLATE_CHUNK)
    const payload = chunk.map((l) => ({
      speaker: l.speaker,
      text: (l.nativeText || l.text || '').trim(),
    }))
    const result = await chatJson<{ lines?: { speaker: string; text: string }[] }>(
      `Du übersetzt gesprochene Dialogzeilen von der Ursprungssprache ${sourceName} (${sourceLanguage}) ins ${targetName} (Code: ${targetLanguage}).
Feld "text" jedes Eintrags ist die Ursprungssprache — noch NICHT die Zielsprache.
Schreibe in "text" NUR die Übersetzung auf ${targetName}. Nicht in ${sourceName} stehen lassen. Hallo, Ja und Auslassungspunkte werden mitübersetzt, die drei Punkte dürfen bleiben. Kein Birkenbihl, keine Lautschrift, keine Umschrift.
${targetSpeechHint(targetLanguage)}
Sprecher-Namen bleiben in lateinischer Schrift (Ramo, Khan, Ubai, Schöme).
Gleiche Anzahl Zeilen. JSON: { "lines": [{ "speaker": "...", "text": "Satz auf ${targetName}" }] }`,
      JSON.stringify(payload),
      { temperature: 0.2 },
    )
    const rows = jsonLineRows(result)
    if (rows.length === 0) {
      throw new Error(
        `Die KI hat keine ${targetName}-Zeilen geliefert. Bitte noch einmal «Zielsprache machen» drücken.`,
      )
    }
    chunk.forEach((line, j) => {
      out.push({
        ...line,
        speaker: rows[j]?.speaker || line.speaker,
        text: rows[j]?.text?.trim() || '',
      })
    })
  }
  return out
}

/** Deutsch (Muttersprache) ändern → Zielsprache nachziehen, falls sie schon da ist. */
export async function rewriteLineFromNative(
  line: DialogLine,
  nativeText: string,
  targetLanguage: string,
  nativeLanguage: string,
): Promise<DialogLine> {
  const trimmed = nativeText.trim()
  if (!trimmed) throw new Error('Deutscher Text fehlt.')
  if (!lineHasTargetSpeech(line)) {
    return applyNativeFirstDraftLine({
      ...line,
      nativeText: trimmed,
      text: trimmed,
      audioUrl: undefined,
    })
  }
  const translated = await translateDialog(
    [{ ...line, nativeText: trimmed, text: trimmed }],
    targetLanguage,
    nativeLanguage,
  )
  const withText = applyTargetTranslationToLine(
    { ...line, nativeText: trimmed },
    translated[0]?.text?.trim() || line.text,
  )
  const withBi = await applyBirkenbihl([withText], nativeLanguage, targetLanguage)
  const next = withBi[0] ?? withText
  return { ...next, nativeText: trimmed, cueImage: line.cueImage, cueSound: line.cueSound, cueSpeech: line.cueSpeech }
}

export type TranslateNativeOpts = {
  /** Nur so viele noch fehlende Zeilen — Rest bleibt für die nächste Runde. */
  maxLines?: number
  /** Zielsprache speichern, Birkenbihl danach in einem zweiten Schritt. */
  skipBirkenbihl?: boolean
}

/** Muttersprache → Zielsprache + Birkenbihl/Lautschrift. Regie und Bilder bleiben. */
export async function translateNativeDialogToTarget(
  lines: DialogLine[],
  targetLanguage: string,
  nativeLanguage: string,
  includeRomanization = true,
  opts?: TranslateNativeOpts,
): Promise<DialogLine[]> {
  const prepared = prepareLinesForTargetTranslation(lines, targetLanguage, nativeLanguage)
  const needing = prepared.filter((line) =>
    lineNeedsTargetTranslation(line, targetLanguage, nativeLanguage),
  )
  const maxLines = opts?.maxLines
  const toTranslate =
    maxLines != null && maxLines > 0 ? needing.slice(0, maxLines) : needing
  if (toTranslate.length === 0) {
    throw new Error(
      'Kein deutscher Satz zum Übersetzen gefunden. Steht der Text in der Deutsch-Zeile?',
    )
  }
  const filledBefore = countFilledTargetSpeech(prepared, targetLanguage, nativeLanguage)
  let translated = await translateDialog(toTranslate, targetLanguage, nativeLanguage)
  const stillSource = () =>
    translated
      .map((row, index) =>
        spokenLooksLikeSourceLanguage(row.text || '', nativeLanguage, targetLanguage) ? index : -1,
      )
      .filter((index) => index >= 0)
  for (const index of stillSource()) {
    try {
      const again = await translateDialog([toTranslate[index]!], targetLanguage, nativeLanguage)
      const text = again[0]?.text?.trim() || ''
      if (text && !spokenLooksLikeSourceLanguage(text, nativeLanguage, targetLanguage)) {
        translated = translated.map((row, i) => (i === index ? { ...row, text } : row))
      }
    } catch {
      // Diese eine Zeile bleibt offen. Die anderen Zeilen bleiben.
    }
  }
  const left = stillSource()
  if (left.length > 0 && left.length === translated.length) {
    const labels = left.map((index) => openTargetLineLabel(lines, toTranslate[index]!))
    throw new Error(openTargetLinesMessage(labels))
  }
  const merged = mergeTranslatedTargetLines(
    prepared,
    translated,
    targetLanguage,
    nativeLanguage,
  )
  if (countFilledTargetSpeech(merged, targetLanguage, nativeLanguage) <= filledBefore) {
    throw new Error(
      `Keine Zeile wurde ins ${languageName(targetLanguage)} übersetzt. Bitte noch einmal «Zielsprache machen» drücken.`,
    )
  }
  if (opts?.skipBirkenbihl) return merged
  try {
    return await applyBirkenbihlDialog(
      merged,
      nativeLanguage,
      targetLanguage,
      includeRomanization,
    )
  } catch {
    return merged
  }
}

/**
 * Ein Text-Aufruf: nur Zeilen ohne Satz in der Ursprungssprache.
 * text, Birkenbihl, Bilder und Regie bleiben.
 */
export async function fillMissingSourceLanguage(
  lines: DialogLine[],
  sourceLanguage: string,
  targetLanguage: string,
): Promise<DialogLine[]> {
  const missing = lines.filter((line) =>
    lineMissingSourceText(line, targetLanguage, sourceLanguage),
  )
  if (missing.length === 0) return lines
  const sourceName = languageName(sourceLanguage)
  const targetName = languageName(targetLanguage)
  const result = await chatJson<{ lines?: { nativeText?: string }[] }>(
    `Du übersetzt gesprochene Zeilen von ${targetName} in die Ursprungssprache ${sourceName} (Code: ${sourceLanguage}).
Ein Aufruf, nur diese Zeilen. nativeText ist ein normaler Satz in ${sourceName}, so wie man spricht. Kein Wort-für-Wort, kein Birkenbihl.
Personennamen in lateinischer Schrift, genau wie der Sprechername.
Dieselbe Reihenfolge, dieselbe Anzahl.
JSON: { "lines": [{ "nativeText": "Satz auf ${sourceName}" }] }`,
    JSON.stringify(missing.map((line) => ({ speaker: line.speaker, text: line.text }))),
    { temperature: 0.2 },
  )
  const rows = jsonLineRows(result)
  let index = 0
  return lines.map((line) => {
    if (!lineMissingSourceText(line, targetLanguage, sourceLanguage)) return line
    const nativeText = rows[index++]?.nativeText?.trim() || ''
    if (!nativeText) return line
    return { ...line, nativeText }
  })
}

export async function applyBirkenbihl(
  lines: DialogLine[],
  nativeLanguage: string,
  targetLanguage?: string,
  includeRomanization = true,
): Promise<DialogLine[]> {
  const nativeName = languageName(nativeLanguage)
  const targetName = targetLanguage ? languageName(targetLanguage) : ''
  const rtlHint =
    targetLanguage && isRtlLanguage(targetLanguage)
      ? `\nDie Zielsprache ${targetName} wird von rechts nach links gelesen. Gib die Wörter in natürlicher Lese-Reihenfolge im JSON-Array an (erstes Wort des Satzes zuerst). Jedes Wort bleibt ein eigenes Array-Element.\n`
      : ''
  const wantRoman =
    includeRomanization && targetLanguage && needsRomanization(targetLanguage)
  const romanHint = wantRoman
    ? `\nZusätzlich pro Wort "romanization": wie man das Wort in ${targetName} in lateinischen Buchstaben ausspricht (Lautumschrift zum Mitsprechen, z. B. Persisch: salām, chetori). Keine Übersetzung, nur Aussprache-Hilfe. ${targetSpeechHint(targetLanguage || '')}\n`
    : ''

  const lockNative = lines.every((l) => Boolean(l.nativeText?.trim()))
  const nativePart = lockNative
    ? `nativeText ist schon ${nativeName} — nicht ändern, nicht neu schreiben.`
    : `1) nativeText: eine NORMALE Übersetzung in ${nativeName} (Code: ${nativeLanguage}) —
natürliche Wortstellung, so wie man spricht. Kein Wort-für-Wort, keine Birkenbihl-Reihenfolge.
Personennamen immer in lateinischer Schrift, genau wie der Sprechername
(z. B. Ramo, Khan, Ubai, Schöme), niemals in einer anderen Schrift.`
  const wordsPart = lockNative
    ? `words: Birkenbihl zur Zielsprache (Feld text), wörtlich je Wort in ${nativeName}.`
    : `2) words: Birkenbihl darunter, wörtlich je Wort in ${nativeName}.`
  const result = await chatJson<{
    lines?: {
      text: string
      nativeText?: string
      words: { text: string; translation: string; romanization?: string }[]
    }[]
  }>(
    `Du machst ${lockNative ? 'Birkenbihl zur Zielsprache' : 'zwei Dinge'}:

${nativePart}

${wordsPart}
Teile zusammengesetzte Wörter sinnvoll. Interpunktion bleibt am Wort.
Genau ein Eintrag in "lines" pro Eingabezeile, dieselbe Reihenfolge. Hat eine Zeile mehrere Sätze, bleibt sie EIN Eintrag mit allen Wörtern.${rtlHint}${romanHint}
Antworte als JSON:
{
  "lines": [
    {
      "text": "Originalzeile"${lockNative ? '' : ', "nativeText": "Natürliche Übersetzung"'},
      "words": [{ "text": "Wort", "translation": "Übersetzung"${
        wantRoman ? ', "romanization": "lautschrift"' : ''
      } }]
    }
  ]
}`,
    JSON.stringify(lines.map((l) => ({ speaker: l.speaker, text: l.text }))),
    { temperature: 0.2 },
  )

  const rows = jsonLineRows(result)
  if (rows.length !== lines.length && lines.length > 1) {
    // Die KI hat Zeilen zerlegt oder zusammengelegt: jede Zeile einzeln, dann passt es sicher.
    const one: DialogLine[] = []
    for (const line of lines) {
      one.push(...(await applyBirkenbihl([line], nativeLanguage, targetLanguage, includeRomanization)))
    }
    return one
  }
  return lines.map((line, i) => {
    // Eine einzelne Zeile, in Sätze zerlegt: alle Wörter gehören zu ihr.
    const row =
      lines.length === 1 && rows.length > 1
        ? { ...rows[0]!, words: rows.flatMap((r) => r?.words ?? []) }
        : rows[i]
    const birkenbihl: BirkenbihlWord[] =
      row?.words?.map((w) => ({
        text: w.text,
        translation: w.translation,
        ...(w.romanization?.trim() ? { romanization: w.romanization.trim() } : {}),
      })) ?? []
    const nativeText = line.nativeText?.trim() || row?.nativeText?.trim() || undefined
    const updated = { ...line, birkenbihl, ...(nativeText ? { nativeText } : {}) }
    if (line.audioUrl && speechTextDiffersFromLineText(updated)) {
      return { ...updated, audioUrl: undefined }
    }
    return updated
  })
}

const BIRKENBIHL_CHUNK = 4

function lineNeedsBirkenbihl(
  line: DialogLine,
  nativeLanguage: string,
  targetLanguage?: string,
): boolean {
  return lineNeedsNativeFill(line, targetLanguage, nativeLanguage)
}

function lineWithoutAi(line: DialogLine): DialogLine {
  if (inferDialogLineKind(line) === 'action' && !line.nativeText?.trim()) {
    return { ...line, nativeText: line.text.trim() || undefined }
  }
  return line
}

/** Alle Zeilen auf einmal, bei langen Dialogen in kleinen Paketen. Handlung ohne KI. */
export async function applyBirkenbihlDialog(
  lines: DialogLine[],
  nativeLanguage: string,
  targetLanguage?: string,
  includeRomanization = true,
): Promise<DialogLine[]> {
  const prepared = lines.map(lineWithoutAi)
  const todoIdx = prepared
    .map((line, i) => (lineNeedsBirkenbihl(line, nativeLanguage, targetLanguage) ? i : -1))
    .filter((i) => i >= 0)
  if (todoIdx.length === 0) return prepared

  const todo = todoIdx.map((i) => prepared[i]!)
  const done: DialogLine[] = []
  for (let i = 0; i < todo.length; i += BIRKENBIHL_CHUNK) {
    const slice = todo.slice(i, i + BIRKENBIHL_CHUNK)
    const once = async () => {
      try {
        return await applyBirkenbihl(slice, nativeLanguage, targetLanguage, includeRomanization)
      } catch {
        return slice
      }
    }
    let chunk = await once()
    if (chunk.every((line) => !line.birkenbihl?.length)) {
      const again = await once()
      if (again.some((line) => line.birkenbihl?.length)) chunk = again
    }
    done.push(...chunk)
  }
  const out = [...prepared]
  todoIdx.forEach((idx, j) => {
    if (done[j]) out[idx] = done[j]!
  })
  return out
}

/** Lautschrift, die schon als ganze Zeile da ist, auf die Wörter legen. Kein KI-Aufruf. */
export function spreadPhoneticsOntoLine(line: DialogLine): DialogLine {
  if (inferDialogLineKind(line) === 'action' || !line.birkenbihl?.length) return line
  const phonetics = columnPhonetics(line.birkenbihl)
  const visible = playWords(line.birkenbihl)
  if (!visible.length || phonetics.length !== visible.length || phonetics.some((item) => !item)) {
    return line
  }
  let index = 0
  let changed = false
  const birkenbihl = line.birkenbihl.map((word) => {
    const shown = Boolean(word.text?.trim() || word.translation?.trim() || word.romanization?.trim())
    if (!shown) return word
    const phonetic = phonetics[index++] || ''
    const current = (word.romanization || '').trim()
    if (!phonetic || current === phonetic) return word
    const tokens = current.split(/\s+/).filter(Boolean)
    if (tokens.length === 1 && isPhoneticScript(current)) return word
    changed = true
    return { ...word, romanization: phonetic }
  })
  return changed ? { ...line, birkenbihl } : line
}

/** Fehlende Lautschrift pro Wort. Eine Text-Anfrage für die ganze Geschichte. */
export async function fillWordPhonetics(
  lines: DialogLine[],
  targetLanguage?: string,
): Promise<DialogLine[]> {
  const prepared = lines.map(spreadPhoneticsOntoLine)
  const pending = prepared
    .map((line, index) => ({ line, index }))
    .filter(
      ({ line }) =>
        inferDialogLineKind(line) !== 'action' && lineNeedsWordPhonetic(line.birkenbihl),
    )
  if (!pending.length) return prepared
  const targetName = targetLanguage ? languageName(targetLanguage) : 'Zielsprache'
  const result = await chatJson<{ lines?: PhoneticRow[] } | PhoneticRow[]>(
    `Schreibe die Lautschrift pro Wort. Für jede Zeile genau so viele Einträge wie Wörter, in derselben Reihenfolge.
Jedes Element ist die Aussprache DIESES einen Wortes in lateinischen Buchstaben (z. B. Dari: salām).
Keine Originalschrift, keine deutsche Übersetzung, keine ganzen Sätze in einem Feld.
Antworte als JSON: { "lines": [ { "id": "…", "romanization": ["wort1", "wort2"] } ] }`,
    JSON.stringify({
      language: targetName,
      lines: pending.map(({ line }) => ({
        id: line.id,
        words: playWords(line.birkenbihl).map((word) => ({
          text: word.text,
          german: word.translation,
        })),
      })),
    }),
    { temperature: 0.2 },
  )
  const rows = Array.isArray(result) ? result : (result?.lines ?? [])
  const applied = applyPhoneticRows(prepared, rows)
  if (!applied.filled) {
    throw new Error('Die Lautschrift wurde nicht gespeichert. Bitte noch einmal.')
  }
  return applied.lines
}

export function remapLinesToSections<S extends { lines: DialogLine[] }>(
  sections: S[],
  lines: DialogLine[],
): S[] {
  let offset = 0
  return sections.map((sec) => {
    const next = lines.slice(offset, offset + sec.lines.length)
    offset += sec.lines.length
    return { ...sec, lines: next }
  })
}

export async function splitIntoSections(
  lines: DialogLine[],
): Promise<DialogSection[]> {
  const result = await chatJson<{
    sections: { title: string; lineIndices: number[] }[]
  }>(
    `Teile den Dialog in 3–6 Szenen einer Bildergeschichte (wie ein kurzer Film).
Trenne vor allem bei: Ortswechsel, neue Person, Zeit-Sprung, Pointe.
Titel kurz, in der Dialogsprache (z.B. «Sur le canapé», «À table»).
Keine Mini-Abschnitte mit nur 1 Zeile, ausser ein Ruf aus dem Off.
Antworte als JSON:
{
  "sections": [
    { "title": "Abschnittstitel", "lineIndices": [0, 1, 2] }
  ]
}
Jeder Index darf nur einmal vorkommen, alle Zeilen abdecken.`,
    JSON.stringify(lines.map((l, i) => ({ index: i, speaker: l.speaker, text: l.text }))),
  )

  return result.sections.map((sec) => ({
    id: randomUUID(),
    title: sec.title,
    lines: sec.lineIndices
      .filter((i) => i >= 0 && i < lines.length)
      .map((i) => lines[i]),
  }))
}

async function generateImageWithImagen(prompt: string): Promise<string> {
  const apiKey = requireGeminiKey()
  const res = await googleApiPost(
    `https://generativelanguage.googleapis.com/v1beta/models/${IMAGE_MODEL}:predict?key=${apiKey}`,
    {
      instances: [{ prompt }],
      parameters: { sampleCount: 1, aspectRatio: IMAGE_ASPECT_RATIO },
    },
  )

  const data = (await res.json()) as {
    predictions?: { bytesBase64Encoded?: string }[]
  }
  recordGeminiUsage('image', IMAGE_MODEL, null, { units: 1, unitType: 'image' })
  const b64 = data.predictions?.[0]?.bytesBase64Encoded
  if (!b64) throw new Error('Kein Bild generiert.')
  return `data:image/png;base64,${b64}`
}

export type InlineImageRef = { mimeType: string; data: string }

async function fetchImageAsInline(url: string): Promise<InlineImageRef | null> {
  try {
    if (url.startsWith('data:')) {
      const match = url.match(/^data:([^;]+);base64,(.+)$/)
      if (!match) return null
      return { mimeType: match[1], data: match[2] }
    }
    const res = await fetch(url)
    if (!res.ok) return null
    const buf = Buffer.from(await res.arrayBuffer())
    const mimeType = res.headers.get('content-type')?.split(';')[0] || 'image/png'
    return { mimeType, data: buf.toString('base64') }
  } catch {
    return null
  }
}

async function loadInlineImages(urls: string[] | undefined): Promise<InlineImageRef[]> {
  if (!urls?.length) return []
  const out: InlineImageRef[] = []
  for (const url of urls.slice(0, 3)) {
    const img = await fetchImageAsInline(url)
    if (img) out.push(img)
  }
  return out
}

async function generateImageWithGemini(
  prompt: string,
  referenceImages?: InlineImageRef[],
): Promise<string> {
  const apiKey = requireGeminiKey()
  const parts: Record<string, unknown>[] = []
  if (referenceImages?.length) {
    for (const img of referenceImages) {
      parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } })
    }
    parts.push({
      text:
        'Reference images: (1) locked face/identity of the speaking character; ' +
        '(2) if present, a PREVIOUS frame from the SAME scene — match that room/location, furniture, lighting, and background geography exactly (or only gradual drift if the prompt says gradual continuity); ' +
        '(3) optional group cast sheet. ' +
        'CRITICAL: do not invent extra people. Show only the single speaking character from the text prompt — ' +
        'no over-the-shoulder back-of-head, no third person at the table. ' +
        'Keep left/right seating and look direction consistent with the spatial map in the prompt. ' +
        'Only change the visible speaker pose/expression as requested; do not teleport indoor↔outdoor between reverse shots.',
    })
  }
  parts.push({ text: prompt })

  let lastError = 'Kein Bild generiert.'
  for (const model of IMAGE_MODEL_CANDIDATES) {
    try {
      const res = await googleApiPost(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          contents: [{ parts }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: { aspectRatio: IMAGE_ASPECT_RATIO },
          },
        },
      )
      const data = (await res.json()) as {
        candidates?: {
          content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] }
        }[]
        error?: { message?: string }
        usageMetadata?: unknown
        modelVersion?: string
      }
      if (data.error?.message) throw new Error(data.error.message)
      recordGeminiUsage('image', data.modelVersion || model, data.usageMetadata)
      const inlineData = data.candidates?.[0]?.content?.parts?.find(
        (part) => part.inlineData?.data,
      )?.inlineData
      if (!inlineData?.data) throw new Error('Kein Bild generiert.')
      return `data:${inlineData.mimeType ?? 'image/png'};base64,${inlineData.data}`
    } catch (err) {
      lastError = err instanceof Error ? err.message : lastError
      if (isGeminiImageUnavailable(lastError)) continue
      throw err
    }
  }
  throw new Error(lastError)
}

function parseRetryHint(raw: string): string {
  const secMatch = raw.match(/retry in ([\d.]+)s/i)
  if (secMatch) {
    const sec = Math.ceil(parseFloat(secMatch[1]))
    return ` Erneut versuchen in ca. ${sec} Sekunden.`
  }
  return ''
}

function imageGenerationErrorMessage(raw: string): string {
  const credit = googleCreditMessageDe(raw)
  if (credit) return credit
  if (
    raw.includes('429') ||
    raw.includes('RESOURCE_EXHAUSTED') ||
    raw.includes('quota') ||
    raw.includes('rate limit')
  ) {
    return (
      `Google-Bildkontingent ist für jetzt aufgebraucht (Modell: ${IMAGE_MODEL}). ` +
      `Schon fertige Bilder bleiben gespeichert. Später dieselbe Schaltfläche noch einmal — dann geht es bei den fehlenden Bildern weiter.` +
      parseRetryHint(raw)
    )
  }
  if (raw.includes('FUNCTION_INVOCATION_TIMEOUT') || raw.includes('Zeitüberschreitung')) {
    return 'Das Bild hat zu lange gebraucht. Bitte noch einmal versuchen.'
  }
  if (raw.includes('paid plans') || raw.includes('upgrade your account')) {
    return 'Imagen ist nur mit kostenpflichtigem Google-AI-Konto verfügbar. Entferne GEMINI_IMAGE_MODEL in Vercel oder setze gemini-2.5-flash-image.'
  }
  if (raw.includes('is not found') || raw.includes('NOT_FOUND')) {
    return `Bildmodell nicht verfügbar. Wir versuchen automatisch ein neueres Gemini-Bildmodell, sonst das bewährte. Prüfe GEMINI_IMAGE_MODEL in Vercel.`
  }
  return `Bildgenerierung fehlgeschlagen: ${raw.slice(0, 280)}`
}

export function dialogSummaryForImages(dialog: Dialog): string {
  const parts: string[] = []
  for (const sec of dialog.sections) {
    parts.push(`[${sec.title}]`)
    for (const line of sec.lines) {
      parts.push(`${line.speaker}: ${line.text}`)
    }
  }
  return parts.join('\n')
}

function uniqueSpeakers(section: DialogSection): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const line of section.lines) {
    if (!seen.has(line.speaker)) {
      seen.add(line.speaker)
      out.push(line.speaker)
    }
  }
  return out
}

function twoShotLayoutHint(speakers: string[]): string {
  if (speakers.length >= 2) {
    return (
      `Exactly TWO people only (${speakers[0]} and ${speakers[1]}), no third person: ` +
      `${speakers[0]} on the LEFT third of the frame, ${speakers[1]} on the RIGHT third, ` +
      `both facing slightly toward each other, equal prominence, full upper body visible. `
    )
  }
  if (speakers.length === 1) {
    return `Single subject ${speakers[0]} centered, medium shot, upper body visible. No other people. `
  }
  return ''
}

export async function ensureDialogVisualScript(dialog: Dialog): Promise<DialogVisualScript> {
  return buildDialogVisualScript(dialog, chatJson, dialogSummaryForImages(dialog))
}

export async function buildCharacterBible(dialog: Dialog): Promise<CharacterVisual[]> {
  const imgCtx = imagePlanningContext(dialog)
  const speakers = new Map<string, string[]>()
  for (const sec of dialog.sections) {
    for (const line of sec.lines) {
      const list = speakers.get(line.speaker) ?? []
      if (list.length < 3) list.push(line.text)
      speakers.set(line.speaker, list)
    }
  }
  const cast = [...speakers.entries()].map(([name, lines]) => ({
    name,
    sampleLines: lines,
  }))

  const genderHints = cast
    .map((c) => {
      const g =
        dialog.speakerProfiles?.[c.name]?.gender ?? genderFromKnownName(c.name)
      return g ? `${c.name} (${g === 'male' ? 'männlich, Junge/Mann' : 'weiblich, Mädchen/Frau'})` : c.name
    })
    .join(', ')

  const brief = dialog.visualBrief
  const appearance = paintingAppearance(
    brief?.artStyle,
    dialog.paintStyleId || brief?.answers?.style,
    brief?.ageEn,
    brief?.castLockEn,
  )
  const styleLock = `${PAINT_STYLE_FIRST} ${paintingStyleText(brief?.artStyle, dialog.paintStyleId || brief?.answers?.style)}`

  const result = await chatJson<{ characters: CharacterVisual[] }>(
    `Du planst Bilder für einen Sprachlern-Dialog. Lies den gesamten Dialog und definiere für JEDE sprechende Person ein festes visuelles Erscheinungsbild (englisch), das auf ALLEN Bildern gleich bleiben soll.

Regeln:
- name: exakt wie im Dialog (z.B. Ramo, Shome)
- gender: "male" | "female" – aus Kontext, Nutzer-Angabe oder Namen
- description: 2–3 Sätze Englisch: exakte Kleidung (Farbe, Stil), Frisur, Brille optional, Hautfarbe, Alter, unverwechselbare Merkmale
- Erscheinungsbild-Richtlinie: ${appearance}
- Stil: ${styleLock}
- Nur Personen, die im Dialog vorkommen
- Alter und Zeichenstil müssen zum Brief passen (keine Erwachsenen-Fotos wenn Jugendliche/Zeichnung verlangt sind)

JSON:
{ "characters": [{ "name": "Ramo", "gender": "male", "description": "..." }] }`,
    `${imgCtx ? `${imgCtx}\n\n---\n` : ''}Titel: "${dialog.title}"\n\nDialog:\n${dialogSummaryForImages(dialog)}\n\nSprecher: ${genderHints}\nBeispielzeilen:\n${JSON.stringify(cast)}`,
  )

  if (!result.characters?.length) {
    throw new Error('KI konnte keine Figuren-Beschreibung erstellen.')
  }
  return result.characters.map((c) => ({
    ...c,
    gender:
      dialog.speakerProfiles?.[c.name]?.gender ??
      genderFromKnownName(c.name) ??
      c.gender,
  }))
}

export function formatCharacterBibleForPrompt(bible: CharacterVisual[]): string {
  return bible.map((c) => `${c.name}: ${c.description}`).join('; ')
}

function buildConsistentImagePrompt(
  scenePrompt: string,
  bible?: CharacterVisual[],
  referencePrompt?: string,
  activeSpeaker?: string,
  brief?: VisualBrief | null,
  paintStyleId?: string | null,
): string {
  const portrait = activeSpeaker
    ? bible?.find((c) => c.name === activeSpeaker)
    : undefined
  const portraitRef = portraitAnchorForPrompt(
    activeSpeaker ?? '',
    portrait?.portraitPrompt,
  )
  const ref = referenceAnchorForPrompt(referencePrompt)
  const cast =
    bible?.length ?
      `SAME characters in every image (do not change faces or outfits): ${formatCharacterBibleForPrompt(bible)}. `
    : ''
  const styleLead = `${PAINT_STYLE_FIRST} ${paintingStyleText(brief?.artStyle, paintStyleId || brief?.answers?.style)}. `
  return `${styleLead}${portraitRef}${ref}${cast}${scenePrompt}`
}

function buildImagePrompt(
  section: DialogSection,
  dialogTitle: string,
  bible?: CharacterVisual[],
): string {
  const speakers = uniqueSpeakers(section)
  const snippet = section.lines
    .slice(0, 5)
    .map((l) => `${l.speaker}: ${l.text}`)
    .join(' ')
  return buildConsistentImagePrompt(
    `${twoShotLayoutHint(speakers)}Scene for language learning dialog "${dialogTitle}", section "${section.title}". ${snippet}`,
    bible,
  )
}

async function generateImageDataUrl(
  prompt: string,
  referenceImageUrls?: string[],
): Promise<string> {
  try {
    const refs = await loadInlineImages(referenceImageUrls)
    if (IMAGE_MODEL.startsWith('imagen')) {
      // Imagen predict path has no multimodal refs — prompt-only fallback
      return await generateImageWithImagen(prompt)
    }
    return await generateImageWithGemini(prompt, refs)
  } catch (err) {
    const raw = err instanceof Error ? err.message : String(err)
    throw new Error(imageGenerationErrorMessage(raw))
  }
}

export async function generateSectionImage(
  section: DialogSection,
  dialogTitle: string,
  bible?: CharacterVisual[],
  referenceImageUrls?: string[],
  referencePrompt?: string,
  activeSpeaker?: string,
  paintStyleId?: string | null,
): Promise<{ imageUrl: string; prompt: string }> {
  const speakers = uniqueSpeakers(section)
  const snippet = section.lines
    .slice(0, 5)
    .map((l) => `${l.speaker}: ${l.text}`)
    .join(' ')
  const prompt = buildConsistentImagePrompt(
    `${twoShotLayoutHint(speakers)}Scene for language learning dialog "${dialogTitle}", section "${section.title}". ${snippet}`,
    bible,
    referencePrompt,
    activeSpeaker,
    undefined,
    paintStyleId,
  )
  const imageUrl = await generateImageDataUrl(prompt, referenceImageUrls)
  return { imageUrl, prompt }
}

export async function planSpeakerPortraits(
  section: DialogSection,
  dialog: Dialog,
): Promise<SpeakerPortrait[]> {
  let script = dialog.visualScript
  if (!script?.beats?.length) {
    script = await ensureDialogVisualScript(dialog)
  }
  const beats = beatsForSection(script, section.id)
  if (beats.length) return beatsToSpeakerPortraits(beats)
  return planSpeakerPortraitsLegacy(section, dialog)
}

async function planSpeakerPortraitsLegacy(
  section: DialogSection,
  dialog: Dialog,
): Promise<SpeakerPortrait[]> {
  const bible = dialog.characterBible
  const sectionSpeakers = uniqueSpeakers(section)
  const imageCtx = imagePlanningContext(dialog)
  const moodList = SPEAKER_MOODS.join(' | ')
  const indexed = section.lines.map((line, index) => ({
    lineIndex: index,
    speaker: line.speaker,
    text: line.text,
  }))

  const result = await chatJson<{
    lineMoods: {
      lineIndex: number
      mood: SpeakerMood
      gaze: PortraitGaze
      addressee: string
      reason: string
    }[]
    sceneHint: string
    defaultFraming: PortraitFraming
  }>(
    `Du planst SPRECHER-BILDER für eine Sprachlern-Diashow – wie in einem echten Gespräch von der Seite mitzuerleben.

PERSPEKTIVE (sehr wichtig):
- Der Zuschauer sitzt NEBEN dem Gesprächspartner und sieht den aktiven Sprecher an.
- Der Sprecher schaut seinen Gegenüber an (addressee) – NIEMALS in die Kamera / den Zuschauer.
- Beim Sprecherwechsel wechselt die Perspektive klar zum jeweils anderen Sprecher.
- Kein „Talking Head“ zum Betrachter – es soll sich wie ein Dialog zwischen zwei Personen anfühlen.

WICHTIG – Zuerst den GESAMTEN Dialog lesen, dann für JEDE Zeile Mimik und Blick planen.

${bible?.length ? `FESTE FIGUREN:\n${formatCharacterBibleForPrompt(bible)}\n` : ''}
Sprecher in diesem Abschnitt: ${sectionSpeakers.join(', ')}

Schritt 1: Emotionaler Verlauf verstehen.
Schritt 2: Pro Zeile (lineIndex 0..${section.lines.length - 1}) mood, gaze und addressee festlegen.

Regeln:
- lineMoods: ein Eintrag pro Zeile mit lineIndex, mood, gaze, addressee, reason (Deutsch, kurz)
- mood: ${moodList} – passend zum Inhalt und zu Bild-Hinweisen (z.B. laughing, crying, sobbing)
- Pro Sprecher dürfen 2–4 verschiedene Stimmungen/Blickrichtungen vorkommen (je nach Dialog)
- gaze: "at_partner" (schaut Gegenüber an) | "aside" ( seitlich weg) | "down" ( nach unten, nachdenklich) | "away" ( in die Ferne / abgewandt)
- addressee: Name des Gesprächspartners, den diese Zeile anspricht (aus dem Dialog, meist der andere Sprecher)
- sceneHint: kurzer englischer Kontext (Ort, Situation)
- defaultFraming: "three_quarter" | "full_body" | "bust" – Brustbild oder Ganzkörper, keine extreme Gesichtsnahaufnahme

JSON:
{
  "lineMoods": [
    { "lineIndex": 0, "mood": "neutral", "gaze": "at_partner", "addressee": "Shome", "reason": "Begrüßung an Partner" }
  ],
  "sceneHint": "two people talking at a café table",
  "defaultFraming": "three_quarter"
}`,
    `${imageCtx ? `${imageCtx}\n\n---\n` : ''}Gesamter Dialog:\n${dialogSummaryForImages(dialog)}\n\n---\nAbschnitt: "${section.title}"\nZeilen:\n${JSON.stringify(indexed)}`,
  )

  if (!result.lineMoods?.length) {
    throw new Error('KI konnte keine Mimik pro Zeile planen.')
  }

  const moodExpr = MOOD_PROMPT_EN

  const gazeExpr: Record<PortraitGaze, string> = {
    at_partner:
      'looking at their conversation partner off-camera with engaged natural eye contact, facing the partner, NOT looking at the camera',
    aside: 'glancing slightly to the side while speaking, natural conversational gesture, NOT looking at the camera',
    down: 'looking down briefly with a thoughtful or hesitant expression, NOT looking at the camera',
    away: 'gazing away into the distance or slightly turned away, reflective moment, NOT looking at the camera',
  }

  const framingExpr: Record<PortraitFraming, string> = {
    bust: 'medium shot from chest up, head and shoulders visible, natural conversational distance, NOT a tight face-only close-up',
    three_quarter:
      'three-quarter shot from head to mid-thigh, full upper body visible, natural seated or standing dialogue pose',
    full_body:
      'full body shot, entire person visible from head to feet in the environment, natural conversational pose',
  }

  const validGaze = new Set<PortraitGaze>(['at_partner', 'aside', 'down', 'away'])
  const validFraming = new Set<PortraitFraming>(['bust', 'three_quarter', 'full_body'])
  const defaultFraming = validFraming.has(result.defaultFraming as PortraitFraming)
    ? (result.defaultFraming as PortraitFraming)
    : 'three_quarter'
  const scene = result.sceneHint?.trim() || section.title

  const sorted = [...result.lineMoods]
    .filter((lm) => lm.lineIndex >= 0 && lm.lineIndex < section.lines.length)
    .sort((a, b) => a.lineIndex - b.lineIndex)

  const covered = new Set(sorted.map((lm) => lm.lineIndex))
  for (let i = 0; i < section.lines.length; i++) {
    if (!covered.has(i)) {
      const addressee = inferAddressee(section, i, sectionSpeakers)
      sorted.push({
        lineIndex: i,
        mood: 'neutral',
        gaze: 'at_partner',
        addressee,
        reason: 'Standard',
      })
    }
  }
  sorted.sort((a, b) => a.lineIndex - b.lineIndex)

  const portraits: SpeakerPortrait[] = []
  let group: {
    speaker: string
    mood: SpeakerMood
    gaze: PortraitGaze
    addressee: string
    lineIndices: number[]
    reasons: string[]
  } | null = null

  for (const lm of sorted) {
    const line = section.lines[lm.lineIndex]
    const mood = normalizeSpeakerMood(lm.mood)
    const gaze = validGaze.has(lm.gaze as PortraitGaze) ? (lm.gaze as PortraitGaze) : 'at_partner'
    const addressee =
      lm.addressee?.trim() ||
      inferAddressee(section, lm.lineIndex, sectionSpeakers)
    if (
      group &&
      group.speaker === line.speaker &&
      group.mood === mood &&
      group.gaze === gaze &&
      group.addressee === addressee &&
      group.lineIndices[group.lineIndices.length - 1] === lm.lineIndex - 1
    ) {
      group.lineIndices.push(lm.lineIndex)
      if (lm.reason?.trim()) group.reasons.push(lm.reason.trim())
    } else {
      if (group) {
        portraits.push(
          buildPortraitGroup(group, defaultFraming, scene, bible, moodExpr, gazeExpr, framingExpr, dialog),
        )
      }
      group = {
        speaker: line.speaker,
        mood,
        gaze,
        addressee,
        lineIndices: [lm.lineIndex],
        reasons: lm.reason?.trim() ? [lm.reason.trim()] : [],
      }
    }
  }
  if (group) {
    portraits.push(
      buildPortraitGroup(group, defaultFraming, scene, bible, moodExpr, gazeExpr, framingExpr, dialog),
    )
  }

  if (!portraits.length) {
    throw new Error('KI konnte keine Sprecher-Porträts planen.')
  }
  return portraits
}

function inferAddressee(
  section: DialogSection,
  lineIndex: number,
  sectionSpeakers: string[],
): string {
  const speaker = section.lines[lineIndex]?.speaker
  const prev = lineIndex > 0 ? section.lines[lineIndex - 1]?.speaker : undefined
  if (prev && prev !== speaker) return prev
  const next =
    lineIndex < section.lines.length - 1 ? section.lines[lineIndex + 1]?.speaker : undefined
  if (next && next !== speaker) return next
  return sectionSpeakers.find((s) => s !== speaker) ?? sectionSpeakers[0] ?? 'partner'
}

function buildPortraitGroup(
  group: {
    speaker: string
    mood: SpeakerMood
    gaze: PortraitGaze
    addressee: string
    lineIndices: number[]
    reasons: string[]
  },
  framing: PortraitFraming,
  scene: string,
  bible: CharacterVisual[] | undefined,
  moodExpr: Record<SpeakerMood, string>,
  gazeExpr: Record<PortraitGaze, string>,
  framingExpr: Record<PortraitFraming, string>,
  dialog?: Dialog,
): SpeakerPortrait {
  const castHint = bible?.find((c) => c.name === group.speaker)?.description
  const reason = group.reasons.join('; ') || undefined
  const firstIdx = group.lineIndices[0]
  const id = `${group.speaker.replace(/\s+/g, '_')}-${group.mood}-${group.gaze}-${firstIdx}`
  const prompt =
    castIntegrityRules({
      castNames: bible?.map((c) => c.name) ?? [group.speaker, group.addressee].filter(Boolean),
      visibleSpeaker: group.speaker,
      addressee: group.addressee,
    }) +
    `SPATIAL CONTINUITY: Keep the same room/location geography as other shots of this conversation; do not switch indoor↔outdoor between speakers. ` +
    `Viewpoint: camera from empty seat of ${group.addressee} looking at ${group.speaker} with consistent left/right seating (180-degree rule). ` +
    `${framingExpr[framing]} of ${group.speaker}${castHint ? ` (${castHint})` : ''}. ` +
    `${group.speaker} is speaking to ${group.addressee} who is completely out of frame. ${gazeExpr[group.gaze]}. ` +
    `Expression: ${moodExpr[group.mood]}. Natural dialogue scene. ` +
    `Setting: ${scene}. ` +
    `Widescreen 16:9 landscape frame. Do NOT break the fourth wall, no direct eye contact with camera or viewer. ${PAINT_STYLE_FIRST} ${paintingStyleText(dialog?.visualBrief?.artStyle, dialog?.paintStyleId || dialog?.visualBrief?.answers?.style)}`
  return {
    id,
    speaker: group.speaker,
    mood: group.mood,
    gaze: group.gaze,
    addressee: group.addressee,
    lineIndices: group.lineIndices,
    framing,
    reason,
    prompt,
  }
}

export function applySpeakerPortraits(
  lines: DialogLine[],
  portraits: SpeakerPortrait[],
): DialogLine[] {
  const byLineIndex = new Map<number, SpeakerPortrait>()
  for (const p of portraits) {
    if (!p.imageUrl) continue
    for (const idx of p.lineIndices ?? []) {
      byLineIndex.set(idx, p)
    }
  }
  const legacyBySpeaker = new Map(
    portraits.filter((p) => p.imageUrl && !p.lineIndices?.length).map((p) => [p.speaker, p] as const),
  )
  return lines.map((line, index) => {
    const portrait = byLineIndex.get(index) ?? legacyBySpeaker.get(line.speaker)
    if (!portrait?.imageUrl) return line
    return { ...line, imageUrl: portrait.imageUrl, imagePrompt: portrait.prompt }
  })
}

export async function planLineImages(
  section: DialogSection,
  dialog: Dialog,
): Promise<LineImageBeat[]> {
  const dialogTitle = dialog.title
  const bible = dialog.characterBible
  const indexed = section.lines.map((line, index) => ({
    index,
    speaker: line.speaker,
    text: line.text,
  }))

  const speakers = uniqueSpeakers(section)
  const layoutHint = twoShotLayoutHint(speakers)
  const allIndices = section.lines.map((_, i) => i)

  const result = await chatJson<{
    beats: { lineIndices: number[]; reason: string; prompt: string }[]
  }>(
    `Du planst Bilder für eine Sprachlern-Diashow. Lies ZUERST den gesamten Dialog, dann plane die Bilder für diesen Abschnitt.

${bible?.length ? `FESTE FIGUREN (müssen auf jedem Bild gleich aussehen):\n${formatCharacterBibleForPrompt(bible)}\n` : ''}
WICHTIG – Two-Shot für Sprecher-Fokus (Variante A):
- Bei 2 Sprechern: bevorzuge EIN einziges Bild für den GANZEN Abschnitt (alle Zeilen: ${JSON.stringify(allIndices)}).
- Layout im prompt: ${layoutHint || 'beide Sprecher klar getrennt links/rechts.'}
- Die App schneidet später per Zoom auf links/rechts zu – beide Personen müssen von Anfang an sichtbar sein.
- Nur bei echtem Szenenwechsel (Ort/Requisit) ein zweites Bild.

Regeln:
- Mehrere Zeilen teilen dasselbe Bild (lineIndices-Gruppe).
- Jeder Index 0..${section.lines.length - 1} genau einmal in einer Gruppe.
- prompt: englisch, photorealistic two-shot, Figurennamen, KEIN Text im Bild.

JSON:
{
  "beats": [
    { "lineIndices": [0, 1, 2], "reason": "kurz warum", "prompt": "English photorealistic two-shot prompt..." }
  ]
}`,
    `Gesamter Dialog:\n${dialogSummaryForImages(dialog)}\n\n---\nAbschnitt: "${section.title}"\nZeilen:\n${JSON.stringify(indexed)}`,
  )

  if (!result.beats?.length) {
    throw new Error('KI konnte keine Bildplanung erstellen.')
  }

  return result.beats.map((beat) => ({
    id: randomUUID(),
    lineIndices: beat.lineIndices.filter(
      (i) => i >= 0 && i < section.lines.length,
    ),
    reason: beat.reason,
    prompt: beat.prompt,
  })).filter((b) => b.lineIndices.length > 0)
}

export async function generateUploadedImage(
  prompt: string,
  dialogId: string,
  storageKey: string,
  bible?: CharacterVisual[],
  referencePrompt?: string,
  referenceImageUrls?: string[],
  activeSpeaker?: string,
  brief?: VisualBrief | null,
  paintStyleId?: string | null,
): Promise<string> {
  const fullPrompt = buildConsistentImagePrompt(
    prompt,
    bible,
    referencePrompt,
    activeSpeaker,
    brief,
    paintStyleId,
  )
  const dataUrl = await generateImageDataUrl(fullPrompt, referenceImageUrls)
  const { uploadDialogImage } = await import('./image-storage.js')
  try {
    return await uploadDialogImage(dataUrl, dialogId, storageKey)
  } catch {
    return dataUrl
  }
}

export function applyLineImageBeats(
  lines: DialogLine[],
  beats: LineImageBeat[],
): DialogLine[] {
  return lines.map((line, index) => {
    const beat = beats.find((b) => b.lineIndices.includes(index) && b.imageUrl)
    if (!beat?.imageUrl) return line
    return { ...line, imageUrl: beat.imageUrl, imagePrompt: beat.prompt }
  })
}

/** Erzeugt zuerst Einzelportraits aller Figuren (Identitäts-Anker). */
export async function ensureCharacterPortraits(
  dialog: Dialog,
  userId: string,
  force = false,
): Promise<Dialog> {
  let current = dialog
  for (;;) {
    const step = await ensureNextCharacterPortrait(current, userId, force)
    current = step.dialog
    if (!step.generatedName) return current
    force = false
  }
}

/** Ein Portrait pro Aufruf – sonst knallt das 60-s-Serverlimit bei 4 Figuren. */
export async function ensureNextCharacterPortrait(
  dialog: Dialog,
  userId: string,
  force = false,
): Promise<{ dialog: Dialog; generatedName: string | null; remaining: number }> {
  const bible = dialog.characterBible
  if (!bible?.length) return { dialog, generatedName: null, remaining: 0 }

  const missing = bible.filter((c) => force || !c.portraitUrl)
  if (!missing.length) return { dialog, generatedName: null, remaining: 0 }

  const character = missing[0]
  const prompt = buildCharacterPortraitPrompt(character, dialog)
  const storageKey = `portrait-${character.name.replace(/[^\w\-]+/g, '_').slice(0, 40)}`
  const portraitUrl = await generateUploadedImage(
    prompt,
    dialog.id,
    storageKey,
    [character],
    undefined,
    undefined,
    character.name,
    dialog.visualBrief,
    dialog.paintStyleId,
  )
  const nextBible = bible.map((c) =>
    c.name === character.name ? { ...c, portraitUrl, portraitPrompt: prompt } : c,
  )
  const { updateDialog } = await import('./firestore.js')
  const updated = await updateDialog(dialog.id, userId, { characterBible: nextBible })
  const next = updated ?? { ...dialog, characterBible: nextBible }
  const remaining = nextBible.filter((c) => !c.portraitUrl).length
  return { dialog: next, generatedName: character.name, remaining }
}

export async function ensureReferenceImage(
  dialog: Dialog,
  userId: string,
  force = false,
): Promise<Dialog> {
  if (
    dialog.visualBrief?.testApproved &&
    (dialog.visualBrief.testImageUrl || dialog.referenceImageUrl) &&
    !force
  ) {
    return dialog
  }
  if (dialog.referenceImageUrl && dialog.referenceImagePrompt && !force) {
    return dialog
  }
  const prompt = buildReferenceImagePrompt(dialog, dialog.characterBible)
  const { updateDialog } = await import('./firestore.js')
  const portraitUrls =
    dialog.characterBible?.map((c) => c.portraitUrl).filter((u): u is string => !!u) ?? []
  const imageUrl = await generateUploadedImage(
    prompt,
    dialog.id,
    'reference-cast-0',
    dialog.characterBible,
    undefined,
    portraitUrls,
    undefined,
    dialog.visualBrief,
    dialog.paintStyleId,
  )
  const updated = await updateDialog(dialog.id, userId, {
    referenceImageUrl: imageUrl,
    referenceImagePrompt: prompt,
  })
  return updated ?? { ...dialog, referenceImageUrl: imageUrl, referenceImagePrompt: prompt }
}

export function isAiConfigured(): boolean {
  return !!getApiKey()
}
