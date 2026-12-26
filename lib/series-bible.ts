/**
 * Serienbibel speichern, lesen und nachführen.
 * Eigene Sammlung seriesBibles/{folderId}: Ordner werden beim Ändern ganz neu geschrieben,
 * ein Feld am Ordner ginge dabei verloren.
 */
import { adminDb } from './firebase-admin.js'
import { regieJsonWithModel } from './ai.js'
import { getFolder, listFolders } from './folders.js'
import { getDialog } from './firestore.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { lineStoryText, lineTargetText } from '../shared/film-dialog-native.js'
import { lineIsThought } from '../shared/thought.js'
import { isStoryFolder } from '../shared/story-project.js'
import {
  SERIES_BIBLE_MAX,
  type SeriesBible,
  type SeriesBibleProposal,
  type SeriesEpisode,
} from '../shared/series-bible.js'
import type { Dialog, DialogFolder } from '../shared/types.js'

type BibleDoc = { userId: string; text: string; updatedAt: string; previousText?: string }

function bibles() {
  return adminDb().collection('seriesBibles')
}

/** Der Serien-Ordner einer Folge: der Ordner, in dem ihr Geschichten-Ordner liegt. */
export async function seriesFolderOfDialog(dialog: Pick<Dialog, 'folderId' | 'userId'>): Promise<DialogFolder | null> {
  if (!dialog.folderId) return null
  const home = await getFolder(dialog.folderId)
  if (!home || !isStoryFolder(home) || !home.parentId) return null
  const parent = await getFolder(home.parentId)
  if (!parent || isStoryFolder(parent) || parent.userId !== dialog.userId) return null
  return parent
}

/** Alle Folgen im Serien-Ordner, nach Erstellung geordnet. */
async function episodesOf(folder: DialogFolder): Promise<Array<{ dialog: Dialog; title: string }>> {
  const all = await listFolders(folder.userId)
  const homes = all
    .filter((item) => isStoryFolder(item) && item.parentId === folder.id)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const out: Array<{ dialog: Dialog; title: string }> = []
  for (const home of homes) {
    const snap = await adminDb().collection('dialogs').where('folderId', '==', home.id).get()
    for (const doc of snap.docs) {
      const dialog = { id: doc.id, ...(doc.data() as Omit<Dialog, 'id'>) } as Dialog
      // Leere Entwürfe zählen nicht als Folge.
      const lines = (dialog.sections ?? []).reduce((n, section) => n + (section.lines?.length ?? 0), 0)
      if (!lines) continue
      out.push({ dialog, title: dialog.title || home.name })
    }
  }
  return out
}

async function readBible(folder: DialogFolder): Promise<BibleDoc | null> {
  const snap = await bibles().doc(folder.id).get()
  if (!snap.exists) return null
  const data = snap.data() as BibleDoc
  return data.userId === folder.userId ? data : null
}

async function ownedSeriesFolder(folderId: string, userId: string): Promise<DialogFolder> {
  const folder = await getFolder(folderId)
  if (!folder || folder.userId !== userId || isStoryFolder(folder)) throw new Error('Diese Serie wurde nicht gefunden.')
  return folder
}

async function toBible(folder: DialogFolder, doc: BibleDoc | null, currentId?: string): Promise<SeriesBible> {
  const episodes: SeriesEpisode[] = (await episodesOf(folder)).map(({ dialog, title }) => ({
    dialogId: dialog.id,
    title,
    ...(dialog.id === currentId ? { current: true } : {}),
  }))
  return {
    folderId: folder.id,
    name: folder.name,
    text: doc?.text ?? '',
    updatedAt: doc?.updatedAt ?? '',
    ...(doc?.previousText ? { previousText: doc.previousText } : {}),
    episodes,
  }
}

/** Bibel zu einer Folge oder zu einem Serien-Ordner. null, wenn die Folge in keiner Serie liegt. */
export async function getSeriesBible(
  userId: string,
  input: { dialogId?: string; folderId?: string },
): Promise<SeriesBible | null> {
  if (input.folderId) {
    const folder = await ownedSeriesFolder(input.folderId, userId)
    return toBible(folder, await readBible(folder))
  }
  if (!input.dialogId) return null
  const dialog = await getDialog(input.dialogId, userId)
  if (!dialog || dialog.userId !== userId) return null
  const folder = await seriesFolderOfDialog(dialog)
  if (!folder) return null
  return toBible(folder, await readBible(folder), dialog.id)
}

