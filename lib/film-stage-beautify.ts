/**
 * Bühne als PNG bauen, Gemini zeichnet sie neu, Übernehmen speichert das Bild.
 * Keine Prüfung, kein zweites Malen von allein.
 */

import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { chatJsonWithImages } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { matchColorsTo } from './film-color-match.js'
import { cutLivingPatch, storedPatch } from './film-living-patches.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { uploadDialogImage } from './image-storage.js'
import { ARRANGE_CANVAS, arrangeLayersFromPanel, sourceCropPixels } from '../shared/film-still-arrange.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from '../shared/film-storyboard.js'
import {
  objectNotesForPicture,
  omitAbsentPeople,
  placeOrderLine,
  planBeautifyRefs,
  planShoulderRefs,
  shoulderHeadsSideBySide,
  shoulderParts,
  shoulderPrompt,
  stageBeautifyParts,
  STAGE_BEAUTIFY_STAGE_LINE,
  leadWithFix,
  stageBeautifyPrompt,
  stageLayoutKey,
  uniqueNames,
  type PlannedBeautifyRef,
} from '../shared/film-stage-beautify.js'
import { reviewPaintOrder, storyLinesFor } from './film-paint-review.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { sameFigureName, shownPlacementAction } from '../shared/film-figure-sheet.js'
import { appearanceForPaint, figureCardOf, figureSourceKind, figureTemplateUrl } from '../shared/film-figure-card.js'
import { wearColorName, wearColorsFor, WEAR_TINT_ALPHA, WEAR_TINT_TOP } from '../shared/film-figure-look.js'
import { puppetLabelSvg, puppetSvg, PUPPET_FALLBACK } from '../shared/film-puppet.js'
import { personFieldAction, scenePlanRows } from '../shared/film-stage-plan.js'
import { watchBase } from '../shared/film-stage-scene.js'
import { briefPaintLine, briefWantsFigure, briefWantsStyle, groundBriefOf } from '../shared/film-drehbuch.js'
import {
  livingClosedPrompt,
  livingMouthPrompt,
  livingPrompt,
  livingRoundPrompt,
  patchFor,
  livingSameExcept,
  writeBenchMouth,
  type LivingPart,
  type LivingPatch,
  type LivingPatches,
  type StageMimicShot,
  mimicEditHolds,
  mimicFacePreface,
  mimicPrompt,
  cropToOutputFrame,
  mimicSeatCrop,
  writeMimicLiving,
  writeMimicShot,
  type MimicMood,
} from '../shared/film-mimic.js'
import {
  acceptedShoulderUrl,
  boxesForMimic,
  boxesForShoulder,
  isAnimalFigure,
  namesOnStage,
  sceneCastMode,
  placeSheetGuests,
  sheetGuestsForScene,
  shoulderViews,
  withoutUnplannedFigures,
  stageSceneGroups,
  writeShoulderShot,
} from '../shared/film-stage-scene.js'
import { STAGE_PLACE_MISSING, stageCatalog, stagePlaceForPanel } from '../shared/film-stage-places.js'
import {
  clearRoomStamm,
  rememberRoomStamm,
  replaceRoomStamm,
  drawnRoomRef,
  panelWithPlace,
} from '../shared/film-stage-rooms.js'
import { getStoryStylePrompt } from '../shared/story-art-styles.js'
import type { Dialog } from '../shared/types.js'
import {
  lineIdsForPanelGroup,
  mergeStoryStamp,
  storyStampForDialog,
} from '../shared/film-story-stamp.js'

export type StagePiece = {
  buffer: Buffer
  x: number
  y: number
  width: number
  height: number
  flip?: boolean
  z: number
}

export async function compositeStagePng(pieces: StagePiece[]): Promise<Buffer> {
  const overlays: sharp.OverlayOptions[] = []
  for (const piece of [...pieces].sort((a, b) => a.z - b.z)) {
    const width = Math.max(1, Math.round(piece.width))
    const height = Math.max(1, Math.round(piece.height))
    let pipeline = sharp(piece.buffer).resize(width, height, { fit: 'fill' }).ensureAlpha()
    if (piece.flip) pipeline = pipeline.flop()
    overlays.push({
      input: await pipeline.png().toBuffer(),
      left: Math.round(piece.x),
      top: Math.round(piece.y),
    })
  }
  if (!overlays.length) throw new Error('Die Bühne ist leer.')
  return sharp({
    create: {
      width: ARRANGE_CANVAS.width,
      height: ARRANGE_CANVAS.height,
      channels: 4,
      background: { r: 236, g: 236, b: 236, alpha: 1 },
    },
  })
    .composite(overlays)
    .png()
    .toBuffer()
}

async function tintWear(buffer: Buffer, hex: string): Promise<Buffer> {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return buffer
  const n = Number.parseInt(match[1], 16)
  const red = (n >> 16) & 255
  const green = (n >> 8) & 255
  const blue = n & 255
  const raw = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const data = Buffer.from(raw.data)
  const y0 = Math.floor(raw.info.height * WEAR_TINT_TOP)
  for (let y = y0; y < raw.info.height; y++) {
    for (let x = 0; x < raw.info.width; x++) {
      const i = (y * raw.info.width + x) * 4
      if (data[i + 3] < 16) continue
      data[i] = Math.round(data[i] * (1 - WEAR_TINT_ALPHA) + red * WEAR_TINT_ALPHA)
      data[i + 1] = Math.round(data[i + 1] * (1 - WEAR_TINT_ALPHA) + green * WEAR_TINT_ALPHA)
      data[i + 2] = Math.round(data[i + 2] * (1 - WEAR_TINT_ALPHA) + blue * WEAR_TINT_ALPHA)
    }
  }
  return sharp(data, {
    raw: { width: raw.info.width, height: raw.info.height, channels: 4 },
  })
    .png()
    .toBuffer()
}

async function svgPng(svg: string): Promise<Buffer> {
  return sharp(Buffer.from(svg)).png().toBuffer()
}

