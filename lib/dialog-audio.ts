import {
  inferDialogLineKind,
  isGroupSpeaker,
  type Dialog,
  type DialogLine,
  type DialogSection,
} from '../shared/types.js'
import { chorusSpeakers, chorusTakesReady } from '../shared/chorus.js'
import { lineIsThought, thoughtSpeechDirection } from '../shared/thought.js'
import {
  lineBelongsToSpeaker,
  lookupSpeakerRecord,
  matchSpeakerName,
  spokenSpeakerName,
  uniqueSpeakersInDialog,
} from '../shared/speakers.js'
import { linePlaybackSpeech, lineSpeechText, speechTextDiffersFromLineText } from '../shared/line-speech.js'
import {
  audioEnsureCallCap,
  cleanAudioPassId,
  lineFreshThisPass,
  linesPendingAudio,
  speechLineIds,
  TTS_ENSURE_BATCH,
} from '../shared/tts-batch.js'
import { getDialog, updateDialog } from './firestore.js'
import { mp3PitchHz } from './voice-pitch.js'
import { pitchFitsGender, pitchMiss } from '../shared/voice-pitch.js'
import { hearLine } from './hoerprobe.js'
import { runFilmRegie } from './film-regie-aufsicht.js'
import { uploadLineAudio } from './audio-storage.js'
import { synthesizeSpeech } from './tts.js'
import {
  buildSpeakerVoiceProfiles,
  getSpeakerVoice,
  mergeVoiceProfilesIntoDialog,
  resolveSpeakerGender,
  type SpeakerVoiceProfile,
} from './speaker-voice.js'
import { voicePromptHash } from '../shared/voice-stamp.js'
import { lineSpeechDirection } from '../shared/line-direction.js'
import { deliveryVoiceSettings, learnerPace } from '../shared/speech-delivery.js'
import { elevenChosenVoice, elevenNativeVoice, elevenSpeakWithTimes, elevenSpeechReady } from './eleven-speech.js'
import { isDariLanguage, type VoiceCast } from '../shared/eleven-voices.js'
import { TTS_STORAGE_SPEAKING_RATE } from './tts-storage.js'
import { isGeminiTtsVoiceName, usesGeminiTts } from '../shared/tts-routing.js'
import { mp3DurationSeconds } from '../shared/mp3-duration.js'
import { charsPerSecond, paceMedian, paceSamples, paceTooSlow, speechCharCount } from '../shared/tts-pace.js'

export function findLineInDialog(
  dialog: Dialog,
  lineId: string,
): { section: DialogSection; line: DialogLine; sectionIndex: number; lineIndex: number } | null {
  for (let si = 0; si < dialog.sections.length; si++) {
    const section = dialog.sections[si]
    const li = section.lines.findIndex((l) => l.id === lineId)
    if (li >= 0) return { section, line: section.lines[li], sectionIndex: si, lineIndex: li }
  }
  return null
}

function speakerSlot(dialog: Dialog, speaker: string): number {
  const names = uniqueSpeakersInDialog(dialog)
  const i = names.findIndex((n) => matchSpeakerName(n, speaker))
  return i >= 0 ? i : 0
}

const NARRATOR_NAME = /^(erzähler|erzählerin|narrator)$/i
const CHILD_LOOK =
  /\b(kind|kinder|child|kid|mädchen|boy|girl|schüler|schülerin|baby|teen|teenager|jugendlich\w*|adolescent\w*)\b|jährig/i

/**
 * Feste Stimme pro Person: Stelle unter den Sprechern gleichen Geschlechts,
 * Erzähler für sich, junge Stimmen nur, wenn ihr Aussehen ein Kind oder
 * Jugendliche unter 18 beschreibt.
 */
function chosenElevenId(dialog: Dialog, name: string): string {
  return lookupSpeakerRecord(dialog.speakerProfiles, name)?.elevenVoiceId?.trim() || ''
}

