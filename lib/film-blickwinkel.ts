/**
 * Neue Blickwinkel: planen (ein Text-Aufruf für die Geschichte) und malen (ein Bild, dann prüfen).
 */

import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { chatJsonWithImages, regieJson } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { updateDialog, type UserProfile } from './firestore.js'
import {
  loadOwnedBoard,
  peopleOnThisStage,
  placeOf,
  planSeatText,
  savePanelPatch,
  sceneMasterOf,
  uploadPng,
} from './film-stage-beautify.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import {
  mergeViewShots,
  parseViewPlan,
  SCRIPT_VIEWS_PER_SCENE,
  viewsFromScriptMarkers,
  VIEW_CHECK_SYSTEM,
  VIEW_JSON_SHAPE,
  VIEW_RULES,
  viewCheckHolds,
  viewCheckQuestion,
  viewPaintPrompt,
  viewShotsOf,
  writeViewShot,
  type StageViewShot,
} from '../shared/film-blickwinkel.js'
import { shotWorldsOf, storyTextForShots } from '../shared/film-kamera-regie.js'
import { briefWantsFigure, viewBriefOf } from '../shared/film-drehbuch.js'
import { leadWithFix, shoulderParts, placeOrderLine } from '../shared/film-stage-beautify.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { watchBase } from '../shared/film-stage-scene.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  panelForDialogLine,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from '../shared/film-storyboard.js'
import { scenePlanRows } from '../shared/film-stage-plan.js'
import type { Dialog } from '../shared/types.js'

const SYSTEM = [VIEW_RULES, 'Antworte nur als JSON:', VIEW_JSON_SHAPE].join('\n')

/** Szene (sceneKey der Kamera-Regie) → erstes Bild der Szene mit Grundbild. */
export function mastersByScene(
  dialog: Dialog,
  board: FilmStoryboard,
): Map<string, { master: FilmStoryboardPanel; lineIds: string[] }> {
  const { lines } = shotWorldsOf(dialog, board)
  const out = new Map<string, { master: FilmStoryboardPanel; lineIds: string[] }>()
  for (const line of lines) {
    const have = out.get(line.sceneKey)
    if (have) {
      have.lineIds.push(line.id)
      continue
    }
    const panel = panelForDialogLine(board, line.id, dialog)
    const holder = panel ? watchBase(dialog, board, panel.id)?.holder : undefined
    if (!holder) continue
    out.set(line.sceneKey, { master: holder, lineIds: [line.id] })
  }
  return out
}

export function planText(dialog: Dialog, board: FilmStoryboard): string {
  const rows = scenePlanRows(dialog, board).rows
  const told = storyTextForShots(dialog, board)
  const poses = rows
    .flatMap((row) => row.people.map((person) => `${person.name} ${person.pose}${person.action ? `, ${person.action}` : ''}`))
    .filter(Boolean)
  return poses.length ? `${told}\n\nPosen laut Szenenplan:\n- ${[...new Set(poses)].join('\n- ')}` : told
}

/** Ein Text-Aufruf für die ganze Geschichte. Gemalte Blickwinkel bleiben. */
export async function planFilmViews(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; planned: number }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const { lines, worlds } = shotWorldsOf(dialog, board)
  if (!lines.length) throw new Error('Die Geschichte hat keine Zeilen für die Kamera.')
  const masters = mastersByScene(dialog, board)
  if (!masters.size) throw new Error('Zuerst die Grundbilder malen.')
  // Eingefügtes Drehbuch mit Bild-Marken: Die Marken sind der Plan, keine KI.
  const dialogLines = dialog.sections.flatMap((section) => section.lines)
  const fromScript = dialogLines.some((line) => line.newPicture)
  let raw: unknown
  let reason = ''
  for (let attempt = 0; attempt < (fromScript ? 0 : 2); attempt += 1) {
    try {
      raw = await regieJson<unknown>(SYSTEM, planText(dialog, board), [], {
        temperature: 0.3,
        timeoutMs: TEXT_AI_TIMEOUT_MS,
      })
      if (parseViewPlan(raw, lines, worlds).size) break
      reason = 'Die Antwort hatte keine brauchbaren Blickwinkel.'
    } catch (err) {
      reason = err instanceof Error && err.message.trim() ? err.message : 'Die Regie liess sich nicht lesen.'
    }
  }
  const planned = fromScript
    ? viewsFromScriptMarkers(dialogLines, lines, worlds)
    : parseViewPlan(raw, lines, worlds)
  if (!planned.size) {
    throw new Error(
      fromScript
        ? 'Das Drehbuch hat pro Szene nur eine Bild-Marke. Das Grundbild genügt.'
        : `Keine Blickwinkel geplant. ${reason}`.trim(),
    )
  }
  let next = board
  let count = 0
  for (const [sceneKey, found] of masters) {
    const fresh = next.panels.find((panel) => panel.id === found.master.id)
    if (!fresh) continue
    const merged = mergeViewShots(
      viewShotsOf(fresh),
      planned.get(sceneKey) ?? [],
      found.lineIds,
      fromScript ? SCRIPT_VIEWS_PER_SCENE : undefined,
    )
    count += merged.filter((view) => !view.url && !view.stop).length
    next = {
      ...next,
      panels: next.panels.map((panel) =>
        panel.id === fresh.id ? { ...panel, stageViewShots: merged.length ? merged : undefined } : panel,
      ),
    }
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    { filmStoryboard: normalizeFilmStoryboard({ ...next, updatedAt: new Date().toISOString() }) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) throw new Error('Die Blickwinkel konnten nicht gespeichert werden.')
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard), planned: count }
}

