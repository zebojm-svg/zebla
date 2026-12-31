/**
 * Figurenbogen: eine Person, mehrere Posen auf einem Bild, einfarbiger Grund.
 * Zebla schneidet die Zellen aus. Die Ausschnitte sind Vorlagen für die Bühne,
 * nicht das fertige Bild.
 */

import { characterBaseName } from './character-parts.js'

export const FIGURE_SHEET_COLS = 4
export const FIGURE_SHEET_ROWS = 2

export const FIGURE_POSE_MAX = 6

export const SHEET_CUT_FAILED_DE =
  'Die Posen liessen sich nicht ausschneiden. Ein Ausschnitt mit mehreren Figuren oder das ganze Blatt wird nicht verwendet. Die bisherige Figur bleibt.'

export const SHEET_CUT_REMOVED_DE =
  'Ein Ausschnitt war der ganze Bogen oder mehrere Posen. Er wurde entfernt. Bitte den Bogen neu schneiden.'

/**
 * Mehr als eine Spalte, mehr als eine Reihe, oder zu viel Fläche:
 * das ist nicht eine Pose.
 */
export function cutIsWholeSheet(
  rect: { width: number; height: number },
  sheetWidth: number,
  sheetHeight: number,
): boolean {
  if (sheetWidth < 8 || sheetHeight < 8 || rect.width < 1 || rect.height < 1) return false
  const w = rect.width / sheetWidth
  const h = rect.height / sheetHeight
  return w > 0.4 || h > 0.7 || w * h > 0.2
}

/** Dasselbe für ein schon gespeichertes Bild, gemessen an Breite und Höhe. */
export function poseImageIsWholeSheet(
  poseWidth: number,
  poseHeight: number,
  sheetWidth: number,
  sheetHeight: number,
): boolean {
  return cutIsWholeSheet({ width: poseWidth, height: poseHeight }, sheetWidth, sheetHeight)
}

/** Ein grosses breites Blatt ist der Bogen. Eine sitzende Figur ist auch breiter als hoch, bleibt aber eine Figur. */
export function figureImageIsSheet(width: number, height: number): boolean {
  return width >= 640 && height >= 200 && width > height * 1.7
}

export const FIGURE_SHEET_BRIEF =
  'Draw ONE character sheet of a single character. Same face, same hair, same skin and the same clothes in every cell. ' +
  'Flat solid light grey background RGB 217,217,217 in every empty area. ' +
  'No floor, no shadow, no furniture, no frame, no text, no labels, no numbers. ' +
  'Do not add any other person. If the appearance describes an animal, draw that animal, not a human.'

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

type FigureBlob = {
  minX: number
  minY: number
  maxX: number
  maxY: number
  cx: number
  cy: number
}

function foregroundMask(
  rgba: Uint8Array,
  width: number,
  height: number,
  bg: { r: number; g: number; b: number },
): Uint8Array {
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const p = i * 4
    if (!gapPixel(rgba[p] ?? 0, rgba[p + 1] ?? 0, rgba[p + 2] ?? 0, bg)) mask[i] = 1
  }
  return mask
}

/** Kleine graue Lücken in der Kleidung verbinden, die Lücke zur Nachbarfigur nicht. */
function dilateMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  const out = new Uint8Array(mask)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!mask[y * width + x]) continue
      for (let dy = -radius; dy <= radius; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= height) continue
        for (let dx = -radius; dx <= radius; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= width) continue
          out[ny * width + nx] = 1
        }
      }
    }
  }
  return out
}

