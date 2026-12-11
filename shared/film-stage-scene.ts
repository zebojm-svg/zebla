/**
 * Eine Szene auf der Bühne: aufeinanderfolgende Bilder am selben Ort.
 * Eine Lage, ein Grundbild. Die einzelnen Bilder sind Ausschnitte daraus.
 */

import { sameFigureName } from './film-figure-sheet.js'
import { ARRANGE_CANVAS, arrangeLayersFromPanel } from './film-still-arrange.js'
import { scenePlanRows } from './film-stage-plan.js'
import { stageCatalog, stagePlaceForPanel } from './film-stage-places.js'
import { inferDialogLineKind, type Dialog } from './types.js'
import type {
  FilmPlacement,
  FilmStoryboard,
  FilmStoryboardPanel,
  StagePersonBox,
  StagePersonBoxes,
  StageShoulderShot,
} from './film-storyboard.js'

export type StageFrameKind = 'totale' | 'nah' | 'halbnah' | 'schulter'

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
      action: prev?.action,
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

export function namesOnStage(placements: Array<{ name: string }>): string[] {
  const names: string[] = []
  for (const person of placements) {
    const name = person.name.trim()
    if (!name || names.some((have) => sameFigureName(have, name))) continue
    names.push(name)
  }
  return names
}

/** Links und rechts aus den Kopf-Mitten im Grundbild. Genau zwei Personen. */
export function shoulderViews(
  boxes: StagePersonBoxes[],
): Array<{ faceName: string; foregroundName: string; foregroundOnLeft: boolean }> {
  if (boxes.length !== 2) return []
  const sorted = [...boxes].sort((a, b) => {
    const ax = a.head.x + a.head.w / 2
    const bx = b.head.x + b.head.w / 2
    if (Math.abs(ax - bx) > 0.001) return ax - bx
    const ab = a.body.x + a.body.w / 2
    const bb = b.body.x + b.body.w / 2
    if (Math.abs(ab - bb) > 0.001) return ab - bb
    return a.name.localeCompare(b.name, 'de')
  })
  const left = sorted[0]!
  const right = sorted[1]!
  return [
    { faceName: right.name, foregroundName: left.name, foregroundOnLeft: true },
    { faceName: left.name, foregroundName: right.name, foregroundOnLeft: false },
  ]
}

export function acceptedShoulderUrl(shots: StageShoulderShot[] | undefined, faceName: string | undefined): string {
  if (!faceName?.trim()) return ''
  const shot = (shots ?? []).find((item) => sameFigureName(item.faceName, faceName))
  return shot?.url?.trim() || ''
}

/** Vorschlag behält eine übernommene Adresse und legt den neuen Vorschlag daneben. */
export function writeShoulderShot(
  shots: StageShoulderShot[] | undefined,
  input: { faceName: string; foregroundName: string; pendingUrl?: string },
  mode: 'pending' | 'accept' | 'discard' | 'remove',
): StageShoulderShot[] {
  const face = input.faceName.trim()
  const prev = (shots ?? []).find((item) => sameFigureName(item.faceName, face))
  const rest = (shots ?? []).filter((item) => !sameFigureName(item.faceName, face))
  if (mode === 'remove') return rest
  if (mode === 'discard') {
    if (!prev?.url?.trim()) return rest
    return [...rest, { faceName: prev.faceName, foregroundName: prev.foregroundName, url: prev.url }]
  }
  if (mode === 'accept') {
    const url = prev?.pendingUrl?.trim() || ''
    if (!url) return shots ?? []
    return [
      ...rest,
      {
        faceName: prev?.faceName || face,
        foregroundName: input.foregroundName.trim() || prev?.foregroundName || '',
        url,
      },
    ]
  }
  const pendingUrl = input.pendingUrl?.trim() || ''
  return [
    ...rest,
    {
      faceName: face,
      foregroundName: input.foregroundName.trim() || prev?.foregroundName || '',
      ...(prev?.url?.trim() ? { url: prev.url } : {}),
      ...(pendingUrl ? { pendingUrl } : {}),
    },
  ]
}

/**
 * Sobald ein Schulter-Bild übernommen ist: erste Zeile Totale,
 * dann bei Sprecherwechsel abwechselnd Schulter und Nah auf den Sprecher.
 * Ohne Schulter-Bild bleibt jede Sprechzeile Nah.
 */
