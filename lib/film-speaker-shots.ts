/**
 * Sprecherbild (Server): Die Regie schaut sich die Bilder und die ganze Szene an und beschreibt pro Bild
 * und Sprecher, wie die Gesichter aussehen. Sieht man das Gesicht der sprechenden Person nicht (von
 * hinten), gibt es kein Sprecherbild. Die Bild-KI malt das ganze Bild einmal um, eine Bildprüfung
 * vergleicht mit dem Grundbild. Lehnt sie ab, bleibt das Grundbild stehen (kein zweiter Versuch).
 */
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { chatJsonWithImages } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { matchColorsTo } from './film-color-match.js'
import { loadOwnedBoard, savePanelPatch, sceneMasterOf, uploadPng } from './film-stage-beautify.js'
import { sceneRows } from './film-moves.js'
import type { UserProfile } from './firestore.js'
import { watchBase } from '../shared/film-stage-scene.js'
import { viewShotsOf } from '../shared/film-blickwinkel.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { placeWord } from '../shared/film-moves.js'
import { wideBoxesFor } from '../shared/film-wide-living.js'
import { speakerPairs, speakerPrompt, type SpeakerShot } from '../shared/film-speaker-shots.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import type { Dialog } from '../shared/types.js'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.js'

const plain = (value: string) => value.trim().split('?')[0]
const same = (a: SpeakerShot, base: string, speaker: string) =>
  plain(a.base) === plain(base) && sameFigureName(a.speaker, speaker)

const PLAN = `Du bist die Regie eines Bilderbuch-Films. Unten stehen die Bilder einer Szene und alle Zeilen der Szene. Zu jedem Paar «Bild und sprechende Person» planst du ein Sprecherbild: dasselbe Bild, aber die sprechende Person hat den Mund offen.
Schau dir das Bild genau an:
- Sieht man das Gesicht der sprechenden Person nicht (sie steht mit dem Rücken zur Kamera oder ist verdeckt), dann "sichtbar": false. Dann bleibt das Bild, wie es ist.
- Widerspricht eine Kopfdrehung der Geschichte (zum Beispiel sagt der Erzähler «er dreht sich nicht um»), dann keine Kopfdrehung. Sieht man das Gesicht dann nicht, "sichtbar": false.
Sonst beschreibe für die Bild-KI auf Englisch, kurz und genau: Die sprechende Person hat den Mund offen, mitten im Wort, mit einem Ausdruck, der zu ihren Sätzen passt. Die anderen haben den Mund zu und schauen passend, meist zu ihr. Nur Gesicht, Augen, Mund, kleine Kopfdrehung. Nenne nur die sprechende Person mit Namen, die anderen heissen «the others». Beschreibe kein Aussehen und keine Kleider.
Antworte nur mit JSON: {"bilder":[{"nr":1,"sichtbar":true,"auftrag":"","warum":""}]}`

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

async function smallJpeg(image: Buffer, width = 1024): Promise<string> {
  return (await sharp(image).removeAlpha().resize(width).jpeg({ quality: 82 }).toBuffer()).toString('base64')
}

