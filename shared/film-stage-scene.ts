/**
 * Eine Szene auf der Bühne: aufeinanderfolgende Bilder am selben Ort.
 * Eine Lage, ein Grundbild. Die einzelnen Bilder sind Ausschnitte daraus.
 */

import { sameFigureName } from './film-figure-sheet.js'
import { ARRANGE_CANVAS, arrangeLayersFromPanel } from './film-still-arrange.js'
import { scenePlanRows } from './film-stage-plan.js'
import { stageCatalog, stagePlaceForPanel } from './film-stage-places.js'
import { inferDialogLineKind, type Dialog } from './types.js'
import type { FilmPlacement, FilmStoryboard, FilmStoryboardPanel } from './film-storyboard.js'

export type StageFrameKind = 'totale' | 'nah' | 'halbnah'

export type StageFrame = {
  kind: StageFrameKind
  name?: string
  x: number
  y: number
  w: number
  h: number
  moved?: boolean
}

export type StageSceneGroup = {
  placeKey: string
  panelIds: string[]
}

type SceneDialog = Pick<Dialog, 'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan'>

export function stageSceneGroups(dialog: SceneDialog, board: FilmStoryboard): StageSceneGroup[] {
  const places = stageCatalog(dialog)
  const rows = scenePlanRows(dialog, board).rows
  const groups: StageSceneGroup[] = []
  for (const panel of board.panels) {
    const planKey = rows.find((row) => row.panelId === panel.id)?.placeKey
    const key = stagePlaceForPanel(panel, places, planKey).key || 'ort:leer'
    const last = groups[groups.length - 1]
    if (last && last.placeKey === key) last.panelIds.push(panel.id)
    else groups.push({ placeKey: key, panelIds: [panel.id] })
  }
  return groups
}

export function stageSceneOf(
  groups: StageSceneGroup[],
  panelId: string,
): StageSceneGroup | undefined {
  return groups.find((group) => group.panelIds.includes(panelId))
}

/** Lage, Grösse, Spiegeln und Pose der Quelle. Die Handlung des Ziels bleibt. */
export function sharedPlacements(source: FilmPlacement[], target: FilmPlacement[]): FilmPlacement[] {
  return source.map((src) => {
    const prev = target.find((item) => sameFigureName(item.name, src.name))
    return {
      ...(prev ?? src),
      name: src.name,
      poseId: src.poseId,
      poseHint: src.poseHint,
      depth: src.depth,
      x: src.x,
      y: src.y,
      scale: src.scale,
      flip: src.flip,
      layoutLocked: true,
    }
  })
}

export function suggestedStageFrame(input: {
  isFirst: boolean
  lineKind?: string
  speaker?: string
  people: string[]
}): { kind: StageFrameKind; name?: string } {
  if (input.isFirst || input.lineKind === 'narrator' || input.lineKind === 'action') return { kind: 'totale' }
  const speaker = input.speaker?.trim() ?? ''
  const hit = input.people.find((name) => sameFigureName(name, speaker))
  if (!hit) return { kind: 'totale' }
  return { kind: 'nah', name: hit }
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Ausschnitt im Seitenverhältnis des Bildes. x, y, w, h sind Anteile von 0 bis 1. */
export function fitFrame(cx: number, cy: number, size: number): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const w = clamp(size, 0.22, 1)
  const h = w
  return {
    w,
    h,
    x: clamp(cx - w / 2, 0, 1 - w),
    y: clamp(cy - h / 2, 0, 1 - h),
  }
}

