import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { sameFigureName } from '../../shared/film-figure-sheet'
import {
  boxesForMimic,
  sceneBaseUrl,
  sceneCastMode,
  sceneMaster,
  stageSceneGroups,
  stageSceneOf,
} from '../../shared/film-stage-scene'
import { scenePlanRows } from '../../shared/film-stage-plan'
import { acceptedMimicUrl } from '../../shared/film-mimic'
import { lineIdOnPanel, mimicJobsFromPlan, shotWorldsOf } from '../../shared/film-kamera-regie'

export type MimicJob = ReturnType<typeof mimicJobsFromPlan>[number]

/** Gesichter, die in dieser Szene noch fehlen. Gleiche Rechnung wie die Szenenkarte. */
export function sceneMimicPending(dialog: Dialog, board: FilmStoryboard, panel: FilmStoryboardPanel): MimicJob[] {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  const planPeople =
    scenePlanRows(dialog, board).rows.find((row) => row.panelId === panel.id)?.people.map((person) => person.name) ??
    []
  const cast = sceneCastMode(dialog, board, panel.id)
  if (!cast.mimic) return []
  const names =
    planPeople.length > 0
      ? cast.speakers.filter((name) => planPeople.some((person) => sameFigureName(person, name)))
      : cast.speakers
  const { lines } = shotWorldsOf(dialog, board)
  const lineId = lineIdOnPanel(dialog, panel)
  const sceneKey = lines.find((item) => item.id === lineId)?.sceneKey ?? '1'
  return mimicJobsFromPlan(dialog.stageShotPlan, sceneKey, names).filter(
    (job) => !acceptedMimicUrl(master?.stageMimicShots, job.name, job.mood, sameFigureName),
  )
}

/** Szenen (ihr Hauptbild), deren Grundbild übernommen ist und denen noch Gesichter fehlen. */
export function scenesNeedingMimic(
  dialog: Dialog,
  board: FilmStoryboard,
): { panel: FilmStoryboardPanel; jobs: MimicJob[] }[] {
  const out: { panel: FilmStoryboardPanel; jobs: MimicJob[] }[] = []
  for (const group of stageSceneGroups(dialog, board)) {
    const panel = board.panels.find((item) => item.id === group.panelIds[0])
    if (!panel || !panel.stageSceneBaseUrl?.trim() || panel.stageSceneBasePendingUrl?.trim()) continue
    if (!sceneBaseUrl(dialog, board, panel.id)) continue
    const jobs = sceneMimicPending(dialog, board, panel)
    if (jobs.length) out.push({ panel, jobs })
  }
  return out
}

/**
 * Malt die fehlenden Gesichter einer Szene und legt sie auf die Zeilen.
 * Gibt einen Hinweis zurück, wenn jemand im Grundbild nicht gefunden wurde.
 */
export async function paintSceneMimic(
  dialog: Dialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  wanted: MimicJob[],
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void,
): Promise<string> {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  let peopleBoxes = master?.stagePeopleBoxes ?? []
  const names = [...new Set(wanted.map((job) => job.name))]
  const stillMissing = (boxes: typeof peopleBoxes) => names.filter((name) => !boxesForMimic(boxes, [name]).length)
  let missing = stillMissing(peopleBoxes)
  if (missing.length) {
    try {
      const found = await api.ai.filmStageScenePeople(dialog.id, panel.id)
      onUpdated(found.dialog, found.board)
      const holder =
        sceneMaster(dialog, found.board, panel.id) ?? found.board.panels.find((item) => item.id === panel.id)
      peopleBoxes = holder?.stagePeopleBoxes ?? []
      missing = stillMissing(peopleBoxes)
    } catch (err) {
      if (!boxesForMimic(peopleBoxes, names).length) throw err
    }
  }
  const ready = wanted.filter((job) => boxesForMimic(peopleBoxes, [job.name]).length)
  if (!ready.length) {
    const who = missing.length ? missing : names
    throw new Error(`${who.join(', ')} ${who.length === 1 ? 'wurde' : 'wurden'} im Grundbild nicht gefunden.`)
  }
  for (const job of ready) {
    const result = await api.ai.filmStageMimic(dialog.id, panel.id, job.name, job.mood)
    onUpdated(result.dialog, result.board)
  }
  const laid = await api.ai.filmStageMimicPlan(dialog.id, panel.id)
  onUpdated(laid.dialog, laid.board)
  if (!missing.length) return ''
  return `${missing.join(', ')} ${missing.length === 1 ? 'wurde' : 'wurden'} im Grundbild nicht gefunden. Die anderen sind gemalt.`
}