function voiceCast(dialog: Dialog, speaker: string, gender: 'male' | 'female'): VoiceCast {
  const narrator = NARRATOR_NAME.test(speaker.trim())
  // Gruppen («Beide») belegen keinen Platz: Den Chor sprechen die Figuren selbst.
  // Figuren mit eigener Wahl behalten ihren Platz, damit die anderen nicht nachrutschen.
  const same = uniqueSpeakersInDialog(dialog).filter(
    (name) =>
      !NARRATOR_NAME.test(name.trim()) &&
      !isGroupSpeaker(name) &&
      getSpeakerVoice(dialog, name).gender === gender,
  )
  const found = same.findIndex((name) => matchSpeakerName(name, speaker))
  // Nicht in der Liste (z. B. Geschlecht gerade erst geändert): eigener Platz am Ende, nie Platz 0 doppelt.
  const slot = found >= 0 ? found : same.length
  const avoid = uniqueSpeakersInDialog(dialog)
    .filter((name) => !matchSpeakerName(name, speaker))
    .map((name) => chosenElevenId(dialog, name))
    .filter(Boolean)
  const look = (dialog.stageLooks ?? []).find((item) => matchSpeakerName(item.name, speaker))?.appearance ?? ''
  const young = look.match(/(\d{1,2})\s*-?\s*(jährig|jahre|years)/i)
  const child = narrator ? false : CHILD_LOOK.test(look) && (!young || Number(young[1]) < 18)
  return { gender, slot, narrator, child, ...(avoid.length ? { avoid } : {}) }
}

function voiceSpeaker(
  line: Pick<DialogLine, 'kind' | 'speaker' | 'text' | 'cueImage'>,
): string {
  return spokenSpeakerName(line) || line.speaker
}

type SpokenMark = {
  engine: 'google' | 'elevenlabs'
  model: string
  voiceLabel: string
  /** Schon langsam gesprochen (ElevenLabs-Tempo unter 1). */
  slow?: boolean
}

function lineWithVoice(
  line: DialogLine,
  audioUrl: string,
  voice: SpeakerVoiceProfile,
  pace?: { seconds: number; pace: 'ok' | 'slow' },
  wordTimes?: number[],
  passId?: string,
  spoken?: SpokenMark,
): DialogLine {
  return {
    ...line,
    audioUrl,
    ...(wordTimes?.length ? { wordTimes } : {}),
    ...(pace
      ? {
          audioDurationSec: Math.round(pace.seconds * 10) / 10,
          audioPace: pace.pace,
        }
      : {}),
    audioVoice: {
      voiceName: voice.voiceName,
      promptHash: voicePromptHash(voice.voicePrompt || ''),
      ...(spoken
        ? { engine: spoken.engine, model: spoken.model, voiceLabel: spoken.voiceLabel, ...(spoken.slow ? { slow: true } : {}) }
        : {}),
    },
    audioRegenAt: Date.now(),
    ...(passId ? { audioRegenPass: passId } : {}),
  }
}

function googleMark(voiceName: string): SpokenMark {
  if (voiceName.includes('/')) {
    const [model, voiceLabel] = voiceName.split('/')
    return { engine: 'google', model: model || 'google', voiceLabel: voiceLabel || voiceName }
  }
  return { engine: 'google', model: 'google', voiceLabel: voiceName }
}

function wantsEleven(dialog: Dialog): boolean {
  if (dialog.speechEngine === 'google') return false
  return elevenSpeechReady()
}

/** Bei Zeilen mit höchstens drei Wörtern: der Satz davor in derselben Szene, als Zusammenhang für die Aussprache. */
function shortLineContext(
  dialog: { sections: Array<{ lines: Array<{ id: string; text?: string }> }> },
  lineId: string,
  speechText: string,
  always = false,
): string | undefined {
  if (!always && speechText.trim().split(/\s+/).filter(Boolean).length > 3) return undefined
  for (const section of dialog.sections) {
    const at = section.lines.findIndex((item) => item.id === lineId)
    if (at < 0) continue
    for (let i = at - 1; i >= 0; i--) {
      const text = (section.lines[i]?.text ?? '').trim()
      if (text && /\p{L}/u.test(text)) return text
    }
    return undefined
  }
  return undefined
}

