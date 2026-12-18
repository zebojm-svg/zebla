/**
 * Eine Person einmal zeichnen, Posen ausschneiden, ins Regal legen.
 * Keine Prüfung. Die Ausschnitte sind die Vorlage, nicht das fertige Bild.
 */

import sharp from 'sharp'
import { chatJson } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { uploadDialogImage } from './image-storage.js'
import { saveStoryAsset } from './story-library.js'
import {
  STAGE_BEAUTIFY_LOOK_LINE,
  STAGE_BEAUTIFY_ONE_LOOK_LINE,
  STAGE_BEAUTIFY_STYLE_LINE,
  leadWithFix,
} from '../shared/film-stage-beautify.js'
import { omitAbsentPeople, uniqueNames } from '../shared/film-stage-beautify.js'
import {
  applySheetToPlacements,
  basePoseLines,
  cutIsWholeSheet,
  figureSheetPrompt,
  keyFlatCell,
  SHEET_CUT_FAILED_DE,
  SHEET_CUT_REMOVED_DE,
  linesAboutPerson,
  normalizePoseLines,
  onePoseId,
  rectsForPoseCount,
  onePosePrompt,
  poseCutSpec,
  sameFigureName,
  type StageFigurePose,
  type StageFigurePosePlan,
  type StageFigureSheet,
  type StagePoseLine,
} from '../shared/film-figure-sheet.js'
import { appearanceFromLookFields, appearanceText, storedLook, STORY_LOOK_SEEDS, type LookFields } from '../shared/film-figure-look.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { getStoryStylePrompt } from '../shared/story-art-styles.js'
import { isGroupSpeaker, isNarratorName, isStageSpeaker, type Dialog } from '../shared/types.js'

export function storyFigureNames(dialog: Dialog, board: FilmStoryboard): string[] {
  const names: string[] = []
  for (const person of dialog.filmInventory?.people ?? []) names.push(person.name)
  for (const panel of board.panels) {
    for (const pl of panel.placements) names.push(pl.name)
  }
  return uniqueNames(names).filter((name) => !isStageSpeaker(name) && !isNarratorName(name) && !isGroupSpeaker(name))
}

function cropRaw(data: Buffer, width: number, rect: { left: number; top: number; width: number; height: number }): Buffer {
  const out = Buffer.alloc(rect.width * rect.height * 4)
  for (let y = 0; y < rect.height; y++) {
    const src = ((rect.top + y) * width + rect.left) * 4
    data.copy(out, y * rect.width * 4, src, src + rect.width * 4)
  }
  return out
}

async function sliceSheet(png: Buffer, expected: number): Promise<Array<Buffer | null>> {
  const raw = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const width = raw.info.width
  const height = raw.info.height
  if (width < 32 || height < 32) throw new Error('Das Figurenblatt ist zu klein.')
  const rects = rectsForPoseCount(raw.data, width, height, expected)
  if (rects.length !== expected) return Array.from({ length: Math.max(expected, 1) }, () => null)
  const cells: Array<Buffer | null> = []
  for (const rect of rects) {
    if (cutIsWholeSheet(rect, width, height)) {
      cells.push(null)
      continue
    }
    const cell = cropRaw(raw.data, width, rect)
    const keyed = keyFlatCell(cell, rect.width, rect.height)
    if (keyed.empty || keyed.crop.width < 8 || keyed.crop.height < 8) {
      cells.push(null)
      continue
    }
    cells.push(
      await sharp(Buffer.from(keyed.rgba), {
        raw: { width: rect.width, height: rect.height, channels: 4 },
      })
        .extract(keyed.crop)
        .png()
        .toBuffer(),
    )
  }
  return cells
}

function lookUrl(board: FilmStoryboard, name: string): string | undefined {
  for (const panel of board.panels) {
    for (const pl of panel.placements) {
      const url = pl.imageUrl?.trim()
      if (url && sameFigureName(pl.name, name)) return url
    }
  }
  return undefined
}

function upsertSheet(sheets: StageFigureSheet[] | null | undefined, sheet: StageFigureSheet): StageFigureSheet[] {
  const next = (sheets ?? []).filter((item) => !sameFigureName(item.name, sheet.name))
  next.push(sheet)
  return next
}

