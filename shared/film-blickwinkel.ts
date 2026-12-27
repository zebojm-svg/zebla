/**
 * Neue Blickwinkel: gemalte Bilder derselben Szene aus einer anderen Kameraposition.
 * Die Regie plant sie (ein Text-Aufruf), gemalt wird mit Grundbild und Figurenkarten als Vorlage.
 * Fehlt ein Bild, gilt die Kamera-Regie wie bisher. Nie ein leeres Bild.
 */

import { sameFigureName } from './film-figure-sheet.js'
import type { ShotLineInfo, ShotWorld } from './film-kamera-regie.js'
import type { FilmStoryboardPanel } from './film-storyboard.js'
import { PRICE_RAPPEN, timesPrice } from './price-table.js'

export type ViewArt = 'schulter' | 'gegenschuss' | 'haende' | 'ding' | 'hinten' | 'oben'

export const VIEW_ARTS: ViewArt[] = ['schulter', 'gegenschuss', 'haende', 'ding', 'hinten', 'oben']

/** Ein Blickwinkel liegt auf dem ersten Bild der Szene, wie Mimik und Lebendig. */
export type StageViewShot = {
  id: string
  /** Bei dieser Zeile zeigt der Film das Bild. */
  lineId: string
  art: ViewArt
  /** Wer im Bild zu sehen ist (auch nur von hinten oder angeschnitten). */
  people: string[]
  /** Kurz auf Deutsch, für die Oberfläche. */
  label: string
  /** Kamera und Bildinhalt auf Englisch, für das Malen. */
  camera: string
  url?: string
  /** Die Prüfung hat zweimal abgelehnt. Der Film zeigt dann die Kamera-Regie. */
  failed?: boolean
  /** Aus einer Bild-Marke im Drehbuch: gilt ab dieser Zeile bis zur nächsten Marke. */
  hold?: boolean
  /** Die Regie hat das Bild geändert: so sah es vorher aus. «Verwerfen» holt es zurück. */
  previousUrl?: string
  /** Eigene Kopie des Grundbilds für einige Zeilen: Die Regie hat nur dort etwas geändert. */
  copy?: boolean
  /** Zur Kopie gehört diese Marke, ab der wieder das Grundbild gilt. */
  stopId?: string
  /** Marke ohne Bild: Ab dieser Zeile gilt wieder das Grundbild. Wird nicht gemalt. */
  stop?: boolean
  /** Eigene Kopie: wo die Personen und Dinge auf diesem Bild stehen (für die Kamera). */
  peopleBoxes?: FilmStoryboardPanel['stagePeopleBoxes']
  thingBoxes?: FilmStoryboardPanel['stageThingBoxes']
}

/** Höchstens so viele neue Blickwinkel pro Szene. */
export const VIEWS_PER_SCENE = 3

export const VIEW_PAINT_KEY = 'imageGood2k' as const

export function viewCostRappen(count: number): number {
  return timesPrice(count, VIEW_PAINT_KEY) + timesPrice(count, 'regieVision')
}

export const VIEW_PLAN_RAPPEN = PRICE_RAPPEN.textPro

export const VIEW_RULES = [
  'Du planst neue Blickwinkel für eine Bildergeschichte. Jede Szene hat ein Grundbild (eine Totale). Ein Blickwinkel ist ein NEUES gemaltes Bild derselben Szene im selben Moment, aber von einer anderen Kameraposition.',
  `Pro Szene höchstens ${VIEWS_PER_SCENE} Blickwinkel, nur wo sie die Geschichte tragen: ein wichtiger Satz, eine Übergabe, ein Ding, über das gesprochen wird, eine Überraschung. Lieber weniger.`,
  'Arten: schulter (über die Schulter von A auf das Gesicht von B), gegenschuss (die andere Seite des Gesprächs, über die Schulter zurück), haende (Hände und ein Ding, nah), ding (ein Ding gross, Personen angeschnitten oder unscharf), hinten (von hinten über die Köpfe auf das, was sie sehen), oben (leicht von oben auf Tisch oder Gruppe).',
  'Nur Personen, die laut Szene da sind. Keine neuen Personen, keine neuen Orte. Jede Zeile höchstens einmal.',
  'camera: auf Englisch, 2 bis 4 Sätze. Wo steht die Kamera, wen sieht man von vorne, wen von hinten oder angeschnitten, was tun die Hände, welche Dinge sind zu sehen. Keine Kleidung und Gesichter beschreiben, die stehen auf den Figurenkarten.',
  'label: kurz auf Deutsch, zum Beispiel «Über Taras Schulter auf Papa».',
].join('\n')

