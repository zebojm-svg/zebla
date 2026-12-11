/**
 * Orte der Bühne kommen aus der Geschichte.
 * Ein Abschnitt ist ein Ort. Keine feste Liste wie Küche oder Wohnzimmer.
 */

import { lineStoryText } from './film-dialog-native.js'
import { isStockPlaceHint } from './film-place.js'
import { inferDialogLineKind, type Dialog, type DialogSection } from './types.js'

export type StagePlaceRef = { key: string; label: string }

export type PlaceProposal = { name: string; sectionIds: string[] }

const GENERIC_TITLE = /^(szene|abschnitt|teil|scene|kapitel)\s*(\d+|[ivx]+)?\.?$/i

export function clipPlaceLabel(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim()
  const sentence = one.split(/(?<=[.!?])\s/)[0] ?? one
  return sentence.replace(/[.!?]+$/, '').trim().slice(0, 80) || 'Ort'
}

function placeSlug(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/ä/g, 'ae')
      .replace(/ö/g, 'oe')
      .replace(/ü/g, 'ue')
      .replace(/ß/g, 'ss')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'ort'
  )
}

export function placeTextOf(panel: { settingHint?: string; background?: { hint?: string } }): string {
  return (panel.settingHint || panel.background?.hint || '').trim()
}

/** Gleicher Wortlaut bleibt ein Ort. Ein Platzhalter-Satz ist kein Ort. */
export function stagePlaceOf(text: string): StagePlaceRef {
  if (!text.trim() || isStockPlaceHint(text)) return { key: 'ort:leer', label: 'Ort' }
  const label = clipPlaceLabel(text)
  if (isStockPlaceHint(label)) return { key: 'ort:leer', label: 'Ort' }
  return { key: `ort:${placeSlug(label)}`, label }
}

function placeLabelReadable(place: StagePlaceRef, sections: DialogSection[]): string {
  if (!isStockPlaceHint(place.label)) return place.label
  if (place.key.startsWith('sec:')) {
    const section = sections.find((item) => item.id === place.key.slice(4))
    if (section) {
      const label = placeNameFromSection(section)
      if (!isStockPlaceHint(label)) return label
    }
  }
  return 'Ort'
}

/** Titel, wenn er einen Ort nennt. Sonst der Erzählersatz. */
export function placeNameFromSection(
  section: Pick<DialogSection, 'title' | 'lines'>,
): string {
  const title = section.title.replace(/\s+/g, ' ').trim()
  if (title && !GENERIC_TITLE.test(title) && !/^\d+$/.test(title)) return clipPlaceLabel(title)
  const narrative = section.lines.find((line) => {
    const kind = inferDialogLineKind(line)
    return kind === 'narrator' || kind === 'action'
  })
  const told = narrative ? lineStoryText(narrative) : ''
  if (told.trim()) return clipPlaceLabel(told)
  const any = section.lines.map((line) => lineStoryText(line)).find((line) => line.trim())
  return clipPlaceLabel(any || title || 'Ort')
}

export function placesFromSections(sections: DialogSection[]): StagePlaceRef[] {
  return sections.map((section) => ({
    key: `sec:${section.id}`,
    label: placeNameFromSection(section),
  }))
}

export function normalizePlaceList(
  raw: Array<{ key?: string; label?: string }> | null | undefined,
): StagePlaceRef[] {
  const out: StagePlaceRef[] = []
  const seen = new Set<string>()
  for (const item of raw ?? []) {
    const key = typeof item?.key === 'string' ? item.key.trim().slice(0, 80) : ''
    const label = typeof item?.label === 'string' ? clipPlaceLabel(item.label) : ''
    if (!key || !label || seen.has(key) || /[\n\r]/.test(key)) continue
    seen.add(key)
    out.push({ key, label })
  }
  return out.slice(0, 40)
}

/** Gespeicherte Orte, sonst ein Ort je Abschnitt. Platzhalter werden zum Abschnitt. */
export function stageCatalog(
  dialog: Pick<Dialog, 'stagePlaces' | 'sections'>,
): StagePlaceRef[] {
  const sections = dialog.sections ?? []
  const saved = normalizePlaceList(dialog.stagePlaces)
  const list = saved.length ? saved : placesFromSections(sections)
  return list.map((place) => ({ ...place, label: placeLabelReadable(place, sections) }))
}

