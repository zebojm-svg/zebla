/**
 * Fünf Schritte: Status und Kosten aus den gespeicherten Daten.
 * Der Wegweiser zwingt nichts, er zeigt nur.
 */

import { missingChorusNames, spokenVoiceCount } from './chorus.js'
import {
  countMissingSourceText,
  countRemainingTargetWork,
  dialogNeedsNativeFill,
  dialogNeedsTargetTranslation,
  lineStoryText,
} from './film-dialog-native.js'
import {
  grundbildMasters,
  hasGrundbild,
  looksToSuggest,
  placesToDraw,
  prepareOpen,
  readyToPaint,
  sheetsToDraw,
} from './film-evening.js'
import { mimicCostRappen, mimicJobsFromPlan, shotWorldsOf } from './film-kamera-regie.js'
import { acceptedMimicUrl, livingJobDone, livingJobs, type LivingJob } from './film-mimic.js'
import { closeUpsShown } from './film-wide-living.js'
import { openViewShots, viewCostRappen, viewShotsOf } from './film-blickwinkel.js'
import { countRegieSummary, isRegieReport } from './film-regie-aufsicht.js'
import { isAnimalFigure, sceneCastMode, sceneBaseUrl, stageSceneGroups } from './film-stage-scene.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  panelForDialogLine,
  panelsForDialogScene,
} from './film-storyboard.js'
import type { FilmStoryboard } from './film-storyboard.js'
import { inferDialogLineKind, type Dialog, type DialogLine } from './types.js'
import { lineSpeechText } from './line-speech.js'
import { storyTextHash } from './film-story-stamp.js'
import { closeUpsOf } from './film-close-ups.js'
import { addRappen, formatRappenDe, PRICE_RAPPEN, timesPrice } from './price-table.js'
import { sameFigureName } from './film-figure-sheet.js'
import { staleVoiceLineIds } from './voice-stamp.js'

export type WorkflowStepId = 'story' | 'pictures' | 'mimic' | 'translate' | 'audio'

export type WorkflowState = 'done' | 'open' | 'running' | 'stale' | 'error'

export type WorkflowActionId =
  | 'write'
  | 'prepare'
  | 'paint'
  | 'mimic'
  | 'translate'
  | 'voices'
  | 'play'
  | 'views'
  | 'skipMimic'

export type StaleBits = {
  lines: string[]
  pictures: string[]
  voices: string[]
}

export type WorkflowStepStatus = {
  id: WorkflowStepId
  state: WorkflowState
  /** Ein Satz, Deutsch — die Oberfläche übersetzt über Keys, das Prüfskript liest das. */
  reason: string
  stale?: StaleBits
}

export type WorkflowCostItem = {
  label: string
  count: number
  rappen: number
}

export type WorkflowNext = {
  step: WorkflowStepId
  action: WorkflowActionId
  count: number
  rappen: number
  items: WorkflowCostItem[]
  /** Kurz, für den Knopf, ohne i18n. */
  labelDe: string
}

export type WorkflowGuide = {
  steps: WorkflowStepStatus[]
  next: WorkflowNext | null
  prepareTotal: WorkflowNext
  regieQuestions: number
  regieApplied: number
}

export function boardOf(dialog: Pick<Dialog, 'filmStoryboard'>): FilmStoryboard | null {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return null
  return normalizeFilmStoryboard(dialog.filmStoryboard)
}

function spokenLines(dialog: Pick<Dialog, 'sections'>): DialogLine[] {
  const out: DialogLine[] = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if ((lineStoryText(line) || '').trim()) out.push(line)
    }
  }
  return out
}

function storyLineCount(dialog: Pick<Dialog, 'sections'>): number {
  return spokenLines(dialog).length
}

function stampForLine(
  dialog: Pick<Dialog, 'sections' | 'stagePlaces' | 'stageRooms' | 'stageScenePlan'>,
  board: FilmStoryboard,
  panel: { id: string; storyStamp?: Record<string, string> },
  lineId: string,
): string | undefined {
  const own = panel.storyStamp?.[lineId]
  if (own) return own
  const group = stageSceneGroups(dialog as Dialog, board).find((item) => item.panelIds.includes(panel.id))
  const master = group ? board.panels.find((item) => item.id === group.panelIds[0]) : undefined
  return master?.storyStamp?.[lineId]
}

