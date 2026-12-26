/**
 * Lebendig mit kleinen Stücken: Statt beim Blinzeln das ganze Bild auszutauschen, schneidet Zebla
 * aus der gemalten Fassung (Augen zu, Blick, Hand, Mund) nur das Stück heraus, das sich geändert hat.
 * Beim Abspielen liegt das Stück mit weichem Rand genau über dem Grundbild und zoomt mit der Kamera mit.
 * Keine KI: Das Stück findet ein Pixel-Vergleich. Hat die Bild-KI das ganze Bild verschoben oder
 * verändert, gibt es kein Stück (dann bleibt das Bild ruhig, statt zu flackern).
 */
import sharp from 'sharp'
import { matchTintTo } from './film-color-match.js'
import type { LivingPatch } from '../shared/film-mimic.js'

export type CutPatch = { buffer: Buffer; x: number; y: number; w: number; h: number }

const GRID = 128

async function gridOf(image: Buffer, width: number, height: number): Promise<Buffer> {
  return sharp(image).removeAlpha().resize(width, height, { fit: 'fill' }).raw().toBuffer()
}

/**
 * Das geänderte Stück zwischen Grundbild und Fassung.
 * face: Augen oder Mund, also ein kleines Stück mitten im Bild. Sonst eine Hand (grösser).
 */
export async function cutLivingPatch(
  base: Buffer,
  variant: Buffer,
  part: 'face' | 'hand' = 'face',
): Promise<CutPatch | null> {
  const maxShare = part === 'face' ? 0.08 : 0.3
  const [bm, vm] = await Promise.all([sharp(base).metadata(), sharp(variant).metadata()])
  const W = bm.width ?? 0
  const H = bm.height ?? 0
  if (!W || !H || !vm.width || !vm.height) return null
  // Anderes Seitenverhältnis: die KI hat den Ausschnitt verändert, das Stück passt nicht.
  if (Math.abs(W / H - vm.width / vm.height) > 0.02) return null
  const gw = GRID
  const gh = Math.max(8, Math.round((GRID * H) / W))
  const [a, b] = await Promise.all([gridOf(base, gw, gh), gridOf(variant, gw, gh)])
  const diff = new Float32Array(gw * gh)
  for (let i = 0; i < gw * gh; i += 1) {
    const o = i * 3
    diff[i] = Math.max(Math.abs(a[o]! - b[o]!), Math.abs(a[o + 1]! - b[o + 1]!), Math.abs(a[o + 2]! - b[o + 2]!))
  }
  const sorted = Array.from(diff).sort((x, y) => x - y)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const threshold = Math.max(18, median * 3 + 10)
  const on = new Uint8Array(gw * gh)
  for (let i = 0; i < gw * gh; i += 1) on[i] = diff[i]! > threshold ? 1 : 0

  // Zusammenhängende Flecken (8 Nachbarn), mit ihrer Stärke.
  const label = new Int32Array(gw * gh).fill(-1)
  const blobs: Array<{ x0: number; y0: number; x1: number; y1: number; sum: number; n: number }> = []
  for (let start = 0; start < gw * gh; start += 1) {
    if (!on[start] || label[start]! >= 0) continue
    const id = blobs.length
    const blob = { x0: gw, y0: gh, x1: 0, y1: 0, sum: 0, n: 0 }
    const stack = [start]
    label[start] = id
    while (stack.length) {
      const i = stack.pop()!
      const x = i % gw
      const y = (i - x) / gw
      blob.x0 = Math.min(blob.x0, x)
      blob.y0 = Math.min(blob.y0, y)
      blob.x1 = Math.max(blob.x1, x)
      blob.y1 = Math.max(blob.y1, y)
      blob.sum += diff[i]!
      blob.n += 1
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
          const j = ny * gw + nx
          if (on[j] && label[j]! < 0) {
            label[j] = id
            stack.push(j)
          }
        }
      }
    }
    blobs.push(blob)
  }
  if (!blobs.length) return null
  const strongest = Math.max(...blobs.map((blob) => blob.sum))
  // Kleine Störungen weit weg zählen nicht; zwei Augen sind zwei gleich starke Flecken.
  const keep = blobs.filter((blob) => blob.n >= 2 && blob.sum >= strongest * 0.2)
  if (!keep.length) return null
  // Überall verstreute Änderungen: die KI hat mehr als ein Stück verändert.
  const changedCells = blobs.reduce((n, blob) => n + blob.n, 0)
  if (changedCells > gw * gh * maxShare * 1.5) return null
  let x0 = Math.min(...keep.map((blob) => blob.x0))
  let y0 = Math.min(...keep.map((blob) => blob.y0))
  let x1 = Math.max(...keep.map((blob) => blob.x1)) + 1
  let y1 = Math.max(...keep.map((blob) => blob.y1)) + 1
  // Die Hand mit viel Rand: Ein Stück mitten durch die Finger gäbe eine Kante.
  const pad = part === 'hand' ? 6 : 2
  x0 = Math.max(0, x0 - pad)
  y0 = Math.max(0, y0 - pad)
  x1 = Math.min(gw, x1 + pad)
  y1 = Math.min(gh, y1 + pad)
  const share = ((x1 - x0) * (y1 - y0)) / (gw * gh)
  if (share > maxShare) return null
  if (part === 'face') {
    // Augen und Mund liegen nie am Bildrand und sind nie hoch und schmal: sonst hat die KI etwas anderes verändert.
    if ((y1 - y0) / gh > 0.2 || (x1 - x0) / gw > 0.36) return null
    if (x0 <= 0 || y0 <= 0 || x1 >= gw || y1 >= gh) return null
  }

  const left = Math.floor((x0 / gw) * W)
  const top = Math.floor((y0 / gh) * H)
  const width = Math.min(W - left, Math.ceil(((x1 - x0) / gw) * W))
  const height = Math.min(H - top, Math.ceil(((y1 - y0) / gh) * H))
  if (width < 8 || height < 8) return null

  const sameSize =
    vm.width === W && vm.height === H
      ? variant
      : await sharp(variant).resize(W, H, { fit: 'fill' }).png().toBuffer()
  const region = { left, top, width, height }
  const [piece, under] = await Promise.all([
    sharp(sameSize).removeAlpha().extract(region).png().toBuffer(),
    sharp(base).removeAlpha().extract(region).png().toBuffer(),
  ])
  const tinted = await matchTintTo(piece, under, 1)
  // Weicher Rand: innen deckend, aussen durchsichtig, damit keine Naht sichtbar ist.
  const soft = Math.max(2, Math.round(Math.min(width, height) * (part === 'hand' ? 0.2 : 0.14)))
  const mask = await sharp({
    create: { width, height, channels: 3, background: { r: 0, g: 0, b: 0 } },
  })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${soft}" y="${soft}" width="${Math.max(1, width - soft * 2)}" height="${Math.max(1, height - soft * 2)}" rx="${soft}" ry="${soft}" fill="#fff"/></svg>`,
        ),
      },
    ])
    .blur(Math.max(0.5, soft / 2))
    .extractChannel(0)
    .raw()
    .toBuffer()
  const buffer = await sharp(tinted).removeAlpha().joinChannel(mask, { raw: { width, height, channels: 1 } }).png().toBuffer()
  return { buffer, x: left / W, y: top / H, w: width / W, h: height / H }
}