export async function saveSeriesBible(userId: string, folderId: string, text: string): Promise<SeriesBible> {
  const folder = await ownedSeriesFolder(folderId, userId)
  const clean = text.replace(/\r\n/g, '\n').slice(0, SERIES_BIBLE_MAX)
  const old = await readBible(folder)
  const doc: BibleDoc = {
    userId,
    text: clean,
    updatedAt: new Date().toISOString(),
    ...(old?.text && old.text !== clean ? { previousText: old.text } : old?.previousText ? { previousText: old.previousText } : {}),
  }
  await bibles().doc(folder.id).set(doc)
  return toBible(folder, doc)
}

/** Eine Folge als Text für die Regie: Szenen, Sprecher, Geschichte (Ausgangssprache). */
export function episodeScript(dialog: Dialog, withTarget = false): string {
  const out: string[] = []
  for (const section of dialog.sections ?? []) {
    out.push(`## ${section.title || 'Szene'}`)
    for (const line of section.lines ?? []) {
      if (line.kind === 'action') continue
      const story = lineStoryText(line)
      if (!story) continue
      const flags = [lineIsThought(line) ? 'Gedanke' : '', line.onScreen ? 'Display' : ''].filter(Boolean)
      const target = withTarget ? lineTargetText(line, dialog.targetLanguage, dialog.sourceLanguage) : ''
      out.push(`${line.speaker || 'Erzähler'}${flags.length ? ` (${flags.join(', ')})` : ''}: ${story}${target && target !== story ? ` | ${target}` : ''}`)
    }
  }
  return out.join('\n')
}

/**
 * Für die Abnahme: Bibel und die anderen Folgen (nur die Geschichte, gekürzt).
 * Leer, wenn die Folge in keiner Serie liegt oder noch keine Bibel hat.
 */
export async function seriesContextFor(
  dialog: Dialog,
): Promise<{ bible: string; others: string; name: string; folderId: string; otherEpisodes: number } | null> {
  const folder = await seriesFolderOfDialog(dialog)
  if (!folder) return null
  const doc = await readBible(folder)
  const episodes = await episodesOf(folder)
  const others = episodes
    .filter((item) => item.dialog.id !== dialog.id)
    .map((item, index) => `# Folge ${index + 1}: ${item.title}\n${episodeScript(item.dialog).slice(0, 9_000)}`)
    .join('\n\n')
    .slice(0, 24_000)
  const otherEpisodes = episodes.filter((item) => item.dialog.id !== dialog.id).length
  return { bible: doc?.text.trim() ?? '', others, name: folder.name, folderId: folder.id, otherEpisodes }
}

const UPDATE_SYSTEM = `Du führst die Serienbibel einer Lern-Serie (Niveau A1–A2) nach. Eine neue Folge ist fertig.
Übernimm alles Neue, was in der Folge jetzt feststeht, in den Kanon («Was die Zuschauer schon wissen»): neue Fakten, Namen, Orte, Gegenstände, Sätze, auf die spätere Folgen bauen.
Hake erfüllte offene Fäden ab oder passe sie an. Weicht die Folge vom Folgenplan ab, passe den Plan der kommenden Folgen so an, dass die Geschichte spannend und widerspruchsfrei bleibt. Fertige Folgen änderst du nicht.
Lass alles andere, wie es ist: Aufbau, Überschriften, Stil, Auflösung. Erfinde nichts dazu, was die Folge nicht hergibt, ausser es ist nötig, um einen Widerspruch zu lösen; dann sag es in changes.
Schreib Schweizer Hochdeutsch (ss statt ß).
Antworte nur als JSON: {"text": "die ganze neue Bibel", "changes": ["kurz, was du geändert hast", "…"]}.`