async function posesFromCells(
  userId: string,
  dialogId: string,
  canonical: string,
  cells: Array<Buffer | null>,
  lines: StagePoseLine[],
  prompt: string,
): Promise<StageFigurePose[]> {
  const poses: StageFigurePose[] = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const pose = line ? poseCutSpec(line) : undefined
    const cell = cells[i]
    if (!pose || !line || !cell) continue
    const imageUrl = await uploadDialogImage(
      `data:image/png;base64,${cell.toString('base64')}`,
      dialogId,
      `bogen-${canonical}-${pose.id}`,
    )
    const asset = await saveStoryAsset(userId, {
      type: 'character',
      name: canonical,
      description: `${canonical}, ${pose.label}. Aus dem Figurenbogen, Vorlage für die Bühne.`,
      imageUrl,
      tags: ['figurenbogen', `bogen-${pose.id}`, ...(pose.stagePoseId ? [pose.stagePoseId] : [])],
      legPoseId: pose.legPoseId,
      armPoseId: pose.armPoseId,
      headAngleId: 'front',
      faceExpressionId: pose.face === 'surprised' ? 'surprised' : 'normal',
      prompt: `${prompt}\nCell: ${line.text}`,
    })
    poses.push({ id: pose.id, label: pose.label, text: line.text, imageUrl, assetId: asset.id })
  }
  return poses
}

function mergeSheetPoses(
  existing: StageFigurePose[] | undefined,
  incoming: StageFigurePose[],
  mode: 'sheet' | 'one',
): StageFigurePose[] {
  if (mode === 'one') {
    const seen = new Set<string>()
    const out: StageFigurePose[] = []
    for (const old of existing ?? []) {
      out.push(incoming.find((pose) => pose.id === old.id) ?? old)
      seen.add(old.id)
    }
    for (const pose of incoming) {
      if (!seen.has(pose.id)) out.push(pose)
    }
    return out
  }
  const extras = (existing ?? []).filter(
    (pose) => pose.id.startsWith('x-') && !incoming.some((item) => item.id === pose.id),
  )
  return [...incoming, ...extras]
}

function upsertPlan(
  plans: StageFigurePosePlan[] | null | undefined,
  plan: StageFigurePosePlan,
): StageFigurePosePlan[] {
  const next = (plans ?? []).filter((item) => !sameFigureName(item.name, plan.name))
  next.push(plan)
  return next
}