async function renderStageMockup(
  panel: FilmStoryboardPanel,
  dialog?: Dialog,
  board?: FilmStoryboard,
): Promise<Buffer> {
  const wear = dialog ? wearColorsFor(dialog, panel.placements.map((pl) => pl.name)) : []
  const poses =
    dialog && board
      ? (scenePlanRows(dialog, board).rows.find((row) => row.panelId === panel.id)?.people ?? []).map(
          (person) => ({ name: person.name, pose: person.pose }),
        )
      : []
  const layers = arrangeLayersFromPanel(panel, ARRANGE_CANVAS.width, ARRANGE_CANVAS.height, wear, poses)
  if (!layers.length) throw new Error('Die Bühne ist leer.')
  const pieces: StagePiece[] = []
  for (const layer of layers) {
    if (layer.puppet) {
      const color = layer.wearColor || PUPPET_FALLBACK
      let buffer = await svgPng(puppetSvg(layer.puppet, color, layer.width, layer.height))
      if (layer.flip) buffer = await sharp(buffer).flop().png().toBuffer()
      pieces.push({
        buffer,
        x: layer.x,
        y: layer.y,
        width: layer.width,
        height: layer.height,
        z: layer.zIndex,
      })
      const name = layer.puppetName?.trim()
      if (name) {
        const labelH = Math.max(18, Math.round(layer.width * 0.22))
        pieces.push({
          buffer: await svgPng(puppetLabelSvg(name, layer.width)),
          x: layer.x,
          y: Math.max(0, layer.y - labelH * 0.15),
          width: layer.width,
          height: labelH,
          z: layer.zIndex + 1,
        })
      }
      continue
    }
    const got = layer.src ? await fetchImageBuffer(layer.src, 15_000) : null
    if (!got) continue
    let buffer = got.buffer
    const meta = await sharp(buffer).metadata()
    const crop = sourceCropPixels(meta.width ?? 0, meta.height ?? 0, layer.sourceCrop)
    if (crop) buffer = await sharp(buffer).extract(crop).png().toBuffer()
    if (layer.wearColor && layer.id.startsWith('fig-')) buffer = await tintWear(buffer, layer.wearColor)
    pieces.push({
      buffer,
      x: layer.x,
      y: layer.y,
      width: layer.width,
      height: layer.height,
      flip: layer.flip,
      z: layer.zIndex,
    })
  }
  if (!pieces.length) throw new Error('Die Bilder der Bühne konnten nicht geladen werden.')
  return compositeStagePng(pieces)
}

export function peopleOnThisStage(
  panel: FilmStoryboardPanel,
  dialog?: Dialog,
): { names: string[]; people: Array<{ url: string; name: string; colorName?: string; clothing?: string }> } {
  const names: string[] = []
  const people: Array<{ url: string; name: string; colorName?: string; clothing?: string }> = []
  const seen = new Set<string>()
  for (const pl of panel.placements) {
    const name = pl.name.trim()
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    names.push(name)
    const url = dialog ? figureTemplateUrl(dialog, name) : ''
    if (!url) continue
    const colorName = wearColorName(dialog ? wearColorsFor(dialog, [name])[0]?.color : undefined)
    const animal = dialog ? isAnimalFigure(dialog, name) : false
    const fromCard = dialog ? figureSourceKind(dialog, name) === 'card' : false
    const clothing = dialog ? figureCardOf(dialog.stageFigureCards, name)?.clothing?.trim() ?? '' : ''
    people.push({
      ...(clothing ? { clothing } : {}),
      url,
      name,
      ...(colorName ? { colorName } : {}),
      ...(animal ? { animal: true } : {}),
      ...(fromCard ? { fromCard: true } : {}),
    })
  }
  return { names: uniqueNames(names), people }
}

function absentPeople(dialog: Dialog, board: FilmStoryboard, onStage: string[]): string[] {
  const here = new Set(onStage.map((name) => name.toLowerCase()))
  const names: string[] = []
  for (const person of dialog.filmInventory?.people ?? []) names.push(person.name)
  for (const panel of board.panels) {
    for (const pl of panel.placements) names.push(pl.name)
  }
  return uniqueNames(names).filter((name) => !here.has(name.toLowerCase()))
}

/** Wer laut Szenenplan in diesen Bildern ist. Undefined heisst: kein Plan. */
function plannedNamesOf(dialog: Dialog, board: FilmStoryboard, panelIds: string[]): string[] | undefined {
  const rows = scenePlanRows(dialog, board).rows.filter((row) => panelIds.includes(row.panelId))
  const names = uniqueNames(rows.flatMap((row) => row.people.map((person) => person.name)))
  return names.length ? names : undefined
}

function storyLineOf(dialog: Dialog, panel: FilmStoryboardPanel): string {
  const id = panel.lineIds?.[0]
  if (!id) return ''
  for (const section of dialog.sections ?? []) {
    const line = section.lines.find((item) => item.id === id)
    if (line) return (line.nativeText || line.text || '').trim()
  }
  return ''
}

function planKeyFor(dialog: Dialog, board: FilmStoryboard, panelId: string): string {
  return scenePlanRows(dialog, board).rows.find((row) => row.panelId === panelId)?.placeKey ?? ''
}

export function placeOf(dialog: Dialog, board: FilmStoryboard, panel: FilmStoryboardPanel) {
  return stagePlaceForPanel(panel, stageCatalog(dialog), planKeyFor(dialog, board, panel.id))
}

function promptForPanel(
  dialog: Dialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  placeLabel: string,
): string {
  const onStage = peopleOnThisStage(panel)
  const absent = absentPeople(dialog, board, onStage.names)
  const lineText = [panel.caption, panel.imageCue].filter((part) => part?.trim()).join('. ')
  const storyLine = storyLineOf(dialog, panel) || lineText
  const objectNotes = omitAbsentPeople(
    objectNotesForPicture({
      typed: panel.stageThings,
      propNames: (dialog.filmInventory?.props ?? []).map((prop) => prop.nameDe),
      lineText: storyLine,
    }),
    absent,
  )
  const room = omitAbsentPeople(placeOrderLine(placeLabel, objectNotes), absent)
  const ownSentence = dialog.stageStyleSentence?.trim()
  const planned = scenePlanRows(dialog, board).rows.find((row) => row.panelId === panel.id)?.people ?? []
  const actions = panel.placements
    .map((pl) => ({
      name: pl.name,
      action: omitAbsentPeople(
        shownPlacementAction({
          action: personFieldAction(planned, pl.name, pl.action),
          poseId: pl.poseId,
          poseHint: pl.poseHint,
          poseTexts: poseTextsFor(dialog, pl.name),
          lineText,
        }),
        absent,
      ),
    }))
  return stageBeautifyPrompt({
    styleSentence: ownSentence || getStoryStylePrompt(dialog.paintStyleId),
    roomDescription: room,
    objectNotes,
    peopleNames: onStage.names,
    actions,
    appearances: onStage.names
      .map((name) => ({ name, appearance: appearanceForPaint(dialog, name) }))
      .filter((item) => item.appearance),
  })
}

function poseTextsFor(dialog: Dialog, name: string): string[] {
  const plan = (dialog.stageFigurePoses ?? []).find((item) => sameFigureName(item.name, name))
  const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
  return [
    ...(plan?.poses ?? []).map((pose) => pose.text),
    ...(sheet?.poses ?? []).map((pose) => pose.text || pose.label),
  ]
}

async function loadPlannedRefs(
  planned: PlannedBeautifyRef[],
): Promise<Array<{ preface: string; mimeType: string; data: string }>> {
  const loaded: Array<{ preface: string; mimeType: string; data: string }> = []
  for (const ref of planned) {
    const got = await fetchImageBuffer(ref.url, 15_000)
    if (!got) continue
    let buffer = got.buffer
    let mimeType = got.mimeType || 'image/png'
    if (ref.small) {
      buffer = await sharp(buffer).resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).png().toBuffer()
      mimeType = 'image/png'
    }
    loaded.push({
      preface: ref.preface,
      mimeType,
      data: buffer.toString('base64'),
    })
  }
  return loaded
}

