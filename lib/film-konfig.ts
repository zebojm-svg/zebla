import { regieContentWithModel, regieJsonWithModel } from './ai.js'
import { extractJsonObject } from '../shared/film-still-pack.js'
import { getDialog, updateDialog } from './firestore.js'
import { panelLinesDeForJudge, stillFilmPanel } from './film-storyboard.js'
import { normalizeFilmStoryboard, isFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import type { Dialog, UserProfile } from '../shared/types.js'
import {
  type KonfigAttachment,
  type KonfigChatTurn,
  type KonfigPaintArchiveEntry,
  type KonfigPromptBundle,
  type KonfigRegieReview,
  type KonfigSuggestedAttachment,
  type KonfigWorkbenchMode,
  ensureRoomPlatePaintEn,
  KONFIG_CHAT_RETRY_DE,
  KONFIG_REGIE_REPLY_RULE,
  KONFIG_PAINT_ARCHIVE_MAX,
  clipKonfigReplyDe,
  konfigKeyPanel,
  konfigKeyPerson,
  konfigKeyPlace,
  konfigPaintArchiveMerged,
  normalizeKonfigState,
  normalizePaintArchive,
  normalizeSuggestedAttachments,
} from '../shared/film-konfig.js'
import type { FilmContinuity, FilmContinuityPerson, FilmContinuityPlace, RegiebuchEdit } from '../shared/film-continuity.js'
import {
  placeLookDeDialogConflicts,
  regiebuchFromContinuity,
  regiebuchVorgabenDe,
  tidyContinuity,
} from '../shared/film-continuity.js'
import { regiebuchFilm } from './film-storyboard.js'
import { storyTextForContinuity } from './film-continuity.js'
import type { FilmRegiePlan, FilmRegiePlanRef } from '../shared/film-regie-plan.js'
import { regiePlanSummaryDe } from '../shared/film-regie-plan.js'
import { uploadDialogImage } from './image-storage.js'
import {
  judgeKonfigExtraLimbs,
  judgeKonfigStaging,
  judgePortraitPlate,
  judgeStoryStill,
  paintRoomPlate,
  regieVerdictFailHandlung,
  regieVerdictFailKoerper,
} from './film-continuity.js'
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
import { storedRegieCheck } from '../shared/film-regie-judge.js'
import { libraryForCompose } from '../shared/film-library-harvest.js'
import type { FilmStoryboardPanel } from '../shared/film-storyboard.js'
import { imagePartFromUrl } from './film-image-parts.js'
import {
  KONFIG_MALER_IMAGE_DE,
  activeAssetIdForPerson,
  activeAssetIdForPlace,
  catalogCastFromActiveRefs,
  formatKonfigAttachLineForRegie,
  formatKonfigAttachSummaryDe,
  konfigAttachRefCode,
  konfigEffectiveLookEnPerson,
  konfigEffectiveLookEnPlace,
  konfigMalerLeadEnPerson,
  konfigMalerLeadEnPlace,
  isMinimalLookDe,
  minimalLookDePointer,
  normalizeActiveRefs,
  normalizeRegiebuchSyncProposal,
  regiebuchNamesOnlyActive,
  regiebuchSyncConflicts,
  LOOK_EN_REF_POINTER,
  konfigAttachmentsFromActiveRefsForPanel,
  konfigCameraEnForPlan,
  konfigCatalogListLineForRegie,
  konfigPanelRegiebuchPlaceName,
  konfigPanelPeopleInShot,
  konfigPaintAnatomyRisk,
  konfigPaintStagingFocusDe,
  konfigRegieRefsFromAttachments,
  konfigScenePaintEnForMaler,
  konfigSuggestedForPersonTarget,
  konfigSuggestedForPlaceTarget,
  konfigSuggestedFromActiveRefs,
  filterResolvableKonfigSuggestions,
  mergeKonfigSuggestedAttachments,
  type FilmKonfigActiveRefs,
  type FilmKonfigRegiebuchSyncProposal,
} from '../shared/film-konfig-active.js'
import { mergeRegiebuchLookPatches } from './film-continuity.js'

const CHAT_FIGURE = `Du bist die Regie. Jean-Marie plant das Aussehen einer Figur (Stammbild), bevor der Maler läuft.
Sprich Deutsch, kurz, eine Frage nach der anderen wenn etwas offen ist.
${KONFIG_REGIE_REPLY_RULE}
AKTIVE REFERENZ (Katalog-Bild) ist die Hauptquelle für den Maler — Regiebuch-Text ist nur Zusatz. Steht im Regiebuch ein Kurzzeiger («siehe Referenzbild»), gilt nur das Katalogbild.
Wenn «${KONFIG_MALER_IMAGE_DE}» da ist: nur Abweichungen zur AKTIVEN REFERENZ — nicht alles beschreiben.
Erkläre im Chat, wofür jedes Anhang-Foto gilt — nutze Ref-A, Ref-B, niemals «Bild 1» (das sind Szenenbildnummern auf dem Board).
paintEn: englischer Auftrag — zuerst «match active catalog reference image», dann Details nur als Ergänzung (Ganzkörper von vorne, neutraler Hintergrund).
attachmentsSummaryDe: ein deutscher Satz mit Ref-A/B, was jedes Foto mitmacht.
suggestedAttachments: fehlende Stammbilder (slot person + slotName oder assetId), labelDe z. B. «Anlage Lena».
Nur JSON: { "replyDe": "", "paintEn": "", "attachmentsSummaryDe": "", "attachmentNotes": [{ "index": 1, "noteDe": "" }], "suggestedAttachments": [{ "slot": "person", "slotName": "", "labelDe": "" }] }`

const CHAT_ROOM = `Du bist die Regie. Jean-Marie plant das Raumbild: der Raum MIT Möbeln, aber ohne Personen, bevor der Maler läuft.
Sprich Deutsch, einfach. AKTIVE REFERENZ (Katalog-Raumbild) ist Hauptquelle — Regiebuch-Text nur Zusatz oder Kurzzeiger («Siehe Referenzbild»).
${KONFIG_REGIE_REPLY_RULE}
Wenn «${KONFIG_MALER_IMAGE_DE}» da ist: nur Abweichungen zur Referenz nennen (Wände, Möbel, Perspektive).
Nur wenn Jean-Marie ausdrücklich einen widersprüchlichen Farb-Satz im Dialog anspricht (z.B. «roter Teppich» im Text), warne — sonst kein lookDeSync.
paintEn: «match active catalog reference», möblierter Raum, NO people; Augenhöhe, Weitwinkel; KEIN Puppenhaus.
lookDeSync: höchstens ein Kurzzeiger oder eine Zeile — kein langer Raumtext, wenn eine aktive Referenz da ist.
attachmentsSummaryDe mit Ref-A/B, nicht «Bild n».
suggestedAttachments: fehlende Raum-Referenzen (assetId oder slot place + slotName).
Nur JSON: { "replyDe": "", "paintEn": "", "lookDeSync": "", "attachmentsSummaryDe": "", "attachmentNotes": [{ "index": 1, "noteDe": "" }], "suggestedAttachments": [{ "slot": "place", "slotName": "", "labelDe": "" }] }`

const CHAT_STILL = `Du bist die Regie. Jean-Marie plant EIN Szenenbild (Standbild), bevor der Maler läuft.
${KONFIG_REGIE_REPLY_RULE}
Aktive Katalog-Referenzen (Stammbilder, Raumbilder) gelten für Aussehen und Einrichtung — wiederhole keinen langen lookDe-/Raumbeschreibungstext im paintEn.
paintEn: nur englischer SHOT-Auftrag — Ort (Name), wer physisch da ist, Kamera-Stand und Blick, Mimik/Haltung/Handlung zu diesem Satz, Lesbarkeit auf Bildschirmen. KEIN «match active catalog» — Referenz-Fotos und Rollen (Figur/Raum) legt beim Senden das Programm fest.
Zwei Handlungen mit Händen (z. B. Headset aufsetzen UND Mausklick): nicht als zwei getrennte Sätze, die der Maler als extra Hand malen könnte. Lieber EIN Moment — «eine Person, linke Hand am Headset, rechte Hand auf Trackpad» — oder nur die wichtigere Geste.
Die aktiven Referenzen hängen beim Malen als Fotos (Ref-A/B oder Anlage-Labels) — nutze attachmentsSummaryDe mit Namen.
Wenn «${KONFIG_MALER_IMAGE_DE}» da ist: nur was nicht zum Satz passt; sonst «passt» in einem Satz; passe paintEn/cameraDe an.
Anhänge heissen Ref-A, Ref-B — nicht «Bild n» (Bild n = nummerierte Katalog-Vorschaubilder in der Mitte).
cameraDe: kurzer deutscher Satz zur Kamera (für «Handlung für Maler» in der UI).
KATALOG (nummeriert): Nur «Bild 1», «Bild 2» … mit exaktem Namen aus der Liste unten — niemals Szenentitel oder Dialogzeile als Ortsname; Orte nur aus dem Regiebuch (z. B. «Lenas Zimmer»).
suggestedAttachments: fehlende aktive Refs — IMMER gültige assetId aus Katalog-Liste oder «Fehlende aktive Referenzen»; slotName = Personen-/Ortsname im Regiebuch, labelDe «Anlage Lena» / «Anlage Raum (Lenas Zimmer)» — kein Szentitel.
Nur JSON: { "replyDe": "", "paintEn": "", "cameraDe": "", "attachmentsSummaryDe": "", "attachmentNotes": [{ "index": 1, "noteDe": "" }], "suggestedAttachments": [{ "assetId": "", "slot": "person", "slotName": "", "labelDe": "" }] }`

const KONFIG_REGIE_JSON_STRICT = `Gib NUR ein JSON-Objekt zurück — kein Markdown, kein Text davor oder danach. Alle Felder mit doppelten Anführungszeichen.`

const KONFIG_JSON_INVALID_LOG = 'JSON der KI war ungültig.'

type KonfigRegieJson = {
  replyDe?: string
  paintEn?: string
  cameraDe?: string
  lookDeSync?: string
  attachmentsSummaryDe?: string
  attachmentNotes?: Array<{ index: number; noteDe: string }>
  suggestedAttachments?: KonfigSuggestedAttachment[]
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
        suggestedAttachments: normalizeSuggestedAttachments(obj?.suggestedAttachments),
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

const KONFIG_REVIEW_FIX_SCHEMA = `Gib NUR JSON:
{
  "replyDe": "kurz auf Deutsch: was falsch ist und was du vorschlägst (kein automatisches Malen)",
  "suggestedPaintEn": "englischer Maler-Prompt für den NÄCHSTEN Versuch, nur Shot/Handlung/Kamera — keine «match catalog»",
  "suggestedCameraDe": "optional, deutscher Kamera-Satz",
  "suggestedAttachments": [{ "assetId": "...", "slot": "person|place", "slotName": "...", "labelDe": "Anlage …" }],
  "attachArchiveUrl": "URL des Fehlversuchs NUR wenn kleine Korrektur darauf aufbaut, sonst leer"
}
Stammbilder/Raumbilder aus dem Katalog: assetId aus der Liste. Fehlversuch nie statt Stammbild tauschen.`

const KONFIG_REVIEW_FIX_SYSTEM = `Du bist die Regie in Zebla Konfig. Jean-Marie hat gemalt — du schlägst vor, was beim nächsten manuellen «Senden» anders sein soll. KEIN automatisches Neuzeichnen.
${KONFIG_REGIE_REPLY_RULE}
Nutze das Urteil (fixEn, failed). EIN klares Staging, zwei Hände pro Person. attachArchiveUrl nur bei Feintuning (Pose/Klick), nicht bei falschem Raum oder Aussehen.
${KONFIG_REVIEW_FIX_SCHEMA}`

function pushKonfigPaintArchive(
  bundle: KonfigPromptBundle,
  url: string,
  meta?: Partial<KonfigPaintArchiveEntry>,
): KonfigPaintArchiveEntry[] {
  const prev = normalizePaintArchive(bundle.paintArchive)
  const entry: KonfigPaintArchiveEntry = {
    url,
    at: new Date().toISOString(),
    ...meta,
  }
  return [...prev.filter((e) => e.url !== url), entry].slice(-KONFIG_PAINT_ARCHIVE_MAX)
}

type KonfigReviewFixJson = {
  replyDe?: string
  suggestedPaintEn?: string
  suggestedCameraDe?: string
  suggestedAttachments?: KonfigSuggestedAttachment[]
  attachArchiveUrl?: string
}

async function konfigProposeFixAfterVerdict(
  dialog: Dialog,
  board: FilmStoryboard,
  bundle: KonfigPromptBundle,
  panel: FilmStoryboardPanel | undefined,
  paintedUrl: string,
  verdict: import('../shared/film-regie-judge.js').RegieVerdict,
  library: import('../shared/story-types.js').StoryLibraryAsset[],
  active: import('../shared/film-konfig-active.js').FilmKonfigActiveRefs,
  continuity: FilmContinuity,
): Promise<KonfigRegieReview | undefined> {
  if (verdict.ok) {
    return {
      at: new Date().toISOString(),
      checked: verdict.checked,
      ok: true,
      noteDe: verdict.noteDe || 'Die Regie findet: passt zum Plan.',
      seenDe: verdict.seenDe,
      stillUrl: paintedUrl,
    }
  }
  if (!verdict.checked) {
    return {
      at: new Date().toISOString(),
      checked: false,
      ok: false,
      noteDe: verdict.noteDe || 'Die Regie konnte das Bild nicht prüfen.',
      seenDe: verdict.seenDe,
      stillUrl: paintedUrl,
    }
  }
  const catalogLine = konfigCatalogListLineForRegie(library)
  const ask = [
    `URTEIL: ${verdict.noteDe}`,
    verdict.fixEn ? `FIX (englisch): ${verdict.fixEn}` : '',
    verdict.failed?.length ? `Nicht bestanden: ${verdict.failed.join(', ')}` : '',
    verdict.seenDe ? `Gesehen: ${verdict.seenDe}` : '',
    `Bisheriger paintEn:\n${bundle.paintEn.trim()}`,
    bundle.cameraDe ? `Kamera: ${bundle.cameraDe}` : '',
    `Anhänge jetzt: ${bundle.attachments.map((a) => a.labelDe).join(' · ') || 'keine'}`,
    catalogLine,
    `Fehlversuch-URL (Archiv): ${paintedUrl}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const paintedPart = await imagePartFromUrl(paintedUrl, { timeoutMs: 15_000, maxWidth: 1024 })
  const refParts = await Promise.all(
    bundle.attachments
      .slice(0, 4)
      .map((a) => imagePartFromUrl(a.url, { timeoutMs: 10_000, maxWidth: 768 })),
  )
  try {
    const { value } = await regieJsonWithModel<KonfigReviewFixJson>(
      KONFIG_REVIEW_FIX_SYSTEM,
      ask,
      [paintedPart, ...refParts.filter(Boolean)].filter(Boolean) as Array<{ mimeType: string; data: string }>,
      { temperature: 0.2, timeoutMs: 45_000, timeoutMessage: 'Die Regie brauchte zu lange für den Korrekturvorschlag.' },
    )
    const suggestedAttachments = filterResolvableKonfigSuggestions(
      normalizeSuggestedAttachments(value?.suggestedAttachments),
      library,
      active,
      continuity,
      panel,
    )
    const attachUrl =
      typeof value?.attachArchiveUrl === 'string' && value.attachArchiveUrl.trim() === paintedUrl
        ? paintedUrl
        : undefined
    const replyDe = clipKonfigReplyDe(value?.replyDe?.trim() || verdict.noteDe)
    return {
      at: new Date().toISOString(),
      checked: true,
      ok: false,
      noteDe: verdict.noteDe,
      seenDe: verdict.seenDe,
      failed: verdict.failed,
      fixEn: verdict.fixEn,
      replyDe,
      stillUrl: paintedUrl,
      suggestedPaintEn: value?.suggestedPaintEn?.trim() || undefined,
      suggestedCameraDe: value?.suggestedCameraDe?.trim() || undefined,
      ...(suggestedAttachments.length ? { suggestedAttachments } : {}),
      ...(attachUrl ? { attachArchiveUrl: attachUrl } : {}),
    }
  } catch {
    return {
      at: new Date().toISOString(),
      checked: true,
      ok: false,
      noteDe: verdict.noteDe,
      seenDe: verdict.seenDe,
      failed: verdict.failed,
      fixEn: verdict.fixEn,
      stillUrl: paintedUrl,
      replyDe: verdict.fixEn
        ? `Technischer Fix-Hinweis: ${verdict.fixEn}`
        : 'Bitte im Chat sagen, was noch falsch ist.',
      suggestedPaintEn: verdict.fixEn?.trim() || undefined,
    }
  }
}

async function konfigReviewPaintedPanel(
  dialog: Dialog,
  board: FilmStoryboard,
  bundle: KonfigPromptBundle,
  panel: FilmStoryboardPanel,
  paintedUrl: string,
  userId: string,
): Promise<{ bundle: KonfigPromptBundle; panel: FilmStoryboardPanel; noteDe: string }> {
  const continuity = board.continuity ? tidyContinuity(board.continuity) : undefined
  if (!continuity) throw new Error('Kein Regiebuch für die Prüfung.')
  const library = libraryForCompose(await listStoryAssets(userId).catch(() => []))
  const active = normalizeActiveRefs(board.konfig)
  const index = board.panels.findIndex((p) => p.id === panel.id)
  const plan = panel.regiePlan
  const refs = bundle.attachments
    .filter((a) => a.url?.startsWith('http'))
    .slice(0, 6)
    .map((a) => ({ url: a.url, roleDe: a.labelDe || 'Referenz' }))
  const paintForJudge = plan?.paintEn || bundle.paintEn
  const anatomyRisk = konfigPaintAnatomyRisk(paintForJudge)
  const stagingFocus = konfigPaintStagingFocusDe(paintForJudge, bundle.cameraDe)
  const lineNow = panelLinesDeForJudge(dialog, panel)
  const stagingPlan = [paintForJudge, bundle.cameraDe, lineNow].filter(Boolean).join('\n')
  const hasRoomRef = bundle.attachments.some((a) => a.slot === 'place' && a.url?.startsWith('http'))
  let verdict = await judgeStoryStill({
    imageUrl: paintedUrl,
    regiebuchDe: regiebuchVorgabenDe(regiebuchFromContinuity(continuity)),
    linesDe: {
      before: index > 0 ? panelLinesDeForJudge(dialog, board.panels[index - 1]!) : '',
      now: panelLinesDeForJudge(dialog, panel),
      after: board.panels[index + 1] ? panelLinesDeForJudge(dialog, board.panels[index + 1]!) : '',
    },
    planDe: plan ? regiePlanSummaryDe(plan) : panel.caption,
    paintEn: paintForJudge,
    plannedCameraText: bundle.cameraDe || plan?.cameraDe || plan?.cameraEn,
    refs,
    ...(anatomyRisk
      ? {
          anatomyFocusDe:
            'Der Maler sollte Kopfhörer und Klick mit zwei Händen einer Person malen — genau zwei Hände, kein dritter Arm.',
        }
      : {}),
    ...(stagingFocus ? { stagingFocusDe: stagingFocus } : {}),
  })
  if (verdict.ok && anatomyRisk) {
    const limbs = await judgeKonfigExtraLimbs(paintedUrl)
    if (limbs.checked && limbs.extraLimbs) {
      verdict = regieVerdictFailKoerper(verdict, limbs.noteDe)
    }
  }
  if (verdict.ok && hasRoomRef) {
    const staging = await judgeKonfigStaging(paintedUrl, stagingPlan)
    if (staging.checked && (!staging.matchesPlan || !staging.scaleOk)) {
      verdict = regieVerdictFailHandlung(verdict, staging.noteDe)
    }
  }
  const review = await konfigProposeFixAfterVerdict(
    dialog,
    board,
    bundle,
    panel,
    paintedUrl,
    verdict,
    library,
    active,
    continuity,
  )
  const archive = pushKonfigPaintArchive(bundle, paintedUrl, {
    checked: verdict.checked,
    ok: verdict.ok,
    noteDe: verdict.noteDe?.slice(0, 200),
  })
  const chat = [...bundle.chat]
  if (review && !review.ok && review.replyDe?.trim()) {
    chat.push({
      role: 'regie',
      text: clipKonfigReplyDe(`Nach dem Malen: ${review.replyDe}`),
      at: new Date().toISOString(),
    })
  }
  const nextPanel: FilmStoryboardPanel = {
    ...panel,
    stillUrl: paintedUrl,
    regieCheck: { ...storedRegieCheck(verdict), stillUrl: paintedUrl },
  }
  const mergedArchive = konfigPaintArchiveMerged(archive, panel.regieAttempts)
  return {
    bundle: {
      ...bundle,
      paintArchive: mergedArchive,
      ...(review ? { regieReview: review } : {}),
      suggestedAttachments: review?.suggestedAttachments?.length
        ? review.suggestedAttachments
        : bundle.suggestedAttachments,
      chat,
      updatedAt: new Date().toISOString(),
    },
    panel: nextPanel,
    noteDe: verdict.ok
      ? 'Szenenbild gemalt. Die Regie findet: passt.'
      : 'Szenenbild gemalt. Die Regie hat geprüft — Korrekturvorschlag steht unten (kein zweites Malen automatisch).',
  }
}

async function konfigReviewPaintedSimple(
  bundle: KonfigPromptBundle,
  paintedUrl: string,
  ok: boolean,
  noteDe: string,
): Promise<KonfigPromptBundle> {
  const archive = pushKonfigPaintArchive(bundle, paintedUrl, { checked: true, ok, noteDe: noteDe.slice(0, 200) })
  const review: KonfigRegieReview = {
    at: new Date().toISOString(),
    checked: true,
    ok,
    noteDe,
    stillUrl: paintedUrl,
    replyDe: clipKonfigReplyDe(ok ? 'Passt.' : noteDe),
  }
  const chat = [...bundle.chat]
  return {
    ...bundle,
    paintArchive: archive,
    regieReview: review,
    chat,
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
  activeRefUrl?: string,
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
  if (
    activeRefUrl?.startsWith('http') &&
  !lastPaintedUrl &&
    !attachments.some((a) => a.url === activeRefUrl)
  ) {
    const part = await imagePartFromUrl(activeRefUrl, { timeoutMs: 12_000, maxWidth: 512 })
    if (part) out.push(part)
  }
  const maxAttach = lastPaintedUrl ? 5 : 6
  const attachParts = await chatImages(attachments.slice(0, maxAttach))
  return { parts: [...out, ...attachParts], ...(malerPartMissing ? { malerPartMissing: true } : {}) }
}

function konfigActiveRefsLinesForPanel(
  continuity: FilmContinuity,
  active: FilmKonfigActiveRefs,
  library: import('../shared/story-types.js').StoryLibraryAsset[],
  panel: import('../shared/film-storyboard.js').FilmPanel,
): string[] {
  const names = new Set<string>()
  if (panel.closeupSpeaker) names.add(panel.closeupSpeaker.trim())
  for (const pl of panel.placements) {
    if (pl.name?.trim()) names.add(pl.name.trim())
  }
  const lines: string[] = []
  for (const name of names) {
    const pickId = activeAssetIdForPerson(active, name) || portraitFor(continuity.portraitStamps, name)?.assetId
    const asset = library.find((a) => a.id === pickId)
    lines.push(
      `- ${name}: ${pickId ? `aktives Stammbild «${asset?.name ?? name}»` : 'kein aktives Stammbild gewählt'}`,
    )
  }
  const placeName = konfigPanelRegiebuchPlaceName(panel, continuity)
  if (placeName) {
    const pickId = activeAssetIdForPlace(active, placeName) || roomPlateFor(continuity.plates, placeName)?.assetId
    const asset = library.find((a) => a.id === pickId)
    lines.push(
      `- Ort ${placeName}: ${pickId ? `aktives Raumbild «${asset?.name ?? placeName}»` : 'kein aktives Raumbild gewählt'}`,
    )
  }
  return lines
}

function ensureKonfigPanelAttachments(
  continuity: FilmContinuity,
  active: FilmKonfigActiveRefs,
  library: import('../shared/story-types.js').StoryLibraryAsset[],
  panel: import('../shared/film-storyboard.js').FilmStoryboardPanel,
  attachments: KonfigAttachment[],
  dialog?: Dialog | null,
): KonfigAttachment[] {
  return konfigAttachmentsFromActiveRefsForPanel(
    continuity,
    active,
    library,
    panel,
    attachments,
    dialog ?? undefined,
  )
}

function activeRefUrlForTarget(
  board: FilmStoryboard,
  active: FilmKonfigActiveRefs,
  library: import('../shared/story-types.js').StoryLibraryAsset[],
  kind: KonfigPromptBundle['kind'],
  target: string,
): string | undefined {
  const continuity = board.continuity
  if (!continuity) return undefined
  if (kind === 'person') {
    const pickId =
      active.personAssetId[target.trim().toLowerCase()] ||
      portraitFor(continuity.portraitStamps, target)?.assetId
    const asset = library.find((a) => a.id === pickId)
    return asset?.imageUrl?.startsWith('http')
      ? asset.imageUrl
      : portraitFor(continuity.portraitStamps, target)?.url
  }
  if (kind === 'place') {
    const pickId =
      active.placeAssetId[target.trim().toLowerCase()] ||
      roomPlateFor(continuity.plates, target)?.assetId
    const asset = library.find((a) => a.id === pickId)
    return asset?.imageUrl?.startsWith('http') ? asset.imageUrl : roomPlateFor(continuity.plates, target)?.url
  }
  return undefined
}

function ensureActiveRefAttachment(
  attachments: KonfigAttachment[],
  url: string | undefined,
  labelDe: string,
): KonfigAttachment[] {
  if (!url?.startsWith('http')) return attachments
  if (attachments.some((a) => a.url === url)) return attachments
  return [
    {
      id: `active-ref-${Date.now().toString(36)}`,
      labelDe,
      url,
      source: 'catalog',
      slot: labelDe.includes('Raum') ? 'place' : 'person',
    },
    ...attachments,
  ].slice(0, 6)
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
  const catalogListDe = konfigCatalogListLineForRegie(library)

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
    const hasActive = Boolean(activeAssetIdForPerson(active, person.name))
    const effectiveEn = konfigEffectiveLookEnPerson(person, continuity, active, library, baseB.paintEn)
    const malerLead = hasActive ? konfigMalerLeadEnPerson(person, active, library) : effectiveEn
    context = [
      `KATALOG nummeriert:\n${catalogListDe}`,
      `Person: ${person.name}`,
      `AKTIVE REFERENZ (gilt für Maler, Bild vor Text): ${malerLead}`,
      person.lookDe && !isMinimalLookDe(person.lookDe) ? `Regiebuch (Deutsch, Zusatz): ${person.lookDe}` : '',
      person.lookEn && !isMinimalLookDe(person.lookDe) ? `Regiebuch (Englisch, Zusatz): ${person.lookEn}` : '',
      continuity?.situationDe ? `Lage: ${continuity.situationDe}` : '',
      `Bisheriger Maler-Prompt: ${baseB.paintEn || malerLead}`,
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
    const hasActive = Boolean(activeAssetIdForPlace(active, place.name))
    const effectiveEn = konfigEffectiveLookEnPlace(
      place,
      continuity,
      active,
      library,
      baseB.paintEn,
      baseB.lookDePending,
    )
    const malerLead = hasActive ? konfigMalerLeadEnPlace(place, active, library) : effectiveEn
    context = [
      `KATALOG nummeriert:\n${catalogListDe}`,
      `Ort: ${place.name}`,
      `AKTIVE REFERENZ (gilt für Maler, Bild vor Text): ${malerLead}`,
      place.lookDe && !isMinimalLookDe(place.lookDe) ? `Regiebuch (Deutsch, Zusatz): ${place.lookDe}` : '',
      place.lookEn && !isMinimalLookDe(place.lookDe) ? `Regiebuch (Englisch, Zusatz): ${place.lookEn}` : '',
      baseB.lookDePending ? `Vorschlag fürs Regiebuch (noch nicht übernommen): ${baseB.lookDePending}` : '',
      `Bisheriger Maler-Prompt: ${baseB.paintEn || malerLead}`,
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
    const namesOnly = regiebuchNamesOnlyActive(continuity, active, board.konfig?.regiebuchNamesOnly)
    const activeLines = continuity
      ? konfigActiveRefsLinesForPanel(continuity, active, library, panel)
      : []
    const bookPeople = (continuity?.people ?? [])
      .map((p) => {
        const pick = activeAssetIdForPerson(active, p.name)
        if (pick || namesOnly || isMinimalLookDe(p.lookDe)) {
          return `${p.name}: aktives Stammbild (Katalog)${p.lookDe?.trim() && !isMinimalLookDe(p.lookDe) ? ` — Buch nur Zusatz: ${p.lookDe.slice(0, 80)}…` : ''}`
        }
        return `${p.name}: ${p.lookDe ?? p.lookEn}`
      })
      .join('\n')
    const placeName = konfigPanelRegiebuchPlaceName(panel, continuity) || ''
    const placeRow = placeName
      ? continuity?.places.find((pl) => pl.name.trim().toLowerCase() === placeName.trim().toLowerCase())
      : undefined
    const bookPlace =
      placeRow && (activeAssetIdForPlace(active, placeRow.name) || namesOnly || isMinimalLookDe(placeRow.lookDe))
        ? `${placeRow.name}: aktives Raumbild (Katalog)`
        : placeRow
          ? `${placeRow.name}: ${placeRow.lookDe ?? placeRow.lookEn}`
          : ''
    context = [
      continuity ? `Lage (Regiebuch): ${continuity.situationDe}` : '',
      bookPeople ? `Figuren (Referenz zuerst):\n${bookPeople}` : '',
      bookPlace ? `Ort: ${bookPlace}` : '',
      activeLines.length ? `Aktive Referenzen für dieses Bild:\n${activeLines.join('\n')}` : '',
      `KATALOG nummeriert (Jean-Marie sieht dieselbe Reihenfolge):\n${catalogListDe}`,
      `Szene (nur Kontext, kein Ortsname für Anhänge): ${scene?.title ?? panel.sceneId}`,
      `Satz / Handlung für dieses Bild: ${panel.caption}`,
      panel.directorNote ? `Regie-Notiz: ${panel.directorNote}` : '',
      panel.imageCue ? `Bild-Hinweis: ${panel.imageCue}` : '',
      `Bisheriger Maler-Prompt: ${bundleFor(board, key, kind, panel.id).paintEn}`,
      namesOnly ? 'MODUS: nur Namen + Notizen — paintEn ohne lange Aussehensbeschreibungen.' : '',
      `Jean-Marie: ${msg}`,
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  let chatAttachments = attachments
  const panelEarly = mode === 'stills' ? board.panels.find((p) => p.id === target) : undefined
  if (panelEarly && continuity && !chatAttachments.length) {
    chatAttachments = konfigAttachmentsFromActiveRefsForPanel(
      continuity,
      active,
      library,
      panelEarly,
      chatAttachments,
      dialog,
    )
  }

  if (kind === 'panel' && continuity) {
    const panelRow = board.panels.find((p) => p.id === target)
    if (panelRow) {
      const missing = konfigSuggestedFromActiveRefs(
        continuity,
        active,
        library,
        panelRow,
        chatAttachments,
        dialog,
      )
      if (missing.length) {
        context = [
          context,
          `Fehlende aktive Referenzen (in suggestedAttachments mit assetId eintragen): ${missing
            .map((m) => `${m.slot} ${m.slotName} → assetId ${m.assetId}`)
            .join('; ')}`,
        ].join('\n\n')
      }
    }
  }

  const base = bundleFor(board, key, kind, target)
  const lastPaintedUrl = base.lastResultUrl?.startsWith('http') ? base.lastResultUrl : undefined
  const attachLine = `Anhänge: ${formatKonfigAttachmentsDe(chatAttachments, Boolean(lastPaintedUrl))}`
  context = [attachLine, context].join(kind === 'panel' ? '\n\n' : '\n')
  const history = formatKonfigChatHistory(base.chat)
  const imageContext = lastPaintedUrl
    ? [
        `${KONFIG_MALER_IMAGE_DE} = letztes Ergebnis vom Maler. Weitere Fotos = Ref-A, Ref-B (keine Szenenbild-Nummern).`,
        'Jean-Marie will oft genau dieses Bild besprechen (z.B. falsche Perspektive, andere Wandfarbe).',
        `Wenn ${KONFIG_MALER_IMAGE_DE} da ist: nur Abweichungen zur Referenz nennen (${KONFIG_REGIE_REPLY_RULE}).`,
      ].join(' ')
    : ''
  const contextWithPainted = [imageContext, history ? `Bisheriger Chat:\n${history}` : '', context]
    .filter(Boolean)
    .join('\n\n')

  const activeRefUrl = activeRefUrlForTarget(board, active, library, kind, target)
  const { parts: images, malerPartMissing } = await buildKonfigChatImages(
    chatAttachments,
    lastPaintedUrl,
    activeRefUrl,
  )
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

  const nextAttachments = mergeAttachmentLabels(chatAttachments, value.attachmentNotes)
  let suggestedNext = normalizeSuggestedAttachments(value.suggestedAttachments)
  const panelRow = kind === 'panel' ? board.panels.find((p) => p.id === target) : undefined
  if (panelRow && continuity) {
    suggestedNext = mergeKonfigSuggestedAttachments(
      suggestedNext,
      konfigSuggestedFromActiveRefs(continuity, active, library, panelRow, nextAttachments, dialog),
    )
  } else if (kind === 'person' && continuity) {
    suggestedNext = mergeKonfigSuggestedAttachments(
      suggestedNext,
      konfigSuggestedForPersonTarget(continuity, active, library, target, nextAttachments),
    )
  } else if (kind === 'place' && continuity) {
    suggestedNext = mergeKonfigSuggestedAttachments(
      suggestedNext,
      konfigSuggestedForPlaceTarget(continuity, active, library, target, nextAttachments),
    )
  }
  suggestedNext = filterResolvableKonfigSuggestions(
    suggestedNext,
    library,
    active,
    continuity,
    panelRow,
  )
  const chat: KonfigChatTurn[] = [
    ...base.chat,
    { role: 'user', text: msg, at: new Date().toISOString() },
    {
      role: 'regie',
      text:
        typeof value.replyDe === 'string' ? clipKonfigReplyDe(value.replyDe) : '…',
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
  if (suggestedNext.length > 0) bundle.suggestedAttachments = suggestedNext
  else delete bundle.suggestedAttachments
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
  const library = await listStoryAssets(userId).catch(() => [] as StoryLibraryAsset[])
  const active = normalizeActiveRefs(board.konfig)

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
    const activeUrl = activeRefUrlForTarget(board, active, library, 'person', person.name)
    const refUrl = bundle.attachments[0]?.url || activeUrl
    const paintLead =
      bundle.paintEn.trim() ||
      (activeAssetIdForPerson(active, person.name)
        ? konfigMalerLeadEnPerson(person, active, library)
        : person.lookEn)
    const description = `${paintLead}\n${CHARACTER_REFERENCE_LINE}`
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
    const imageUrl = saved.imageUrl as string
    approved = await konfigReviewPaintedSimple(
      approved,
      imageUrl,
      checked?.ok !== false,
      checked?.noteDe || `Stammbild von ${person.name} gemalt.`,
    )
    board = boardWithBundle(board, approved)
    const updated = await updateDialog(dialogId, userId, { filmStoryboard: normalizeFilmStoryboard(board) }, profile)
    if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
      throw new Error('Stammbild konnte nicht gespeichert werden.')
    }
    return {
      dialog: updated,
      board: normalizeFilmStoryboard(updated.filmStoryboard),
      noteDe: approved.regieReview?.ok
        ? `Stammbild von ${person.name} gemalt. Die Regie findet: passt.`
        : `Stammbild von ${person.name} gemalt. ${approved.regieReview?.replyDe ?? checked?.noteDe ?? ''}`.trim(),
    }
  }

  if (bundle.kind === 'place') {
    const place = continuity.places.find(
      (p) => p.name.trim().toLowerCase() === bundle.target.trim().toLowerCase(),
    )
    if (!place) throw new Error('Ort nicht im Regiebuch.')
    const activeUrl = activeRefUrlForTarget(board, active, library, 'place', place.name)
    const ref =
      bundle.attachments[0] ||
      (activeUrl
        ? ({
            url: activeUrl,
            labelDe: `Aktives Raumbild ${place.name}`,
          } as KonfigAttachment)
        : undefined)
    const paintLead = activeAssetIdForPlace(active, place.name)
      ? ensureRoomPlatePaintEn(konfigMalerLeadEnPlace(place, active, library))
      : paintEn
    const painted = await paintRoomPlate({
      userId,
      name: place.name,
      lookEn: paintLead,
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
    const imageUrl = painted.asset.imageUrl as string
    approved = await konfigReviewPaintedSimple(
      approved,
      imageUrl,
      true,
      `Raumbild «${place.name}» gemalt — bitte visuell prüfen.`,
    )
    board = boardWithBundle(board, approved)
    const updated = await updateDialog(dialogId, userId, { filmStoryboard: normalizeFilmStoryboard(board) }, profile)
    if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
      throw new Error('Raumbild konnte nicht gespeichert werden.')
    }
    return {
      dialog: updated,
      board: normalizeFilmStoryboard(updated.filmStoryboard),
      noteDe: `Raumbild «${place.name}» gemalt. Im Archiv gespeichert.`,
    }
  }

  const panelId = bundle.target
  const panelBefore = board.panels.find((p) => p.id === panelId)
  if (panelBefore && continuity && bundle.kind === 'panel') {
    const withRefs = ensureKonfigPanelAttachments(
      continuity,
      active,
      library,
      panelBefore,
      bundle.attachments,
      dialog,
    )
    if (withRefs.length !== bundle.attachments.length) {
      bundle = {
        ...bundle,
        attachments: withRefs,
        attachmentsSummaryDe:
          formatKonfigAttachSummaryDe(withRefs, Boolean(bundle.lastResultUrl)) || bundle.attachmentsSummaryDe,
      }
      board = boardWithBundle(board, bundle)
    }
  }
  let nextBoard = board
  const panel = nextBoard.panels.find((p) => p.id === panelId)
  if (!panel) throw new Error('Bild nicht gefunden.')
  const refs = konfigRegieRefsFromAttachments(bundle.attachments)
  const expandedPaintEn = konfigScenePaintEnForMaler(
    bundle.paintEn,
    bundle.attachments,
    bundle.cameraDe || panel.regiePlan?.cameraDe,
  )
  const placeName =
    konfigPanelRegiebuchPlaceName(panel, continuity) ||
    panel.regiePlan?.place ||
    panel.settingHint ||
    ''
  const shotPeople = konfigPanelPeopleInShot(panel, continuity, dialog)
  const bodies =
    panel.regiePlan?.bodies?.length
      ? panel.regiePlan.bodies
      : shotPeople.length
        ? shotPeople
        : panel.placements.map((p) => p.name)
  if (bundle.sendLastStillToPainter) {
    const legacyUrl =
      bundle.lastResultUrl?.startsWith('http')
        ? bundle.lastResultUrl
        : panel.stillUrl?.startsWith('http')
          ? panel.stillUrl
          : undefined
    if (legacyUrl && !refs.some((r) => r.url === legacyUrl)) {
      refs.push({
        id: `K${refs.length + 1}`,
        url: legacyUrl,
        useEn:
          'Previous painted still for this panel — only adjust what the prompt asks; keep room layout and faces unless the prompt says otherwise.',
      })
    }
  }
  const customPlan: FilmRegiePlan = {
    place: placeName,
    bodies,
    screens: panel.regiePlan?.screens ?? [],
    surfaces: panel.regiePlan?.surfaces,
    refs,
    paintEn: expandedPaintEn,
    cameraDe: bundle.cameraDe || panel.regiePlan?.cameraDe || 'Wie im Prompt.',
    cameraEn: konfigCameraEnForPlan(bundle.cameraDe || panel.regiePlan?.cameraDe),
    sameFraming: false,
    model: 'konfig',
    modelNoteDe: 'Geplant über Konfig-Senden — nur Konfig-Anhänge, kein altes Board-Bild ohne Haken.',
  }
  nextBoard = {
    ...nextBoard,
    panels: nextBoard.panels.map((p) =>
      p.id === panelId ? { ...p, regiePlan: customPlan, regiePlanError: undefined } : p,
    ),
  }
  await updateDialog(dialogId, userId, { filmStoryboard: normalizeFilmStoryboard(nextBoard) }, profile)
  const painted = await stillFilmPanel(
    dialogId,
    userId,
    panelId,
    style,
    profile,
    undefined,
    undefined,
    undefined,
    {
      skipRefApproval: true,
      konfigPaint: true,
      includePanelStillAsRef: Boolean(bundle.sendLastStillToPainter),
    },
  )
  nextBoard = normalizeFilmStoryboard(painted.board)
  const paintedPanel = nextBoard.panels.find((p) => p.id === panelId)
  const paintedUrl = paintedPanel?.stillUrl
  approved = {
    ...approved,
    approvedAt: undefined,
    regieReview: undefined,
    lastResultUrl: paintedUrl,
    paintArchive: paintedUrl?.startsWith('http')
      ? pushKonfigPaintArchive(approved, paintedUrl, { noteDe: 'Gerade gemalt' })
      : approved.paintArchive,
    updatedAt: new Date().toISOString(),
  }
  if (paintedPanel) {
    approved.paintArchive = konfigPaintArchiveMerged(approved.paintArchive, paintedPanel.regieAttempts)
  }
  board = boardWithBundle(nextBoard, approved)
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Szenenbild konnte nicht gespeichert werden.')
  }
  return {
    dialog: updated,
    board: normalizeFilmStoryboard(updated.filmStoryboard),
    noteDe: 'Szenenbild gemalt. Die Regie prüft als Nächstes (eigener Schritt).',
    reviewPending: true,
  }
}

/** Regie-Prüfung + Korrekturvorschlag nach Malen — eigene Anfrage (Vercel-Zeitlimit). */
export async function konfigReviewAfterPaint(
  dialogId: string,
  userId: string,
  bundleKey: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; noteDe: string }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const bundle = board.konfig?.bundles[bundleKey]
  if (!bundle || bundle.kind !== 'panel') throw new Error('Nur nach Szenenbild-Malen.')
  const panel = board.panels.find((p) => p.id === bundle.target)
  if (!panel?.stillUrl?.startsWith('http')) throw new Error('Kein frisches Bild zum Prüfen.')
  const paintedUrl = panel.stillUrl
  let noteDe = 'Die Regie hat geprüft.'
  let nextBoard = board
  let approved = bundle
  try {
    const reviewed = await konfigReviewPaintedPanel(
      dialog,
      board,
      bundle,
      panel,
      paintedUrl,
      userId,
    )
    approved = reviewed.bundle
    noteDe = reviewed.noteDe
    nextBoard = {
      ...board,
      panels: board.panels.map((p) => (p.id === panel.id ? reviewed.panel : p)),
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message.trim() : ''
    approved = {
      ...bundle,
      regieReview: {
        at: new Date().toISOString(),
        checked: false,
        ok: false,
        stillUrl: paintedUrl,
        noteDe: msg || 'Prüfung fehlgeschlagen.',
        replyDe: clipKonfigReplyDe(
          'Prüfung hat nicht geklappt — Vorschau ist trotzdem das neue Bild. Kurz im Chat sagen, was noch falsch ist.',
        ),
      },
      updatedAt: new Date().toISOString(),
    }
    noteDe = 'Die Regie konnte nicht fertig prüfen. Das gemalte Bild bleibt in der Vorschau.'
  }
  const out = boardWithBundle(nextBoard, approved)
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: out }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Prüfung konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard), noteDe }
}

const KONFIG_STILL_SEED_MSG =
  '[Beim ersten Öffnen] Schlage kurz paintEn und cameraDe für diesen Shot vor. Trage alle fehlenden aktiven Referenzen in suggestedAttachments (mit assetId) ein — keine Rückfrage.'

/** Beim ersten Öffnen eines Szenenbilds: Chips aus aktiven Referenzen, optional ein Regie-Vorschlag. */
export async function konfigSeedStillPanel(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{
  dialog: Dialog
  board: FilmStoryboard
  bundle: KonfigPromptBundle
  seededChat?: boolean
}> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const panel = board.panels.find((p) => p.id === panelId)
  if (!panel) throw new Error('Bild nicht gefunden.')
  const continuity = board.continuity ? tidyContinuity(board.continuity) : undefined
  const library = await listStoryAssets(userId).catch(() => [] as StoryLibraryAsset[])
  const active = normalizeActiveRefs(board.konfig)
  const key = konfigKeyPanel(panelId)
  const base = bundleFor(board, key, 'panel', panelId)
  const defaultAttachments =
    continuity && library.length
      ? konfigAttachmentsFromActiveRefsForPanel(continuity, active, library, panel, base.attachments, dialog)
      : base.attachments
  const suggestions =
    continuity && library.length
      ? filterResolvableKonfigSuggestions(
          konfigSuggestedFromActiveRefs(continuity, active, library, panel, defaultAttachments, dialog),
          library,
          active,
          continuity,
          panel,
        )
      : []
  const bundle: KonfigPromptBundle = {
    ...base,
    attachments: defaultAttachments,
    attachmentsSummaryDe:
      formatKonfigAttachSummaryDe(defaultAttachments, Boolean(base.lastResultUrl)) || base.attachmentsSummaryDe,
    updatedAt: new Date().toISOString(),
  }
  if (suggestions.length) bundle.suggestedAttachments = suggestions
  else delete bundle.suggestedAttachments
  board = boardWithBundle(board, bundle)
  const seededChat = false
  const skipSeedChat =
    Boolean(panel.stillUrl?.startsWith('http')) &&
    Boolean(base.paintEn.trim() || base.approvedAt || base.regieReview?.ok)
  if (!base.chat.length && !skipSeedChat) {
    const withRegie = await konfigChat(
      dialogId,
      userId,
      'stills',
      panelId,
      KONFIG_STILL_SEED_MSG,
      defaultAttachments,
      profile,
    )
    return { ...withRegie, seededChat: true }
  }
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Konfig konnte nicht gespeichert werden.')
  }
  const outBoard = normalizeFilmStoryboard(updated.filmStoryboard)
  return {
    dialog: updated,
    board: outBoard,
    bundle: outBoard.konfig?.bundles[key] ?? bundle,
    seededChat,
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

/** Früheres Zwischenergebnis wieder als aktuelles Szenenbild setzen — kein Maler-Lauf. */
export async function konfigRestorePanelStill(
  dialogId: string,
  userId: string,
  bundleKey: string,
  imageUrl: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; noteDe: string }> {
  const url = imageUrl.trim()
  if (!url.startsWith('http')) throw new Error('Ungültige Bild-Adresse.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const bundle = board.konfig?.bundles[bundleKey]
  if (!bundle || bundle.kind !== 'panel') throw new Error('Nur für Szenenbilder.')
  const panelId = bundle.target
  const panel = board.panels.find((p) => p.id === panelId)
  if (!panel) throw new Error('Bild nicht gefunden.')
  const allowed = new Set(
    konfigPaintArchiveMerged(bundle.paintArchive, panel.regieAttempts).map((e) => e.url),
  )
  if (panel.stillUrl) allowed.add(panel.stillUrl)
  if (!allowed.has(url)) throw new Error('Dieses Bild gehört nicht zum Verlauf dieses Szenenbilds.')
  board = {
    ...board,
    panels: board.panels.map((p) =>
      p.id === panelId ? { ...p, stillUrl: url, regieCheck: undefined } : p,
    ),
  }
  const nextBundle: KonfigPromptBundle = {
    ...bundle,
    lastResultUrl: url,
    approvedAt: undefined,
    updatedAt: new Date().toISOString(),
  }
  board = boardWithBundle(board, nextBundle)
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board }, profile)
  if (!updated?.filmStoryboard || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Wiederherstellen fehlgeschlagen.')
  }
  return {
    dialog: updated,
    board: normalizeFilmStoryboard(updated.filmStoryboard),
    noteDe: 'Diese Version ist wieder das aktuelle Szenenbild. Nichts wurde neu gemalt.',
  }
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
  const nextContinuity = mergeRegiebuchLookPatches(continuity, {
    places: [{ name: place.name, lookDe: nextLookDe, lookEn: place.lookEn }],
  })
  let nextBoard: FilmStoryboard = normalizeFilmStoryboard({ ...board, continuity: nextContinuity })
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

const SYNC_REGIEBUCH_SYSTEM = `Du bist die Regie. Jean-Marie will das Regiebuch schlank halten: Namen, Lage, Notizen — kein langer Raum- oder Kleidungstext, wenn es schon ein aktives Katalog-Bild gibt.
Du liest den Dialog und siehst Vorschaubilder. Pro Person/Ort mit Referenzbild: lookDe nur Kurzzeiger (z.B. «Lena: siehe aktives Stammbild im Katalog.» oder «Siehe Referenzbild (aktiver Katalog).») plus situationDe und notesDe nur Story-Fakten.
Beschreibe Wände/Möbel/Kleidung NICHT ausführlich — das steht im Bild. lookEn: «Match the active catalog reference image exactly.»
Nur bei klarem Widerspruch zwischen Dialog-Text und Bild: conflictDe mit einem kurzen deutschen Satz, sonst weglassen.
Gib alle genannten Figuren und Orte wieder — nichts weglassen.
Nur JSON: { "noteDe": "", "people": [{ "name": "", "lookDe": "", "lookEn": "", "conflictDe": "" }], "places": [{ "name": "", "lookDe": "", "lookEn": "", "conflictDe": "" }] }`

export async function konfigSaveActiveRefs(
  dialogId: string,
  userId: string,
  activeRefs: FilmKonfigActiveRefs,
  profile?: UserProfile | null,
  opts?: { regiebuchNamesOnly?: boolean },
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const library = await listStoryAssets(userId).catch(() => [])
  let board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const konfig = normalizeKonfigState(board.konfig)
  const nextKonfig = {
    ...konfig,
    activeRefs: normalizeActiveRefs({ activeRefs }),
    ...(opts?.regiebuchNamesOnly === true
      ? { regiebuchNamesOnly: true }
      : opts?.regiebuchNamesOnly === false
        ? { regiebuchNamesOnly: false }
        : {}),
  }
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
  const namesOnly = regiebuchNamesOnlyActive(continuity, active, board.konfig?.regiebuchNamesOnly)
  const dialogText = storyTextForContinuity(dialog, board)
  const imageUrls: string[] = []
  const lines: string[] = [
    `Dialog-Auszug:\n${dialogText.slice(0, 6000)}`,
    namesOnly
      ? 'MODUS: Drehbuch nur Namen + Notizen — lookDe je Person/Ort NUR Kurzzeiger (z.B. «siehe aktives Stammbild im Katalog»), KEINE Wände, Möbel oder Kleidung beschreiben.'
      : 'Aktive Referenzen:',
  ]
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
  const proposal = normalizeRegiebuchSyncProposal(
    continuity,
    active,
    {
      at: new Date().toISOString(),
      noteDe: typeof value.noteDe === 'string' ? value.noteDe.trim() : 'Kurzzeiger + Lage — Details im Katalog.',
      people: (value.people ?? []).filter((p) => p.name?.trim()),
      places: (value.places ?? []).filter((p) => p.name?.trim()),
    },
    namesOnly,
  )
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
  const conflicts = regiebuchSyncConflicts(dialogText, proposal)
  if (conflicts.length && !opts.force) {
    return {
      dialog,
      board,
      noteDe: 'Im Dialog steht noch etwas anders. Mit «Trotzdem» bestätigen oder Dialog anpassen.',
      conflicts,
    }
  }
  const nextContinuity = mergeRegiebuchLookPatches(continuity, {
    people: proposal.people.map((p) => ({
      name: p.name,
      lookDe: p.lookDe.trim(),
      lookEn: p.lookEn.trim() || LOOK_EN_REF_POINTER,
    })),
    places: proposal.places.map((p) => ({
      name: p.name,
      lookDe: p.lookDe.trim(),
      lookEn: p.lookEn.trim() || LOOK_EN_REF_POINTER,
    })),
    ...(proposal.noteDe ? {} : {}),
  })
  let nextBoard: FilmStoryboard = normalizeFilmStoryboard({ ...board, continuity: nextContinuity })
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