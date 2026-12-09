/**
 * Vorschlag pro Zeile auf die Bühne legen. Keine KI.
 */

import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { stageCatalog } from '../shared/film-stage-places.js'
import { applyPlanToBoard, planLinesFromBoard, ruleScenePlan, stageStoryCast } from '../shared/film-stage-plan.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import type { Dialog } from '../shared/types.js'

export function cutsFor(dialog: Dialog, name: string) {
  const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
  const sheetUrl = sheet?.sheetUrl?.trim() ?? ''
  const poseCut = (pose: { imageUrl?: string; assetId: string } | undefined) => {
    const imageUrl = pose?.imageUrl?.trim() ?? ''
    if (!pose || !imageUrl || imageUrl === sheetUrl) return undefined
    return { imageUrl, assetId: pose.assetId }
  }
  const poses = sheet?.poses ?? []
  const sitzt = poses.find((pose) => pose.id === 'sitzt' || pose.id === 'sitting' || /sitz/i.test(`${pose.id} ${pose.label}`))
  const steht = poses.find((pose) => pose.id === 'steht' || pose.id === 'standing-front' || /steh/i.test(`${pose.id} ${pose.label}`))
  let standing = poseCut(steht)
  let sitting = poseCut(sitzt)
  if (!standing || !sitting) {
    const seen = placementCut(dialog, name, sheetUrl)
    standing = standing ?? seen
    sitting = sitting ?? seen
  }
  return { name, steht: standing, sitzt: sitting }
}

function placementCut(dialog: Dialog, name: string, sheetUrl: string) {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return undefined
  for (const panel of dialog.filmStoryboard.panels) {
    for (const pl of panel.placements ?? []) {
      const imageUrl = pl.imageUrl?.trim() ?? ''
      if (!imageUrl || imageUrl === sheetUrl || !sameFigureName(pl.name, name)) continue
      return { imageUrl, assetId: pl.libraryAssetId ?? '' }
    }
  }
  return undefined
}

export async function suggestFilmStage(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
  panelId?: string,
  dropName?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  if (panelId && !board.panels.some((panel) => panel.id === panelId)) {
    throw new Error('Dieses Bild gibt es nicht.')
  }
  const dropping = Boolean(dropName?.trim() && panelId)
  const places = stageCatalog(dialog)
  const rows = ruleScenePlan({
    lines: planLinesFromBoard(dialog, board),
    places,
    cast: stageStoryCast(dialog, board),
  })
  const panels = dropping
    ? board.panels.map((panel) => {
        if (panel.id !== panelId) return panel
        return {
          ...panel,
          placements: panel.placements.filter((pl) => !sameFigureName(pl.name, dropName!.trim())),
        }
      })
    : applyPlanToBoard(board.panels, rows, places, dialog.stageRooms, (name) => cutsFor(dialog, name), {
        onlyPanelId: panelId,
        skipLocked: !panelId,
        includeTouched: true,
      })
  const updated = await updateDialog(
    dialogId,
    userId,
    { filmStoryboard: normalizeFilmStoryboard({ ...board, panels, updatedAt: new Date().toISOString() }) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Der Vorschlag konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}