export async function uploadPng(buffer: Buffer, path: string): Promise<string> {
  const { savePublicImage } = await import('./image-storage.js')
  return savePublicImage(buffer, path, 'image/png')
}

export async function loadOwnedBoard(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return { dialog, board: normalizeFilmStoryboard(dialog.filmStoryboard) }
}

async function saveBoard(
  dialogId: string,
  userId: string,
  board: FilmStoryboard,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const updated = await updateDialog(
    dialogId,
    userId,
    { filmStoryboard: normalizeFilmStoryboard(board) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Bild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

function withPanel(
  board: FilmStoryboard,
  panelId: string,
  patch: Partial<FilmStoryboardPanel>,
): FilmStoryboard {
  if (!board.panels.some((panel) => panel.id === panelId)) throw new Error('Dieses Bild gibt es nicht.')
  return {
    ...board,
    updatedAt: new Date().toISOString(),
    panels: board.panels.map((panel) => {
      if (panel.id !== panelId) return panel
      const next: FilmStoryboardPanel = { ...panel, ...patch }
      for (const key of Object.keys(patch) as (keyof FilmStoryboardPanel)[]) {
        if (patch[key] === undefined) delete next[key]
      }
      return next
    }),
  }
}

/** Frisch lesen und nur dieses eine Bild anfassen, direkt vor dem Schreiben. */
export async function savePanelPatch(
  dialogId: string,
  userId: string,
  panelId: string,
  profile: UserProfile | null | undefined,
  patch: (panel: FilmStoryboardPanel) => Partial<FilmStoryboardPanel>,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { board } = await loadOwnedBoard(dialogId, userId, profile)
  const panel = board.panels.find((item) => item.id === panelId)
  if (!panel) throw new Error('Dieses Bild gibt es nicht.')
  return saveBoard(dialogId, userId, withPanel(board, panelId, patch(panel)), profile)
}

export async function assertStagePlaceDrawn(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<void> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const panel = board.panels.find((item) => item.id === panelId)
  if (!panel) throw new Error('Dieses Bild gibt es nicht.')
  const place = placeOf(dialog, board, panel)
  if (!drawnRoomRef(dialog.stageRooms, place.key).url) throw new Error(STAGE_PLACE_MISSING)
}

export async function beautifyFilmStage(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
  sceneBase = false,
  note?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard; previewUrl: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const found = board.panels.find((item) => item.id === panelId)
  if (!found) throw new Error('Dieses Bild gibt es nicht.')
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(found.id))
  const master = board.panels.find((item) => item.id === group?.panelIds[0]) ?? found
  const panel = sceneBase ? master : found
  const place = placeOf(dialog, board, panel)
  const room = drawnRoomRef(dialog.stageRooms, place.key)
  if (!room.url) throw new Error(STAGE_PLACE_MISSING)
  const staged = panel.stagePlaceKey === place.key ? panel : panelWithPlace(panel, place, dialog.stageRooms)
  const guestIds = sceneBase ? (group?.panelIds ?? [panel.id]) : []
  const planned = sceneBase ? plannedNamesOf(dialog, board, guestIds) : undefined
  const sceneCast = <T extends FilmStoryboardPanel>(base: T): T =>
    sceneBase
      ? placeSheetGuests(
          withoutUnplannedFigures(base, planned, dialog.stageFigures, dialog.stageFigureCards),
          sheetGuestsForScene(dialog, board.panels, guestIds, planned),
        )
      : base
  const withGuests = sceneCast(staged)
  const onStage = peopleOnThisStage(withGuests, dialog)
  // Drehbuch: der Auftrag dieses Grundbilds und welche Vorlagen mitgehen. Ohne Drehbuch wie bisher.
  const brief = sceneBase ? groundBriefOf(watchBase(dialog, board, panel.id)?.holder ?? master) : undefined
  const stage = await renderStageMockup(withGuests, dialog, board)
  const refs = await loadPlannedRefs(
    planBeautifyRefs({
      roomUrl: room.url,
      roomIsStamm: room.isStamm,
      people: onStage.people.filter((person) => briefWantsFigure(brief, person.name)),
      styleUrl: briefWantsStyle(brief) ? (dialog.stageStyleImageUrl ?? undefined) : undefined,
    }),
  )
  const briefLine = briefPaintLine(brief)
  const basePrompt = promptForPanel(dialog, board, withGuests, place.label)
  const order = leadWithFix(note, briefLine ? `${basePrompt} ${briefLine}` : basePrompt)
  // Leo schaut den Auftrag und die Vorlagen an, bevor gemalt wird.
  const shownIds = new Set(sceneBase ? guestIds : [panel.id])
  const review = await reviewPaintOrder({
    what: sceneBase ? 'Grundbild der Szene' : 'Bild',
    story: storyLinesFor(dialog, board.panels.filter((item) => shownIds.has(item.id)).flatMap((item) => item.lineIds ?? [])),
    prompt: order,
    refs: [
      ...refs.map((ref) => ({ label: ref.preface.slice(0, 200), mimeType: ref.mimeType, data: ref.data })),
      { label: STAGE_BEAUTIFY_STAGE_LINE, mimeType: 'image/png', data: stage.toString('base64') },
    ],
  })
  const parts = stageBeautifyParts({
    prompt: review.hint ? `Director's note: ${review.hint}\n${order}` : order,
    refs,
    stage: { mimeType: 'image/png', data: stage.toString('base64') },
  })
  let painted: Buffer
  try {
    painted = await paintGeminiParts(parts, sceneBase ? '4K' : undefined)
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err))
  }
  const previewUrl = await uploadPng(
    painted,
    `film-stills/${dialogId}/buehne-${panelId}-${randomUUID()}.png`,
  )
  const saved = await savePanelPatch(dialogId, userId, panel.id, profile, (fresh) => {
    const nextPlace = placeOf(dialog, board, fresh)
    const guests = sceneCast(fresh)
    const patch: Partial<FilmStoryboardPanel> = sceneBase
      ? { stageSceneBasePendingUrl: previewUrl }
      : { stageBeautifyPendingUrl: previewUrl }
    if (guests.placements !== fresh.placements) patch.placements = guests.placements
    if (fresh.stagePlaceKey !== nextPlace.key && nextPlace.label !== 'Ort') {
      const placed = panelWithPlace(fresh, nextPlace, dialog.stageRooms)
      patch.stagePlaceKey = placed.stagePlaceKey
      patch.settingHint = placed.settingHint
      patch.background = placed.background
    }
    return patch
  })
  return { ...saved, previewUrl }
}