/**
 * Das Stück einer Person in einem ganzen Bild: nur im Kasten um ihren Kopf suchen. Beide Bilder werden
 * gleich weich gemacht und grob verglichen. So zählen die feinen Linien-Unterschiede vom Hochrechnen
 * nicht, die geschlossenen Augen oder der offene Mund aber schon. Lage und Grösse gelten im ganzen Bild.
 */
export async function cutLivingPatchIn(
  base: Buffer,
  variant: Buffer,
  head: { x: number; y: number; w: number; h: number },
  part: 'blink' | 'mouth' = 'blink',
): Promise<CutPatch | null> {
  const [bm, vm] = await Promise.all([sharp(base).metadata(), sharp(variant).metadata()])
  const W = bm.width ?? 0
  const H = bm.height ?? 0
  if (!W || !H || !vm.width || !vm.height) return null
  if (Math.abs(W / H - vm.width / vm.height) > 0.02) return null
  const sameSize =
    vm.width === W && vm.height === H ? variant : await sharp(variant).resize(W, H, { fit: 'fill' }).png().toBuffer()
  const rx = Math.max(0, Math.floor((head.x - head.w * 0.25) * W))
  const ry = Math.max(0, Math.floor((head.y - head.h * 0.2) * H))
  const rw = Math.min(W, Math.ceil((head.x + head.w * 1.25) * W)) - rx
  const rh = Math.min(H, Math.ceil((head.y + head.h * 1.2) * H)) - ry
  if (rw < 24 || rh < 24) return null
  const area = { left: rx, top: ry, width: rw, height: rh }
  const gw = 40
  const gh = Math.max(8, Math.round((gw * rh) / rw))
  const soft = (image: Buffer) =>
    sharp(image).removeAlpha().extract(area).blur(Math.max(1, rw / 300)).resize(gw, gh, { fit: 'fill' }).raw().toBuffer()
  const [a, b] = await Promise.all([soft(base), soft(sameSize)])
  const diff = new Float32Array(gw * gh)
  for (let i = 0; i < gw * gh; i += 1) {
    const o = i * 3
    diff[i] = Math.max(Math.abs(a[o]! - b[o]!), Math.abs(a[o + 1]! - b[o + 1]!), Math.abs(a[o + 2]! - b[o + 2]!))
  }
  const sorted = Array.from(diff).sort((x, y) => x - y)
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  const threshold = Math.max(12, median * 2 + 8)
  const label = new Int32Array(gw * gh).fill(-1)
  const blobs: Array<{ x0: number; y0: number; x1: number; y1: number; sum: number }> = []
  for (let start = 0; start < gw * gh; start += 1) {
    if (diff[start]! <= threshold || label[start]! >= 0) continue
    const blob = { x0: gw, y0: gh, x1: 0, y1: 0, sum: 0 }
    const stack = [start]
    label[start] = blobs.length
    while (stack.length) {
      const i = stack.pop()!
      const x = i % gw
      const y = (i - x) / gw
      blob.x0 = Math.min(blob.x0, x)
      blob.y0 = Math.min(blob.y0, y)
      blob.x1 = Math.max(blob.x1, x)
      blob.y1 = Math.max(blob.y1, y)
      blob.sum += diff[i]!
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue
          const j = ny * gw + nx
          if (diff[j]! > threshold && label[j]! < 0) {
            label[j] = blobs.length
            stack.push(j)
          }
        }
      }
    }
    blobs.push(blob)
  }
  if (!blobs.length) return null
  const strongest = Math.max(...blobs.map((blob) => blob.sum))
  const keep = blobs.filter((blob) => blob.sum >= strongest * 0.15)
  const pad = 3
  let x0 = Math.max(0, Math.min(...keep.map((blob) => blob.x0)) - pad)
  const y0 = Math.max(0, Math.min(...keep.map((blob) => blob.y0)) - pad)
  let x1 = Math.min(gw, Math.max(...keep.map((blob) => blob.x1)) + 1 + pad)
  const y1 = Math.min(gh, Math.max(...keep.map((blob) => blob.y1)) + 1 + pad)
  if (part === 'blink') {
    // Beide Augen: über die ganze Kopfbreite, auch wenn sich ein Auge kaum sichtbar verändert hat.
    x0 = Math.min(x0, Math.floor(gw * 0.12))
    x1 = Math.max(x1, Math.ceil(gw * 0.88))
  }
  // Fast der ganze Kopf hat sich verändert: Die KI hat das Gesicht neu gezeichnet.
  if (((x1 - x0) * (y1 - y0)) / (gw * gh) > 0.55) return null
  const left = rx + Math.floor((x0 / gw) * rw)
  const top = ry + Math.floor((y0 / gh) * rh)
  const width = Math.min(W - left, Math.ceil(((x1 - x0) / gw) * rw))
  const height = Math.min(H - top, Math.ceil(((y1 - y0) / gh) * rh))
  if (width < 8 || height < 8) return null
  const region = { left, top, width, height }
  const [piece, under] = await Promise.all([
    sharp(sameSize).removeAlpha().extract(region).png().toBuffer(),
    sharp(base).removeAlpha().extract(region).png().toBuffer(),
  ])
  const tinted = await matchTintTo(piece, under, 1)
  // Breiter weicher Rand: Er liegt in Haut und Haar, die gleich geblieben sind.
  const edge = Math.max(2, Math.round(Math.min(width, height) * 0.3))
  const mask = await sharp({ create: { width, height, channels: 3, background: { r: 0, g: 0, b: 0 } } })
    .composite([
      {
        input: Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${edge}" y="${edge}" width="${Math.max(1, width - edge * 2)}" height="${Math.max(1, height - edge * 2)}" rx="${edge}" ry="${edge}" fill="#fff"/></svg>`,
        ),
      },
    ])
    .blur(Math.max(0.5, edge / 2))
    .extractChannel(0)
    .raw()
    .toBuffer()
  const buffer = await sharp(tinted).removeAlpha().joinChannel(mask, { raw: { width, height, channels: 1 } }).png().toBuffer()
  return { buffer, x: left / W, y: top / H, w: width / W, h: height / H }
}

/** Gespeichertes Stück aus einem ausgeschnittenen Stück und der hochgeladenen Adresse. */
export function storedPatch(cut: CutPatch, url: string, baseUrl: string, fromUrl: string): LivingPatch {
  const round = (value: number) => Math.round(value * 10000) / 10000
  return { url, base: baseUrl, from: fromUrl, x: round(cut.x), y: round(cut.y), w: round(cut.w), h: round(cut.h) }
}
