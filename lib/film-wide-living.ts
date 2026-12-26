/**
 * Lebendig auf den ganzen Bildern (Server): ganzes Bild einmal leicht verändert malen («alle blinzeln»
 * oder «die Sprechenden öffnen den Mund»), pro Person im Kasten um ihren Kopf das Stück schneiden,
 * dann eine Bildprüfung: Eine KI vergleicht jedes Stück mit dem Bild darunter. Hat sich mehr als
 * Augen oder Mund verändert, wird das Stück verworfen.
 */
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { chatJsonWithImages } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { matchColorsTo } from './film-color-match.js'
import { cutLivingPatchIn, storedPatch, type CutPatch } from './film-living-patches.js'
import { loadOwnedBoard, savePanelPatch, sceneMasterOf, uploadPng } from './film-stage-beautify.js'
import type { UserProfile } from './firestore.js'
import { watchBase } from '../shared/film-stage-scene.js'
import { viewShotsOf } from '../shared/film-blickwinkel.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { appearanceForPaint } from '../shared/film-figure-card.js'
import { placeWord } from '../shared/film-moves.js'
import { wideBoxesFor, wideLivingJobs, widePrompt, type WideLiving, type WidePart } from '../shared/film-wide-living.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import type { Dialog } from '../shared/types.js'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.js'

const plain = (value: string) => value.trim().split('?')[0]

/** Der Teil des Boards, der dieses Bild hält (Kopie, Blickwinkel oder Grundbild). */
function holderForUrl(dialog: Dialog, board: FilmStoryboard, url: string): FilmStoryboardPanel | undefined {
  const bases = board.panels.map((panel) => watchBase(dialog, board, panel.id)).filter(Boolean) as Array<{
    url: string
    holder: FilmStoryboardPanel
  }>
  return (
    bases.find((item) => viewShotsOf(item.holder).some((view) => plain(view.url || '') === url))?.holder ??
    bases.find((item) => plain(item.url) === url)?.holder
  )
}

/** Ausschnitt um den Kopf, links das Original, rechts mit dem Stück: für die Bildprüfung. */
async function pairImage(base: Buffer, cut: CutPatch): Promise<Buffer> {
  const meta = await sharp(base).metadata()
  const W = meta.width ?? 1
  const H = meta.height ?? 1
  const pw = Math.max(1, Math.round(cut.w * W))
  const ph = Math.max(1, Math.round(cut.h * H))
  const piece = await sharp(cut.buffer).resize(pw, ph, { fit: 'fill' }).png().toBuffer()
  const left = Math.round(cut.x * W)
  const top = Math.round(cut.y * H)
  const composed = await sharp(base).composite([{ input: piece, left, top }]).png().toBuffer()
  const side = Math.min(W, H, Math.round(Math.max(pw, ph) * 2.2))
  const cx = left + pw / 2
  const cy = top + ph / 2
  const region = {
    left: Math.max(0, Math.min(W - side, Math.round(cx - side / 2))),
    top: Math.max(0, Math.min(H - side, Math.round(cy - side / 2))),
    width: side,
    height: side,
  }
  const [a, b] = await Promise.all([
    sharp(base).removeAlpha().extract(region).resize(320, 320).png().toBuffer(),
    sharp(composed).removeAlpha().extract(region).resize(320, 320).png().toBuffer(),
  ])
  return sharp({ create: { width: 650, height: 320, channels: 3, background: '#ffffff' } })
    .composite([
      { input: a, left: 0, top: 0 },
      { input: b, left: 330, top: 0 },
    ])
    .jpeg({ quality: 82 })
    .toBuffer()
}

const CHECK = `Jedes Bild zeigt links ein Gesicht aus einem Film, rechts dasselbe mit einer kleinen Änderung.
Prüfe für jedes Bild: Hat sich NUR die erwartete Stelle verändert? Gesicht, Kopfform, Lage, Nase, Haare, Blickrichtung und alles andere müssen gleich bleiben. Ein verschobenes, verzerrtes oder neu gezeichnetes Gesicht ist nicht ok. Sieht man rechts eine Kante oder einen Farbsprung, ist es nicht ok.
Antworte nur mit JSON: {"bilder":[{"nr":1,"ok":true,"warum":""}]}`

