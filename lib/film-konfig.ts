import { regieContentWithModel, regieJsonWithModel } from './ai.js'
import { extractJsonObject } from '../shared/film-still-pack.js'
import { getDialog, updateDialog } from './firestore.js'
import { planFilmPanel, stillFilmPanel } from './film-storyboard.js'
import { normalizeFilmStoryboard, isFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import type { Dialog, UserProfile } from '../shared/types.js'
import {
  type KonfigAttachment,
  type KonfigChatTurn,
  type KonfigPromptBundle,
  type KonfigWorkbenchMode,
  ensureRoomPlatePaintEn,
  KONFIG_CHAT_RETRY_DE,
  konfigKeyPanel,
  konfigKeyPerson,
  konfigKeyPlace,
  normalizeKonfigState,
} from '../shared/film-konfig.js'
import type { FilmContinuity, FilmContinuityPerson, FilmContinuityPlace, RegiebuchEdit } from '../shared/film-continuity.js'
import {
  placeLookDeDialogConflicts,
  regiebuchFromContinuity,
  tidyContinuity,
} from '../shared/film-continuity.js'
import { regiebuchFilm } from './film-storyboard.js'
import { storyTextForContinuity } from './film-continuity.js'
import type { FilmRegiePlan } from '../shared/film-regie-plan.js'
import { uploadDialogImage } from './image-storage.js'
import { judgePortraitPlate, paintRoomPlate } from './film-continuity.js'
import {
  portraitFor,
  portraitLookKey,
  withPortraitStamp,
  type FilmPortraitStamp,
} from '../shared/film-portrait-plate.js'
import { roomPlateFor, withRoomPlate, type FilmRoomPlate } from '../shared/film-room-plate.js'
import { listStoryAssets, saveStoryAsset } from './story-library.js'
import { catalogCastWithAsset } from '../shared/catalog-cast.js'
import { applyPanelRefApproval } from '../shared/film-ref-approval.js'
import { characterPlateTags, roomPlateTags } from '../shared/catalog-order.js'
import { generateStoryCharacter } from './story-asset-gen.js'
import { DEFAULT_STORY_ART_STYLE, isStoryArtStyleId, paintingStyleId } from '../shared/story-art-styles.js'
import { CHARACTER_REFERENCE_LINE } from '../shared/reference-catalog.js'
import { imagePartFromUrl } from './film-image-parts.js'
import {
  KONFIG_MALER_IMAGE_DE,
  catalogCastFromActiveRefs,
  formatKonfigAttachLineForRegie,
  formatKonfigAttachSummaryDe,
  konfigAttachRefCode,
  konfigEffectiveLookEnPerson,
  konfigEffectiveLookEnPlace,
  normalizeActiveRefs,
  type FilmKonfigActiveRefs,
  type FilmKonfigRegiebuchSyncProposal,
} from '../shared/film-konfig-active.js'

const CHAT_FIGURE = `Du bist die Regie. Jean-Marie plant das Aussehen einer Figur (Stammbild), bevor der Maler läuft.
Sprich Deutsch, kurz, eine Frage nach der anderen wenn etwas offen ist.
Wenn «${KONFIG_MALER_IMAGE_DE}» das letzte Ergebnis vom Maler ist: beschreibe in replyDe zuerst, was du auf dem Bild siehst, und vergleiche mit der AKTIVEN REFERENZ (Katalog/Stammbild). Das Regiebuch kann noch alt sein — für paintEn gilt die aktive Referenz, bis Jean-Marie «Ins Regiebuch übernehmen» sagt.
Erkläre im Chat, wofür jedes Anhang-Foto gilt — nutze Ref-A, Ref-B, niemals «Bild 1» (das sind Szenenbildnummern auf dem Board).
Aktualisiere paintEn (englischer Auftrag an den Maler: Ganzkörper von vorne, neutraler Hintergrund, Haare, Kleidung, Alter, Haut, was sie tragen — konkret mit Farben).
attachmentsSummaryDe: ein deutscher Satz mit Ref-A/B, was jedes Foto mitmacht.
Nur JSON: { "replyDe": "", "paintEn": "", "attachmentsSummaryDe": "", "attachmentNotes": [{ "index": 1, "noteDe": "" }] }`

const CHAT_ROOM = `Du bist die Regie. Jean-Marie plant das Raumbild: der Raum MIT Möbeln und Farben, aber ohne Personen, bevor der Maler läuft.
Sprich Deutsch, einfach. Frage nach, wenn Möbel oder Wände unklar sind.
Wenn «${KONFIG_MALER_IMAGE_DE}» da ist: beschreibe in replyDe zuerst nüchtern Wandfarbe, Tapete, Möbel, Fenster, Perspektive. Vergleiche AKTIVE REFERENZ (Katalog/Raumbild) mit dem Regiebuch — wenn das Buch z.B. gelbe Wände sagt, die Referenz aber grün ist, gilt für paintEn die Referenz; erwähne den Unterschied und schlage lookDeSync vor.
Widerspricht etwas dem Dialog (z.B. «roter Teppich»), warne — noch nichts überschreiben ohne «Ins Regiebuch übernehmen».
paintEn: vollständiger englischer Auftrag — möblierter Raum wie AKTIVE REFERENZ, NO people; Kamera Augenhöhe innen, Weitwinkel; KEIN Isometric/Puppenhaus.
lookDeSync: nur wenn Jean-Marie bestätigt oder klar sagt, wie es im Regiebuch heissen soll — sonst leer.
attachmentsSummaryDe mit Ref-A/B, nicht «Bild n».
Nur JSON: { "replyDe": "", "paintEn": "", "lookDeSync": "", "attachmentsSummaryDe": "", "attachmentNotes": [{ "index": 1, "noteDe": "" }] }`

const CHAT_STILL = `Du bist die Regie. Jean-Marie plant EIN Szenenbild (Standbild), bevor der Maler läuft.
Du kennst den Satz, aktive Katalog-Referenzen (Stammbilder, Raumbilder) und das Regiebuch — für den Maler zählen die aktiven Referenzen zuerst.
Wenn «${KONFIG_MALER_IMAGE_DE}» da ist: beschreibe in replyDe, was du siehst und ob es zum Satz passt; passe paintEn und cameraDe an.
Anhänge heissen Ref-A, Ref-B — nicht «Bild 1/2» (Szenenbilder sind nummeriert als Szenenbild n).
paintEn: vollständiger englischer Auftrag (Ort, wer da ist, Kamera, Ausdruck — kein Puppenhaus).
cameraDe: kurzer deutscher Satz zur Kamera.
Nur JSON: { "replyDe": "", "paintEn": "", "cameraDe": "", "attachmentsSummaryDe": "", "attachmentNotes": [{ "index": 1, "noteDe": "" }] }`

const KONFIG_REGIE_JSON_STRICT = `Gib NUR ein JSON-Objekt zurück — kein Markdown, kein Text davor oder danach. Alle Felder mit doppelten Anführungszeichen.`

const KONFIG_JSON_INVALID_LOG = 'JSON der KI war ungültig.'

type KonfigRegieJson = {
  replyDe?: string
  paintEn?: string
  cameraDe?: string
  lookDeSync?: string
  attachmentsSummaryDe?: string
  attachmentNotes?: Array<{ index: number; noteDe: string }>
}

function konfigInvalidJsonError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '')
  return new RegExp(KONFIG_JSON_INVALID_LOG.replace('.', '\\.'), 'i').test(msg)
}

