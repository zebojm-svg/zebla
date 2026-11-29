/**
 * Konfig: aktive Katalog-Referenzen, eindeutige Anhang-Labels (kein «Bild 1» neben Szenenbildern).
 */

import { namesMatch, type CatalogCast } from './catalog-cast.js'
import type { FilmContinuity, FilmContinuityPerson, FilmContinuityPlace } from './film-continuity.js'
import type { KonfigAttachment } from './film-konfig.js'
import { portraitFor } from './film-portrait-plate.js'
import { roomPlateFor } from './film-room-plate.js'
import type { StoryLibraryAsset } from './story-types.js'

export interface FilmKonfigActiveRefs {
  /** Klein geschriebener Personenname → Katalog-Asset-ID. */
  personAssetId: Record<string, string>
  /** Klein geschriebener Ortsname → Katalog-Asset-ID. */
  placeAssetId: Record<string, string>
  /** Auswahl im Katalog ausblenden (optional). */
  hiddenAssetIds?: string[]
}

export interface FilmKonfigRegiebuchSyncProposal {
  at: string
  people: Array<{ name: string; lookDe: string; lookEn: string; conflictDe?: string }>
  places: Array<{ name: string; lookDe: string; lookEn: string; conflictDe?: string }>
  noteDe?: string
}

export function emptyActiveRefs(): FilmKonfigActiveRefs {
  return { personAssetId: {}, placeAssetId: {} }
}

export function normalizeActiveRefs(state: { activeRefs?: FilmKonfigActiveRefs } | undefined): FilmKonfigActiveRefs {
  const raw = state?.activeRefs
  if (!raw) return emptyActiveRefs()
  return {
    personAssetId: { ...(raw.personAssetId ?? {}) },
    placeAssetId: { ...(raw.placeAssetId ?? {}) },
    ...(raw.hiddenAssetIds?.length ? { hiddenAssetIds: [...raw.hiddenAssetIds] } : {}),
  }
}

export const KONFIG_MALER_IMAGE_DE = 'Malerbild'
export const KONFIG_SCENE_STILL_LABEL = 'Szenenbild'

export function konfigAttachRefCode(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26))
  return `Ref-${letter}`
}

export function konfigAttachUiLabel(attach: KonfigAttachment, index: number): string {
  if (attach.slot === 'place') {
    const who = attach.slotName?.trim()
    return who ? `Anlage Raum (${who})` : 'Anlage Raum'
  }
  if (attach.slot === 'person') {
    const who = attach.slotName?.trim() || attach.labelDe.trim()
    return who ? `Anlage ${who}` : konfigAttachRefCode(index)
  }
  return `${konfigAttachRefCode(index)}: ${attach.labelDe}`
}

export function formatKonfigAttachSummaryDe(
  attachments: KonfigAttachment[],
  opts?: { hasMalerImage?: boolean },
): string {
  if (!attachments.length && !opts?.hasMalerImage) return ''
  const parts: string[] = []
  if (opts?.hasMalerImage) parts.push(`${KONFIG_MALER_IMAGE_DE} = letztes Ergebnis vom Maler`)
  attachments.forEach((a, i) => {
    parts.push(`${konfigAttachRefCode(i)} (${konfigAttachUiLabel(a, i)}): ${a.labelDe}`)
  })
  return parts.join(' · ')
}

export function formatKonfigAttachLineForRegie(
  attachments: KonfigAttachment[],
  hasMalerImage: boolean,
): string {
  if (!attachments.length && !hasMalerImage) return 'keine'
  const bits: string[] = []
  if (hasMalerImage) bits.push(`${KONFIG_MALER_IMAGE_DE} (zuletzt gemalt)`)
  attachments.forEach((a, i) => {
    bits.push(`${konfigAttachRefCode(i)} ${konfigAttachUiLabel(a, i)}`)
  })
  return bits.join('; ')
}

function normKey(name: string): string {
  return name.trim().toLowerCase()
}

export function activeAssetIdForPerson(active: FilmKonfigActiveRefs, name: string): string | undefined {
  return active.personAssetId[normKey(name)]
}

export function activeAssetIdForPlace(active: FilmKonfigActiveRefs, name: string): string | undefined {
  return active.placeAssetId[normKey(name)]
}

export function libraryAssetById(
  library: Array<Pick<StoryLibraryAsset, 'id' | 'name' | 'imageUrl' | 'description' | 'type'>>,
  id: string | undefined,
): StoryLibraryAsset | undefined {
  if (!id) return undefined
  return library.find((a) => a.id === id) as StoryLibraryAsset | undefined
}

export function assetsForRegiebuchName(
  library: StoryLibraryAsset[],
  type: 'character' | 'environment',
  name: string,
  hidden: Set<string>,
): StoryLibraryAsset[] {
  const want = normKey(name)
  return library.filter((a) => {
    if (a.type !== type || !a.imageUrl?.startsWith('http')) return false
    if (hidden.has(a.id)) return false
    if ((a.tags ?? []).includes('stammbild:verworfen')) return false
    return namesMatch(a.name || '', name) || normKey(a.name || '').includes(want) || want.includes(normKey(a.name || ''))
  })
}