function figureBlobs(mask: Uint8Array, link: Uint8Array, width: number, height: number): FigureBlob[] {
  const seen = new Uint8Array(width * height)
  const blobs: FigureBlob[] = []
  const minArea = Math.max(12, Math.floor(width * height * 0.004))
  const queue = new Int32Array(width * height)
  for (let start = 0; start < link.length; start++) {
    if (!link[start] || seen[start]) continue
    let head = 0
    let tail = 0
    queue[tail++] = start
    seen[start] = 1
    let minX = width
    let minY = height
    let maxX = -1
    let maxY = -1
    let area = 0
    let sx = 0
    let sy = 0
    while (head < tail) {
      const p = queue[head++] ?? 0
      const x = p % width
      const y = (p - x) / width
      if (mask[p]) {
        area += 1
        sx += x
        sy += y
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
      if (x > 0 && link[p - 1] && !seen[p - 1]) {
        seen[p - 1] = 1
        queue[tail++] = p - 1
      }
      if (x + 1 < width && link[p + 1] && !seen[p + 1]) {
        seen[p + 1] = 1
        queue[tail++] = p + 1
      }
      if (y > 0 && link[p - width] && !seen[p - width]) {
        seen[p - width] = 1
        queue[tail++] = p - width
      }
      if (y + 1 < height && link[p + width] && !seen[p + width]) {
        seen[p + width] = 1
        queue[tail++] = p + width
      }
    }
    if (area < minArea || maxX < minX) continue
    blobs.push({ minX, minY, maxX, maxY, cx: sx / area, cy: sy / area })
  }
  return blobs
}

function rowSplit(blobs: FigureBlob[], height: number): number | null {
  const sorted = [...blobs].sort((a, b) => a.cy - b.cy)
  let bestGap = 0
  let at = height / 2
  for (let i = 1; i < sorted.length; i++) {
    const gap = sorted[i]!.cy - sorted[i - 1]!.cy
    if (gap > bestGap) {
      bestGap = gap
      at = (sorted[i]!.cy + sorted[i - 1]!.cy) / 2
    }
  }
  return bestGap >= height * 0.12 ? at : null
}

function groupByGap(blobs: FigureBlob[], minGap: number): FigureBlob[][] {
  const sorted = [...blobs].sort((a, b) => a.minX - b.minX)
  const groups: FigureBlob[][] = []
  for (const blob of sorted) {
    const prev = groups[groups.length - 1]
    const last = prev?.[prev.length - 1]
    if (!prev || !last || blob.minX - last.maxX > minGap) groups.push([blob])
    else prev.push(blob)
  }
  return groups
}

function blobRect(group: FigureBlob[]): SheetRect {
  const left = Math.min(...group.map((blob) => blob.minX))
  const top = Math.min(...group.map((blob) => blob.minY))
  const right = Math.max(...group.map((blob) => blob.maxX))
  const bottom = Math.max(...group.map((blob) => blob.maxY))
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

function blankRect(mask: Uint8Array, width: number, height: number): SheetRect {
  const size = 8
  for (let y = 0; y + size <= height; y += size) {
    for (let x = 0; x + size <= width; x += size) {
      let clear = true
      for (let dy = 0; dy < size && clear; dy++) {
        for (let dx = 0; dx < size; dx++) {
          if (mask[(y + dy) * width + (x + dx)]) {
            clear = false
            break
          }
        }
      }
      if (clear) return { left: x, top: y, width: size, height: size }
    }
  }
  return { left: 0, top: 0, width: Math.min(8, width), height: Math.min(8, height) }
}

/**
 * Jede Figur ist ihr eigener Ausschnitt, nicht ein Viertel des Blatts.
 * Teile mit einer schmalen grauen Lücke dazwischen bleiben eine Figur.
 * Leere Zellen bleiben leer.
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
  const mask = foregroundMask(rgba, width, height, bg)
  const link = dilateMask(mask, width, height, 2)
  const blobs = figureBlobs(mask, link, width, height)
  if (!blobs.length) return sheetGridRects(width, height, cols, rows)
  const split = rows > 1 ? rowSplit(blobs, height) : null
  const minGap = Math.max(4, Math.round(width * 0.03))
  const slots: Array<SheetRect | null> = new Array(cols * rows).fill(null)
  for (let r = 0; r < rows; r++) {
    const inRow = blobs.filter((blob) => (split == null ? r === 0 : r === 0 ? blob.cy < split : blob.cy >= split))
    if (!inRow.length) continue
    const groups = groupByGap(inRow, minGap)
    while (groups.length > cols) {
      let join = 0
      let smallest = Number.POSITIVE_INFINITY
      for (let i = 0; i < groups.length - 1; i++) {
        const left = groups[i]![groups[i]!.length - 1]!
        const right = groups[i + 1]![0]!
        const gap = right.minX - left.maxX
        if (gap < smallest) {
          smallest = gap
          join = i
        }
      }
      groups.splice(join, 2, [...groups[join]!, ...groups[join + 1]!])
    }
    groups.forEach((group, col) => {
      if (col < cols) slots[r * cols + col] = blobRect(group)
    })
  }
  const empty = blankRect(mask, width, height)
  const filled = slots.map((rect) => rect ?? null)
  return filled.map((rect, index) => {
    if (!rect) return empty
    const others = filled.filter((other, i) => other && i !== index) as SheetRect[]
    return padAwayFromNeighbours(rect, width, height, 2, others)
  })
}

function padAwayFromNeighbours(
  rect: SheetRect,
  width: number,
  height: number,
  pad: number,
  others: SheetRect[],
): SheetRect {
  let left = Math.max(0, rect.left - pad)
  let top = Math.max(0, rect.top - pad)
  let right = Math.min(width - 1, rect.left + rect.width - 1 + pad)
  let bottom = Math.min(height - 1, rect.top + rect.height - 1 + pad)
  for (const other of others) {
    const oRight = other.left + other.width - 1
    const oBottom = other.top + other.height - 1
    if (right < other.left || left > oRight || bottom < other.top || top > oBottom) continue
    if (rect.left + rect.width <= other.left) right = Math.min(right, other.left - 1)
    else if (oRight < rect.left) left = Math.max(left, oRight + 1)
    if (rect.top + rect.height <= other.top) bottom = Math.min(bottom, other.top - 1)
    else if (oBottom < rect.top) top = Math.max(top, oBottom + 1)
  }
  if (right <= left || bottom <= top) return rect
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

/** Heller, fast grauer Grund. Ecken allein reichen nicht: der Rand ist oft weiss, das Feld grau. */
export function isSheetBackdrop(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  if (min >= 236) return true
  return max >= 168 && min >= 148 && max - min <= 34
}

function boxGap(a: FigureBlob, b: FigureBlob): number {
  const hGap = a.maxX < b.minX ? b.minX - a.maxX - 1 : b.maxX < a.minX ? a.minX - b.maxX - 1 : 0
  const vGap = a.maxY < b.minY ? b.minY - a.maxY - 1 : b.maxY < a.minY ? a.minY - b.maxY - 1 : 0
  return Math.max(hGap, vGap)
}

function groupCloseBlobs(blobs: FigureBlob[], maxGap: number): FigureBlob[][] {
  const parent = blobs.map((_, index) => index)
  const find = (index: number): number => {
    let at = index
    while (parent[at] !== at) at = parent[at] ?? at
    return at
  }
  for (let i = 0; i < blobs.length; i++) {
    for (let j = i + 1; j < blobs.length; j++) {
      if (boxGap(blobs[i]!, blobs[j]!) > maxGap) continue
      const a = find(i)
      const b = find(j)
      if (a !== b) parent[b] = a
    }
  }
  const groups = new Map<number, FigureBlob[]>()
  blobs.forEach((blob, index) => {
    const id = find(index)
    const list = groups.get(id) ?? []
    list.push(blob)
    groups.set(id, list)
  })
  return [...groups.values()]
}

/**
 * Eine Pose je Figur, von links nach rechts und oben nach unten.
 * Der graue Grund ist keine Figur. Ein Ausschnitt über mehrere Figuren fällt weg.
 */
export function detectFigureRects(rgba: Uint8Array, width: number, height: number): SheetRect[] {
  if (width < 16 || height < 16) return []
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < width * height; i++) {
    const p = i * 4
    if (!isSheetBackdrop(rgba[p] ?? 0, rgba[p + 1] ?? 0, rgba[p + 2] ?? 0)) mask[i] = 1
  }
  const link = dilateMask(mask, width, height, 2)
  const maxGap = Math.max(3, Math.round(Math.min(width, height) * 0.02))
  const grouped = groupCloseBlobs(figureBlobs(mask, link, width, height), maxGap)
  const figures = grouped
    .map((group) => {
      const rect = blobRect(group)
      return {
        rect,
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
      }
    })
    .filter((item) => item.rect.width * item.rect.height >= width * height * 0.008)
    .filter((item) => !cutIsWholeSheet(item.rect, width, height))
  const split = rowSplit(
    figures.map((item) => ({
      minX: item.rect.left,
      minY: item.rect.top,
      maxX: item.rect.left + item.rect.width - 1,
      maxY: item.rect.top + item.rect.height - 1,
      cx: item.cx,
      cy: item.cy,
    })),
    height,
  )
  return [...figures]
    .sort((a, b) => {
      const aRow = split != null && a.cy >= split ? 1 : 0
      const bRow = split != null && b.cy >= split ? 1 : 0
      if (aRow !== bRow) return aRow - bRow
      return a.cx - b.cx
    })
    .map((item) => item.rect)
}

const CELL_INK = 48 * 48

function pixelIsBackdrop(r: number, g: number, b: number, bg: { r: number; g: number; b: number }): boolean {
  if (isSheetBackdrop(r, g, b)) return true
  return dist2(r, g, b, bg.r, bg.g, bg.b) <= CELL_INK
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)] ?? 0
}

