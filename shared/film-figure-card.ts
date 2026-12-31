/**
 * Figurenkarte: ein Bild pro Figur, in der Bibliothek, Vorlage für alle Malaufträge.
 * Alte Posen-Einträge bleiben, gelten aber als Archiv.
 */

import { appearanceText } from './film-figure-look.js'
import { sameFigureName } from './film-figure-sheet.js'
import { isCutoutFromStill, libraryPoseKey } from './library-identities.js'
import { STILL_POSES } from './story-stills.js'
import type { StoryLibraryAsset } from './story-types.js'

export const FIGURE_CARD_TAG = 'figurenkarte'
export const ARCHIVE_TAG = 'archiv'

export const FIGURE_CARD_BRIEF =
  'Draw ONE character card of a single character. Same face, same hair, same skin and the same clothes in every view. ' +
  'Neutral plain light grey background RGB 217,217,217. No floor, no furniture, no pose cells, no grid, no frame, no text, no labels, no numbers. ' +
  'Do not add any other person. If the appearance describes an animal, draw that animal, not a human.'

export type StageFigureCard = {
  name: string
  assetId?: string
  cardUrl?: string
  /** Kleidung nur in dieser Geschichte. Geht in den Bildauftrag, keine neue Karte. */
  clothing?: string
  /** Die Bibliotheks-Karte nicht nehmen. Dann darf eine neue gemalt werden. */
  declined?: boolean
  /** Anteil der Kartenbreite, den das grosse Porträt links einnimmt (0–1). Fehlt: wie die Zebla-Karten. */
  faceShare?: number
}

export type SheetLike = { name: string; sheetUrl?: string }

export type CardDialog = {
  id?: string
  stageFigureCards?: StageFigureCard[] | null
  stageFigures?: SheetLike[] | null
  stageLooks?: { name: string; appearance: string }[] | null
  filmInventory?: { people?: Array<{ name: string }> } | null
}

const POSE_IDS = new Set<string>(STILL_POSES.map((pose) => pose.id))
const POSE_LABELS = new Set(STILL_POSES.map((pose) => pose.label.toLowerCase()))

export function hasTag(asset: Pick<StoryLibraryAsset, 'tags'>, tag: string): boolean {
  const needle = tag.trim().toLowerCase()
  return (asset.tags ?? []).some((item) => item.trim().toLowerCase() === needle)
}

export function isFigureCard(asset: Pick<StoryLibraryAsset, 'type' | 'tags'>): boolean {
  return asset.type === 'character' && hasTag(asset, FIGURE_CARD_TAG)
}

/** Alte Posen: Figurenbogen-Zellen, Konfig-Posen, Ernte. Keine Karte. */
export function isPoseCatalogEntry(asset: Pick<StoryLibraryAsset, 'type' | 'tags' | 'legPoseId' | 'headAngleId' | 'armPoseId'>): boolean {
  if (asset.type !== 'character') return false
  if (isFigureCard(asset)) return false
  const tags = (asset.tags ?? []).map((tag) => tag.trim().toLowerCase())
  if (tags.includes('figurenbogen')) return true
  if (tags.some((tag) => tag.startsWith('bogen-'))) return true
  if (isCutoutFromStill(asset)) return true
  if (tags.includes('studio') && tags.some((tag) => POSE_IDS.has(tag) || POSE_LABELS.has(tag))) return true
  const pose = libraryPoseKey(asset)
  return Boolean(pose && pose !== 'standing-front' && pose !== 'unknown')
}

export function figureCardOf(
  cards: StageFigureCard[] | null | undefined,
  name: string,
): StageFigureCard | undefined {
  return (cards ?? []).find((card) => sameFigureName(card.name, name))
}

export function sheetUrlOf(sheets: SheetLike[] | null | undefined, name: string): string {
  return (sheets ?? []).find((sheet) => sameFigureName(sheet.name, name))?.sheetUrl?.trim() ?? ''
}

/**
 * Vorlage für Malaufträge: Karte dieser Geschichte, sonst der alte Bogen.
 * Abgewählt ohne eigene Karte: nur der Bogen, falls einer da ist.
 */
export function figureTemplateUrl(dialog: CardDialog, name: string): string {
  const card = figureCardOf(dialog.stageFigureCards, name)
  const cardUrl = card?.cardUrl?.trim() ?? ''
  if (cardUrl) return cardUrl
  return sheetUrlOf(dialog.stageFigures, name)
}