function salvageKonfigRegie(
  obj: Record<string, unknown> | null,
  base: KonfigPromptBundle,
  hadMalerImage: boolean,
): { value: KonfigRegieJson; fromModel: boolean } {
  const replyFromModel = typeof obj?.replyDe === 'string' ? obj.replyDe.trim() : ''
  if (replyFromModel) {
    return {
      fromModel: true,
      value: {
        replyDe: replyFromModel,
        paintEn: typeof obj?.paintEn === 'string' ? obj.paintEn.trim() : base.paintEn,
        cameraDe: typeof obj?.cameraDe === 'string' ? obj.cameraDe.trim() : base.cameraDe,
        lookDeSync: typeof obj?.lookDeSync === 'string' ? obj.lookDeSync.trim() : undefined,
        attachmentsSummaryDe:
          typeof obj?.attachmentsSummaryDe === 'string' ? obj.attachmentsSummaryDe.trim() : base.attachmentsSummaryDe,
        attachmentNotes: Array.isArray(obj?.attachmentNotes)
          ? (obj.attachmentNotes as KonfigRegieJson['attachmentNotes'])
          : undefined,
      },
    }
  }
  const paintEn = typeof obj?.paintEn === 'string' && obj.paintEn.trim() ? obj.paintEn.trim() : base.paintEn
  return {
    fromModel: false,
    value: {
      replyDe: hadMalerImage
        ? `Ich sehe dein ${KONFIG_MALER_IMAGE_DE}, konnte die Antwort aber nicht lesen. Bitte dieselbe Nachricht mit «Nochmal senden» — der Prompt steht noch.`
        : 'Die Antwort war unleserlich. Bitte «Nochmal senden».',
      paintEn,
      cameraDe: typeof obj?.cameraDe === 'string' ? obj.cameraDe.trim() : base.cameraDe,
      lookDeSync: typeof obj?.lookDeSync === 'string' ? obj.lookDeSync.trim() : undefined,
      attachmentsSummaryDe: base.attachmentsSummaryDe,
    },
  }
}

async function konfigRegieChatJson(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }>,
  base: KonfigPromptBundle,
  hadMalerImage: boolean,
): Promise<{ value: KonfigRegieJson; model: string; noteDe?: string; needsRetry: boolean; parseError?: string }> {
  const opts = { temperature: 0.35, timeoutMs: 118_000 }
  try {
    const { value, model, noteDe } = await regieJsonWithModel<KonfigRegieJson>(system, user, images, opts)
    return { value, model, noteDe, needsRetry: false }
  } catch (err) {
    if (!konfigInvalidJsonError(err)) throw err
    const cause = err instanceof Error ? err.cause : undefined
    const detail =
      cause instanceof Error
        ? cause.message
        : err instanceof Error
          ? err.message
          : String(err)
    console.error('[konfig-chat] JSON ungültig, Versuch 2', { detail: detail.slice(0, 500), hadMalerImage })
    try {
      const strictSystem = `${system}\n\n${KONFIG_REGIE_JSON_STRICT}`
      const strictUser = `${user}\n\nAntwort: nur gültiges JSON.`
      const { value, model, noteDe } = await regieJsonWithModel<KonfigRegieJson>(
        strictSystem,
        strictUser,
        images,
        { ...opts, temperature: 0.12 },
      )
      return { value, model, noteDe, needsRetry: false }
    } catch (err2) {
      if (!konfigInvalidJsonError(err2)) throw err2
      console.error('[konfig-chat] JSON Versuch 2 fehlgeschlagen, Rohtext', {
        detail: err2 instanceof Error ? err2.message.slice(0, 300) : err2,
      })
      let rawText = ''
      try {
        const { text, model, noteDe } = await regieContentWithModel(
          `${system}\n\n${KONFIG_REGIE_JSON_STRICT}`,
          user,
          images,
          { ...opts, temperature: 0.08 },
        )
        rawText = text
        const obj = extractJsonObject(text)
        const salvaged = salvageKonfigRegie(obj, base, hadMalerImage)
        return {
          value: salvaged.value,
          model,
          noteDe,
          needsRetry: !salvaged.fromModel,
          parseError: detail.slice(0, 400),
        }
      } catch (err3) {
        console.error('[konfig-chat] Rohtext fehlgeschlagen', err3)
      }
      const salvaged = salvageKonfigRegie(extractJsonObject(rawText), base, hadMalerImage)
      return {
        value: salvaged.value,
        model: 'konfig-fallback',
        needsRetry: true,
        parseError: detail.slice(0, 400),
      }
    }
  }
}

function formatKonfigAttachmentsDe(attachments: KonfigAttachment[], hasMalerImage: boolean): string {
  return formatKonfigAttachLineForRegie(attachments, hasMalerImage)
}