async function speakLine(
  dialog: Dialog,
  lineId: string,
  speechText: string,
  voice: SpeakerVoiceProfile,
  speakerIdx: number,
  engine?: 'google' | 'elevenlabs',
  asSpeaker?: string,
  /** Zweiter Versuch nach einer schlechten Hörprobe: immer den Satz davor als Zusammenhang mitgeben. */
  withContext = false,
): Promise<{
  audioBase64: string
  seconds: number
  pace: 'ok' | 'slow'
  wordTimes?: number[]
  spoken: SpokenMark
}> {
  const line = dialog.sections.flatMap((section) => section.lines).find((item) => item.id === lineId)
  const thought = Boolean(line && lineIsThought(line))
  const direction = thought
    ? thoughtSpeechDirection(line ?? {})
    : line
      ? lineSpeechDirection(line)
      : 'natürlich, wie im Alltag'
  const request = {
    text: speechText,
    languageCode: isDariLanguage(dialog.targetLanguage) ? 'fa-AF' : dialog.targetLanguage,
    rate: TTS_STORAGE_SPEAKING_RATE,
    gender: voice.gender,
    speakerIndex: speakerIdx,
    voiceName: voice.voiceName,
    voicePrompt: `${voice.voicePrompt || ''} ${direction}. Natürliches Sprechtempo.`.trim(),
    pitch: 0,
  }
  const useEleven = engine ? engine === 'elevenlabs' : wantsEleven(dialog)
  if (useEleven) {
    const who = asSpeaker || (line ? voiceSpeaker(line) : '')
    const chosenId = lookupSpeakerRecord(dialog.speakerProfiles, who)?.elevenVoiceId?.trim() || ''
    const chosen = chosenId ? await elevenChosenVoice(dialog.targetLanguage, chosenId) : null
    const native =
      chosen ?? (await elevenNativeVoice(dialog.targetLanguage, voiceCast(dialog, who, voice.gender)))
    if (native) {
      try {
        const settings = deliveryVoiceSettings({ speechDelivery: line?.speechDelivery, thought, pace: learnerPace(dialog.storyMeta?.level) })
        const spoken = await elevenSpeakWithTimes(
          speechText,
          direction,
          native.id,
          dialog.targetLanguage,
          thought,
          settings,
          shortLineContext(dialog, lineId, speechText, withContext),
          line?.speechDelivery?.cue,
        )
        const seconds = mp3DurationSeconds(Uint8Array.from(Buffer.from(spoken.audioBase64, 'base64')))
        const accent = native.accent ? `, ${native.accent}` : ''
        return {
          audioBase64: spoken.audioBase64,
          seconds,
          pace: 'ok',
          wordTimes: spoken.wordTimes,
          spoken: { engine: 'elevenlabs', model: spoken.model, voiceLabel: `${native.name}${accent}`, ...(settings.speed < 0.95 ? { slow: true } : {}) },
        }
      } catch (err) {
        // Nicht still auf Google wechseln: sonst klingt dieselbe Person in jeder Zeile anders.
        console.error(`ElevenLabs hat nicht gesprochen (${native.name}).`, err)
        throw err instanceof Error ? err : new Error('ElevenLabs hat nicht gesprochen.')
      }
    }
    if (engine === 'elevenlabs') {
      throw new Error('ElevenLabs hat für diese Sprache keine muttersprachliche Stimme.')
    }
  }
  const gemini = usesGeminiTts(dialog.targetLanguage) || isGeminiTtsVoiceName(voice.voiceName)
  const spoken = await synthesizeSpeech(request)
  const mark = googleMark(spoken.voiceName)
  const secondsOf = (audioBase64: string) =>
    mp3DurationSeconds(Uint8Array.from(Buffer.from(audioBase64, 'base64')))
  // Dauer auch bei den klassischen Stimmen: die Abnahme misst damit das Tempo.
  if (!gemini) return { audioBase64: spoken.audioBase64, seconds: secondsOf(spoken.audioBase64), pace: 'ok', spoken: mark }
  const chars = speechCharCount(speechText)
  const median = paceMedian(paceSamples(dialog, lineId))
  let seconds = secondsOf(spoken.audioBase64)
  if (!paceTooSlow(charsPerSecond(chars, seconds), median)) {
    return { audioBase64: spoken.audioBase64, seconds, pace: 'ok', spoken: mark }
  }
  const again = await synthesizeSpeech(request)
  seconds = secondsOf(again.audioBase64)
  const pace = paceTooSlow(charsPerSecond(chars, seconds), median) ? 'slow' : 'ok'
  return { audioBase64: again.audioBase64, seconds, pace, spoken: googleMark(again.voiceName) }
}

