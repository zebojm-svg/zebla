/**
 * Eine Szene auf der Bühne: aufeinanderfolgende Bilder am selben Ort.
 * Eine Lage, ein Grundbild. Die einzelnen Bilder sind Ausschnitte daraus.
 */

import { sameFigureName } from './film-figure-sheet.js'
import { shoulderHeadsSideBySide } from './film-stage-beautify.js'
import {
  acceptedMimicUrl,
  listenerMimic,
  nextMimic,
  peopleFaceEachOther,
  sceneWantsMimic,
  type MimicMood,
} from './film-mimic.js'
import { figureHasTemplate } from './film-figure-card.js'
import { heldViewForLine, viewShotsOf } from './film-blickwinkel.js'
import { appearanceText } from './film-figure-look.js'
import { ARRANGE_CANVAS, arrangeLayersFromPanel } from './film-still-arrange.js'
import { panelsBeforeArrival, planLinesFromBoard, scenePlanRows } from './film-stage-plan.js'
import { stageCatalog, stagePlaceForPanel } from './film-stage-places.js'
import { roomStammUrl } from './film-stage-rooms.js'
import {
  shotDurationMs,
  shotIsPossible,
  shotWorldsOf,
  type CameraShot,
} from './film-kamera-regie.js'
import { inferDialogLineKind, isNarratorName, isStageSpeaker, type Dialog, type DialogLine } from './types.js'
import { lineSpeechText } from './line-speech.js'
import {
  lineIsThought,
  thoughtBubbleLayout,
  thoughtBubbleOnFace,
  type ThoughtBubbleLayout,
} from './thought.js'
import {
  dialogLinesOnPanel,
  isFilmStoryboard,
  normalizeFilmStoryboard,
  panelForDialogLine,
  type FilmPlacement,
  type FilmStoryboard,
  type FilmStoryboardPanel,
  type StagePersonBox,
  type StagePersonBoxes,
  type StageShoulderShot,
} from './film-storyboard.js'

export type StageFrameKind = 'totale' | 'nah' | 'halbnah' | 'schulter' | 'mimik'

export type StageFrame = {
  kind: StageFrameKind
  name?: string
  mood?: MimicMood
  x: number
  y: number
  w: number
  h: number
  moved?: boolean
  /** Von Hand im Menü gewählt oder am Ausschnitt gezogen. Der Plan lässt das stehen. */
  hand?: boolean
  /** Vom Plan «Mimik auf die Dialogbilder» geschrieben. Darf neu gelegt werden. */
  plan?: boolean
}

/** Der Besitzer hat die Einstellung im Menü gewählt oder am Bild gezogen. */
export function frameSetByOwner(frame: StageFrame | undefined): boolean {
  return Boolean(frame?.hand || frame?.moved)
}

/** Eine gespeicherte Einstellung bleibt, ausser der Plan hat sie selbst geschrieben. */
export function frameSetByHand(frame: StageFrame | undefined): boolean {
  if (!frame?.kind) return false
  if (frame.hand || frame.moved) return true
  return frame.plan !== true
}

export type StageSceneGroup = {
  placeKey: string
  panelIds: string[]
}

export type SceneDialog = Pick<
  Dialog,
  'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan' | 'stageRooms' | 'stageShotPlan'
>

export type WatchCrop = { x: number; y: number; w: number; h: number }

export type WatchMotion = {
  kind: 'schwenk' | 'zoom'
  from: WatchCrop
  to: WatchCrop
  durationMs: number
}

export type WatchStill = {
  url: string
  frame: StageFrame
  motion?: WatchMotion
}

/** Was Gruppen und Posen bestimmt. Ändert sich eins davon, wird neu gerechnet. */
function sceneInputs(dialog: SceneDialog, board: FilmStoryboard): unknown[] {
  const d = dialog as unknown as Record<string, unknown>
  return [d.id, d.sections, d.filmInventory, d.stageFigures, d.stagePlaces, d.stageScenePlan, board.panels, board.panels.length, board.scenes]
}

