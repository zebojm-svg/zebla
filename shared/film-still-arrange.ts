import { sameFigureName } from './film-figure-sheet.js'
import { puppetBox, puppetPoseOf, type PuppetPose } from './film-puppet.js'
import {
  defaultPlacementY,
  type FilmPlacement,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from './film-storyboard.js'

export const ARRANGE_CANVAS = { width: 960, height: 540 } as const

const BASE_WIDTH_RATIO = 0.18
const FIGURE_ASPECT = 1.55

export type ArrangeDrawLayer = {
  id: string
  src: string
  x: number
  y: number
  width: number
  height: number
  flip?: boolean
  zIndex: number
  draggable: boolean
  keyOutWhite?: boolean
  castShadow?: boolean
  eyeBlink?: boolean
  /** Ausschnitt der Quelle, 0–1. Die untere Kante des Raums liegt vor der Figur. */
  sourceCrop?: { top?: number; bottom?: number; left?: number; right?: number }
  /** Hauptfarbe der Kleidung aus dem Aussehen. Nur die Puppe, nicht der Raum. */
  wearColor?: string
  /** Feste Form. Das Bild der Platzierung wird nicht gezeichnet. */
  puppet?: PuppetPose
  puppetName?: string
}

export function panelCanArrange(panel: FilmStoryboardPanel): boolean {
  const bg = panel.background.imageUrl?.trim()
  if (!bg) return false
  return panel.placements.some((pl) => Boolean(pl.imageUrl?.trim()))
}

/** Das gemalte Standbild ist das Bild zum Anschauen — Freisteller nur in der Werkstatt. */
export function panelShowsPaintedStill(
  panel: Pick<FilmStoryboardPanel, 'stillUrl'>,
  arranging = false,
): boolean {
  if (arranging) return false
  return Boolean(panel.stillUrl?.trim())
}

/** Beim Abspielen: das übernommene schöne Bild, sonst der Vorschlag, sonst das gemalte Standbild. */
export function panelWatchUrl(
  panel: Pick<FilmStoryboardPanel, 'stageBeautifyUrl' | 'stageBeautifyPendingUrl' | 'stillUrl'>,
): string {
  return (
    panel.stageBeautifyUrl?.trim() ||
    panel.stageBeautifyPendingUrl?.trim() ||
    panel.stillUrl?.trim() ||
    ''
  )
}

/** Die Bühne selbst ist das Bild, wenn noch nichts Schöneres da ist. */
export function panelHasStagePicture(
  panel: Pick<FilmStoryboardPanel, 'background' | 'placements'>,
): boolean {
  if (panel.background.imageUrl?.trim()) return true
  return panel.placements.some((pl) => Boolean(pl.imageUrl?.trim()))
}

export type ArrangeLayerUpdate = {
  name: string
  poseId: string
  x: number
  y: number
  scale: number
  flip?: boolean
  action?: string
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

export function figureLayerSize(scale: number, canvasW = ARRANGE_CANVAS.width): {
  width: number
  height: number
} {
  const width = Math.max(36, canvasW * BASE_WIDTH_RATIO * clamp(scale, 0.25, 1.8))
  return { width, height: width * FIGURE_ASPECT }
}

export function placementToLayer(
  pl: FilmPlacement,
  index: number,
  canvasW = ARRANGE_CANVAS.width,
  canvasH = ARRANGE_CANVAS.height,
  planPose?: PuppetPose | null,
): ArrangeDrawLayer {
  const puppet = puppetPoseOf(pl, planPose)
  const { width, height } = puppetBox(puppet, pl.scale, canvasW)
  const y = typeof pl.y === 'number' ? pl.y : defaultPlacementY(pl.depth)
  return {
    id: `fig-${index}-${pl.name}-${pl.poseId}`,
    src: '',
    x: (pl.x / 100) * canvasW - width / 2,
    y: (y / 100) * canvasH - height,
    width,
    height,
    flip: pl.flip,
    zIndex: pl.depth === 'foreground' ? 30 + index : pl.depth === 'background' ? 10 + index : 20 + index,
    draggable: true,
    castShadow: true,
    eyeBlink: true,
    puppet,
    puppetName: pl.name,
  }
}

export function sourceCropPixels(
  width: number,
  height: number,
  crop?: { top?: number; bottom?: number; left?: number; right?: number },
): { left: number; top: number; width: number; height: number } | null {
  if (!crop || width < 2 || height < 2) return null
  const left = Math.min(width - 1, Math.max(0, Math.round((crop.left ?? 0) * width)))
  const top = Math.min(height - 1, Math.max(0, Math.round((crop.top ?? 0) * height)))
  const right = Math.max(0, Math.round((crop.right ?? 0) * width))
  const bottom = Math.max(0, Math.round((crop.bottom ?? 0) * height))
  const cropW = Math.min(width - left, Math.max(1, width - left - right))
  const cropH = Math.min(height - top, Math.max(1, height - top - bottom))
  if (left === 0 && top === 0 && cropW === width && cropH === height) return null
  return { left, top, width: cropW, height: cropH }
}

export function arrangeLayersFromPanel(
  panel: FilmStoryboardPanel,
  canvasW = ARRANGE_CANVAS.width,
  canvasH = ARRANGE_CANVAS.height,
  wear: Array<{ name: string; color: string }> = [],
  poses: Array<{ name: string; pose: PuppetPose }> = [],
): ArrangeDrawLayer[] {
  const layers: ArrangeDrawLayer[] = []
  const bg = panel.background.imageUrl?.trim()
  if (bg) {
    layers.push({
      id: 'bg',
      src: bg,
      x: 0,
      y: 0,
      width: canvasW,
      height: canvasH,
      zIndex: 0,
      draggable: false,
    })
    const split = panel.stageSplitY
    if (typeof split === 'number' && split > 8 && split < 92) {
      const top = split / 100
      layers.push({
        id: 'bg-front',
        src: bg,
        x: 0,
        y: Math.round(canvasH * top),
        width: canvasW,
        height: Math.max(1, canvasH - Math.round(canvasH * top)),
        zIndex: 60,
        draggable: false,
        sourceCrop: { top },
      })
    }
  }
  panel.placements.forEach((pl, i) => {
    const planPose = poses.find((item) => sameFigureName(item.name, pl.name))?.pose
    const layer = placementToLayer(pl, i, canvasW, canvasH, planPose)
    const color = wear.find((item) => sameFigureName(item.name, pl.name))?.color
    if (color) layer.wearColor = color
    layers.push(layer)
  })
  return layers
}

export function layerIdToPlacement(
  panel: FilmStoryboardPanel,
  layerId: string,
): FilmPlacement | undefined {
  const m = /^fig-(\d+)-/.exec(layerId)
  if (!m) return undefined
  return panel.placements[Number(m[1])]
}

export function movePlacementByPixels(
  pl: FilmPlacement,
  dx: number,
  dy: number,
  canvasW = ARRANGE_CANVAS.width,
  canvasH = ARRANGE_CANVAS.height,
): FilmPlacement {
  const y = typeof pl.y === 'number' ? pl.y : defaultPlacementY(pl.depth)
  return {
    ...pl,
    x: clamp(pl.x + (dx / canvasW) * 100, 4, 96),
    y: clamp(y + (dy / canvasH) * 100, 18, 98),
    layoutLocked: true,
  }
}

export function scalePlacement(pl: FilmPlacement, factor: number): FilmPlacement {
  return {
    ...pl,
    scale: clamp(pl.scale * factor, 0.28, 1.8),
    layoutLocked: true,
  }
}

export function applyPanelLayout(
  board: FilmStoryboard,
  panelId: string,
  updates: ArrangeLayerUpdate[],
  stageThings?: string,
  stageSplitY?: number,
): FilmStoryboard {
  return {
    ...board,
    updatedAt: new Date().toISOString(),
    panels: board.panels.map((panel) => {
      if (panel.id !== panelId) return panel
      const byKey = new Map(updates.map((u) => [`${u.name}::${u.poseId}`, u]))
      return {
        ...panel,
        ...(stageThings !== undefined ? { stageThings } : {}),
        ...(stageSplitY !== undefined ? { stageSplitY } : {}),
        placements: panel.placements.map((pl) => {
          const hit = byKey.get(`${pl.name}::${pl.poseId}`)
          if (!hit) return pl
          return {
            ...pl,
            x: clamp(hit.x, 4, 96),
            y: clamp(hit.y, 18, 98),
            scale: clamp(hit.scale, 0.28, 1.8),
            flip: hit.flip ?? pl.flip,
            ...(hit.action !== undefined ? { action: hit.action } : {}),
            layoutLocked: true,
          }
        }),
      }
    }),
  }
}

/** Server-Lage nur übernehmen, wenn weder gezogen noch gespeichert wird. */
export function arrangeShouldTakeServer(state: { dragging: boolean; saveOpen: boolean }): boolean {
  return !state.dragging && !state.saveOpen
}

export function placementsToUpdates(panel: FilmStoryboardPanel): ArrangeLayerUpdate[] {
  return panel.placements.map((pl) => ({
    name: pl.name,
    poseId: pl.poseId,
    x: pl.x,
    y: typeof pl.y === 'number' ? pl.y : defaultPlacementY(pl.depth),
    scale: pl.scale,
    flip: pl.flip,
    ...(typeof pl.action === 'string' ? { action: pl.action } : {}),
  }))
}
