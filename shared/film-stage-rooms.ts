/**
 * Stil der Geschichte und ein leeres Bild pro Ort.
 * Das leere Bild ist der Hintergrund der Bühne. Keine Personen darin.
 */

import { inferFilmPlaceKey, placeLabelDe } from './film-place.js'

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
  'Draw one empty room as a finished illustration. No people, no faces, no bodies, no characters. Furniture and small details of this one place only. Do not add a second room. No text, no speech bubbles, no logos.'

const HINT_MAX = 80

function hintSlug(hint: string): string {
  return (
    hint
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'ort'
  )
}

export function placeTextOf(panel: { settingHint?: string; background?: { hint?: string } }): string {
  return (panel.settingHint || panel.background?.hint || '').trim()
}

/** Gleicher Ort bleibt zusammen (Küche mit Küche). Ein freier Satz bleibt sein eigener Ort. */
export function stagePlaceOf(text: string): { key: string; label: string } {
  const hint = text.trim()
  const inferred = inferFilmPlaceKey(hint)
  if (hint && inferred !== 'other') {
    return { key: inferred, label: placeLabelDe(inferred) }
  }
  const short = hint.replace(/\s+/g, ' ').slice(0, HINT_MAX)
  return { key: `hint:${hintSlug(short)}`, label: short || 'Ort' }
}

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
        description: text,
        panelIds: [panel.id],
      })
      continue
    }
    existing.panelIds.push(panel.id)
    if (!existing.description && text) existing.description = text
  }
  return [...groups.values()]
}

export function emptyRoomPrompt(input: { styleSentence?: string; label: string; description?: string }): string {
  const lines = [EMPTY_ROOM_BRIEF]
  const style = input.styleSentence?.trim() ?? ''
  if (style) lines.push('', `Drawing style: ${style}`)
  const place = [input.label.trim(), input.description?.trim() ?? ''].filter(Boolean).join('. ')
  if (place) lines.push('', `Place: ${place}`)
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

export function stageRoomFor(
  rooms: StageRoomPlate[] | null | undefined,
  key: string,
): StageRoomPlate | undefined {
  return (rooms ?? []).find((room) => room.key === key)
}

type PanelWithPlace = {
  id: string
  settingHint?: string
  background: { hint: string; imageUrl?: string; match: 'reuse' | 'transform' | 'missing'; matchNoteDe: string; libraryAssetId?: string }
}

/** Hintergrund nur bei den Bildern dieses Ortes. Der Rest des Bildes bleibt. */
export function panelsWithRoomPlates<T extends PanelWithPlace>(
  panels: T[],
  rooms: StageRoomPlate[] | null | undefined,
): T[] {
  if (!rooms?.length) return panels
  return panels.map((panel) => {
    const plate = roomPlateFor(rooms, stagePlaceOf(placeTextOf(panel)).key)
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