async function speakForPerson(
  dialog: Dialog,
  line: DialogLine,
  speechText: string,
  speaker: string,
  withContext = false,
): Promise<{
  speaker: string
  audioBase64: string
  seconds: number
  pace: 'ok' | 'slow'
  wordTimes?: number[]
  spoken: SpokenMark
  voice: SpeakerVoiceProfile
}> {
  const speakerIdx = speakerSlot(dialog, speaker)
  const voice = getSpeakerVoice(dialog, speaker)
  const tts = await speakLine(dialog, line.id, speechText, voice, speakerIdx, undefined, speaker, withContext)
  return { speaker, voice, ...tts }
}

async function applySpokenLine(
  dialog: Dialog,
  line: DialogLine,
  speechText: string,
  passId: string | undefined,
  force: boolean,
  /** Ordner für die Aufnahmen. Sprachfassungen haben einen eigenen, damit nichts überschrieben wird. */
  audioDir: string = dialog.id,
): Promise<DialogLine> {
  const members = chorusSpeakers(dialog, line)
  if (members.length < 2) {
    const who = voiceSpeaker(line)
    let take = await speakForPerson(dialog, line, speechText, who)
    // Tonhöhe: Rutscht die Stimme in die falsche Lage (Mann klingt wie Frau), einmal neu sprechen.
    const pitch = await mp3PitchHz(take.audioBase64)
    if (!pitchFitsGender(pitch, take.voice.gender)) {
      try {
        const again = await speakForPerson(dialog, line, speechText, who)
        const pitch2 = await mp3PitchHz(again.audioBase64)
        if (pitchMiss(pitch2, again.voice.gender) < pitchMiss(pitch, take.voice.gender)) take = again
      } catch {
        /* Der erste Versuch bleibt. */
      }
    }
    // Hörprobe: eine KI hört die Aufnahme an. Klingt sie falsch, einmal mit Zusammenhang neu sprechen.
    const expected = (line.text ?? '').trim()
    let check = expected ? await hearLine(take.audioBase64, expected, dialog.targetLanguage) : null
    if (check && !check.ok) {
      try {
        const again = await speakForPerson(dialog, line, speechText, who, true)
        const second = await hearLine(again.audioBase64, expected, dialog.targetLanguage)
        if (second?.ok || !second) {
          take = again
          check = second ? { ...second, retried: true } : { ...check, retried: true }
        } else {
          check = { ...check, retried: true }
        }
      } catch {
        /* Der erste Versuch bleibt, die Abnahme meldet ihn. */
      }
    }
    const audioUrl = await uploadLineAudio(take.audioBase64, audioDir, line.id)
    const next = lineWithVoice(line, audioUrl, take.voice, take, take.wordTimes, passId, take.spoken)
    const rest: DialogLine = { ...next }
    delete rest.chorusAudio
    if (check) rest.audioCheck = check
    else delete rest.audioCheck
    return rest
  }
  const existing = force ? [] : [...(line.chorusAudio ?? [])]
  const first = members[0]
  if (
    !force &&
    line.audioUrl &&
    first &&
    !existing.some((item) => matchSpeakerName(item.speaker, first) && item.audioUrl)
  ) {
    existing.push({
      speaker: first,
      audioUrl: line.audioUrl,
      audioDurationSec: line.audioDurationSec,
    })
  }
  const takes: NonNullable<DialogLine['chorusAudio']> = []
  let next = line
  for (let i = 0; i < members.length; i++) {
    const name = members[i]!
    const have = existing.find((item) => matchSpeakerName(item.speaker, name) && item.audioUrl)
    if (have) {
      takes.push(have)
      if (i === 0 && !next.audioUrl) {
        next = { ...next, audioUrl: have.audioUrl, audioDurationSec: have.audioDurationSec }
      }
      continue
    }
    const take = await speakForPerson(dialog, line, speechText, name)
    const audioUrl = await uploadLineAudio(take.audioBase64, audioDir, line.id, i === 0 ? undefined : name)
    takes.push({
      speaker: name,
      audioUrl,
      audioDurationSec: Math.round(take.seconds * 10) / 10,
    })
    if (i === 0) {
      next = lineWithVoice(next, audioUrl, take.voice, take, take.wordTimes, passId, take.spoken)
    }
  }
  // Chor: die Hörprobe der früheren Aufnahme gilt nicht mehr.
  const { audioCheck: _old, ...chorus } = next
  void _old
  return { ...chorus, chorusAudio: takes }
}

