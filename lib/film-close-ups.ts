/**
 * Nahaufnahmen (Server): Die Regie gibt jeder gesprochenen Zeile einer Szene einen übertriebenen
 * Ausdruck; gleiche Ausdrücke derselben Figur teilen ein Bild. Gemalt wird die Figur nach ihrer
 * Figurenkarte vor dem verschwommenen leeren Raum, im Stil eines Gesichts aus dem Szenenbild.
 * Eine Bildprüfung achtet auf eine einzige Person und einen ganz verschwommenen Hintergrund.
 */
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { chatJson, chatJsonWithImages } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { loadOwnedBoard, placeOf, savePanelPatch, sceneMasterOf, uploadPng } from './film-stage-beautify.js'
import { sceneRows } from './film-moves.js'
import { reviewPaintOrder, storyLinesFor } from './film-paint-review.js'
import type { UserProfile } from './firestore.js'
import { watchBase } from '../shared/film-stage-scene.js'
import { drawnRoomRef } from '../shared/film-stage-rooms.js'
import { appearanceForPaint, figureCardOf, figureTemplateUrl } from '../shared/film-figure-card.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import type { CloseUp } from '../shared/film-close-ups.js'
import type { Dialog } from '../shared/types.js'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.js'

const PLAN = `Du bist die Regie eines Bilderbuch-Films zum Sprachenlernen. Spricht eine Figur, zeigt der Film sie in Nahaufnahme. Der Ausdruck ist deutlich und lebhaft wie im Zeichentrickfilm, damit man die Situation ohne Text versteht, aber keine Grimasse: kein riesiges Grinsen, keine Fratze. Jugendliche bleiben so alt, wie sie sind, und wirken sympathisch (nie unheimlich, nie kindlich).
Regeln:
- Lies jede gesprochene Zeile einer Figur. Nicht: Erzähler, Handy, Display, Gedanken, Chor («Beide», «Alle»), Geräusche.
- Ändert sich die Stimmung einer Figur, wechselt ihr Ausdruck. Dieselbe Figur hat in einer Szene meist 2 bis 3 verschiedene Ausdrücke.
- Gleicher Ausdruck derselben Figur = gleiche id (wird nur einmal gemalt). Schon gemalte Nahaufnahmen (unten, mit id) nimmst du wieder, wenn sie passen.
- Höchstens 10 neue Nahaufnahmen.
- prompt auf Englisch, als Zeichentrick-Gesicht: Augen, Brauen, Mund (oft offen mitten im Wort), Kopfhaltung, evtl. eine Hand am Gesicht. Blick leicht an der Kamera vorbei zur Person, mit der sie spricht; nie direkt in die Kamera. Kein Aussehen, keine Kleider.
Antworte nur mit JSON: {"nah":[{"id":"n1","figur":"","ausdruck":"","prompt":""}],"zeilen":[{"nr":1,"id":"n1"}]}`

const plainUrl = (value: string) => value.trim().split('?')[0]

/** Ohne Bild und Zustand (Firestore nimmt kein undefined). */
function clean(item: CloseUp): CloseUp {
  const { url: _url, failed: _failed, warum: _warum, ...rest } = item
  void _url
  void _failed
  void _warum
  return rest
}

/** Plan der Regie für eine Szene. Gemalte Nahaufnahmen bleiben, offene und verworfene werden neu geplant. */
export async function planCloseUps(dialog: Dialog, board: FilmStoryboard, master: FilmStoryboardPanel): Promise<CloseUp[]> {
  const { rows, text } = sceneRows(dialog, board, master.id)
  const lines = dialog.sections.flatMap((section) => section.lines)
  const kept = (master.stageCloseUps ?? []).filter((item) => item.url && !item.failed)
  const keptText = kept.length
    ? `\n\nSchon gemalt:\n${kept.map((item) => `${item.id}: ${item.figur}, ${item.ausdruck}`).join('\n')}`
    : ''
  const raw = await chatJson<{
    nah?: Array<{ id?: string; figur?: string; ausdruck?: string; prompt?: string }>
    zeilen?: Array<{ nr?: number; id?: string }>
  }>('Du planst Nahaufnahmen. Nur JSON.', `${PLAN}\n\nDie Szene:\n${text.join('\n')}${keptText}`, {
    temperature: 0.5,
    timeoutMs: 90_000,
  })
  const fresh = (raw?.nah ?? []).filter((item) => item.id && item.figur && !kept.some((k) => k.id === item.id))
  const byId = new Map<string, CloseUp>()
  for (const item of kept) byId.set(item.id, { ...item, lineIds: [] })
  for (const item of fresh.slice(0, 10)) {
    const id = `${master.id.slice(-6)}-${randomUUID().slice(0, 8)}`
    byId.set(item.id!, {
      id,
      figur: item.figur!.trim(),
      ausdruck: item.ausdruck?.trim() || '',
      prompt: item.prompt?.trim() || `${item.figur} speaks with the mouth open mid-word.`,
      lineIds: [],
    })
  }
  for (const zeile of raw?.zeilen ?? []) {
    const row = rows.find((item) => item.n === Number(zeile.nr))
    const target = zeile.id ? byId.get(zeile.id) : undefined
    const line = row ? lines.find((item) => item.id === row.lineId) : undefined
    if (!row || !target || !line?.speaker || !sameFigureName(line.speaker, target.figur)) continue
    if (!target.lineIds.includes(row.lineId)) target.lineIds.push(row.lineId)
  }
  return [...byId.values()].filter((item) => item.lineIds.length || item.url)
}

