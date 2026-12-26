/**
 * Lebendig auf den ganzen Bildern: Die meisten Zeilen zeigen nicht eine Nahaufnahme, sondern den
 * ganzen Raum mit allen. Pro solchem Bild malt Zebla einmal «alle blinzeln» und einmal «die
 * Sprechenden öffnen den Mund» und schneidet daraus für jede Person ihr eigenes kleines Stück.
 * Beim Abspielen blinzelt jede Person für sich, und nur der Mund der Person, die spricht, bewegt sich.
 * Es wird nur gemalt, was der Film wirklich zeigt.
 */
import { filmSlides } from './film-slides.js'
import { isAnimalFigure, stageSceneGroups, watchBase } from './film-stage-scene.js'
import { viewShotsOf } from './film-blickwinkel.js'
import { sameFigureName } from './film-figure-sheet.js'
import { patchFor, type LivingPatch } from './film-mimic.js'
import { PRICE_RAPPEN } from './price-table.js'
import type { Dialog } from './types.js'
import type { FilmStoryboard, StagePersonBoxes } from './film-storyboard.js'

export type WidePart = 'blink' | 'mouth'

/** Ein gemaltes ganzes Bild: «alle blinzeln» oder «Mund offen», mit einem Stück pro Person. */
export type WideLiving = {
  base: string
  part: WidePart
  pieces: Array<{ name: string; patch: LivingPatch }>
  /** Personen ohne brauchbares Stück (Bildprüfung abgelehnt oder nichts gefunden). */
  failed?: string[]
}

export type WideLivingJob = {
  panelId: string
  url: string
  part: WidePart
  names: string[]
  /** Auf wie vielen Zeilen man dieses Bild sieht. */
  lines: number
}

const plain = (value: string) => value.trim().split('?')[0]

/** Wer auf diesem Bild steht (Kopie, Blickwinkel oder Grundbild), ohne Tiere. */
export function wideBoxesFor(
  dialog: Pick<Dialog, 'id' | 'stageLooks'>,
  holder: Parameters<typeof viewShotsOf>[0] & { stagePeopleBoxes?: StagePersonBoxes[] },
  url: string,
): StagePersonBoxes[] {
  const view = viewShotsOf(holder).find((item) => plain(item.url || '') === plain(url))
  const boxes = view?.peopleBoxes ?? holder?.stagePeopleBoxes ?? []
  return boxes.filter((box) => box.name && !isAnimalFigure(dialog, box.name))
}

/** Was noch zu malen ist: pro ganzem Bild, das der Film zeigt, Blinzeln und Mund der Sprechenden. */
export function wideLivingJobs(dialog: Dialog, board: FilmStoryboard | null): WideLivingJob[] {
  if (!board) return []
  const lines = new Map(dialog.sections.flatMap((section) => section.lines).map((line) => [line.id, line]))
  const groups = stageSceneGroups(dialog, board)
  const seen = new Map<string, { panelId: string; names: string[]; speakers: Set<string>; lines: number }>()
  for (const slide of filmSlides(dialog, board)) {
    if (!slide.url) continue
    for (const lineId of slide.lineIds) {
      if (slide.frames[lineId]?.kind === 'mimik') continue
      const panel = board.panels.find((item) => item.lineIds?.includes(lineId))
      const group = panel ? groups.find((item) => item.panelIds.includes(panel.id)) : undefined
      const masterId = group?.panelIds[0]
      if (!panel || !masterId) continue
      const key = `${masterId}|${plain(slide.url)}`
      let entry = seen.get(key)
      if (!entry) {
        const holder = watchBase(dialog, board, panel.id)?.holder
        const names = holder ? wideBoxesFor(dialog, holder, slide.url).map((box) => box.name) : []
        entry = { panelId: masterId, names, speakers: new Set(), lines: 0 }
        seen.set(key, entry)
      }
      entry.lines += 1
      const speaker = lines.get(lineId)?.speaker?.trim() || ''
      const name = entry.names.find((item) => sameFigureName(item, speaker))
      if (name) entry.speakers.add(name)
    }
  }
  const jobs: WideLivingJob[] = []
  for (const [key, entry] of seen) {
    if (!entry.names.length) continue
    const url = key.slice(key.indexOf('|') + 1)
    const master = board.panels.find((item) => item.id === entry.panelId)
    const done = (part: WidePart) =>
      (master?.stageWideLiving ?? []).some((item) => item.part === part && plain(item.base) === url)
    if (!done('blink')) jobs.push({ panelId: entry.panelId, url, part: 'blink', names: entry.names, lines: entry.lines })
    if (entry.speakers.size && !done('mouth')) {
      jobs.push({ panelId: entry.panelId, url, part: 'mouth', names: [...entry.speakers], lines: entry.lines })
    }
  }
  return jobs
}