export const VIEW_JSON_SHAPE =
  '{"blickwinkel":[{"szene":"1","id":"<zeilen-id>","art":"schulter|gegenschuss|haende|ding|hinten|oben","personen":["..."],"label":"...","camera":"..."}]}'

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function artOf(value: unknown): ViewArt | undefined {
  const raw = textOf(value).toLowerCase()
  if (raw === 'schulter' || raw === 'over-shoulder' || raw === 'over the shoulder') return 'schulter'
  if (raw === 'gegenschuss' || raw === 'reverse') return 'gegenschuss'
  if (raw === 'haende' || raw === 'hände' || raw === 'hands') return 'haende'
  if (raw === 'ding' || raw === 'insert' || raw === 'prop') return 'ding'
  if (raw === 'hinten' || raw === 'von hinten' || raw === 'behind') return 'hinten'
  if (raw === 'oben' || raw === 'von oben' || raw === 'top') return 'oben'
  return undefined
}

function viewId(lineId: string): string {
  return `blick-${lineId}`
}

/**
 * Antwort der Regie prüfen. Was nicht passt, fällt weg.
 * Pro Szene höchstens VIEWS_PER_SCENE, jede Zeile höchstens einmal.
 */
export function parseViewPlan(
  raw: unknown,
  lines: ShotLineInfo[],
  worlds: ShotWorld[],
  perScene = VIEWS_PER_SCENE,
): Map<string, StageViewShot[]> {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const list = Array.isArray(obj.blickwinkel) ? obj.blickwinkel : Array.isArray(obj.views) ? obj.views : []
  const out = new Map<string, StageViewShot[]>()
  const usedLines = new Set<string>()
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const lineId = textOf(row.id ?? row.lineId ?? row.zeile)
    const line = lines.find((entry) => entry.id === lineId)
    if (!line || usedLines.has(lineId)) continue
    const world = worlds.find((entry) => entry.sceneKey === line.sceneKey)
    if (!world || !world.people.length) continue
    const art = artOf(row.art ?? row.kind)
    const camera = textOf(row.camera ?? row.kamera)
    if (!art || camera.length < 20) continue
    const named = Array.isArray(row.personen) ? row.personen : Array.isArray(row.people) ? row.people : []
    const people: string[] = []
    for (const value of named) {
      const hit = world.people.find((name) => sameFigureName(name, textOf(value)))
      if (hit && !people.includes(hit)) people.push(hit)
    }
    if (!people.length) continue
    const have = out.get(line.sceneKey) ?? []
    if (have.length >= perScene) continue
    const label = textOf(row.label).slice(0, 80) || defaultLabel(art, people)
    have.push({ id: viewId(lineId), lineId, art, people, label, camera: camera.slice(0, 800) })
    out.set(line.sceneKey, have)
    usedLines.add(lineId)
  }
  return out
}

function defaultLabel(art: ViewArt, people: string[]): string {
  const who = people.join(' und ')
  if (art === 'schulter') return `Über die Schulter: ${who}`
  if (art === 'gegenschuss') return `Gegenschuss: ${who}`
  if (art === 'haende') return `Hände: ${who}`
  if (art === 'ding') return `Das Ding gross: ${who}`
  if (art === 'hinten') return `Von hinten: ${who}`
  return `Von oben: ${who}`
}

/**
 * Höchstens so viele Bild-Marken pro Szene werden zu Blickwinkeln (die erste ist das Grundbild).
 * Die Marken sind der Plan der Autorin: lieber alle malen als still welche weglassen.
 */
export const SCRIPT_VIEWS_PER_SCENE = 12

type MarkerLine = { id: string; newPicture?: boolean; cueImage?: string }

function wordsOf(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}]+/u).filter(Boolean)
}

function markerArt(desc: string, people: string[]): ViewArt {
  const t = desc.toLowerCase()
  const words = wordsOf(desc)
  if (t.includes('von hinten')) return 'hinten'
  if (t.includes('von oben')) return 'oben'
  if (words.some((w) => w === 'hand' || w === 'hände' || w === 'finger')) return 'haende'
  if (!people.length || words.some((w) => w === 'nahaufnahme' || w === 'display' || w === 'bildschirm')) return 'ding'
  return 'schulter'
}