async function sceneBackground(dialog: Dialog, board: FilmStoryboard, master: FilmStoryboardPanel): Promise<Buffer> {
  const room = drawnRoomRef(dialog.stageRooms, placeOf(dialog, board, master).key).url
  const base = watchBase(dialog, board, master.id)?.url
  const got = await fetchImageBuffer(room || base || '', 20_000)
  if (!got) throw new Error('Der Raum lässt sich nicht lesen.')
  // Erst klein und stark verwischt, dann gross: nur Farben und Licht des Raums bleiben.
  const small = await sharp(got.buffer).removeAlpha().resize(344, 192, { fit: 'cover' }).blur(room ? 12 : 20).toBuffer()
  return sharp(small).resize(1376, 768).blur(6).png().toBuffer()
}

async function styleFace(dialog: Dialog, board: FilmStoryboard, master: FilmStoryboardPanel): Promise<Buffer | null> {
  const base = watchBase(dialog, board, master.id)
  const box = (base?.holder.stagePeopleBoxes ?? []).find((item) => item.head?.w)
  if (!base?.url || !box) return null
  const got = await fetchImageBuffer(base.url, 20_000)
  if (!got) return null
  const meta = await sharp(got.buffer).metadata()
  const W = meta.width ?? 0
  const H = meta.height ?? 0
  const frac = box.head.w <= 1.5
  const hx = frac ? box.head.x * W : box.head.x
  const hy = frac ? box.head.y * H : box.head.y
  const hw = frac ? box.head.w * W : box.head.w
  const hh = frac ? box.head.h * H : box.head.h
  const pad = hw * 0.4
  const left = Math.max(0, Math.round(hx - pad))
  const top = Math.max(0, Math.round(hy - pad))
  const width = Math.min(W - left, Math.round(hw + 2 * pad))
  const height = Math.min(H - top, Math.round(hh + 2 * pad))
  if (width < 16 || height < 16) return null
  return sharp(got.buffer).removeAlpha().extract({ left, top, width, height }).resize(512).jpeg({ quality: 85 }).toBuffer()
}

async function checkCloseUp(image: Buffer, figur: string, hint = ''): Promise<{ ok: boolean; warum: string }> {
  try {
    const small = (await sharp(image).resize(800).jpeg({ quality: 80 }).toBuffer()).toString('base64')
    const raw = await chatJsonWithImages<{ ok?: boolean; warum?: string }>(
      'Du prüfst Bilder für einen Zeichentrickfilm. Nur JSON.',
      `Prüfe: 1. Ist genau eine Person zu sehen (${figur}), ohne Teile anderer Personen (Arme, Beine)? 2. Ist der Hintergrund ganz verschwommen, ohne scharfe Möbel, Tafel oder Personen? 3. Kein Text im Bild?${hint ? ` 4. Wurde dieser Hinweis der Regie befolgt: «${hint}»?` : ''} ok nur wenn alles ja. Antworte nur mit JSON: {"ok":true,"warum":""}`,
      [{ mimeType: 'image/jpeg', data: small }],
      { temperature: 0, timeoutMs: 60_000 },
    )
    return { ok: raw?.ok === true, warum: String(raw?.warum ?? '') }
  } catch (err) {
    return { ok: false, warum: err instanceof Error ? err.message : 'Prüfung fehlgeschlagen' }
  }
}