/**
 * Eine Zeile einer Sprachfassung sprechen. view = der Film in dieser Sprache (viewFilmIn).
 * Speichert nichts im Film: Die Aufnahme liegt in dialog-audio/<film>/<sprache>/, die Zeile kommt zurück.
 */
export async function speakFassungLine(view: Dialog, lineId: string): Promise<DialogLine> {
  const found = findLineInDialog(view, lineId)
  if (!found) throw new Error('Zeile nicht gefunden.')
  if (inferDialogLineKind(found.line) === 'action') throw new Error('Handlung bleibt still — kein Sprachton.')
  const speechText = linePlaybackSpeech(found.line, view.targetLanguage, view.sourceLanguage).trim()
  if (!speechText) throw new Error('Diese Zeile hat noch keinen Text in dieser Sprache.')
  const dir = `${view.id}/${view.targetLanguage.trim().toLowerCase()}`
  return applySpokenLine(view, found.line, speechText, undefined, true, dir)
}

async function ensureSpeakerVoicesOnDialog(
  dialogId: string,
  userId: string,
  dialog: Dialog,
): Promise<Dialog> {
  const speakers = uniqueSpeakersInDialog(dialog)
  const gemini = usesGeminiTts(dialog.targetLanguage)
  const hasAll =
    dialog.speakerVoices &&
    speakers.every((s) => lookupSpeakerRecord(dialog.speakerVoices, s)?.voiceName)
  const needsGeminiRemap =
    gemini &&
    dialog.speakerVoices &&
    speakers.some((s) => !isGeminiTtsVoiceName(lookupSpeakerRecord(dialog.speakerVoices, s)?.voiceName))
  const needsMaleFix = speakers.some((s) => {
    const stored = lookupSpeakerRecord(dialog.speakerVoices, s)
    return (
      stored &&
      resolveSpeakerGender(s, 0, dialog.characterBible, dialog.speakerProfiles, dialog.stageLooks) === 'male' &&
      (stored.gender === 'female' || /kore|aoede|leda/i.test(stored.voiceName || ''))
    )
  })

  if (hasAll && !needsGeminiRemap && !needsMaleFix) {
    return dialog
  }
  const remapped = needsMaleFix
    ? speakers.filter((s) => {
        const stored = lookupSpeakerRecord(dialog.speakerVoices, s)
        return (
          stored &&
          resolveSpeakerGender(s, 0, dialog.characterBible, dialog.speakerProfiles, dialog.stageLooks) === 'male' &&
          (stored.gender === 'female' || /kore|aoede|leda/i.test(stored.voiceName || ''))
        )
      })
    : []
  const profiles = buildSpeakerVoiceProfiles(dialog)
  const merged = mergeVoiceProfilesIntoDialog(dialog, profiles)
  const patch =
    remapped.length > 0
      ? {
          ...merged,
          sections: dialog.sections.map((section) => ({
            ...section,
            lines: section.lines.map((line) =>
              remapped.some((s) => matchSpeakerName(s, line.speaker))
                ? { ...line, audioUrl: undefined, chorusAudio: undefined }
                : line,
            ),
          })),
        }
      : merged
  const updated = await updateDialog(dialogId, userId, patch)
  return updated ?? { ...dialog, ...patch }
}