function boardWithBundle(board: FilmStoryboard, bundle: KonfigPromptBundle): FilmStoryboard {
  const konfig = normalizeKonfigState(board.konfig)
  return {
    ...board,
    konfig: { ...konfig, bundles: { ...konfig.bundles, [bundle.key]: bundle } },
    updatedAt: new Date().toISOString(),
  }
}

function bundleFor(
  board: FilmStoryboard,
  key: string,
  kind: KonfigPromptBundle['kind'],
  target: string,
): KonfigPromptBundle {
  const existing = board.konfig?.bundles[key]
  if (existing) return existing
  return {
    key,
    kind,
    target,
    chat: [],
    paintEn: '',
    attachments: [],
    attachmentsSummaryDe: '',
    updatedAt: new Date().toISOString(),
  }
}

async function chatImages(attachments: KonfigAttachment[]) {
  const parts = await Promise.all(
    attachments.slice(0, 6).map((a) => imagePartFromUrl(a.url, { timeoutMs: 12_000, maxWidth: 512 })),
  )
  return parts.filter(Boolean) as Array<{ mimeType: string; data: string }>
}

function mergeAttachmentLabels(
  attachments: KonfigAttachment[],
  notes: Array<{ index: number; noteDe: string }> | undefined,
): KonfigAttachment[] {
  if (!notes?.length) return attachments
  return attachments.map((a, i) => {
    const note = notes.find((n) => n.index === i + 1)
    return note?.noteDe?.trim() ? { ...a, labelDe: note.noteDe.trim() } : a
  })
}

function konfigImageUrl(
  board: FilmStoryboard,
  bundle: KonfigPromptBundle,
): string | undefined {
  if (bundle.lastResultUrl?.startsWith('http')) return bundle.lastResultUrl
  const continuity = board.continuity
  if (bundle.kind === 'person' && continuity) {
    return portraitFor(continuity.portraitStamps, bundle.target)?.url
  }
  if (bundle.kind === 'place' && continuity) {
    return roomPlateFor(continuity.plates, bundle.target)?.url
  }
  if (bundle.kind === 'panel') {
    return board.panels.find((p) => p.id === bundle.target)?.stillUrl
  }
  return undefined
}

function formatKonfigChatHistory(turns: KonfigChatTurn[]): string {
  if (!turns.length) return ''
  return turns
    .slice(-14)
    .map((t) => `${t.role === 'user' ? 'Jean-Marie' : 'Regie'}: ${t.text}`)
    .join('\n')
}

async function buildKonfigChatImages(
  attachments: KonfigAttachment[],
  lastPaintedUrl: string | undefined,
): Promise<{ parts: Array<{ mimeType: string; data: string }>; malerPartMissing?: boolean }> {
  const out: Array<{ mimeType: string; data: string }> = []
  let malerPartMissing = false
  if (lastPaintedUrl?.startsWith('http')) {
    const part = await imagePartFromUrl(lastPaintedUrl, { timeoutMs: 15_000, maxWidth: 768 })
    if (part) out.push(part)
    else {
      malerPartMissing = true
      console.error('[konfig-chat] Malerbild nicht ladbar', { url: lastPaintedUrl.slice(0, 120) })
    }
  }
  const maxAttach = lastPaintedUrl ? 5 : 6
  const attachParts = await chatImages(attachments.slice(0, maxAttach))
  return { parts: [...out, ...attachParts], ...(malerPartMissing ? { malerPartMissing: true } : {}) }
}