export function resolveStagePlace(
  panel: {
    stagePlaceKey?: string
    settingHint?: string
    background?: { hint?: string }
    sectionId?: string
  },
  places: StagePlaceRef[],
): StagePlaceRef {
  const sectionPlace = panel.sectionId
    ? places.find((place) => place.key === `sec:${panel.sectionId}`)
    : undefined
  const fromSection =
    sectionPlace && !isStockPlaceHint(sectionPlace.label) ? sectionPlace : undefined
  const key = panel.stagePlaceKey?.trim()
  if (key) {
    const found = places.find((place) => place.key === key)
    if (found && !isStockPlaceHint(found.label)) return found
    const label = clipPlaceLabel(placeTextOf(panel) || 'Ort')
    if (!isStockPlaceHint(label) && label !== 'Ort') return { key, label }
    if (fromSection) return fromSection
    return { key, label: 'Ort' }
  }
  const text = placeTextOf(panel)
  if (!isStockPlaceHint(text)) {
    const byLabel = places.find((place) => place.label === text)
    if (byLabel) return byLabel
    if (text.trim()) return stagePlaceOf(text)
  }
  if (fromSection) return fromSection
  return { key: 'ort:leer', label: 'Ort' }
}

export const STAGE_PLACE_MISSING = 'Für dieses Bild ist kein Ort gezeichnet.'

type PlacePanel = {
  stagePlaceKey?: string
  settingHint?: string
  background?: { hint?: string }
  sectionId?: string
}

function listedPlace(places: StagePlaceRef[], key: string): StagePlaceRef | undefined {
  const found = places.find((place) => place.key === key)
  if (!found || isStockPlaceHint(found.label) || found.label === 'Ort') return undefined
  return found
}

/** Ein Ort für Bühne, Auswahl und Verschönern. Gespeichert, sonst der Plan. */
export function stagePlaceForPanel(
  panel: PlacePanel,
  places: StagePlaceRef[],
  planKey?: string,
): StagePlaceRef {
  const stored = listedPlace(places, panel.stagePlaceKey?.trim() ?? '')
  if (stored) return stored
  const planned = listedPlace(places, planKey?.trim() ?? '')
  if (planned) return planned
  const resolved = resolveStagePlace(panel, places)
  return listedPlace(places, resolved.key) ?? resolved
}

/** Was die Auswahl «Ort» zeigt. Dieselbe Regel wie die Bühne und das Verschönern. */
export function shownPlaceKey(panel: PlacePanel, places: StagePlaceRef[], planKey?: string): string {
  const place = stagePlaceForPanel(panel, places, planKey)
  return listedPlace(places, place.key) ? place.key : ''
}

/** Vorschlag prüfen. Jeder Abschnitt bleibt drin. Nichts wird gespeichert. */
export function normalizeProposal(
  raw: Array<{ name?: unknown; sectionIds?: unknown }> | undefined,
  sections: DialogSection[],
): PlaceProposal[] {
  const known = new Set(sections.map((section) => section.id))
  const used = new Set<string>()
  const out: PlaceProposal[] = []
  for (const item of raw ?? []) {
    const rawName = typeof item?.name === 'string' ? clipPlaceLabel(item.name) : ''
    const name = rawName && !isStockPlaceHint(rawName) ? rawName : ''
    const ids = Array.isArray(item?.sectionIds)
      ? item.sectionIds.filter(
          (id): id is string => typeof id === 'string' && known.has(id) && !used.has(id),
        )
      : []
    if (!name || !ids.length) continue
    for (const id of ids) used.add(id)
    out.push({ name, sectionIds: ids })
  }
  for (const section of sections) {
    if (used.has(section.id)) continue
    out.push({ name: placeNameFromSection(section), sectionIds: [section.id] })
  }
  return out
}

export function placesFromProposal(proposal: PlaceProposal[]): StagePlaceRef[] {
  return proposal.map((item) => ({
    key: `sec:${item.sectionIds[0]}`,
    label: clipPlaceLabel(item.name),
  }))
}

export function newPlaceKey(label: string, taken: string[]): string {
  const base = `neu:${placeSlug(clipPlaceLabel(label))}`
  if (!taken.includes(base)) return base
  let n = 2
  while (taken.includes(`${base}-${n}`)) n += 1
  return `${base}-${n}`
}
