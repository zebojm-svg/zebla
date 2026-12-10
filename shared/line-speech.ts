import { inferDialogLineKind, type DialogLine } from './types.js'
import { lineTargetText, spokenLooksLikeSourceLanguage } from './film-dialog-native.js'

function normSpeech(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/**
 * Wie lange die Folie bleibt, wenn nichts gesprochen wird.
 * 0 heisst: die Stimme bestimmt die Dauer.
 */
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
