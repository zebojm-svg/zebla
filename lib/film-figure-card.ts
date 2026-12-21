/**
 * Figurenkarte malen, hochladen, aus dem neuesten Bogen anlegen.
 * Posen werden nicht mehr ausgeschnitten.
 */

import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { getDialog, listDialogs, updateDialog, type UserProfile } from './firestore.js'
import { uploadDialogImage } from './image-storage.js'
import {
  addStoryAssetTags,
  listStoryAssets,
  patchStoryAsset,
  saveStoryAsset,
  type StoryLibraryAsset,
} from './story-library.js'
import { storyFigureNames, suggestOneLook } from './film-figure-sheet.js'
import {
  ARCHIVE_TAG,
  appearanceForPaint,
  cardsToAttach,
  FIGURE_CARD_TAG,
  figureCardOf,
  figureCardPrompt,
  figureNamesOf,
  figureStoryCounts,
  figureTemplateUrl,
  isFigureCard,
  isPoseCatalogEntry,
  newestCardByName,
  newestSheetsByName,
  splitCardCatalog,
  upsertFigureCard,
  visibleCharacterTiles,
} from '../shared/film-figure-card.js'
import { figureCardTags } from '../shared/catalog-order.js'
import { omitAbsentPeople, STAGE_BEAUTIFY_STYLE_LINE, leadWithFix } from '../shared/film-stage-beautify.js'
import { appearanceText } from '../shared/film-figure-look.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { getStoryStylePrompt } from '../shared/story-art-styles.js'
import type { Dialog } from '../shared/types.js'

export type FigureCardSyncResult = {
  dialog?: Dialog
  board?: FilmStoryboard
  assets: StoryLibraryAsset[]
  figureStories: Record<string, number>
  created: string[]
  archived: number
  beforeVisible: Array<{ id: string; name: string }>
  afterVisible: Array<{ id: string; name: string }>
}

function visibleRows(assets: StoryLibraryAsset[]): Array<{ id: string; name: string }> {
  return visibleCharacterTiles(assets).map((asset) => ({ id: asset.id, name: asset.name }))
}

async function saveOrReplaceCard(
  userId: string,
  name: string,
  imageUrl: string,
  appearance: string,
  prompt: string,
  styleId?: string | null,
): Promise<StoryLibraryAsset> {
  const assets = await listStoryAssets(userId, { type: 'character' })
  const existing = newestCardByName(assets, name)
  const tags = figureCardTags(styleId ?? undefined, appearance)
  if (existing) {
    const patched = await patchStoryAsset(userId, existing.id, {
      imageUrl,
      description: appearance || existing.description,
      tags,
      prompt,
    })
    if (patched) return patched
  }
  return saveStoryAsset(userId, {
    type: 'character',
    name,
    description: appearance || `${name}, Figurenkarte.`,
    imageUrl,
    tags,
    styleId: styleId ?? undefined,
    prompt,
    legPoseId: 'standing',
    headAngleId: 'front',
    armPoseId: 'relaxed',
  })
}