function markerPeople(desc: string, world: ShotWorld): string[] {
  const t = desc.toLowerCase()
  const words = wordsOf(desc)
  if (/die (drei|beiden)|zu (dritt|zweit)/.test(t) || words.includes('alle') || words.includes('beide')) {
    return [...world.people]
  }
  // «Jonas», auch «Leylas Schal»; bei «Herr Brunner» genügt «Brunner».
  return world.people.filter((name) => {
    const parts = wordsOf(name).filter((w) => w !== 'herr' && w !== 'frau')
    return parts.some((part) => words.includes(part) || words.includes(`${part}s`))
  })
}

/**
 * Bild-Marken aus dem eingefügten Drehbuch ([Bild …]) als Blickwinkel, ohne KI.
 * Die erste Marke einer Szene ist das Grundbild, jede weitere ein Blickwinkel,
 * der ab ihrer Zeile gilt, bis die nächste Marke kommt.
 */
export function viewsFromScriptMarkers(
  dialogLines: MarkerLine[],
  lines: ShotLineInfo[],
  worlds: ShotWorld[],
  perScene = SCRIPT_VIEWS_PER_SCENE,
): Map<string, StageViewShot[]> {
  const byId = new Map(dialogLines.map((line) => [line.id, line]))
  const out = new Map<string, StageViewShot[]>()
  const seenScene = new Set<string>()
  for (const line of lines) {
    const source = byId.get(line.id)
    if (!source?.newPicture) continue
    if (!seenScene.has(line.sceneKey)) {
      seenScene.add(line.sceneKey)
      continue
    }
    const world = worlds.find((entry) => entry.sceneKey === line.sceneKey)
    if (!world) continue
    const have = out.get(line.sceneKey) ?? []
    if (have.length >= perScene) continue
    const desc = (source.cueImage ?? '').trim()
    const people = markerPeople(desc, world)
    const art = markerArt(desc, people)
    const label = (desc || defaultLabel(art, people)).slice(0, 80)
    const camera = desc
      ? `Picture described in the script (German): "${desc.slice(0, 600)}". Paint exactly this moment and framing.`
      : `New camera position on ${people.join(' and ') || 'the scene'}.`
    have.push({ id: viewId(line.id), lineId: line.id, art, people, label, camera, hold: true })
    out.set(line.sceneKey, have)
  }
  return out
}

/** Gemalter Blickwinkel aus einer Bild-Marke, der für diese Zeile noch gilt. */
export function heldViewForLine(
  holder: Pick<FilmStoryboardPanel, 'stageViewShots'> | undefined,
  orderedLineIds: string[],
  lineId: string,
): StageViewShot | undefined {
  const at = orderedLineIds.indexOf(lineId)
  if (at < 0) return undefined
  let best: StageViewShot | undefined
  let bestAt = -1
  for (const view of viewShotsOf(holder)) {
    if (!view.hold) continue
    const from = orderedLineIds.indexOf(view.lineId)
    if (from < 0 || from > at || from < bestAt) continue
    // Zwei Marken an derselben Zeile: die mit Bild gilt.
    if (from === bestAt && !(view.url?.trim() && !best?.url?.trim())) continue
    best = view
    bestAt = from
  }
  return best
}

/** Neuer Plan für eine Szene: gemalte Bilder bleiben, wenn ihre Zeile noch da ist. */
export function mergeViewShots(
  previous: StageViewShot[] | undefined,
  planned: StageViewShot[],
  lineIds: string[],
  perScene = VIEWS_PER_SCENE,
): StageViewShot[] {
  const kept = (previous ?? []).filter((view) => (view.url?.trim() || view.stop) && lineIds.includes(view.lineId))
  const out = [...kept]
  for (const view of planned) {
    if (out.length >= perScene) break
    if (out.some((have) => have.lineId === view.lineId)) continue
    out.push(view)
  }
  return out
}

export function isViewShot(value: unknown): value is StageViewShot {
  if (!value || typeof value !== 'object') return false
  const row = value as StageViewShot
  return Boolean(textOf(row.id) && textOf(row.lineId) && artOf(row.art) && Array.isArray(row.people))
}