async function commitSheet(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  canonical: string,
  sheetUrl: string,
  poses: StageFigurePose[],
  mode: 'sheet' | 'one',
  posePlan?: StagePoseLine[],
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const freshStart = await getDialog(dialogId, userId, profile)
  if (!freshStart || !isFilmStoryboard(freshStart.filmStoryboard)) throw new Error('Kein Storyboard.')
  const usable = poses.filter((pose) => pose.imageUrl.trim() && pose.imageUrl.trim() !== sheetUrl.trim())
  if (!usable.length) throw new Error(SHEET_CUT_FAILED_DE)
  const existing = (freshStart.stageFigures ?? []).find((item) => sameFigureName(item.name, canonical))
  const merged = mergeSheetPoses(existing?.poses, usable, mode)
  const stand = merged.find((pose) => pose.id === 'steht')
  const sit = merged.find((pose) => pose.id === 'sitzt')
  const sheets = upsertSheet(freshStart.stageFigures, { name: canonical, sheetUrl, poses: merged })
  const plans = posePlan
    ? upsertPlan(freshStart.stageFigurePoses, { name: canonical, poses: posePlan })
    : undefined
  const freshBoard = normalizeFilmStoryboard(freshStart.filmStoryboard)
  const next: FilmStoryboard = {
    ...freshBoard,
    panels: freshBoard.panels.map((panel) => ({
      ...panel,
      placements: applySheetToPlacements(
        panel.placements,
        canonical,
        stand && stand.imageUrl.trim() !== sheetUrl.trim()
          ? { imageUrl: stand.imageUrl, assetId: stand.assetId }
          : undefined,
        sit && sit.imageUrl.trim() !== sheetUrl.trim()
          ? { imageUrl: sit.imageUrl, assetId: sit.assetId }
          : undefined,
        sheetUrl,
      ),
    })),
  }
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      stageFigures: sheets,
      ...(plans ? { stageFigurePoses: plans } : {}),
      filmStoryboard: normalizeFilmStoryboard(next),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Der Figurenbogen konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Der Bogen bleibt ganz. Die Posenliste bleibt, es wird nichts ausgeschnitten. */
async function saveWholeSheet(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  canonical: string,
  sheetUrl: string,
  posePlan: StagePoseLine[],
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const freshStart = await getDialog(dialogId, userId, profile)
  if (!freshStart || !isFilmStoryboard(freshStart.filmStoryboard)) throw new Error('Kein Storyboard.')
  const existing = (freshStart.stageFigures ?? []).find((item) => sameFigureName(item.name, canonical))
  const sheets = upsertSheet(freshStart.stageFigures, {
    name: canonical,
    sheetUrl,
    poses: existing?.poses ?? [],
  })
  const plans = upsertPlan(freshStart.stageFigurePoses, { name: canonical, poses: posePlan })
  const updated = await updateDialog(
    dialogId,
    userId,
    { stageFigures: sheets, stageFigurePoses: plans },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Der Figurenbogen konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Ein Text-Aufruf für diese eine Figur. Der Satz aus «Was stimmt nicht?» gilt zuerst. */
export async function suggestOneLook(
  dialogId: string,
  userId: string,
  personName: string,
  note: string | undefined,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  const canonical = storyFigureNames(loaded, normalizeFilmStoryboard(loaded.filmStoryboard)).find((item) =>
    sameFigureName(item, name),
  )
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const hint = note?.replace(/\s+/g, ' ').trim().slice(0, 400) ?? ''
  const story = (loaded.sections ?? [])
    .flatMap((section) => section.lines.map((line) => (line.nativeText || line.text || '').trim()))
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000)
  let rows: LookFields[] = []
  try {
    const raw = await chatJson<{ looks?: unknown }>(
      'Du beschreibst das Aussehen einer Figur. Antworte nur als JSON: {"looks":[{"name":"Name","age":"Kind, etwa 8 Jahre","sex":"Junge","hair":"kurze braune Haare","skin":"helle Haut","mark":"Sommersprossen","top":"blauer Pullover","bottom":"braune Hose","shoes":"graue Turnschuhe"}]}. Ein Tier: {"name":"Minka","animal":"Katze","fur":"oranges Fell","size":"klein"}. Alle Felder, Kleidung mit Farben. Alter aus der Geschichte: Grossmutter oder Oma ist alt, Schule oder Schulhof bedeutet Kind, etwa 8 bis 10 Jahre. Steht ein Hinweis der Person dabei, gilt der zuerst, zum Beispiel «Kind, etwa 9». Tiere bekommen Tierart, Fellfarbe und Grösse, keine Kleidung. Nur dieser Name. Keine Erklärung.',
      `Figur:\n- ${canonical}\n${hint ? `Hinweis der Person: ${hint}\n` : ''}\nGeschichte:\n${story}`,
      { temperature: 0.2 },
    )
    rows = Array.isArray(raw.looks)
      ? raw.looks.filter((item): item is LookFields => Boolean(item) && typeof item === 'object')
      : []
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Das Aussehen liess sich nicht lesen.')
  }
  const row = rows.find((item) => sameFigureName(item.name ?? '', canonical))
  const appearance = row ? appearanceFromLookFields(row) : ''
  if (!appearance) throw new Error(`Aussehen von ${canonical} fehlt. Der Bogen wurde nicht gezeichnet.`)
  return saveFigureLook(dialogId, userId, canonical, appearance, profile)
}

export async function drawFigureSheet(
  dialogId: string,
  userId: string,
  personName: string,
  profile?: UserProfile | null,
  poseLines?: Array<{ id?: string; text?: string } | string> | null,
  note?: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  let dialog = await ensureSeededLooks(loaded, userId, profile)
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const known = storyFigureNames(dialog, board)
  const canonical = known.find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)

  const others = known.filter((item) => !sameFigureName(item, canonical))
  const styleSentence = omitAbsentPeople(
    dialog.stageStyleSentence?.trim() || getStoryStylePrompt(dialog.paintStyleId),
    others,
  )
  const planned = normalizePoseLines(
    poseLines ??
      dialog.stageFigurePoses?.find((item) => sameFigureName(item.name, canonical))?.poses ??
      basePoseLines(),
  )
  if (!appearanceText(dialog, canonical).trim()) {
    dialog = (await suggestOneLook(dialogId, userId, canonical, note, profile)).dialog
  }
  const appearance = appearanceText(dialog, canonical)
  if (!appearance) {
    throw new Error(`Aussehen von ${canonical} fehlt. Der Bogen wurde nicht gezeichnet.`)
  }
  const prompt = leadWithFix(
    note,
    figureSheetPrompt({
      name: canonical,
      styleSentence,
      appearance,
      poses: planned.map((pose) => ({ ...pose, text: omitAbsentPeople(pose.text, others) || pose.text })),
    }),
  )
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [{ text: prompt }]
  const styleUrl = dialog.stageStyleImageUrl?.trim()
  if (styleUrl) {
    const image = await fetchImageBuffer(styleUrl, 15_000)
    if (image) {
      parts.push({ text: STAGE_BEAUTIFY_STYLE_LINE })
      parts.push({
        inlineData: { mimeType: image.mimeType || 'image/png', data: image.buffer.toString('base64') },
      })
    }
  }
  if (!appearance) {
    const look = lookUrl(board, canonical)
    if (look) {
      const image = await fetchImageBuffer(look, 15_000)
      if (image) {
        parts.push({ text: STAGE_BEAUTIFY_LOOK_LINE })
        parts.push({
          inlineData: { mimeType: image.mimeType || 'image/png', data: image.buffer.toString('base64') },
        })
      }
    }
  }

  let painted: Buffer
  try {
    painted = await paintGeminiParts(parts)
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err))
  }
  const sheetUrl = await uploadDialogImage(
    `data:image/png;base64,${painted.toString('base64')}`,
    dialogId,
    `bogen-${canonical}`,
  )
  return saveWholeSheet(dialogId, userId, profile, canonical, sheetUrl, planned)
}

