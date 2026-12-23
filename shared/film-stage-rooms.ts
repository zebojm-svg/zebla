/**
 * Stil der Geschichte und ein leeres Bild pro Ort.
 * Das leere Bild ist der Hintergrund der Bühne. Keine Personen darin.
 */

import { isStockPlaceHint, withoutStockPlaceHint } from './film-place.js'
import {
  placeTextOf,
  resolveStagePlace,
  stagePlaceOf,
  type StagePlaceRef,
} from './film-stage-places.js'

export { placeTextOf, stagePlaceOf }

export type StageRoomPlate = {
  key: string
  label: string
  imageUrl: string
  /** Erstes übernommenes schönes Bild dieses Orts. Der leere Raum bleibt der Hintergrund. */
  stammUrl?: string
}

export type StagePlace = {
  key: string
  label: string
  description: string
  panelIds: string[]
}

export const EMPTY_ROOM_BRIEF =
  'Draw one empty place as a finished illustration — a room or an outdoor place. No people, no faces, no bodies, no characters. Indoors: furniture and small details of this one place only. Outdoors: landscape, benches, trees and the ground, not indoor furniture. Do not add a second place. No text, no speech bubbles, no logos.'

export function stagePlacesFromPanels(
  panels: Array<{ id: string; settingHint?: string; background?: { hint?: string } }>,
): StagePlace[] {
  const groups = new Map<string, StagePlace>()
  for (const panel of panels) {
    const text = placeTextOf(panel)
    const place = stagePlaceOf(text)
    const existing = groups.get(place.key)
    if (!existing) {
      groups.set(place.key, {
        key: place.key,
        label: place.label,
        description: withoutStockPlaceHint(text),
        panelIds: [panel.id],
      })
      continue
    }
    existing.panelIds.push(panel.id)
    if (!existing.description && text) existing.description = withoutStockPlaceHint(text)
  }
  return [...groups.values()]
}

const NIGHT_WORD = /\b(nachts|nacht|mitternacht|mondschein|sternenhimmel)\b/iu
const DAY_WORD = /\b(tagsüber|tageslicht|vormittag|mittag|nachmittag|morgens|sonnig)\b/iu
const OUTDOOR_WORD =
  /\b(garten|park|schulhof|hof|stra[sß]e|wald|wiese|spielplatz|draussen|draußen)\b|\bweg\b/iu

function mentionsNight(text: string): boolean {
  return NIGHT_WORD.test(text)
}

function mentionsDay(text: string): boolean {
  return DAY_WORD.test(text)
}

/** Nacht nur, wenn die Geschichte Nacht sagt und nicht Tag. Sonst Tag. */
export function storyIsNight(placeText: string, storyText = ''): boolean {
  if (mentionsNight(placeText) && !mentionsDay(placeText)) return true
  if (mentionsDay(placeText) || mentionsNight(placeText)) return false
  return mentionsNight(storyText) && !mentionsDay(storyText)
}

/** Tageszeit ausdrücklich. Ohne Angabe: Tag. Draussen: daylight. */
export function placeTimeLine(label: string, placeText: string, storyText = ''): string {
  const outdoors = OUTDOOR_WORD.test(`${label} ${placeText}`)
  if (storyIsNight(placeText, storyText)) {
    return outdoors
      ? 'Time of day: night, as the story says. Outdoors at night.'
      : 'Time of day: night, as the story says.'
  }
  const outside = outdoors
    ? 'Outdoors: daylight, bright sky.'
    : 'If this place is outdoors: daylight, bright sky. Indoors: daylight through the windows.'
  return `Time of day: daytime. ${outside} No night, no street lamps, no string lights. This wins over any lamp in the drawing style.`
}