export function figureHasTemplate(dialog: CardDialog, name: string): boolean {
  return Boolean(figureTemplateUrl(dialog, name))
}

export function figureSourceKind(dialog: CardDialog, name: string): 'card' | 'sheet' | 'none' {
  const card = figureCardOf(dialog.stageFigureCards, name)
  if (card?.cardUrl?.trim()) return 'card'
  if (sheetUrlOf(dialog.stageFigures, name)) return 'sheet'
  return 'none'
}

export function upsertFigureCard(
  cards: StageFigureCard[] | null | undefined,
  next: StageFigureCard,
): StageFigureCard[] {
  const name = next.name.trim()
  const rest = (cards ?? []).filter((card) => !sameFigureName(card.name, name))
  rest.push({ ...next, name })
  return rest
}

export function figureCardPrompt(input: {
  name: string
  styleSentence?: string
  appearance?: string
  clothing?: string
}): string {
  const who = input.name.trim()
  const lines = [
    FIGURE_CARD_BRIEF,
    'Layout: one picture. On the left a large close-up of the face, filling about half the width. On the right the same person standing full body facing the camera, head near the top, feet near the bottom. A smaller standing side view may sit beside the front view. No extra people.',
    'The age and body in the appearance win over the drawing style. A child stays a child.',
    `The only person is ${who}.`,
  ]
  const appearance = input.appearance?.trim()
  if (appearance) lines.push(`Appearance of ${who}: ${appearance}`)
  const clothing = input.clothing?.trim()
  if (clothing) lines.push(`Clothes in this story (use these, not any other outfit; they replace any clothes named in the appearance): ${clothing}`)
  const style = input.styleSentence?.trim()
  if (style) lines.push(`Drawing style: ${style}`)
  return lines.join('\n')
}

export function appearanceForPaint(dialog: CardDialog, name: string): string {
  const look = appearanceText({ id: dialog.id ?? '', stageLooks: dialog.stageLooks }, name).trim()
  const clothing = figureCardOf(dialog.stageFigureCards, name)?.clothing?.trim() ?? ''
  if (look && clothing) return `${look}. Clothes in this story (they replace any clothes named before): ${clothing}`
  if (clothing) return `Clothes in this story: ${clothing}`
  return look
}

export function characterCardPreface(name: string, colorName?: string, clothing?: string): string {
  const who = colorName?.trim() ? `the ${colorName.trim()} figure` : 'the figure'
  const wear = clothing?.trim()
  if (wear) {
    return `Character card for ${name.trim()} (${who}): use ONLY face, hair, skin and body of this person. NOT the clothes on the card: in this episode ${name.trim()} wears ${wear}. Ignore the background and any extra views. Pose in the scene as described, not as on the card.`
  }
  return `Character card for ${name.trim()} (${who}): use ONLY the look of this person (face, hair, skin, clothes). Ignore the background and any extra views. Pose in the scene as described, not as on the card.`
}

export type SheetPick = { name: string; sheetUrl: string; updatedAt: string; dialogId?: string }

/** Neueste sheetUrl je Name. Leere Bögen zählen nicht. */
export function newestSheetsByName(
  dialogs: Array<{
    id?: string
    updatedAt?: string
    createdAt?: string
    stageFigures?: SheetLike[] | null
  }>,
): Map<string, SheetPick> {
  const out = new Map<string, SheetPick>()
  for (const dialog of dialogs) {
    const at = dialog.updatedAt?.trim() || dialog.createdAt?.trim() || ''
    for (const sheet of dialog.stageFigures ?? []) {
      const name = sheet.name.trim()
      const url = sheet.sheetUrl?.trim() ?? ''
      if (!name || !url) continue
      const key = name.toLowerCase()
      const prev = out.get(key)
      if (!prev || at > prev.updatedAt) {
        out.set(key, { name, sheetUrl: url, updatedAt: at, dialogId: dialog.id })
      }
    }
  }
  return out
}

export function newestCardByName(assets: StoryLibraryAsset[], name: string): StoryLibraryAsset | undefined {
  return assets
    .filter((asset) => isFigureCard(asset) && sameFigureName(asset.name, name) && asset.imageUrl?.trim())
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))[0]
}