/** Plan der Regie für die noch nicht geplanten Paare einer Szene, mit Blick auf die Bilder. */
export async function planSpeakerShots(dialog: Dialog, board: FilmStoryboard, masterId: string): Promise<SpeakerShot[]> {
  const master = board.panels.find((item) => item.id === masterId)
  const known = master?.stageSpeakerShots ?? []
  const pairs = speakerPairs(dialog, board)
    .filter((pair) => pair.panelId === masterId)
    .filter((pair) => !known.some((shot) => same(shot, pair.base, pair.speaker)))
  if (!pairs.length) return []
  const { rows, text } = sceneRows(dialog, board, masterId)
  const labels = new Map<string, string>()
  for (const row of rows) if (!labels.has(plain(row.url))) labels.set(plain(row.url), String.fromCharCode(65 + labels.size))
  const bases = [...new Set(pairs.map((pair) => pair.base))]
  const images: Array<{ mimeType: string; data: string }> = []
  for (const base of bases) {
    const got = await fetchImageBuffer(base, 20_000)
    if (got) images.push({ mimeType: 'image/jpeg', data: await smallJpeg(got.buffer) })
  }
  const list = pairs
    .map((pair, index) => `${index + 1}. Bild ${labels.get(pair.base) ?? '?'}: es spricht ${pair.speaker}`)
    .join('\n')
  const order = bases.map((base) => `Bild ${labels.get(base) ?? '?'}`).join(', ')
  const raw = await chatJsonWithImages<{ bilder?: Array<{ nr?: number; sichtbar?: boolean; auftrag?: string; warum?: string }> }>(
    'Du planst Gesichter für einen Bilderbuch-Film. Nur JSON.',
    `${PLAN}\n\nDie Bilder in dieser Reihenfolge: ${order}.\n\nDie Szene:\n${text.join('\n')}\n\nDie Paare:\n${list}`,
    images,
    { temperature: 0.3, timeoutMs: 90_000 },
  )
  const answers = Array.isArray(raw?.bilder) ? raw.bilder : []
  return pairs.map((pair, index) => {
    const answer = answers.find((item) => Number(item.nr) === index + 1)
    if (answer?.sichtbar === false) {
      return { base: pair.base, speaker: pair.speaker, skip: true, warum: answer.warum?.trim() || 'Gesicht nicht zu sehen' }
    }
    return {
      base: pair.base,
      speaker: pair.speaker,
      auftrag:
        answer?.auftrag?.trim() ||
        `${pair.speaker} is speaking with the mouth open mid-word. The others have closed mouths and look at ${pair.speaker}.`,
    }
  })
}

const CHECK = `Links ist ein Bild aus einem Film, rechts dasselbe Bild, auf dem die Gesichter verändert wurden.
Erlaubt sind nur Änderungen an Gesichtern, Augen, Mündern und eine kleine Kopfdrehung. Prüfe:
1. Hat sich sonst etwas verändert (Haare, Kleider, Flecken, Hände, Gegenstände, Raum, Licht, Ausschnitt, eine Person mehr oder weniger)?
2. Wessen Mund ist rechts offen? {who} Nur diese Person darf den Mund offen haben.
3. Sehen alle Personen noch gleich aus (gleiches Gesicht, gleiches Alter)?
ok ist nur true, wenn 1 nein ist, bei 2 genau diese Person den Mund offen hat und 3 ja ist.
Antworte nur mit JSON: {"ok":true,"warum":""}`

export async function checkSpeakerShot(
  base: Buffer,
  painted: Buffer,
  speaker: { name: string; place?: string },
): Promise<{ ok: boolean; warum: string }> {
  const who = speaker.place ? `Sprechen soll ${speaker.name}, die Person ${speaker.place}.` : `Sprechen soll ${speaker.name}.`
  try {
    const raw = await chatJsonWithImages<{ ok?: boolean; warum?: string }>(
      'Du prüfst Bilder für einen Zeichentrickfilm. Nur JSON.',
      CHECK.replace('{who}', who),
      [
        { mimeType: 'image/jpeg', data: await smallJpeg(base, 1200) },
        { mimeType: 'image/jpeg', data: await smallJpeg(painted, 1200) },
      ],
      { temperature: 0, timeoutMs: 60_000 },
    )
    return { ok: raw?.ok === true, warum: String(raw?.warum ?? '') }
  } catch (err) {
    return { ok: false, warum: err instanceof Error ? err.message : 'Prüfung fehlgeschlagen' }
  }
}

