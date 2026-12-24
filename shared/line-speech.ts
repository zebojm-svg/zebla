import { inferDialogLineKind, type DialogLine } from './types.js'
import {
  lineGermanText,
  lineTargetText,
  spokenLooksLikeSourceLanguage,
} from './film-dialog-native.js'

function normSpeech(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Wie lange die Folie bleibt, wenn nichts gesprochen wird.
 * 0 heisst: die Stimme bestimmt die Dauer.
 */
/**
 * Atempause nach einer gesprochenen Zeile. Lernende brauchen Zeit, den Satz zu verarbeiten:
 * dieselbe Person 0,5 s, Personenwechsel 0,9 s, langsamer abgespielt entsprechend länger.
 */
export function linePauseMs(
  line: { speaker?: string },
  next: { speaker?: string } | undefined,
  rate = 1,
): number {
  if (!next) return 0
  const same = (line.speaker ?? '').trim().toLowerCase() === (next.speaker ?? '').trim().toLowerCase()
  // Die Aufnahmen bringen schon 0,3–0,5 s Stille am Ende mit. Zusammen: etwa 0,8 s / 1,3 s,
  // damit Lernende den Satz verarbeiten können.
  const base = same ? 400 : 850
  return Math.round(base / Math.max(0.5, Math.min(1.5, rate)))
}

export function slideHoldMs(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  rate = 1,
  targetLanguage?: string,
  sourceLanguage?: string,
): number {
  if (lineSpeechText(line, targetLanguage, sourceLanguage).trim()) return 0
  const shown = (line.nativeText || line.text || '').trim()
  const chars = shown.replace(/\s/g, '').length
  if (!chars) return 1600
  return Math.min(12000, Math.max(1500, (chars / (9 * Math.max(rate, 0.4))) * 1000))
}

/**
 * Was Abspielen spricht: die fertige Zielsprache, sonst die Zielwörter aus Birkenbihl.
 * Deutsch ist keine Stimme.
 */
export function linePlaybackSpeech(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): string {
  const ready = lineSpeechText(line, targetLanguage, sourceLanguage).trim()
  if (ready) return ready
  if (inferDialogLineKind(line) === 'action') return ''
  const words = (line.birkenbihl ?? [])
    .map((word) => word.text.trim())
    .filter(Boolean)
    .join(' ')
  if (!words || spokenLooksLikeSourceLanguage(words, sourceLanguage, targetLanguage)) return ''
  return words
}

type SpeechLine = Pick<
  DialogLine,
  'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'
>

/**
 * Die ganze Geschichte hat noch keine Zielsprache.
 * Dann spricht Abspielen Deutsch, sonst nur die Zielsprache.
 */
export function storySpeaksGerman(
  lines: SpeechLine[],
  targetLanguage?: string,
  sourceLanguage?: string,
): boolean {
  let speech = 0
  for (const line of lines) {
    if (inferDialogLineKind(line) === 'action') continue
    speech += 1
    if (lineSpeechText(line, targetLanguage, sourceLanguage).trim()) return false
  }
  return speech > 0
}

/** Deutscher Satz fürs Abspielen. Handlung bleibt still. */
export function lineGermanPlayback(
  line: SpeechLine,
  targetLanguage?: string,
  sourceLanguage?: string,
): string {
  if (inferDialogLineKind(line) === 'action') return ''
  return lineGermanText(line, targetLanguage, sourceLanguage).trim()
}

/** Text für Sprachausgabe: nur Zielsprache, und erst nach «Zielsprache machen». */
export function lineSpeechText(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): string {
  if (inferDialogLineKind(line) === 'action') return ''
  const target = lineTargetText(line, targetLanguage, sourceLanguage)
  if (!target) return ''
  if (line.birkenbihl?.length) {
    const fromWords = line.birkenbihl
      .map((w) => w.text.trim())
      .filter(Boolean)
      .join(' ')
    if (fromWords) return fromWords
  }
  return target
}

/** Gespeichertes Audio passt nicht mehr zur angezeigten Zielsprache. */
export function speechTextDiffersFromLineText(line: DialogLine): boolean {
  if (!line.birkenbihl?.length) return false
  return normSpeech(lineSpeechText(line)) !== normSpeech(line.text)
}
