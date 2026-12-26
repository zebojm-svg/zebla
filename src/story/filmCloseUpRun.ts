import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { stageSceneGroups } from '../../shared/film-stage-scene'
import { closeUpGuess, closeUpSceneCostRappen, figureLinesOf, openCloseUps } from '../../shared/film-close-ups'
import type { useI18n } from '../i18n/I18nContext'

type OnUpdated = (dialog: Dialog, board: FilmStoryboard) => void

/** Was in einer Szene noch zu tun ist, und was es etwa kostet. */
export function closeUpWork(dialog: Dialog, board: FilmStoryboard, panelId: string) {
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(panelId))
  const panelIds = group?.panelIds ?? [panelId]
  const holder = board.panels.find((panel) => panelIds.includes(panel.id) && panel.stageCloseUps?.length)
  const list = holder?.stageCloseUps ?? []
  const lines = figureLinesOf(dialog, board, panelIds)
  const planned = list.length > 0
  const open = planned ? openCloseUps(list).length : closeUpGuess(lines.length)
  return { list, lines, planned, open, rappen: open ? closeUpSceneCostRappen(planned, open) : 0 }
}

/** Plant und malt die Nahaufnahmen einer Szene. Gibt die Zahl abgelehnter Bilder zurück. */
export async function runCloseUps(
  dialog: Dialog,
  board: FilmStoryboard,
  panelId: string,
  onUpdated: OnUpdated,
  onStep: (text: string) => void,
  t: ReturnType<typeof useI18n>['t'],
  replan = false,
): Promise<number> {
  let latest = { dialog, board }
  if (replan || !closeUpWork(dialog, board, panelId).planned) {
    onStep(t('board.closePlanning', { i: 1, n: 1 }))
    latest = await api.ai.filmStageCloseUpPlan(dialog.id, panelId)
    onUpdated(latest.dialog, latest.board)
  }
  const todo = openCloseUps(closeUpWork(latest.dialog, latest.board, panelId).list)
  let rejected = 0
  for (let i = 0; i < todo.length; i += 1) {
    onStep(t('board.closePainting', { i: i + 1, n: todo.length }))
    const result = await api.ai.filmStageCloseUpPaint(dialog.id, panelId, todo[i]!.id)
    onUpdated(result.dialog, result.board)
    if (!result.ok) rejected += 1
  }
  return rejected
}

