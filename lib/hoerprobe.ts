import { REGIE_MODEL, chatJson, chatJsonWithImages } from './ai.js'
import { downloadLineAudio } from './audio-storage.js'
import { getDialog, updateDialog } from './firestore.js'
import { HOERPROBE_BATCH, langMatches, needsAudioCheck, type AudioCheck } from '../shared/hoerprobe.js'
import type { Dialog, DialogLine } from '../shared/types.js'

/** Schritt 1: nur hören. Den Soll-Text bekommt die KI nicht, sonst schreibt sie ihn einfach ab. */
const LISTEN = `You are a speech-to-text engine. The language of the recording is unknown: detect it from the sound only.
Transcribe exactly what is said, word by word, in the native script of the spoken language. Do not translate.
Give the language as an ISO-639-1 code (e.g. "fr", "ru", "ko", "fa", "de", "en").
If a word is clearly pronounced like another language (e.g. an English "No" inside French speech), describe it briefly in "odd".
Reply with JSON only: {"heard": "...", "language": "..", "odd": ""}`

/** Schritt 2: Gehörtes mit der Zeile vergleichen, ohne Ton. */
const COMPARE = `Du prüfst für ein Sprachlern-Programm, ob eine Aufnahme den richtigen Satz sagt. Eine Spracherkennung hat die Aufnahme abgeschrieben, ohne den Satz zu kennen. Sie macht dabei Schreibfehler.
Urteile deshalb nach dem KLANG, nicht nach der Schreibung:
- Passt: gleich klingende Wörter (salle/salles, Leyla/Layla/Leïla, «K.»/«ca», 14/quatorze, 7h40/sept heures quarante), Satzzeichen, Gross- und Kleinschreibung, Bindestriche, Namen, die ähnlich klingen.
- Passt nicht: ein Wort fehlt hörbar oder ein anderes, anders klingendes Wort wurde gesagt, eine andere Sprache, oder die Spracherkennung meldet eine fremde Aussprache.
Im Zweifel bei einem einzelnen Namen oder Buchstaben: passt.
Antworte nur mit JSON: {"passt": true, "problem": ""}
«problem» ist ein kurzer deutscher Satz, wenn es nicht passt, z. B. «"Quatorze" klingt englisch ausgesprochen.» oder «"À l'aide" fehlt.»`

type Heard = { heard?: string; language?: string; odd?: string }
type Compared = { passt?: boolean; problem?: string }

/** Eine Aufnahme anhören. Gibt null zurück, wenn die Prüfung selbst nicht geklappt hat (dann bleibt alles, wie es ist). */
export async function hearLine(audioBase64: string, expected: string, targetLanguage: string): Promise<AudioCheck | null> {
  const first = await hearOnce(audioBase64, expected, targetLanguage)
  if (!first || first.ok) return first
  // Verdacht: ein stärkeres Modell hört nochmals blind hin. Erst wenn auch dieses abweicht, gilt die Zeile als falsch.
  const second = await hearOnce(audioBase64, expected, targetLanguage, REGIE_MODEL)
  return second ?? first
}

async function hearOnce(
  audioBase64: string,
  expected: string,
  targetLanguage: string,
  model?: string,
): Promise<AudioCheck | null> {
  if (!audioBase64 || !expected.trim()) return null
  try {
    const raw = await chatJsonWithImages<Heard>(
      LISTEN,
      'Transcribe this recording.',
      [{ mimeType: 'audio/mpeg', data: audioBase64 }],
      { temperature: 0, timeoutMs: model ? 45_000 : 25_000, ...(model ? { model } : {}) },
    )
    const heard = String(raw.heard ?? '').trim()
    const lang = String(raw.language ?? '').trim()
    const odd = String(raw.odd ?? '').trim()
    const sameLang = langMatches(lang, targetLanguage)
    let ok = false
    let problem = ''
    if (!heard) {
      problem = 'In der Aufnahme ist nichts zu verstehen.'
    } else if (!sameLang) {
      problem = `Klingt nach der Sprache «${lang}», nicht «${targetLanguage}».`
    } else {
      const compared = await chatJson<Compared>(
        COMPARE,
        `Sprache: ${targetLanguage}\nSoll: ${expected.trim()}\nGehört: ${heard}${odd ? `\nAuffällige Aussprache laut Spracherkennung: ${odd}` : ''}`,
        { temperature: 0, timeoutMs: 20_000 },
      )
      ok = compared.passt === true
      problem = ok ? '' : String(compared.problem ?? '').trim() || 'Klingt nicht wie die Zeile.'
    }
    return { at: Date.now(), ok, heard: heard.slice(0, 400), lang, ...(problem ? { problem: problem.slice(0, 300) } : {}) }
  } catch (err) {
    console.error('Hörprobe hat nicht geklappt.', err)
    return null
  }
}

function lineTextForCheck(line: DialogLine): string {
  return (line.text ?? '').trim()
}

/**
 * Bestehende Aufnahmen prüfen, ein Stück nach dem anderen.
 * Ohne lineIds: die nächsten Zeilen, die noch keine aktuelle Hörprobe haben.
 */
export async function checkDialogAudio(
  dialogId: string,
  userId: string,
  lineIds?: string[],
): Promise<{ dialog: Dialog; checked: number; bad: number; left: number }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')
  const all = dialog.sections.flatMap((section) => section.lines)
  const wanted = lineIds?.length
    ? all.filter((line) => lineIds.includes(line.id) && line.audioUrl)
    : all.filter((line) => needsAudioCheck(line) && lineTextForCheck(line))
  const batch = wanted.slice(0, HOERPROBE_BATCH)
  const results = new Map<string, AudioCheck>()
  await Promise.all(
    batch.map(async (line) => {
      try {
        const buffer = await downloadLineAudio(dialog.id, line.id)
        const check = await hearLine(buffer.toString('base64'), lineTextForCheck(line), dialog.targetLanguage)
        if (check) results.set(line.id, check)
      } catch (err) {
        console.error('Aufnahme für die Hörprobe nicht gefunden.', err)
      }
    }),
  )
  // Frisch lesen und nur die Hörproben eintragen, damit nichts anderes überschrieben wird.
  const fresh = (await getDialog(dialogId, userId)) ?? dialog
  const sections = fresh.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      const check = results.get(line.id)
      return check ? { ...line, audioCheck: check } : line
    }),
  }))
  const saved = results.size ? await updateDialog(dialogId, userId, { sections }) : fresh
  const left = lineIds?.length ? 0 : Math.max(0, wanted.length - batch.length)
  const bad = [...results.values()].filter((check) => !check.ok).length
  return { dialog: saved ?? fresh, checked: results.size, bad, left }
}