export async function acceptFilmStageBeautify(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const panel = board.panels.find((item) => item.id === panelId)
  if (!panel) throw new Error('Dieses Bild gibt es nicht.')
  const url = panel.stageBeautifyPendingUrl?.trim()
  if (!url) throw new Error('Kein Vorschlag zum Übernehmen.')
  const place = placeOf(dialog, board, panel)
  const next = withPanel(board, panelId, {
    stageBeautifyUrl: url,
    stageBeautifyOwn: true,
    storyStamp: mergeStoryStamp(
      panel.storyStamp,
      storyStampForDialog(dialog, panel.lineIds ?? []),
    ),
    stageBeautifyPendingUrl: undefined,
    stageBeautifyLayout: stageLayoutKey({
      backgroundUrl: panel.background.imageUrl,
      placements: panel.placements,
      things: panel.stageThings,
      splitY: panel.stageSplitY,
    }),
    stillUrl: url,
    stillError: undefined,
  })
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      filmStoryboard: normalizeFilmStoryboard(next),
      stageRooms: rememberRoomStamm(dialog.stageRooms, place, url),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Bild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

async function saveStageRooms(
  dialogId: string,
  userId: string,
  stageRooms: Dialog['stageRooms'],
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const updated = await updateDialog(dialogId, userId, { stageRooms }, profile)
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Stammbild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

export async function takeFilmStageStamm(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const panel = board.panels.find((item) => item.id === panelId)
  if (!panel) throw new Error('Dieses Bild gibt es nicht.')
  const url = panel.stageBeautifyUrl?.trim()
  if (!url) throw new Error('Dieses Bild ist noch nicht übernommen.')
  const place = placeOf(dialog, board, panel)
  return saveStageRooms(dialogId, userId, replaceRoomStamm(dialog.stageRooms, place, url), profile)
}

export async function clearFilmStageStamm(
  dialogId: string,
  userId: string,
  placeKey: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog } = await loadOwnedBoard(dialogId, userId, profile)
  return saveStageRooms(dialogId, userId, clearRoomStamm(dialog.stageRooms, placeKey), profile)
}

export async function discardFilmStageBeautify(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  return savePanelPatch(dialogId, userId, panelId, profile, () => ({
    stageBeautifyPendingUrl: undefined,
  }))
}

export async function acceptStageSceneBase(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const found = board.panels.find((item) => item.id === panelId)
  if (!found) throw new Error('Dieses Bild gibt es nicht.')
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(found.id))
  const master = board.panels.find((item) => item.id === group?.panelIds[0]) ?? found
  const url = master.stageSceneBasePendingUrl?.trim()
  if (!url) throw new Error('Kein Vorschlag zum Übernehmen.')
  const place = placeOf(dialog, board, master)
  const groupIds = group?.panelIds ?? [master.id]
  const stamp = storyStampForDialog(dialog, lineIdsForPanelGroup(board, groupIds))
  let next = withPanel(board, master.id, {
    stageSceneBaseUrl: url,
    stageSceneBasePendingUrl: undefined,
    storyStamp: mergeStoryStamp(master.storyStamp, stamp),
    ...facesForNewBase(master, url),
  })
  for (const id of groupIds) {
    if (id === master.id) continue
    const panel = next.panels.find((item) => item.id === id)
    if (!panel) continue
    next = withPanel(next, id, { storyStamp: mergeStoryStamp(panel.storyStamp, stamp) })
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      filmStoryboard: normalizeFilmStoryboard(next),
      stageRooms: rememberRoomStamm(dialog.stageRooms, place, url),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Grundbild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/**
 * Mimik, Lebendig und Münder sind Ausschnitte aus dem Grundbild. Kommt ein neues Grundbild,
 * passen sie nicht mehr: weg damit, der Wegweiser zeigt die Mimik dann wieder als offen.
 */
export function facesForNewBase(
  master: Pick<FilmStoryboardPanel, 'stageSceneBaseUrl'>,
  url: string,
): Partial<FilmStoryboardPanel> {
  if ((master.stageSceneBaseUrl?.trim() || '') === url.trim()) return {}
  return { stageMimicShots: [], stageBenchMouths: [] }
}

const UPLOAD_TYPES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])
const UPLOAD_MAX = 20 * 1024 * 1024

export async function acceptUploadedSceneBase(
  dialogId: string,
  userId: string,
  panelId: string,
  dataUrl: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const match = dataUrl.trim().match(/^data:([^;]+);base64,(.+)$/)
  if (!match) throw new Error('Bitte ein PNG, JPG oder WebP.')
  const mime = match[1].toLowerCase()
  if (!UPLOAD_TYPES.has(mime)) throw new Error('Bitte ein PNG, JPG oder WebP.')
  const bytes = Buffer.from(match[2], 'base64')
  if (bytes.length > UPLOAD_MAX) throw new Error('Das Bild ist grösser als 20 MB.')
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const found = board.panels.find((item) => item.id === panelId)
  if (!found) throw new Error('Dieses Bild gibt es nicht.')
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(found.id))
  const master = board.panels.find((item) => item.id === group?.panelIds[0]) ?? found
  const url = await uploadDialogImage(dataUrl.trim(), dialogId, `grund-${master.id}`)
  const place = placeOf(dialog, board, master)
  const next = withPanel(board, master.id, {
    stageSceneBaseUrl: url,
    stageSceneBasePendingUrl: undefined,
    ...facesForNewBase(master, url),
  })
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      filmStoryboard: normalizeFilmStoryboard(next),
      stageRooms: rememberRoomStamm(dialog.stageRooms, place, url),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Grundbild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

export function planSeatText(dialog: Dialog, board: FilmStoryboard, master: FilmStoryboardPanel): string {
  const rows = scenePlanRows(dialog, board).rows
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(master.id))
  const ids = new Set(group?.panelIds ?? [master.id])
  return rows
    .filter((row) => ids.has(row.panelId))
    .flatMap((row) => row.people.map((person) => person.action))
    .join(' ')
}

function planPose(
  dialog: Dialog,
  board: FilmStoryboard,
  master: FilmStoryboardPanel,
  name: string,
): 'sitzt' | 'steht' | undefined {
  const rows = scenePlanRows(dialog, board).rows
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(master.id))
  const ids = [master.id, ...(group?.panelIds ?? []).filter((id) => id !== master.id)]
  for (const id of ids) {
    const hit = rows.find((row) => row.panelId === id)?.people.find((person) => sameFigureName(person.name, name))
    if (hit?.pose === 'sitzt' || hit?.pose === 'steht') return hit.pose
  }
  return undefined
}

export function sceneMasterOf(dialog: Dialog, board: FilmStoryboard, panelId: string) {
  const found = board.panels.find((item) => item.id === panelId)
  if (!found) return undefined
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(found.id))
  return board.panels.find((item) => item.id === group?.panelIds[0]) ?? found
}

export async function assertShoulderReady(
  dialogId: string,
  userId: string,
  panelId: string,
  faceName: string,
  profile?: UserProfile | null,
): Promise<void> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  if (!master.stageSceneBaseUrl?.trim()) throw new Error('Zuerst das Grundbild übernehmen.')
  const humans = namesOnStage(master.placements).filter((name) => !isAnimalFigure(dialog, name))
  if (humans.length !== 2) {
    throw new Error('Blickwinkel über die Schulter gibt es bei zwei Personen.')
  }
  const views = shoulderViews(boxesForShoulder(master.stagePeopleBoxes ?? [], humans))
  if (views.length !== 2) throw new Error('Zuerst unter Mehr die Personen im Grundbild finden.')
  if (!views.some((view) => sameFigureName(view.faceName, faceName))) {
    throw new Error('Blickwinkel über die Schulter gibt es bei zwei Personen.')
  }
}