/** Eine sichtbare Kachel pro Name: die Karte. */
export function visibleCharacterTiles(assets: StoryLibraryAsset[]): StoryLibraryAsset[] {
  const byName = new Map<string, StoryLibraryAsset>()
  for (const asset of assets) {
    if (!isFigureCard(asset) || hasTag(asset, ARCHIVE_TAG)) continue
    if (!asset.imageUrl?.trim()) continue
    const key = asset.name.trim().toLowerCase()
    const prev = byName.get(key)
    if (!prev || (asset.createdAt || '') > (prev.createdAt || '')) byName.set(key, asset)
  }
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
}

export function splitCardCatalog(assets: StoryLibraryAsset[]): {
  active: StoryLibraryAsset[]
  archive: StoryLibraryAsset[]
} {
  const visibleIds = new Set(visibleCharacterTiles(assets).map((asset) => asset.id))
  const archive: StoryLibraryAsset[] = []
  const active: StoryLibraryAsset[] = []
  for (const asset of assets) {
    if (asset.type === 'character' && !visibleIds.has(asset.id)) {
      archive.push(asset)
    } else {
      active.push(asset)
    }
  }
  return { active, archive }
}

export function storiesUsingFigure(
  dialogs: Array<{
    id?: string
    title?: string
    filmInventory?: { people?: Array<{ name: string }> } | null
    stageFigures?: SheetLike[] | null
    stageFigureCards?: StageFigureCard[] | null
    stageLooks?: { name: string }[] | null
  }>,
  name: string,
): Array<{ id: string; title: string }> {
  const out: Array<{ id: string; title: string }> = []
  for (const dialog of dialogs) {
    const names = [
      ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
      ...(dialog.stageFigures ?? []).map((sheet) => sheet.name),
      ...(dialog.stageFigureCards ?? []).map((card) => card.name),
      ...(dialog.stageLooks ?? []).map((look) => look.name),
    ]
    if (!names.some((item) => sameFigureName(item, name))) continue
    out.push({ id: dialog.id ?? '', title: (dialog.title ?? '').trim() || 'Ohne Titel' })
  }
  return out
}

export function figureStoryCounts(
  dialogs: Array<{
    id?: string
    title?: string
    filmInventory?: { people?: Array<{ name: string }> } | null
    stageFigures?: SheetLike[] | null
    stageFigureCards?: StageFigureCard[] | null
    stageLooks?: { name: string }[] | null
  }>,
): Record<string, number> {
  const counts: Record<string, number> = {}
  const names = new Set<string>()
  for (const dialog of dialogs) {
    for (const person of dialog.filmInventory?.people ?? []) names.add(person.name)
    for (const sheet of dialog.stageFigures ?? []) names.add(sheet.name)
    for (const card of dialog.stageFigureCards ?? []) names.add(card.name)
    for (const look of dialog.stageLooks ?? []) names.add(look.name)
  }
  for (const name of names) {
    if (!name.trim()) continue
    counts[name] = storiesUsingFigure(dialogs, name).length
  }
  return counts
}

/**
 * Karten aus dem Katalog an eine Geschichte hängen.
 * Hat die Geschichte schon einen eigenen Bogen für diesen Namen, bleibt er:
 * Julien als Kind und Julien mit 16 sind nicht dieselbe Figur.
 */
export function cardsToAttach(
  names: string[],
  assets: StoryLibraryAsset[],
  existing: StageFigureCard[] | null | undefined,
  ownSheets?: SheetLike[] | null,
): StageFigureCard[] {
  let cards = [...(existing ?? [])]
  for (const name of names) {
    const have = figureCardOf(cards, name)
    if (have?.declined) continue
    if (have?.cardUrl?.trim()) continue
    if (sheetUrlOf(ownSheets, name)) continue
    const asset = newestCardByName(assets, name)
    const url = asset?.imageUrl?.trim() ?? ''
    if (!asset || !url) continue
    cards = upsertFigureCard(cards, {
      name,
      assetId: asset.id,
      cardUrl: url,
      clothing: have?.clothing,
      declined: false,
    })
  }
  return cards
}

export function figureNamesOf(dialog: CardDialog, extra: string[] = []): string[] {
  const names = [
    ...extra,
    ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
    ...(dialog.stageLooks ?? []).map((look) => look.name),
    ...(dialog.stageFigures ?? []).map((sheet) => sheet.name),
    ...(dialog.stageFigureCards ?? []).map((card) => card.name),
  ]
  const out: string[] = []
  for (const name of names) {
    const trimmed = name.trim()
    if (!trimmed) continue
    if (out.some((have) => sameFigureName(have, trimmed))) continue
    out.push(trimmed)
  }
  return out
}