async function attachCardToDialog(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  canonical: string,
  asset: StoryLibraryAsset,
  clothing?: string,
  declined?: boolean,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const fresh = await getDialog(dialogId, userId, profile)
  if (!fresh || !isFilmStoryboard(fresh.filmStoryboard)) throw new Error('Kein Storyboard.')
  const have = figureCardOf(fresh.stageFigureCards, canonical)
  const cards = upsertFigureCard(fresh.stageFigureCards, {
    name: canonical,
    assetId: asset.id,
    cardUrl: asset.imageUrl,
    clothing: clothing ?? have?.clothing,
    declined: declined ?? have?.declined ?? false,
  })
  const sheets = [...(fresh.stageFigures ?? [])]
  const sheetIdx = sheets.findIndex((sheet) => sameFigureName(sheet.name, canonical))
  if (sheetIdx >= 0) {
    sheets[sheetIdx] = { ...sheets[sheetIdx]!, name: canonical, sheetUrl: asset.imageUrl }
  } else {
    sheets.push({ name: canonical, sheetUrl: asset.imageUrl, poses: [] })
  }
  const looks = [...(fresh.stageLooks ?? [])]
  const look = (asset.description ?? '').trim()
  if (look && !appearanceText(fresh, canonical).trim()) {
    const idx = looks.findIndex((item) => sameFigureName(item.name, canonical))
    if (idx >= 0) looks[idx] = { name: canonical, appearance: look }
    else looks.push({ name: canonical, appearance: look })
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      stageFigureCards: cards,
      stageFigures: sheets,
      ...(looks.length !== (fresh.stageLooks ?? []).length || looks.some((item, i) => item !== (fresh.stageLooks ?? [])[i])
        ? { stageLooks: looks }
        : {}),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Die Figurenkarte konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

export async function archivePoseAssets(userId: string, assets: StoryLibraryAsset[]): Promise<number> {
  const ids = assets
    .filter((asset) => isPoseCatalogEntry(asset) || (asset.type === 'character' && !isFigureCard(asset)))
    .filter((asset) => !(asset.tags ?? []).map((tag) => tag.toLowerCase()).includes(ARCHIVE_TAG))
    .map((asset) => asset.id)
  return addStoryAssetTags(userId, ids, [ARCHIVE_TAG])
}

export async function cardsFromNewestSheets(
  userId: string,
  dialogs: Dialog[],
  assets: StoryLibraryAsset[],
): Promise<string[]> {
  const created: string[] = []
  const newest = newestSheetsByName(dialogs)
  for (const pick of newest.values()) {
    if (newestCardByName(assets, pick.name)) continue
    const asset = await saveStoryAsset(userId, {
      type: 'character',
      name: pick.name,
      description: `${pick.name}, Figurenkarte aus dem Figurenbogen.`,
      imageUrl: pick.sheetUrl,
      tags: [FIGURE_CARD_TAG, 'standing-front'],
      prompt: 'Figurenkarte aus dem neuesten Figurenbogen, ohne neu zu malen.',
      legPoseId: 'standing',
      headAngleId: 'front',
      armPoseId: 'relaxed',
    })
    assets.unshift(asset)
    created.push(pick.name)
  }
  return created
}

export async function syncOwnerFigureCards(
  userId: string,
  dialogId?: string,
  profile?: UserProfile | null,
): Promise<FigureCardSyncResult> {
  const assetsStart = await listStoryAssets(userId)
  const beforeVisible = visibleRows(assetsStart)
  const dialogs = await listDialogs(userId)
  const created = await cardsFromNewestSheets(userId, dialogs, assetsStart)
  const archived = await archivePoseAssets(userId, assetsStart)
  let assets = await listStoryAssets(userId)
  let dialog: Dialog | undefined
  let board: FilmStoryboard | undefined
  if (dialogId?.trim()) {
    const loaded = await getDialog(dialogId.trim(), userId, profile)
    if (loaded && isFilmStoryboard(loaded.filmStoryboard)) {
      const shown = normalizeFilmStoryboard(loaded.filmStoryboard)
      const names = storyFigureNames(loaded, shown)
      const cards = cardsToAttach(names, assets, loaded.stageFigureCards, loaded.stageFigures)
      const looks = [...(loaded.stageLooks ?? [])]
      for (const name of names) {
        const card = figureCardOf(cards, name)
        const asset = card?.assetId ? assets.find((item) => item.id === card.assetId) : newestCardByName(assets, name)
        const look = (asset?.description ?? '').trim()
        if (!look || appearanceText(loaded, name).trim()) continue
        const idx = looks.findIndex((item) => sameFigureName(item.name, name))
        if (idx >= 0) looks[idx] = { name, appearance: look }
        else looks.push({ name, appearance: look })
      }
      const changed =
        JSON.stringify(cards) !== JSON.stringify(loaded.stageFigureCards ?? []) ||
        JSON.stringify(looks) !== JSON.stringify(loaded.stageLooks ?? [])
      if (changed) {
        const updated = await updateDialog(
          dialogId.trim(),
          userId,
          { stageFigureCards: cards, stageLooks: looks },
          profile,
        )
        if (updated && isFilmStoryboard(updated.filmStoryboard)) {
          dialog = updated
          board = normalizeFilmStoryboard(updated.filmStoryboard)
        }
      } else {
        dialog = loaded
        board = shown
      }
    }
  }
  assets = await listStoryAssets(userId)
  return {
    dialog,
    board,
    assets,
    figureStories: figureStoryCounts(dialogs),
    created,
    archived,
    beforeVisible,
    afterVisible: visibleRows(assets),
  }
}

export async function drawFigureCard(
  dialogId: string,
  userId: string,
  personName: string,
  profile?: UserProfile | null,
  note?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  let dialog = loaded
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const known = storyFigureNames(dialog, board)
  const canonical = known.find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  if (!appearanceText(dialog, canonical).trim()) {
    dialog = (await suggestOneLook(dialogId, userId, canonical, note, profile)).dialog
  }
  const appearance = appearanceText(dialog, canonical)
  if (!appearance) {
    throw new Error(`Aussehen von ${canonical} fehlt. Die Karte wurde nicht gemalt.`)
  }
  const others = known.filter((item) => !sameFigureName(item, canonical))
  const styleSentence = omitAbsentPeople(
    dialog.stageStyleSentence?.trim() || getStoryStylePrompt(dialog.paintStyleId),
    others,
  )
  const clothing = figureCardOf(dialog.stageFigureCards, canonical)?.clothing
  const prompt = leadWithFix(
    note,
    figureCardPrompt({
      name: canonical,
      styleSentence,
      appearance: omitAbsentPeople(appearanceForPaint(dialog, canonical), others) || appearance,
      clothing,
    }),
  )
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [{ text: prompt }]
  const styleUrl = dialog.stageStyleImageUrl?.trim()
  if (styleUrl) {
    const image = await fetchImageBuffer(styleUrl, 15_000)
    if (image) {
      parts.push({ text: STAGE_BEAUTIFY_STYLE_LINE })
      parts.push({
        inlineData: { mimeType: image.mimeType || 'image/png', data: image.buffer.toString('base64') },
      })
    }
  }
  let painted: Buffer
  try {
    painted = await paintGeminiParts(parts)
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err), { cause: err })
  }
  const cardUrl = await uploadDialogImage(
    `data:image/png;base64,${painted.toString('base64')}`,
    dialogId,
    `karte-${canonical}`,
  )
  const asset = await saveOrReplaceCard(
    userId,
    canonical,
    cardUrl,
    appearance,
    prompt,
    dialog.paintStyleId,
  )
  return attachCardToDialog(dialogId, userId, profile, canonical, asset, clothing, false)
}