export function emptyRoomPrompt(input: {
  styleSentence?: string
  label: string
  description?: string
  storyText?: string
  /** Was die Autorin selbst geschrieben hat. Dort steht, wo die Szenen spielen. */
  storyBrief?: string
  imageDirection?: string
}): string {
  const lines = [EMPTY_ROOM_BRIEF]
  const style = input.styleSentence?.trim() ?? ''
  if (style) lines.push('', `Drawing style: ${style}`)
  const label = withoutStockPlaceHint(input.label)
  const description = withoutStockPlaceHint(input.description ?? '')
  const place = [label, description].filter((part) => part && !isStockPlaceHint(part)).join('. ')
  if (place) lines.push('', `Place: ${place}`)
  const brief = input.storyBrief?.trim() ?? ''
  if (brief) {
    lines.push(
      '',
      `The author's own story. It says where each scene happens. Draw only the place of the scene named above (outdoors if the story is outdoors there, e.g. a street or a market): ${brief}`,
    )
  }
  const direction = input.imageDirection?.trim() ?? ''
  if (direction) lines.push('', `Look of the places in this story: ${direction}`)
  lines.push('', placeTimeLine(label, description, input.storyText ?? ''))
  return lines.join('\n')
}

export function roomPlateFor(
  rooms: StageRoomPlate[] | null | undefined,
  key: string,
): StageRoomPlate | undefined {
  return (rooms ?? []).find((room) => room.key === key && room.imageUrl.trim())
}

export function upsertRoomPlate(rooms: StageRoomPlate[] | null | undefined, plate: StageRoomPlate): StageRoomPlate[] {
  const prev = (rooms ?? []).find((room) => room.key === plate.key)
  const next = (rooms ?? []).filter((room) => room.key !== plate.key)
  const stammUrl = plate.stammUrl?.trim() || prev?.stammUrl?.trim() || ''
  next.push({
    key: plate.key,
    label: plate.label,
    imageUrl: plate.imageUrl.trim(),
    ...(stammUrl ? { stammUrl } : {}),
  })
  return next
}

/** Das erste schöne Bild bleibt. Ein späteres Übernehmen ersetzt es nicht. */
export function rememberRoomStamm(
  rooms: StageRoomPlate[] | null | undefined,
  place: { key: string; label: string },
  stammUrl: string,
): StageRoomPlate[] {
  const url = stammUrl.trim()
  const list = rooms ?? []
  if (!url) return list
  const existing = list.find((room) => room.key === place.key)
  if (existing?.stammUrl?.trim()) return list
  const next = list.filter((room) => room.key !== place.key)
  next.push({
    key: place.key,
    label: existing?.label || place.label,
    imageUrl: existing?.imageUrl ?? '',
    stammUrl: url,
  })
  return next
}

/** «Als Stammbild nehmen»: dieses übernommene Bild wird das Stammbild, auch wenn schon eines da ist. */
export function replaceRoomStamm(
  rooms: StageRoomPlate[] | null | undefined,
  place: { key: string; label: string },
  stammUrl: string,
): StageRoomPlate[] {
  const url = stammUrl.trim()
  const list = rooms ?? []
  if (!url) return list
  const existing = list.find((room) => room.key === place.key)
  const next = list.filter((room) => room.key !== place.key)
  next.push({
    key: place.key,
    label: existing?.label || place.label,
    imageUrl: existing?.imageUrl ?? '',
    stammUrl: url,
  })
  return next
}

/** «Stammbild entfernen». Der leere Raum bleibt der Hintergrund. */
export function clearRoomStamm(rooms: StageRoomPlate[] | null | undefined, key: string): StageRoomPlate[] {
  return (rooms ?? []).flatMap((room) => {
    if (room.key !== key || !room.stammUrl?.trim()) return [room]
    if (!room.imageUrl.trim()) return []
    return [{ key: room.key, label: room.label, imageUrl: room.imageUrl }]
  })
}

export function roomStammUrl(rooms: StageRoomPlate[] | null | undefined, key: string): string {
  return (rooms ?? []).find((room) => room.key === key)?.stammUrl?.trim() ?? ''
}

