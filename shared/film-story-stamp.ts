/**
 * Text-Hash am Bild: veraltet nur, wenn ein Stempel da ist und der Text nicht mehr passt.
 */
import { lineStoryText } from './film-dialog-native.js'
import type { Dialog, DialogLine } from './types.js'

export function normalizeStoryText(text: string): string {
  return (text || '').replace(/\s+/g, ' ').trim().toLowerCase()
}

export function storyTextHash(text: string): string {
  let hash = 5381
  const n = normalizeStoryText(text)
  for (let i = 0; i < n.length; i++) hash = Math.imul(hash, 33) ^ n.charCodeAt(i)
  return (hash >>> 0).toString(16)
}

export function storyStampForDialog(
  dialog: Pick<Dialog, 'sections'>,
  lineIds: string[],
): Record<string, string> {
  const byId = new Map<string, DialogLine>()
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) byId.set(line.id, line)
  }
  const stamp: Record<string, string> = {}
  for (const id of lineIds) {
    const line = byId.get(id)
    if (!line) continue
    stamp[id] = storyTextHash(lineStoryText(line))
  }
  return stamp
}

export function mergeStoryStamp(
  prev: Record<string, string> | undefined,
  next: Record<string, string>,
): Record<string, string> {
  return { ...(prev ?? {}), ...next }
}

export function lineIdsForPanelGroup(
  board: { panels: Array<{ id: string; lineIds?: string[] }> },
  panelIds: string[],
): string[] {
  const want = new Set(panelIds)
  const ids = new Set<string>()
  for (const panel of board.panels) {
    if (!want.has(panel.id)) continue
    for (const id of panel.lineIds ?? []) ids.add(id)
  }
  return [...ids]
}