/** Englischer Maler-Text: aktive Referenz schlägt Regiebuch, bis «Ins Regiebuch übernehmen». */
export function konfigEffectiveLookEnPerson(
  person: FilmContinuityPerson,
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  bundlePaintEn?: string,
): string {
  const stamp = portraitFor(continuity?.portraitStamps, person.name)
  const pickId = activeAssetIdForPerson(active, person.name) || stamp?.assetId
  const asset = libraryAssetById(library, pickId)
  if (bundlePaintEn?.trim()) return bundlePaintEn.trim()
  if (asset?.description?.trim()) return asset.description.trim()
  if (stamp?.hintDe?.trim()) return stamp.hintDe
  return person.lookEn
}

export function konfigEffectiveLookEnPlace(
  place: FilmContinuityPlace,
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  bundlePaintEn?: string,
  lookDePending?: string,
): string {
  if (bundlePaintEn?.trim()) return bundlePaintEn.trim()
  const plate = roomPlateFor(continuity?.plates, place.name)
  const pickId = activeAssetIdForPlace(active, place.name) || plate?.assetId
  const asset = libraryAssetById(library, pickId)
  if (lookDePending?.trim()) {
    return lookDePending.trim()
  }
  if (asset?.description?.trim()) return asset.description.trim()
  if (plate?.hintDe?.trim()) return plate.hintDe
  return place.lookEn
}

export type RegiebuchStaleHint = {
  bannerDe: string
  syncSnippetDe: string
}

/** Kurzer Hinweis, wenn Katalog/Raumbild und Regiebuch auseinanderlaufen. */
export function regiebuchStaleFromActiveRefs(
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  bundles: Record<string, { kind?: string; target?: string; lookDePending?: string }> | undefined,
): RegiebuchStaleHint | undefined {
  if (!continuity) return undefined
  const bits: string[] = []
  for (const place of continuity.places) {
    const bundle = Object.values(bundles ?? {}).find(
      (b) => b?.kind === 'place' && b.target && normKey(b.target) === normKey(place.name),
    )
    const pending = bundle?.lookDePending?.trim()
    const plate = roomPlateFor(continuity.plates, place.name)
  const pickId = activeAssetIdForPlace(active, place.name) || plate?.assetId
    const asset = libraryAssetById(library, pickId)
    const visual = pending || asset?.description?.trim() || plate?.hintDe?.trim()
    const book = (place.lookDe || place.lookEn || '').trim()
    if (visual && book && !textsRoughlyMatch(visual, book)) {
      bits.push(`«${place.name}»: Regiebuch sagt noch «${shorten(book)}», aktive Referenz eher «${shorten(visual)}».`)
    }
  }
  if (!bits.length) return undefined
  const syncSnippetDe = bits.map((b) => b.replace(/^«/, '').replace(/»:.*/, '')).join(', ')
  return {
    bannerDe: `Regiebuch noch alt — Vorschlag: ${bits.join(' ')} Mit «Drehbuch an Referenzen anpassen» kann die Regie lookDe vorschlagen; erst nach deinem Ja ins Regiebuch.`,
    syncSnippetDe,
  }
}

function shorten(t: string, max = 72): string {
  const s = t.replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max)}…` : s
}

function textsRoughlyMatch(a: string, b: string): boolean {
  const na = a.toLowerCase().replace(/[^a-zäöüß0-9]+/gi, ' ')
  const nb = b.toLowerCase().replace(/[^a-zäöüß0-9]+/gi, ' ')
  if (na === nb) return true
  const colorA = na.match(/\b(gelb|grün|gruen|blau|rot|beige|weiss|weiß|schwarz|green|yellow|blue|beige)\b/g)
  const colorB = nb.match(/\b(gelb|grün|gruen|blau|rot|beige|weiss|weiß|schwarz|green|yellow|blue|beige)\b/g)
  if (colorA?.length && colorB?.length) {
    const setA = new Set(colorA)
    const setB = new Set(colorB)
    for (const c of setA) if (!setB.has(c)) return false
    for (const c of setB) if (!setA.has(c)) return false
    return true
  }
  return na.includes(nb.slice(0, 24)) || nb.includes(na.slice(0, 24))
}

export function catalogCastFromActiveRefs(
  cast: CatalogCast | null | undefined,
  active: FilmKonfigActiveRefs,
  library: Array<{ id: string; name?: string }>,
): CatalogCast {
  const base = cast ?? { personIds: [], placeIds: [] }
  let personIds = [...base.personIds]
  let placeIds = [...base.placeIds]
  for (const [nameKey, assetId] of Object.entries(active.personAssetId)) {
    const personName = nameKey
    personIds = personIds.filter((id) => {
      const asset = library.find((a) => a.id === id)
      if (!asset) return true
      return !namesMatch(asset.name || '', personName)
    })
    if (!personIds.includes(assetId)) personIds.push(assetId)
  }
  for (const [nameKey, assetId] of Object.entries(active.placeAssetId)) {
    const placeName = nameKey
    placeIds = placeIds.filter((id) => {
      const asset = library.find((a) => a.id === id)
      if (!asset) return true
      return !namesMatch(asset.name || '', placeName)
    })
    if (!placeIds.includes(assetId)) placeIds.push(assetId)
  }
  return { personIds, placeIds }
}