async function viewLooksRight(base: Buffer, painted: Buffer, view: StageViewShot): Promise<boolean> {
  try {
    const small = async (buf: Buffer) =>
      sharp(buf).resize({ width: 768, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()
    const [left, right] = await Promise.all([small(base), small(painted)])
    const answer = await chatJsonWithImages<unknown>(
      VIEW_CHECK_SYSTEM,
      viewCheckQuestion(view),
      [
        { mimeType: 'image/jpeg', data: left.toString('base64') },
        { mimeType: 'image/jpeg', data: right.toString('base64') },
      ],
      { temperature: 0, timeoutMs: 40_000, timeoutMessage: 'Der Blickwinkel liess sich nicht prüfen.' },
    )
    return viewCheckHolds(answer)
  } catch {
    return false
  }
}

/** Einen geplanten Blickwinkel malen. Zwei Versuche, dann gilt er als abgelehnt. */
export async function paintFilmView(
  dialogId: string,
  userId: string,
  panelId: string,
  viewId: string,
  profile?: UserProfile | null,
  note?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard; previewUrl: string; ok: boolean }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const holder = watchBase(dialog, board, master.id)?.holder ?? master
  const view = viewShotsOf(holder).find((item) => item.id === viewId)
  if (!view) throw new Error('Diesen Blickwinkel gibt es nicht.')
  const baseUrl = holder.stageSceneBaseUrl?.trim() || ''
  if (!baseUrl) throw new Error('Zuerst das Grundbild übernehmen.')
  const base = await fetchImageBuffer(baseUrl, 15_000)
  if (!base) throw new Error('Das Grundbild lässt sich nicht lesen.')
  const baseSmall = await sharp(base.buffer).resize({ width: 2048, withoutEnlargement: true }).jpeg({ quality: 88 }).toBuffer()
  const images: Array<{ preface: string; mimeType: string; data: string }> = [
    {
      preface: 'BASE PICTURE of this scene (wide shot). Same place, same moment, same people — paint it from the new camera position.',
      mimeType: 'image/jpeg',
      data: baseSmall.toString('base64'),
    },
  ]
  const cards = peopleOnThisStage(holder, dialog).people
  // Höchstens 4 Vorlagen: Grundbild und drei Figurenkarten.
  const brief = viewBriefOf(holder, view.id)
  for (const name of view.people.filter((person) => briefWantsFigure(brief, person)).slice(0, 3)) {
    const card = cards.find((person) => person.name.toLowerCase() === name.toLowerCase())
    if (!card?.url) continue
    const got = await fetchImageBuffer(card.url, 15_000)
    if (!got) continue
    const small = await sharp(got.buffer).resize({ width: 1024, withoutEnlargement: true }).png().toBuffer()
    images.push({
      preface: `FIGURE CARD of ${name}: how ${name} looks (face, hair, body). Clothes as in the base picture.`,
      mimeType: 'image/png',
      data: small.toString('base64'),
    })
  }
  const place = placeOrderLine(placeOf(dialog, board, holder).label, holder.stageThings)
  const prompt = leadWithFix(note, viewPaintPrompt(view, place, planSeatText(dialog, board, holder)))
  const paintOnce = async () => paintGeminiParts(shoulderParts({ prompt, images }), '2K')
  let painted: Buffer | undefined
  try {
    const first = await paintOnce()
    if (await viewLooksRight(base.buffer, first, view)) painted = first
    else {
      const second = await paintOnce()
      if (await viewLooksRight(base.buffer, second, view)) painted = second
    }
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err), { cause: err })
  }
  const previewUrl = painted ? await uploadPng(painted, `film-stills/${dialogId}/blick-${randomUUID()}.png`) : ''
  const saved = await savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => ({
    stageViewShots: writeViewShot(
      viewShotsOf(fresh),
      view.id,
      previewUrl ? { url: previewUrl, failed: false } : { failed: true },
    ),
  }))
  return { ...saved, previewUrl, ok: Boolean(previewUrl) }
}

/** Blickwinkel weglassen: der Film zeigt bei dieser Zeile wieder die Kamera-Regie. */
export async function removeFilmView(
  dialogId: string,
  userId: string,
  panelId: string,
  viewId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const holder = watchBase(dialog, board, master.id)?.holder ?? master
  return savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => {
    const left = viewShotsOf(fresh).filter((item) => item.id !== viewId)
    return { stageViewShots: left.length ? left : undefined }
  })
}