export async function konfigChat(
  dialogId: string,
  userId: string,
  mode: KonfigWorkbenchMode,
  target: string,
  userMessage: string,
  attachments: KonfigAttachment[],
  profile?: UserProfile | null,
): Promise<{
  dialog: Dialog
  board: FilmStoryboard
  bundle: KonfigPromptBundle
  chatWarnDe?: string
  chatNeedsRetry?: boolean
}> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const continuity = board.continuity ? tidyContinuity(board.continuity) : undefined
  const msg = userMessage.trim()
  if (!msg) throw new Error('Bitte kurz schreiben, was sich ändern soll.')

  const library = await listStoryAssets(userId).catch(() => [] as StoryLibraryAsset[])
  const active = normalizeActiveRefs(board.konfig)

  let key: string
  let kind: KonfigPromptBundle['kind']
  let system: string
  let context: string

  if (mode === 'figures') {
    const person = continuity?.people.find((p) => p.name.trim().toLowerCase() === target.trim().toLowerCase())
    if (!person) throw new Error(`«${target}» steht nicht im Regiebuch.`)
    key = konfigKeyPerson(person.name)
    kind = 'person'
    system = CHAT_FIGURE
    const baseB = bundleFor(board, key, kind, person.name)
    const effectiveEn = konfigEffectiveLookEnPerson(person, continuity, active, library, baseB.paintEn)
    context = [
      `Person: ${person.name}`,
      `AKTIVE REFERENZ (gilt für Maler): ${effectiveEn}`,
      `Regiebuch (Englisch, kann alt sein): ${person.lookEn}`,
      person.lookDe ? `Regiebuch (Deutsch): ${person.lookDe}` : '',
      continuity?.situationDe ? `Lage: ${continuity.situationDe}` : '',
      `Bisheriger Maler-Prompt: ${baseB.paintEn || effectiveEn}`,
      `Jean-Marie schreibt: ${msg}`,
    ]
      .filter(Boolean)
      .join('\n')
  } else if (mode === 'rooms') {
    const place = continuity?.places.find((p) => p.name.trim().toLowerCase() === target.trim().toLowerCase())
    if (!place) throw new Error(`Ort «${target}» steht nicht im Regiebuch.`)
    key = konfigKeyPlace(place.name)
    kind = 'place'
    system = CHAT_ROOM
    const baseB = bundleFor(board, key, kind, place.name)
    const effectiveEn = konfigEffectiveLookEnPlace(
      place,
      continuity,
      active,
      library,
      baseB.paintEn,
      baseB.lookDePending,
    )
    context = [
      `Ort: ${place.name}`,
      `AKTIVE REFERENZ (gilt für Maler): ${effectiveEn}`,
      `Regiebuch (Englisch, kann alt sein): ${place.lookEn}`,
      place.lookDe ? `Regiebuch (Deutsch): ${place.lookDe}` : '',
      baseB.lookDePending ? `Vorschlag fürs Regiebuch (noch nicht übernommen): ${baseB.lookDePending}` : '',
      `Bisheriger Maler-Prompt: ${baseB.paintEn || effectiveEn}`,
      `Jean-Marie: ${msg}`,
    ]
      .filter(Boolean)
      .join('\n')
  } else {
    const panel = board.panels.find((p) => p.id === target)
    if (!panel) throw new Error('Bild nicht gefunden.')
    key = konfigKeyPanel(panel.id)
    kind = 'panel'
    system = CHAT_STILL
    const scene = board.scenes.find((s) => s.id === panel.sceneId)
    context = [
      continuity ? `Regiebuch:\n${continuity.situationDe}\n${continuity.people.map((p) => `${p.name}: ${p.lookDe ?? p.lookEn}`).join('\n')}` : '',
      `Szene: ${scene?.title ?? panel.sceneId}`,
      `Satz zum Bild: ${panel.caption}`,
      panel.directorNote ? `Regie-Notiz: ${panel.directorNote}` : '',
      `Bisheriger Maler-Prompt: ${bundleFor(board, key, kind, panel.id).paintEn}`,
      `Jean-Marie: ${msg}`,
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  const base = bundleFor(board, key, kind, target)
  const lastPaintedUrl = base.lastResultUrl?.startsWith('http') ? base.lastResultUrl : undefined
  const attachLine = `Anhänge: ${formatKonfigAttachmentsDe(attachments, Boolean(lastPaintedUrl))}`
  context = [attachLine, context].join(kind === 'panel' ? '\n\n' : '\n')
  const history = formatKonfigChatHistory(base.chat)
  const imageContext = lastPaintedUrl
    ? [
        `${KONFIG_MALER_IMAGE_DE} = letztes Ergebnis vom Maler. Weitere Fotos = Ref-A, Ref-B (keine Szenenbild-Nummern).`,
        'Jean-Marie will oft genau dieses Bild besprechen (z.B. falsche Perspektive, andere Wandfarbe).',
        `Wenn ${KONFIG_MALER_IMAGE_DE} da ist: in replyDe zuerst beschreiben, was du siehst, dann aktive Referenz mit Regiebuch vergleichen.`,
      ].join(' ')
    : ''
  const contextWithPainted = [imageContext, history ? `Bisheriger Chat:\n${history}` : '', context]
    .filter(Boolean)
    .join('\n\n')

  const { parts: images, malerPartMissing } = await buildKonfigChatImages(attachments, lastPaintedUrl)
  const contextForRegie = malerPartMissing
    ? `${contextWithPainted}\n\nHinweis: ${KONFIG_MALER_IMAGE_DE} konnte technisch nicht geladen werden — bitte trotzdem auf Jean-Maries Worte eingehen; sag kurz Bescheid.`
    : contextWithPainted
  const hadMalerImage = Boolean(lastPaintedUrl && !malerPartMissing && images.length > 0)
  const { value, needsRetry, parseError } = await konfigRegieChatJson(
    system,
    contextForRegie,
    images,
    base,
    hadMalerImage,
  )
  const chatWarnDe = needsRetry ? KONFIG_CHAT_RETRY_DE : undefined
  if (parseError) console.error('[konfig-chat] endgültiger Parse-Fehler', { parseError })

  const nextAttachments = mergeAttachmentLabels(attachments, value.attachmentNotes)
  const chat: KonfigChatTurn[] = [
    ...base.chat,
    { role: 'user', text: msg, at: new Date().toISOString() },
    {
      role: 'regie',
      text: typeof value.replyDe === 'string' ? value.replyDe.trim() : '…',
      at: new Date().toISOString(),
    },
  ]
  let nextPaintEn = typeof value.paintEn === 'string' ? value.paintEn.trim() : base.paintEn
  if (kind === 'place') nextPaintEn = ensureRoomPlatePaintEn(nextPaintEn)
  const lookDeSync = typeof value.lookDeSync === 'string' ? value.lookDeSync.trim() : ''
  let lookDeConflictDe: string | undefined
  if (kind === 'place' && lookDeSync && continuity) {
    const place = continuity.places.find(
      (p) => p.name.trim().toLowerCase() === target.trim().toLowerCase(),
    )
    const dialogText = storyTextForContinuity(dialog, board)
    const conflicts = place
      ? placeLookDeDialogConflicts(dialogText, place.lookDe ?? '', lookDeSync)
      : []
    lookDeConflictDe = conflicts.length ? conflicts.join(' ') : undefined
  }
  const bundle: KonfigPromptBundle = {
    ...base,
    key,
    kind,
    target,
    chat,
    paintEn: nextPaintEn,
    cameraDe: typeof value.cameraDe === 'string' ? value.cameraDe.trim() : base.cameraDe,
    attachments: nextAttachments,
    attachmentsSummaryDe:
      typeof value.attachmentsSummaryDe === 'string' && value.attachmentsSummaryDe.trim()
        ? value.attachmentsSummaryDe.trim()
        : formatKonfigAttachSummaryDe(nextAttachments, Boolean(lastPaintedUrl)) || base.attachmentsSummaryDe,
    ...(kind === 'place' && lookDeSync
      ? { lookDePending: lookDeSync, lookDeConflictDe }
      : kind === 'place'
        ? { lookDePending: base.lookDePending, lookDeConflictDe: base.lookDeConflictDe }
        : {}),
    updatedAt: new Date().toISOString(),
  }
  board = boardWithBundle(board, bundle)
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Konfig konnte nicht gespeichert werden.')
  }
  let outDialog = updated
  let outBoard = normalizeFilmStoryboard(updated.filmStoryboard)
  let outBundle = bundle
  if (
    kind === 'place' &&
    lookDeSync &&
    /\bso\s+ins\s+regiebuch\b/i.test(msg)
  ) {
    const applied = await konfigApplyLookDe(dialogId, userId, key, {
      force: /\btrotzdem\b/i.test(msg),
      profile,
    })
    outDialog = applied.dialog
    outBoard = applied.board
    outBundle = outBoard.konfig?.bundles[key] ?? outBundle
    if (applied.conflicts?.length && !/\btrotzdem\b/i.test(msg)) {
      outBundle = { ...outBundle, lookDeConflictDe: applied.conflicts.join(' ') }
    }
  }
  return { dialog: outDialog, board: outBoard, bundle: outBundle, chatWarnDe, chatNeedsRetry: needsRetry || undefined }
}