export function suggestFramesForScene(input: {
  panels: Array<{
    id: string
    isFirst: boolean
    lineKind?: string
    speaker?: string
    people: string[]
  }>
  shoulderFaces: string[]
}): Map<string, { kind: StageFrameKind; name?: string }> {
  const ready = input.shoulderFaces.map((name) => name.trim()).filter(Boolean)
  const useShoulder = ready.length > 0
  const out = new Map<string, { kind: StageFrameKind; name?: string }>()
  let alt: 'schulter' | 'nah' = 'schulter'
  let lastSpeaker = ''
  let lastSpeech: { kind: StageFrameKind; name?: string } | null = null
  for (const panel of input.panels) {
    const speaker = panel.speaker?.trim() ?? ''
    const hit = panel.people.find((name) => sameFigureName(name, speaker))
    const wide = panel.isFirst || panel.lineKind === 'narrator' || panel.lineKind === 'action' || !hit
    if (wide) {
      out.set(panel.id, { kind: 'totale' })
      if (panel.isFirst && hit && panel.lineKind !== 'narrator' && panel.lineKind !== 'action') {
        lastSpeaker = hit
        lastSpeech = { kind: 'totale' }
      }
      continue
    }
    if (!useShoulder) {
      out.set(panel.id, { kind: 'nah', name: hit })
      continue
    }
    if (lastSpeech && sameFigureName(lastSpeaker, hit)) {
      out.set(panel.id, { kind: lastSpeech.kind, name: hit })
      continue
    }
    const canShoulder = alt === 'schulter' && ready.some((name) => sameFigureName(name, hit))
    const hint = canShoulder
      ? { kind: 'schulter' as const, name: hit }
      : { kind: 'nah' as const, name: hit }
    alt = alt === 'schulter' ? 'nah' : 'schulter'
    lastSpeaker = hit
    lastSpeech = hint
    out.set(panel.id, hint)
  }
  return out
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

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

/** box_2d von Gemini: [oben, links, unten, rechts], 0 bis 1000. Werte bis 1 gelten als Anteile. */
export function boxFromBox2d(raw: unknown): StagePersonBox | undefined {
  if (!Array.isArray(raw) || raw.length < 4) return undefined
  const nums = raw.slice(0, 4).map((value) => (typeof value === 'number' ? value : Number(value)))
  if (nums.some((value) => !Number.isFinite(value))) return undefined
  const scale = Math.max(...nums.map((value) => Math.abs(value))) <= 1.5 ? 1 : 1000
  let [top, left, bottom, right] = nums.map((value) => value / scale)
  if (bottom < top) [top, bottom] = [bottom, top]
  if (right < left) [left, right] = [right, left]
  const x = clamp(left, 0, 1)
  const y = clamp(top, 0, 1)
  const w = clamp(right, 0, 1) - x
  const h = clamp(bottom, 0, 1) - y
  if (w < 0.01 || h < 0.01) return undefined
  return { x: round4(x), y: round4(y), w: round4(w), h: round4(h) }
}

export function parsePersonBoxes(raw: unknown, names: string[]): StagePersonBoxes[] {
  const rows = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { personen?: unknown }).personen)
      ? (raw as { personen: unknown[] }).personen
      : []
  const out: StagePersonBoxes[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const item = row as { name?: unknown; kopf?: unknown; koerper?: unknown; body?: unknown; head?: unknown }
    const written = typeof item.name === 'string' ? item.name.trim() : ''
    const name = names.find((person) => sameFigureName(person, written))
    if (!name || out.some((have) => sameFigureName(have.name, name))) continue
    const head = boxFromBox2d(item.kopf ?? item.head)
    const body = boxFromBox2d(item.koerper ?? item.body)
    if (!head || !body) continue
    out.push({ name, head, body })
  }
  return out
}

/**
 * Nah: Mitte auf dem Kopf, Höhe etwa dreimal die Kopfhöhe, Kopf im oberen Drittel.
 * Der Kopf wird oben nicht abgeschnitten.
 */