/**
 * Die Bilder dieser Zeilen passen zum jetzigen Text (Text geändert, Bild absichtlich behalten):
 * Der Stempel am Bild bekommt den neuen Text. Zeilen ohne Stempel bleiben, wie sie sind.
 */
export function restampedBoard(
  dialog: Pick<Dialog, 'sections' | 'stagePlaces' | 'stageRooms' | 'stageScenePlan'>,
  board: FilmStoryboard,
  lineIds: string[],
): FilmStoryboard {
  const byId = new Map((dialog.sections ?? []).flatMap((section) => section.lines ?? []).map((line) => [line.id, line]))
  const panels = board.panels.map((panel) => ({ ...panel, ...(panel.storyStamp ? { storyStamp: { ...panel.storyStamp } } : {}) }))
  const next: FilmStoryboard = { ...board, panels }
  for (const lineId of lineIds) {
    const line = byId.get(lineId)
    if (!line) continue
    const panel = panelForDialogLine(next, lineId, dialog as Dialog)
    if (!panel) continue
    const group = stageSceneGroups(dialog as Dialog, next).find((item) => item.panelIds.includes(panel.id))
    const master = group ? panels.find((item) => item.id === group.panelIds[0]) : undefined
    const holder = panel.storyStamp?.[lineId] ? panel : master?.storyStamp?.[lineId] ? master : undefined
    if (holder?.storyStamp) holder.storyStamp[lineId] = storyTextHash(lineStoryText(line))
  }
  return next
}

export function stalePictureBits(
  dialog: Pick<Dialog, 'sections' | 'filmStoryboard'>,
  board: FilmStoryboard | null,
): StaleBits {
  const empty: StaleBits = { lines: [], pictures: [], voices: [] }
  if (!board || storyLineCount(dialog) === 0) return empty
  const lines: string[] = []
  const pictures: string[] = []
  for (const line of spokenLines(dialog)) {
    const panel = panelForDialogLine(board, line.id, dialog)
    if (!panel) continue
    const stamp = stampForLine(dialog, board, panel, line.id)
    if (!stamp) continue
    if (stamp === storyTextHash(lineStoryText(line))) continue
    lines.push(line.id)
    pictures.push(panel.id)
  }
  return { lines, pictures, voices: [] }
}

export function staleVoiceBits(dialog: Dialog): string[] {
  const ids = new Set(staleVoiceLineIds(dialog))
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (inferDialogLineKind(line) === 'action') continue
      if (!lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()) continue
      if (missingChorusNames(dialog, line).length) ids.add(line.id)
    }
  }
  return [...ids]
}

export function missingVoiceTakes(dialog: Dialog): number {
  let n = 0
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (!lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()) continue
      const voices = spokenVoiceCount(dialog, line)
      if (voices < 2) {
        if (!line.audioUrl) n += 1
        continue
      }
      n += missingChorusNames(dialog, line).length
    }
  }
  return n
}

/** Der Mund sind zwei günstige Bilder in der Nahaufnahme (zu und rund) und eins im Bild beider. */
export function livingCostFromJobs(jobs: LivingJob[]): { lite: number; mouths: number; rappen: number } {
  const mouths = jobs.filter((job) => job.part === 'mouth').length
  const lite = jobs.length - mouths + mouths * 2
  return {
    lite,
    mouths,
    rappen: addRappen(timesPrice(lite, 'imageLite1k'), timesPrice(mouths, 'mouth4k')),
  }
}

export function mimicJobsOpen(dialog: Dialog, board: FilmStoryboard | null): number {
  if (!board) return 0
  let n = 0
  const { lines } = shotWorldsOf(dialog, board)
  const closeUpLines = new Set(closeUpsOf(board).filter((item) => item.url && !item.failed).flatMap((item) => item.lineIds))
  for (const group of stageSceneGroups(dialog, board)) {
    const master = board.panels.find((item) => item.id === group.panelIds[0])
    if (!master || !sceneBaseUrl(dialog, board, master.id)) continue
    // Szene mit Nahaufnahmen: Die Gesichter zeigt der Film dort, die alte Mimik braucht es nicht.
    const groupLines = board.panels.filter((item) => group.panelIds.includes(item.id)).flatMap((item) => item.lineIds ?? [])
    if (groupLines.some((id) => closeUpLines.has(id))) continue
    const cast = sceneCastMode(dialog, board, master.id)
    const lineId = master.lineIds?.[0]
    const sceneKey = lines.find((item) => item.id === lineId)?.sceneKey ?? '1'
    const jobs = mimicJobsFromPlan(dialog.stageShotPlan, sceneKey, cast.speakers)
    n += jobs.filter(
      (job) => !acceptedMimicUrl(master.stageMimicShots, job.name, job.mood, sameFigureName),
    ).length
  }
  return n
}