export async function konfigUploadAttach(
  dialogId: string,
  userId: string,
  dataUrl: string,
  labelDe: string,
  profile?: UserProfile | null,
): Promise<{ url: string; attachment: KonfigAttachment }> {
  await getDialog(dialogId, userId, profile)
  const url = await uploadDialogImage(dataUrl, dialogId, `konfig-${Date.now().toString(36)}`)
  const attachment: KonfigAttachment = {
    id: `paste-${Date.now().toString(36)}`,
    labelDe: labelDe.trim() || 'Eingefügtes Foto',
    url,
    source: 'paste',
  }
  return { url, attachment }
}

export async function konfigSaveBundle(
  dialogId: string,
  userId: string,
  bundle: KonfigPromptBundle,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = boardWithBundle(normalizeFilmStoryboard(dialog.filmStoryboard), {
    ...bundle,
    updatedAt: new Date().toISOString(),
  })
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Speichern fehlgeschlagen.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

async function styleForDialog(dialog: Dialog, styleId?: string) {
  const fromBody = styleId && isStoryArtStyleId(styleId) ? styleId : undefined
  const fromDialog =
    dialog.paintStyleId && isStoryArtStyleId(dialog.paintStyleId) ? dialog.paintStyleId : undefined
  return paintingStyleId(fromBody || fromDialog || DEFAULT_STORY_ART_STYLE)
}

export async function konfigPaint(
  dialogId: string,
  userId: string,
  bundleKey: string,
  styleId: string | undefined,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; noteDe: string }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  let bundle = board.konfig?.bundles[bundleKey]
  if (!bundle) throw new Error('Kein Prompt gespeichert. Zuerst mit der Regie planen.')
  if (!bundle.paintEn.trim()) throw new Error('Der Prompt an den Maler ist noch leer.')
  const paintEn =
    bundle.kind === 'place' ? ensureRoomPlatePaintEn(bundle.paintEn) : bundle.paintEn.trim()
  if (paintEn !== bundle.paintEn.trim()) {
    bundle = { ...bundle, paintEn }
    board = boardWithBundle(board, bundle)
  }
  const style = await styleForDialog(dialog, styleId)
  const continuity = board.continuity
  if (!continuity) throw new Error('Zuerst Regiebuch: Die Regie muss die Geschichte lesen.')

  const approved: KonfigPromptBundle = {
    ...bundle,
    approvedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  board = boardWithBundle(board, approved)

  if (bundle.kind === 'person') {
    const person = continuity.people.find(
      (p) => p.name.trim().toLowerCase() === bundle.target.trim().toLowerCase(),
    )
    if (!person) throw new Error('Person nicht im Regiebuch.')
    const refUrl = bundle.attachments[0]?.url
    const description = `${bundle.paintEn}\n${CHARACTER_REFERENCE_LINE}`
    const drawn = await generateStoryCharacter(
      description,
      person.name,
      isStoryArtStyleId(style) ? style : undefined,
      'standing',
      'front',
      'relaxed',
      refUrl,
      undefined,
      'standing-front',
      false,
      false,
    )
    const saved = await saveStoryAsset(userId, {
      type: 'character',
      name: person.name,
      description: bundle.paintEn,
      imageUrl: drawn.imageUrl,
      tags: characterPlateTags(isStoryArtStyleId(style) ? style : undefined, bundle.paintEn),
      styleId: isStoryArtStyleId(style) ? style : undefined,
      prompt: drawn.prompt,
      legPoseId: 'standing',
      headAngleId: 'front',
      armPoseId: 'relaxed',
    })
    const checked = await judgePortraitPlate({
      url: saved.imageUrl as string,
      name: person.name,
      lookEn: person.lookEn,
    })
    const old = portraitFor(continuity.portraitStamps, person.name)
    const stamp: FilmPortraitStamp = {
      name: person.name,
      lookKey: portraitLookKey(person.lookEn),
      url: saved.imageUrl as string,
      assetId: saved.id,
      tries: (old?.tries ?? 0) + 1,
      byUser: true,
      hintDe: bundle.attachmentsSummaryDe || undefined,
      at: new Date().toISOString(),
      ...(checked
        ? { checked: true, ok: checked.ok, noteDe: checked.noteDe, fixEn: checked.fixEn, model: checked.model }
        : { checked: true, ok: true, noteDe: 'Neu über Konfig gemalt.' }),
    }
    board = {
      ...board,
      continuity: {
        ...continuity,
        portraitStamps: withPortraitStamp(continuity.portraitStamps, stamp),
      },
    }
    approved.lastResultUrl = saved.imageUrl
    board = boardWithBundle(board, approved)
    const updated = await updateDialog(dialogId, userId, { filmStoryboard: normalizeFilmStoryboard(board) }, profile)
    if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
      throw new Error('Stammbild konnte nicht gespeichert werden.')
    }
    return {
      dialog: updated,
      board: normalizeFilmStoryboard(updated.filmStoryboard),
      noteDe: `Stammbild von ${person.name} gemalt. ${checked?.noteDe ?? ''}`.trim(),
    }
  }

  if (bundle.kind === 'place') {
    const place = continuity.places.find(
      (p) => p.name.trim().toLowerCase() === bundle.target.trim().toLowerCase(),
    )
    if (!place) throw new Error('Ort nicht im Regiebuch.')
    const ref = bundle.attachments[0]
    const painted = await paintRoomPlate({
      userId,
      name: place.name,
      lookEn: paintEn,
      styleId: isStoryArtStyleId(style) ? style : undefined,
      ...(ref ? { change: { fromUrl: ref.url, hintDe: bundle.attachmentsSummaryDe || ref.labelDe } } : {}),
    })
    const old = roomPlateFor(continuity.plates, place.name)
    const plate: FilmRoomPlate = {
      place: place.name,
      url: painted.asset.imageUrl as string,
      assetId: painted.asset.id,
      tries: (old?.tries ?? 0) + 1,
      at: new Date().toISOString(),
    }
    board = {
      ...board,
      continuity: { ...continuity, plates: withRoomPlate(continuity.plates, plate) },
    }
    approved.lastResultUrl = painted.asset.imageUrl
    board = boardWithBundle(board, approved)
    const updated = await updateDialog(dialogId, userId, { filmStoryboard: normalizeFilmStoryboard(board) }, profile)
    if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
      throw new Error('Raumbild konnte nicht gespeichert werden.')
    }
    return {
      dialog: updated,
      board: normalizeFilmStoryboard(updated.filmStoryboard),
      noteDe: `Raumbild «${place.name}» gemalt.`,
    }
  }

  const panelId = bundle.target
  const planned = await planFilmPanel(dialogId, userId, panelId, profile)
  let nextBoard = normalizeFilmStoryboard(planned.board)
  const panel = nextBoard.panels.find((p) => p.id === panelId)
  if (!panel) throw new Error('Bild nicht gefunden.')
  const customPlan: FilmRegiePlan = {
    ...(panel.regiePlan ?? {
      place: panel.settingHint || '',
      bodies: panel.placements.map((p) => p.name),
      screens: [],
      refs: [],
    }),
    paintEn: bundle.paintEn,
    cameraDe: bundle.cameraDe || panel.regiePlan?.cameraDe || 'Wie im Prompt.',
    cameraEn: bundle.paintEn,
    model: 'konfig',
    modelNoteDe: 'Geplant über Konfig-Senden.',
  }
  if (customPlan) {
    nextBoard = {
      ...nextBoard,
      panels: nextBoard.panels.map((p) => (p.id === panelId ? { ...p, regiePlan: customPlan, regiePlanError: undefined } : p)),
    }
    await updateDialog(dialogId, userId, { filmStoryboard: nextBoard }, profile)
  }
  const painted = await stillFilmPanel(
    dialogId,
    userId,
    panelId,
    style,
    profile,
    undefined,
    undefined,
    undefined,
    { skipRefApproval: true },
  )
  nextBoard = normalizeFilmStoryboard(painted.board)
  const paintedPanel = nextBoard.panels.find((p) => p.id === panelId)
  approved.lastResultUrl = paintedPanel?.stillUrl
  board = boardWithBundle(nextBoard, approved)
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Szenenbild konnte nicht gespeichert werden.')
  }
  return {
    dialog: updated,
    board: normalizeFilmStoryboard(updated.filmStoryboard),
    noteDe: 'Szenenbild gemalt.',
  }
}

