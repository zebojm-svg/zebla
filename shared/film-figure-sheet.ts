/**
 * Figurenbogen: eine Person, mehrere Posen auf einem Bild, einfarbiger Grund.
 * Zebla schneidet die Zellen aus. Die Ausschnitte sind Vorlagen für die Bühne,
 * nicht das fertige Bild.
 */

import { characterBaseName } from './character-parts.js'

export const FIGURE_SHEET_COLS = 4
export const FIGURE_SHEET_ROWS = 2

export const FIGURE_SHEET_BRIEF =
  'Draw ONE character sheet of a single person. Same face, same hair, same skin and the same clothes in every cell. ' +
  'Layout: exactly 4 columns and 2 rows of equal cells. Flat solid light grey background RGB 217,217,217 in every empty area. ' +
  'No floor, no shadow, no furniture, no frame, no text, no labels, no numbers. ' +
  'Each figure is full body, centered in its cell, not touching the cell edges. Do not add any other person. ' +
  'Cell 1 standing, facing the camera, arms down. ' +
  'Cell 2 sitting on an invisible stool, full body, both shoes visible. ' +
  'Cell 3 standing, one arm pointing. ' +
  'Cell 4 standing, both hands holding one plain small object. ' +
  'Cell 5 standing, happy face. ' +
  'Cell 6 standing, surprised face. ' +
  'Cell 7 standing, shy face. ' +
  'Cell 8 completely empty grey.'

export type StageFigurePose = {
  id: string
  label: string
  imageUrl: string
  assetId: string
}

export type StageFigureSheet = {
  name: string
  sheetUrl: string
  poses: StageFigurePose[]
}

export type FigureSheetPose = {
  id: string
  label: string
  /** Passt zur Pose, die die Bühne schon kennt. Gesichter haben keine eigene Bühnen-Pose. */
  stagePoseId?: 'standing-front' | 'sitting'
  legPoseId: 'standing' | 'sitting-forward'
  armPoseId: 'relaxed' | 'talking'
  face: 'normal' | 'happy' | 'surprised' | 'shy'
}

export const FIGURE_SHEET_POSES: FigureSheetPose[] = [
  { id: 'steht', label: 'Steht', stagePoseId: 'standing-front', legPoseId: 'standing', armPoseId: 'relaxed', face: 'normal' },
  { id: 'sitzt', label: 'Sitzt', stagePoseId: 'sitting', legPoseId: 'sitting-forward', armPoseId: 'relaxed', face: 'normal' },
  { id: 'zeigt', label: 'Zeigt', legPoseId: 'standing', armPoseId: 'talking', face: 'normal' },
  { id: 'haelt', label: 'Hält etwas', legPoseId: 'standing', armPoseId: 'relaxed', face: 'normal' },
  { id: 'froh', label: 'Froh', legPoseId: 'standing', armPoseId: 'relaxed', face: 'happy' },
  { id: 'staunt', label: 'Staunt', legPoseId: 'standing', armPoseId: 'relaxed', face: 'surprised' },
  { id: 'verlegen', label: 'Verlegen', legPoseId: 'standing', armPoseId: 'relaxed', face: 'shy' },
]

export type SheetRect = { left: number; top: number; width: number; height: number }

export function sheetGridRects(
  width: number,
  height: number,
  cols = FIGURE_SHEET_COLS,
  rows = FIGURE_SHEET_ROWS,
): SheetRect[] {
  const cellW = Math.floor(width / cols)
  const cellH = Math.floor(height / rows)
  const rects: SheetRect[] = []
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      rects.push({ left: col * cellW, top: row * cellH, width: cellW, height: cellH })
    }
  }
  return rects
}

export function sameFigureName(a: string, b: string): boolean {
  return characterBaseName(a).trim().toLowerCase() === characterBaseName(b).trim().toLowerCase()
}

export function figureSheetPrompt(input: { name: string; styleSentence?: string }): string {
  const lines = [FIGURE_SHEET_BRIEF, '', `The only person is ${input.name.trim()}.`]
  const style = input.styleSentence?.trim()
  if (style) lines.push('', `Drawing style: ${style}`)
  return lines.join('\n')
}