/** Dasselbe Blatt noch einmal schneiden. Zeichnet nicht neu. */
export async function recutFigureSheet(
  dialogId: string,
  userId: string,
  personName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const known = storyFigureNames(dialog, normalizeFilmStoryboard(dialog.filmStoryboard))
  const canonical = known.find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, canonical))
  const sheetUrl = sheet?.sheetUrl?.trim()
  if (!sheetUrl) throw new Error('Zuerst den Figurenbogen zeichnen.')
  const image = await fetchImageBuffer(sheetUrl, 20_000)
  if (!image) throw new Error('Das Figurenblatt konnte nicht geladen werden.')
  const planned =
    dialog.stageFigurePoses?.find((item) => sameFigureName(item.name, canonical))?.poses ??
    (sheet.poses ?? [])
      .filter((pose) => !pose.id.startsWith('x-'))
      .map((pose) => ({ id: pose.id, text: pose.text || pose.label }))
  const lines = planned.filter((pose) => pose.id && (pose.text || pose.id))
  const cells = await sliceSheet(image.buffer, lines.length)
  if (!lines.length || cells.length !== lines.length || cells.some((cell) => !cell)) {
    throw new Error(SHEET_CUT_FAILED_DE)
  }
  const poses = await posesFromCells(
    userId,
    dialogId,
    canonical,
    cells,
    lines,
    'Figurenbogen neu ausgeschnitten.',
  )
  if (poses.length !== lines.length) throw new Error(SHEET_CUT_FAILED_DE)
  return commitSheet(dialogId, userId, profile, canonical, sheetUrl, poses, 'sheet')
}