export async function paintShoulderShot(
  dialogId: string,
  userId: string,
  panelId: string,
  faceName: string,
  profile?: UserProfile | null,
  note?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard; previewUrl: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const baseUrl = master.stageSceneBaseUrl?.trim() || ''
  if (!baseUrl) throw new Error('Zuerst das Grundbild übernehmen.')
  const humans = namesOnStage(master.placements).filter((name) => !isAnimalFigure(dialog, name))
  if (humans.length !== 2) {
    throw new Error('Blickwinkel über die Schulter gibt es bei zwei Personen.')
  }
  const views = shoulderViews(boxesForShoulder(master.stagePeopleBoxes ?? [], humans))
  const view = views.find((item) => sameFigureName(item.faceName, faceName))
  if (!view || views.length !== 2) throw new Error('Zuerst unter Mehr die Personen im Grundbild finden.')
  const place = placeOf(dialog, board, master)
  const onStage = peopleOnThisStage(master, dialog)
  const sheet = (name: string) => onStage.people.find((person) => sameFigureName(person.name, name))
  const face = sheet(view.faceName)
  const foreground = sheet(view.foregroundName)
  const placeLabel = placeOrderLine(place.label, master.stageThings)
  const sceneText = planSeatText(dialog, board, master)
  const bench = `${placeLabel}\n${sceneText}`.toLowerCase().includes('bank')
  const otherUrl = acceptedShoulderUrl(master.stageShoulderShots, view.foregroundName)
  const planned = planShoulderRefs({
    baseUrl,
    faceName: view.faceName,
    faceUrl: face?.url,
    faceColor: face?.colorName,
    foregroundName: view.foregroundName,
    foregroundUrl: foreground?.url,
    foregroundColor: foreground?.colorName,
    reverseUrl: bench ? otherUrl : '',
  })
  const images: Array<{ preface: string; mimeType: string; data: string }> = []
  for (const ref of planned) {
    const got = await fetchImageBuffer(ref.url, 15_000)
    if (!got) {
      if (ref.role === 'base') throw new Error('Das Grundbild lässt sich nicht lesen.')
      continue
    }
    images.push({ preface: ref.preface, mimeType: got.mimeType || 'image/png', data: got.buffer.toString('base64') })
  }
  const poseOf = (name: string) => planPose(dialog, board, master, name)
  const parts = shoulderParts({
    prompt: leadWithFix(note, shoulderPrompt({
      faceName: view.faceName,
      foregroundName: view.foregroundName,
      placeLabel,
      sceneText,
      foregroundOnLeft: view.foregroundOnLeft,
      sideBySide: shoulderHeadsSideBySide(master.stagePeopleBoxes ?? []),
      facePose: poseOf(view.faceName),
      foregroundPose: poseOf(view.foregroundName),
    })),
    images,
  })
  let painted: Buffer
  try {
    painted = await paintGeminiParts(parts, '4K')
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err))
  }
  const previewUrl = await uploadPng(painted, `film-stills/${dialogId}/schulter-${randomUUID()}.png`)
  const saved = await savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageShoulderShots: writeShoulderShot(
      fresh.stageShoulderShots,
      { faceName: view.faceName, foregroundName: view.foregroundName, pendingUrl: previewUrl },
      'pending',
    ),
  }))
  return { ...saved, previewUrl }
}