export async function konfigAdopt(
  dialogId: string,
  userId: string,
  bundleKey: string,
  opts: { refApproved?: boolean; profile?: UserProfile | null },
): Promise<{ dialog: Dialog; board: FilmStoryboard; noteDe: string }> {
  const dialog = await getDialog(dialogId, userId, opts.profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const bundle = board.konfig?.bundles[bundleKey]
  if (!bundle) throw new Error('Zuerst mit der Regie planen oder ein Bild wählen.')
  const imageUrl = konfigImageUrl(board, bundle)
  if (!imageUrl?.startsWith('http')) {
    throw new Error('Es ist noch kein Bild da. Erst malen oder ein vorhandenes Bild wählen.')
  }

  const style = await styleForDialog(dialog)
  const library = await listStoryAssets(userId)
  let catalogCast = dialog.catalogCast ?? undefined
  let noteDe = 'Bild übernommen. Der Maler läuft nicht noch einmal.'

  const approved: KonfigPromptBundle = {
    ...bundle,
    approvedAt: new Date().toISOString(),
    lastResultUrl: imageUrl,
    updatedAt: new Date().toISOString(),
  }
  board = boardWithBundle(board, approved)

  if (bundle.kind === 'person') {
    const continuity = board.continuity
    if (!continuity) throw new Error('Zuerst Regiebuch.')
    const person = continuity.people.find(
      (p) => p.name.trim().toLowerCase() === bundle.target.trim().toLowerCase(),
    )
    if (!person) throw new Error('Person nicht im Regiebuch.')
    const old = portraitFor(continuity.portraitStamps, person.name)
    let assetId = old?.assetId
    if (!assetId || old?.url !== imageUrl) {
      const saved = await saveStoryAsset(userId, {
        type: 'character',
        name: person.name,
        description: bundle.paintEn.trim() || person.lookEn,
        imageUrl,
        tags: characterPlateTags(isStoryArtStyleId(style) ? style : undefined, bundle.paintEn || person.lookEn),
        styleId: isStoryArtStyleId(style) ? style : undefined,
        prompt: bundle.paintEn.trim() || undefined,
      })
      assetId = saved.id
    }
    catalogCast = catalogCastWithAsset(catalogCast, library, 'personIds', assetId, person.name)
    const stamp: FilmPortraitStamp = {
      name: person.name,
      lookKey: portraitLookKey(person.lookEn),
      url: imageUrl,
      assetId,
      tries: old?.tries ?? 0,
      byUser: true,
      checked: true,
      ok: true,
      noteDe: 'Über Konfig als Referenz übernommen.',
      at: new Date().toISOString(),
    }
    board = {
      ...board,
      continuity: {
        ...continuity,
        portraitStamps: withPortraitStamp(continuity.portraitStamps, stamp),
      },
    }
    noteDe = `Referenz von ${person.name} im Katalog. Du musst nicht noch einmal zum Maler senden.`
  } else if (bundle.kind === 'place') {
    const continuity = board.continuity
    if (!continuity) throw new Error('Zuerst Regiebuch.')
    const place = continuity.places.find(
      (p) => p.name.trim().toLowerCase() === bundle.target.trim().toLowerCase(),
    )
    if (!place) throw new Error('Ort nicht im Regiebuch.')
    const old = roomPlateFor(continuity.plates, place.name)
    let assetId = old?.assetId
    if (!assetId || old?.url !== imageUrl) {
      const saved = await saveStoryAsset(userId, {
        type: 'environment',
        name: place.name,
        description: bundle.paintEn.trim() || place.lookEn,
        imageUrl,
        tags: roomPlateTags(isStoryArtStyleId(style) ? style : undefined, bundle.paintEn || place.lookEn),
        styleId: isStoryArtStyleId(style) ? style : undefined,
        prompt: bundle.paintEn.trim() || undefined,
      })
      assetId = saved.id
    }
    catalogCast = catalogCastWithAsset(catalogCast, library, 'placeIds', assetId, place.name)
    const plate: FilmRoomPlate = {
      place: place.name,
      url: imageUrl,
      assetId,
      tries: old?.tries ?? 0,
      byUser: true,
      at: new Date().toISOString(),
    }
    board = {
      ...board,
      continuity: { ...continuity, plates: withRoomPlate(continuity.plates, plate) },
    }
    noteDe = `Raum «${place.name}» als Referenz im Katalog. Kein neues Malen nötig.`
  } else {
    const panelId = bundle.target
    const panel = board.panels.find((p) => p.id === panelId)
    if (!panel) throw new Error('Bild nicht gefunden.')
    board = {
      ...board,
      panels: board.panels.map((p) =>
        p.id === panelId
          ? { ...p, stillUrl: p.stillUrl?.startsWith('http') ? p.stillUrl : imageUrl }
          : p,
      ),
    }
    if (opts.refApproved === true) {
      board = applyPanelRefApproval(board, panelId, true)
      noteDe = 'Szenenbild übernommen und als Vorlage freigegeben.'
    }
  }

  const updated = await updateDialog(
    dialogId,
    userId,
    {
      filmStoryboard: normalizeFilmStoryboard(board),
      ...(catalogCast ? { catalogCast } : {}),
    },
    opts.profile,
  )
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Übernehmen konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard), noteDe }
}