/** Geplante Blickwinkel, noch nicht gemalt. Freiwillig: der Wegweiser nennt sie nur. */
export function viewsOpen(board: FilmStoryboard | null): number {
  if (!board) return 0
  return board.panels.reduce((n, panel) => n + openViewShots(panel).length, 0)
}

/**
 * Bild-Marken aus einem eingefügten Drehbuch, für die noch kein Blickwinkel geplant ist.
 * Die erste Marke einer Szene ist das Grundbild, jede weitere ein Blickwinkel.
 */
export function scriptViewsUnplanned(dialog: Dialog, board: FilmStoryboard | null): number {
  if (!board) return 0
  // Bild-Marken (ausser der ersten pro Szene, dem Grundbild), zu denen es noch keinen Blickwinkel gibt.
  const planned = new Set(board.panels.flatMap((panel) => viewShotsOf(panel).map((view) => view.lineId)))
  let n = 0
  for (const section of dialog.sections ?? []) {
    const marks = (section.lines ?? []).filter((line) => line.newPicture)
    n += marks.slice(1).filter((line) => !planned.has(line.id)).length
  }
  return n
}

/** Was «Lebendig machen» pro Szene noch malen müsste: Grundbild-Panel und Aufträge. */
export function livingJobsByScene(dialog: Dialog, board: FilmStoryboard | null): Array<{ panelId: string; jobs: LivingJob[] }> {
  if (!board) return []
  const out: Array<{ panelId: string; jobs: LivingJob[] }> = []
  // Nur malen, was der Film zeigt: Nahaufnahmen, die keine Zeile zeigt, bleiben weg.
  const shown = closeUpsShown(dialog, board)
  const visible = (job: LivingJob) => shown.some((item) => item.mood === job.mood && sameFigureName(item.name, job.name))
  for (const group of stageSceneGroups(dialog, board)) {
    const master = board.panels.find((item) => item.id === group.panelIds[0])
    if (!master?.stageMimicShots?.length) continue
    const jobs = [
      ...livingJobs(master.stageMimicShots, (name) => !isAnimalFigure(dialog, name)),
      ...sceneCastMode(dialog, board, master.id)
        .speakers.filter((name) => !isAnimalFigure(dialog, name))
        .map((name) => ({ name, mood: 'spricht' as const, part: 'mouth' as const })),
    ].filter((job) => visible(job) && !livingJobDone(job, master.stageMimicShots, master.stageBenchMouths, sameFigureName))
    if (jobs.length) out.push({ panelId: master.id, jobs })
  }
  return out
}

export function livingJobsOpen(dialog: Dialog, board: FilmStoryboard | null): LivingJob[] {
  return livingJobsByScene(dialog, board).flatMap((scene) => scene.jobs)
}

export function prepareCostItems(dialog: Dialog, board: FilmStoryboard | null): WorkflowCostItem[] {
  const items: WorkflowCostItem[] = []
  items.push({ label: 'Regie und Plan', count: 2, rappen: timesPrice(2, 'textPro') })
  if (looksToSuggest(dialog, board).length) {
    items.push({ label: 'Aussehen', count: 1, rappen: timesPrice(1, 'textFlash') })
  }
  const places = placesToDraw(dialog).length
  if (places) items.push({ label: 'Orte', count: places, rappen: timesPrice(places, 'imageGood4k') })
  const sheets = sheetsToDraw(dialog, board).length
  if (sheets) items.push({ label: 'Figurenkarte', count: sheets, rappen: timesPrice(sheets, 'imageGood4k') })
  return items
}

function nextFromItems(
  step: WorkflowStepId,
  action: WorkflowActionId,
  labelDe: string,
  items: WorkflowCostItem[],
  count = items.reduce((n, item) => n + item.count, 0),
): WorkflowNext {
  return {
    step,
    action,
    count,
    rappen: addRappen(...items.map((item) => item.rappen)),
    items,
    labelDe,
  }
}