/** Kleine Ausschnitte hochrechnen, damit die Bearbeitung nicht aus Pixeln rät. */
async function upscaleCrop(buffer: Buffer): Promise<Buffer> {
  const meta = await sharp(buffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  const long = Math.max(width, height)
  if (long >= 1280 || long < 8) return buffer
  const scale = Math.min(3, 1280 / long)
  return sharp(buffer)
    .resize({
      width: Math.max(2, Math.round(width * scale)),
      height: Math.max(2, Math.round(height * scale)),
      kernel: sharp.kernel.lanczos3,
    })
    .png()
    .toBuffer()
}

/** true, wenn die Person noch sitzt, die Bank da ist und die Hand nicht am Gesicht. Bei einem Fehler gilt es als nicht bestanden. */
async function mimicKeepsSeat(crop: Buffer, painted: Buffer): Promise<boolean> {
  try {
    const small = async (buf: Buffer) =>
      sharp(buf).resize({ width: 512, withoutEnlargement: true }).jpeg({ quality: 60 }).toBuffer()
    const [left, right] = await Promise.all([small(crop), small(painted)])
    const answer = await chatJsonWithImages<{
      sitzt?: unknown
      bank?: unknown
      handWeg?: unknown
      doppelt?: unknown
      felder?: unknown
    }>(
      'Du vergleichst zwei Bilder. Das erste ist der Ausschnitt aus dem Grundbild, das zweite die Bearbeitung. Nur JSON, kein neues Bild.',
      'Sitzt die Person noch an derselben Stelle? Ist die Bank noch da? Ist keine Hand am Gesicht oder am Ohr? Kommt eine Person doppelt vor? Ist es ein Bild aus mehreren Feldern? Antworte {"sitzt":true,"bank":true,"handWeg":true,"doppelt":false,"felder":false}. Setze false, wo es nicht stimmt. doppelt ist true, wenn dieselbe Person zweimal im Bild ist. felder ist true, wenn das Bild aus mehreren Feldern besteht.',
      [
        { mimeType: 'image/jpeg', data: left.toString('base64') },
        { mimeType: 'image/jpeg', data: right.toString('base64') },
      ],
      { temperature: 0, timeoutMs: 40_000, timeoutMessage: 'Die Mimik liess sich nicht prüfen.' },
    )
    return mimicEditHolds(answer)
  } catch {
    return false
  }
}

/**
 * Lebendig-Fassung einer Mimik so gross wie die Vorlage, damit beim Wechseln nichts unscharf flackert.
 * Neue Mimik ist 1K vom günstigen Modell, ihre Fassungen auch. Ältere 4K-Mimik bekommt weiter 4K.
 */
async function paintLikeSource(parts: Parameters<typeof paintGeminiParts>[0], source: Buffer): Promise<Buffer> {
  const width = (await sharp(source).metadata().catch(() => ({ width: 0 }))).width ?? 0
  const painted = width > 1600 ? await paintGeminiParts(parts, '4K') : await paintGeminiParts(parts, undefined, { lite: true })
  return matchColorsTo(painted, source)
}

export async function paintMimicShot(
  dialogId: string,
  userId: string,
  panelId: string,
  name: string,
  mood: MimicMood,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; previewUrl: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const baseUrl = master.stageSceneBaseUrl?.trim() || ''
  if (!baseUrl) throw new Error('Zuerst das Grundbild übernehmen.')
  const cast = sceneCastMode(dialog, board, master.id)
  if (!cast.mimic) throw new Error('Mimik gibt es, wenn jemand in der Szene spricht.')
  if (mood !== 'spricht' && mood !== 'hoert' && mood !== 'denkt') throw new Error('Diese Mimik gibt es nicht.')
  // Zuhören und Nachdenken gibt es auch für Personen, die in der Szene nur dabei sind (Reaktionen der Kamera-Regie).
  const allowed =
    mood === 'spricht'
      ? cast.speakers
      : [...cast.speakers, ...cast.humans.filter((person) => !cast.speakers.some((have) => sameFigureName(have, person)))]
  if (!allowed.some((person) => sameFigureName(person, name))) {
    throw new Error(
      mood === 'spricht' ? 'Diese Person spricht in der Szene nicht.' : 'Diese Person ist in der Szene nicht im Bild.',
    )
  }
  const box = boxesForMimic(master.stagePeopleBoxes ?? [], allowed).find((item) =>
    sameFigureName(item.name, name),
  )
  if (!box) throw new Error(`${name} wurde im Grundbild nicht gefunden.`)
  const got = await fetchImageBuffer(baseUrl, 15_000)
  if (!got) throw new Error('Das Grundbild lässt sich nicht lesen.')
  const neighbours = (master.stagePeopleBoxes ?? []).filter((item) => !sameFigureName(item.name, name))
  const meta = await sharp(got.buffer).metadata()
  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (width < 8 || height < 8) throw new Error('Das Grundbild lässt sich nicht lesen.')
  const crop = cropToOutputFrame(mimicSeatCrop(box, neighbours), width, height)
  const left = Math.min(width - 2, Math.max(0, Math.round(crop.x * width)))
  const top = Math.min(height - 2, Math.max(0, Math.round(crop.y * height)))
  const cutW = Math.min(width - left, Math.max(2, Math.round(crop.w * width)))
  const cutH = Math.min(height - top, Math.max(2, Math.round(crop.h * height)))
  const cropped = await upscaleCrop(
    await sharp(got.buffer).extract({ left, top, width: cutW, height: cutH }).png().toBuffer(),
  )
  const images: Array<{ preface: string; mimeType: string; data: string }> = [
    {
      preface: 'This is the picture to edit. Keep this pose, this seat, this bench, these clothes and the neighbour at the edge.',
      mimeType: 'image/png',
      data: cropped.toString('base64'),
    },
  ]
  const sheet = peopleOnThisStage(master, dialog).people.find((person) => sameFigureName(person.name, name))
  if (sheet?.url) {
    const face = await fetchImageBuffer(sheet.url, 15_000)
    if (face) {
      images.push({
        preface: mimicFacePreface(name),
        mimeType: face.mimeType || 'image/png',
        data: face.buffer.toString('base64'),
      })
    }
  }
  const paintOnce = async (again: boolean) => {
    const parts = shoulderParts({
      prompt: mimicPrompt({ name, mood, again }),
      images,
    })
    return matchColorsTo(await paintGeminiParts(parts, undefined, { lite: true }), cropped)
  }
  let painted = cropped
  try {
    painted = await paintOnce(false)
    if (!(await mimicKeepsSeat(cropped, painted))) {
      try {
        painted = await paintOnce(true)
      } catch {
        painted = cropped
      }
      if (painted !== cropped && !(await mimicKeepsSeat(cropped, painted))) painted = cropped
    }
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err))
  }
  const previewUrl = await uploadPng(painted, `film-stills/${dialogId}/mimik-${randomUUID()}.png`)
  const saved = await savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageMimicShots: writeMimicShot(
      fresh.stageMimicShots,
      { name, mood, url: previewUrl },
      'save',
      sameFigureName,
    ),
  }))
  return { ...saved, previewUrl }
}

/** true, wenn ausser Augen oder Hand alles wie die Vorlage ist. Bei einem Fehler bleibt das Bild. */
async function livingOnlyThePart(base: Buffer, painted: Buffer, part: LivingPart): Promise<boolean> {
  try {
    const small = async (buf: Buffer) =>
      sharp(buf).resize({ width: 512, withoutEnlargement: true }).jpeg({ quality: 60 }).toBuffer()
    const [left, right] = await Promise.all([small(base), small(painted)])
    const what = part === 'gesture' ? 'der Hand' : part === 'mouth' ? 'dem Mund dieser einen Person' : 'der Augen'
    const extra =
      part === 'mouth'
        ? 'false, wenn die andere Person, die Bank, die Kleidung, der Hintergrund oder der Ausschnitt sich ändert.'
        : `false, wenn sich ausser ${what} noch etwas geändert hat: Gesicht, Haare, Mund, Kleidung, Hintergrund oder der Ausschnitt.`
    const answer = await chatJsonWithImages<{ gleich?: unknown }>(
      'Du vergleichst zwei Bilder. Das erste ist die Vorlage, das zweite die Änderung. Nur JSON, kein neues Bild.',
      `Ist ausser ${what} alles gleich? Antworte {"gleich":true} oder {"gleich":false}. ${extra}`,
      [
        { mimeType: 'image/jpeg', data: left.toString('base64') },
        { mimeType: 'image/jpeg', data: right.toString('base64') },
      ],
      { temperature: 0, timeoutMs: 40_000, timeoutMessage: 'Der Vergleich hat zu lange gebraucht.' },
    )
    return livingSameExcept(answer)
  } catch {
    return true
  }
}

/**
 * Lebendig-Stücke: Aus jeder gemalten Fassung (Augen zu, Blick, Mund zu, Mund offen im Bild beider)
 * nur das veränderte Stück ausschneiden. Keine KI, nur ein Pixel-Vergleich. Schon geschnittene
 * Stücke bleiben, solange Grundbild und Fassung gleich sind. Passt eine Fassung nicht (die KI hat
 * mehr verändert), gibt es kein Stück: dann bleibt das Bild ruhig.
 */