function cellBackdrop(
  rgba: Uint8Array,
  width: number,
  height: number,
  rect: SheetRect,
): { r: number; g: number; b: number } {
  const points = [
    [rect.left, rect.top],
    [rect.left + rect.width - 1, rect.top],
    [rect.left, rect.top + rect.height - 1],
    [rect.left + rect.width - 1, rect.top + rect.height - 1],
  ]
  const rs: number[] = []
  const gs: number[] = []
  const bs: number[] = []
  for (const [x, y] of points) {
    const cx = Math.min(width - 1, Math.max(0, x))
    const cy = Math.min(height - 1, Math.max(0, y))
    const i = (cy * width + cx) * 4
    rs.push(rgba[i] ?? 0)
    gs.push(rgba[i + 1] ?? 0)
    bs.push(rgba[i + 2] ?? 0)
  }
  return { r: median(rs), g: median(gs), b: median(bs) }
}

/** Die Figur in der Zelle, mit ein wenig Grund darum. Mehrere Figuren: keine. */
function contentInCell(
  rgba: Uint8Array,
  width: number,
  height: number,
  cell: SheetRect,
): SheetRect | null {
  const bg = cellBackdrop(rgba, width, height, cell)
  let minX = cell.left + cell.width
  let minY = cell.top + cell.height
  let maxX = cell.left - 1
  let maxY = cell.top - 1
  let ink = 0
  const x1 = Math.min(width, cell.left + cell.width)
  const y1 = Math.min(height, cell.top + cell.height)
  for (let y = cell.top; y < y1; y++) {
    for (let x = cell.left; x < x1; x++) {
      const i = (y * width + x) * 4
      if (pixelIsBackdrop(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0, bg)) continue
      ink++
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  const area = Math.max(1, (x1 - cell.left) * (y1 - cell.top))
  if (ink < area * 0.02 || maxX < minX || maxY < minY) return null
  const pad = 3
  const left = Math.max(cell.left, minX - pad)
  const top = Math.max(cell.top, minY - pad)
  const right = Math.min(x1, maxX + 1 + pad)
  const bottom = Math.min(y1, maxY + 1 + pad)
  const found = { left, top, width: right - left, height: bottom - top }
  if (cutIsWholeSheet(found, width, height)) return null
  return found
}

/** Anteil der Linie ohne Lücke. Hoch, wenn sie mitten durch eine Figur geht. */
function gutterCut(
  rgba: Uint8Array,
  width: number,
  height: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  bg: { r: number; g: number; b: number },
): number {
  const xa = Math.max(0, x0)
  const ya = Math.max(0, y0)
  const xb = Math.min(width, x1)
  const yb = Math.min(height, y1)
  const backdrop = (x: number, y: number) => {
    const i = (y * width + x) * 4
    return pixelIsBackdrop(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0, bg)
  }
  const across = xb - xa >= yb - ya
  let solid = 0
  let n = 0
  if (across) {
    for (let x = xa; x < xb; x++) {
      n++
      let gap = false
      for (let y = ya; y < yb; y++) if (backdrop(x, y)) gap = true
      if (!gap) solid++
    }
  } else {
    for (let y = ya; y < yb; y++) {
      n++
      let gap = false
      for (let x = xa; x < xb; x++) if (backdrop(x, y)) gap = true
      if (!gap) solid++
    }
  }
  return n > 0 ? solid / n : 0
}

function poseLayouts(expected: number): Array<{ cols: number; rows: number }> {
  const layouts: Array<{ cols: number; rows: number }> = []
  const add = (cols: number, rows: number) => {
    if (cols < 1 || rows < 1 || cols * rows < expected) return
    if (layouts.some((item) => item.cols === cols && item.rows === rows)) return
    layouts.push({ cols, rows })
  }
  add(FIGURE_SHEET_COLS, FIGURE_SHEET_ROWS)
  if (expected === 6) add(3, 2)
  if (expected > 1 && expected <= 8) add(Math.ceil(expected / 2), 2)
  if (expected <= 6) add(expected, 1)
  return layouts
}

/**
 * So viele Ausschnitte wie Posen.
 * Zuerst jede Figur einzeln. Geht die Zählung nicht auf, das Raster
 * (vier mal zwei, bei sechs Posen auch drei mal zwei).
 * Eine Linie durch eine Figur gilt nicht. Das ganze Blatt auch nicht.
 */
export function rectsForPoseCount(
  rgba: Uint8Array,
  width: number,
  height: number,
  expected: number,
): SheetRect[] {
  if (expected < 1 || width < 16 || height < 16) return []
  const free = detectFigureRects(rgba, width, height)
  if (free.length === expected && free.every((rect) => !cutIsWholeSheet(rect, width, height))) return free
  let best: SheetRect[] | null = null
  let bestScore = Infinity
  for (const layout of poseLayouts(expected)) {
    const cells = sheetGridRects(width, height, layout.cols, layout.rows)
    const found = cells.map((cell) => contentInCell(rgba, width, height, cell))
    if (!found.slice(0, expected).every((rect) => rect)) continue
    let worstAcross = 0
    let worstDown = 0
    let score = 0
    for (let index = 0; index < expected; index++) {
      const cell = cells[index]
      const bg = cellBackdrop(rgba, width, height, cell)
      const col = index % layout.cols
      const row = Math.floor(index / layout.cols)
      if (col + 1 < layout.cols && index + 1 < expected) {
        const next = cells[index + 1]
        const ratio = gutterCut(
          rgba,
          width,
          height,
          cell.left + cell.width - 2,
          cell.top,
          next.left + 2,
          cell.top + cell.height,
          bg,
        )
        score += ratio
        if (ratio > worstAcross) worstAcross = ratio
      }
      const below = (row + 1) * layout.cols + col
      if (row + 1 < layout.rows && below < expected && below < cells.length) {
        const next = cells[below]
        const ratio = gutterCut(
          rgba,
          width,
          height,
          cell.left,
          cell.top + cell.height - 2,
          cell.left + cell.width,
          next.top + 2,
          bg,
        )
        score += ratio
        if (ratio > worstDown) worstDown = ratio
      }
    }
    if (worstAcross > 0.45 || worstDown > 0.72) continue
    const rects = found.slice(0, expected).filter((rect): rect is SheetRect => rect != null)
    if (rects.length !== expected || rects.some((rect) => cutIsWholeSheet(rect, width, height))) continue
    if (score < bestScore) {
      bestScore = score
      best = rects
    }
  }
  return best ?? []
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
  appearance?: string
  poses?: Array<{ id?: string; text?: string } | string> | null
}): string {
  const poses = normalizePoseLines(input.poses ?? basePoseLines())
  const cells = [
    'Cell 1: a large close-up of the face only. The face fills the cell.',
    ...poses.map(
      (pose, index) =>
        `Cell ${index + 2}: ${cellInstruction(pose)}. The figure fills the cell, head near the top, feet near the bottom.`,
    ),
  ]
  const lines = [
    FIGURE_SHEET_BRIEF,
    `Layout: exactly ${poses.length + 1} cells and no empty cells. Cell 1 is the large face on the left, about half the sheet, full height. The other ${poses.length} cells are the poses on the right, equal size. No extra cells.`,
    'The age and body in the appearance win over the drawing style. A child stays a child.',
    '',
    ...cells,
    '',
    `The only person is ${input.name.trim()}.`,
  ]
  const appearance = input.appearance?.trim()
  if (appearance) lines.push('', `Appearance of ${input.name.trim()}: ${appearance}`)
  const style = input.styleSentence?.trim()
  if (style) lines.push('', `Drawing style: ${style}`)
  return lines.join('\n')
}

export function onePosePrompt(input: {
  name: string
  action: string
  styleSentence?: string
  appearance?: string
}): string {
  const lines = [
    'Draw ONE full-body picture of a single person.',
    'Flat solid light grey background RGB 217,217,217. No floor, no shadow, no furniture, no frame, no text, no labels.',
    'The person is centered, not touching the edges. Do not add any other person.',
    `The only person is ${input.name.trim()}.`,
  ]
  const appearance = input.appearance?.trim()
  if (appearance) lines.push(`Appearance of ${input.name.trim()}: ${appearance}`)
  lines.push(`The person does this and nothing else: ${input.action.trim()}.`)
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
  sheetUrl?: string,
): T[] {
  const sheet = sheetUrl?.trim() ?? ''
  return placements.map((pl) => {
    if (!sameFigureName(pl.name, person)) return pl
    const chosen = placementUsesSitting(pl.poseId, pl.poseHint) ? sit ?? stand : stand
    if (!chosen?.imageUrl || (sheet && chosen.imageUrl.trim() === sheet)) return pl
    if (pl.imageUrl === chosen.imageUrl && pl.libraryAssetId === chosen.assetId) return pl
    return { ...pl, imageUrl: chosen.imageUrl, libraryAssetId: chosen.assetId, match: 'reuse' as const, matchNoteDe: 'Figurenbogen.' }
  })
}
