/**
 * Konfig: aktive Katalog-Referenzen, eindeutige Anhang-Labels (kein «Bild 1» neben Szenenbildern).
 */

import { namesMatch, type CatalogCast } from './catalog-cast.js'
import type { FilmContinuity, FilmContinuityPerson, FilmContinuityPlace } from './film-continuity.js'
import { placeLookDeDialogConflicts } from './film-continuity.js'
import type { KonfigAttachment, KonfigSuggestedAttachment } from './film-konfig.js'
import { stillPackNumber } from './film-still-pack.js'
import { portraitFor } from './film-portrait-plate.js'
import { roomPlateFor, roomPlateUseEn } from './film-room-plate.js'
import type { FilmRegiePlanRef } from './film-regie-plan.js'
import type { FilmStoryboard, FilmStoryboardPanel } from './film-storyboard.js'
import type { StoryLibraryAsset } from './story-types.js'
import { inferDialogLineKind, isNarratorName, isStageSpeaker, type Dialog } from './types.js'

/** Katalog-Reihenfolge in Konfig (Mittelspalte) — stabil sortiert, alle Figuren/Räume mit Bild. */
export function konfigCatalogPickAssets(library: StoryLibraryAsset[]): StoryLibraryAsset[] {
  return library
    .filter((a) => a.imageUrl?.startsWith('http') && (a.type === 'character' || a.type === 'environment'))
    .sort((a, b) => (a.name || a.id).localeCompare(b.name || b.id, 'de'))
}

export function konfigCatalogIndexByAssetId(library: StoryLibraryAsset[]): Map<string, number> {
  const list = konfigCatalogPickAssets(library)
  return new Map(list.map((a, i) => [a.id, i + 1]))
}

export function konfigCatalogListLineForRegie(library: StoryLibraryAsset[]): string {
  const list = konfigCatalogPickAssets(library)
  if (!list.length) return '(keine Katalog-Figuren/Räume)'
  return list
    .map((a, i) => {
      const kind = a.type === 'character' ? 'Figur' : 'Raum'
      return `Bild ${i + 1}: «${a.name}» (${kind}, assetId ${a.id})`
    })
    .join('\n')
}

export function konfigCatalogThumbLabel(
  asset: StoryLibraryAsset,
  index: number,
  subtitleDe?: string,
): string {
  return subtitleDe?.trim() ? `${index}. ${asset.name}\n${subtitleDe.trim()}` : `${index}. ${asset.name}`
}

export type KonfigCatalogStillPick = {
  kind: 'still'
  panelId: string
  stillUrl: string
  labelDe: string
  subtitleDe?: string
}

export type KonfigCatalogAssetPick = {
  kind: 'asset'
  asset: StoryLibraryAsset
  catalogNumber: number
  subtitleDe?: string
}

export type KonfigCatalogPickerSection = {
  id: 'active' | 'story' | 'stills' | 'more'
  titleDe: string
  collapsed?: boolean
  items: Array<KonfigCatalogAssetPick | KonfigCatalogStillPick>
}

function collectStoryCatalogAssetIds(
  board: FilmStoryboard | undefined,
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
): Set<string> {
  const ids = new Set<string>()
  const bundles = board?.konfig?.bundles
  if (bundles) {
    for (const bundle of Object.values(bundles)) {
      for (const att of bundle.attachments ?? []) {
        if (att.assetId?.trim()) ids.add(att.assetId.trim())
      }
    }
  }
  for (const stamp of continuity?.portraitStamps ?? []) {
    if (stamp.assetId?.trim()) ids.add(stamp.assetId.trim())
  }
  for (const plate of continuity?.plates ?? []) {
    if (plate.assetId?.trim()) ids.add(plate.assetId.trim())
  }
  for (const id of Object.values(active.personAssetId)) {
    if (id?.trim()) ids.add(id.trim())
  }
  for (const id of Object.values(active.placeAssetId)) {
    if (id?.trim()) ids.add(id.trim())
  }
  return ids
}

function activeCatalogAssetIds(active: FilmKonfigActiveRefs): Set<string> {
  const ids = new Set<string>()
  for (const id of Object.values(active.personAssetId)) {
    if (id?.trim()) ids.add(id.trim())
  }
  for (const id of Object.values(active.placeAssetId)) {
    if (id?.trim()) ids.add(id.trim())
  }
  return ids
}

/** Kurzer Hinweis, wo ein Katalogbild schon vorkam (z. B. «Lena — Szenenbild 4»). */
export function konfigCatalogUsageSubtitleDe(
  assetId: string,
  assetName: string,
  board: FilmStoryboard | undefined,
): string | undefined {
  if (!board?.panels.length) return undefined
  const hits: string[] = []
  for (const panel of board.panels) {
    const num = stillPackNumber(board, panel)
    const key = `panel:${panel.id}`
    const bundle = board.konfig?.bundles[key]
    const att = bundle?.attachments?.find((a) => a.assetId === assetId)
    if (att) {
      const who = att.slotName?.trim() || assetName
      hits.push(`${who} — Szenenbild ${num}`)
      continue
    }
    if (panel.background?.libraryAssetId === assetId) {
      hits.push(`${assetName} — Szenenbild ${num}`)
      continue
    }
    for (const pl of panel.placements) {
      if (pl.libraryAssetId === assetId) {
        const who = pl.name?.trim() || assetName
        hits.push(`${who} — Szenenbild ${num}`)
        break
      }
    }
  }
  if (!hits.length) return undefined
  return hits[0]
}

