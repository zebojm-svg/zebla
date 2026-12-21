/**
 * Drehbuch schreiben (Autor), prüfen (Regie mit Bildern) und einzelne Bilder nach deinem Hinweis neu schreiben.
 */

import sharp from 'sharp'
import { regieJson } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { updateDialog, type UserProfile } from './firestore.js'
import { mastersByScene, planText } from './film-blickwinkel.js'
import { loadOwnedBoard, placeOf, savePanelPatch, sceneMasterOf } from './film-stage-beautify.js'
import { mergeViewShots, viewShotsOf } from '../shared/film-blickwinkel.js'
import {
  applyBriefFix,
  applyRegieToBriefs,
  BRIEF_FIX_RULES,
  briefFixQuestion,
  briefListForRegie,
  briefsOf,
  DREHBUCH_AUTOR_JSON,
  DREHBUCH_AUTOR_RULES,
  DREHBUCH_REGIE_JSON,
  DREHBUCH_REGIE_RULES,
  figureRefKey,
  parseAutorBriefs,
  viewsFromBriefs,
  viewWithBrief,
  type BriefRefOption,
  type PictureBrief,
} from '../shared/film-drehbuch.js'
import { appearanceForPaint, figureSourceKind, figureTemplateUrl } from '../shared/film-figure-card.js'
import { shotWorldsOf } from '../shared/film-kamera-regie.js'
import { watchBase } from '../shared/film-stage-scene.js'
import {
  isFilmStoryboard,
  normalizeFilmStoryboard,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from '../shared/film-storyboard.js'
import type { Dialog } from '../shared/types.js'

/** Woher eine Figur-Vorlage kommt, in Worten für die Regie. */
function figureAbout(dialog: Dialog, name: string): string {
  const url = figureTemplateUrl(dialog, name)
  const kind = figureSourceKind(dialog, name) === 'card' ? 'Figurenkarte' : 'Figurenbogen'
  const from = /dialog-images\/([^/]+)\//.exec(url)?.[1]
  const where = from && dialog.id && from !== dialog.id ? 'aus einer ANDEREN Geschichte' : 'aus dieser Geschichte'
  return `${kind} von ${name}, ${where}`
}

export function refOptionsFor(dialog: Dialog, people: string[]): BriefRefOption[] {
  const out: BriefRefOption[] = []
  for (const name of people) {
    if (!figureTemplateUrl(dialog, name)) continue
    out.push({ key: figureRefKey(name), about: figureAbout(dialog, name) })
  }
  if (dialog.stageStyleImageUrl?.trim()) out.push({ key: 'stil', about: 'Stilbild der Geschichte (nur Malstil)' })
  return out
}

type SceneInfo = {
  sceneKey: string
  master: FilmStoryboardPanel
  lineIds: string[]
  people: string[]
  options: BriefRefOption[]
}

function scenesOf(dialog: Dialog, board: FilmStoryboard): SceneInfo[] {
  const { worlds } = shotWorldsOf(dialog, board)
  const out: SceneInfo[] = []
  for (const [sceneKey, found] of mastersByScene(dialog, board)) {
    const people = worlds.find((world) => world.sceneKey === sceneKey)?.people ?? []
    out.push({ sceneKey, master: found.master, lineIds: found.lineIds, people, options: refOptionsFor(dialog, people) })
  }
  return out
}

/** Geschichte, Aussehen, Orte und Vorlagen: dasselbe für Autor und Regie. */
function contextText(dialog: Dialog, board: FilmStoryboard, scenes: SceneInfo[]): string {
  const people = [...new Set(scenes.flatMap((scene) => scene.people))]
  const looks = people.map((name) => `- ${name}: ${appearanceForPaint(dialog, name) || 'kein Aussehen notiert'}`)
  const places = scenes.map((scene) => {
    const place = placeOf(dialog, board, scene.master).label
    const options = scene.options.map((option) => `${option.key} (${option.about})`).join('; ') || 'keine'
    const painted = viewShotsOf(scene.master)
      .filter((view) => view.url?.trim())
      .map((view) => `id=${view.lineId} ${view.art} «${view.label}»`)
    const done = painted.length ? ` Schon gemalte Blickwinkel: ${painted.join('; ')}.` : ''
    return `Szene ${scene.sceneKey}: Ort «${place}». Vorlagen: ${options}.${done}`
  })
  return [
    planText(dialog, board),
    '',
    'Aussehen in DIESER Geschichte (Alter beachten):',
    ...looks,
    '',
    'Orte und Vorlagen pro Szene:',
    ...places,
  ].join('\n')
}

async function thumb(url: string, width: number): Promise<{ mimeType: string; data: string } | null> {
  const got = await fetchImageBuffer(url, 15_000)
  if (!got) return null
  const small = await sharp(got.buffer).resize({ width, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer()
  return { mimeType: 'image/jpeg', data: small.toString('base64') }
}

/** Grundbilder und Figur-Vorlagen als kleine Bilder, mit einer Liste, welches welches ist. */
async function regieImages(
  dialog: Dialog,
  board: FilmStoryboard,
  scenes: SceneInfo[],
): Promise<{ images: Array<{ mimeType: string; data: string }>; legend: string }> {
  const images: Array<{ mimeType: string; data: string }> = []
  const legend: string[] = []
  for (const scene of scenes) {
    const url = watchBase(dialog, board, scene.master.id)?.holder.stageSceneBaseUrl?.trim()
    if (!url || images.length >= 12) continue
    const got = await thumb(url, 640)
    if (!got) continue
    images.push(got)
    legend.push(`Bild ${images.length}: Grundbild Szene ${scene.sceneKey} (schon gemalt)`)
  }
  const people = [...new Set(scenes.flatMap((scene) => scene.people))]
  for (const name of people.slice(0, 6)) {
    const url = figureTemplateUrl(dialog, name)
    if (!url) continue
    const got = await thumb(url, 512)
    if (!got) continue
    images.push(got)
    legend.push(`Bild ${images.length}: Vorlage ${figureRefKey(name)} (${figureAbout(dialog, name)})`)
  }
  return { images, legend: legend.join('\n') }
}

async function saveBriefs(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  board: FilmStoryboard,
  scenes: SceneInfo[],
  briefs: PictureBrief[],
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  let next = board
  for (const scene of scenes) {
    const all = briefs.filter((brief) => brief.sceneKey === scene.sceneKey)
    const fresh = next.panels.find((panel) => panel.id === scene.master.id)
    if (!fresh) continue
    // Gemalte Blickwinkel bleiben immer (bis du sie entfernst); ein neuer Auftrag gilt beim nächsten Malen.
    const kept = viewShotsOf(fresh)
      .filter((view) => view.url?.trim() && scene.lineIds.includes(view.lineId))
      .map((view) => {
        const brief = all.find((item) => item.id === view.id)
        return brief ? viewWithBrief(view, brief) : view
      })
    const views = mergeViewShots(kept, viewsFromBriefs(all), scene.lineIds)
    const keep = all.filter((brief) => brief.kind === 'grund' || views.some((view) => view.id === brief.id))
    next = {
      ...next,
      panels: next.panels.map((panel) =>
        panel.id === fresh.id
          ? { ...panel, stageBriefs: keep.length ? keep : undefined, stageViewShots: views.length ? views : undefined }
          : panel,
      ),
    }
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    { filmStoryboard: normalizeFilmStoryboard({ ...next, updatedAt: new Date().toISOString() }) },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) throw new Error('Das Drehbuch konnte nicht gespeichert werden.')
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Autor schreibt, Regie prüft mit den Bildern vor Augen. Zwei Text-Aufrufe. */
export async function writeFilmDrehbuch(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; count: number; needLook: number; overallDe: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const { lines, worlds } = shotWorldsOf(dialog, board)
  if (!lines.length) throw new Error('Die Geschichte hat noch keine Zeilen.')
  const scenes = scenesOf(dialog, board)
  if (!scenes.length) throw new Error('Zuerst die Szenen planen.')
  const sceneKeys = scenes.map((scene) => scene.sceneKey)
  const optionsFor = (key: string) => scenes.find((scene) => scene.sceneKey === key)?.options ?? []
  const context = contextText(dialog, board, scenes)

  // Beide Aufrufe zusammen unter der Zeitgrenze des Servers (180 s).
  const started = Date.now()
  let briefs: PictureBrief[] = []
  let reason = ''
  for (let attempt = 0; attempt < 2 && !briefs.length && Date.now() - started < 60_000; attempt += 1) {
    try {
      const raw = await regieJson<unknown>(
        [DREHBUCH_AUTOR_RULES, 'Antworte nur als JSON:', DREHBUCH_AUTOR_JSON].join('\n'),
        context,
        [],
        { temperature: 0.4, timeoutMs: 75_000 },
      )
      briefs = parseAutorBriefs(raw, lines, worlds, sceneKeys, optionsFor)
      if (!briefs.length) reason = 'Die Antwort hatte keine brauchbaren Bilder.'
    } catch (err) {
      reason = err instanceof Error && err.message.trim() ? err.message : 'Der Autor liess sich nicht lesen.'
    }
  }
  if (!briefs.length) throw new Error(`Kein Drehbuch geschrieben. ${reason}`.trim())
  // Szenen ohne Grundbild-Auftrag behalten ihren alten, falls es einen gibt.
  for (const scene of scenes) {
    if (briefs.some((brief) => brief.sceneKey === scene.sceneKey && brief.kind === 'grund')) continue
    const old = briefsOf(scene.master).find((brief) => brief.kind === 'grund')
    if (old) briefs.push(old)
  }

  let overallDe: string
  try {
    const { images, legend } = await regieImages(dialog, board, scenes)
    const raw = await regieJson<unknown>(
      [DREHBUCH_REGIE_RULES, 'Antworte nur als JSON:', DREHBUCH_REGIE_JSON].join('\n'),
      [context, '', 'Bilder, die du siehst:', legend || 'keine', '', 'Drehbuch des Autors:', briefListForRegie(briefs)].join('\n'),
      images,
      { temperature: 0.2, timeoutMs: Math.max(30_000, 165_000 - (Date.now() - started)) },
    )
    const checked = applyRegieToBriefs(briefs, raw, optionsFor)
    briefs = checked.briefs
    overallDe = checked.overallDe
  } catch {
    overallDe = 'Die Regie konnte das Drehbuch nicht prüfen. Es gilt die Fassung des Autors.'
  }

  const saved = await saveBriefs(dialogId, userId, profile, board, scenes, briefs)
  return {
    ...saved,
    count: briefs.length,
    needLook: briefs.filter((brief) => brief.regieOk === false).length,
    overallDe,
  }
}

/** Ein Bild nach deinem Hinweis neu schreiben (Regie, ein Text-Aufruf). */
export async function fixFilmBrief(
  dialogId: string,
  userId: string,
  panelId: string,
  briefId: string,
  note: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; brief: PictureBrief }> {
  const said = note.trim()
  if (!said) throw new Error('Schreib zuerst, was anders sein soll.')
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Dieses Bild gibt es nicht.')
  const holder = watchBase(dialog, board, master.id)?.holder ?? master
  const brief = briefsOf(holder).find((item) => item.id === briefId)
  if (!brief) throw new Error('Dieses Bild steht nicht im Drehbuch.')
  const fixed = await rewriteBrief(dialog, board, holder, brief, said)
  const saved = await savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => {
    const briefs = briefsOf(fresh).map((item) => (item.id === fixed.id ? fixed : item))
    const patch: Partial<FilmStoryboardPanel> = { stageBriefs: briefs }
    if (fixed.kind === 'blick') {
      patch.stageViewShots = viewShotsOf(fresh).map((view) => (view.id === fixed.id ? viewWithBrief(view, fixed) : view))
    }
    return patch
  })
  return { ...saved, brief: fixed }
}

/** Für «Nochmals» beim Grundbild: der Hinweis geht zuerst ans Drehbuch. */
export async function rewriteBrief(
  dialog: Dialog,
  board: FilmStoryboard,
  holder: FilmStoryboardPanel,
  brief: PictureBrief,
  note: string,
): Promise<PictureBrief> {
  const scenes = scenesOf(dialog, board)
  const scene = scenes.find((item) => item.master.id === holder.id)
  const options = scene?.options ?? refOptionsFor(dialog, brief.people)
  const context = contextText(dialog, board, scene ? [scene] : scenes)
  const raw = await regieJson<unknown>(BRIEF_FIX_RULES, briefFixQuestion(brief, note, context), [], {
    temperature: 0.3,
    timeoutMs: 45_000,
  })
  return applyBriefFix(brief, raw, note, options)
}

/** «Nochmals» mit Hinweis beim Grundbild: steht die Szene im Drehbuch, schreibt die Regie den Auftrag zuerst neu. */
export async function noteIntoGroundBrief(
  dialogId: string,
  userId: string,
  panelId: string,
  note: string | undefined,
  profile?: UserProfile | null,
): Promise<boolean> {
  const said = (note ?? '').trim()
  if (!said) return false
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) return false
  const holder = watchBase(dialog, board, master.id)?.holder ?? master
  const brief = briefsOf(holder).find((item) => item.kind === 'grund')
  if (!brief) return false
  const fixed = await rewriteBrief(dialog, board, holder, brief, said)
  await savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => ({
    stageBriefs: briefsOf(fresh).map((item) => (item.id === fixed.id ? fixed : item)),
  }))
  return true
}