export function cropAroundHead(
  head: StagePersonBox,
  opts?: { minSize?: number; air?: number },
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const headH = Math.max(head.h, 0.02)
  const airRatio = opts?.air ?? 0.1
  let size = clamp(Math.max(headH * 3.3, opts?.minSize ?? 0.22), 0.05, 1)
  const room = 1 - head.y
  if (size > room) size = Math.max(0.05, room)
  const air = Math.min(headH * airRatio, size * 0.12)
  let y = head.y - air
  if (y < 0) y = 0
  if (y > head.y) y = head.y
  if (y + size > 1) y = Math.max(0, 1 - size)
  if (y > head.y) {
    y = head.y
    size = Math.max(0.05, Math.min(size, 1 - y))
  }
  const headCx = head.x + head.w / 2
  let x = headCx - size / 2
  if (x > head.x) x = head.x
  if (x + size < head.x + head.w) x = head.x + head.w - size
  x = clamp(x, 0, Math.max(0, 1 - size))
  return { x: round4(x), y: round4(y), w: round4(size), h: round4(size) }
}

/** Halbnah: alle Körper, mit Rand, im Seitenverhältnis des Grundbilds. */
export function cropAroundBodies(
  bodies: StagePersonBox[],
  opts?: { above?: boolean },
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  if (!bodies.length) return { x: 0, y: 0, w: 1, h: 1 }
  const left = Math.min(...bodies.map((box) => box.x))
  const top = Math.min(...bodies.map((box) => box.y))
  const right = Math.max(...bodies.map((box) => box.x + box.w))
  const bottom = Math.max(...bodies.map((box) => box.y + box.h))
  const pad = 0.05
  const l = clamp(left - pad, 0, 1)
  const t = clamp(top - (opts?.above === false ? 0 : pad), 0, 1)
  const r = clamp(right + pad, 0, 1)
  const b = clamp(bottom + pad, 0, 1)
  let size = clamp(Math.max(r - l, b - t), 0.22, 1)
  const cx = (Math.min(l, r) + Math.max(l, r)) / 2
  const cy = (Math.min(t, b) + Math.max(t, b)) / 2
  let x = cx - size / 2
  let y = cy - size / 2
  if (x > l) x = l
  if (y > t) y = t
  if (x + size < r) x = r - size
  if (y + size < b) y = b - size
  if (x < 0) x = 0
  if (y < 0) y = 0
  if (x + size > 1) x = Math.max(0, 1 - size)
  if (y + size > 1) y = Math.max(0, 1 - size)
  return { x: round4(x), y: round4(y), w: round4(size), h: round4(size) }
}

export function frameRect(
  kind: StageFrameKind,
  name: string | undefined,
  panel: FilmStoryboardPanel,
  poses: Array<{ name: string; pose: 'steht' | 'sitzt' }> = [],
  boxes: StagePersonBoxes[] = [],
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  if (kind === 'totale' || kind === 'schulter') return { x: 0, y: 0, w: 1, h: 1 }
  if (kind === 'nah') {
    const found = boxes.find((item) => name && sameFigureName(item.name, name))
    if (found) return cropAroundHead(found.head)
  }
  if (kind === 'halbnah' && boxes.length) return cropAroundBodies(boxes.map((item) => item.body))
  const layers = arrangeLayersFromPanel(panel, ARRANGE_CANVAS.width, ARRANGE_CANVAS.height, [], poses).filter(
    (layer) => layer.puppet,
  )
  const box = (layer: (typeof layers)[number]): StagePersonBox => ({
    x: layer.x / ARRANGE_CANVAS.width,
    y: layer.y / ARRANGE_CANVAS.height,
    w: layer.width / ARRANGE_CANVAS.width,
    h: layer.height / ARRANGE_CANVAS.height,
  })
  if (kind === 'nah') {
    const layer = layers.find((item) => name && sameFigureName(item.puppetName ?? '', name))
    if (!layer) return { x: 0, y: 0, w: 1, h: 1 }
    const fig = box(layer)
    return cropAroundHead({ x: fig.x, y: fig.y, w: fig.w, h: Math.max(fig.h * 0.25, 0.02) }, { minSize: 0.36, air: 0 })
  }
  if (!layers.length) return fitFrame(0.5, 0.55, 0.7)
  return cropAroundBodies(layers.map(box), { above: false })
}

