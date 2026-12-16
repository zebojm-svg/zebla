/**
 * Stilsatz, Beispielbild und ein leeres Raumbild je Ort.
 * Keine Prüfung, kein zweites Malen von allein.
 */

import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { uploadDialogImage } from './image-storage.js'
import { STAGE_BEAUTIFY_STYLE_LINE, leadWithFix } from '../shared/film-stage-beautify.js'
import { omitAbsentPeople, uniqueNames } from '../shared/film-stage-beautify.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  type FilmStoryboard,
} from '../shared/film-storyboard.js'
import { lineStoryText } from '../shared/film-dialog-native.js'
import { withoutStockPlaceHint } from '../shared/film-place.js'
import { stageCatalog, resolveStagePlace } from '../shared/film-stage-places.js'
import {
  emptyRoomPrompt,
  panelsWithRoomPlates,
  upsertRoomPlate,
} from '../shared/film-stage-rooms.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { getStoryStylePrompt } from '../shared/story-art-styles.js'
import type { Dialog } from '../shared/types.js'

async function loadBoard(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return { dialog, board: normalizeFilmStoryboard(dialog.filmStoryboard) }
}

export async function saveStageStyle(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  input: { sentence?: string; imageBase64?: string },
): Promise<{ dialog: Dialog }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  const patch: {
    stageStyleSentence?: string
    stageStyleImageUrl?: string
  } = {}
  if (input.sentence !== undefined) {
    patch.stageStyleSentence = input.sentence.trim().slice(0, 400)
  }
  if (input.imageBase64) {
    if (input.imageBase64.length > 5_000_000) throw new Error('Das Beispielbild ist zu gross.')
    patch.stageStyleImageUrl = await uploadDialogImage(input.imageBase64, dialogId, 'stil')
  }
  const updated = await updateDialog(dialogId, userId, patch, profile)
  if (!updated) throw new Error('Stil konnte nicht gespeichert werden.')
  return { dialog: updated }
}

export async function drawStageRoom(
  dialogId: string,
  userId: string,
  placeKey: string,
  profile?: UserProfile | null,
  note?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  const catalog = stageCatalog(dialog)
  const place = catalog.find((item) => item.key === placeKey)
  if (!place) throw new Error('Diesen Ort gibt es in der Geschichte nicht.')
  const section = place.key.startsWith('sec:')
    ? dialog.sections.find((item) => item.id === place.key.slice(4))
    : undefined
  const fromSection = section?.lines.map((line) => lineStoryText(line)).filter(Boolean).join(' ') ?? ''
  const fromPanels = board.panels
    .filter((panel) => resolveStagePlace(panel, catalog).key === place.key)
    .map((panel) => withoutStockPlaceHint(panel.settingHint || panel.background.hint || ''))
    .filter(Boolean)
    .join(' ')
  const names = uniqueNames([
    ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
    ...board.panels.flatMap((panel) => panel.placements.map((pl) => pl.name)),
  ])
  const styleSentence = dialog.stageStyleSentence?.trim() || getStoryStylePrompt(dialog.paintStyleId)
  const storyText = (dialog.sections ?? [])
    .flatMap((item) => item.lines.map((line) => lineStoryText(line)))
    .filter(Boolean)
    .join(' ')
    .slice(0, 2000)
  const prompt = leadWithFix(note, emptyRoomPrompt({
    styleSentence,
    label: place.label,
    description: omitAbsentPeople(
      withoutStockPlaceHint((fromSection || fromPanels || place.label).slice(0, 400)),
      names,
    ),
    storyText: omitAbsentPeople(storyText, names),
    storyBrief: omitAbsentPeople((dialog.creationPrompt || dialog.filmPrompt || '').slice(0, 1500), names),
    imageDirection: (dialog.imageDirection ?? '').slice(0, 500),
  }))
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
    throw new Error(stillEditImageErrorDe(err))
  }
  const imageUrl = await uploadDialogImage(
    `data:image/png;base64,${painted.toString('base64')}`,
    dialogId,
    `raum-${place.key.replace(/[^a-zA-Z0-9-]+/g, '-')}`,
  )
  const rooms = upsertRoomPlate(dialog.stageRooms, {
    key: place.key,
    label: place.label,
    imageUrl,
  })
  const fresh = await loadBoard(dialogId, userId, profile)
  const freshCatalog = stageCatalog(fresh.dialog)
  if (!freshCatalog.some((item) => item.key === place.key)) {
    throw new Error('Diesen Ort gibt es nicht mehr.')
  }
  const next: FilmStoryboard = {
    ...fresh.board,
    panels: panelsWithRoomPlates(fresh.board.panels, rooms, freshCatalog),
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    { stageRooms: rooms, filmStoryboard: normalizeFilmStoryboard(next) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Raumbild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}