/** Schon gespeicherte Ausschnitte, die der ganze Bogen oder mehrere Posen sind, weg vom Regal und von der Bühne. */
export async function dropInvalidSheetPoses(
  dialogId: string,
  userId: string,
  drops: Array<{ name?: string; poseIds?: string[] }>,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; removed: number }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const removedUrls = new Set<string>()
  let removed = 0
  const sheets = (dialog.stageFigures ?? []).map((sheet) => {
    const ids = new Set(
      (drops.find((item) => sameFigureName(item.name ?? '', sheet.name))?.poseIds ?? []).filter(
        (id): id is string => typeof id === 'string' && Boolean(id.trim()),
      ),
    )
    if (!ids.size) return sheet
    return {
      ...sheet,
      poses: sheet.poses.filter((pose) => {
        if (!ids.has(pose.id)) return true
        const url = pose.imageUrl?.trim()
        if (url) removedUrls.add(url)
        removed += 1
        return false
      }),
    }
  })
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  if (!removed) return { dialog, board, removed: 0 }
  const panels = board.panels.map((panel) => ({
    ...panel,
    placements: panel.placements.map((pl) => {
      const url = pl.imageUrl?.trim() ?? ''
      if (!url || !removedUrls.has(url)) return pl
      const rest = { ...pl }
      delete rest.imageUrl
      delete rest.libraryAssetId
      return { ...rest, match: 'missing' as const, matchNoteDe: SHEET_CUT_REMOVED_DE }
    }),
  }))
  const next = normalizeFilmStoryboard({ ...board, panels, updatedAt: new Date().toISOString() })
  const updated = await updateDialog(
    dialogId,
    userId,
    { stageFigures: sheets, filmStoryboard: next },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Die Ausschnitte konnten nicht entfernt werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard), removed }
}

function poseRows(dialog: Dialog, board: FilmStoryboard, name: string): Array<{ speaker?: string; text?: string }> {
  const rows: Array<{ speaker?: string; text?: string }> = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      rows.push({ speaker: line.speaker, text: (line.nativeText || line.text || '').trim() })
    }
  }
  for (const panel of board.panels) {
    if (!panel.placements.some((pl) => sameFigureName(pl.name, name))) continue
    const text = [panel.caption, panel.imageCue].filter((part) => part?.trim()).join('. ')
    if (text.trim()) rows.push({ speaker: name, text })
  }
  return rows
}

/** Trägt fehlende Sätze ein. Ein schon gespeichertes Aussehen, auch ein leeres, bleibt. */
export async function ensureSeededLooks(
  dialog: Dialog,
  userId: string,
  profile?: UserProfile | null,
): Promise<Dialog> {
  const seeds = STORY_LOOK_SEEDS[dialog.id]
  if (!seeds?.length) return dialog
  const missing = seeds.filter((seed) => !storedLook(dialog.stageLooks, seed.name))
  if (!missing.length) return dialog
  const updated = await updateDialog(
    dialog.id,
    userId,
    { stageLooks: [...(dialog.stageLooks ?? []), ...missing] },
    profile,
  )
  return updated ?? dialog
}

export async function saveFigureLook(
  dialogId: string,
  userId: string,
  personName: string,
  appearance: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  const dialog = await ensureSeededLooks(loaded, userId, profile)
  const canonical = storyFigureNames(dialog, normalizeFilmStoryboard(dialog.filmStoryboard)).find((item) =>
    sameFigureName(item, name),
  )
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const text = appearance.replace(/\s+/g, ' ').trim().slice(0, 400)
  const stageLooks = [...(dialog.stageLooks ?? [])]
  const row = { name: canonical, appearance: text }
  const idx = stageLooks.findIndex((item) => sameFigureName(item.name, canonical))
  if (idx >= 0) stageLooks[idx] = row
  else stageLooks.push(row)
  const updated = await updateDialog(dialogId, userId, { stageLooks }, profile)
  if (!updated) throw new Error('Das Aussehen konnte nicht gespeichert werden.')
  return { dialog: updated }
}

export async function saveFigurePoseLines(
  dialogId: string,
  userId: string,
  personName: string,
  poseLines: Array<{ id?: string; text?: string } | string> | null | undefined,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const canonical = storyFigureNames(dialog, normalizeFilmStoryboard(dialog.filmStoryboard)).find((item) =>
    sameFigureName(item, name),
  )
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const poses = normalizePoseLines(poseLines)
  const updated = await updateDialog(
    dialogId,
    userId,
    { stageFigurePoses: upsertPlan(dialog.stageFigurePoses, { name: canonical, poses }) },
    profile,
  )
  if (!updated) throw new Error('Die Posen konnten nicht gespeichert werden.')
  return { dialog: updated }
}