export function frameRect(
  kind: StageFrameKind,
  name: string | undefined,
  panel: FilmStoryboardPanel,
  poses: Array<{ name: string; pose: 'steht' | 'sitzt' }> = [],
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  if (kind === 'totale') return { x: 0, y: 0, w: 1, h: 1 }
  const layers = arrangeLayersFromPanel(panel, ARRANGE_CANVAS.width, ARRANGE_CANVAS.height, [], poses).filter(
    (layer) => layer.puppet,
  )
  const box = (layer: (typeof layers)[number]) => ({
    x: layer.x / ARRANGE_CANVAS.width,
    y: layer.y / ARRANGE_CANVAS.height,
    w: layer.width / ARRANGE_CANVAS.width,
    h: layer.height / ARRANGE_CANVAS.height,
  })
  if (kind === 'nah') {
    const layer = layers.find((item) => name && sameFigureName(item.puppetName ?? '', name))
    if (!layer) return { x: 0, y: 0, w: 1, h: 1 }
    const fig = box(layer)
    return fitFrame(fig.x + fig.w / 2, fig.y + fig.h * 0.28, 0.36)
  }
  if (!layers.length) return fitFrame(0.5, 0.55, 0.7)
  const figs = layers.map(box)
  const left = Math.min(...figs.map((fig) => fig.x))
  const right = Math.max(...figs.map((fig) => fig.x + fig.w))
  const top = Math.min(...figs.map((fig) => fig.y))
  const bottom = Math.max(...figs.map((fig) => fig.y + fig.h))
  const size = clamp(Math.max(right - left, bottom - top) * 1.35, 0.55, 0.88)
  return fitFrame((left + right) / 2, (top + bottom) / 2, size)
}

export function shownStageFrame(
  stored: StageFrame | undefined,
  suggestion: { kind: StageFrameKind; name?: string },
  rectFor: (kind: StageFrameKind, name?: string) => Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>,
): StageFrame {
  if (stored?.moved && stored.w > 0 && stored.h > 0) {
    return {
      kind: stored.kind,
      name: stored.name,
      x: stored.x,
      y: stored.y,
      w: stored.w,
      h: stored.h,
      moved: true,
    }
  }
  const picked = stored?.kind ? { kind: stored.kind, name: stored.name } : suggestion
  return { kind: picked.kind, name: picked.name, ...rectFor(picked.kind, picked.name) }
}

export function panFrame(frame: StageFrame, dx: number, dy: number): StageFrame {
  return {
    ...frame,
    moved: true,
    x: clamp(frame.x - dx, 0, 1 - frame.w),
    y: clamp(frame.y - dy, 0, 1 - frame.h),
  }
}

export function zoomFrame(frame: StageFrame, factor: number): StageFrame {
  const next = fitFrame(frame.x + frame.w / 2, frame.y + frame.h / 2, frame.w * factor)
  return { ...frame, ...next, moved: true }
}

export function frameViewPercents(frame: Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>): {
  left: number
  top: number
  width: number
  height: number
} {
  const w = frame.w > 0 ? frame.w : 1
  const h = frame.h > 0 ? frame.h : 1
  return {
    left: (-frame.x / w) * 100,
    top: (-frame.y / h) * 100,
    width: 100 / w,
    height: 100 / h,
  }
}

function lineOf(dialog: Pick<Dialog, 'sections'>, panel: FilmStoryboardPanel) {
  for (const section of dialog.sections ?? []) {
    const line = section.lines.find((item) => panel.lineIds?.includes(item.id))
    if (line) return line
  }
  return undefined
}

/** Was dieses Bild aus dem Grundbild zeigt. */
export function frameForPanel(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel): StageFrame {
  const groups = stageSceneGroups(dialog, board)
  const group = stageSceneOf(groups, panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  const follow = Boolean(master && master.id !== panel.id && !panel.stageLayoutOwn)
  const posePanel: FilmStoryboardPanel = follow && master
    ? { ...panel, placements: sharedPlacements(master.placements, panel.placements) }
    : panel
  const poseId = follow && master ? master.id : panel.id
  const row = scenePlanRows(dialog, board).rows.find((item) => item.panelId === poseId)
  const poses = (row?.people ?? []).map((person) => ({ name: person.name, pose: person.pose }))
  const line = lineOf(dialog, panel)
  const suggestion = suggestedStageFrame({
    isFirst: group?.panelIds[0] === panel.id,
    lineKind: line ? inferDialogLineKind(line) : 'action',
    speaker: line?.speaker,
    people: posePanel.placements.map((item) => item.name),
  })
  return shownStageFrame(panel.stageFrame, suggestion, (kind, name) => frameRect(kind, name, posePanel, poses))
}

export function sceneBaseUrl(dialog: SceneDialog, board: FilmStoryboard, panelId: string): string {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  return master?.stageSceneBaseUrl?.trim() || master?.stageSceneBasePendingUrl?.trim() || ''
}