function dist2(r: number, g: number, b: number, br: number, bg: number, bb: number): number {
  const dr = r - br
  const dg = g - bg
  const db = b - bb
  return dr * dr + dg * dg + db * db
}

/**
 * Einfarbigen Grund durchsichtig machen und auf die Figur zuschneiden.
 * Nur Flächen, die vom Rand her erreichbar sind. Grau in der Kleidung bleibt.
 */
export function keyFlatCell(
  rgba: Uint8Array,
  width: number,
  height: number,
): { rgba: Uint8Array; empty: boolean; crop: SheetRect } {
  const out = new Uint8Array(rgba)
  const at = (x: number, y: number) => (y * width + x) * 4
  const corners = [at(0, 0), at(width - 1, 0), at(0, height - 1), at(width - 1, height - 1)]
  let br = 0
  let bg = 0
  let bb = 0
  for (const i of corners) {
    br += out[i] ?? 0
    bg += out[i + 1] ?? 0
    bb += out[i + 2] ?? 0
  }
  br = Math.round(br / corners.length)
  bg = Math.round(bg / corners.length)
  bb = Math.round(bb / corners.length)
  const limit = 28 * 28
  const count = width * height
  const seen = new Uint8Array(count)
  const queue = new Int32Array(count)
  let head = 0
  let tail = 0
  const push = (x: number, y: number) => {
    const p = y * width + x
    if (seen[p]) return
    const i = p * 4
    if (dist2(out[i] ?? 0, out[i + 1] ?? 0, out[i + 2] ?? 0, br, bg, bb) > limit) return
    seen[p] = 1
    queue[tail++] = p
  }
  for (let x = 0; x < width; x++) {
    push(x, 0)
    if (height > 1) push(x, height - 1)
  }
  for (let y = 1; y < height - 1; y++) {
    push(0, y)
    if (width > 1) push(width - 1, y)
  }
  while (head < tail) {
    const p = queue[head++] ?? 0
    const x = p % width
    const y = (p - x) / width
    if (x > 0) push(x - 1, y)
    if (x + 1 < width) push(x + 1, y)
    if (y > 0) push(x, y - 1)
    if (y + 1 < height) push(x, y + 1)
  }
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let foreground = 0
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = at(x, y)
      if (seen[y * width + x]) {
        out[i + 3] = 0
        continue
      }
      out[i + 3] = 255
      foreground++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  const minPixels = Math.max(12, Math.floor(width * height * 0.02))
  if (foreground < minPixels || maxX < minX || maxY < minY) {
    return { rgba: out, empty: true, crop: { left: 0, top: 0, width: 0, height: 0 } }
  }
  const pad = 2
  const left = Math.max(0, minX - pad)
  const top = Math.max(0, minY - pad)
  const right = Math.min(width - 1, maxX + pad)
  const bottom = Math.min(height - 1, maxY + pad)
  return {
    rgba: out,
    empty: false,
    crop: { left, top, width: right - left + 1, height: bottom - top + 1 },
  }
}

export function placementUsesSitting(poseId?: string, poseHint?: string): boolean {
  return poseId === 'sitting' || /sitz/i.test(poseHint || '')
}

/** Stehen und Sitzen auf die Bühne legen. Die anderen Posen bleiben im Regal. */
export function applySheetToPlacements<
  T extends { name: string; poseId?: string; poseHint?: string; imageUrl?: string; libraryAssetId?: string },
>(
  placements: T[],
  person: string,
  stand?: { imageUrl: string; assetId: string },
  sit?: { imageUrl: string; assetId: string },
): T[] {
  return placements.map((pl) => {
    if (!sameFigureName(pl.name, person)) return pl
    const chosen = placementUsesSitting(pl.poseId, pl.poseHint) ? sit ?? stand : stand
    if (!chosen?.imageUrl) return pl
    if (pl.imageUrl === chosen.imageUrl && pl.libraryAssetId === chosen.assetId) return pl
    return { ...pl, imageUrl: chosen.imageUrl, libraryAssetId: chosen.assetId, match: 'reuse' as const, matchNoteDe: 'Figurenbogen.' }
  })
}
