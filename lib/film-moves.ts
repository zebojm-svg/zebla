/**
 * Bewegungs-Regie auf dem Server: Plan pro Szene (ein Text-Aufruf) und Malen einer Bewegung.
 * Malen heisst: das ganze Bild einmal leicht verändert malen lassen, dann nur das veränderte Stück
 * ausschneiden. Das ist der Weg, der beim Blinzeln und beim runden Mund sauber passt.
 */
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { chatJson } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { matchColorsTo } from './film-color-match.js'
import { cutLivingPatch, storedPatch } from './film-living-patches.js'
import { loadOwnedBoard, savePanelPatch, sceneMasterOf, uploadPng } from './film-stage-beautify.js'
import type { UserProfile } from './firestore.js'
import { filmSlides } from '../shared/film-slides.js'
import { lineStoryText } from '../shared/film-dialog-native.js'
import { stageSceneGroups, watchBase } from '../shared/film-stage-scene.js'
import { viewShotsOf } from '../shared/film-blickwinkel.js'
import { movePrompt, parseMovePlan, placeWord, type MoveRow, type StageMove } from '../shared/film-moves.js'
import { appearanceForPaint } from '../shared/film-figure-card.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import type { Dialog } from '../shared/types.js'
import type { FilmStoryboard } from '../shared/film-storyboard.js'

export const PLAN = `Du bist die Regie eines Bilderbuch-Films zum Sprachenlernen. Die Bilder stehen still. Du planst kleine Bewegungen von Personen, die das Bild lebendig machen: den Kopf drehen, zu jemandem oder zu etwas schauen, überrascht oder erschrocken schauen, lächeln, die Stirn runzeln, eine Hand heben.
Nur dort, wo die Geschichte es verlangt: Jemand kommt herein, ein Geräusch, eine Überraschung, jemand wird angesprochen, jemand denkt nach, Spannung. Nicht bei jeder Zeile. Höchstens acht in dieser Szene.
Am wichtigsten sind Reaktionen: Kommt jemand herein, klirrt oder knallt etwas, spricht jemand eine Person an, dann drehen die anderen den Kopf dorthin und schauen hin.
Erlaubt sind nur: Kopf drehen oder neigen, Blick, Gesichtsausdruck, eine leere Hand oder ein Arm (zeigen, winken, ans Kinn). Nie etwas aufheben, hochhalten, verschieben oder dazumalen: Dinge bleiben, wo sie sind.
Jede Bewegung muss man sehen. «steht still» oder «bleibt stehen» ist keine Bewegung.
Nur Personen, die auf dem Bild dieser Zeile zu sehen sind (steht bei jeder Zeile). Die Bewegung gilt ab "zeile" bis und mit "bis", solange dasselbe Bild läuft. Danach ist die Person wieder wie im Bild. Soll sie zurückschauen (zum Beispiel wieder auf den Plan), dann endet die Bewegung einfach dort.
"auftrag" ist auf Englisch und beschreibt nur die Veränderung dieser einen Person, genau und kurz, zum Beispiel: "turns the head towards the open door on the right and looks at it, eyes wide".
"was" ist kurz auf Deutsch, zum Beispiel: "dreht den Kopf zur Tür".
Gibt es unten schon eine Bewegung, die genau gleich aussieht (gleiche Person, gleiches Bild, gleiche Haltung), setze "gleich_wie" auf ihre id: dann wird nichts neu gemalt.
Antworte nur mit JSON: {"bewegungen":[{"zeile":26,"bis":27,"person":"Jonas","was":"","auftrag":"","gleich_wie":""}]}`

function sceneOf(dialog: Dialog, board: FilmStoryboard, panelId: string) {
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(panelId))
  return group
}

/** Pro Zeile der Szene: welches Bild läuft und wer darauf zu sehen ist. */
export function sceneRows(dialog: Dialog, board: FilmStoryboard, panelId: string): { rows: MoveRow[]; text: string[] } {
  const group = sceneOf(dialog, board, panelId)
  const ids = new Set(group?.panelIds ?? [panelId])
  const order = dialog.sections.flatMap((section) => section.lines)
  const lineById = new Map(order.map((line, index) => [line.id, { line, n: index + 1 }]))
  const rows: MoveRow[] = []
  const text: string[] = []
  const labels = new Map<string, string>()
  for (const slide of filmSlides(dialog, board)) {
    for (const lineId of slide.lineIds) {
      const found = lineById.get(lineId)
      if (!found) continue
      const panel = board.panels.find((item) => item.lineIds?.includes(lineId))
      if (!panel || !ids.has(panel.id)) continue
      const holder = watchBase(dialog, board, panel.id)?.holder
      const frame = slide.frames[lineId]
      const view = viewShotsOf(holder).find((item) => item.url === slide.url)
      const close = frame?.kind === 'mimik' && frame.name
      const names = close
        ? [frame.name!]
        : (view?.peopleBoxes ?? holder?.stagePeopleBoxes ?? []).map((box) => box.name).filter(Boolean)
      if (!labels.has(slide.url)) labels.set(slide.url, String.fromCharCode(65 + labels.size))
      const label = labels.get(slide.url)!
      // Nahaufnahmen sind klein, Bilder mit allen gross (teurer zu ändern).
      rows.push({ n: found.n, lineId, url: slide.url, wide: !close, names })
      const who = found.line.speaker?.trim() || 'Erzähler'
      const shown = close ? `Nahaufnahme ${frame.name}` : `ganzes Bild, zu sehen: ${names.join(', ') || 'niemand'}`
      text.push(`${found.n}. [Bild ${label}: ${shown}] ${who}: ${lineStoryText(found.line)}`)
    }
  }
  rows.sort((a, b) => a.n - b.n)
  return { rows, text }
}