export function viewShotsOf(holder: Pick<FilmStoryboardPanel, 'stageViewShots'> | undefined): StageViewShot[] {
  return (holder?.stageViewShots ?? []).filter(isViewShot)
}

/** Fertiges Bild für diese Zeile, sonst leer. */
export function viewUrlForLine(
  holder: Pick<FilmStoryboardPanel, 'stageViewShots'> | undefined,
  lineId: string,
): string {
  return viewShotsOf(holder).find((view) => view.lineId === lineId && view.url?.trim())?.url?.trim() ?? ''
}

/** Geplant, noch nicht gemalt und nicht zweimal abgelehnt. */
export function openViewShots(holder: Pick<FilmStoryboardPanel, 'stageViewShots'> | undefined): StageViewShot[] {
  return viewShotsOf(holder).filter((view) => !view.url?.trim() && !view.failed && !view.stop)
}

export function writeViewShot(
  shots: StageViewShot[] | undefined,
  id: string,
  patch: Partial<StageViewShot>,
): StageViewShot[] {
  return (shots ?? []).map((view) => {
    if (view.id !== id) return view
    const next: StageViewShot = { ...view, ...patch }
    // Ein neues Bild ohne Angabe zum alten: dann gibt es nichts mehr zu verwerfen.
    if ('url' in patch && !('previousUrl' in patch)) delete next.previousUrl
    if (!next.url) delete next.url
    if (!next.failed) delete next.failed
    if (!next.previousUrl) delete next.previousUrl
    return next
  })
}

export const VIEW_PAINT_COMMON =
  'Paint ONE new picture for an illustrated story film: the SAME place and the SAME moment as the attached base picture, but seen from a NEW camera position. ' +
  'Keep the drawing style of the base picture exactly (lines, colours, paper texture, light). ' +
  'The people must look exactly like in the base picture and on their figure cards: same faces, hair, age and the same clothes as in the base picture. ' +
  'Keep the same objects, furniture, light, season and weather. Wide 16:9 picture. ' +
  'No text, no letters, no speech bubbles, no panels or frames, no extra people. Only one picture, every person appears only once.'

export function viewPaintPrompt(view: StageViewShot, place: string, story: string): string {
  return [
    VIEW_PAINT_COMMON,
    place ? `Place: ${place}.` : '',
    story ? `What happens in this scene (story language): ${story}` : '',
    view.people.length
      ? `People in this picture: ${view.people.join(', ')}. Nobody else.`
      : 'Close-up of the object. No faces, at most a hand at the edge.',
    `NEW CAMERA: ${view.camera}`,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Antwort der Bildprüfung. Fehlt ein Feld, gilt es als nicht bestanden. */
export function viewCheckHolds(answer: unknown): boolean {
  if (!answer || typeof answer !== 'object') return false
  const row = answer as Record<string, unknown>
  return (
    row.gleicherOrt === true &&
    row.personenPassen === true &&
    row.neuerBlick === true &&
    row.doppelt === false &&
    row.text === false &&
    row.felder === false
  )
}

export const VIEW_CHECK_SYSTEM =
  'Du prüfst ein neu gemaltes Bild für einen Bilderfilm. Das erste Bild ist das Grundbild der Szene, das zweite der neue Blickwinkel. Nur JSON, kein neues Bild.'

export function viewCheckQuestion(view: StageViewShot): string {
  return [
    view.people.length
      ? `Gewünscht: ${view.label}. Zu sehen sein sollen: ${view.people.join(', ')}.`
      : `Gewünscht: ${view.label}. Eine Nahaufnahme eines Dings, Personen höchstens angeschnitten (dann gilt personenPassen als erfüllt).`,
    'Ist es derselbe Ort mit denselben Dingen und demselben Licht? Sehen die Personen aus wie im Grundbild (Gesicht, Haare, Kleidung)?',
    'Ist es wirklich ein anderer Blickwinkel als das Grundbild? Kommt eine Person doppelt vor? Gibt es Schrift oder Sprechblasen? Besteht das Bild aus mehreren Feldern?',
    'Antworte {"gleicherOrt":true,"personenPassen":true,"neuerBlick":true,"doppelt":false,"text":false,"felder":false}. Setze die Werte so, wie es wirklich ist.',
  ].join(' ')
}