export async function proposeSeriesBibleUpdate(userId: string, dialogId: string): Promise<{ proposal: SeriesBibleProposal }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog || dialog.userId !== userId) throw new Error('Die Folge wurde nicht gefunden.')
  const folder = await seriesFolderOfDialog(dialog)
  if (!folder) throw new Error('Diese Folge liegt in keinem Serien-Ordner.')
  const doc = await readBible(folder)
  const episodes = await episodesOf(folder)
  const index = episodes.findIndex((item) => item.dialog.id === dialog.id)
  const user = [
    `Serie: ${folder.name}`,
    `Bisherige Bibel:\n${doc?.text.trim() || '(noch leer: lege sie neu an, mit Figuren, Orten, Kanon, offenen Fäden und Folgenplan)'}`,
    `Alle Folgen: ${episodes.map((item, n) => `${n + 1}. ${item.title}`).join(' · ')}`,
    `Die neue Folge (Folge ${index >= 0 ? index + 1 : '?'}: ${dialog.title || ''}):\n${episodeScript(dialog).slice(0, 20_000)}`,
  ].join('\n\n')
  const { value } = await regieJsonWithModel<{ text?: unknown; changes?: unknown }>(UPDATE_SYSTEM, user, [], {
    temperature: 0.2,
    timeoutMs: TEXT_AI_TIMEOUT_MS,
    timeoutMessage: 'Die Regie hat zu lange an der Bibel geschrieben. Bitte noch einmal.',
  })
  const text = typeof value?.text === 'string' ? value.text.replace(/\r\n/g, '\n').trim().slice(0, SERIES_BIBLE_MAX) : ''
  if (!text) throw new Error('Die Regie hat keine neue Bibel geschrieben. Bitte noch einmal.')
  const changes = (Array.isArray(value?.changes) ? value.changes : [])
    .map((item) => (typeof item === 'string' ? item.replace(/\s+/g, ' ').trim().slice(0, 300) : ''))
    .filter(Boolean)
    .slice(0, 20)
  return { proposal: { text, changes } }
}

const DRAFT_SYSTEM = `Du bist Sara und schreibst mit einer Lehrperson die Serienbibel einer kurzen Lern-Serie (Bildergeschichten-Filme, Niveau A1–A2, je Folge etwa 5–8 Minuten, mit Cliffhanger).
Aus der Idee der Lehrperson machst du eine erste Bibel in Markdown mit diesen Abschnitten:
# <Titel der Serie>
## Worum es geht (3–5 Sätze, Ton, Altersgruppe der Figuren)
## Figuren (je Figur: Alter, Aussehen in einem Satz, Charakter, eine wiederkehrende Eigenheit, die man im Bild oder Satz erkennt)
## Orte (wenige, wiederkehrende Orte; einfach zu zeichnen)
## Das Geheimnis (die Auflösung, die die Zuschauer erst am Schluss erfahren)
## Was die Zuschauer schon wissen (Kanon; am Anfang leer)
## Offene Fäden
## Folgenplan (Folge 1 bis 3, je 2–3 Sätze mit Cliffhanger; so, dass man später weitere Folgen anhängen kann)
Regeln: logisch und widerspruchsfrei, sympathische Figuren mit Witz, wenig Orte und Figuren, kurze klare Sätze für Sprachlernende. Übernimm alles, was die Lehrperson vorgibt. Schweizer Hochdeutsch (ss statt ß).
Antworte nur als JSON: {"text": "die ganze Bibel"}.`

export async function draftSeriesBible(userId: string, folderId: string, idea: string, current?: string): Promise<{ text: string }> {
  const folder = await ownedSeriesFolder(folderId, userId)
  const doc = current?.trim() ? { text: current } : await readBible(folder)
  const user = [
    `Name der Serie: ${folder.name}`,
    `Idee der Lehrperson:\n${idea.trim().slice(0, 6_000)}`,
    doc?.text.trim() ? `Was schon in der Bibel steht (übernehmen und ergänzen):\n${doc.text.trim().slice(0, 12_000)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  const { value } = await regieJsonWithModel<{ text?: unknown }>(DRAFT_SYSTEM, user, [], {
    temperature: 0.6,
    timeoutMs: TEXT_AI_TIMEOUT_MS,
    timeoutMessage: 'Sara hat zu lange geschrieben. Bitte noch einmal.',
  })
  const text = typeof value?.text === 'string' ? value.text.replace(/\r\n/g, '\n').trim().slice(0, SERIES_BIBLE_MAX) : ''
  if (!text) throw new Error('Sara hat keine Bibel geschrieben. Bitte noch einmal.')
  return { text }
}