/** Bildprüfung: welche Stücke nur das Erwartete ändern. Bei einem Fehler der Prüfung gilt keines. */
export async function checkPieces(
  items: Array<{ base: Buffer; cut: CutPatch; expect: string }>,
): Promise<boolean[]> {
  if (!items.length) return []
  const images = await Promise.all(
    items.map(async (item) => ({ mimeType: 'image/jpeg', data: (await pairImage(item.base, item.cut)).toString('base64') })),
  )
  const list = items.map((item, index) => `${index + 1}. erwartet: ${item.expect}`).join('\n')
  try {
    const raw = await chatJsonWithImages<{ bilder?: Array<{ nr?: number; ok?: boolean }> }>(
      'Du prüfst Bilder für einen Zeichentrickfilm. Nur JSON.',
      `${CHECK}\n\nDie Bilder in dieser Reihenfolge:\n${list}`,
      images,
      { temperature: 0, timeoutMs: 60_000 },
    )
    const answers = Array.isArray(raw?.bilder) ? raw.bilder : []
    return items.map((_, index) => answers.find((item) => Number(item.nr) === index + 1)?.ok === true)
  } catch {
    return items.map(() => false)
  }
}

export async function paintWideLiving(
  dialogId: string,
  userId: string,
  panelId: string,
  url: string,
  part: WidePart,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; ok: boolean }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  const shown = plain(url)
  const job = wideLivingJobs(dialog, board).find(
    (item) => item.panelId === master.id && item.url === shown && item.part === part,
  )
  if (!job) return { dialog, board, ok: true }
  const holder = holderForUrl(dialog, board, shown)
  const boxes = holder ? wideBoxesFor(dialog, holder, shown) : []
  const people = job.names
    .map((name) => ({ name, box: boxes.find((box) => sameFigureName(box.name, name)) }))
    .filter((item) => item.box)
  if (!people.length) throw new Error('Auf diesem Bild ist noch nicht gemessen, wer wo steht.')
  const got = await fetchImageBuffer(url, 20_000)
  if (!got) throw new Error('Das Bild lässt sich nicht lesen.')
  const width = (await sharp(got.buffer).metadata()).width ?? 0
  const prompt = widePrompt(
    part,
    people.map((item) => ({ name: item.name, place: placeWord(item.box!.body), look: appearanceForPaint(dialog, item.name) })),
  )
  const parts = [
    { text: prompt },
    { inlineData: { mimeType: got.mimeType || 'image/png', data: got.buffer.toString('base64') } },
  ]
  let painted: Buffer
  try {
    // Gleich fein wie das Bild darunter, sonst wirkt das Stück unscharf.
    painted =
      width > 3000
        ? await paintGeminiParts(parts, '4K')
        : width > 1600
          ? await paintGeminiParts(parts, '2K')
          : await paintGeminiParts(parts, undefined, { lite: true })
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err), { cause: err })
  }
  painted = await matchColorsTo(painted, got.buffer)
  const cuts: Array<{ name: string; cut: CutPatch }> = []
  for (const item of people) {
    const cut = await cutLivingPatchIn(got.buffer, painted, item.box!.head, part)
    if (cut) cuts.push({ name: item.name, cut })
  }
  const expect = part === 'blink' ? 'Augen geschlossen' : 'Mund leicht offen'
  const verdict = await checkPieces(cuts.map((item) => ({ base: got.buffer, cut: item.cut, expect })))
  const pieces: WideLiving['pieces'] = []
  for (const [index, item] of cuts.entries()) {
    if (!verdict[index]) continue
    const pieceUrl = await uploadPng(item.cut.buffer, `film-stills/${dialogId}/ganz-${part}-${randomUUID()}.png`)
    pieces.push({ name: item.name, patch: storedPatch(item.cut, pieceUrl, shown, `ganz:${part}`) })
  }
  const failed = people.map((item) => item.name).filter((name) => !pieces.some((piece) => piece.name === name))
  const entry: WideLiving = { base: shown, part, pieces, ...(failed.length ? { failed } : {}) }
  const saved = await savePanelPatch(dialogId, userId, master.id, profile, (panel) => ({
    stageWideLiving: [
      ...(panel.stageWideLiving ?? []).filter((item) => !(item.part === part && plain(item.base) === shown)),
      entry,
    ],
  }))
  return { ...saved, ok: pieces.length > 0 }
}