export async function getOrCreateLineAudio(
  dialogId: string,
  userId: string,
  lineId: string,
  rate: number,
): Promise<{ audioUrl: string; cached: boolean; dialog: Dialog }> {
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)

  const found = findLineInDialog(dialog, lineId)
  if (!found) throw new Error('Zeile nicht gefunden.')
  if (inferDialogLineKind(found.line) === 'action') {
    throw new Error('Handlung bleibt still — kein Sprachton.')
  }

  const readySpeech = lineSpeechText(
    found.line,
    dialog.targetLanguage,
    dialog.sourceLanguage,
  ).trim()
  const speechText = linePlaybackSpeech(
    found.line,
    dialog.targetLanguage,
    dialog.sourceLanguage,
  ).trim()
  if (!speechText) throw new Error('Diese Zeile hat noch keine Zielsprache.')
  const chorusOk = chorusTakesReady(found.line, chorusSpeakers(dialog, found.line))
  if (
    found.line.audioUrl &&
    readySpeech &&
    !speechTextDiffersFromLineText(found.line) &&
    chorusOk
  ) {
    return { audioUrl: found.line.audioUrl, cached: true, dialog }
  }

  const spoken = await applySpokenLine(dialog, found.line, speechText, undefined, false)
  const sections = dialog.sections.map((section, si) =>
    si === found.sectionIndex
      ? {
          ...section,
          lines: section.lines.map((line, li) => (li === found.lineIndex ? spoken : line)),
        }
      : section,
  )

  const updated = await updateDialog(dialogId, userId, { sections })
  if (!updated) throw new Error('Dialog konnte nicht gespeichert werden.')

  return { audioUrl: spoken.audioUrl || found.line.audioUrl || '', cached: false, dialog: updated }
}

export interface EnsureAudioProgress {
  total: number
  done: number
  generated: number
  skipped: number
}

export async function ensureDialogAudio(
  dialogId: string,
  userId: string,
  rate: number,
  options?: { force?: boolean; lineIds?: string[]; limit?: number; passId?: string; callIndex?: number },
): Promise<{
  dialog: Dialog
  generated: number
  skipped: number
  failedIds: string[]
  freshIds: string[]
  /** Gewünscht, aber in diesem Aufruf nicht mehr gesprochen (z. B. ein Chor, der drei Stimmen braucht). */
  leftIds: string[]
  capped: boolean
}> {
  const force = options?.force === true
  const passId = cleanAudioPassId(options?.passId)
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  const speechCount = speechLineIds(dialog).length
  const allowed = audioEnsureCallCap(speechCount)
  const callIndex = options?.callIndex
  if (callIndex != null && allowed > 0 && callIndex > allowed) {
    return { dialog, generated: 0, skipped: 0, failedIds: [], freshIds: [], leftIds: [], capped: true }
  }

  if (!dialog.regieReport?.voiceLookAt) {
    try {
      dialog = (await runFilmRegie(dialogId, userId, null, 'voice')).dialog
    } catch {
      /* Stimmen trotzdem. */
    }
  }

  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)

  const all = dialog.sections.flatMap((section) => section.lines)
  const scope = options?.lineIds?.filter(Boolean)
  const scopeSet = scope?.length ? new Set(scope) : null
  const now = Date.now()
  const freshIds: string[] = []
  const pool = all.filter((line) => {
    if (scopeSet && !scopeSet.has(line.id)) return false
    if (lineFreshThisPass(line, passId ? { passId } : { now })) {
      freshIds.push(line.id)
      return false
    }
    return true
  })
  const picked = linesPendingAudio(pool, {
    targetLanguage: dialog.targetLanguage,
    sourceLanguage: dialog.sourceLanguage,
    force,
    limit: options?.limit ?? TTS_ENSURE_BATCH,
    dialog,
  })
  let generated = 0
  const failedIds: string[] = []

  for (const line of picked.batch) {
    const speechText = linePlaybackSpeech(line, dialog.targetLanguage, dialog.sourceLanguage).trim()
    if (!speechText) {
      failedIds.push(line.id)
      continue
    }
    try {
      const spoken = await applySpokenLine(dialog, line, speechText, passId, force)
      generated++
      const sections = dialog.sections.map((sec) => ({
        ...sec,
        lines: sec.lines.map((l) => (l.id === line.id ? spoken : l)),
      }))
      const updated = await updateDialog(dialogId, userId, { sections })
      if (updated) dialog = updated
    } catch (err) {
      console.error(
        `Ton für Zeile ${line.id} (${line.speaker}) nicht gemacht:`,
        err instanceof Error ? err.message : err,
      )
      failedIds.push(line.id)
    }
  }

  const spokenNow = new Set(picked.batch.map((line) => line.id))
  const leftIds = picked.pending.map((line) => line.id).filter((id) => !spokenNow.has(id))
  const reportedFailed = passId ? failedIds : [...new Set([...failedIds, ...freshIds])]
  return { dialog, generated, skipped: picked.skipped, failedIds: reportedFailed, freshIds, leftIds, capped: false }
}

