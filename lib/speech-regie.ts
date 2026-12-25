/**
 * Sprech-Regie: Eine KI liest die ganze Folge und legt für jede Zeile fest, wie sie klingt
 * («murmelt beiläufig», «aufgeregt»). Daraus werden Stimmeinstellungen; neu gesprochen
 * werden nur die Zeilen, deren Sprechweise sich ändert.
 */
import { regieJsonWithModel } from './ai.js'
import { getDialog, updateDialog } from './firestore.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { lineStoryText, lineTargetText } from '../shared/film-dialog-native.js'
import { lineSpeechDirection } from '../shared/line-direction.js'
import { lineIsThought } from '../shared/thought.js'
import {
  cleanDelivery,
  NEUTRAL_DELIVERY,
  sameDelivery,
  SPEECH_REGIE_RAPPEN,
  type SpeechDelivery,
  type SpeechRegieItem,
  type SpeechRegiePlan,
} from '../shared/speech-delivery.js'
import type { Dialog, DialogLine } from '../shared/types.js'


const SYSTEM = `Du bist die Sprech-Regie eines Hörspiels für Sprachlernende (Bilder mit Untertiteln, die Stimmen sprechen die Zielsprache).
Lies die ganze Folge im Zusammenhang und lege für jede Zeile fest, wie sie gesprochen wird.
- how: kurz und deutsch, wie eine Regieanweisung («murmelt beiläufig», «flüstert aufgeregt», «ruhig erzählend»).
- stability: 0.2 lebhaft und emotional … 0.9 ruhig und gleichmässig. Meist 0.4 bis 0.7.
- style: Ausdrucksstärke 0 … 0.8. Meist 0 bis 0.3; hoch nur, wenn die Szene es wirklich verlangt.
- cue: kurzer Erzählsatz in der Zielsprache, wie im Roman direkt nach der Zeile («dit-elle, très surprise»). Das Sprachmodell liest Gefühl vor allem aus diesem Zusammenhang, nicht aus den Reglern; der Satz wird nicht ausgesprochen. Bei ruhigen, neutralen Zeilen leer lassen.
- speed: 0.8 … 1.1. Für Lernende eher 0.9 bis 1.0.
Natürlich bleiben, nicht übertreiben. Gedanken sind meist leise und beiläufig, wie vor sich hin gesprochen, nicht schwer oder dramatisch, ausser die Lage ist es wirklich.
Der Erzähler spricht ruhig und klar. Achte darauf, was vorher passiert ist und wer mit wem spricht.
Antworte nur mit JSON: {"summary": "ein, zwei Sätze, was dir aufgefallen ist", "lines": [{"n": 1, "how": "...", "stability": 0.5, "style": 0.1, "speed": 0.95, "cue": ""}]}. Jede Zeile genau einmal, n wie angegeben.`

type Spoken = { line: DialogLine; scene: string }

function spokenLines(dialog: Dialog): Spoken[] {
  const out: Spoken[] = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (line.kind === 'action') continue
      if (!lineStoryText(line).trim()) continue
      out.push({ line, scene: section.title || '' })
    }
  }
  return out
}

/** So klingt die jetzige Aufnahme. Ohne Sprech-Regie wurde alles gleich (neutral) gesprochen. */
function currentDelivery(line: DialogLine): SpeechDelivery {
  return cleanDelivery(line.speechDelivery) ?? { ...NEUTRAL_DELIVERY, how: '' }
}

export async function planSpeechRegie(dialogId: string, userId: string, note: string): Promise<{ plan: SpeechRegiePlan }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const lines = spokenLines(dialog)
  if (!lines.length) throw new Error('Es gibt noch keine Zeilen zum Sprechen.')
  let scene = ''
  const rows: string[] = []
  lines.forEach(({ line, scene: title }, index) => {
    if (title !== scene) {
      scene = title
      rows.push(`## ${title || 'Szene'}`)
    }
    const target = lineTargetText(line, dialog.targetLanguage, dialog.sourceLanguage)
    const cue = lineSpeechDirection(line)
    rows.push(
      `${index + 1}. ${line.speaker || 'Erzähler'}${lineIsThought(line) ? ' (Gedanke)' : ''}: ${lineStoryText(line)}` +
        (target && target !== lineStoryText(line) ? ` | ${target}` : '') +
        (cue ? ` [Drehbuch: ${cue}]` : ''),
    )
  })
  const user = [
    `Titel: ${dialog.title || ''}`,
    rows.join('\n').slice(0, 24_000),
    note.trim() ? `Die Person sagt dazu: ${note.trim().slice(0, 1500)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  const { value } = await regieJsonWithModel<{ summary?: unknown; lines?: unknown }>(SYSTEM, user, [], {
    temperature: 0.3,
    timeoutMs: TEXT_AI_TIMEOUT_MS,
    timeoutMessage: 'Die Sprech-Regie hat zu lange überlegt. Bitte noch einmal.',
  })
  const answers = Array.isArray(value?.lines) ? (value.lines as Array<Record<string, unknown>>) : []
  const byIndex = new Map<number, SpeechDelivery>()
  for (const answer of answers) {
    const n = Math.floor(Number(answer?.n))
    const delivery = cleanDelivery(answer)
    if (n >= 1 && n <= lines.length && delivery) byIndex.set(n, delivery)
  }
  if (!byIndex.size) throw new Error('Die Sprech-Regie hat keine brauchbare Antwort gegeben. Bitte noch einmal.')
  const items: SpeechRegieItem[] = []
  lines.forEach(({ line }, index) => {
    const delivery = byIndex.get(index + 1)
    if (!delivery) return
    items.push({
      lineId: line.id,
      speaker: line.speaker || 'Erzähler',
      text: lineStoryText(line).slice(0, 140),
      thought: lineIsThought(line),
      delivery,
      changed: !line.audioUrl || !sameDelivery(currentDelivery(line), delivery),
    })
  })
  const summary = typeof value?.summary === 'string' ? value.summary.trim().slice(0, 600) : ''
  return { plan: { summary, items, planRappen: SPEECH_REGIE_RAPPEN } }
}

/** Speichert die Sprechweisen; gibt die Zeilen zurück, die neu gesprochen werden müssen. */
export async function applySpeechRegie(
  dialogId: string,
  userId: string,
  items: Array<{ lineId?: unknown; delivery?: unknown }>,
): Promise<{ dialog: Dialog; respeakIds: string[] }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const wanted = new Map<string, SpeechDelivery>()
  for (const item of items.slice(0, 400)) {
    const id = typeof item?.lineId === 'string' ? item.lineId : ''
    const delivery = cleanDelivery(item?.delivery)
    if (id && delivery) wanted.set(id, delivery)
  }
  const respeakIds: string[] = []
  const sections = dialog.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      const delivery = wanted.get(line.id)
      if (!delivery) return line
      if (!line.audioUrl || !sameDelivery(currentDelivery(line), delivery)) respeakIds.push(line.id)
      return { ...line, speechDelivery: delivery }
    }),
  }))
  const updated = await updateDialog(dialogId, userId, { sections })
  return { dialog: updated ?? { ...dialog, sections }, respeakIds }
}