export function konfigCatalogPickSections(opts: {
  library: StoryLibraryAsset[]
  board?: FilmStoryboard
  continuity?: FilmContinuity
  active: FilmKonfigActiveRefs
  currentPanelId?: string
  hiddenAssetIds?: Set<string>
}): KonfigCatalogPickerSection[] {
  const { library, board, continuity, active, currentPanelId } = opts
  const hidden = opts.hiddenAssetIds ?? new Set<string>()
  const catalogIndex = konfigCatalogIndexByAssetId(library)
  const byId = new Map(library.map((a) => [a.id, a]))
  const activeIds = activeCatalogAssetIds(active)
  const storyIds = collectStoryCatalogAssetIds(board, continuity, active)

  const assetPick = (assetId: string): KonfigCatalogAssetPick | undefined => {
    if (hidden.has(assetId)) return undefined
    const asset = byId.get(assetId)
    if (!asset?.imageUrl?.startsWith('http')) return undefined
    const n = catalogIndex.get(assetId) ?? 0
    if (!n) return undefined
    const subtitleDe = konfigCatalogUsageSubtitleDe(assetId, asset.name, board)
    return { kind: 'asset', asset, catalogNumber: n, ...(subtitleDe ? { subtitleDe } : {}) }
  }

  const activeItems: KonfigCatalogAssetPick[] = []
  for (const id of activeIds) {
    const pick = assetPick(id)
    if (pick) activeItems.push(pick)
  }
  activeItems.sort((a, b) => a.catalogNumber - b.catalogNumber)

  const storyItems: KonfigCatalogAssetPick[] = []
  for (const id of storyIds) {
    if (activeIds.has(id)) continue
    const pick = assetPick(id)
    if (pick) storyItems.push(pick)
  }
  storyItems.sort((a, b) => a.catalogNumber - b.catalogNumber)

  const stillItems: KonfigCatalogStillPick[] = []
  if (board?.panels.length) {
    const ordered = [...board.panels].sort((a, b) => a.panelIndex - b.panelIndex)
    for (const panel of ordered) {
      if (currentPanelId && panel.id === currentPanelId) continue
      const url = panel.stillUrl?.trim()
      if (!url?.startsWith('http')) continue
      const num = stillPackNumber(board, panel)
      stillItems.push({
        kind: 'still',
        panelId: panel.id,
        stillUrl: url,
        labelDe: `${KONFIG_SCENE_STILL_LABEL} ${num}`,
        subtitleDe: panel.caption.trim().slice(0, 48) || undefined,
      })
    }
  }

  const usedInSections = new Set<string>([...activeIds, ...storyIds])
  const moreItems: KonfigCatalogAssetPick[] = []
  for (const asset of konfigCatalogPickAssets(library)) {
    if (usedInSections.has(asset.id) || hidden.has(asset.id)) continue
    const n = catalogIndex.get(asset.id) ?? 0
    if (!n) continue
    moreItems.push({ kind: 'asset', asset, catalogNumber: n })
  }

  const sections: KonfigCatalogPickerSection[] = []
  if (activeItems.length) {
    sections.push({ id: 'active', titleDe: 'Für diese Geschichte (aktiv)', items: activeItems })
  }
  if (storyItems.length) {
    sections.push({ id: 'story', titleDe: 'Schon in diesem Film', items: storyItems })
  }
  if (stillItems.length) {
    sections.push({ id: 'stills', titleDe: 'Frühere Szenenbilder', items: stillItems })
  }
  if (moreItems.length) {
    sections.push({ id: 'more', titleDe: 'Mehr aus Katalog', collapsed: true, items: moreItems })
  }
  return sections
}

export function konfigSuggestionChipLabel(
  s: KonfigSuggestedAttachment,
  catalogIndex: Map<string, number>,
): string {
  const base = konfigSuggestionLabelDe(s)
  const n = s.assetId ? catalogIndex.get(s.assetId) : undefined
  return n ? `Bild ${n} · ${base}` : base
}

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

/** Kurzzeiger im Regiebuch, wenn das Aussehen im Katalog-Bild liegt. */
export const LOOK_DE_REF_POINTER = 'Siehe Referenzbild (aktiver Katalog).'
export const LOOK_EN_REF_POINTER =
  'Match the active catalog reference image exactly; treat any text description as secondary.'

export function minimalLookDePointer(name: string, kind: 'person' | 'place'): string {
  const label = kind === 'person' ? 'Stammbild' : 'Raumbild'
  return `${name}: siehe aktives ${label} im Katalog.`
}

export function isMinimalLookDe(lookDe: string | undefined): boolean {
  if (!lookDe?.trim()) return true
  const t = lookDe.trim().toLowerCase()
  if (t === LOOK_DE_REF_POINTER.toLowerCase()) return true
  if (/^siehe referenzbild/.test(t)) return true
  if (/siehe aktives (stamm|raum)bild/.test(t)) return true
  if (t.length <= 96 && /(aktiver katalog|aktive referenz|referenzbild)/.test(t)) return true
  return false
}

