import type { Dialog } from '../types'
import { boardOf } from '../../shared/film-workflow'
import { stageSceneGroups } from '../../shared/film-stage-scene'
import { dialogLinesOnPanel, type FilmStoryboard } from '../../shared/film-storyboard'
import { shotWorldsOf, type CameraShot, type ShotWorld } from '../../shared/film-kamera-regie'
import { briefsOf, groundBriefOf } from '../../shared/film-drehbuch'
import { viewShotsOf } from '../../shared/film-blickwinkel'

/** Alles, was Regie und Kamera zu einer Zeile wissen. */
export type LineRegie = {
  sceneKey: string
  world: ShotWorld
  shot?: CameraShot
  /** Kleines Bild: Blickwinkel dieser Zeile, sonst das Grundbild der Szene. */
  thumbUrl: string
  /** Blickwinkel dieser Zeile: was man sieht. */
  viewDe: string
  /** Nur bei der ersten Zeile einer Szene: der Auftrag fürs Grundbild. */
  sceneStart?: { number: number; seeDe: string; baseUrl: string }
}

export type DialogRegie = {
  board: FilmStoryboard | null
  byLine: Map<string, LineRegie>
}

/** Regie, Kamera und Bilder pro Zeile, für den Tab «Dialog». Ohne Bilder-Schritt bleibt die Liste leer. */
export function dialogRegieOf(dialog: Dialog): DialogRegie {
  const byLine = new Map<string, LineRegie>()
  const board = boardOf(dialog)
  if (!board) return { board, byLine }
  const { lines, worlds } = shotWorldsOf(dialog, board)
  const groups = stageSceneGroups(dialog, board)
  groups.forEach((group, index) => {
    const master = board.panels.find((panel) => panel.id === group.panelIds[0])
    const baseUrl = master?.stageSceneBaseUrl?.trim() || ''
    const ground = groundBriefOf(master)
    const views = viewShotsOf(master)
    const viewBriefs = briefsOf(master).filter((brief) => brief.kind === 'blick')
    let first = true
    for (const panelId of group.panelIds) {
      const panel = board.panels.find((item) => item.id === panelId)
      if (!panel) continue
      for (const line of dialogLinesOnPanel(panel, dialog)) {
        if (byLine.has(line.id)) continue
        const sceneKey = lines.find((item) => item.id === line.id)?.sceneKey ?? String(index + 1)
        const world = worlds.find((item) => item.sceneKey === sceneKey) ?? {
          sceneKey,
          people: [],
          things: [],
          speakers: [],
        }
        const view = views.find((item) => item.lineId === line.id)
        const viewBrief = viewBriefs.find((item) => item.lineId === line.id)
        byLine.set(line.id, {
          sceneKey,
          world,
          shot: dialog.stageShotPlan?.lines?.[line.id],
          thumbUrl: view?.url?.trim() || baseUrl,
          viewDe: (viewBrief?.seeDe || view?.label || '').trim(),
          sceneStart: first
            ? { number: index + 1, seeDe: ground?.seeDe?.trim() || '', baseUrl }
            : undefined,
        })
        first = false
      }
    }
  })
  return { board, byLine }
}