function sameInputs(a: unknown[], b: unknown[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

const groupMemory = new WeakMap<object, WeakMap<object, { inputs: unknown[]; groups: StageSceneGroup[] }>>()

/**
 * Szenen nach Ort. Bilder-Seite und Abspielen fragen das pro Zeile viele Male ab;
 * ohne Zwischenspeicher dauerte das bei Folge 3 (75 Zeilen) etwa 3 Sekunden pro Durchgang.
 */
export function stageSceneGroups(dialog: SceneDialog, board: FilmStoryboard): StageSceneGroup[] {
  const inputs = sceneInputs(dialog, board)
  let byBoard = groupMemory.get(dialog)
  const kept = byBoard?.get(board)
  if (kept && sameInputs(kept.inputs, inputs)) return kept.groups.map((group) => ({ ...group, panelIds: [...group.panelIds] }))
  const groups = stageSceneGroupsFresh(dialog, board)
  if (!byBoard) {
    byBoard = new WeakMap()
    groupMemory.set(dialog, byBoard)
  }
  byBoard.set(board, { inputs, groups })
  return groups.map((group) => ({ ...group, panelIds: [...group.panelIds] }))
}

function stageSceneGroupsFresh(dialog: SceneDialog, board: FilmStoryboard): StageSceneGroup[] {
  const places = stageCatalog(dialog)
  const rows = scenePlanRows(dialog, board).rows
  const groups: StageSceneGroup[] = []
  for (const panel of board.panels) {
    const planKey = rows.find((row) => row.panelId === panel.id)?.placeKey
    const key = stagePlaceForPanel(panel, places, planKey).key || 'ort:leer'
    const last = groups[groups.length - 1]
    if (last && last.placeKey === key) last.panelIds.push(panel.id)
    else groups.push({ placeKey: key, panelIds: [panel.id] })
  }
  return groups
}

export function stageSceneOf(
  groups: StageSceneGroup[],
  panelId: string,
): StageSceneGroup | undefined {
  return groups.find((group) => group.panelIds.includes(panelId))
}

/** Lage, Grösse, Spiegeln und Pose der Quelle. Die Handlung des Ziels bleibt. */
export function sharedPlacements(source: FilmPlacement[], target: FilmPlacement[]): FilmPlacement[] {
  return source.map((src) => {
    const prev = target.find((item) => sameFigureName(item.name, src.name))
    return {
      ...(prev ?? src),
      name: src.name,
      poseId: src.poseId,
      poseHint: src.poseHint,
      depth: src.depth,
      x: src.x,
      y: src.y,
      scale: src.scale,
      flip: src.flip,
      layoutLocked: true,
      action: prev?.action,
    }
  })
}

export function suggestedStageFrame(input: {
  isFirst: boolean
  lineKind?: string
  speaker?: string
  people: string[]
}): { kind: StageFrameKind; name?: string } {
  if (input.isFirst || input.lineKind === 'narrator' || input.lineKind === 'action') return { kind: 'totale' }
  const speaker = input.speaker?.trim() ?? ''
  const hit = input.people.find((name) => sameFigureName(name, speaker))
  if (!hit) return { kind: 'totale' }
  return { kind: 'nah', name: hit }
}

export function namesOnStage(placements: Array<{ name: string }>): string[] {
  const names: string[] = []
  for (const person of placements) {
    const name = person.name.trim()
    if (!name || names.some((have) => sameFigureName(have, name))) continue
    names.push(name)
  }
  return names
}

/** Links und rechts aus den Kopf-Mitten im Grundbild. Genau zwei Personen. */
export function shoulderViews(
  boxes: StagePersonBoxes[],
): Array<{ faceName: string; foregroundName: string; foregroundOnLeft: boolean }> {
  if (boxes.length !== 2) return []
  const sorted = [...boxes].sort((a, b) => {
    const ax = a.head.x + a.head.w / 2
    const bx = b.head.x + b.head.w / 2
    if (Math.abs(ax - bx) > 0.001) return ax - bx
    const ab = a.body.x + a.body.w / 2
    const bb = b.body.x + b.body.w / 2
    if (Math.abs(ab - bb) > 0.001) return ab - bb
    return a.name.localeCompare(b.name, 'de')
  })
  const left = sorted[0]!
  const right = sorted[1]!
  return [
    { faceName: right.name, foregroundName: left.name, foregroundOnLeft: true },
    { faceName: left.name, foregroundName: right.name, foregroundOnLeft: false },
  ]
}

export function acceptedShoulderUrl(shots: StageShoulderShot[] | undefined, faceName: string | undefined): string {
  if (!faceName?.trim()) return ''
  const shot = (shots ?? []).find((item) => sameFigureName(item.faceName, faceName))
  return shot?.url?.trim() || ''
}

/** Vorschlag behält eine übernommene Adresse und legt den neuen Vorschlag daneben. */
export function writeShoulderShot(
  shots: StageShoulderShot[] | undefined,
  input: { faceName: string; foregroundName: string; pendingUrl?: string },
  mode: 'pending' | 'accept' | 'discard' | 'remove',
): StageShoulderShot[] {
  const face = input.faceName.trim()
  const prev = (shots ?? []).find((item) => sameFigureName(item.faceName, face))
  const rest = (shots ?? []).filter((item) => !sameFigureName(item.faceName, face))
  if (mode === 'remove') return rest
  if (mode === 'discard') {
    if (!prev?.url?.trim()) return rest
    return [...rest, { faceName: prev.faceName, foregroundName: prev.foregroundName, url: prev.url }]
  }
  if (mode === 'accept') {
    const url = prev?.pendingUrl?.trim() || ''
    if (!url) return shots ?? []
    return [
      ...rest,
      {
        faceName: prev?.faceName || face,
        foregroundName: input.foregroundName.trim() || prev?.foregroundName || '',
        url,
      },
    ]
  }
  const pendingUrl = input.pendingUrl?.trim() || ''
  return [
    ...rest,
    {
      faceName: face,
      foregroundName: input.foregroundName.trim() || prev?.foregroundName || '',
      ...(prev?.url?.trim() ? { url: prev.url } : {}),
      ...(pendingUrl ? { pendingUrl } : {}),
    },
  ]
}

type FrameHint = { kind: StageFrameKind; name?: string; mood?: MimicMood }

function escapeThing(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function thingAt(text: string, name: string): number {
  const trimmed = name.trim()
  if (trimmed.length < 3) return -1
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeThing(trimmed)}(?![\\p{L}\\p{N}])`, 'iu')
  const match = re.exec(text)
  return match ? match.index : -1
}

/** Teekessel und Wasserkessel sind der Kessel. Die Teekanne ist ein anderes Ding. */
const THING_SAME: Array<{ name: string; words: string[] }> = [
  { name: 'Kessel', words: ['Kessel', 'Teekessel', 'Wasserkessel'] },
]

export function canonicalThingName(name: string): string {
  const key = name.trim().toLowerCase()
  const group = THING_SAME.find((item) => item.words.some((word) => word.toLowerCase() === key))
  return group?.name ?? name.trim()
}

/** Ein Eintrag pro Ding. Teekessel erscheint als Kessel, die Teekanne bleibt. */
export function thingNamesOnMaster(boxes: Array<{ name: string }>): string[] {
  const ordered = [...boxes].sort((a, b) => {
    const exact = (item: { name: string }) =>
      item.name.toLowerCase() === canonicalThingName(item.name).toLowerCase() ? 0 : 1
    return exact(a) - exact(b)
  })
  const out: string[] = []
  for (const item of ordered) {
    const name = canonicalThingName(item.name)
    if (!name || out.some((have) => have.toLowerCase() === name.toLowerCase())) continue
    out.push(name)
  }
  return out
}

function sameThingName(a: string, b: string): boolean {
  return canonicalThingName(a).toLowerCase() === canonicalThingName(b).toLowerCase()
}

function sameLooseThing(a: string, b: string): boolean {
  const x = a.trim().toLowerCase()
  const y = b.trim().toLowerCase()
  if (!x || !y) return false
  if (x === y || sameThingName(x, y)) return true
  const longer = x.length >= y.length ? x : y
  const shorter = x.length >= y.length ? y : x
  return (
    longer === `${shorter}s` ||
    longer === `${shorter}es` ||
    longer === `${shorter}n` ||
    longer === `${shorter}en`
  )
}

/** Der Name aus der Liste, auch wenn die KI «Decke», «fünf Enten» oder «großer Picknickkorb» schreibt. */
export function matchAskedThing(written: string, names: string[]): string {
  const text = written.trim()
  if (!text) return ''
  const exact = names.find((thing) => thing.toLowerCase() === text.toLowerCase())
  if (exact) return canonicalThingName(exact)
  const aliased = names.find((thing) => sameThingName(thing, text))
  if (aliased) return canonicalThingName(aliased)
  const loose = names.find((thing) => sameLooseThing(thing, text))
  if (loose) return canonicalThingName(loose)
  const words = text.match(/\p{L}{3,}/gu) ?? []
  const hits = names.filter((thing) =>
    thing.split(/\s+/).some((word) => {
      if (word.length < 4) return false
      if (sameLooseThing(word, text)) return true
      return words.some((got) => sameLooseThing(word, got))
    }),
  )
  if (hits.length === 1) return canonicalThingName(hits[0]!)
  if (hits.length > 1) {
    const longest = [...hits].sort((a, b) => b.length - a.length)[0]!
    return hits.filter((thing) => thing.length === longest.length).length === 1
      ? canonicalThingName(longest)
      : ''
  }
  const suffix = names.filter((thing) => {
    const name = thing.toLowerCase()
    return words.some((got) => {
      const key = got.toLowerCase()
      return key.length >= 4 && name.endsWith(key) && name !== key
    })
  })
  return suffix.length === 1 ? canonicalThingName(suffix[0]!) : ''
}

/** Gegenstände, die der Text nennt. Die Liste und eingetragene Dinge. */
/** Tiere. Mehrzahl wird zum einen Namen, den das Bild suchen soll. */
const ANIMAL_WORDS: Array<{ name: string; words: string[] }> = [
  { name: 'Ente', words: ['ente', 'enten'] },
  { name: 'Schwan', words: ['schwan', 'schwäne', 'schwaene'] },
  { name: 'Möwe', words: ['möwe', 'möwen', 'moewe', 'moewen'] },
  { name: 'Vogel', words: ['vogel', 'vögel', 'voegel'] },
  { name: 'Hund', words: ['hund', 'hunde'] },
  { name: 'Katze', words: ['katze', 'katzen'] },
  { name: 'Fisch', words: ['fisch', 'fische'] },
]

const THING_STOP = new Set([
  'eine',
  'ein',
  'der',
  'die',
  'das',
  'und',
  'aber',
  'dann',
  'sie',
  'er',
  'es',
  'hier',
  'genau',
  'hey',
  'doch',
  'auch',
  'nicht',
])

/** Orte. Der See und die Wiese sind kein Ding für die Nah-Auswahl. */
const PLACE_WORDS = new Set([
  'see',
  'wiese',
  'park',
  'küche',
  'kueche',
  'himmel',
  'platz',
  'strand',
  'ufer',
  'garten',
  'hof',
  'zimmer',
  'wohnzimmer',
  'landschaft',
  'hintergrund',
  'natur',
  'sonne',
  'wolke',
  'wolken',
  'morgen',
  'abend',
  'nacht',
])

export function isAnimalName(name: string): boolean {
  const key = name.trim().toLowerCase()
  return ANIMAL_WORDS.some((animal) => animal.name.toLowerCase() === key || animal.words.includes(key))
}

function nameInScene(text: string, name: string): boolean {
  const trimmed = name.trim()
  if (trimmed.length < 2) return false
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text)
}

/** Aussehen beginnt mit einer Tierart, oder der Name ist selbst ein Tier. */
export function isAnimalFigure(dialog: { id: string; stageLooks?: Parameters<typeof appearanceText>[0]['stageLooks'] }, name: string): boolean {
  if (isAnimalName(name)) return true
  const look = appearanceText(dialog, name)
  const first = look.split(',')[0]?.trim() ?? ''
  if (first && isAnimalName(first)) return true
  return ANIMAL_WORDS.some((animal) => animal.words.some((word) => nameInScene(look, word)))
}

export type SheetGuest = { name: string; animal: boolean }

type GuestLine = { id: string; speaker?: string; nativeText?: string; text?: string }
type GuestDialog = {
  id: string
  stageLooks?: Parameters<typeof appearanceText>[0]['stageLooks']
  stageFigures?: Array<{ name: string; sheetUrl?: string }> | null
  stageFigureCards?: Array<{ name: string; cardUrl?: string; declined?: boolean }> | null
  sections?: Array<{ lines: GuestLine[] }>
}

function templateNames(dialog: GuestDialog): string[] {
  const names: string[] = []
  for (const figure of dialog.stageFigures ?? []) {
    if (figure.name.trim() && figureHasTemplate(dialog, figure.name)) names.push(figure.name.trim())
  }
  for (const card of dialog.stageFigureCards ?? []) {
    const name = card.name.trim()
    if (!name || names.some((have) => sameFigureName(have, name))) continue
    if (figureHasTemplate(dialog, name)) names.push(name)
  }
  return names
}
type GuestPanel = { id: string; lineIds?: string[]; caption?: string; imageCue?: string }

/**
 * Figuren mit Bogen für das Grundbild einer Szene.
 * Mit Szenenplan entscheidet der Plan: «ein Geschenk für Mama» holt Mama nicht ins Bild.
 * Ohne Plan: wer spricht oder in der Szene genannt wird.
 */
export function sheetGuestsForScene(
  dialog: GuestDialog,
  panels: GuestPanel[],
  panelIds: string[],
  planned?: string[],
): SheetGuest[] {
  if (planned?.length) {
    const guests: SheetGuest[] = []
    for (const name of templateNames(dialog)) {
      if (!planned.some((have) => sameFigureName(have, name))) continue
      if (guests.some((have) => sameFigureName(have.name, name))) continue
      guests.push({ name, animal: isAnimalFigure(dialog, name) })
    }
    return guests
  }
  const lines: GuestLine[] = []
  for (const section of dialog.sections ?? []) lines.push(...section.lines)
  const bits: string[] = []
  const speakers: string[] = []
  for (const id of panelIds) {
    const panel = panels.find((item) => item.id === id)
    if (!panel) continue
    bits.push(panel.caption ?? '', panel.imageCue ?? '')
    for (const lineId of panel.lineIds ?? []) {
      const line = lines.find((item) => item.id === lineId)
      if (!line) continue
      bits.push(line.nativeText ?? '', line.text ?? '', line.speaker ?? '')
      if (line.speaker?.trim()) speakers.push(line.speaker.trim())
    }
  }
  const blob = bits.join('\n')
  const guests: SheetGuest[] = []
  for (const name of templateNames(dialog)) {
    const named =
      speakers.some((speaker) => sameFigureName(speaker, name)) || nameInScene(blob, name)
    if (!named || guests.some((have) => sameFigureName(have.name, name))) continue
    guests.push({ name, animal: isAnimalFigure(dialog, name) })
  }
  return guests
}

function guestX(placements: Array<{ x: number }>): number {
  const taken = placements.map((item) => item.x)
  for (const x of [86, 14, 50, 72, 28]) {
    if (taken.every((have) => Math.abs(have - x) >= 12)) return x
  }
  return 86
}

/** Figuren mit Bogen, die laut Plan nicht in der Szene sind, gehen von der Bühne. Ohne Plan bleibt alles. */
export function withoutUnplannedFigures<T extends { placements: FilmPlacement[] }>(
  panel: T,
  planned: string[] | undefined,
  figures: Array<{ name: string; sheetUrl?: string }> | null | undefined,
  cards?: Array<{ name: string; cardUrl?: string; declined?: boolean }> | null,
): T {
  if (!planned?.length) return panel
  const dialog = { stageFigures: figures, stageFigureCards: cards }
  const placements = panel.placements.filter((item) => {
    const figure = figureHasTemplate(dialog, item.name)
    return !figure || planned.some((name) => sameFigureName(name, item.name))
  })
  return placements.length === panel.placements.length ? panel : { ...panel, placements }
}

/** Fehlende Figuren auf die Bühne. Tiere klein, die Füsse am Boden. Wer schon steht, bleibt. */
export function placeSheetGuests<T extends { placements: FilmPlacement[] }>(panel: T, guests: SheetGuest[]): T {
  const missing = guests.filter((guest) => !panel.placements.some((item) => sameFigureName(item.name, guest.name)))
  if (!missing.length) return panel
  const placements = [...panel.placements]
  for (const guest of missing) {
    placements.push({
      name: guest.name,
      poseId: 'standing-front',
      poseHint: guest.animal ? 'klein am Boden' : 'steht',
      depth: 'foreground',
      x: guestX(placements),
      y: guest.animal ? 90 : 82,
      scale: guest.animal ? 0.34 : 0.78,
      flip: false,
      match: 'reuse',
      matchNoteDe: 'Figurenbogen.',
      ...(guest.animal ? { action: 'klein am Boden' } : {}),
    })
  }
  return { ...panel, placements }
}

/** Zwei Personen für den Schulter-Blick. Eine Katze dazwischen zählt nicht. */
export function boxesForShoulder(boxes: StagePersonBoxes[], humanNames: string[]): StagePersonBoxes[] {
  const matched = boxes.filter((box) => humanNames.some((name) => sameFigureName(name, box.name)))
  if (matched.length === 2) return matched
  if (boxes.length === 2) return boxes
  return []
}

/** Kopf und Körper einer Person, auch wenn mehr als zwei im Bild sind. */
export function boxesForMimic(boxes: StagePersonBoxes[], names: string[]): StagePersonBoxes[] {
  const out: StagePersonBoxes[] = []
  for (const name of names) {
    const hit = boxes.find((box) => sameFigureName(box.name, name) && !out.includes(box))
    if (hit) out.push(hit)
  }
  return out
}

/** Tiere und gross geschriebene Dinge aus einer Handlungs- oder Erzählerzeile. Personen bleiben draussen. */
export function storyThingWords(text: string, people: string[] = []): string[] {
  const out: string[] = []
  const add = (name: string) => {
    const clean = canonicalThingName(name).trim()
    if (clean.length < 3) return
    if (people.some((person) => sameFigureName(person, clean))) return
    if (out.some((have) => have.toLowerCase() === clean.toLowerCase())) return
    out.push(clean)
  }
  for (const animal of ANIMAL_WORDS) {
    if (animal.words.some((word) => thingAt(text, word) >= 0)) add(animal.name)
  }
  for (const match of text.matchAll(/(?<=\s)(\p{Lu}\p{L}{2,})/gu)) {
    const word = match[1] ?? ''
    const key = word.toLowerCase()
    if (THING_STOP.has(key) || PLACE_WORDS.has(key)) continue
    add(word)
  }
  return out
}

const INSERT_THINGS = [
  'Kessel',
  'Teekanne',
  'Herd',
  'Spüle',
  'Tassen',
  'Tasse',
  'Teedose',
  'Kanne',
  'Pfanne',
  'Topf',
  'Teller',
  'Tisch',
  'Stuhl',
  'Bank',
  'Tür',
  'Fenster',
  'Wasserhahn',
  'Wasser',
  'Schrank',
  'Kühlschrank',
  'Picknickkorb',
  'Sandwich',
  'Sandwiches',
  'Sofa',
  'Kissen',
  'Zeitung',
  'Gitarre',
]

export function insertThingNames(text: string, extras: string[] = []): string[] {
  const names = [...extras, ...INSERT_THINGS]
  const hits: Array<{ name: string; index: number }> = []
  const seen = new Set<string>()
  for (const raw of names) {
    const group = THING_SAME.find((item) => item.words.some((word) => word.toLowerCase() === raw.trim().toLowerCase()))
    const canon = group?.name ?? canonicalThingName(raw)
    const key = canon.toLowerCase()
    if (!canon || seen.has(key)) continue
    const words = group ? group.words : [raw.trim()]
    let index = -1
    for (const word of words) {
      const at = thingAt(text, word)
      if (at >= 0 && (index < 0 || at < index)) index = at
    }
    if (index < 0) continue
    seen.add(key)
    const known = INSERT_THINGS.find((word) => word.toLowerCase() === key)
    hits.push({ name: known ?? canon, index })
  }
  hits.sort((a, b) => a.index - b.index || b.name.length - a.name.length)
  return hits.map((item) => item.name)
}

/**
 * Was der Aufruf suchen soll.
 * Zuerst die Felder «Dinge auf diesem Bild», dann Tiere und Dinge aus den Zeilen.
 */
export function listedThingNames(input: {
  stageThings: string[]
  storyTexts: string[]
  people?: string[]
}): string[] {
  const people = input.people ?? []
  const forced: string[] = []
  for (const raw of input.stageThings) {
    for (const part of raw.split(/[,;\n]+/)) {
      const bit = part.replace(/\s+/g, ' ').trim()
      if (bit.length >= 3) forced.push(bit)
    }
  }
  const story = input.storyTexts.flatMap((text) => storyThingWords(text, people))
  const blob = [...input.stageThings, ...input.storyTexts].filter((part) => part.trim()).join('\n')
  const scanned = insertThingNames(blob, [...forced, ...story])
  const out: string[] = []
  const add = (name: string) => {
    const clean = canonicalThingName(name).replace(/\s+/g, ' ').trim()
    if (clean.length < 3) return
    if (people.some((person) => sameFigureName(person, clean))) return
    if (out.some((have) => sameThingName(have, clean) || sameLooseThing(have, clean))) return
    out.push(clean)
  }
  for (const name of [...forced, ...story, ...scanned]) add(name)
  return out
}

function germanOf(line: Pick<DialogLine, 'text' | 'nativeText'>): string {
  const native = line.nativeText?.trim() ?? ''
  if (native) return native
  return line.text?.trim() ?? ''
}

function lineForPanel(
  dialog: Pick<Dialog, 'sections'>,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
) {
  const linked = lineOf(dialog, panel)
  if (linked) return linked
  const index = board.panels.findIndex((item) => item.id === panel.id)
  if (index < 0) return undefined
  const flat = (dialog.sections ?? []).flatMap((section) => section.lines ?? [])
  return flat[index]
}

/**
 * Was dieser Blick auf das Grundbild suchen soll.
 * Felder «Dinge auf diesem Bild», Tiere und Dinge aus der deutschen Zeile.
 * See und Wiese nicht.
 */
export function sceneAskedThings(dialog: SceneDialog, board: FilmStoryboard, panelId: string): string[] {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  const ids = new Set(group?.panelIds ?? [panelId])
  const people: string[] = []
  const addPerson = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed || isNarratorName(trimmed) || isStageSpeaker(trimmed)) return
    if (people.some((have) => sameFigureName(have, trimmed))) return
    people.push(trimmed)
  }
  const stageThings: string[] = []
  const storyTexts: string[] = []
  for (const panel of board.panels) {
    if (!ids.has(panel.id)) continue
    for (const person of panel.placements) addPerson(person.name)
    if (panel.stageThings?.trim()) stageThings.push(panel.stageThings)
    if (panel.caption?.trim()) storyTexts.push(panel.caption)
    if (panel.imageCue?.trim()) storyTexts.push(panel.imageCue)
    if (panel.soundCue?.trim()) storyTexts.push(panel.soundCue)
    const line = lineForPanel(dialog, board, panel)
    if (!line) continue
    addPerson(line.speaker || '')
    const told = germanOf(line)
    if (told) storyTexts.push(told)
  }
  for (const row of scenePlanRows(dialog, board).rows) {
    if (!ids.has(row.panelId)) continue
    for (const person of row.people) {
      addPerson(person.name)
      if (person.action.trim()) storyTexts.push(person.action)
    }
  }
  for (const prop of dialog.filmInventory?.props ?? []) {
    if (prop.nameDe.trim()) storyTexts.push(prop.nameDe)
  }
  return listedThingNames({ stageThings, storyTexts, people })
}

/** Gefundene Dinge in der Reihenfolge, wie die Zeile sie nennt. Teekessel zählt als Kessel. */
export function thingsNamedIn(text: string, found: string[]): string[] {
  const canon = [...new Set(found.map((name) => canonicalThingName(name)))]
  const named = insertThingNames(text, canon).filter((name) =>
    canon.some((item) => sameThingName(item, name) || item.toLowerCase() === name.toLowerCase()),
  )
  const rest = canon.filter((name) => {
    if (named.some((item) => sameThingName(item, name))) return false
    return name.split(/\s+/).some((word) => word.length >= 4 && thingAt(text, word) >= 0)
  })
  return [...named, ...rest]
}

function personNamedIn(text: string, people: string[]): string {
  let best = ''
  let at = Number.POSITIVE_INFINITY
  for (const name of people) {
    const index = thingAt(text, name)
    if (index < 0 || index >= at) continue
    const before = text.slice(0, index).trim()
    if (/\b(zu|zur|zum|an|am|auf|mit|von|vom|für|gegen|nach|bei|beim|hinter|vor|neben|über|unter|in|im|aus)\s*$/iu.test(before)) {
      continue
    }
    best = name
    at = index
  }
  return best
}

function sameHint(a: FrameHint, b: FrameHint | undefined): boolean {
  if (!b) return false
  return a.kind === b.kind && (a.name ?? '') === (b.name ?? '') && (a.mood ?? '') === (b.mood ?? '')
}

function firstOther(options: FrameHint[], previous: FrameHint | undefined): FrameHint {
  return options.find((item) => !sameHint(item, previous)) ?? options[0]!
}

/** Gesicht oder Person, nicht ein Ding. Die Bank verschwindet in so einer Aufnahme. */
function personCloseup(hint: FrameHint, people: string[]): boolean {
  if ((hint.kind === 'mimik' || hint.kind === 'schulter') && hint.name) return true
  if (hint.kind !== 'nah' || !hint.name) return false
  return people.some((person) => sameFigureName(person, hint.name ?? ''))
}

/**
 * Erste Zeile Totale. Sprechen wechselt Schulter und Nah.
 * Eine Handlung auf ein gefundenes Ding wird Nah auf das Ding, eine Handlung einer Person Nah auf die Person, sonst halbnah.
 * Dieselbe Einstellung kommt nicht zweimal direkt hintereinander, ausser sie wurde von Hand gewählt.
 */
export function suggestFramesForScene(input: {
  panels: Array<{
    id: string
    isFirst: boolean
    beforeArrival?: boolean
    lineKind?: string
    speaker?: string
    people: string[]
    lineText?: string
    lineSentence?: string
    stageThings?: string
    actionText?: string
    chosen?: FrameHint
  }>
  shoulderFaces: string[]
  foundThings?: string[]
  /** Sprechende Personen. Dann legt der Plan die Mimik auf die Dialogzeilen. */
  mimicPeople?: string[]
}): Map<string, FrameHint> {
  const ready = input.shoulderFaces.map((name) => name.trim()).filter(Boolean)
  const useShoulder = ready.length > 0
  const mimicPeople = (input.mimicPeople ?? []).map((name) => name.trim()).filter(Boolean)
  const useMimic = mimicPeople.length >= 1
  const found = input.foundThings ?? []
  const out = new Map<string, FrameHint>()
  const spoken = new Map<string, number>()
  let previous: FrameHint | undefined
  let closeStreak = 0
  for (const panel of input.panels) {
    if (panel.chosen?.kind) {
      const chosen: FrameHint = {
        kind: panel.chosen.kind,
        ...(panel.chosen.name ? { name: panel.chosen.name } : {}),
        ...(panel.chosen.mood ? { mood: panel.chosen.mood } : {}),
      }
      out.set(panel.id, chosen)
      previous = chosen
      closeStreak = personCloseup(chosen, panel.people) ? closeStreak + 1 : 0
      continue
    }
    const speaker = panel.speaker?.trim() ?? ''
    const hit = panel.people.find((name) => sameFigureName(name, speaker))
    const told = (panel.actionText ?? '').trim()
    const bare = !told || /^(steht|sitzt)([. ]+(steht|sitzt))*$/i.test(told)
    const focus = (bare ? panel.lineText : told) ?? ''
    const animals =
      panel.lineKind === 'action' || panel.lineKind === 'narrator'
        ? ANIMAL_WORDS.filter((animal) =>
            animal.words.some((word) => thingAt(`${panel.lineText ?? ''} ${panel.lineSentence ?? ''}`, word) >= 0),
          ).map((animal) => animal.name)
        : []
    const pool = [...found, ...animals]
    const things = thingsNamedIn(focus, pool)
    const actor = personNamedIn(focus, panel.people)
    const speakerOff =
      Boolean(speaker) && (panel.lineKind === 'speech' || !panel.lineKind) && !hit
    const here = mimicPeople.filter((name) => panel.people.some((person) => sameFigureName(person, name)))
    const namedHere = [
      ...thingsNamedIn(panel.lineSentence ?? '', pool),
      ...thingsNamedIn(panel.stageThings ?? '', pool),
    ].filter(
      (name, index, all) =>
        all.findIndex((other) => other.toLowerCase() === name.toLowerCase() || sameThingName(other, name)) === index,
    )
    if (panel.beforeArrival && !panel.chosen?.kind && !namedHere.length && panel.people.length === 1) {
      const nah: FrameHint = { kind: 'nah', name: panel.people[0] }
      out.set(panel.id, nah)
      previous = nah
      continue
    }
    let options: FrameHint[]
    if (panel.isFirst) {
      options = [{ kind: 'totale' }]
    } else if (speakerOff && here.length) {
      options = [listenerMimic({ people: here, previous, sameName: sameFigureName })]
    } else if (speakerOff) {
      const listener = panel.people.find((name) => !sameFigureName(name, speaker)) ?? ''
      options = listener
        ? [{ kind: 'nah', name: listener }, { kind: 'totale' }]
        : [{ kind: 'totale' }, { kind: 'halbnah' }]
    } else if (namedHere.length) {
      options = [
        ...namedHere.map((name) => ({ kind: 'nah' as const, name })),
        { kind: 'halbnah' },
        { kind: 'totale' },
      ]
    } else if (things.length && (panel.lineKind === 'action' || panel.lineKind === 'narrator' || !actor)) {
      options = [
        ...things.map((name) => ({ kind: 'nah' as const, name })),
        ...(actor ? [{ kind: 'nah' as const, name: actor }] : []),
        { kind: 'halbnah' },
        { kind: 'totale' },
      ]
    } else if ((panel.lineKind === 'speech' || !panel.lineKind) && hit && useMimic && here.length) {
      options = [
        nextMimic({
          people: here,
          speaker: hit,
          text: `${panel.lineText ?? ''} ${panel.lineSentence ?? ''} ${panel.actionText ?? ''}`,
          previous,
          sameName: sameFigureName,
        }),
      ]
    } else if ((panel.lineKind === 'speech' || !panel.lineKind) && hit) {
      const key = [...spoken.keys()].find((name) => sameFigureName(name, hit)) ?? hit
      const turn = spoken.get(key) ?? 0
      spoken.set(key, turn + 1)
      const canShoulder = useShoulder && turn % 2 === 0 && ready.some((name) => sameFigureName(name, hit))
      const preferred: FrameHint = canShoulder ? { kind: 'schulter', name: hit } : { kind: 'nah', name: hit }
      const swap: FrameHint =
        preferred.kind === 'schulter'
          ? { kind: 'nah', name: hit }
          : useShoulder
            ? { kind: 'schulter', name: hit }
            : { kind: 'halbnah' }
      options = [preferred, swap, { kind: 'halbnah' }, { kind: 'totale' }]
    } else if (panel.lineKind === 'narrator' || panel.lineKind === 'speech' || !panel.lineKind) {
      options = [{ kind: 'totale' }, { kind: 'halbnah' }]
    } else {
      options = [
        ...things.map((name) => ({ kind: 'nah' as const, name })),
        ...(actor ? [{ kind: 'nah' as const, name: actor }] : []),
        { kind: 'halbnah' },
        { kind: 'totale' },
      ]
    }
    let picked = panel.isFirst ? options[0]! : firstOther(options, previous)
    const conversation = panel.people.length >= 2 && (panel.lineKind === 'speech' || !panel.lineKind)
    if (conversation && personCloseup(picked, panel.people) && closeStreak >= 2) {
      picked = { kind: 'halbnah' }
      closeStreak = 0
    } else {
      closeStreak = personCloseup(picked, panel.people) ? closeStreak + 1 : 0
    }
    out.set(panel.id, picked)
    previous = picked
  }
  return out
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Ausschnitt im Seitenverhältnis des Bildes. x, y, w, h sind Anteile von 0 bis 1. */
export function fitFrame(cx: number, cy: number, size: number): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const w = clamp(size, 0.22, 1)
  const h = w
  return {
    w,
    h,
    x: clamp(cx - w / 2, 0, 1 - w),
    y: clamp(cy - h / 2, 0, 1 - h),
  }
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** box_2d von Gemini: [oben, links, unten, rechts], 0 bis 1000. Werte bis 1 gelten als Anteile. */
export function boxFromBox2d(raw: unknown): StagePersonBox | undefined {
  // Manchmal kommt der Kasten verschachtelt: [[oben, links, unten, rechts]].
  const flat = Array.isArray(raw) && raw.length === 1 && Array.isArray(raw[0]) ? (raw[0] as unknown[]) : raw
  if (!Array.isArray(flat) || flat.length < 4) return undefined
  const nums = flat.slice(0, 4).map((value) => (typeof value === 'number' ? value : Number(value)))
  if (nums.some((value) => !Number.isFinite(value))) return undefined
  const scale = Math.max(...nums.map((value) => Math.abs(value))) <= 1.5 ? 1 : 1000
  let [top, left, bottom, right] = nums.map((value) => value / scale)
  if (bottom < top) [top, bottom] = [bottom, top]
  if (right < left) [left, right] = [right, left]
  const x = clamp(left, 0, 1)
  const y = clamp(top, 0, 1)
  const w = clamp(right, 0, 1) - x
  const h = clamp(bottom, 0, 1) - y
  if (w < 0.01 || h < 0.01) return undefined
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) }
}

function boxValue(raw: unknown): StagePersonBox | undefined {
  const direct = boxFromBox2d(raw)
  if (direct) return direct
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined
  const obj = raw as Record<string, unknown>
  const nested = obj.box_2d ?? obj.box ?? obj.kasten ?? obj.bbox ?? obj.kopf ?? obj.head
  return boxFromBox2d(nested)
}

function fieldOf(item: Record<string, unknown>, keys: string[]): unknown {
  const lower = new Map(Object.keys(item).map((key) => [key.toLowerCase(), item[key]]))
  for (const key of keys) {
    if (lower.has(key)) return lower.get(key)
  }
  return undefined
}

function matchPersonName(written: string, names: string[]): string | undefined {
  const exact = names.find((person) => sameFigureName(person, written))
  if (exact) return exact
  const word = written.trim().toLowerCase()
  if (word.length < 4) return undefined
  const hits = names.filter((person) => {
    const parts = person.trim().toLowerCase().split(/\s+/)
    return parts.includes(word) || person.trim().toLowerCase().endsWith(word)
  })
  return hits.length === 1 ? hits[0] : undefined
}

function headFromBody(body: StagePersonBox): StagePersonBox {
  const h = Math.min(Math.max(body.h * 0.22, 0.03), body.h)
  return { x: body.x, y: body.y, w: body.w, h: round4(h) }
}

function bodyFromHead(head: StagePersonBox): StagePersonBox {
  const h = Math.min(Math.max(head.h * 4, head.h), 1 - head.y)
  return { x: head.x, y: head.y, w: head.w, h: round4(h) }
}

function personRows(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  if (!raw || typeof raw !== 'object') return []
  const obj = raw as Record<string, unknown>
  for (const key of ['personen', 'people', 'persons', 'figuren']) {
    const value = fieldOf(obj, [key])
    if (Array.isArray(value)) return value
  }
  return []
}

/** Kurzer Grund, wenn aus der Antwort keine Person wurde. */
export function personAnswerNote(raw: unknown): string {
  const rows = personRows(raw)
  const names = rows
    .map((row) => {
      if (!row || typeof row !== 'object') return ''
      const name = fieldOf(row as Record<string, unknown>, ['name'])
      return typeof name === 'string' ? name.trim() : ''
    })
    .filter(Boolean)
  const keys =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.keys(raw as object).slice(0, 6).join(', ') : ''
  if (!names.length) return keys ? `Die Antwort hatte keine Personen (${keys}).` : 'Die Antwort hatte keine Personen.'
  return `Die Antwort nannte ${names.slice(0, 6).join(', ')}, ohne Kopf und Körper.`
}

export function parsePersonBoxes(raw: unknown, names: string[]): StagePersonBoxes[] {
  const out: StagePersonBoxes[] = []
  for (const row of personRows(raw)) {
    if (!row || typeof row !== 'object') continue
    const item = row as Record<string, unknown>
    const written = fieldOf(item, ['name'])
    const name = typeof written === 'string' ? matchPersonName(written.trim(), names) : undefined
    if (!name || out.some((have) => sameFigureName(have.name, name))) continue
    const headRaw = boxValue(fieldOf(item, ['kopf', 'head']))
    const bodyRaw = boxValue(fieldOf(item, ['koerper', 'körper', 'body', 'box_2d', 'box', 'kasten', 'bbox']))
    const head = headRaw ?? (bodyRaw ? headFromBody(bodyRaw) : undefined)
    const body = bodyRaw ?? (headRaw ? bodyFromHead(headRaw) : undefined)
    if (!head || !body) continue
    out.push({ name, head, body })
  }
  return out
}

export function parseThingBoxes(raw: unknown, names: string[]): Array<{ name: string; box: StagePersonBox }> {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { dinge?: unknown }).dinge)
      ? (raw as { dinge: unknown[] }).dinge
      : []
  const found: Array<{ name: string; box: StagePersonBox; exact: boolean }> = []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const item = row as { name?: unknown; kasten?: unknown; box?: unknown; box_2d?: unknown }
    const written = typeof item.name === 'string' ? item.name.trim() : ''
    const name = matchAskedThing(written, names)
    const exact = names.find((thing) => thing.toLowerCase() === written.toLowerCase())
    if (!name || !names.some((thing) => sameThingName(thing, name) || thing.toLowerCase() === name.toLowerCase())) continue
    const box = boxFromBox2d(item.kasten ?? item.box ?? item.box_2d)
    if (!box) continue
    found.push({ name, box, exact: Boolean(exact) || written.toLowerCase() === name.toLowerCase() })
  }
  const out: Array<{ name: string; box: StagePersonBox }> = []
  for (const item of found) {
    const have = out.find((entry) => entry.name.toLowerCase() === item.name.toLowerCase())
    if (!have) {
      out.push({ name: item.name, box: item.box })
      continue
    }
    if (item.exact) have.box = item.box
  }
  return out
}

/** Nah auf ein Ding: der Gegenstand bleibt ganz im Ausschnitt, mit etwas Rand. */
export function cropAroundThing(box: StagePersonBox): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const pad = 0.06
  let size = clamp(Math.max(box.w, box.h) + pad * 2, 0.22, 1)
  let x = clamp(box.x + box.w / 2 - size / 2, 0, Math.max(0, 1 - size))
  let y = clamp(box.y + box.h / 2 - size / 2, 0, Math.max(0, 1 - size))
  const covers =
    x <= box.x + 0.001 && y <= box.y + 0.001 && x + size >= box.x + box.w - 0.001 && y + size >= box.y + box.h - 0.001
  if (!covers) {
    size = clamp(Math.max(box.w, box.h, size), 0.22, 1)
    x = clamp(Math.min(box.x, box.x + box.w - size), 0, Math.max(0, 1 - size))
    y = clamp(Math.min(box.y, box.y + box.h - size), 0, Math.max(0, 1 - size))
  }
  return { x: round4(x), y: round4(y), w: round4(size), h: round4(size) }
}

/**
 * Nah: Mitte auf dem Kopf, Höhe etwa dreimal die Kopfhöhe, Kopf im oberen Drittel.
 * Der Kopf wird oben nicht abgeschnitten.
 */
export function cropAroundHead(
  head: StagePersonBox,
  opts?: { minSize?: number; air?: number },
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const headH = Math.max(head.h, 0.02)
  const airRatio = opts?.air ?? 0.1
  let size = clamp(Math.max(headH * 3.3, opts?.minSize ?? 0.22), 0.05, 1)
  const room = 1 - head.y
  if (size > room) size = Math.max(0.05, room)
  const air = Math.min(headH * airRatio, size * 0.12)
  let y = head.y - air
  if (y < 0) y = 0
  if (y > head.y) y = head.y
  if (y + size > 1) y = Math.max(0, 1 - size)
  if (y > head.y) {
    y = head.y
    size = Math.max(0.05, Math.min(size, 1 - y))
  }
  const headCx = head.x + head.w / 2
  let x = headCx - size / 2
  if (x > head.x) x = head.x
  if (x + size < head.x + head.w) x = head.x + head.w - size
  x = clamp(x, 0, Math.max(0, 1 - size))
  return { x: round4(x), y: round4(y), w: round4(size), h: round4(size) }
}

/** Halbnah: alle Körper, mit Rand, im Seitenverhältnis des Grundbilds. */
export function cropAroundBodies(
  bodies: StagePersonBox[],
  opts?: { above?: boolean },
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  if (!bodies.length) return { x: 0, y: 0, w: 1, h: 1 }
  const left = Math.min(...bodies.map((box) => box.x))
  const top = Math.min(...bodies.map((box) => box.y))
  const right = Math.max(...bodies.map((box) => box.x + box.w))
  const bottom = Math.max(...bodies.map((box) => box.y + box.h))
  const pad = 0.05
  const l = clamp(left - pad, 0, 1)
  const t = clamp(top - (opts?.above === false ? 0 : pad), 0, 1)
  const r = clamp(right + pad, 0, 1)
  const b = clamp(bottom + pad, 0, 1)
  const size = clamp(Math.max(r - l, b - t), 0.22, 1)
  const cx = (Math.min(l, r) + Math.max(l, r)) / 2
  const cy = (Math.min(t, b) + Math.max(t, b)) / 2
  let x = cx - size / 2
  let y = cy - size / 2
  if (x > l) x = l
  if (y > t) y = t
  if (x + size < r) x = r - size
  if (y + size < b) y = b - size
  if (x < 0) x = 0
  if (y < 0) y = 0
  if (x + size > 1) x = Math.max(0, 1 - size)
  if (y + size > 1) y = Math.max(0, 1 - size)
  return { x: round4(x), y: round4(y), w: round4(size), h: round4(size) }
}

export function frameRect(
  kind: StageFrameKind,
  name: string | undefined,
  panel: FilmStoryboardPanel,
  poses: Array<{ name: string; pose: 'steht' | 'sitzt' }> = [],
  boxes: StagePersonBoxes[] = [],
  things: Array<{ name: string; box: StagePersonBox }> = [],
  only?: string[],
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const listed = only?.map((item) => item.trim()).filter(Boolean) ?? []
  const mine = listed.length
    ? boxes.filter((item) => listed.some((person) => sameFigureName(item.name, person)))
    : boxes
  if (kind === 'totale' || kind === 'schulter' || kind === 'mimik') return { x: 0, y: 0, w: 1, h: 1 }
  if (kind === 'nah' && name) {
    const matches = things.filter((item) => sameThingName(item.name, name))
    const thing =
      matches.find((item) => item.name.toLowerCase() === canonicalThingName(name).toLowerCase()) ?? matches[0]
    if (thing) return cropAroundThing(thing.box)
    const found = mine.find((item) => sameFigureName(item.name, name))
    if (found) return cropAroundHead(found.head)
  }
  if (kind === 'halbnah' && mine.length) return cropAroundBodies(mine.map((item) => item.body))
  const layers = arrangeLayersFromPanel(panel, ARRANGE_CANVAS.width, ARRANGE_CANVAS.height, [], poses).filter(
    (layer) =>
      layer.puppet &&
      (!listed.length || listed.some((person) => sameFigureName(layer.puppetName ?? '', person))),
  )
  const box = (layer: (typeof layers)[number]): StagePersonBox => ({
    x: layer.x / ARRANGE_CANVAS.width,
    y: layer.y / ARRANGE_CANVAS.height,
    w: layer.width / ARRANGE_CANVAS.width,
    h: layer.height / ARRANGE_CANVAS.height,
  })
  if (kind === 'nah') {
    const layer = layers.find((item) => name && sameFigureName(item.puppetName ?? '', name))
    if (!layer) return { x: 0, y: 0, w: 1, h: 1 }
    const fig = box(layer)
    return cropAroundHead({ x: fig.x, y: fig.y, w: fig.w, h: Math.max(fig.h * 0.25, 0.02) }, { minSize: 0.36, air: 0 })
  }
  if (!layers.length) return fitFrame(0.5, 0.55, 0.7)
  return cropAroundBodies(layers.map(box), { above: false })
}

/** Nah, Halbnah oder ein Ding über fast das ganze Bild: das ist kein Ausschnitt, oft ein alter Schulter-Rahmen. */
export function fullStoredFrame(frame: Pick<StageFrame, 'kind' | 'w' | 'h'> | undefined): boolean {
  if (!frame || (frame.kind !== 'nah' && frame.kind !== 'halbnah')) return false
  return frame.w >= 0.99 && frame.h >= 0.99
}

export function shownStageFrame(
  stored: StageFrame | undefined,
  suggestion: { kind: StageFrameKind; name?: string; mood?: MimicMood },
  rectFor: (kind: StageFrameKind, name?: string) => Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>,
): StageFrame {
  const picked = stored?.kind
    ? { kind: stored.kind, name: stored.name, mood: stored.mood }
    : suggestion
  const hand =
    stored?.moved &&
    stored.kind !== 'schulter' &&
    stored.kind !== 'mimik' &&
    stored.w > 0 &&
    stored.h > 0 &&
    !fullStoredFrame(stored)
  const mood = picked.mood ? { mood: picked.mood } : {}
  if (hand && stored) {
    return {
      kind: stored.kind,
      name: stored.name,
      ...mood,
      x: stored.x,
      y: stored.y,
      w: stored.w,
      h: stored.h,
      moved: true,
    }
  }
  return { kind: picked.kind, name: picked.name, ...mood, ...rectFor(picked.kind, picked.name) }
}

export function panFrame(frame: StageFrame, dx: number, dy: number): StageFrame {
  return {
    ...frame,
    moved: true,
    x: clamp(frame.x - dx, 0, 1 - frame.w),
    y: clamp(frame.y - dy, 0, 1 - frame.h),
  }
}

export function zoomFrame(frame: StageFrame, factor: number): StageFrame {
  const next = fitFrame(frame.x + frame.w / 2, frame.y + frame.h / 2, frame.w * factor)
  return { ...frame, ...next, moved: true }
}

export function frameViewPercents(frame: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>): {
  left: number
  top: number
  width: number
  height: number
} {
  const w = frame.w > 0 ? frame.w : 1
  const h = frame.h > 0 ? frame.h : 1
  return {
    left: (-frame.x / w) * 100,
    top: (-frame.y / h) * 100,
    width: 100 / w,
    height: 100 / h,
  }
}

/** Grundbilder sind 16:9. */
export const STAGE_PICTURE_ASPECT = 16 / 9

/**
 * Der Bildbereich ist oft höher oder breiter als der Ausschnitt.
 * Dann wächst der Ausschnitt, zentriert auf dieselbe Stelle, und zeigt mehr vom Grundbild.
 * Über den Bildrand hinaus geht er nicht.
 */
export function fitFrameToView(
  frame: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>,
  viewAspect: number,
  imageAspect = STAGE_PICTURE_ASPECT,
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const w0 = frame.w > 0 ? frame.w : 1
  const h0 = frame.h > 0 ? frame.h : 1
  if (!(viewAspect > 0) || !(imageAspect > 0)) return { x: frame.x, y: frame.y, w: w0, h: h0 }
  const target = viewAspect / imageAspect
  const cx = frame.x + w0 / 2
  const cy = frame.y + h0 / 2
  let w = w0
  let h = h0
  if (w0 / h0 > target) h = Math.min(1, w0 / target)
  else if (w0 / h0 < target) w = Math.min(1, h0 * target)
  return {
    x: clamp(cx - w / 2, 0, Math.max(0, 1 - w)),
    y: clamp(cy - h / 2, 0, Math.max(0, 1 - h)),
    w,
    h,
  }
}

/** Prozentwerte für das Bild. Passt der Ausschnitt nicht ganz, bleibt er in der Mitte. */
export function frameViewBox(
  frame: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>,
  viewAspect: number,
  imageAspect = STAGE_PICTURE_ASPECT,
): { left: number; top: number; width: number; height: number } {
  const fitted = fitFrameToView(frame, viewAspect, imageAspect)
  const cropAspect = (fitted.w / fitted.h) * imageAspect
  let boxW = 100
  let boxH = 100
  let boxLeft = 0
  let boxTop = 0
  if (viewAspect > 0 && Math.abs(cropAspect - viewAspect) / viewAspect > 0.02) {
    if (cropAspect > viewAspect) {
      boxH = (100 * viewAspect) / cropAspect
      boxTop = (100 - boxH) / 2
    } else {
      boxW = (100 * cropAspect) / viewAspect
      boxLeft = (100 - boxW) / 2
    }
  }
  const w = fitted.w > 0 ? fitted.w : 1
  const h = fitted.h > 0 ? fitted.h : 1
  return {
    left: boxLeft + (-fitted.x / w) * boxW,
    top: boxTop + (-fitted.y / h) * boxH,
    width: boxW / w,
    height: boxH / h,
  }
}

function lineOf(dialog: Pick<Dialog, 'sections'>, panel: FilmStoryboardPanel) {
  for (const section of dialog.sections ?? []) {
    const line = section.lines.find((item) => panel.lineIds?.includes(item.id))
    if (line) return line
  }
  return undefined
}

function poseOf(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel) {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  const follow = Boolean(master && master.id !== panel.id && !panel.stageLayoutOwn)
  const posePanel: FilmStoryboardPanel = follow && master
    ? { ...panel, placements: sharedPlacements(master.placements, panel.placements) }
    : panel
  const poseId = follow && master ? master.id : panel.id
  const row = scenePlanRows(dialog, board).rows.find((item) => item.panelId === poseId)
  const poses = (row?.people ?? []).map((person) => ({ name: person.name, pose: person.pose }))
  return {
    group,
    master,
    posePanel,
    poses,
    boxes: master?.stagePeopleBoxes ?? [],
    things: master?.stageThingBoxes ?? [],
  }
}

function panelLineText(dialog: Pick<Dialog, 'sections'>, board: FilmStoryboard, panel: FilmStoryboardPanel): string {
  const line = lineOf(dialog, panel)
  const story = line ? `${line.nativeText ?? ''} ${line.text ?? ''}` : ''
  const row = scenePlanRows(dialog, board).rows.find((item) => item.panelId === panel.id)
  const actions = (row?.people ?? []).map((person) => person.action).join('. ')
  return [story, panel.caption, panel.imageCue, panel.soundCue, panel.stageThings, actions].filter((part) => part?.trim()).join('. ')
}

function planPeopleOf(dialog: SceneDialog, board: FilmStoryboard, panelId: string): string[] {
  return (scenePlanRows(dialog, board).rows.find((row) => row.panelId === panelId)?.people ?? [])
    .map((person) => person.name.trim())
    .filter(Boolean)
}

const suggestMemory = new WeakMap<object, WeakMap<object, { inputs: unknown[]; byGroup: Map<string, Map<string, FrameHint>> }>>()

/** Der Kamera-Vorschlag gilt für die ganze Szene: einmal pro Szene rechnen, nicht pro Zeile. */
function suggestionFor(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel): FrameHint {
  const { group } = poseOf(dialog, board, panel)
  const ids = group?.panelIds ?? [panel.id]
  const inputs = sceneInputs(dialog, board)
  let byBoard = suggestMemory.get(dialog)
  let kept = byBoard?.get(board)
  if (!kept || !sameInputs(kept.inputs, inputs)) {
    kept = { inputs, byGroup: new Map() }
    if (!byBoard) {
      byBoard = new WeakMap()
      suggestMemory.set(dialog, byBoard)
    }
    byBoard.set(board, kept)
  }
  const key = ids.join('|')
  let frames = kept.byGroup.get(key)
  if (!frames) {
    frames = suggestionForScene(dialog, board, panel)
    kept.byGroup.set(key, frames)
  }
  return frames.get(panel.id) ?? { kind: 'totale' }
}

function suggestionForScene(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel): Map<string, FrameHint> {
  const { group, master } = poseOf(dialog, board, panel)
  const ids = group?.panelIds ?? [panel.id]
  const plan = scenePlanRows(dialog, board)
  const early = new Set(panelsBeforeArrival(planLinesFromBoard(dialog, board), plan.rows))
  const foundThings = [
    ...new Set((master?.stageThingBoxes ?? []).map((item) => canonicalThingName(item.name))),
  ]
  const described = ids.flatMap((id, index) => {
    const item = board.panels.find((candidate) => candidate.id === id)
    if (!item) return []
    const line = lineForPanel(dialog, board, item)
    const onStage = poseOf(dialog, board, item).posePanel.placements.map((person) => person.name)
    const planned = planPeopleOf(dialog, board, id)
    const beforeArrival = early.has(id)
    const people = planned.length ? planned : onStage
    const planRow = plan.rows.find((row) => row.panelId === id)
    const actionText = (planRow?.people ?? [])
      .map((person) => person.action)
      .filter((part) => part.trim())
      .join('. ')
    const chosen = item.stageFrame?.kind
      ? {
          kind: item.stageFrame.kind,
          ...(item.stageFrame.name ? { name: item.stageFrame.name } : {}),
          ...(item.stageFrame.mood ? { mood: item.stageFrame.mood } : {}),
        }
      : undefined
    const hand = frameSetByHand(item.stageFrame)
    const sentence = line ? germanOf(line) : ''
    return [
      {
        id,
        isFirst: index === 0,
        lineKind: line ? inferDialogLineKind(line) : 'action',
        speaker: line?.speaker,
        people,
        ...(beforeArrival ? { beforeArrival: true } : {}),
        lineText: panelLineText(dialog, board, item),
        ...(sentence ? { lineSentence: sentence } : {}),
        ...(item.stageThings?.trim() ? { stageThings: item.stageThings } : {}),
        ...(actionText ? { actionText } : {}),
        ...(chosen ? { chosen } : {}),
        hand,
      },
    ]
  })
  const cast = sceneCastMode(dialog, board, panel.id)
  const faces = cast.facing
    ? (master?.stageShoulderShots ?? []).filter((shot) => shot.url?.trim()).map((shot) => shot.faceName)
    : []
  const mimicReady = (master?.stageMimicShots ?? []).some((shot) => shot.url?.trim())
  return suggestFramesForScene({
    panels: described.map(({ hand: _hand, ...item }) => item),
    shoulderFaces: faces,
    foundThings,
    ...(cast.mimic && mimicReady ? { mimicPeople: cast.speakers } : {}),
  })
}

/**
 * Bestehende Gesprächsszene: nach zwei Nahaufnahmen wieder beide halbnah.
 * Ein von Hand gesetztes Bild bleibt. Läuft beim Öffnen durch den Besitzer.
 */
export function conversationBenchFrames(
  dialog: SceneDialog,
  board: FilmStoryboard,
): Array<{ id: string; frame: StageFrame }> {
  const out: Array<{ id: string; frame: StageFrame }> = []
  for (const group of stageSceneGroups(dialog, board)) {
    const cast: string[] = []
    for (const id of group.panelIds) {
      const panel = board.panels.find((item) => item.id === id)
      if (!panel) continue
      const line = lineForPanel(dialog, board, panel)
      if (!line || inferDialogLineKind(line) !== 'speech') continue
      const name = (line.speaker || '').trim()
      if (!name || isNarratorName(name) || isStageSpeaker(name)) continue
      if (!cast.some((have) => sameFigureName(have, name))) cast.push(name)
    }
    if (cast.length < 2) continue
    let closeStreak = 0
    for (const id of group.panelIds) {
      const panel = board.panels.find((item) => item.id === id)
      if (!panel) continue
      const line = lineForPanel(dialog, board, panel)
      const lineKind = line ? inferDialogLineKind(line) : 'action'
      const planned = planPeopleOf(dialog, board, id)
      const onStage = panel.placements.map((person) => person.name)
      const people = planned.length >= 2 ? planned : onStage.length ? onStage : cast
      const frame = panel.stageFrame as StageFrame | undefined
      const owned = frameSetByOwner(frame)
      const hint = frame?.kind
        ? { kind: frame.kind, ...(frame.name ? { name: frame.name } : {}) }
        : undefined
      const close = Boolean(hint && personCloseup(hint, people))
      const talking = lineKind === 'speech'
      if (talking && close && !owned && closeStreak >= 2 && frame?.kind !== 'halbnah') {
        let rect: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> = { x: 0, y: 0, w: 1, h: 1 }
        try {
          rect = rectForPanel(dialog, board, panel, 'halbnah')
        } catch {
          rect = { x: 0, y: 0, w: 1, h: 1 }
        }
        out.push({ id, frame: { kind: 'halbnah', ...rect, plan: true } })
        closeStreak = 0
        continue
      }
      closeStreak = close ? closeStreak + 1 : 0
    }
  }
  return out
}

/** Dialogbilder der Szene, die nicht von Hand gesetzt sind, auf die Mimik legen. */
export function plannedMimicFrames(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  panelId: string,
): Array<{ id: string; frame: StageFrame }> {
  const cast = sceneCastMode(dialog, board, panelId)
  if (!cast.speakers.length) return []
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  const ids = group?.panelIds ?? [panelId]
  const described = ids.flatMap((id) => {
    const item = board.panels.find((candidate) => candidate.id === id)
    if (!item) return []
    const line = lineForPanel(dialog, board, item)
    return [
      {
        id,
        hand: frameSetByHand(item.stageFrame),
        chosen: item.stageFrame?.kind
          ? {
              kind: item.stageFrame.kind,
              ...(item.stageFrame.name ? { name: item.stageFrame.name } : {}),
              ...(item.stageFrame.mood ? { mood: item.stageFrame.mood } : {}),
            }
          : undefined,
        lineKind: line ? inferDialogLineKind(line) : 'action',
        speaker: line?.speaker,
        isFirst: id === ids[0],
      },
    ]
  })
  const master = sceneMaster(dialog, board, panelId)
  const foundThings = [
    ...new Set((master?.stageThingBoxes ?? []).map((item) => canonicalThingName(item.name))),
  ]
  const plan = scenePlanRows(dialog, board)
  const hints = suggestFramesForScene({
    panels: described.map((item) => {
      const full = board.panels.find((candidate) => candidate.id === item.id)
      const line = full ? lineForPanel(dialog, board, full) : undefined
      const onStage = full ? poseOf(dialog, board, full).posePanel.placements.map((person) => person.name) : []
      const planned = full ? planPeopleOf(dialog, board, item.id) : []
      const actionText = (plan.rows.find((row) => row.panelId === item.id)?.people ?? [])
        .map((person) => person.action)
        .filter((part) => part.trim())
        .join('. ')
      return {
        id: item.id,
        isFirst: item.isFirst,
        lineKind: item.lineKind,
        speaker: item.speaker,
        people: planned.length ? planned : onStage,
        lineText: full ? panelLineText(dialog, board, full) : '',
        ...(line ? { lineSentence: germanOf(line) } : {}),
        ...(full?.stageThings?.trim() ? { stageThings: full.stageThings } : {}),
        ...(actionText ? { actionText } : {}),
        ...(item.hand && item.chosen ? { chosen: item.chosen } : {}),
      }
    }),
    shoulderFaces: [],
    foundThings,
    mimicPeople: cast.speakers,
  })
  const out: Array<{ id: string; frame: StageFrame }> = []
  for (const item of described) {
    if (item.hand) continue
    if (item.lineKind && item.lineKind !== 'speech') continue
    const hint = hints.get(item.id)
    if (!hint) continue
    if (hint.kind === 'halbnah') {
      const panel = board.panels.find((candidate) => candidate.id === item.id)
      let rect: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> = { x: 0, y: 0, w: 1, h: 1 }
      if (panel) {
        try {
          rect = rectForPanel(dialog, board, panel, 'halbnah')
        } catch {
          rect = { x: 0, y: 0, w: 1, h: 1 }
        }
      }
      out.push({ id: item.id, frame: { kind: 'halbnah', ...rect, plan: true } })
      continue
    }
    if (hint.kind !== 'mimik' || !hint.name || !hint.mood) continue
    out.push({
      id: item.id,
      frame: { kind: 'mimik', name: hint.name, mood: hint.mood, x: 0, y: 0, w: 1, h: 1, plan: true },
    })
  }
  return out
}

/**
 * Plan-Mimik auf Erzähler- und Handlungszeilen wieder zum Ding oder Tier,
 * sonst zur Totale. Dialogzeilen bleiben Mimik.
 */
export function thingFramesInsteadOfMimic(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
): Array<{ id: string; frame: StageFrame }> {
  const out: Array<{ id: string; frame: StageFrame }> = []
  const plan = scenePlanRows(dialog, board)
  for (const group of stageSceneGroups(dialog, board)) {
    const described = group.panelIds.flatMap((id, index) => {
      const panel = board.panels.find((item) => item.id === id)
      if (!panel) return []
      const line = lineForPanel(dialog, board, panel)
      const lineKind = line ? inferDialogLineKind(line) : 'action'
      const restore =
        panel.stageFrame?.kind === 'mimik' &&
        !frameSetByHand(panel.stageFrame) &&
        (lineKind === 'narrator' || lineKind === 'action')
      const onStage = poseOf(dialog, board, panel).posePanel.placements.map((person) => person.name)
      const planned = planPeopleOf(dialog, board, id)
      const actionText = (plan.rows.find((row) => row.panelId === id)?.people ?? [])
        .map((person) => person.action)
        .filter((part) => part.trim())
        .join('. ')
      const chosen = panel.stageFrame?.kind
        ? {
            kind: panel.stageFrame.kind,
            ...(panel.stageFrame.name ? { name: panel.stageFrame.name } : {}),
            ...(panel.stageFrame.mood ? { mood: panel.stageFrame.mood } : {}),
          }
        : undefined
      return [
        {
          id,
          restore,
          panel,
          isFirst: index === 0,
          lineKind,
          speaker: line?.speaker,
          people: planned.length ? planned : onStage,
          lineText: panelLineText(dialog, board, panel),
          ...(line ? { lineSentence: germanOf(line) } : {}),
          ...(panel.stageThings?.trim() ? { stageThings: panel.stageThings } : {}),
          ...(actionText ? { actionText } : {}),
          ...(!restore && chosen ? { chosen } : {}),
        },
      ]
    })
    if (!described.some((item) => item.restore)) continue
    const master = sceneMaster(dialog, board, group.panelIds[0] ?? '')
    const foundThings = [
      ...new Set((master?.stageThingBoxes ?? []).map((item) => canonicalThingName(item.name))),
    ]
    const hints = suggestFramesForScene({
      panels: described.map(({ restore: _restore, panel: _panel, ...item }) => item),
      shoulderFaces: [],
      foundThings,
    })
    for (const item of described) {
      if (!item.restore) continue
      const hint = hints.get(item.id)
      if (!hint || hint.kind === 'mimik') continue
      let rect: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> = { x: 0, y: 0, w: 1, h: 1 }
      try {
        rect = rectForPanel(dialog, board, item.panel, hint.kind, hint.name)
      } catch {
        rect = { x: 0, y: 0, w: 1, h: 1 }
      }
      out.push({
        id: item.id,
        frame: {
          kind: hint.kind,
          ...(hint.name ? { name: hint.name } : {}),
          ...rect,
        },
      })
    }
  }
  return out
}

/** Mimik, sobald jemand spricht. Schulter bleibt zusätzlich, wenn sich Personen gegenüber sind. */
export function sceneCastMode(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  panelId: string,
): {
  humans: string[]
  speakers: string[]
  sideBySide: boolean | null
  mimic: boolean
  facing: boolean
  sceneText: string
} {
  const master = sceneMaster(dialog, board, panelId)
  const holder = master ?? board.panels.find((item) => item.id === panelId)
  const humans = namesOnStage(holder?.placements ?? []).filter(
    (name) => !isAnimalFigure({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name),
  )
  const boxes = boxesForShoulder(holder?.stagePeopleBoxes ?? [], humans)
  const sideBySide = boxes.length === 2 ? shoulderHeadsSideBySide(boxes) : humans.length === 2 ? null : false
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  const ids = group?.panelIds ?? [panelId]
  const presentSomewhere: string[] = []
  for (const id of ids) {
    for (const name of planPeopleOf(dialog, board, id)) {
      if (isAnimalFigure({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name)) continue
      if (presentSomewhere.some((have) => sameFigureName(have, name))) continue
      presentSomewhere.push(name)
    }
  }
  const speakers: string[] = []
  for (const id of ids) {
    const item = board.panels.find((candidate) => candidate.id === id)
    if (!item) continue
    const line = lineForPanel(dialog, board, item)
    if (!line || inferDialogLineKind(line) !== 'speech') continue
    const speaker = (line.speaker || '').trim()
    if (!speaker || isNarratorName(speaker)) continue
    const here = planPeopleOf(dialog, board, id).filter(
      (name) => !isAnimalFigure({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name),
    )
    const speakerHere = !here.length || here.some((name) => sameFigureName(name, speaker))
    if (!speakerHere) {
      for (const name of here) {
        const body = humans.find((person) => sameFigureName(person, name))
        if (!body || speakers.some((have) => sameFigureName(have, body))) continue
        speakers.push(body)
      }
      continue
    }
    const human = humans.find((name) => sameFigureName(name, speaker))
    if (!human || speakers.some((name) => sameFigureName(name, human))) continue
    if (presentSomewhere.length && !presentSomewhere.some((name) => sameFigureName(name, human))) continue
    speakers.push(human)
  }
  // Mehrere Zeilen auf einem Bild: Abspielen zeigt bei jeder Zeile, wer spricht. Auch sie brauchen Mimik.
  for (const id of ids) {
    const item = board.panels.find((candidate) => candidate.id === id)
    if (!item) continue
    const here = planPeopleOf(dialog, board, id)
    const peers = board.panels.filter((candidate) => candidate.sceneId === item.sceneId)
    const title = board.scenes.find((scene) => scene.id === item.sceneId)?.title
    for (const line of dialogLinesOnPanel(item, dialog, peers, title)) {
      if (inferDialogLineKind(line) !== 'speech') continue
      const human = humans.find((name) => sameFigureName(name, line.speaker ?? ''))
      if (!human || speakers.some((name) => sameFigureName(name, human))) continue
      if (here.length && !here.some((name) => sameFigureName(name, human))) continue
      speakers.push(human)
    }
  }
  const places = stageCatalog(dialog)
  const rows = scenePlanRows(dialog, board).rows
  const planKey = rows.find((row) => row.panelId === (holder?.id ?? panelId))?.placeKey
  const place = holder ? stagePlaceForPanel(holder, places, planKey).label : ''
  const bits = [place, holder?.stageThings ?? '']
  for (const id of ids) {
    const item = board.panels.find((candidate) => candidate.id === id)
    if (!item) continue
    bits.push(panelLineText(dialog, board, item))
    const line = lineForPanel(dialog, board, item)
    if (line) bits.push(germanOf(line))
    const row = rows.find((entry) => entry.panelId === id)
    if (row) bits.push(...row.people.map((person) => person.action))
  }
  const sceneText = bits.filter((part) => part?.trim()).join('\n')
  const facing = peopleFaceEachOther({ sceneText, sideBySide })
  return {
    humans,
    speakers,
    sideBySide,
    sceneText,
    facing,
    mimic: sceneWantsMimic(speakers.length),
  }
}

/** Ausschnitt, den diese Einstellung aus dem Grundbild schneidet. Schulter ist das ganze Bild. */
export function rectForPanel(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  kind: StageFrameKind,
  name?: string,
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const { posePanel, poses, boxes, things } = marksFor(dialog, board, panel)
  return frameRect(kind, name, posePanel, poses, boxes, things, planPeopleOf(dialog, board, panel.id))
}

function marksFor(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel) {
  const pose = poseOf(dialog, board, panel)
  if (pose.boxes.length || pose.things.length) return pose
  const found = watchBase(dialog, board, panel.id)
  if (!found) return pose
  return {
    ...pose,
    boxes: found.holder.stagePeopleBoxes ?? [],
    things: found.holder.stageThingBoxes ?? [],
  }
}

/**
 * Mimik, die der Plan auf jemanden gelegt hat, der laut Szenenplan nicht auf diesem Bild ist.
 * Wird der Zuhörer, der da ist. Eine von Hand gesetzte Einstellung bleibt.
 */
export function absentMimicFrames(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
): Array<{ id: string; frame: StageFrame }> {
  const out: Array<{ id: string; frame: StageFrame }> = []
  for (const group of stageSceneGroups(dialog, board)) {
    let previous: { name?: string; mood?: MimicMood } | undefined
    for (const id of group.panelIds) {
      const panel = board.panels.find((item) => item.id === id)
      const frame = panel?.stageFrame
      if (!frame || frame.kind !== 'mimik' || !frame.name) continue
      const line = lineForPanel(dialog, board, panel)
      if (!line || inferDialogLineKind(line) !== 'speech') continue
      const present = planPeopleOf(dialog, board, id).filter(
        (name) => !isAnimalFigure({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name),
      )
      const stillHere = present.some((name) => sameFigureName(name, frame.name ?? ''))
      if (frameSetByHand(frame) || !present.length || stillHere) {
        if (stillHere) previous = { name: frame.name, mood: frame.mood }
        continue
      }
      const hint = listenerMimic({ people: present, previous, sameName: sameFigureName })
      previous = hint
      out.push({
        id,
        frame: { kind: 'mimik', name: hint.name, mood: hint.mood, x: 0, y: 0, w: 1, h: 1, plan: true },
      })
    }
  }
  return out
}

/** Was dieses Bild aus dem Grundbild zeigt. */
export function frameForPanel(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
): StageFrame {
  const kept = thingFramesInsteadOfMimic(dialog, board).find((item) => item.id === panel.id)
  if (kept) return kept.frame
  const fixed = absentMimicFrames(dialog, board).find((item) => item.id === panel.id)
  if (fixed) return fixed.frame
  const marks = marksFor(dialog, board, panel)
  const only = planPeopleOf(dialog, board, panel.id)
  const shown = shownStageFrame(panel.stageFrame, suggestionFor(dialog, board, panel), (kind, name) =>
    frameRect(kind, name, marks.posePanel, marks.poses, marks.boxes, marks.things, only),
  )
  const placed = marks.posePanel.placements.map((person) => person.name.trim()).filter(Boolean)
  const line = lineForPanel(dialog, board, panel)
  const absent = frameForAbsentSpeaker({
    speaker: line?.speaker ?? '',
    people: placed.length ? placed : only,
    lineKind: line ? inferDialogLineKind(line) : 'action',
    frame: shown,
  })
  if (!absent) return shown
  if (absent.kind === 'totale' || !absent.name) return { kind: 'totale', x: 0, y: 0, w: 1, h: 1 }
  return {
    kind: 'nah',
    name: absent.name,
    ...frameRect('nah', absent.name, marks.posePanel, marks.poses, marks.boxes, marks.things, only),
  }
}

export function sceneMaster(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panelId: string,
): FilmStoryboardPanel | undefined {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  return board.panels.find((item) => item.id === group?.panelIds[0])
}

export function sceneBaseUrl(dialog: SceneDialog, board: FilmStoryboard, panelId: string): string {
  const master = sceneMaster(dialog, board, panelId)
  return master?.stageSceneBaseUrl?.trim() || master?.stageSceneBasePendingUrl?.trim() || ''
}

/** Übernommenes Schulter-Bild, wenn die Einstellung darauf zeigt. */
export function shoulderPictureUrl(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel): string {
  const setting = frameForPanel(dialog, board, panel)
  if (setting.kind !== 'schulter' || !setting.name) return ''
  const master = sceneMaster(dialog, board, panel.id)
  return acceptedShoulderUrl(master?.stageShoulderShots, setting.name)
}

/**
 * Abspielen: dasselbe Grundbild zoomt. Ein anderes Bild (andere Kameraseite) ist das ganze Bild.
 * Fehlt der Schulter-Blick, wird Nah aus dem Grundbild gezeigt.
 */
export function watchFrame(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  shownUrl: string,
  setting: StageFrame = frameForPanel(dialog, board, panel),
): StageFrame {
  const base = sceneBaseUrl(dialog, board, panel.id)
  if (shownUrl && base && shownUrl !== base) {
    if (setting.kind === 'schulter') return { kind: 'schulter', name: setting.name, x: 0, y: 0, w: 1, h: 1 }
    if (setting.kind === 'mimik') {
      return { kind: 'mimik', name: setting.name, ...(setting.mood ? { mood: setting.mood } : {}), x: 0, y: 0, w: 1, h: 1 }
    }
    return { kind: 'totale', x: 0, y: 0, w: 1, h: 1 }
  }
  if ((setting.kind === 'schulter' || setting.kind === 'mimik') && setting.name) {
    return { kind: 'nah', name: setting.name, ...rectForPanel(dialog, board, panel, 'nah', setting.name) }
  }
  return setting
}

const FULL_FRAME: StageFrame = { kind: 'totale', x: 0, y: 0, w: 1, h: 1 }

function panelBaseUrl(panel: FilmStoryboardPanel | undefined): string {
  return panel?.stageSceneBaseUrl?.trim() || panel?.stageSceneBasePendingUrl?.trim() || ''
}

/**
 * Das Grundbild dieser Szene, wie auf der Bilder-Seite.
 * Zuerst das übernommene Bild, sonst der Vorschlag. Liegt es nicht am ersten Bild der Gruppe,
 * zählt jedes Bild desselben Orts.
 */
export function watchBase(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panelId: string,
): { url: string; holder: FilmStoryboardPanel } | undefined {
  const groups = stageSceneGroups(dialog, board)
  const group = stageSceneOf(groups, panelId)
  const ids = group?.panelIds ?? [panelId]
  for (const id of ids) {
    const holder = board.panels.find((item) => item.id === id)
    const url = panelBaseUrl(holder)
    if (holder && url) return { url, holder }
  }
  const key = group?.placeKey
  if (!key || key === 'ort:leer') return undefined
  const places = stageCatalog(dialog)
  const rows = scenePlanRows(dialog, board).rows
  for (const holder of board.panels) {
    const url = panelBaseUrl(holder)
    if (!url) continue
    const planKey = rows.find((row) => row.panelId === holder.id)?.placeKey
    if (stagePlaceForPanel(holder, places, planKey).key === key) return { url, holder }
  }
  return undefined
}

/**
 * Folie, Comic-Zeile und Export:
 * 1. Grundbild mit Ausschnitt, oder das Schulter-Bild. Der Vorschlag zählt wie auf der Bilder-Seite.
 * 2. Sonst das übernommene Einzelbild.
 * 3. Sonst Stammbild, sonst das alte Standbild. Die Bühne zeigt der Aufrufer, wenn die Adresse leer ist.
 */
export function watchPicture(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
): { url: string; frame: StageFrame } {
  const setting = frameForPanel(dialog, board, panel)
  const found = watchBase(dialog, board, panel.id)
  if (found) {
    if (setting.kind === 'schulter' && setting.name) {
      const shoulder = acceptedShoulderUrl(found.holder.stageShoulderShots, setting.name)
      if (shoulder) return { url: shoulder, frame: { kind: 'schulter', name: setting.name, x: 0, y: 0, w: 1, h: 1 } }
    }
    if (setting.kind === 'mimik' && setting.name && setting.mood) {
      const mimic = acceptedMimicUrl(found.holder.stageMimicShots, setting.name, setting.mood, sameFigureName)
      if (mimic) {
        return {
          url: mimic,
          frame: { kind: 'mimik', name: setting.name, mood: setting.mood, x: 0, y: 0, w: 1, h: 1 },
        }
      }
    }
    const master = sceneMaster(dialog, board, panel.id)
    if (!master || found.holder.id === master.id) {
      return { url: found.url, frame: watchFrame(dialog, board, panel, found.url, setting) }
    }
    const kind = setting.kind === 'schulter' || setting.kind === 'mimik' ? 'nah' : setting.kind
    return {
      url: found.url,
      frame: {
        kind,
        ...(setting.name ? { name: setting.name } : {}),
        ...frameRect(
          kind,
          setting.name,
          found.holder,
          [],
          found.holder.stagePeopleBoxes ?? [],
          found.holder.stageThingBoxes ?? [],
          planPeopleOf(dialog, board, panel.id),
        ),
      },
    }
  }
  const own = panel.stageBeautifyUrl?.trim() || ''
  if (own) return { url: own, frame: { ...FULL_FRAME } }
  const places = stageCatalog(dialog)
  const planKey = scenePlanRows(dialog, board).rows.find((row) => row.panelId === panel.id)?.placeKey
  const stamm = roomStammUrl(dialog.stageRooms, stagePlaceForPanel(panel, places, planKey).key)
  if (stamm) return { url: stamm, frame: { ...FULL_FRAME } }
  const still = panel.stillUrl?.trim() || ''
  if (still) return { url: still, frame: { ...FULL_FRAME } }
  return { url: '', frame: { ...FULL_FRAME } }
}

function worldForLine(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  lineId: string,
) {
  const { lines, worlds } = shotWorldsOf(dialog, board)
  const line = lines.find((item) => item.id === lineId)
  const world = worlds.find((item) => item.sceneKey === line?.sceneKey)
  return { line, world }
}

function subjectRect(
  name: string,
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  present: string[],
): WatchCrop {
  const found = watchBase(dialog, board, panel.id)
  const holder = found?.holder ?? panel
  return frameRect(
    'nah',
    name,
    holder,
    [],
    holder.stagePeopleBoxes ?? [],
    holder.stageThingBoxes ?? [],
    present,
  )
}

function stillFromShot(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  shot: CameraShot,
  durationMs: number,
  present: string[],
): WatchStill | undefined {
  const found = watchBase(dialog, board, panel.id)
  const baseUrl = found?.url || watchPicture(dialog, board, panel).url
  if (!baseUrl) return undefined
  const holder = found?.holder ?? panel
  const full: WatchCrop = { x: 0, y: 0, w: 1, h: 1 }
  if (shot.kind === 'totale') {
    return { url: baseUrl, frame: { kind: 'totale', ...full } }
  }
  if (shot.kind === 'halbnah' && shot.a && shot.b) {
    const rect = frameRect(
      'halbnah',
      undefined,
      holder,
      [],
      holder.stagePeopleBoxes ?? [],
      holder.stageThingBoxes ?? [],
      [shot.a, shot.b],
    )
    return { url: baseUrl, frame: { kind: 'halbnah', ...rect } }
  }
  if (shot.kind === 'nah' && shot.a) {
    return {
      url: baseUrl,
      frame: { kind: 'nah', name: shot.a, ...subjectRect(shot.a, dialog, board, panel, present) },
    }
  }
  if (shot.kind === 'ding' && shot.thing) {
    const rect = frameRect(
      'nah',
      shot.thing,
      holder,
      [],
      holder.stagePeopleBoxes ?? [],
      holder.stageThingBoxes ?? [],
      present,
    )
    return { url: baseUrl, frame: { kind: 'nah', name: shot.thing, ...rect } }
  }
  if (shot.kind === 'mimik' && shot.a && shot.mood) {
    return faceInScene(dialog, board, panel, shot.a, shot.mood, present)
  }
  if (shot.kind === 'schwenk' && shot.von && shot.nach) {
    const from = subjectRect(shot.von, dialog, board, panel, present)
    const to = subjectRect(shot.nach, dialog, board, panel, present)
    return {
      url: baseUrl,
      frame: { kind: 'nah', name: shot.nach, ...to },
      motion: { kind: 'schwenk', from, to, durationMs },
    }
  }
  if (shot.kind === 'zoom' && shot.auf && shot.richtung) {
    const target = shot.richtung === 'raus' ? full : subjectRect(shot.auf, dialog, board, panel, present)
    const start = shot.richtung === 'raus' ? subjectRect(shot.auf, dialog, board, panel, present) : full
    return {
      url: baseUrl,
      frame: { kind: shot.richtung === 'raus' ? 'totale' : 'nah', name: shot.auf, ...target },
      motion: { kind: 'zoom', from: start, to: target, durationMs },
    }
  }
  return undefined
}

export function lerpWatchCrop(from: WatchCrop, to: WatchCrop, t: number): WatchCrop {
  const k = t < 0 ? 0 : t > 1 ? 1 : t
  return {
    x: from.x + (to.x - from.x) * k,
    y: from.y + (to.y - from.y) * k,
    w: from.w + (to.w - from.w) * k,
    h: from.h + (to.h - from.h) * k,
  }
}

function directedStill(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  lineId: string,
): WatchStill | undefined {
  const plan = dialog.stageShotPlan
  const stored = plan?.lines?.[lineId]
  if (!stored) return undefined
  const { world } = worldForLine(dialog, board, lineId)
  if (!world || !shotIsPossible(stored, world)) return undefined
  const present = world.people
  const spoken = (dialog.sections ?? []).flatMap((section) => section.lines).find((item) => item.id === lineId)
  const durationMs = spoken ? shotDurationMs(spoken) : 2500
  const still = stillFromShot(dialog, board, panel, stored, durationMs, present)
  if (!still?.url) return undefined
  return still
}

/** Gesicht einer Person aus dieser Szene: gemalte Mimik, sonst Nah aus dem Grundbild. */
function faceInScene(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  name: string,
  mood: MimicMood,
  present: string[],
): { url: string; frame: StageFrame } | undefined {
  const found = watchBase(dialog, board, panel.id)
  if (!found) return undefined
  const mimic = acceptedMimicUrl(found.holder.stageMimicShots, name, mood, sameFigureName)
  if (mimic) return { url: mimic, frame: { kind: 'mimik', name, mood, x: 0, y: 0, w: 1, h: 1 } }
  const boxes = found.holder.stagePeopleBoxes ?? []
  if (!boxes.some((item) => sameFigureName(item.name, name))) return undefined
  const rect = frameRect('nah', name, found.holder, [], boxes, found.holder.stageThingBoxes ?? [], present)
  return { url: found.url, frame: { kind: 'nah', name, ...rect } }
}

/**
 * Abspielen, mehrere Zeilen auf einem Bild: die erste Zeile zeigt das Bild wie geplant.
 * Jede weitere Zeile zeigt, wer spricht. Spricht dieselbe Person weiter, sieht man den Zuhörer.
 * Erzähler, Handlung und wer nicht im Bild ist: das geplante Bild.
 */
export function watchPictureOnLine(
  dialog: SceneDialog & { id?: string; stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks'] },
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  lineIds: string[],
  lineId: string,
  /** Intern: so, als gäbe es keine eigenen Kopien (für Ausschnitt und Kamera der Kopie). */
  ignoreCopies = false,
): WatchStill {
  const lines = (dialog.sections ?? []).flatMap((section) => section.lines)
  const line = lines.find((item) => item.id === lineId)
  // Neuer Blickwinkel für genau diese Zeile: ganzes Bild. Von Hand gesetzter Ausschnitt geht vor.
  if (!frameSetByOwner(panel.stageFrame)) {
    const base = watchBase(dialog, board, panel.id)
    const holder = base?.holder
    const views = viewShotsOf(holder).filter((item) => !ignoreCopies || !item.copy)
    const view = views.find((item) => item.lineId === lineId && item.url?.trim())
    // Bild-Marke aus dem Drehbuch: Das Bild bleibt stehen, bis die nächste Marke kommt.
    const held = view ? undefined : heldViewForLine({ stageViewShots: views }, lines.map((item) => item.id), lineId)
    const pick = view?.url?.trim() ? view : held?.url?.trim() ? held : undefined
    if (pick?.url) {
      // Eigene Kopie des Grundbilds: gleicher Ausschnitt und gleiche Kamera wie das Grundbild, nur das andere Bild.
      // Die Kamera braucht dafür die Positionen auf der Kopie selbst; ohne sie zeigt der Film das ganze Bild.
      if (pick.copy && !ignoreCopies && pick.peopleBoxes?.length && holder) {
        const copyBoxes = pick.peopleBoxes
        const onCopy: FilmStoryboard = {
          ...board,
          panels: board.panels.map((item) =>
            item.id === holder.id
              ? { ...item, stagePeopleBoxes: copyBoxes, stageThingBoxes: pick.thingBoxes ?? item.stageThingBoxes }
              : item,
          ),
        }
        const under = watchPictureOnLine(dialog, onCopy, panel, lineIds, lineId, true)
        if (under.url && base?.url && under.url === base.url) return { ...under, url: pick.url.trim() }
      }
      return { url: pick.url.trim(), frame: { kind: 'schulter', name: pick.people[0], x: 0, y: 0, w: 1, h: 1 } }
    }
  }
  const presentThink = planPeopleOf(dialog, board, panel.id).filter(
    (name) => !isAnimalFigure({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name),
  )
  if (line && lineIsThought(line) && inferDialogLineKind(line) === 'speech') {
    const stored = dialog.stageShotPlan?.lines?.[lineId]
    if (!stored?.hand && !frameSetByOwner(panel.stageFrame)) {
      const who =
        presentThink.find((name) => sameFigureName(name, line.speaker ?? '')) || line.speaker.trim()
      const think = who ? faceInScene(dialog, board, panel, who, 'denkt', presentThink) : undefined
      if (think?.url) return think
    }
  }
  const directed = directedStill(dialog, board, panel, lineId)
  if (directed?.url) return directed
  const planned = watchPicture(dialog, board, panel)
  const at = lineIds.indexOf(lineId)
  if (at <= 0) return planned
  if (!line || inferDialogLineKind(line) !== 'speech') return planned
  const present = planPeopleOf(dialog, board, panel.id).filter(
    (name) => !isAnimalFigure({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name),
  )
  const speaker = present.find((name) => sameFigureName(name, line.speaker ?? ''))
  if (!speaker) return planned
  const before = lines.find((item) => item.id === lineIds[at - 1])
  const listener = present.find((name) => !sameFigureName(name, speaker))
  const again = Boolean(before && sameFigureName(before.speaker ?? '', speaker))
  const heard = again && listener ? faceInScene(dialog, board, panel, listener, 'hoert', present) : undefined
  return heard ?? faceInScene(dialog, board, panel, speaker, 'spricht', present) ?? planned
}

/** Alle Bilder einer Szene, die Abspielen wechseln kann. Volle Adressen, ohne die kleine Vorschau. */
export function scenePictureUrls(dialog: SceneDialog, board: FilmStoryboard, sceneId: string): string[] {
  const found = new Set<string>()
  const add = (value?: string | null) => {
    const url = value?.trim()
    if (url) found.add(url.split('?')[0])
  }
  if (!sceneId) return []
  for (const panel of board.panels) {
    if (panel.sceneId !== sceneId) continue
    add(watchPicture(dialog, board, panel).url)
    const holder = watchBase(dialog, board, panel.id)?.holder ?? panel
    // Lebendig: nur die kleinen Stücke laden, nicht die ganzen Fassungen.
    for (const shot of holder.stageMimicShots ?? []) {
      add(shot.url)
      add(shot.patches?.blink?.url)
      add(shot.patches?.gaze?.url)
      add(shot.patches?.mouthClosed?.url)
      add(shot.patches?.mouthRound?.url)
      add(shot.patches?.hand?.url)
    }
    for (const mouth of holder.stageBenchMouths ?? []) {
      add(mouth.patch?.url)
      add(mouth.round?.url)
    }
    for (const move of holder.stageMoves ?? []) add(move.patch?.url)
    for (const shot of holder.stageSpeakerShots ?? []) if (!shot.failed) add(shot.url)
    for (const close of holder.stageCloseUps ?? []) if (!close.failed) add(close.url)
    for (const view of viewShotsOf(holder)) add(view.url)
  }
  return [...found]
}

type WatchBox = { x: number; y: number; w: number; h: number }

function boxesClose(a: WatchBox, b: WatchBox): boolean {
  return (
    Math.abs(a.x - b.x) < 0.02 &&
    Math.abs(a.y - b.y) < 0.02 &&
    Math.abs(a.w - b.w) < 0.02 &&
    Math.abs(a.h - b.h) < 0.02
  )
}

function isWideBox(box: WatchBox): boolean {
  return box.w >= 0.99 && box.h >= 0.99
}

/**
 * Schwenk nur von der Totale in einen Ausschnitt, und nur beim Abspielen.
 * Zwei verschiedene Ausschnitte überblenden. Derselbe Ausschnitt bleibt stehen.
 * Beim Abspielen blendet auch ein anderes Bild über. Weiter und Zurück schneiden hart.
 */
export function watchMove<T extends { url: string; frame?: WatchBox }>(
  prev: { url: string; frame?: WatchBox } | null,
  next: T,
  paging: boolean,
): T & { ride: boolean; step: 'ride' | 'fade' | 'still' | 'cut' } {
  const same = Boolean(prev?.url && prev.url === next.url)
  if (paging || !prev?.url || !prev.frame || !next.frame) {
    return { ...next, ride: false, step: 'cut' }
  }
  if (!same) return { ...next, ride: false, step: 'fade' }
  if (boxesClose(prev.frame, next.frame)) return { ...next, ride: false, step: 'still' }
  if (isWideBox(prev.frame) && !isWideBox(next.frame)) return { ...next, ride: true, step: 'ride' }
  return { ...next, ride: false, step: 'fade' }
}

/**
 * Spricht jemand, der nicht im Bild ist: Nah auf den Zuhörer, sonst Totale.
 * Nie Nah auf ein Ding. Steht der Sprecher im Bild, bleibt die Einstellung.
 */
export function frameForAbsentSpeaker(input: {
  speaker: string
  people: string[]
  lineKind?: string
  frame: { kind: string; name?: string }
}): { kind: 'nah' | 'totale'; name?: string } | null {
  const kind = input.lineKind ?? 'speech'
  if (kind !== 'speech') return null
  const speaker = input.speaker.trim()
  if (!speaker || isNarratorName(speaker)) return null
  const people = input.people.map((name) => name.trim()).filter(Boolean)
  if (!people.length) return null
  if (people.some((name) => sameFigureName(name, speaker))) return null
  const aimedAtPerson =
    input.frame.kind === 'nah' &&
    Boolean(input.frame.name) &&
    people.some((name) => sameFigureName(name, input.frame.name ?? ''))
  if (aimedAtPerson || input.frame.kind === 'totale') return null
  if (input.frame.kind !== 'nah' || !input.frame.name) return null
  const listener = people.find((name) => !sameFigureName(name, speaker))
  if (!listener) return { kind: 'totale' }
  return { kind: 'nah', name: listener }
}

/** Offener Mund auf «Beide halbnah», nur für diese Person. */
export function benchMouthUrlForLine(
  dialog: SceneDialog & { filmStoryboard?: FilmStoryboard | null },
  lineId: string,
  speaker: string,
): string | undefined {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return undefined
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const panel = panelForDialogLine(board, lineId, dialog)
  if (!panel) return undefined
  const shot = watchPicture(dialog, board, panel)
  if (shot.frame.kind !== 'halbnah') return undefined
  const base = watchBase(dialog, board, panel.id)
  const found = (base?.holder.stageBenchMouths ?? []).find(
    (item) => Boolean(item.url?.trim()) && sameFigureName(item.name, speaker),
  )
  return found?.url?.trim() || undefined
}

/** Dieselbe Bildwahl für eine Dialogzeile. Export und Abspielen. */
export function watchPictureForLine(
  dialog: SceneDialog & {
    id?: string
    stageLooks?: Parameters<typeof isAnimalFigure>[0]['stageLooks']
    filmStoryboard?: FilmStoryboard | null
  },
  lineId: string,
): WatchStill | null {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return null
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const panel = panelForDialogLine(board, lineId, dialog)
  if (!panel) return null
  const scene = board.scenes.find((item) => item.id === panel.sceneId)
  const peers = board.panels.filter((item) => item.sceneId === panel.sceneId)
  const ids = dialogLinesOnPanel(panel, dialog, peers, scene?.title).map((line) => line.id)
  const shot = watchPictureOnLine(dialog, board, panel, ids, lineId)
  return shot.url ? shot : null
}

/** Gedankenblase über dem Kopf, im sichtbaren Ausschnitt. Overlay, nicht gemalt. */
export function thoughtBubbleForWatch(
  dialog: SceneDialog & { filmStoryboard?: FilmStoryboard | null },
  line: DialogLine,
  still?: WatchStill | null,
): ThoughtBubbleLayout | null {
  if (!lineIsThought(line) || inferDialogLineKind(line) !== 'speech') return null
  if (line.thoughtBubbleOff) return null
  const text = lineSpeechText(line) || line.text
  if (still?.frame.kind === 'mimik') return thoughtBubbleOnFace(text)
  if (!isFilmStoryboard(dialog.filmStoryboard)) return thoughtBubbleOnFace(text)
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const panel = panelForDialogLine(board, line.id, dialog)
  if (!panel) return thoughtBubbleOnFace(text)
  const holder = watchBase(dialog, board, panel.id)?.holder ?? panel
  const person = (holder.stagePeopleBoxes ?? []).find((item) => sameFigureName(item.name, line.speaker))
  if (!person?.head) return thoughtBubbleOnFace(text)
  const frame = still?.frame ?? { x: 0, y: 0, w: 1, h: 1 }
  return thoughtBubbleLayout(person.head, text, { x: frame.x, y: frame.y, w: frame.w, h: frame.h })
}
