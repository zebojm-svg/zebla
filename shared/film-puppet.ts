/**
 * Zwei feste Puppen. Kein Bild, keine KI.
 * Steht ist hoch, sitzt ist breit. Die Farbe ist die Kleidung.
 */

export type PuppetPose = 'steht' | 'sitzt'

export const PUPPET_SKIN = '#f3d2b0'
export const PUPPET_FALLBACK = '#64748b'

export function puppetPoseOf(
  input: { poseId?: string; poseHint?: string; action?: string },
  planPose?: PuppetPose | null,
): PuppetPose {
  if (planPose === 'sitzt' || planPose === 'steht') return planPose
  const blob = `${input.poseId ?? ''} ${input.poseHint ?? ''} ${input.action ?? ''}`
  return /sitz/i.test(blob) ? 'sitzt' : 'steht'
}

export function puppetBox(
  pose: PuppetPose,
  scale: number,
  canvasW: number,
): { width: number; height: number } {
  const clamped = Math.min(1.8, Math.max(0.25, scale))
  const standing = Math.max(36, canvasW * 0.18 * clamped)
  if (pose === 'sitzt') {
    const width = standing * 1.45
    return { width, height: width * 0.62 }
  }
  return { width: standing, height: standing * 1.55 }
}

type Mark = {
  kind: 'ellipse' | 'rect'
  x: number
  y: number
  w: number
  h: number
  rx: number
  fill: string
}

/** Formen in 0–1 der Puppenbox. Der Kopf bleibt hell, der Körper trägt die Kleiderfarbe. */
export function puppetMarks(pose: PuppetPose, color: string, width: number, height: number): Mark[] {
  const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : PUPPET_FALLBACK
  const sx = (n: number) => n * width
  const sy = (n: number) => n * height
  if (pose === 'sitzt') {
    return [
      { kind: 'ellipse', x: sx(0.34), y: sy(0.28), w: sx(0.22), h: sy(0.3), rx: 0, fill: PUPPET_SKIN },
      { kind: 'rect', x: sx(0.2), y: sy(0.4), w: sx(0.34), h: sy(0.28), rx: sx(0.06), fill },
      { kind: 'rect', x: sx(0.28), y: sy(0.64), w: sx(0.5), h: sy(0.14), rx: sx(0.05), fill },
      { kind: 'rect', x: sx(0.7), y: sy(0.64), w: sx(0.12), h: sy(0.28), rx: sx(0.04), fill },
    ]
  }
  return [
    { kind: 'ellipse', x: sx(0.5), y: sy(0.16), w: sx(0.42), h: sy(0.2), rx: 0, fill: PUPPET_SKIN },
    { kind: 'rect', x: sx(0.28), y: sy(0.26), w: sx(0.44), h: sy(0.32), rx: sx(0.08), fill },
    { kind: 'rect', x: sx(0.32), y: sy(0.56), w: sx(0.14), h: sy(0.38), rx: sx(0.05), fill },
    { kind: 'rect', x: sx(0.54), y: sy(0.56), w: sx(0.14), h: sy(0.38), rx: sx(0.05), fill },
  ]
}

function xml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Puppe als Bild für die Vorlage ans Verschönern. Das Namensschild liegt darüber, ungespiegelt. */
export function puppetSvg(pose: PuppetPose, color: string, width: number, height: number): string {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const marks = puppetMarks(pose, color, w, h)
    .map((mark) => {
      if (mark.kind === 'ellipse') {
        return `<ellipse cx="${mark.x}" cy="${mark.y}" rx="${mark.w / 2}" ry="${mark.h / 2}" fill="${mark.fill}"/>`
      }
      return `<rect x="${mark.x}" y="${mark.y}" width="${mark.w}" height="${mark.h}" rx="${mark.rx}" fill="${mark.fill}"/>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${marks}</svg>`
}

export function puppetLabelSvg(name: string, width: number): string {
  const text = name.trim()
  const w = Math.max(1, Math.round(width))
  const h = Math.max(18, Math.round(w * 0.22))
  if (!text) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"/>`
  }
  const size = Math.max(10, Math.round(h * 0.62))
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${h / 3}" fill="#1e293b"/><text x="${w / 2}" y="${h * 0.72}" text-anchor="middle" font-family="sans-serif" font-size="${size}" font-weight="700" fill="#f8fafc">${xml(text)}</text></svg>`
}