export async function buildLivingPatches(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; made: number; missing: number }> {
  let { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  let made = 0
  let missing = 0
  const cache = new Map<string, Buffer | null>()
  const read = async (url: string) => {
    if (!cache.has(url)) cache.set(url, (await fetchImageBuffer(url, 20_000))?.buffer ?? null)
    return cache.get(url) ?? null
  }
  const cut = async (
    baseUrl: string,
    fromUrl: string,
    prev?: LivingPatch,
    part: 'face' | 'hand' = 'face',
  ): Promise<LivingPatch | undefined> => {
    if (prev?.url && prev.base === baseUrl && prev.from === fromUrl) return prev
    const [base, variant] = await Promise.all([read(baseUrl), read(fromUrl)])
    if (!base || !variant) return undefined
    const piece = await cutLivingPatch(base, variant, part)
    if (!piece) {
      missing += 1
      return undefined
    }
    const url = await uploadPng(piece.buffer, `film-stills/${dialogId}/lebendig-stueck-${randomUUID()}.png`)
    made += 1
    return storedPatch(piece, url, baseUrl, fromUrl)
  }
  const panelIds = board.panels.map((panel) => panel.id)
  for (const panelId of panelIds) {
    const panel = board.panels.find((item) => item.id === panelId)
    if (!panel) continue
    const shots = panel.stageMimicShots ?? []
    const mouths = panel.stageBenchMouths ?? []
    if (!shots.length && !mouths.length) continue
    const shotPatches = new Map<StageMimicShot, LivingPatches>()
    for (const shot of shots) {
      const base = shot.url?.trim()
      if (!base) continue
      const patches: LivingPatches = {}
      const pairs: Array<[keyof LivingPatches, string | undefined]> = [
        ['blink', shot.blinkUrl || shot.eyesUrl],
        ['gaze', shot.gazeUrl],
        ['mouthClosed', shot.mood === 'spricht' ? shot.mouthUrl : undefined],
        ['mouthRound', shot.mood === 'spricht' ? shot.mouthRoundUrl : undefined],
        ['hand', shot.mood === 'spricht' ? shot.gestureUrl : undefined],
      ]
      for (const [key, from] of pairs) {
        if (!from?.trim()) continue
        const patch = await cut(base, from.trim(), shot.patches?.[key], key === 'hand' ? 'hand' : 'face')
        if (patch) patches[key] = patch
      }
      shotPatches.set(shot, patches)
    }
    const benchBase = watchBase(dialog, board, panel.id)?.url?.trim() || ''
    const mouthPatches = new Map<string, LivingPatch | undefined>()
    for (const mouth of mouths) {
      if (!mouth.url?.trim() || !benchBase) continue
      mouthPatches.set(mouth.url, await cut(benchBase, mouth.url.trim(), mouth.patch))
    }
    const shotKey = (shot: StageMimicShot) => `${shot.name.trim().toLowerCase()}|${shot.mood}|${shot.url ?? ''}`
    const before = JSON.stringify([shots.map((shot) => shot.patches ?? {}), mouths.map((mouth) => mouth.patch ?? null)])
    const after = JSON.stringify([
      shots.map((shot) => shotPatches.get(shot) ?? shot.patches ?? {}),
      mouths.map((mouth) => (mouth.url ? (mouthPatches.get(mouth.url) ?? null) : null)),
    ])
    if (before === after) continue
    const byKey = new Map([...shotPatches].map(([shot, patches]) => [shotKey(shot), patches]))
    const saved = await savePanelPatch(dialogId, userId, panelId, profile, (fresh) => ({
      stageMimicShots: (fresh.stageMimicShots ?? []).map((shot) => {
        const patches = byKey.get(shotKey(shot))
        return patches ? { ...shot, patches } : shot
      }),
      stageBenchMouths: (fresh.stageBenchMouths ?? []).map((mouth) => {
        if (!mouth.url || !mouthPatches.has(mouth.url)) return mouth
        const patch = mouthPatches.get(mouth.url)
        if (patch) return { ...mouth, patch }
        const rest = { ...mouth }
        delete rest.patch
        return rest
      }),
    }))
    dialog = saved.dialog
    board = saved.board
  }
  return { dialog, board, made, missing }
}

/** Eine Fassung malen und danach gleich das kleine Stück daraus schneiden. */
export async function paintLivingEdit(
  dialogId: string,
  userId: string,
  panelId: string,
  name: string,
  mood: MimicMood,
  part: LivingPart,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; previewUrl: string }> {
  const painted = await paintLivingVersion(dialogId, userId, panelId, name, mood, part, profile)
  if (!painted.previewUrl) return painted
  try {
    const cut = await buildLivingPatches(dialogId, userId, profile)
    return { dialog: cut.dialog, board: cut.board, previewUrl: painted.previewUrl }
  } catch {
    return painted
  }
}

/** Eine Fassung der Mimik-Nahaufnahme. Nur Augen oder die Hand. Sonst einmal neu, sonst weg. */
async function paintLivingVersion(
  dialogId: string,
  userId: string,
  panelId: string,
  name: string,
  mood: MimicMood,
  part: LivingPart,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; previewUrl: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  if (isAnimalFigure(dialog, name)) {
    throw new Error('Tiere bekommen keine Mund-Animation.')
  }
  if (part === 'gesture' && mood !== 'spricht') {
    throw new Error('Die Hand gibt es nur, wenn die Person spricht.')
  }
  if (part === 'mouth') {
    let savedDialog = dialog
    let savedBoard = board
    let closedUrl = ''
    const masterForMouth = sceneMasterOf(dialog, board, panelId)
    const speaks = (masterForMouth?.stageMimicShots ?? []).find(
      (item) => item.mood === 'spricht' && sameFigureName(item.name, name) && item.url?.trim(),
    )
    const needClosed = Boolean(speaks?.url && !patchFor(speaks.patches?.mouthClosed, speaks.url))
    const needRound = Boolean(speaks?.url && !patchFor(speaks.patches?.mouthRound, speaks.url))
    if (speaks?.url && masterForMouth && needRound) {
      // Runder Mund («o», «u»): ein günstiges Bild, daraus schneidet Zebla danach das Stück.
      const source = await fetchImageBuffer(speaks.url, 15_000)
      if (source) {
        const paintRound = async () =>
          paintLikeSource(
            shoulderParts({
              prompt: livingRoundPrompt(name),
              images: [
                {
                  preface: 'This is the mimic picture to edit. Change only the mouth shape. Keep the seat, the bench and the neighbour.',
                  mimeType: source.mimeType || 'image/png',
                  data: source.buffer.toString('base64'),
                },
              ],
            }),
            source.buffer,
          )
        try {
          let round = await paintRound()
          if (!(await livingOnlyThePart(source.buffer, round, 'mouth'))) round = await paintRound()
          if (await livingOnlyThePart(source.buffer, round, 'mouth')) {
            const roundUrl = await uploadPng(round, `film-stills/${dialogId}/lebendig-mund-rund-${randomUUID()}.png`)
            const savedRound = await savePanelPatch(dialogId, userId, masterForMouth.id, profile, (fresh) => ({
              stageMimicShots: writeMimicLiving(
                fresh.stageMimicShots,
                { name, mood: 'spricht', mouthRoundUrl: roundUrl },
                sameFigureName,
              ),
            }))
            savedDialog = savedRound.dialog
            savedBoard = savedRound.board
            closedUrl = closedUrl || roundUrl
          }
        } catch {
          // Ohne runden Mund geht es auch: dann bleibt der offene.
        }
      }
    }
    if (speaks?.url && masterForMouth && needClosed) {
      const source = await fetchImageBuffer(speaks.url, 15_000)
      if (source) {
        const paintClosed = async () => {
          const parts = shoulderParts({
            prompt: livingClosedPrompt(name),
            images: [
              {
                preface: 'This is the mimic picture to edit. Close only the mouth. Keep the seat, the bench and the neighbour.',
                mimeType: source.mimeType || 'image/png',
                data: source.buffer.toString('base64'),
              },
            ],
          })
          return paintLikeSource(parts, source.buffer)
        }
        try {
          let closed = await paintClosed()
          if (!(await livingOnlyThePart(source.buffer, closed, 'mouth'))) {
            try {
              closed = await paintClosed()
            } catch {
              closed = Buffer.alloc(0)
            }
            if (closed.length && !(await livingOnlyThePart(source.buffer, closed, 'mouth'))) {
              closed = Buffer.alloc(0)
            }
          }
          if (closed.length) {
            closedUrl = await uploadPng(closed, `film-stills/${dialogId}/lebendig-mund-zu-${randomUUID()}.png`)
            const savedClosed = await savePanelPatch(dialogId, userId, masterForMouth.id, profile, (fresh) => ({
              stageMimicShots: writeMimicLiving(
                fresh.stageMimicShots,
                { name, mood: 'spricht', mouthUrl: closedUrl },
                sameFigureName,
              ),
            }))
            savedDialog = savedClosed.dialog
            savedBoard = savedClosed.board
          }
        } catch (err) {
          if (!closedUrl) throw new Error(stillEditImageErrorDe(err))
        }
      }
    }
    const found = watchBase(savedDialog, savedBoard, panelId)
    const benchDone = (found?.holder.stageBenchMouths ?? []).some(
      (item) => sameFigureName(item.name, name) && Boolean(patchFor(item.patch, found?.url)),
    )
    if (benchDone) return { dialog: savedDialog, board: savedBoard, previewUrl: closedUrl }
    if (!found?.url) {
      if (closedUrl) return { dialog: savedDialog, board: savedBoard, previewUrl: closedUrl }
      throw new Error('Zuerst das Grundbild.')
    }
    const got = await fetchImageBuffer(found.url, 15_000)
    if (!got) {
      if (closedUrl) return { dialog: savedDialog, board: savedBoard, previewUrl: closedUrl }
      throw new Error('Das Grundbild lässt sich nicht lesen.')
    }
    const others = (found.holder.stagePeopleBoxes ?? []).map((box) => box.name).filter((item) => item.trim())
    const paintOnce = async () => {
      const parts = shoulderParts({
        prompt: livingMouthPrompt(name, others),
        images: [
          {
            preface: 'This is the wide picture to edit. Keep every pixel except the one mouth named below.',
            mimeType: got.mimeType || 'image/png',
            data: got.buffer.toString('base64'),
          },
        ],
      })
      return matchColorsTo(await paintGeminiParts(parts, '4K'), got.buffer)
    }
    let painted: Buffer
    try {
      painted = await paintOnce()
    } catch (err) {
      if (closedUrl) return { dialog: savedDialog, board: savedBoard, previewUrl: closedUrl }
      throw new Error(stillEditImageErrorDe(err))
    }
    if (!(await livingOnlyThePart(got.buffer, painted, 'mouth'))) {
      try {
        painted = await paintOnce()
      } catch {
        return { dialog: savedDialog, board: savedBoard, previewUrl: closedUrl }
      }
      if (!(await livingOnlyThePart(got.buffer, painted, 'mouth'))) {
        return { dialog: savedDialog, board: savedBoard, previewUrl: closedUrl }
      }
    }
    const previewUrl = await uploadPng(painted, `film-stills/${dialogId}/lebendig-mund-${randomUUID()}.png`)
    const saved = await savePanelPatch(dialogId, userId, found.holder.id, profile, (fresh) => ({
      stageBenchMouths: writeBenchMouth(fresh.stageBenchMouths, { name, url: previewUrl }, sameFigureName),
    }))
    return { ...saved, previewUrl }
  }
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const shot = (master.stageMimicShots ?? []).find(
    (item) => item.mood === mood && sameFigureName(item.name, name) && item.url?.trim(),
  )
  const source = shot?.url?.trim() || ''
  if (!source) throw new Error('Zuerst «Mimik malen».')
  const got = await fetchImageBuffer(source, 15_000)
  if (!got) throw new Error('Die Nahaufnahme lässt sich nicht lesen.')
  const paintOnce = async () => {
    const parts = shoulderParts({
      prompt: livingPrompt(name, part),
      images: [
        {
          preface: 'This is the mimic picture to edit. Keep every pixel except the one change named below.',
          mimeType: got.mimeType || 'image/png',
          data: got.buffer.toString('base64'),
        },
      ],
    })
    return paintLikeSource(parts, got.buffer)
  }
  let painted: Buffer
  try {
    painted = await paintOnce()
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err))
  }
  if (!(await livingOnlyThePart(got.buffer, painted, part))) {
    try {
      painted = await paintOnce()
    } catch {
      return { dialog, board, previewUrl: '' }
    }
    if (!(await livingOnlyThePart(got.buffer, painted, part))) {
      return { dialog, board, previewUrl: '' }
    }
  }
  const previewUrl = await uploadPng(
    painted,
    `film-stills/${dialogId}/lebendig-${part}-${randomUUID()}.png`,
  )
  const patch =
    part === 'blink'
      ? { name, mood, blinkUrl: previewUrl }
      : part === 'gaze'
        ? { name, mood, gazeUrl: previewUrl }
        : { name, mood, gestureUrl: previewUrl }
  const saved = await savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageMimicShots: writeMimicLiving(fresh.stageMimicShots, patch, sameFigureName),
  }))
  return { ...saved, previewUrl }
}