/** Stammbild, sonst das leere Bild dieses Ortes. Ohne beides ist der Ort nicht gezeichnet. */
export function drawnRoomRef(
  rooms: StageRoomPlate[] | null | undefined,
  key: string,
): { url: string; isStamm: boolean } {
  const stamm = roomStammUrl(rooms, key)
  if (stamm) return { url: stamm, isStamm: true }
  const plate = roomPlateFor(rooms, key)?.imageUrl.trim() ?? ''
  return { url: plate, isStamm: false }
}

export function stageRoomFor(
  rooms: StageRoomPlate[] | null | undefined,
  key: string,
): StageRoomPlate | undefined {
  return (rooms ?? []).find((room) => room.key === key)
}

type PanelWithPlace = {
  id: string
  stagePlaceKey?: string
  settingHint?: string
  background: { hint: string; imageUrl?: string; match: 'reuse' | 'transform' | 'missing'; matchNoteDe: string; libraryAssetId?: string }
}

/** Dieser Ort, und sein leeres Bild als Hintergrund. Figuren bleiben. */
export function panelWithPlace<T extends PanelWithPlace>(
  panel: T,
  place: StagePlaceRef,
  rooms: StageRoomPlate[] | null | undefined,
): T {
  const url = roomPlateFor(rooms, place.key)?.imageUrl.trim() ?? ''
  const rest = { ...panel.background }
  delete rest.imageUrl
  delete rest.libraryAssetId
  return {
    ...panel,
    stagePlaceKey: place.key,
    settingHint: place.label,
    background: url
      ? { ...rest, hint: place.label, imageUrl: url, match: 'reuse', matchNoteDe: 'Leeres Bild dieses Ortes.' }
      : { ...rest, hint: place.label, match: 'missing', matchNoteDe: 'Noch kein leeres Bild für diesen Ort.' },
  }
}

/** Hintergrund nur bei den Bildern dieses Ortes. Der Rest des Bildes bleibt. */
export function panelsWithRoomPlates<T extends PanelWithPlace>(
  panels: T[],
  rooms: StageRoomPlate[] | null | undefined,
  places?: StagePlaceRef[],
): T[] {
  if (!rooms?.length) return panels
  return panels.map((panel) => {
    const key = places?.length
      ? resolveStagePlace(panel, places).key
      : panel.stagePlaceKey?.trim() || stagePlaceOf(placeTextOf(panel)).key
    const plate = roomPlateFor(rooms, key)
    const url = plate?.imageUrl.trim()
    if (!url || panel.background.imageUrl === url) return panel
    return {
      ...panel,
      background: {
        ...panel.background,
        imageUrl: url,
        match: 'reuse',
        matchNoteDe: 'Leeres Bild dieses Ortes.',
      },
    }
  })
}

/** Gleicher Ort ohne Tageszeit: «Küche bei Leyla, Abend» → «küche bei leyla». */
export function roomBaseName(label: string): string {
  return label.split(',')[0].replace(/\s+/g, ' ').trim().toLowerCase()
}

/**
 * Neue Folge: Szenen an einem Ort, den die Serie schon gezeichnet hat, bekommen diesen Raum.
 * Die übrigen Räume bleiben für spätere Folgen.
 */
export function roomsForPlaces(
  rooms: StageRoomPlate[] | null | undefined,
  places: { key: string; label: string }[],
): StageRoomPlate[] {
  const next = [...(rooms ?? [])]
  for (const place of places) {
    if (next.some((room) => room.key === place.key)) continue
    const name = roomBaseName(place.label)
    if (!name) continue
    const match =
      next.find((room) => roomBaseName(room.label) === name) ??
      next.find((room) => {
        const have = roomBaseName(room.label)
        return have.length > 3 && (name.startsWith(have) || have.startsWith(name))
      })
    if (!match?.imageUrl?.trim()) continue
    next.push({
      key: place.key,
      label: place.label,
      imageUrl: match.imageUrl,
      ...(match.stammUrl?.trim() ? { stammUrl: match.stammUrl } : {}),
    })
  }
  return next
}
