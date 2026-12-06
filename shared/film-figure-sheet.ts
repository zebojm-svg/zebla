/**
 * Figurenbogen: eine Person, mehrere Posen auf einem Bild, einfarbiger Grund.
 * Zebla schneidet die Zellen aus. Die Ausschnitte sind Vorlagen für die Bühne,
 * nicht das fertige Bild.
 */

import { characterBaseName } from './character-parts.js'

export const FIGURE_SHEET_COLS = 4
export const FIGURE_SHEET_ROWS = 2

export const FIGURE_POSE_MAX = 6

export const FIGURE_SHEET_BRIEF =
  'Draw ONE character sheet of a single person. Same face, same hair, same skin and the same clothes in every cell. ' +
  'Layout: exactly 4 columns and 2 rows of equal cells. Flat solid light grey background RGB 217,217,217 in every empty area. ' +
  'No floor, no shadow, no furniture, no frame, no text, no labels, no numbers. ' +
  'Each figure is full body, centered in its cell, not touching the cell edges. Do not add any other person.'

export type StagePoseLine = {
  id: string
  text: string
}

export type StageFigurePosePlan = {
  name: string
  poses: StagePoseLine[]
}

export type StageFigurePose = {
  id: string
  label: string
  text?: string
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

export function basePoseLines(): StagePoseLine[] {
  return [
    { id: 'steht', text: 'steht' },
    { id: 'sitzt', text: 'sitzt' },
  ]
}

export function poseCutSpec(line: StagePoseLine): FigureSheetPose {
  if (line.id === 'steht') {
    return { id: 'steht', label: 'Steht', stagePoseId: 'standing-front', legPoseId: 'standing', armPoseId: 'relaxed', face: 'normal' }
  }
  if (line.id === 'sitzt') {
    return { id: 'sitzt', label: 'Sitzt', stagePoseId: 'sitting', legPoseId: 'sitting-forward', armPoseId: 'relaxed', face: 'normal' }
  }
  const sitting = /sitz/i.test(line.text)
  return {
    id: line.id,
    label: line.text,
    legPoseId: sitting ? 'sitting-forward' : 'standing',
    armPoseId: 'relaxed',
    face: 'normal',
  }
}

function cleanPoseText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().slice(0, 80)
}

function poseIdFor(text: string, used: Set<string>): string {
  const slug = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  let id = slug ? `p-${slug}` : 'p'
  let n = 2
  while (used.has(id) || id === 'steht' || id === 'sitzt') {
    id = `${slug || 'p'}-${n}`
    n += 1
  }
  used.add(id)
  return id
}

/** Stehen und Sitzen bleiben. Höchstens sechs Posen. */
export function normalizePoseLines(
  raw: Array<{ id?: string; text?: string } | string> | null | undefined,
): StagePoseLine[] {
  const used = new Set(['steht', 'sitzt'])
  const extras: StagePoseLine[] = []
  const seenText = new Set(['steht', 'sitzt'])
  for (const item of raw ?? []) {
    const text = cleanPoseText(typeof item === 'string' ? item : item.text || '')
    const key = text.toLowerCase()
    if (!text || seenText.has(key) || key === 'steht' || key === 'sitzt') continue
    seenText.add(key)
    const given = typeof item === 'string' ? '' : (item.id || '').trim()
    const id =
      given && given !== 'steht' && given !== 'sitzt' && !used.has(given) ? given.slice(0, 40) : poseIdFor(text, used)
    used.add(id)
    extras.push({ id, text })
    if (extras.length >= FIGURE_POSE_MAX - 2) break
  }
  return [...basePoseLines(), ...extras]
}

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

/** Grauer Rand und weisse Lücken zählen als leer, nur für die Schnittlinien. */
function gapPixel(r: number, g: number, b: number, bg: { r: number; g: number; b: number }): boolean {
  if (r >= 245 && g >= 245 && b >= 245) return true
  const dr = r - bg.r
  const dg = g - bg.g
  const db = b - bg.b
  return dr * dr + dg * dg + db * db <= 32 * 32
}