export async function suggestFigurePoses(
  dialogId: string,
  userId: string,
  personName: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog }> {
  const name = personName.trim()
  if (!name) throw new Error('Der Name fehlt.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const canonical = storyFigureNames(dialog, board).find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const bits = linesAboutPerson(canonical, poseRows(dialog, board, canonical))
  if (!bits.length) return saveFigurePoseLines(dialogId, userId, canonical, basePoseLines(), profile)
  let suggested: string[] = []
  try {
    const raw = await chatJson<{ poses?: unknown }>(
      'Du wählst Posen für eine Figur in einer Bildergeschichte. Antworte nur als JSON: {"poses":["kurze Pose"]}. Höchstens 4 Posen. Stehen und Sitzen nicht wiederholen. Jede Pose ein kurzer deutscher Satz, was die Figur in diesen Zeilen tut. Keine andere Person dazuerfinden. Keine Erklärung.',
      `Figur: ${canonical}\nZeilen:\n${bits.map((bit) => `- ${bit}`).join('\n')}`,
      { temperature: 0.2 },
    )
    suggested = Array.isArray(raw.poses) ? raw.poses.filter((item): item is string => typeof item === 'string') : []
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Die Posen liessen sich nicht lesen.')
  }
  return saveFigurePoseLines(dialogId, userId, canonical, suggested, profile)
}

async function cutWhole(png: Buffer): Promise<Buffer> {
  const raw = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const keyed = keyFlatCell(raw.data, raw.info.width, raw.info.height)
  if (keyed.empty || keyed.crop.width < 8 || keyed.crop.height < 8) {
    throw new Error('Die Pose liess sich nicht ausschneiden. Nochmals versuchen.')
  }
  return sharp(Buffer.from(keyed.rgba), {
    raw: { width: raw.info.width, height: raw.info.height, channels: 4 },
  })
    .extract(keyed.crop)
    .png()
    .toBuffer()
}

/** Eine einzelne Pose, das Blatt nur als Aussehen. */
export async function drawOneFigurePose(
  dialogId: string,
  userId: string,
  personName: string,
  actionText: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const name = personName.trim()
  const action = actionText.replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!name) throw new Error('Der Name fehlt.')
  if (!action) throw new Error('Die Pose fehlt.')
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const known = storyFigureNames(dialog, board)
  const canonical = known.find((item) => sameFigureName(item, name))
  if (!canonical) throw new Error(`«${name}» steht nicht in dieser Geschichte.`)
  const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, canonical))
  const sheetUrl = sheet?.sheetUrl?.trim()
  if (!sheetUrl) throw new Error('Zuerst den Figurenbogen zeichnen.')
  const others = known.filter((item) => !sameFigureName(item, canonical))
  const styleSentence = omitAbsentPeople(
    dialog.stageStyleSentence?.trim() || getStoryStylePrompt(dialog.paintStyleId),
    others,
  )
  const appearance = appearanceText(dialog, canonical)
  const prompt = onePosePrompt({
    name: canonical,
    action: omitAbsentPeople(action, others) || action,
    styleSentence,
    appearance,
  })
  const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [{ text: prompt }]
  const styleUrl = dialog.stageStyleImageUrl?.trim()
  if (styleUrl) {
    const image = await fetchImageBuffer(styleUrl, 15_000)
    if (image) {
      parts.push({ text: STAGE_BEAUTIFY_STYLE_LINE })
      parts.push({ inlineData: { mimeType: image.mimeType || 'image/png', data: image.buffer.toString('base64') } })
    }
  }
  const sheetImage = await fetchImageBuffer(sheetUrl, 20_000)
  if (!sheetImage) throw new Error('Das Figurenblatt konnte nicht geladen werden.')
  parts.push({ text: STAGE_BEAUTIFY_ONE_LOOK_LINE })
  parts.push({
    inlineData: { mimeType: sheetImage.mimeType || 'image/png', data: sheetImage.buffer.toString('base64') },
  })
  let painted: Buffer
  try {
    painted = await paintGeminiParts(parts)
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err))
  }
  const cut = await cutWhole(painted)
  const line: StagePoseLine = { id: onePoseId(action), text: action }
  const imageUrl = await uploadDialogImage(
    `data:image/png;base64,${cut.toString('base64')}`,
    dialogId,
    `bogen-${canonical}-${line.id}`,
  )
  const spec = poseCutSpec(line)
  const asset = await saveStoryAsset(userId, {
    type: 'character',
    name: canonical,
    description: `${canonical}, ${action}. Einzelne Pose, Vorlage für die Bühne.`,
    imageUrl,
    tags: ['figurenbogen', `bogen-${line.id}`],
    legPoseId: spec.legPoseId,
    armPoseId: spec.armPoseId,
    headAngleId: 'front',
    faceExpressionId: 'normal',
    prompt,
  })
  const pose: StageFigurePose = {
    id: line.id,
    label: action,
    text: action,
    imageUrl,
    assetId: asset.id,
  }
  const plan = normalizePoseLines([
    ...(dialog.stageFigurePoses?.find((item) => sameFigureName(item.name, canonical))?.poses ?? basePoseLines()),
    line,
  ])
  return commitSheet(dialogId, userId, profile, canonical, sheetUrl, [pose], 'one', plan)
}