export function storyRolesHaveActiveCatalogRef(
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
): boolean {
  if (!continuity?.people.length && !continuity?.places.length) return false
  for (const person of continuity.people) {
    const pick =
      activeAssetIdForPerson(active, person.name) || portraitFor(continuity.portraitStamps, person.name)?.assetId
    if (!pick) return false
  }
  for (const place of continuity.places) {
    const pick = activeAssetIdForPlace(active, place.name) || roomPlateFor(continuity.plates, place.name)?.assetId
    if (!pick) return false
  }
  return true
}

/** Automatisch «nur Namen + Notizen», wenn alle Aktiven gesetzt sind — oder Jean-Marie schaltet es an. */
export function regiebuchNamesOnlyActive(
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
  explicit?: boolean,
): boolean {
  if (explicit === true) return true
  if (explicit === false) return false
  return storyRolesHaveActiveCatalogRef(continuity, active)
}

export function konfigMalerLeadEnPerson(
  person: FilmContinuityPerson,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
): string {
  const pickId = activeAssetIdForPerson(active, person.name)
  const asset = libraryAssetById(library, pickId)
  const hint = asset?.description?.trim()
  return [
    LOOK_EN_REF_POINTER,
    `Character: ${person.name}.`,
    hint ? `Catalog note (secondary): ${hint}` : '',
    person.lookEn?.trim() && !isMinimalLookDe(person.lookDe) ? `Book note (secondary): ${person.lookEn.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

export function konfigMalerLeadEnPlace(
  place: FilmContinuityPlace,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
): string {
  const pickId = activeAssetIdForPlace(active, place.name)
  const asset = libraryAssetById(library, pickId)
  const hint = asset?.description?.trim()
  return [
    LOOK_EN_REF_POINTER,
    `Place: ${place.name}. Furnished room, NO people.`,
    hint ? `Catalog note (secondary): ${hint}` : '',
    place.lookEn?.trim() && !isMinimalLookDe(place.lookDe) ? `Book note (secondary): ${place.lookEn.trim()}` : '',
  ]
    .filter(Boolean)
    .join(' ')
}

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

/** Englischer Satz pro Anhang — gleiche Reihenfolge wie Fotos beim Maler. */
export function konfigAttachmentUseEn(attach: KonfigAttachment, imageIndex: number): string {
  const who = attach.slotName?.trim() || attach.labelDe.trim()
  if (/\b3d[\s-]*(kamera|bühne|skizze|blockout)/i.test(attach.labelDe)) {
    return (
      `CAMERA BLOCKOUT (attached image ${imageIndex}): Match this exact camera angle and where the desk sits in the room. ` +
      `Desk flush against the back wall unless this sketch shows otherwise. Paint the final story illustration on top — ` +
      `do not move the desk to the center of the room and do not add a second desk.`
    )
  }
  if (attach.slot === 'person') {
    const name = who.replace(/^Anlage\s+/i, '').trim() || who
    return (
      `CHARACTER REFERENCE for ${name} (attached image ${imageIndex}): ` +
      `MUST match face, hair, skin tone, and every clothing piece from this photo. ` +
      `The shot may crop tight (hands, over-shoulder, close-up) — identity and wardrobe ONLY; ` +
      `do NOT paste the full standing front pose into the frame unless the director asks for it.`
    )
  }
  if (attach.slot === 'place') {
    const place =
      who.replace(/^Anlage Raum \(\s*/i, '').replace(/\)\s*$/, '').trim() ||
      attach.slotName?.trim() ||
      who
    return roomPlateUseEn(place)
  }
  return (
    attach.labelDe?.trim() ||
    `Catalog reference ${imageIndex} for this shot — match only what the director instruction names.`
  )
}

export function konfigRegieRefsFromAttachments(attachments: KonfigAttachment[]): FilmRegiePlanRef[] {
  return attachments
    .filter((a) => a.url?.startsWith('http'))
    .slice(0, 6)
    .map((a, i) => ({
      id: `K${i + 1}`,
      url: a.url,
      useEn: konfigAttachmentUseEn(a, i + 1),
    }))
}

const KONFIG_VAGUE_REF_EN = /\bmatch\s+(the\s+)?active\s+catalog\s+reference(?:\s+for\s+[^.;]+)?[.;]?\s*/gi

/** Zusatzregeln wenn der Shot mehrere Hand-/Gesten-Aufträge stapelt (typisch: drei Hände). */
/** Konfig: Prompt nennt Stellung im Raum oder Größen — Regie prüft Platzierung und Proportionen. */
export function konfigPaintStagingFocusDe(paintEn: string, cameraDe?: string): string | undefined {
  const t = `${paintEn}\n${cameraDe ?? ''}`
  const centerRoom =
    /\b(mitten\s+im\s+raum|in\s+der\s+mitte\s+des\s+raums|center\s+of\s+the\s+room|middle\s+of\s+the\s+room|mid-?room)\b/i.test(
      t,
    )
  const notAtDesk =
    /\b(nicht\s+am\s+(schreib)?tisch|not\s+at\s+(the\s+)?desk|away\s+from\s+(the\s+)?desk|vom\s+(schreib)?tisch\s+weg|vom\s+pult\s+weg|not\s+at\s+(the\s+)?pult)\b/i.test(
      t,
    )
  const freeInRoom =
    /\b(frei\s+im\s+raum|freistehend(?:\s+im\s+raum)?|sitzt\s+mittig|sitzt\s+mitten|steht\s+mitten)\b/i.test(
      t,
    )
  const scale =
    /\b(grössenverhältnis|größenverhältnis|proportion|proportions|zu\s+groß|zu\s+klein|riesig(?:er)?\s+raum|miniatur)\b/i.test(
      t,
    )
  const bits: string[] = []
  if (centerRoom || notAtDesk || freeInRoom) {
    bits.push(
      'Person laut Plan im freien Raum / in der Mitte — nicht am Schreibtisch-Pult klebend, wenn der Auftrag das verbietet.',
    )
  }
  if (scale) {
    bits.push('Größenverhältnis Person, Stuhl, Schreibtisch und Raum wie im Raumbild — kein Puppenhaus, keine Riesenfigur.')
  }
  if (centerRoom || freeInRoom) {
    bits.push('In action und place beschreiben: wo sitzt die Person zwischen Wänden, Fenster, Schreibtisch und Regal.')
  }
  return bits.length ? bits.join(' ') : undefined
}

/** Konfig: Prompt deutet auf Drei-Hände-Risiko — nach Malen Extra-Prüfung. */
export function konfigPaintAnatomyRisk(paintEn: string): boolean {
  const t = paintEn.trim()
  if (!t) return false
  const multiHandMoment =
    /\b(headset|headphones|kopfhörer)\b/i.test(t) &&
    /\b(click|button|mouse|trackpad|laptop|screen|klick|annehmen)\b/i.test(t)
  const crowdedHands =
    (t.match(/\bhands?\b/gi)?.length ?? 0) >= 2 ||
    (/\band\b/i.test(t) && /\b(hand|finger|click|put|setzt|set)\b/i.test(t))
  return multiHandMoment || crowdedHands
}

export function konfigShotAnatomyGuardEn(paintEn: string, personInShot: number): string[] {
  const people = Math.max(1, personInShot)
  const lines: string[] = [
    'ANATOMY (mandatory): Each listed person has exactly two arms and two hands total. No third hand, no extra floating hand, no duplicate limb on one body.',
  ]
  const multiHandMoment =
    /\b(headset|headphones|kopfhörer)\b/i.test(paintEn) &&
    /\b(click|button|mouse|trackpad|laptop|screen|klick|annehmen)\b/i.test(paintEn)
  const crowdedHands =
    (paintEn.match(/\bhands?\b/gi)?.length ?? 0) >= 2 ||
    (/\band\b/i.test(paintEn) && /\b(hand|finger|click|put|setzt|set)\b/i.test(paintEn))
  if (people <= 2 && (multiHandMoment || crowdedHands)) {
    lines.push(
      'ONE MOMENT, ONE POSE: For headset plus laptop, show one seated person — one hand at the ear cup, the other on trackpad or mouse on the same desk. Do not paint a separate third hand for a second action.',
    )
  }
  return lines
}

/** Backend erweitert den Regie-paintEn vor dem Maler — Attachments mit Rolle, kein vages «match catalog». */
export function konfigScenePaintEnForMaler(
  paintEn: string,
  attachments: KonfigAttachment[],
  cameraDe?: string,
): string {
  const shot = paintEn
    .trim()
    .replace(KONFIG_VAGUE_REF_EN, '')
    .replace(new RegExp(LOOK_EN_REF_POINTER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  const lines: string[] = []
  const refs = attachments.filter((a) => a.url?.startsWith('http')).slice(0, 6)
  if (refs.length) {
    lines.push('REFERENCE MAP (attached photos, in send order — match these visually; compose a NEW shot):')
    refs.forEach((a, i) => {
      const role = a.slot === 'person' ? 'CHARACTER' : a.slot === 'place' ? 'ROOM' : 'REF'
      const who = a.slotName?.trim() || a.labelDe.trim() || `ref ${i + 1}`
      lines.push(`Image ${i + 1}: ${role} — ${who}.`)
    })
    lines.push(
      'ROOM refs: same wall colors and patterns, windows, doors, desk and furniture positions — do not invent a different room.',
    )
    lines.push(
      'CHARACTER refs: same face, hair, clothes — camera may crop; do not import a full-body standing pose into close-ups.',
    )
    lines.push('Only write on-screen text the shot instruction names; no random letters or UI gibberish.')
    const peopleInShot = refs.filter((a) => a.slot === 'person').length
    lines.push(...konfigShotAnatomyGuardEn(shot, peopleInShot))
  } else {
    lines.push(...konfigShotAnatomyGuardEn(shot, 1))
  }
  lines.push(shot ? `SHOT INSTRUCTION: ${shot}` : 'SHOT INSTRUCTION: (see camera note).')
  const cam = cameraDe?.trim()
  if (cam) lines.push(`CAMERA (director, German): ${cam}`)
  if (/\b(mitten|center of the room|mid-?room|middle of the room)\b/i.test(shot) || /\b(mitten|nicht am (schreib)?tisch)\b/i.test(cam ?? '')) {
    lines.push(
      'STAGING (mandatory): Person in the CENTER of the room as instructed — NOT seated at the desk unless the shot text says so. Desk stays at the wall; person scale matches ROOM reference proportions.',
    )
  }
  return lines.join('\n')
}

export function konfigCameraEnForPlan(cameraDe?: string): string | undefined {
  const t = cameraDe?.trim()
  if (!t) return undefined
  return `Camera and framing for this still (director note, may be German): ${t}`
}

export function konfigRefsIncludeRoomPlate(refs: Array<{ useEn: string }>): boolean {
  return refs.some((r) => /\bROOM PLATE\b/i.test(r.useEn))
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

export function konfigSuggestionLabelDe(s: KonfigSuggestedAttachment): string {
  if (s.labelDe?.trim()) return s.labelDe.trim()
  if (s.slot === 'person' && s.slotName?.trim()) return `Anlage ${s.slotName.trim()}`
  if (s.slot === 'place' && s.slotName?.trim()) return `Anlage Raum (${s.slotName.trim()})`
  return 'Anlage'
}

export function resolveKonfigSuggestion(
  s: KonfigSuggestedAttachment,
  library: StoryLibraryAsset[],
  active: FilmKonfigActiveRefs,
  continuity?: FilmContinuity,
): { asset: StoryLibraryAsset; labelDe: string; slot?: 'person' | 'place' | 'extra'; slotName?: string } | null {
  let pickId = s.assetId?.trim()
  const slot = s.slot
  const slotName = s.slotName?.trim()
  if (!pickId && slot === 'person' && slotName) {
    pickId =
      activeAssetIdForPerson(active, slotName) ||
      portraitFor(continuity?.portraitStamps, slotName)?.assetId
  }
  if (!pickId && slot === 'place' && slotName) {
    pickId =
      activeAssetIdForPlace(active, slotName) || roomPlateFor(continuity?.plates, slotName)?.assetId
  }
  const asset = pickId ? libraryAssetById(library, pickId) : undefined
  if (!asset?.imageUrl) return null
  return {
    asset,
    labelDe: konfigSuggestionLabelDe(s),
    ...(slot ? { slot } : {}),
    ...(slotName ? { slotName } : {}),
  }
}

function attachmentHasActiveRef(
  attachments: KonfigAttachment[],
  slot: 'person' | 'place',
  slotName: string,
  assetId?: string,
): boolean {
  const key = normKey(slotName)
  return attachments.some(
    (a) =>
      (assetId && a.assetId === assetId) ||
      (a.slot === slot && a.slotName && normKey(a.slotName) === key) ||
      (slot === 'person' && a.labelDe?.toLowerCase().includes(key)),
  )
}

/** Fehlende aktive Katalog-Refs für diesen Shot — für Chips / suggestedAttachments. */
export function konfigSuggestedFromActiveRefs(
  continuity: FilmContinuity,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  panel: FilmStoryboardPanel,
  attachments: KonfigAttachment[],
  dialog?: Pick<Dialog, 'sections'> | null,
): KonfigSuggestedAttachment[] {
  const out: KonfigSuggestedAttachment[] = []
  for (const name of konfigPanelPeopleInShot(panel, continuity, dialog)) {
    const pickId =
      activeAssetIdForPerson(active, name) || portraitFor(continuity.portraitStamps, name)?.assetId
    if (!pickId || attachmentHasActiveRef(attachments, 'person', name, pickId)) continue
    if (!libraryAssetById(library, pickId)?.imageUrl) continue
    out.push({ assetId: pickId, slot: 'person', slotName: name, labelDe: `Anlage ${name}` })
  }
  const placeName = konfigPanelRegiebuchPlaceName(panel, continuity)
  if (placeName) {
    const pickId =
      activeAssetIdForPlace(active, placeName) || roomPlateFor(continuity.plates, placeName)?.assetId
    if (pickId && !attachmentHasActiveRef(attachments, 'place', placeName, pickId)) {
      if (libraryAssetById(library, pickId)?.imageUrl) {
        out.push({
          assetId: pickId,
          slot: 'place',
          slotName: placeName,
          labelDe: `Anlage Raum (${placeName})`,
        })
      }
    }
  }
  return out
}

export function konfigSuggestedForPersonTarget(
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  personName: string,
  attachments: KonfigAttachment[],
): KonfigSuggestedAttachment[] {
  const pickId =
    activeAssetIdForPerson(active, personName) ||
    portraitFor(continuity?.portraitStamps, personName)?.assetId
  if (!pickId || attachmentHasActiveRef(attachments, 'person', personName, pickId)) return []
  if (!libraryAssetById(library, pickId)?.imageUrl) return []
  return [{ assetId: pickId, slot: 'person', slotName: personName, labelDe: `Anlage ${personName}` }]
}

export function konfigSuggestedForPlaceTarget(
  continuity: FilmContinuity | undefined,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  placeName: string,
  attachments: KonfigAttachment[],
): KonfigSuggestedAttachment[] {
  const pickId =
    activeAssetIdForPlace(active, placeName) || roomPlateFor(continuity?.plates, placeName)?.assetId
  if (!pickId || attachmentHasActiveRef(attachments, 'place', placeName, pickId)) return []
  if (!libraryAssetById(library, pickId)?.imageUrl) return []
  return [
    { assetId: pickId, slot: 'place', slotName: placeName, labelDe: `Anlage Raum (${placeName})` },
  ]
}

export function mergeKonfigSuggestedAttachments(
  primary: KonfigSuggestedAttachment[],
  extra: KonfigSuggestedAttachment[],
): KonfigSuggestedAttachment[] {
  const out = [...primary]
  for (const s of extra) {
    const dupe = out.some(
      (x) =>
        (s.assetId && x.assetId === s.assetId) ||
        (s.slot &&
          x.slot === s.slot &&
          s.slotName &&
          x.slotName &&
          normKey(s.slotName) === normKey(x.slotName)),
    )
    if (!dupe) out.push(s)
  }
  return out.slice(0, 8)
}

export function mergeKonfigAttachments(
  existing: KonfigAttachment[],
  added: KonfigAttachment[],
): KonfigAttachment[] {
  const next = [...existing]
  for (const a of added) {
    if (next.some((x) => x.url === a.url || (a.assetId && x.assetId === a.assetId))) continue
    if (next.length >= 6) break
    next.push(a)
  }
  return next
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

function continuityPersonName(name: string, continuity: FilmContinuity | undefined): string | undefined {
  if (!continuity?.people.length || !name.trim()) return undefined
  for (const p of continuity.people) {
    if (namesMatch(p.name, name)) return p.name
  }
  return undefined
}

function continuityPlaceName(name: string, continuity: FilmContinuity | undefined): string | undefined {
  if (!continuity?.places.length || !name.trim()) return undefined
  for (const p of continuity.places) {
    if (namesMatch(p.name, name)) return p.name
  }
  return undefined
}

/** Ort aus Regiebuch — nie Szenentitel als Raumname (settingHint kann Szene heissen). */
export function konfigPanelRegiebuchPlaceName(
  panel: Pick<FilmStoryboardPanel, 'settingHint' | 'imageCue' | 'caption' | 'regiePlan'>,
  continuity: FilmContinuity | undefined,
): string | undefined {
  if (!continuity?.places.length) {
    return continuityPlaceName(panel.regiePlan?.place ?? '', continuity) || panel.settingHint?.trim()
  }
  const fromRegie = continuityPlaceName(panel.regiePlan?.place ?? '', continuity)
  if (fromRegie) return fromRegie
  const fromHint = continuityPlaceName(panel.settingHint ?? '', continuity)
  if (fromHint) return fromHint
  const blob = `${panel.imageCue || ''} ${panel.caption || ''}`
  for (const place of continuity.places) {
    if (blob.toLowerCase().includes(place.name.toLowerCase())) return place.name
  }
  if (continuity.places.length === 1) return continuity.places[0]!.name
  return continuity.places[0]?.name
}

function dialogSpeakersForPanel(
  panel: Pick<FilmStoryboardPanel, 'lineIds'>,
  dialog?: Pick<Dialog, 'sections'> | null,
): string[] {
  if (!dialog?.sections?.length || !panel.lineIds?.length) return []
  const ids = new Set(panel.lineIds)
  const names: string[] = []
  for (const section of dialog.sections) {
    for (const line of section.lines ?? []) {
      if (!ids.has(line.id)) continue
      const kind = inferDialogLineKind(line)
      if (kind === 'action' || kind === 'narrator') continue
      const sp = line.speaker?.trim()
      if (!sp || isStageSpeaker(sp) || isNarratorName(sp)) continue
      names.push(sp)
    }
  }
  return names
}

function peopleMentionedInText(text: string, continuity: FilmContinuity): string[] {
  const hay = text.toLowerCase()
  return continuity.people
    .filter((p) => {
      const n = p.name.trim()
      return n && hay.includes(n.toLowerCase())
    })
    .map((p) => p.name)
}

/** Wer in diesem Shot vorkommt — Regie, Dialog, Board, nicht nur Platzierungen. */
export function konfigPanelPeopleInShot(
  panel: FilmStoryboardPanel,
  continuity: FilmContinuity,
  dialog?: Pick<Dialog, 'sections'> | null,
): string[] {
  const names = new Set<string>()
  const add = (raw?: string) => {
    if (!raw?.trim()) return
    const book = continuityPersonName(raw, continuity)
    if (book) names.add(book)
    else if (continuity.people.some((p) => namesMatch(p.name, raw))) names.add(raw.trim())
  }
  if (panel.closeupSpeaker?.trim()) add(panel.closeupSpeaker)
  for (const pl of panel.placements) add(pl.name)
  for (const sp of dialogSpeakersForPanel(panel, dialog)) add(sp)
  const plan = panel.regiePlan
  if (plan) {
    for (const name of plan.bodies ?? []) add(name)
    for (const name of plan.screens ?? []) add(name)
    for (const surface of plan.surfaces ?? []) {
      for (const name of surface.people ?? []) add(name)
    }
  }
  const textBlob = [panel.caption, panel.directorNote, panel.imageCue, plan?.paintEn, plan?.cameraDe]
    .filter(Boolean)
    .join(' ')
  for (const name of peopleMentionedInText(textBlob, continuity)) add(name)
  return [...names]
}

/** Aktive Stammbilder/Raumbilder als Anhänge — Standard beim Öffnen eines Szenenbilds. */
export function konfigAttachmentsFromActiveRefsForPanel(
  continuity: FilmContinuity,
  active: FilmKonfigActiveRefs,
  library: StoryLibraryAsset[],
  panel: FilmStoryboardPanel,
  existing: KonfigAttachment[] = [],
  dialog?: Pick<Dialog, 'sections'> | null,
): KonfigAttachment[] {
  let next = [...existing]
  const stamp = () => Date.now().toString(36)
  const addIfMissing = (
    assetId: string | undefined,
    slot: 'person' | 'place',
    slotName: string,
    labelDe: string,
  ) => {
    const asset = libraryAssetById(library, assetId)
    const url = asset?.imageUrl
    if (!url?.startsWith('http')) return
    if (next.some((a) => a.url === url || (assetId && a.assetId === assetId))) return
    if (next.length >= 6) return
    next = [
      ...next,
      {
        id: `active-${slot}-${normKey(slotName)}-${stamp()}`,
        labelDe,
        url,
        source: 'catalog' as const,
        assetId,
        slot,
        slotName,
      },
    ]
  }
  for (const name of konfigPanelPeopleInShot(panel, continuity, dialog)) {
    const bookName = continuityPersonName(name, continuity) ?? name
    const pickId =
      activeAssetIdForPerson(active, bookName) || portraitFor(continuity.portraitStamps, bookName)?.assetId
    addIfMissing(pickId, 'person', bookName, `Anlage ${bookName}`)
  }
  const placeName = konfigPanelRegiebuchPlaceName(panel, continuity)
  if (placeName) {
    const pickId =
      activeAssetIdForPlace(active, placeName) || roomPlateFor(continuity.plates, placeName)?.assetId
    addIfMissing(pickId, 'place', placeName, `Anlage Raum (${placeName})`)
  }
  return next
}

/** Nur Vorschläge, die im Katalog auflösbar sind — Labels wie Katalog/Anlage. */
export function filterResolvableKonfigSuggestions(
  suggestions: KonfigSuggestedAttachment[],
  library: StoryLibraryAsset[],
  active: FilmKonfigActiveRefs,
  continuity: FilmContinuity | undefined,
  panel?: FilmStoryboardPanel,
): KonfigSuggestedAttachment[] {
  const out: KonfigSuggestedAttachment[] = []
  for (const raw of suggestions) {
    let s: KonfigSuggestedAttachment = { ...raw, labelDe: undefined }
    if (s.slot === 'place' && panel && continuity) {
      const place = konfigPanelRegiebuchPlaceName(panel, continuity)
      if (place) {
        const pickId =
          activeAssetIdForPlace(active, place) || roomPlateFor(continuity.plates, place)?.assetId
        if (pickId && libraryAssetById(library, pickId)?.imageUrl) {
          s = {
            assetId: pickId,
            slot: 'place',
            slotName: place,
          }
        } else continue
      } else if (s.slotName && !continuityPlaceName(s.slotName, continuity)) {
        continue
      }
    }
    if (s.slot === 'person' && continuity) {
      const rawName = s.slotName?.trim()
      const bookName = rawName ? continuityPersonName(rawName, continuity) : undefined
      if (rawName && !bookName) continue
      if (bookName) {
        const pickId =
          activeAssetIdForPerson(active, bookName) ||
          portraitFor(continuity.portraitStamps, bookName)?.assetId
        if (pickId && libraryAssetById(library, pickId)?.imageUrl) {
          s = {
            assetId: pickId,
            slot: 'person',
            slotName: bookName,
          }
        } else if (!s.assetId) continue
      }
    }
    if (s.slot === 'place' && s.slotName && continuity && !continuityPlaceName(s.slotName, continuity)) {
      continue
    }
    if (s.assetId && !libraryAssetById(library, s.assetId)?.imageUrl) {
      s = { ...s, assetId: undefined }
    }
    const resolved = resolveKonfigSuggestion(s, library, active, continuity)
    if (!resolved) continue
    const slotOk =
      !resolved.slot ||
      resolved.slot === 'extra' ||
      (resolved.slot === 'person' &&
        (!resolved.slotName || Boolean(continuityPersonName(resolved.slotName, continuity)))) ||
      (resolved.slot === 'place' &&
        (!resolved.slotName || Boolean(continuityPlaceName(resolved.slotName, continuity))))
    if (!slotOk) continue
    const labelDe = konfigSuggestionLabelDe({
      assetId: resolved.asset.id,
      slot: resolved.slot,
      slotName: resolved.slotName,
    })
    out.push({
      assetId: resolved.asset.id,
      slot: resolved.slot,
      slotName: resolved.slotName,
      labelDe,
    })
  }
  return out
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
  opts?: { namesOnly?: boolean },
): RegiebuchStaleHint | undefined {
  if (!continuity) return undefined
  const namesOnly = regiebuchNamesOnlyActive(continuity, active, opts?.namesOnly)
  const bits: string[] = []
  const warnEntity = (
    name: string,
    book: string,
    lookDe: string | undefined,
    pickId: string | undefined,
    pending: string | undefined,
    visual: string | undefined,
  ) => {
    if (pending?.trim()) {
      bits.push(`«${name}»: Regie schlägt noch einen anderen lookDe vor — bitte übernehmen oder verwerfen.`)
      return
    }
    if (pickId && (namesOnly || isMinimalLookDe(lookDe))) return
    if (pickId && book && !isMinimalLookDe(lookDe)) {
      bits.push(
        `«${name}»: Regiebuch beschreibt noch lang «${shorten(book)}» — mit aktivem Katalog reicht ein Kurzzeiger.`,
      )
      return
    }
    if (!pickId && visual && book && !textsRoughlyMatch(visual, book)) {
      bits.push(`«${name}»: Regiebuch sagt noch «${shorten(book)}», Referenz eher «${shorten(visual)}».`)
    }
  }
  for (const person of continuity.people) {
    const bundle = Object.values(bundles ?? {}).find(
      (b) => b?.kind === 'person' && b.target && normKey(b.target) === normKey(person.name),
    )
    const stamp = portraitFor(continuity.portraitStamps, person.name)
    const pickId = activeAssetIdForPerson(active, person.name) || stamp?.assetId
    const asset = libraryAssetById(library, pickId)
    const visual = asset?.description?.trim() || stamp?.hintDe?.trim()
    const book = (person.lookDe || person.lookEn || '').trim()
    warnEntity(person.name, book, person.lookDe, pickId, bundle?.lookDePending, visual)
  }
  for (const place of continuity.places) {
    const bundle = Object.values(bundles ?? {}).find(
      (b) => b?.kind === 'place' && b.target && normKey(b.target) === normKey(place.name),
    )
    const plate = roomPlateFor(continuity.plates, place.name)
    const pickId = activeAssetIdForPlace(active, place.name) || plate?.assetId
    const asset = libraryAssetById(library, pickId)
    const visual = asset?.description?.trim() || plate?.hintDe?.trim()
    const book = (place.lookDe || place.lookEn || '').trim()
    warnEntity(place.name, book, place.lookDe, pickId, bundle?.lookDePending, visual)
  }
  if (!bits.length) return undefined
  const syncSnippetDe = bits.map((b) => b.replace(/^«/, '').replace(/»:.*/, '')).join(', ')
  return {
    bannerDe: `${bits.join(' ')} «Drehbuch an Referenzen anpassen» schlägt Kurzzeiger vor — erst nach deinem Ja ins Regiebuch.`,
    syncSnippetDe,
  }
}

function clampLookDeForSync(
  name: string,
  kind: 'person' | 'place',
  lookDe: string,
  usePointer: boolean,
  namesOnly: boolean,
): string {
  const trimmed = lookDe.trim()
  if (namesOnly) return minimalLookDePointer(name, kind)
  if (usePointer && trimmed && !isMinimalLookDe(trimmed)) return minimalLookDePointer(name, kind)
  if (usePointer && !trimmed) return minimalLookDePointer(name, kind)
  return trimmed || (usePointer ? minimalLookDePointer(name, kind) : '')
}

export function normalizeRegiebuchSyncProposal(
  continuity: FilmContinuity,
  active: FilmKonfigActiveRefs,
  raw: FilmKonfigRegiebuchSyncProposal,
  namesOnly: boolean,
): FilmKonfigRegiebuchSyncProposal {
  const people = continuity.people.map((person) => {
    const hit = raw.people.find((x) => normKey(x.name) === normKey(person.name))
    const pickId = activeAssetIdForPerson(active, person.name) || portraitFor(continuity.portraitStamps, person.name)?.assetId
    const usePointer = namesOnly || Boolean(pickId)
    const fromAi = hit?.lookDe?.trim() || person.lookDe?.trim() || ''
    const lookDe = clampLookDeForSync(person.name, 'person', fromAi, usePointer, namesOnly)
    const lookEn =
      namesOnly || usePointer
        ? LOOK_EN_REF_POINTER
        : hit?.lookEn?.trim() || person.lookEn || LOOK_EN_REF_POINTER
    return {
      name: person.name,
      lookDe,
      lookEn,
      ...(hit?.conflictDe?.trim() ? { conflictDe: hit.conflictDe.trim() } : {}),
    }
  })
  const places = continuity.places.map((place) => {
    const hit = raw.places.find((x) => normKey(x.name) === normKey(place.name))
    const pickId = activeAssetIdForPlace(active, place.name) || roomPlateFor(continuity.plates, place.name)?.assetId
    const usePointer = namesOnly || Boolean(pickId)
    const fromAi = hit?.lookDe?.trim() || place.lookDe?.trim() || ''
    const lookDe = clampLookDeForSync(place.name, 'place', fromAi, usePointer, namesOnly)
    const lookEn =
      namesOnly || usePointer
        ? LOOK_EN_REF_POINTER
        : hit?.lookEn?.trim() || place.lookEn || LOOK_EN_REF_POINTER
    return {
      name: place.name,
      lookDe,
      lookEn,
      ...(hit?.conflictDe?.trim() ? { conflictDe: hit.conflictDe.trim() } : {}),
    }
  })
  const noteDe = namesOnly
    ? raw.noteDe?.trim() ||
      'Kurzzeiger fürs ganze Regiebuch — Aussehen und Räume stehen in den aktiven Katalog-Bildern.'
    : raw.noteDe
  return {
    at: raw.at,
    noteDe,
    people: people.filter((p) => p.lookDe.trim()),
    places: places.filter((p) => p.lookDe.trim()),
  }
}

export function regiebuchSyncConflicts(
  dialogText: string,
  proposal: FilmKonfigRegiebuchSyncProposal,
): string[] {
  const conflicts: string[] = []
  for (const person of proposal.people) {
    if (person.conflictDe?.trim()) conflicts.push(person.conflictDe.trim())
    else if (!isMinimalLookDe(person.lookDe)) {
      conflicts.push(...placeLookDeDialogConflicts(dialogText, '', person.lookDe))
    }
  }
  for (const place of proposal.places) {
    if (place.conflictDe?.trim()) conflicts.push(place.conflictDe.trim())
    else if (!isMinimalLookDe(place.lookDe)) {
      conflicts.push(...placeLookDeDialogConflicts(dialogText, '', place.lookDe))
    }
  }
  return conflicts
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