/** Vorschlag lookDe aus Konfig ins Regiebuch — gleicher Weg wie «Regiebuch speichern», mit Dialog-Abgleich. */
export async function konfigApplyLookDe(
  dialogId: string,
  userId: string,
  bundleKey: string,
  opts: { force?: boolean; profile?: UserProfile | null },
): Promise<{
  dialog: Dialog
  board: FilmStoryboard
  noteDe: string
  conflicts?: string[]
}> {
  const dialog = await getDialog(dialogId, userId, opts.profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const bundle = board.konfig?.bundles[bundleKey]
  if (!bundle?.lookDePending?.trim()) {
    throw new Error('Es liegt kein Regiebuch-Vorschlag vor. Zuerst mit der Regie besprechen.')
  }
  if (bundle.kind !== 'place') throw new Error('Nur für Räume.')
  const continuity = board.continuity ? tidyContinuity(board.continuity) : undefined
  if (!continuity) throw new Error('Zuerst Regiebuch: Die Regie muss die Geschichte lesen.')
  const place = continuity.places.find(
    (p) => p.name.trim().toLowerCase() === bundle.target.trim().toLowerCase(),
  )
  if (!place) throw new Error('Ort nicht im Regiebuch.')
  const nextLookDe = bundle.lookDePending.trim()
  const dialogText = storyTextForContinuity(dialog, board)
  const conflicts = placeLookDeDialogConflicts(dialogText, place.lookDe ?? '', nextLookDe)
  if (conflicts.length && !opts.force) {
    return {
      dialog,
      board,
      noteDe: 'Im Dialog steht noch etwas anderes. Bitte bestätigen oder den Dialog anpassen.',
      conflicts,
    }
  }
  const base = regiebuchFromContinuity(continuity)
  const edit: RegiebuchEdit = {
    ...base,
    places: base.places.map((p) =>
      p.name.trim().toLowerCase() === place.name.trim().toLowerCase() ? { ...p, lookDe: nextLookDe } : p,
    ),
  }
  const saved = await regiebuchFilm(dialogId, userId, { edit }, opts.profile)
  if (saved.errorDe) throw new Error(saved.errorDe)
  let nextBoard = normalizeFilmStoryboard(saved.board)
  const cleared: KonfigPromptBundle = {
    ...bundle,
    lookDePending: undefined,
    lookDeConflictDe: undefined,
    updatedAt: new Date().toISOString(),
  }
  nextBoard = boardWithBundle(nextBoard, cleared)
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: nextBoard }, opts.profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Regiebuch konnte nicht gespeichert werden.')
  }
  const conflictNote =
    conflicts.length && opts.force
      ? ` Trotz Dialog-Hinweis überschrieben: ${conflicts.join(' ')}`
      : ''
  return {
    dialog: updated,
    board: normalizeFilmStoryboard(updated.filmStoryboard),
    noteDe: `Regiebuch: «${place.name}» angepasst.${conflictNote}`,
    conflicts: conflicts.length ? conflicts : undefined,
  }
}

const SYNC_REGIEBUCH_SYSTEM = `Du bist die Regie. Jean-Marie will das Regiebuch (lookDe und lookEn) an die aktiven Referenzbilder aus dem Katalog anpassen.
Du liest den Dialog und siehst kleine Vorschaubilder. Schlage pro Person und pro Ort deutschen lookDe und englischen lookEn vor — Wände, Möbel, Kleidung, Haare konkret mit Farben.
Widerspricht der Dialog dem Bild, setze conflictDe mit einem kurzen deutschen Satz, sonst leer weglassen.
Nur JSON: { "noteDe": "", "people": [{ "name": "", "lookDe": "", "lookEn": "", "conflictDe": "" }], "places": [{ "name": "", "lookDe": "", "lookEn": "", "conflictDe": "" }] }`