export async function planStageMoves(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  const { rows, text } = sceneRows(dialog, board, master.id)
  if (!rows.length) throw new Error('In dieser Szene gibt es noch keine Bilder.')
  const kept = (master.stageMoves ?? []).filter((move) => move.patch?.url)
  const existing = kept.length
    ? `\n\nSchon gemalte Bewegungen:\n${kept
        .map((move) => {
          const n = rows.find((row) => row.lineId === move.lineId)?.n ?? '?'
          return `- id=${move.id}: Zeile ${n}, ${move.name}, ${move.was}`
        })
        .join('\n')}`
    : ''
  const raw = await chatJson<unknown>(
    'Du planst Bewegungen in einem Bilderbuch-Film. Nur JSON.',
    `${PLAN}\n\nDie Szene:\n${text.join('\n')}${existing}`,
    { temperature: 0.4, timeoutMs: 90_000, timeoutMessage: 'Die Regie hat zu lange überlegt.' },
  )
  const planned = parseMovePlan(raw, rows, kept, () => `bewegung-${randomUUID()}`)
  // Schon Gemaltes bleibt; eine neue Bewegung genau dort ersetzt es nicht.
  const fresh = planned.filter((move) => !kept.some((have) => have.lineId === move.lineId && have.name === move.name))
  return savePanelPatch(dialogId, userId, master.id, profile, () => ({ stageMoves: [...kept, ...fresh] }))
}

export async function paintStageMove(
  dialogId: string,
  userId: string,
  panelId: string,
  moveId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; ok: boolean }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  const move = (master?.stageMoves ?? []).find((item) => item.id === moveId)
  if (!master || !move) throw new Error('Diese Bewegung gibt es nicht.')
  if (move.patch?.url) return { dialog, board, ok: true }
  const twin = move.sameAs ? (master.stageMoves ?? []).find((item) => item.id === move.sameAs) : undefined
  if (twin?.patch?.url && twin.base === move.base) {
    const saved = await saveMove(dialogId, userId, master.id, profile, move.id, { patch: twin.patch, failed: undefined })
    return { ...saved, ok: true }
  }
  const got = await fetchImageBuffer(move.base, 20_000)
  if (!got) throw new Error('Das Bild lässt sich nicht lesen.')
  const width = (await sharp(got.buffer).metadata()).width ?? 0
  // Wer wo steht: aus den gemessenen Kästen des Bildes (Kopie, Blickwinkel oder Grundbild).
  const holder = watchBase(dialog, board, master.id)?.holder ?? master
  const boxes = viewShotsOf(holder).find((item) => item.url === move.base)?.peopleBoxes ?? holder.stagePeopleBoxes ?? []
  const own = boxes.find((box) => sameFigureName(box.name, move.name))
  const where = {
    place: placeWord(own?.body),
    look: appearanceForPaint(dialog, move.name),
    others: boxes
      .filter((box) => !sameFigureName(box.name, move.name))
      .map((box) => ({ name: box.name, place: placeWord(box.body) })),
  }
  const parts = [
    { text: movePrompt(move, where) },
    { inlineData: { mimeType: got.mimeType || 'image/png', data: got.buffer.toString('base64') } },
  ]
  let piece: Awaited<ReturnType<typeof cutLivingPatch>> = null
  let lastError: unknown = null
  // Nur einmal malen: misslingt es, entscheidet die Lehrperson, ob nochmals gemalt wird (Kosten).
  for (let attempt = 0; attempt < 1 && !piece; attempt += 1) {
    try {
      const painted = width > 1600 ? await paintGeminiParts(parts, '2K') : await paintGeminiParts(parts, undefined, { lite: true })
      // Erst die Farben angleichen, sonst wäre das ganze Bild «verändert».
      piece = await cutLivingPatch(got.buffer, await matchColorsTo(painted, got.buffer), 'hand')
    } catch (err) {
      lastError = err
    }
  }
  if (!piece) {
    if (lastError) throw new Error(stillEditImageErrorDe(lastError), { cause: lastError })
    const saved = await saveMove(dialogId, userId, master.id, profile, move.id, { failed: true })
    return { ...saved, ok: false }
  }
  const url = await uploadPng(piece.buffer, `film-stills/${dialogId}/bewegung-${randomUUID()}.png`)
  const patch = storedPatch(piece, url, move.base, `bewegung:${move.id}`)
  const saved = await saveMove(dialogId, userId, master.id, profile, move.id, { patch, failed: undefined })
  return { ...saved, ok: true }
}

export async function removeStageMove(
  dialogId: string,
  userId: string,
  panelId: string,
  moveId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  return savePanelPatch(dialogId, userId, master.id, profile, (fresh) => ({
    stageMoves: (fresh.stageMoves ?? [])
      .filter((item) => item.id !== moveId)
      // Wer dieses Stück mitbenutzt hat, braucht nun ein eigenes.
      .map((item) => (item.sameAs === moveId ? { ...item, sameAs: undefined } : item)),
  }))
}

async function saveMove(
  dialogId: string,
  userId: string,
  masterId: string,
  profile: UserProfile | null | undefined,
  moveId: string,
  change: Partial<StageMove>,
) {
  return savePanelPatch(dialogId, userId, masterId, profile, (fresh) => ({
    stageMoves: (fresh.stageMoves ?? []).map((item) => {
      if (item.id !== moveId) return item
      const next = { ...item, ...change }
      if (!next.failed) delete next.failed
      if (!next.sameAs) delete next.sameAs
      return next
    }),
  }))
}
