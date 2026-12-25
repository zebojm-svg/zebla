/**
 * Lage der Szene, der Ausschnitt, und wo die Personen im Grundbild sitzen.
 * Die Personen zu finden ist ein Text-Aufruf. Keine Bild-KI, keine Prüfschleife.
 */

import sharp from 'sharp'
import { chatJsonWithImages } from './ai.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { applyPanelLayout, type ArrangeLayerUpdate } from '../shared/film-still-arrange.js'
import { appearanceForPaint } from '../shared/film-figure-card.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { scenePlanRows } from '../shared/film-stage-plan.js'
import {
  parsePersonBoxes,
  parseThingBoxes,
  personAnswerNote,
  sceneAskedThings,
  absentMimicFrames,
  thingFramesInsteadOfMimic,
  plannedMimicFrames,
  conversationBenchFrames,
  sceneBaseUrl,
  stageSceneOf,
  stageSceneGroups,
  sharedPlacements,
  type StageFrame,
} from '../shared/film-stage-scene.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from '../shared/film-storyboard.js'
import { isNarratorName, isStageSpeaker, type Dialog } from '../shared/types.js'

async function loadBoard(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return { dialog, board: normalizeFilmStoryboard(dialog.filmStoryboard) }
}

async function saveBoard(
  dialogId: string,
  userId: string,
  board: FilmStoryboard,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const updated = await updateDialog(
    dialogId,
    userId,
    { filmStoryboard: normalizeFilmStoryboard(board) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Das Bild konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

export async function saveStageSceneLayout(
  dialogId: string,
  userId: string,
  panelId: string,
  updates: ArrangeLayerUpdate[],
  scope: 'scene' | 'panel',
  profile?: UserProfile | null,
  stageThings?: string,
  stageSplitY?: number,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  if (!board.panels.some((panel) => panel.id === panelId)) throw new Error('Dieses Bild gibt es nicht.')
  const laid = applyPanelLayout(board, panelId, updates, stageThings, stageSplitY)
  const source = laid.panels.find((panel) => panel.id === panelId)
  if (!source) throw new Error('Dieses Bild gibt es nicht.')
  const group = stageSceneOf(stageSceneGroups(dialog, laid), panelId)
  const mates = new Set(group?.panelIds ?? [panelId])
  const next: FilmStoryboard = {
    ...laid,
    panels: laid.panels.map((panel) => {
      if (panel.id === panelId) return { ...panel, stageLayoutOwn: scope === 'panel' }
      if (scope !== 'scene' || !mates.has(panel.id) || panel.stageLayoutOwn) return panel
      return {
        ...panel,
        placements: sharedPlacements(source.placements, panel.placements),
        stageSplitY: source.stageSplitY,
      }
    }),
  }
  return saveBoard(dialogId, userId, next, profile)
}

function cleanFrame(raw: Partial<StageFrame> | null | undefined): StageFrame {
  const kind =
    raw?.kind === 'nah' || raw?.kind === 'halbnah' || raw?.kind === 'schulter' || raw?.kind === 'mimik'
      ? raw.kind
      : 'totale'
  const full = kind === 'totale' || kind === 'schulter' || kind === 'mimik'
  const mood = kind === 'mimik' && (raw?.mood === 'spricht' || raw?.mood === 'hoert' || raw?.mood === 'denkt') ? raw.mood : undefined
  const num = (value: unknown, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback
  const w = Math.min(1, Math.max(0.22, num(raw?.w, 1)))
  const h = full ? 1 : w
  const x = Math.min(1 - (full ? 1 : w), Math.max(0, num(raw?.x, 0)))
  const y = Math.min(1 - h, Math.max(0, num(raw?.y, 0)))
  const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 80) : ''
  return {
    kind,
    ...(name ? { name } : {}),
    ...(mood ? { mood } : {}),
    x: full ? 0 : x,
    y: full ? 0 : y,
    w: full ? 1 : w,
    h,
    ...(raw?.moved && !full && !(w >= 0.99 && h >= 0.99) ? { moved: true } : {}),
    ...(raw?.hand ? { hand: true } : {}),
    ...(raw?.plan && !raw?.hand ? { plan: true } : {}),
  }
}

export async function saveStageFrame(
  dialogId: string,
  userId: string,
  panelId: string,
  frame: Partial<StageFrame> | null | undefined,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { board } = await loadBoard(dialogId, userId, profile)
  if (!board.panels.some((panel) => panel.id === panelId)) throw new Error('Dieses Bild gibt es nicht.')
  const next: FilmStoryboard = {
    ...board,
    updatedAt: new Date().toISOString(),
    panels: board.panels.map((panel) =>
      panel.id === panelId ? { ...panel, stageFrame: cleanFrame(frame) } : panel,
    ),
  }
  return saveBoard(dialogId, userId, next, profile)
}

/** Mimik auf die Dialogbilder der Szene. Eine von Hand gesetzte Einstellung bleibt. */
export async function applyMimicPlan(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  if (!board.panels.some((panel) => panel.id === panelId)) throw new Error('Dieses Bild gibt es nicht.')
  const writes = plannedMimicFrames(dialog, board, panelId)
  if (!writes.length) return { dialog, board }
  const next: FilmStoryboard = {
    ...board,
    updatedAt: new Date().toISOString(),
    panels: board.panels.map((panel) => {
      const hit = writes.find((item) => item.id === panel.id)
      return hit ? { ...panel, stageFrame: hit.frame } : panel
    }),
  }
  return saveBoard(dialogId, userId, next, profile)
}

/** Beim Laden: Mimik von Abwesenden auf den Zuhörer stellen, der auf dem Bild ist. */
export async function applyAbsentMimic(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  const bench = stageSceneGroups(dialog, board).flatMap((group) => {
    const id = group.panelIds[0]
    if (!id) return []
    return plannedMimicFrames(dialog, board, id).filter((item) => {
      if (item.frame.kind !== 'halbnah') return false
      const panel = board.panels.find((candidate) => candidate.id === item.id)
      return panel?.stageFrame?.kind !== 'halbnah'
    })
  })
  const writes = [
    ...conversationBenchFrames(dialog, board),
    ...thingFramesInsteadOfMimic(dialog, board),
    ...absentMimicFrames(dialog, board),
    ...bench,
  ]
  if (!writes.length) return { dialog, board }
  const next: FilmStoryboard = {
    ...board,
    updatedAt: new Date().toISOString(),
    panels: board.panels.map((panel) => {
      const hit = writes.find((item) => item.id === panel.id)
      return hit ? { ...panel, stageFrame: hit.frame } : panel
    }),
  }
  return saveBoard(dialogId, userId, next, profile)
}

function scenePeople(dialog: Dialog, board: FilmStoryboard, panelId: string): string[] {
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  const ids = new Set(group?.panelIds ?? [panelId])
  const names: string[] = []
  const add = (name: string) => {
    const trimmed = name.trim()
    if (!trimmed || isNarratorName(trimmed) || isStageSpeaker(trimmed)) return
    if (names.some((have) => sameFigureName(have, trimmed))) return
    names.push(trimmed)
  }
  for (const panel of board.panels) {
    if (!ids.has(panel.id)) continue
    for (const person of panel.placements) add(person.name)
  }
  for (const row of scenePlanRows(dialog, board).rows) {
    if (!ids.has(row.panelId)) continue
    for (const person of row.people) add(person.name)
  }
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      const onPanel = board.panels.some((panel) => ids.has(panel.id) && panel.lineIds?.includes(line.id))
      if (!onPanel) continue
      add(line.speaker || '')
    }
  }
  return names
}

export async function assertScenePeopleReady(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<void> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  if (!sceneBaseUrl(dialog, board, panelId)) throw new Error('Zuerst das Grundbild übernehmen.')
  if (!scenePeople(dialog, board, panelId).length) throw new Error('In dieser Szene ist niemand auf der Bühne.')
}

const FIND_PEOPLE = `Schau dieses eine Bild an. Finde jede genannte Person und jedes genannte Ding.
Antworte nur mit JSON:
{"personen":[{"name":"Name","kopf":[oben,links,unten,rechts],"koerper":[oben,links,unten,rechts]}],"dinge":[{"name":"Ding","kasten":[oben,links,unten,rechts]}]}
Die Zahlen gehen von 0 bis 1000. Reihenfolge: oben, links, unten, rechts.
kopf ist nur der Kopf. koerper ist der ganze Körper vom Kopf bis zu den Füssen.
kasten ist das Ding, ganz, mit etwas Rand.
Jede genannte Person, die du siehst, genau einmal. Niemand sonst.
Jedes genannte Ding, das du siehst, genau einmal. Den Namen genau so schreiben wie in der Liste. Fünf Enten heissen Ente. Ein grosser Picknickkorb heisst Picknickkorb, nicht Korb. Fehlt ein Ding, lass es weg. Kein zweites Bild.
Teekessel und Wasserkessel sind der Kessel, meist auf dem Herd. Die Teekanne ist ein anderes Ding, nicht der Kessel.`

function sceneThingNames(dialog: Dialog, board: FilmStoryboard, panelId: string): string[] {
  return sceneAskedThings(dialog, board, panelId)
}

/** Ein Blick auf das Grundbild. Kopf und Körper je Person, gespeichert am ersten Bild der Szene. */
export async function findStageScenePeople(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  const group = stageSceneOf(stageSceneGroups(dialog, board), panelId)
  const master = board.panels.find((panel) => panel.id === group?.panelIds[0])
  const url = master ? sceneBaseUrl(dialog, board, master.id) : ''
  if (!master || !url) throw new Error('Zuerst das Grundbild übernehmen.')
  const { boxes, thingBoxes } = await measureScenePeople(dialog, board, panelId, url)
  const fresh = await loadBoard(dialogId, userId, profile)
  const freshGroup = stageSceneOf(stageSceneGroups(fresh.dialog, fresh.board), panelId)
  const freshMaster =
    fresh.board.panels.find((panel) => panel.id === freshGroup?.panelIds[0]) ??
    fresh.board.panels.find((panel) => panel.id === master.id)
  if (!freshMaster) throw new Error('Dieses Bild gibt es nicht.')
  const previous = freshMaster.stageThingBoxes ?? []
  const nextThings = thingBoxes.length ? thingBoxes : previous
  const next: FilmStoryboard = {
    ...fresh.board,
    updatedAt: new Date().toISOString(),
    panels: fresh.board.panels.map((panel) =>
      panel.id === freshMaster.id
        ? { ...panel, stagePeopleBoxes: boxes, stageThingBoxes: nextThings }
        : panel,
    ),
  }
  return saveBoard(dialogId, userId, next, profile)
}

/** Kopf und Körper je Person (und die Dinge) auf einem Bild dieser Szene finden. Ein Text-Aufruf mit Blick aufs Bild. */
export async function measureScenePeople(
  dialog: Dialog,
  board: FilmStoryboard,
  panelId: string,
  url: string,
): Promise<{ boxes: NonNullable<FilmStoryboardPanel['stagePeopleBoxes']>; thingBoxes: NonNullable<FilmStoryboardPanel['stageThingBoxes']> }> {
  const names = scenePeople(dialog, board, panelId)
  if (!names.length) throw new Error('In dieser Szene ist niemand auf der Bühne.')
  const image = await fetchImageBuffer(url, 25_000)
  if (!image) throw new Error('Das Grundbild lässt sich nicht lesen.')
  const small = await sharp(image.buffer)
    .resize({ width: 1280, withoutEnlargement: true })
    .jpeg({ quality: 80 })
    .toBuffer()
  const who = names
    .map((name) => {
      const look = appearanceForPaint(dialog, name)
      return look ? `- ${name}: ${look}` : `- ${name}`
    })
    .join('\n')
  const things = sceneThingNames(dialog, board, panelId)
  const thingBlock = things.length ? `\n\nDinge:\n${things.map((name) => `- ${name}`).join('\n')}` : '\n\nDinge: keine.'
  const askOnce = async () =>
    await chatJsonWithImages<{ personen?: unknown; dinge?: unknown }>(
      'Du markierst Personen und Dinge in einem Bild. Nur JSON, kein neues Bild.',
      `${FIND_PEOPLE}\n\nPersonen:\n${who}${thingBlock}`,
      [{ mimeType: 'image/jpeg', data: small.toString('base64') }],
      { temperature: 0.1, timeoutMs: 90_000, timeoutMessage: 'Die Personen im Grundbild wurden nicht gefunden.' },
    )
  let boxes: ReturnType<typeof parsePersonBoxes> = []
  let thingBoxes: ReturnType<typeof parseThingBoxes> = []
  let note = 'Die Antwort hatte keine Personen.'
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const parsed = await askOnce()
      boxes = parsePersonBoxes(parsed, names)
      thingBoxes = parseThingBoxes(parsed, things)
      if (boxes.length) {
        note = ''
        break
      }
      note = personAnswerNote(parsed)
      console.error(`Personen im Grundbild: ${note}`)
    } catch (err) {
      note = err instanceof Error && err.message.trim() ? err.message : 'Die Antwort hatte keine Personen.'
      console.error(`Personen im Grundbild: ${note}`)
    }
  }
  if (!boxes.length) throw new Error(`Die Personen im Grundbild wurden nicht gefunden. ${note}`)
  return { boxes, thingBoxes }
}