/** Ersetzt Audio nur für einen Sprecher (z. B. nach Stimm-/Geschlechtsänderung). */
export async function regenerateSpeakerAudio(
  dialogId: string,
  userId: string,
  speaker: string,
): Promise<{ dialog: Dialog; generated: number }> {
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)

  let generated = 0
  const now = Date.now()
  for (const section of dialog.sections) {
    for (const line of section.lines) {
      const inChorus = chorusSpeakers(dialog, line).some((name) => matchSpeakerName(name, speaker))
      if (!lineBelongsToSpeaker(line, speaker) && !inChorus) continue
      if (inferDialogLineKind(line) === 'action') continue
      const speechText = linePlaybackSpeech(line, dialog.targetLanguage, dialog.sourceLanguage)
      if (!speechText) continue
      if (lineFreshThisPass(line, { now })) continue

      const spoken = inChorus && !lineBelongsToSpeaker(line, speaker)
        ? await applySpokenLine(
            dialog,
            { ...line, chorusAudio: (line.chorusAudio ?? []).filter((item) => !matchSpeakerName(item.speaker, speaker)) },
            speechText,
            undefined,
            false,
          )
        : await applySpokenLine(dialog, line, speechText, undefined, true)
      generated++

      const sections = dialog.sections.map((sec) => ({
        ...sec,
        lines: sec.lines.map((l) => (l.id === line.id ? spoken : l)),
      }))
      const updated = await updateDialog(dialogId, userId, { sections })
      if (updated) dialog = updated
    }
  }

  return { dialog, generated }
}

export type HeardTake = { audioBase64: string; model: string; voiceLabel: string; engine: 'google' | 'elevenlabs' }

/** Eine Zeile mit Google und mit ElevenLabs. Speichert die Geschichte nicht. */
export async function hearLineBoth(
  dialogId: string,
  userId: string,
  lineId: string,
): Promise<{ google: HeardTake; eleven: HeardTake | { error: string } }> {
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')
  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)
  const found = findLineInDialog(dialog, lineId)
  if (!found) throw new Error('Zeile nicht gefunden.')
  const speechText = linePlaybackSpeech(found.line, dialog.targetLanguage, dialog.sourceLanguage).trim()
  if (!speechText) throw new Error('Diese Zeile hat noch keine Zielsprache.')
  const who = voiceSpeaker(found.line)
  const speakerIdx = speakerSlot(dialog, who)
  const voice = getSpeakerVoice(dialog, who)
  const google = await speakLine(dialog, lineId, speechText, voice, speakerIdx, 'google')
  let eleven: HeardTake | { error: string }
  try {
    const spoken = await speakLine(dialog, lineId, speechText, voice, speakerIdx, 'elevenlabs')
    eleven = {
      audioBase64: spoken.audioBase64,
      model: spoken.spoken.model,
      voiceLabel: spoken.spoken.voiceLabel,
      engine: 'elevenlabs',
    }
  } catch (err) {
    eleven = { error: err instanceof Error ? err.message : 'ElevenLabs hat nicht gesprochen.' }
  }
  return {
    google: {
      audioBase64: google.audioBase64,
      model: google.spoken.model,
      voiceLabel: google.spoken.voiceLabel,
      engine: 'google',
    },
    eleven,
  }
}