export function shownStageFrame(
  stored: StageFrame | undefined,
  suggestion: { kind: StageFrameKind; name?: string },
  rectFor: (kind: StageFrameKind, name?: string) => Pick<StageFrame, 'x' | 'y' | 'w' | 'h'>,
): StageFrame {
  if (stored?.moved && stored.kind !== 'schulter' && stored.w > 0 && stored.h > 0) {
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

function poseOf(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel) {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  const follow = Boolean(master && master.id !== panel.id && !panel.stageLayoutOwn)
  const posePanel: FilmStoryboardPanel = follow && master
    ? { ...panel, placements: sharedPlacements(master.placements, panel.placements) }
    : panel
  const poseId = follow && master ? master.id : panel.id
  const row = scenePlanRows(dialog, board).rows.find((item) => item.panelId === poseId)
  const poses = (row?.people ?? []).map((person) => ({ name: person.name, pose: person.pose }))
  return { group, master, posePanel, poses, boxes: master?.stagePeopleBoxes ?? [] }
}

function suggestionFor(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel) {
  const { group, master } = poseOf(dialog, board, panel)
  const ids = group?.panelIds ?? [panel.id]
  const described = ids.flatMap((id, index) => {
    const item = board.panels.find((candidate) => candidate.id === id)
    if (!item) return []
    const line = lineOf(dialog, item)
    const people = poseOf(dialog, board, item).posePanel.placements.map((person) => person.name)
    return [
      {
        id,
        isFirst: index === 0,
        lineKind: line ? inferDialogLineKind(line) : 'action',
        speaker: line?.speaker,
        people,
      },
    ]
  })
  const faces = (master?.stageShoulderShots ?? []).filter((shot) => shot.url?.trim()).map((shot) => shot.faceName)
  return (
    suggestFramesForScene({ panels: described, shoulderFaces: faces }).get(panel.id) ?? { kind: 'totale' as const }
  )
}

/** Ausschnitt, den diese Einstellung aus dem Grundbild schneidet. Schulter ist das ganze Bild. */
export function rectForPanel(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  kind: StageFrameKind,
  name?: string,
): Pick<StageFrame, 'x' | 'y' | 'w' | 'h'> {
  const { posePanel, poses, boxes } = poseOf(dialog, board, panel)
  return frameRect(kind, name, posePanel, poses, boxes)
}

/** Was dieses Bild aus dem Grundbild zeigt. */
export function frameForPanel(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel): StageFrame {
  const { posePanel, poses, boxes } = poseOf(dialog, board, panel)
  return shownStageFrame(panel.stageFrame, suggestionFor(dialog, board, panel), (kind, name) =>
    frameRect(kind, name, posePanel, poses, boxes),
  )
}

export function sceneMaster(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panelId: string,
): FilmStoryboardPanel | undefined {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  return board.panels.find((item) => item.id === group?.panelIds[0])
}

export function sceneBaseUrl(dialog: SceneDialog, board: FilmStoryboard, panelId: string): string {
  const master = sceneMaster(dialog, board, panelId)
  return master?.stageSceneBaseUrl?.trim() || master?.stageSceneBasePendingUrl?.trim() || ''
}

/** Übernommenes Schulter-Bild, wenn die Einstellung darauf zeigt. */
export function shoulderPictureUrl(dialog: SceneDialog, board: FilmStoryboard, panel: FilmStoryboardPanel): string {
  const setting = frameForPanel(dialog, board, panel)
  if (setting.kind !== 'schulter' || !setting.name) return ''
  const master = sceneMaster(dialog, board, panel.id)
  return acceptedShoulderUrl(master?.stageShoulderShots, setting.name)
}

/**
 * Abspielen: dasselbe Grundbild zoomt. Ein anderes Bild (andere Kameraseite) ist das ganze Bild.
 * Fehlt der Schulter-Blick, wird Nah aus dem Grundbild gezeigt.
 */
export function watchFrame(
  dialog: SceneDialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  shownUrl: string,
  setting: StageFrame = frameForPanel(dialog, board, panel),
): StageFrame {
  const base = sceneBaseUrl(dialog, board, panel.id)
  if (shownUrl && base && shownUrl !== base) {
    if (setting.kind === 'schulter') return { kind: 'schulter', name: setting.name, x: 0, y: 0, w: 1, h: 1 }
    return { kind: 'totale', x: 0, y: 0, w: 1, h: 1 }
  }
  if (setting.kind === 'schulter' && setting.name) {
    return { kind: 'nah', name: setting.name, ...rectForPanel(dialog, board, panel, 'nah', setting.name) }
  }
  return setting
}