/** Ein Text-Aufruf für alle Figuren ohne Aussehen. Kleidung mit Farben. Was schon da ist, bleibt. */
export async function suggestEmptyLooks(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog }> {
  const loaded = await getDialog(dialogId, userId, profile)
  if (!loaded || !isFilmStoryboard(loaded.filmStoryboard)) throw new Error('Kein Storyboard.')
  const board = normalizeFilmStoryboard(loaded.filmStoryboard)
  const names = storyFigureNames(loaded, board).filter(
    (name) => !storedLook(loaded.stageLooks, name) && !appearanceText(loaded, name).trim(),
  )
  if (!names.length) return { dialog: loaded }
  const story = (loaded.sections ?? [])
    .flatMap((section) => section.lines.map((line) => (line.nativeText || line.text || '').trim()))
    .filter(Boolean)
    .join('\n')
    .slice(0, 6000)
  let rows: LookFields[] = []
  try {
    const raw = await chatJson<{ looks?: unknown }>(
      'Du beschreibst das Aussehen der Figuren einer Bildergeschichte. Ein Aufruf für alle. Antworte nur als JSON: {"looks":[{"name":"Name","age":"Kind, etwa 8 Jahre","sex":"Junge","hair":"kurze braune Haare","skin":"helle Haut","mark":"Sommersprossen","top":"blauer Pullover","bottom":"braune Hose","shoes":"graue Turnschuhe"}]}. Ein Tier: {"name":"Minka","animal":"Katze","fur":"oranges Fell","size":"klein"}. Jede Person braucht alle Felder, Kleidung mit Farben: Kind, Jugendlicher oder Erwachsener mit ungefährer Zahl; Geschlecht; Haare mit Farbe und Länge; Haut; ein Merkmal; Oberteil mit Farbe; Hose oder Rock mit Farbe; Schuhe mit Farbe. Alter aus der Geschichte: Grossmutter oder Oma besuchen, Schule oder Schulhof bedeutet Kind, etwa 8 bis 10 Jahre, nicht ein Erwachsener. Tiere bekommen Tierart, Fellfarbe und Grösse, keine Kleidung. Nur die genannten Namen. Keine andere Figur. Keine Erklärung.',
      `Figuren:\n${names.map((name) => `- ${name}`).join('\n')}\n\nGeschichte:\n${story}`,
      { temperature: 0.2 },
    )
    rows = Array.isArray(raw.looks)
      ? raw.looks.filter((item): item is LookFields => Boolean(item) && typeof item === 'object')
      : []
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Das Aussehen liess sich nicht lesen.')
  }
  const stageLooks = [...(loaded.stageLooks ?? [])]
  for (const name of names) {
    const row = rows.find((item) => sameFigureName(item.name ?? '', name))
    const appearance = row ? appearanceFromLookFields(row) : ''
    if (!appearance) continue
    stageLooks.push({ name, appearance })
  }
  if (stageLooks.length === (loaded.stageLooks ?? []).length) {
    throw new Error(`Aussehen von ${names.join(' und ')} fehlt.`)
  }
  const updated = await updateDialog(dialogId, userId, { stageLooks }, profile)
  if (!updated) throw new Error('Das Aussehen konnte nicht gespeichert werden.')
  return { dialog: updated }
}