export async function konfigSaveActiveRefs(
  dialogId: string,
  userId: string,
  activeRefs: FilmKonfigActiveRefs,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const library = await listStoryAssets(userId).catch(() => [])
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const konfig = normalizeKonfigState(board.konfig)
  const nextKonfig = { ...konfig, activeRefs: normalizeActiveRefs({ activeRefs }) }
  board = { ...board, konfig: nextKonfig, updatedAt: new Date().toISOString() }
  const catalogCast = catalogCastFromActiveRefs(dialog.catalogCast, nextKonfig.activeRefs!, library)
  const updated = await updateDialog(
    dialogId,
    userId,
    { filmStoryboard: board, catalogCast },
    profile,
  )
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Aktive Referenzen konnten nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

export async function konfigProposeRegiebuchFromRefs(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; proposal: FilmKonfigRegiebuchSyncProposal }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const continuity = board.continuity ? tidyContinuity(board.continuity) : undefined
  if (!continuity) throw new Error('Zuerst Regiebuch: Die Regie muss die Geschichte lesen.')
  const library = await listStoryAssets(userId).catch(() => [])
  const active = normalizeActiveRefs(board.konfig)
  const dialogText = storyTextForContinuity(dialog, board)
  const imageUrls: string[] = []
  const lines: string[] = [`Dialog-Auszug:\n${dialogText.slice(0, 6000)}`, 'Aktive Referenzen:']
  for (const person of continuity.people) {
    const stamp = portraitFor(continuity.portraitStamps, person.name)
    const asset = library.find(
      (a) => a.id === (active.personAssetId[person.name.trim().toLowerCase()] || stamp?.assetId),
    )
    const url = asset?.imageUrl || stamp?.url
    if (url?.startsWith('http')) imageUrls.push(url)
    lines.push(
      `Person ${person.name}: Regiebuch lookDe=${person.lookDe ?? '—'}; Katalog=${asset?.description?.slice(0, 200) ?? stamp?.noteDe ?? '—'}`,
    )
  }
  for (const place of continuity.places) {
    const plate = roomPlateFor(continuity.plates, place.name)
    const asset = library.find(
      (a) => a.id === (active.placeAssetId[place.name.trim().toLowerCase()] || plate?.assetId),
    )
    const url = asset?.imageUrl || plate?.url
    if (url?.startsWith('http')) imageUrls.push(url)
    lines.push(
      `Ort ${place.name}: Regiebuch lookDe=${place.lookDe ?? '—'}; Katalog=${asset?.description?.slice(0, 200) ?? plate?.hintDe ?? '—'}`,
    )
  }
  const parts = await Promise.all(
    imageUrls.slice(0, 6).map((url) => imagePartFromUrl(url, { timeoutMs: 12_000, maxWidth: 512 })),
  )
  const images = parts.filter(Boolean) as Array<{ mimeType: string; data: string }>
  const { value } = await regieJsonWithModel<{
    noteDe?: string
    people?: Array<{ name: string; lookDe: string; lookEn: string; conflictDe?: string }>
    places?: Array<{ name: string; lookDe: string; lookEn: string; conflictDe?: string }>
  }>(SYNC_REGIEBUCH_SYSTEM, lines.join('\n'), images, { preferPro: true })
  const proposal: FilmKonfigRegiebuchSyncProposal = {
    at: new Date().toISOString(),
    noteDe: typeof value.noteDe === 'string' ? value.noteDe.trim() : 'Vorschlag aus aktiven Referenzen.',
    people: (value.people ?? []).filter((p) => p.name?.trim() && p.lookDe?.trim()),
    places: (value.places ?? []).filter((p) => p.name?.trim() && p.lookDe?.trim()),
  }
  const konfig = normalizeKonfigState(board.konfig)
  board = {
    ...board,
    konfig: { ...konfig, regiebuchSyncProposal: proposal },
    updatedAt: new Date().toISOString(),
  }
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Vorschlag konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard), proposal }
}

export async function konfigApplyRegiebuchSyncProposal(
  dialogId: string,
  userId: string,
  opts: { force?: boolean; profile?: UserProfile | null },
): Promise<{ dialog: Dialog; board: FilmStoryboard; noteDe: string; conflicts?: string[] }> {
  const dialog = await getDialog(dialogId, userId, opts.profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const proposal = board.konfig?.regiebuchSyncProposal
  if (!proposal) throw new Error('Kein Vorschlag da. Zuerst «Drehbuch an Referenzen anpassen».')
  const continuity = board.continuity ? tidyContinuity(board.continuity) : undefined
  if (!continuity) throw new Error('Zuerst Regiebuch.')
  const dialogText = storyTextForContinuity(dialog, board)
  const conflicts: string[] = []
  for (const place of proposal.places) {
    const old = continuity.places.find((p) => p.name.trim().toLowerCase() === place.name.trim().toLowerCase())
    if (place.conflictDe?.trim()) conflicts.push(place.conflictDe.trim())
    else if (old) {
      conflicts.push(...placeLookDeDialogConflicts(dialogText, old.lookDe ?? '', place.lookDe))
    }
  }
  if (conflicts.length && !opts.force) {
    return {
      dialog,
      board,
      noteDe: 'Im Dialog steht noch etwas anders. Mit «Trotzdem» bestätigen oder Dialog anpassen.',
      conflicts,
    }
  }
  const base = regiebuchFromContinuity(continuity)
  const edit: RegiebuchEdit = {
    ...base,
    people: base.people.map((p) => {
      const hit = proposal.people.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase())
      return hit ? { ...p, lookDe: hit.lookDe.trim(), lookEn: hit.lookEn.trim() || p.lookEn } : p
    }),
    places: base.places.map((p) => {
      const hit = proposal.places.find((x) => x.name.trim().toLowerCase() === p.name.trim().toLowerCase())
      return hit ? { ...p, lookDe: hit.lookDe.trim(), lookEn: hit.lookEn.trim() || p.lookEn } : p
    }),
  }
  const saved = await regiebuchFilm(dialogId, userId, { edit }, opts.profile)
  if (saved.errorDe) throw new Error(saved.errorDe)
  let nextBoard = normalizeFilmStoryboard(saved.board)
  const konfig = normalizeKonfigState(nextBoard.konfig)
  nextBoard = {
    ...nextBoard,
    konfig: { ...konfig, regiebuchSyncProposal: undefined },
  }
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: nextBoard }, opts.profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Regiebuch konnte nicht gespeichert werden.')
  }
  return {
    dialog: updated,
    board: normalizeFilmStoryboard(updated.filmStoryboard),
    noteDe: 'Regiebuch wurde an die aktiven Referenzen angepasst.',
    conflicts: conflicts.length ? conflicts : undefined,
  }
}