type GapBand = { lo: number; hi: number; mid: number }

function gapBands(ratio: Float64Array): GapBand[] {
  const bands: GapBand[] = []
  let lo = -1
  for (let i = 0; i <= ratio.length; i++) {
    const open = i < ratio.length && (ratio[i] ?? 0) >= 0.72
    if (open && lo < 0) lo = i
    if (!open && lo >= 0) {
      const hi = i - 1
      bands.push({ lo, hi, mid: (lo + hi) / 2 })
      lo = -1
    }
  }
  return bands
}

/** Schmale leere Streifen: Aussenrand oder Lücke zwischen den Zellen. Leere Zellen sind breiter und zählen nicht. */
function narrowGaps(ratio: Float64Array): GapBand[] {
  const limit = ratio.length * 0.12
  return gapBands(ratio).filter((band) => {
    const span = band.hi - band.lo + 1
    return span >= 2 && span <= limit
  })
}

function cutsAlong(ratio: Float64Array, parts: number): number[] | null {
  const n = ratio.length
  const gaps = narrowGaps(ratio)
  let start = 0
  let end = n
  const left = gaps.find((band) => band.lo === 0)
  const right = gaps.find((band) => band.hi === n - 1)
  if (left) start = left.hi + 1
  if (right && right.lo > start) end = right.lo
  const inner = end - start
  if (inner < parts * 8) return null
  const cuts = [start]
  for (let part = 1; part < parts; part++) {
    const expected = start + (inner * part) / parts
    const window = inner * 0.1
    let best: GapBand | null = null
    let bestDist = window
    for (const band of gaps) {
      if (band.mid <= start + 4 || band.mid >= end - 4) continue
      const dist = Math.abs(band.mid - expected)
      if (dist < bestDist) {
        bestDist = dist
        best = band
      }
    }
    cuts.push(best ? Math.round(best.mid) : Math.round(expected))
  }
  cuts.push(end)
  for (let i = 1; i < cuts.length; i++) {
    if (cuts[i]! - cuts[i - 1]! < 8) return null
  }
  return cuts
}

/**
 * Die Zellen sitzen oft nicht genau auf Vierteln: aussen ein Rand,
 * zwischen den Figuren eine Lücke. Der Schnitt folgt diesen Lücken.
 * Fehlt eine Lücke, bleibt das gleichmässige Raster.
 */
export function detectSheetGrid(
  rgba: Uint8Array,
  width: number,
  height: number,
  cols = FIGURE_SHEET_COLS,
  rows = FIGURE_SHEET_ROWS,
): SheetRect[] {
  if (width < cols * 8 || height < rows * 8) return sheetGridRects(width, height, cols, rows)
  const corners = [0, (width - 1) * 4, (height - 1) * width * 4, ((height - 1) * width + (width - 1)) * 4]
  let sr = 0
  let sg = 0
  let sb = 0
  for (const i of corners) {
    sr += rgba[i] ?? 0
    sg += rgba[i + 1] ?? 0
    sb += rgba[i + 2] ?? 0
  }
  const bg = { r: sr / corners.length, g: sg / corners.length, b: sb / corners.length }
  const col = new Float64Array(width)
  const row = new Float64Array(height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      if (!gapPixel(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0, bg)) continue
      col[x] += 1
      row[y] += 1
    }
  }
  for (let x = 0; x < width; x++) col[x] /= height
  for (let y = 0; y < height; y++) row[y] /= width
  const xs = cutsAlong(col, cols)
  const ys = cutsAlong(row, rows)
  if (!xs || !ys) return sheetGridRects(width, height, cols, rows)
  const rects: SheetRect[] = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const left = xs[c]! + 1
      const top = ys[r]! + 1
      const right = xs[c + 1]! - 1
      const bottom = ys[r + 1]! - 1
      if (right - left < 8 || bottom - top < 8) return sheetGridRects(width, height, cols, rows)
      rects.push({ left, top, width: right - left, height: bottom - top })
    }
  }
  return rects
}