export async function uploadFigureCard(
  dialogId: string,
  userId: string,
  personName: string,
  dataUrl: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  if (!dataUrl.trim().startsWith('data:image/')) throw new Error('Bitte ein PNG, JPG oder WebP.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(loaded.filmStoryboard)
  const canonical =
    storyFigureNames(loaded, board).find((item) => sameFigureName(item, name)) ??
    figureNamesOf(loaded).find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const cardUrl = await uploadDialogImage(dataUrl, dialogId, `karte-${canonical}`)
  const appearance = appearanceText(loaded, canonical)
  const asset = await saveOrReplaceCard(
    userId,
    canonical,
    cardUrl,
    appearance,
    'Eigenes Bild als Figurenkarte.',
    loaded.paintStyleId,
  )
  const clothing = figureCardOf(loaded.stageFigureCards, canonical)?.clothing
  return attachCardToDialog(dialogId, userId, profile, canonical, asset, clothing, false)
}

export async function saveFigureClothing(
  dialogId: string,
  userId: string,
  personName: string,
  clothing: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded) throw new Error('Keine Geschichte.')
  const canonical =
    figureNamesOf(loaded).find((item) => sameFigureName(item, name)) ?? name
  const have = figureCardOf(loaded.stageFigureCards, canonical)
  const cards = upsertFigureCard(loaded.stageFigureCards, {
    name: canonical,
    assetId: have?.assetId,
    cardUrl: have?.cardUrl,
    clothing: clothing.replace(/\s+/g, ' ').trim().slice(0, 400),
    declined: have?.declined,
  })
  const updated = await updateDialog(dialogId, userId, { stageFigureCards: cards }, profile)
  if (!updated) throw new Error('Die Kleidung konnte nicht gespeichert werden.')
  return { dialog: updated }
}

export async function setFigureLibraryUse(
  dialogId: string,
  userId: string,
  personName: string,
  useLibrary: boolean,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  const canonical =
    storyFigureNames(loaded, normalizeFilmStoryboard(loaded.filmStoryboard)).find((item) =>
      sameFigureName(item, name),
    ) ?? name
  const have = figureCardOf(loaded.stageFigureCards, canonical)
  if (!useLibrary) {
    const cards = upsertFigureCard(loaded.stageFigureCards, {
      name: canonical,
      clothing: have?.clothing,
      declined: true,
    })
    const updated = await updateDialog(dialogId, userId, { stageFigureCards: cards }, profile)
    if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
      throw new Error('Die Wahl konnte nicht gespeichert werden.')
    }
    return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
  }
  const assets = await listStoryAssets(userId, { type: 'character' })
  const asset = newestCardByName(assets, canonical)
  if (!asset?.imageUrl?.trim()) {
    throw new Error(`Keine Karte für «${canonical}» in der Bibliothek.`)
  }
  return attachCardToDialog(dialogId, userId, profile, canonical, asset, have?.clothing, false)
}

export function catalogPreview(assets: StoryLibraryAsset[]): {
  visible: Array<{ id: string; name: string }>
  archive: number
} {
  const split = splitCardCatalog(assets)
  return {
    visible: visibleRows(split.active),
    archive: split.archive.length,
  }
}

export { figureTemplateUrl }