/** Ein Sprecherbild malen und prüfen: ein Versuch. */
export async function paintSpeakerPicture(
  dialog: Dialog,
  board: FilmStoryboard,
  shot: SpeakerShot,
): Promise<{ image: Buffer | null; warum: string }> {
  const holder = holderForUrl(dialog, board, shot.base)
  const boxes = holder ? wideBoxesFor(dialog, holder, shot.base) : []
  const own = boxes.find((box) => sameFigureName(box.name, shot.speaker))
  const speaker = { name: shot.speaker, place: own ? placeWord(own.body) : undefined }
  const got = await fetchImageBuffer(shot.base, 20_000)
  if (!got) throw new Error('Das Bild lässt sich nicht lesen.')
  const width = (await sharp(got.buffer).metadata()).width ?? 0
  const parts = [
    { text: speakerPrompt(shot.auftrag || `${shot.speaker} is speaking with the mouth open.`, speaker) },
    { inlineData: { mimeType: got.mimeType || 'image/png', data: got.buffer.toString('base64') } },
  ]
  let painted: Buffer
  try {
    painted = await paintGeminiParts(parts, width > 3000 ? '4K' : width > 1600 ? '2K' : '1K')
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err), { cause: err })
  }
  painted = await matchColorsTo(painted, got.buffer)
  const verdict = await checkSpeakerShot(got.buffer, painted, speaker)
  return verdict.ok ? { image: painted, warum: '' } : { image: null, warum: verdict.warum }
}

function withShot(list: SpeakerShot[], shot: SpeakerShot): SpeakerShot[] {
  return [...list.filter((item) => !same(item, shot.base, shot.speaker)), shot]
}

/** Szene planen: speichert Aufträge und «Gesicht nicht zu sehen» für die neuen Paare. */
export async function planSceneSpeakers(
  dialogId: string,
  userId: string,
  panelId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  const planned = await planSpeakerShots(dialog, board, master.id)
  if (!planned.length) return { dialog, board }
  return savePanelPatch(dialogId, userId, master.id, profile, (panel) => ({
    stageSpeakerShots: planned.reduce(withShot, panel.stageSpeakerShots ?? []),
  }))
}

/** Ein geplantes Sprecherbild malen, prüfen und speichern. */
export async function paintSpeakerShot(
  dialogId: string,
  userId: string,
  panelId: string,
  base: string,
  speaker: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard; ok: boolean; warum?: string }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  const shot = (master?.stageSpeakerShots ?? []).find((item) => same(item, base, speaker))
  if (!master || !shot) throw new Error('Dieses Sprecherbild ist noch nicht geplant.')
  if (shot.url || shot.skip) return { dialog, board, ok: Boolean(shot.url) }
  const { image, warum } = await paintSpeakerPicture(dialog, board, shot)
  const url = image ? await uploadPng(image, `film-stills/${dialogId}/sprecher-${randomUUID()}.png`) : undefined
  const done: SpeakerShot = url
    ? { base: shot.base, speaker: shot.speaker, auftrag: shot.auftrag, url }
    : { base: shot.base, speaker: shot.speaker, auftrag: shot.auftrag, failed: true, warum: warum || 'Bildprüfung abgelehnt' }
  const saved = await savePanelPatch(dialogId, userId, master.id, profile, (panel) => ({
    stageSpeakerShots: withShot(panel.stageSpeakerShots ?? [], done),
  }))
  return { ...saved, ok: Boolean(url), ...(warum ? { warum } : {}) }
}

/** Sprecherbild verwerfen: Es läuft wieder das Grundbild, und es wird nicht neu gemalt. */
export async function removeSpeakerShot(
  dialogId: string,
  userId: string,
  panelId: string,
  base: string,
  speaker: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) throw new Error('Diese Szene gibt es nicht.')
  return savePanelPatch(dialogId, userId, master.id, profile, (panel) => ({
    stageSpeakerShots: (panel.stageSpeakerShots ?? []).map((item) =>
      same(item, base, speaker) ? { base: item.base, speaker: item.speaker, auftrag: item.auftrag, failed: true, warum: 'verworfen' } : item,
    ),
  }))
}