export async function acceptShoulderShot(
  dialogId: string,
  userId: string,
  panelId: string,
  faceName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const shot = (master.stageShoulderShots ?? []).find((item) => sameFigureName(item.faceName, faceName))
  if (!shot?.pendingUrl?.trim()) throw new Error('Kein Vorschlag zum Übernehmen.')
  return savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageShoulderShots: writeShoulderShot(
      fresh.stageShoulderShots,
      { faceName: shot.faceName, foregroundName: shot.foregroundName },
      'accept',
    ),
  }))
}

export async function discardShoulderShot(
  dialogId: string,
  userId: string,
  panelId: string,
  faceName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const shot = (master.stageShoulderShots ?? []).find((item) => sameFigureName(item.faceName, faceName))
  if (!shot) throw new Error('Dieses Schulter-Bild gibt es nicht.')
  return savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageShoulderShots: writeShoulderShot(
      fresh.stageShoulderShots,
      { faceName: shot.faceName, foregroundName: shot.foregroundName },
      'discard',
    ),
  }))
}

export async function removeShoulderShot(
  dialogId: string,
  userId: string,
  panelId: string,
  faceName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const shot = (master.stageShoulderShots ?? []).find((item) => sameFigureName(item.faceName, faceName))
  if (!shot?.url?.trim()) throw new Error('Dieses Schulter-Bild gibt es nicht.')
  return savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageShoulderShots: writeShoulderShot(
      fresh.stageShoulderShots,
      { faceName: shot.faceName, foregroundName: shot.foregroundName },
      'remove',
    ),
  }))
}

export async function discardStageSceneBase(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const found = board.panels.find((item) => item.id === panelId)
  if (!found) throw new Error('Dieses Bild gibt es nicht.')
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(found.id))
  const masterId = group?.panelIds[0] ?? found.id
  return savePanelPatch(dialogId, userId, masterId, profile, () => ({
    stageSceneBasePendingUrl: undefined,
  }))
}
