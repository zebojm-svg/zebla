import type { DialogLine } from './types.js'
import { inferDialogLineKind } from './types.js'
import { linePlaybackSpeech, lineSpeechText, speechTextDiffersFromLineText } from './line-speech.js'

/** Höchstens so viele Zeilen pro Aufruf. Eine Zeile dauert etwa 8 Sekunden. */
export const TTS_ENSURE_BATCH = 3

export function audioBatchLimit(limit?: number): number {
  const n = limit == null ? TTS_ENSURE_BATCH : Math.floor(Number(limit))
  if (!Number.isFinite(n) || n < 1) return TTS_ENSURE_BATCH
  return Math.min(TTS_ENSURE_BATCH, n)
}

type AudioLine = Pick<
  DialogLine,
  'id' | 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage' | 'audioUrl'
>

/**
 * Welche Zeilen dieser Aufruf spricht.
 * Fertige Zeilen bleiben. Höchstens TTS_ENSURE_BATCH Stück.
 */
export function linesPendingAudio(
  lines: AudioLine[],
  opts: {
    targetLanguage?: string
    sourceLanguage?: string
    force?: boolean
    lineIds?: string[]
    limit?: number
  },
): { pending: AudioLine[]; skipped: number; batch: AudioLine[] } {
  const wanted = opts.lineIds?.filter(Boolean)
  const wantedSet = wanted?.length ? new Set(wanted) : null
  const pending: AudioLine[] = []
  let skipped = 0
  for (const line of lines) {
    if (wantedSet && !wantedSet.has(line.id)) continue
    if (inferDialogLineKind(line) === 'action') continue
    const speech = linePlaybackSpeech(line, opts.targetLanguage, opts.sourceLanguage).trim()
    if (!speech) continue
    const ready = lineSpeechText(line, opts.targetLanguage, opts.sourceLanguage).trim()
    const kept =
      !opts.force &&
      Boolean(line.audioUrl) &&
      Boolean(ready) &&
      !speechTextDiffersFromLineText(line as DialogLine)
    if (kept) {
      skipped++
      continue
    }
    pending.push(line)
  }
  return { pending, skipped, batch: pending.slice(0, audioBatchLimit(opts.limit)) }
}
