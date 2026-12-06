/**
 * Eine Person einmal zeichnen, Posen ausschneiden, ins Regal legen.
 * Keine Prüfung. Die Ausschnitte sind die Vorlage, nicht das fertige Bild.
 */

import sharp from 'sharp'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { uploadDialogImage } from './image-storage.js'
import { saveStoryAsset } from './story-library.js'
import { STAGE_BEAUTIFY_LOOK_LINE, STAGE_BEAUTIFY_STYLE_LINE } from '../shared/film-stage-beautify.js'
import { omitAbsentPeople, uniqueNames } from '../shared/film-stage-beautify.js'
import {
  FIGURE_SHEET_POSES,
  applySheetToPlacements,
  figureSheetPrompt,
  keyFlatCell,
  sameFigureName,
  sheetGridRects,
  type StageFigurePose,
  type StageFigureSheet,
} from '../shared/film-figure-sheet.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { getStoryStylePrompt } from '../shared/story-art-styles.js'
import { isNarratorName, isStageSpeaker, type Dialog } from '../shared/types.js'

export function storyFigureNames(dialog: Dialog, board: FilmStoryboard): string[] {
  const names: string[] = []
  for (const person of dialog.filmInventory?.people ?? []) names.push(person.name)
  for (const panel of board.panels) {
    for (const pl of panel.placements) names.push(pl.name)
  }
  return uniqueNames(names).filter((name) => !isStageSpeaker(name) && !isNarratorName(name))
}

async function sliceSheet(png: Buffer): Promise<Array<Buffer | null>> {
  const meta = await sharp(png).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (width < 32 || height < 32) throw new Error('Das Figurenblatt ist zu klein.')
  const rects = sheetGridRects(width, height)
  const cells: Array<Buffer | null> = []
  for (const rect of rects) {
    const raw = await sharp(png).extract(rect).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const keyed = keyFlatCell(raw.data, raw.info.width, raw.info.height)
    if (keyed.empty || keyed.crop.width < 8 || keyed.crop.height < 8) {
      cells.push(null)
      continue
    }
    cells.push(
      await sharp(Buffer.from(keyed.rgba), {
        raw: { width: raw.info.width, height: raw.info.height, channels: 4 },
      })
        .extract(keyed.crop)
        .png()
        .toBuffer(),
    )
  }
  return cells
}

function lookUrl(board: FilmStoryboard, name: string): string | undefined {
  for (const panel of board.panels) {
    for (const pl of panel.placements) {
      const url = pl.imageUrl?.trim()
      if (url && sameFigureName(pl.name, name)) return url
    }
  }
  return undefined
}

function upsertSheet(sheets: StageFigureSheet[] | null | undefined, sheet: StageFigureSheet): StageFigureSheet[] {
  const next = (sheets ?? []).filter((item) => !sameFigureName(item.name, sheet.name))
  next.push(sheet)
  return next
}

async function posesFromCells(
  userId: string,
  dialogId: string,
  canonical: string,
  cells: Array<Buffer | null>,
  prompt: string,
): Promise<StageFigurePose[]> {
  const poses: StageFigurePose[] = []
  for (let i = 0; i < FIGURE_SHEET_POSES.length; i++) {
    const pose = FIGURE_SHEET_POSES[i]
    const cell = cells[i]
    if (!pose || !cell) continue
    const imageUrl = await uploadDialogImage(
      `data:image/png;base64,${cell.toString('base64')}`,
      dialogId,
      `bogen-${canonical}-${pose.id}`,
    )
    const asset = await saveStoryAsset(userId, {
      type: 'character',
      name: canonical,
      description: `${canonical}, ${pose.label}. Aus dem Figurenbogen, Vorlage für die Bühne.`,
      imageUrl,
      tags: ['figurenbogen', `bogen-${pose.id}`, ...(pose.stagePoseId ? [pose.stagePoseId] : [])],
      legPoseId: pose.legPoseId,
      armPoseId: pose.armPoseId,
      headAngleId: 'front',
      faceExpressionId: pose.face === 'surprised' ? 'surprised' : 'normal',
      prompt: `${prompt}\nCell: ${pose.label}`,
    })
    poses.push({ id: pose.id, label: pose.label, imageUrl, assetId: asset.id })
  }
  return poses
}

async function commitSheet(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  canonical: string,
  sheetUrl: string,
  poses: StageFigurePose[],
  previous: Dialog,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const stand = poses.find((pose) => pose.id === 'steht')
  const sit = poses.find((pose) => pose.id === 'sitzt')
  const sheets = upsertSheet(previous.stageFigures, { name: canonical, sheetUrl, poses })
  const fresh = await getDialog(dialogId, userId, profile)
  if (!fresh || !isFilmStoryboard(fresh.filmStoryboard)) throw new Error('Kein Storyboard.')
  const freshBoard = normalizeFilmStoryboard(fresh.filmStoryboard)
  const next: FilmStoryboard = {
    ...freshBoard,
    panels: freshBoard.panels.map((panel) => ({
      ...panel,
      placements: applySheetToPlacements(
        panel.placements,
        canonical,
        stand ? { imageUrl: stand.imageUrl, assetId: stand.assetId } : undefined,
        sit ? { imageUrl: sit.imageUrl, assetId: sit.assetId } : undefined,
      ),
    })),
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    { stageFigures: sheets, filmStoryboard: normalizeFilmStoryboard(next) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Der Figurenbogen konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

export async function drawFigureSheet(
  dialogId: string,
  userId: string,
  personName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const known = storyFigureNames(dialog, board)
  const canonical = known.find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)

  const others = known.filter((item) => !sameFigureName(item, canonical))
  const styleSentence = omitAbsentPeople(
    dialog.stageStyleSentence?.trim() || getStoryStylePrompt(dialog.paintStyleId),
    others,
  )
  const prompt = figureSheetPrompt({ name: canonical, styleSentence })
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
  const look = lookUrl(board, canonical)
  if (look) {
    const image = await fetchImageBuffer(look, 15_000)
    if (image) {
      parts.push({ text: STAGE_BEAUTIFY_LOOK_LINE })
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
  const sheetUrl = await uploadDialogImage(
    `data:image/png;base64,${painted.toString('base64')}`,
    dialogId,
    `bogen-${canonical}`,
  )
  const cells = await sliceSheet(painted)
  const poses = await posesFromCells(userId, dialogId, canonical, cells, prompt)
  if (!poses.length) throw new Error('Die Posen liessen sich nicht ausschneiden. Nochmals versuchen.')
  return commitSheet(dialogId, userId, profile, canonical, sheetUrl, poses, dialog)
}

/** Dasselbe Blatt noch einmal schneiden. Zeichnet nicht neu. */
export async function recutFigureSheet(
  dialogId: string,
  userId: string,
  personName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const known = storyFigureNames(dialog, normalizeFilmStoryboard(dialog.filmStoryboard))
  const canonical = known.find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, canonical))
  const sheetUrl = sheet?.sheetUrl?.trim()
  if (!sheetUrl) throw new Error('Zuerst den Figurenbogen zeichnen.')
  const image = await fetchImageBuffer(sheetUrl, 20_000)
  if (!image) throw new Error('Das Figurenblatt konnte nicht geladen werden.')
  const cells = await sliceSheet(image.buffer)
  const poses = await posesFromCells(userId, dialogId, canonical, cells, 'Figurenbogen neu ausgeschnitten.')
  if (!poses.length) throw new Error('Die Posen liessen sich nicht ausschneiden. Nochmals versuchen.')
  return commitSheet(dialogId, userId, profile, canonical, sheetUrl, poses, dialog)
}
