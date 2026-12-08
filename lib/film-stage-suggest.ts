/**
 * Vorschlag pro Zeile auf die Bühne legen. Keine KI.
 */

import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { resolveStagePlace, stageCatalog } from '../shared/film-stage-places.js'
import { roomPlateFor } from '../shared/film-stage-rooms.js'
import {
  applyStageSuggestion,
  panelShouldTakeSuggestion,
  stageCastNames,
  stageLineInput,
  suggestPeopleForLine,
} from '../shared/film-stage-suggest.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import type { Dialog } from '../shared/types.js'

function castOf(dialog: Dialog, board: FilmStoryboard): string[] {
  const names: string[] = []
  for (const person of dialog.filmInventory?.people ?? []) names.push(person.name)
  for (const panel of board.panels) {
    for (const pl of panel.placements) names.push(pl.name)
  }
  return stageCastNames(names)
}

function cutsFor(dialog: Dialog, name: string) {
  const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
  const sheetUrl = sheet?.sheetUrl?.trim() ?? ''
  const poseCut = (pose: { imageUrl?: string; assetId: string } | undefined) => {
    const imageUrl = pose?.imageUrl?.trim() ?? ''
    if (!pose || !imageUrl || imageUrl === sheetUrl) return undefined
    return { imageUrl, assetId: pose.assetId }
  }
  const steht = sheet?.poses.find((pose) => pose.id === 'steht')
  const sitzt = sheet?.poses.find((pose) => pose.id === 'sitzt')
  return {
    name,
    steht: poseCut(steht),
    sitzt: poseCut(sitzt),
  }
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
  const cast = castOf(dialog, board)
  const panels = board.panels.map((panel) => {
    if (panelId && panel.id !== panelId) return panel
    if (dropping) {
      return {
        ...panel,
        placements: panel.placements.filter((pl) => !sameFigureName(pl.name, dropName!.trim())),
      }
    }
    if (!panelShouldTakeSuggestion(panel, Boolean(panelId))) return panel
    const { lineText, actionText, speaker } = stageLineInput(dialog, board.panels, panel)
    const people = suggestPeopleForLine({ lineText, actionText, speaker, cast })
    const place = resolveStagePlace(panel, stageCatalog(dialog))
    const room = roomPlateFor(dialog.stageRooms, place.key)
    return applyStageSuggestion(panel, {
      people,
      roomUrl: room?.imageUrl,
      cuts: people.map((person) => cutsFor(dialog, person.name)),
    })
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
