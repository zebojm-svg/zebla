/**
 * Lage der Szene und der Ausschnitt eines Bildes. Keine Bild-KI.
 */

import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { applyPanelLayout, type ArrangeLayerUpdate } from '../shared/film-still-arrange.js'
import { stageSceneOf, stageSceneGroups, sharedPlacements, type StageFrame } from '../shared/film-stage-scene.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from '../shared/film-storyboard.js'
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

export async function saveStageSceneLayout(
  dialogId: string,
  userId: string,
  panelId: string,
  updates: ArrangeLayerUpdate[],
  scope: 'scene' | 'panel',
  profile?: UserProfile | null,
  stageThings?: string,
  stageSplitY?: number,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  if (!board.panels.some((panel) => panel.id === panelId)) throw new Error('Dieses Bild gibt es nicht.')
  const laid = applyPanelLayout(board, panelId, updates, stageThings, stageSplitY)
  const source = laid.panels.find((panel) => panel.id === panelId)
  if (!source) throw new Error('Dieses Bild gibt es nicht.')
  const group = stageSceneOf(stageSceneGroups(dialog, laid), panelId)
  const mates = new Set(group?.panelIds ?? [panelId])
  const next: FilmStoryboard = {
    ...laid,
    panels: laid.panels.map((panel) => {
      if (panel.id === panelId) return { ...panel, stageLayoutOwn: scope === 'panel' }
      if (scope !== 'scene' || !mates.has(panel.id) || panel.stageLayoutOwn) return panel
      return {
        ...panel,
        placements: sharedPlacements(source.placements, panel.placements),
        stageSplitY: source.stageSplitY,
      }
    }),
  }
  return saveBoard(dialogId, userId, next, profile)
}

function cleanFrame(raw: Partial<StageFrame> | null | undefined): StageFrame {
  const kind = raw?.kind === 'nah' || raw?.kind === 'halbnah' ? raw.kind : 'totale'
  const num = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback
  const w = Math.min(1, Math.max(0.22, num(raw?.w, 1)))
  const h = kind === 'totale' ? 1 : w
  const x = Math.min(1 - (kind === 'totale' ? 1 : w), Math.max(0, num(raw?.x, 0)))
  const y = Math.min(1 - h, Math.max(0, num(raw?.y, 0)))
  const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 80) : ''
  return {
    kind,
    ...(name ? { name } : {}),
    x: kind === 'totale' ? 0 : x,
    y: kind === 'totale' ? 0 : y,
    w: kind === 'totale' ? 1 : w,
    h: kind === 'totale' ? 1 : h,
    ...(raw?.moved ? { moved: true } : {}),
  }
}

export async function saveStageFrame(
  dialogId: string,
  userId: string,
  panelId: string,
  frame: Partial<StageFrame> | null | undefined,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { board } = await loadBoard(dialogId, userId, profile)
  if (!board.panels.some((panel) => panel.id === panelId)) throw new Error('Dieses Bild gibt es nicht.')
  const next: FilmStoryboard = {
    ...board,
    updatedAt: new Date().toISOString(),
    panels: board.panels.map((panel) =>
      panel.id === panelId ? { ...panel, stageFrame: cleanFrame(frame) } : panel,
    ),
  }
  return saveBoard(dialogId, userId, next, profile)
}