export function wideJobCostRappen(): number {
  return PRICE_RAPPEN.imageGood4k + PRICE_RAPPEN.regieVision
}

/** Welche Nahaufnahmen (Person und Ausdruck) der Film wirklich zeigt, und auf wie vielen Zeilen. */
export function closeUpsShown(dialog: Dialog, board: FilmStoryboard): Array<{ name: string; mood: string; lines: number }> {
  const out: Array<{ name: string; mood: string; lines: number }> = []
  for (const slide of filmSlides(dialog, board)) {
    for (const lineId of slide.lineIds) {
      const frame = slide.frames[lineId]
      if (frame?.kind !== 'mimik' || !frame.name) continue
      const mood = frame.mood || 'hoert'
      const found = out.find((item) => item.mood === mood && sameFigureName(item.name, frame.name!))
      if (found) found.lines += 1
      else out.push({ name: frame.name, mood, lines: 1 })
    }
  }
  return out
}

/** Auf wie vielen Zeilen man ein Ergebnis sieht: ganze Bilder plus gezeigte Nahaufnahmen. */
export function livingVisibleLines(
  dialog: Dialog,
  board: FilmStoryboard,
  close: Array<{ name: string; mood: string }>,
  wide: WideLivingJob[],
): { lines: number; total: number } {
  const urls = new Set(wide.map((job) => job.url))
  let lines = 0
  let total = 0
  for (const slide of filmSlides(dialog, board)) {
    for (const lineId of slide.lineIds) {
      total += 1
      const frame = slide.frames[lineId]
      if (frame?.kind === 'mimik') {
        if (frame.name && close.some((job) => job.mood === (frame.mood || 'hoert') && sameFigureName(job.name, frame.name!))) lines += 1
      } else if (slide.url && urls.has(plain(slide.url))) lines += 1
    }
  }
  return { lines, total }
}

/** Beim Abspielen: alle Blinzel-Stücke auf diesem Bild und der Mund der Person, die spricht. */
export function widePiecesAt(
  board: FilmStoryboard | null | undefined,
  url: string | undefined,
  speaker: string | undefined,
): { blinks: LivingPatch[]; mouth?: LivingPatch } {
  if (!board || !url) return { blinks: [] }
  const all = board.panels.flatMap((panel) => panel.stageWideLiving ?? [])
  const on = all.filter((item) => item.base && plain(item.base) === plain(url))
  const blinks = on
    .filter((item) => item.part === 'blink')
    .flatMap((item) => item.pieces.map((piece) => patchFor(piece.patch, url)))
    .filter((patch): patch is LivingPatch => Boolean(patch))
  const mouth = speaker
    ? on
        .filter((item) => item.part === 'mouth')
        .flatMap((item) => item.pieces)
        .find((piece) => sameFigureName(piece.name, speaker))?.patch
    : undefined
  return { blinks, mouth: patchFor(mouth, url) }
}

/** Auftrag an die Bild-KI. */
export function widePrompt(
  part: WidePart,
  people: Array<{ name: string; place?: string; look?: string }>,
): string {
  const who = people
    .map((item) => [item.name, item.place, item.look ? `(${item.look.trim().slice(0, 160)})` : ''].filter(Boolean).join(' '))
    .join('; ')
  const change =
    part === 'blink'
      ? `These people close their eyes, as in a blink: ${who}. Change only their eyelids; the eyes are simply closed.`
      : `These people open their mouths slightly, as in the middle of speaking a word: ${who}. Change only their lips and mouths.`
  return `Edit this picture. ${change} Do not change faces, heads, hair, the direction they look, hands, clothes or anything else. Every other pixel stays the same: the other people, the room, the light, the colours, the crop.`
}