export function sameFigureName(a: string, b: string): boolean {
  return characterBaseName(a).trim().toLowerCase() === characterBaseName(b).trim().toLowerCase()
}

function cellInstruction(line: StagePoseLine): string {
  if (line.id === 'steht') return 'standing, facing the camera, arms down'
  if (line.id === 'sitzt') return 'sitting on an invisible stool, full body, both shoes visible'
  return `full body, doing this and nothing else: ${line.text}`
}

export function figureSheetPrompt(input: {
  name: string
  styleSentence?: string
  poses?: Array<{ id?: string; text?: string } | string> | null
}): string {
  const poses = normalizePoseLines(input.poses ?? basePoseLines())
  const cells = poses.map((pose, index) => `Cell ${index + 1}: ${cellInstruction(pose)}.`)
  for (let n = poses.length + 1; n <= FIGURE_SHEET_COLS * FIGURE_SHEET_ROWS; n++) {
    cells.push(`Cell ${n} completely empty grey.`)
  }
  const lines = [FIGURE_SHEET_BRIEF, '', ...cells, '', `The only person is ${input.name.trim()}.`]
  const style = input.styleSentence?.trim()
  if (style) lines.push('', `Drawing style: ${style}`)
  return lines.join('\n')
}

export function onePosePrompt(input: { name: string; action: string; styleSentence?: string }): string {
  const lines = [
    'Draw ONE full-body picture of a single person.',
    'Flat solid light grey background RGB 217,217,217. No floor, no shadow, no furniture, no frame, no text, no labels.',
    'The person is centered, not touching the edges. Do not add any other person.',
    `The only person is ${input.name.trim()}.`,
    `The person does this and nothing else: ${input.action.trim()}.`,
  ]
  const style = input.styleSentence?.trim()
  if (style) lines.push(`Drawing style: ${style}`)
  return lines.join('\n')
}

export function onePoseId(text: string): string {
  const slug = cleanPoseText(text)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  return slug ? `x-${slug}` : `x-${Date.now().toString(36)}`
}

function poseWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= 4),
  )
}

/** Vorbelegen aus der Pose, die zur Zeile passt. Sonst stehen oder sitzen. */
export function shownPlacementAction(input: {
  action?: string
  poseId?: string
  poseHint?: string
  poseTexts: string[]
  lineText: string
}): string {
  if (typeof input.action === 'string') return input.action.trim()
  const lineWords = poseWords(input.lineText)
  let best = ''
  let bestScore = 0
  for (const raw of input.poseTexts) {
    const text = raw.trim()
    if (!text || /^(steht|sitzt)$/i.test(text)) continue
    const score = [...poseWords(text)].filter((word) => lineWords.has(word)).length
    if (score > bestScore) {
      best = text
      bestScore = score
    }
  }
  if (bestScore > 0) return best
  return placementUsesSitting(input.poseId, input.poseHint) ? 'sitzt' : 'steht'
}

export function linesAboutPerson(
  name: string,
  rows: Array<{ speaker?: string; text?: string }>,
): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    const speaker = (row.speaker ?? '').trim()
    const text = (row.text ?? '').replace(/\s+/g, ' ').trim()
    if (!text) continue
    const aboutSpeaker = speaker ? sameFigureName(speaker, name) : false
    const aboutText = mentionsPerson(text, name) || mentionsPerson(speaker, name)
    if (!aboutSpeaker && !aboutText) continue
    const bit = (aboutSpeaker ? text : `${speaker ? `${speaker}: ` : ''}${text}`).slice(0, 180)
    const key = bit.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(bit)
    if (out.length >= 12) break
  }
  return out
}

function mentionsPerson(text: string, name: string): boolean {
  const base = characterBaseName(name).trim()
  if (base.length < 2 || !text.trim()) return false
  const re = new RegExp(`(?<![\\p{L}])${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'iu')
  return re.test(text)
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