export function storyWorkflow(dialog: Dialog, board?: FilmStoryboard | null): WorkflowGuide {
  const shown = board ?? boardOf(dialog)
  const lines = storyLineCount(dialog)
  const pictureStale = stalePictureBits(dialog, shown)
  const voiceStale = staleVoiceBits(dialog)
  const hasPics = hasGrundbild(dialog, shown)
  const paintIds = grundbildMasters(dialog, shown)
  const needPrepare = prepareOpen(dialog, shown)
  const needPaint = readyToPaint(dialog, shown)
  const mimicN = mimicJobsOpen(dialog, shown)
  // Ist «Lebendig» für die Folge aus, gibt es dort nichts zu tun.
  const living = dialog.livingOff ? [] : livingJobsOpen(dialog, shown)
  const livingCost = livingCostFromJobs(living)
  const viewsLeft = viewsOpen(shown)
  const viewsTodo = viewsLeft + scriptViewsUnplanned(dialog, shown)
  const targetLeft = countRemainingTargetWork(dialog)
  const nativeLeft = countMissingSourceText(dialog)
  const voiceLeft = missingVoiceTakes(dialog)
  const report = isRegieReport(dialog.regieReport) ? dialog.regieReport : null
  const summary = countRegieSummary(report)
  const picturesStale = Boolean(shown && lines > 0 && (pictureStale.lines.length > 0))
  const voicesStaleOnPics = Boolean(hasPics && voiceStale.length > 0)

  const steps: WorkflowStepStatus[] = [
    {
      id: 'story',
      state: lines > 0 ? 'done' : 'open',
      reason: lines > 0 ? `${lines} Zeilen in der Ursprungssprache.` : 'Noch keine Geschichte.',
    },
    {
      id: 'pictures',
      state: picturesStale ? 'stale' : hasPics && !needPaint ? 'done' : 'open',
      reason: picturesStale
        ? `${pictureStale.lines.length} Zeilen passen nicht mehr zu den Bildern.`
        : hasPics && !needPaint
          ? 'Grundbilder sind da.'
          : needPaint
            ? `${paintIds.length} Grundbilder fehlen noch.`
            : 'Orte, Figuren und Grundbilder fehlen noch.',
      stale: picturesStale ? pictureStale : undefined,
    },
    {
      id: 'mimic',
      state: mimicN < 1 && living.length < 1 ? (hasPics ? 'done' : 'open') : 'open',
      reason:
        (mimicN < 1 && living.length < 1
          ? hasPics
            ? 'Gesichter sind da, oder nicht nötig.'
            : 'Zuerst die Bilder.'
          : `${mimicN} Gesichter und ${living.length} lebendige Teile offen.`) +
        (viewsTodo > 0 ? ` ${viewsTodo} Blickwinkel aus dem Drehbuch noch nicht gemalt.` : ''),
    },
    {
      id: 'translate',
      state:
        targetLeft > 0 || dialogNeedsTargetTranslation(dialog) || nativeLeft > 0
            ? 'open'
            : lines > 0
              ? 'done'
              : 'open',
      reason:
        targetLeft > 0
          ? `${targetLeft} Zeilen ohne Zielsprache oder Birkenbihl.`
          : nativeLeft > 0
            ? `${nativeLeft} Zeilen ohne Ursprungssprache.`
            : lines > 0
              ? 'Zielsprache steht.'
              : 'Noch kein Text zum Übersetzen.',
    },
    {
      id: 'audio',
      state: voicesStaleOnPics || (voiceStale.length > 0 && voiceLeft === 0)
        ? 'stale'
        : voiceLeft > 0 || lines === 0
          ? 'open'
          : 'done',
      reason:
        voiceLeft > 0
          ? `${voiceLeft} Stimmen fehlen noch.`
          : voiceStale.length > 0
            ? `${voiceStale.length} Stimmen passen nicht mehr zum Text.`
            : lines > 0
              ? 'Stimmen sind da.'
              : 'Noch kein Text zum Sprechen.',
      stale: voiceStale.length ? { lines: [], pictures: [], voices: voiceStale } : undefined,
    },
  ]

  const prepareItems = prepareCostItems(dialog, shown)
  const prepareTotal = nextFromItems(
    'pictures',
    'prepare',
    `Alles vorbereiten · ${formatRappenDe(addRappen(...prepareItems.map((i) => i.rappen)))}`,
    prepareItems,
  )

  let next: WorkflowNext
  if (lines === 0) {
    next = nextFromItems('story', 'write', 'Dialog daraus machen · kostenlos', [], 0)
  } else if (needPrepare) {
    next = prepareTotal
  } else if (needPaint) {
    const n = paintIds.length
    next = nextFromItems(
      'pictures',
      'paint',
      `Grundbilder malen · ${n} Bilder · ${formatRappenDe(timesPrice(n, 'imageGood4k') + timesPrice(n, 'paintReview'))}`,
      [
        { label: 'Grundbilder', count: n, rappen: timesPrice(n, 'imageGood4k') },
        { label: 'Leo prüft die Aufträge', count: n, rappen: timesPrice(n, 'paintReview') },
      ],
      n,
    )
  } else if (hasPics && viewsTodo > 0) {
    const rappen = viewCostRappen(viewsTodo)
    next = nextFromItems(
      'pictures',
      'views',
      `Blickwinkel malen · ${viewsTodo} Bilder · ${formatRappenDe(rappen)}`,
      [{ label: 'Blickwinkel', count: viewsTodo, rappen }],
      viewsTodo,
    )
  } else if (mimicN > 0) {
    const rappen = mimicCostRappen(mimicN)
    next = nextFromItems(
      'mimic',
      'mimic',
      `Mimik malen · ${mimicN} Bilder · ${formatRappenDe(rappen)}`,
      [{ label: 'Gesichter', count: mimicN, rappen }],
      mimicN,
    )
  } else if (living.length > 0) {
    next = nextFromItems(
      'mimic',
      'mimic',
      `Lebendig machen · ${living.length} Bilder · ${formatRappenDe(livingCost.rappen)}`,
      [
        ...(livingCost.lite
          ? [{ label: 'Lebendig Lite', count: livingCost.lite, rappen: timesPrice(livingCost.lite, 'imageLite1k') }]
          : []),
        ...(livingCost.mouths
          ? [{ label: 'Mund 4K', count: livingCost.mouths, rappen: timesPrice(livingCost.mouths, 'mouth4k') }]
          : []),
      ],
      living.length,
    )
  } else if (targetLeft > 0 || dialogNeedsTargetTranslation(dialog) || dialogNeedsNativeFill(dialog)) {
    const n = Math.max(targetLeft, nativeLeft, 1)
    const rappen = timesPrice(Math.max(1, Math.ceil(n / 8)), 'textFlash')
    next = nextFromItems(
      'translate',
      'translate',
      `Zielsprache machen · ${n} Zeilen · ${formatRappenDe(rappen)}`,
      [{ label: 'Text-Aufruf', count: Math.max(1, Math.ceil(n / 8)), rappen }],
      n,
    )
  } else if (voiceLeft > 0) {
    const rappen = timesPrice(voiceLeft, 'voiceGoogle')
    next = nextFromItems(
      'audio',
      'voices',
      `Stimmen machen · ${voiceLeft} Stimmen · ${formatRappenDe(rappen)}`,
      [{ label: 'Stimmen', count: voiceLeft, rappen }],
      voiceLeft,
    )
  } else {
    next = nextFromItems('audio', 'play', 'Abspielen', [], 0)
  }

  return {
    steps,
    next,
    prepareTotal,
    regieQuestions: summary.questions,
    regieApplied: summary.applied,
  }
}

export function scenePictureStatus(
  dialog: Dialog,
  board: FilmStoryboard,
  sceneId: string,
): { reason: string; action: 'paint' | 'people' | 'done'; rappen: number } {
  const panels = panelsForDialogScene(board, dialog, sceneId)
  const group = panels[0] ? stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(panels[0]!.id)) : undefined
  const master = group
    ? board.panels.find((panel) => panel.id === group.panelIds[0])
    : panels[0]
  if (!master || !sceneBaseUrl(dialog, board, master.id)) {
    return { reason: 'Grundbild fehlt.', action: 'paint', rappen: timesPrice(1, 'imageGood4k') }
  }
  if (!master.stagePeopleBoxes?.length) {
    return { reason: 'Personen im Grundbild noch nicht gefunden.', action: 'people', rappen: timesPrice(1, 'peopleLook') }
  }
  return { reason: 'Grundbild ist da.', action: 'done', rappen: 0 }
}

export { formatRappenDe, PRICE_RAPPEN }