/** Eine Nahaufnahme malen und prüfen; höchstens zwei Versuche. */
export async function paintCloseUpImage(
  dialog: Dialog,
  closeUp: CloseUp,
  background: Buffer,
  face: Buffer | null,
): Promise<{ image: Buffer | null; warum: string }> {
  const cardUrl = figureTemplateUrl(dialog, closeUp.figur)
  const card = cardUrl ? await fetchImageBuffer(cardUrl, 20_000) : null
  if (!card) return { image: null, warum: `Für ${closeUp.figur} gibt es keine Figurenkarte.` }
  const look = appearanceForPaint(dialog, closeUp.figur)
  const clothing = figureCardOf(dialog.stageFigureCards, closeUp.figur)?.clothing?.trim() ?? ''
  // Die Kleidung dieser Folge gilt vor den Kleidern auf der Figurenkarte (Jonas: jede Folge ein anderes Shirt).
  const wear = clothing
    ? `Keep face, age and hair as on the sheet, but NOT its clothes: in this episode ${closeUp.figur} wears ${clothing}. `
    : 'Keep face, age, hair and clothes as on the sheet. '
  const prompt = `The first picture is the finished background: keep it exactly as it is, fully blurred. Paint ${closeUp.figur} (character sheet: second picture) in front of it as a close-up, head and shoulders, slightly turned. ${face ? 'Use the drawing style, line work and colouring of the third picture (only a style sample, do not copy anything from it). ' : ''}${wear}${look ? `Look: ${look}.` : ''} Facial expression, clear and lively like in an animated film, but not a grimace (no huge grin, no gurning); the person keeps their age and stays likeable: ${closeUp.prompt} Only this one person in the whole picture, no parts of other people. No sharp room, no furniture. No text.`
  const parts = [
    { text: prompt },
    { inlineData: { mimeType: 'image/png', data: background.toString('base64') } },
    { inlineData: { mimeType: card.mimeType || 'image/png', data: card.buffer.toString('base64') } },
    ...(face ? [{ inlineData: { mimeType: 'image/jpeg', data: face.toString('base64') } }] : []),
  ]
  // Leo schaut den Auftrag und die Vorlagen an, bevor gemalt wird.
  const review = await reviewPaintOrder({
    what: `Nahaufnahme von ${closeUp.figur} (${closeUp.ausdruck})`,
    story: storyLinesFor(dialog, closeUp.lineIds),
    prompt,
    refs: [
      { label: 'finished blurred background', mimeType: 'image/png', data: background.toString('base64') },
      { label: `character sheet of ${closeUp.figur}`, mimeType: card.mimeType || 'image/png', data: card.buffer.toString('base64') },
      ...(face ? [{ label: 'style sample only', mimeType: 'image/jpeg', data: face.toString('base64') }] : []),
    ],
  })
  if (review.hint) parts[0] = { text: `Director's note: ${review.hint}\n${prompt}` }
  let warum = ''
  // Nur einmal malen: lehnt die Prüfung ab, entscheidet die Lehrperson, ob nochmals gemalt wird (Kosten).
  for (let attempt = 0; attempt < 1; attempt += 1) {
    let image: Buffer
    try {
      image = await paintGeminiParts(parts, '1K', { lite: true })
    } catch (err) {
      throw new Error(stillEditImageErrorDe(err), { cause: err })
    }
    const verdict = await checkCloseUp(image, closeUp.figur, review.hint)
    if (verdict.ok) return { image, warum: '' }
    warum = verdict.warum
  }
  return { image: null, warum: warum || 'Bildprüfung abgelehnt' }
}

export async function planSceneCloseUps(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  const planned = await planCloseUps(dialog, board, master)
  return savePanelPatch(dialogId, userId, master.id, profile, () => ({ stageCloseUps: planned }))
}

/** Malt alle offenen Nahaufnahmen einer Szene nacheinander und speichert nach jedem Bild. */
export async function paintSceneCloseUp(
  dialogId: string,
  userId: string,
  panelId: string,
  closeUpId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; ok: boolean; warum?: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  const closeUp = master?.stageCloseUps?.find((item) => item.id === closeUpId)
  if (!master || !closeUp) throw new Error('Diese Nahaufnahme ist nicht geplant.')
  if (closeUp.url) return { dialog, board, ok: true }
  const background = await sceneBackground(dialog, board, master)
  const face = await styleFace(dialog, board, master)
  const { image, warum } = await paintCloseUpImage(dialog, closeUp, background, face)
  const url = image ? await uploadPng(image, `film-stills/${dialogId}/nah-${randomUUID()}.png`) : undefined
  const saved = await savePanelPatch(dialogId, userId, master.id, profile, (panel) => ({
    stageCloseUps: (panel.stageCloseUps ?? []).map((item) =>
      item.id === closeUpId ? (url ? { ...clean(item), url } : { ...clean(item), failed: true, warum }) : item,
    ),
  }))
  return { ...saved, ok: Boolean(url), ...(warum ? { warum } : {}) }
}

/** Verwerfen: Diese Zeilen zeigen wieder die Totale. Neu planen malt sie wieder. */
export async function removeSceneCloseUp(
  dialogId: string,
  userId: string,
  panelId: string,
  closeUpId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  return savePanelPatch(dialogId, userId, master.id, profile, (panel) => ({
    stageCloseUps: (panel.stageCloseUps ?? []).map((item) =>
      item.id === closeUpId ? { ...clean(item), failed: true, warum: 'verworfen' } : item,
    ),
  }))
}

export { plainUrl }
