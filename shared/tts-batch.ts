import type { Dialog, DialogLine } from './types.js'
import { inferDialogLineKind } from './types.js'
import { linePlaybackSpeech, lineSpeechText, speechTextDiffersFromLineText } from './line-speech.js'
import { lineBelongsToSpeaker } from './speakers.js'
import { chorusSpeakers, chorusTakesReady, spokenVoiceCount } from './chorus.js'

/** Höchstens so viele Zeilen pro Aufruf. Eine Zeile dauert etwa 8 Sekunden. */
export const TTS_ENSURE_BATCH = 3

/**
 * Ohne Lauf-Kennung: dieselbe Zeile nicht noch einmal sprechen,
 * wenn sie gerade erst neu gemacht wurde. Stoppt den alten Knopf,
 * der dieselben drei Zeilen immer wieder schickt.
 */
export const AUDIO_FORCE_REPEAT_MS = 90_000

export function audioBatchLimit(limit?: number): number {
  const n = limit == null ? TTS_ENSURE_BATCH : Math.floor(Number(limit))
  if (!Number.isFinite(n) || n < 1) return TTS_ENSURE_BATCH
  return Math.min(TTS_ENSURE_BATCH, n)
}

type AudioLine = Pick<
  DialogLine,
  'id' | 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage' | 'audioUrl' | 'chorusAudio'
>

/**
 * Welche Zeilen dieser Aufruf spricht.
 * Fertige Zeilen bleiben. Höchstens TTS_ENSURE_BATCH Stück.
 * Ein Chor zählt nach Stimmen, damit der Aufruf nicht zu lang wird.
 */
export function linesPendingAudio(
  lines: AudioLine[],
  opts: {
    targetLanguage?: string
    sourceLanguage?: string
    force?: boolean
    lineIds?: string[]
    limit?: number
    dialog?: Dialog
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
    const chorusOk =
      !opts.dialog ||
      chorusTakesReady(line, chorusSpeakers(opts.dialog, line as DialogLine))
    const kept =
      !opts.force &&
      Boolean(line.audioUrl) &&
      Boolean(ready) &&
      !speechTextDiffersFromLineText(line as DialogLine) &&
      chorusOk
    if (kept) {
      skipped++
      continue
    }
    pending.push(line)
  }
  const cap = audioBatchLimit(opts.limit)
  const batch: AudioLine[] = []
  let units = 0
  for (const line of pending) {
    const n = opts.dialog ? spokenVoiceCount(opts.dialog, line as DialogLine) : 1
    if (batch.length && units + n > cap) break
    batch.push(line)
    units += n
    if (units >= cap) break
  }
  return { pending, skipped, batch }
}

/** Obergrenze der Aufrufe eines Laufs: ein Paket pro 3 Zeilen, plus zwei Reserve. */
export function audioEnsureCallCap(lineCount: number): number {
  const n = Math.floor(Number(lineCount))
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.ceil(n / TTS_ENSURE_BATCH) + 2
}

export function audioStopMessage(open: number): string {
  const n = Math.max(0, Math.floor(Number(open)) || 0)
  const zeilen = n === 1 ? '1 Zeile' : `${n} Zeilen`
  return `Abgebrochen. Zu viele Versuche. ${zeilen} noch nicht neu.`
}

export function cleanAudioPassId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const id = value.trim()
  if (!/^[A-Za-z0-9-]{8,80}$/.test(id)) return undefined
  return id
}

/** true, wenn diese Zeile in diesem Lauf schon neu gesprochen wurde. */
export function lineFreshThisPass(
  line: { audioRegenPass?: string; audioRegenAt?: number },
  opts: { passId?: string; now?: number },
): boolean {
  if (opts.passId && line.audioRegenPass === opts.passId) return true
  if (opts.passId) return false
  if (line.audioRegenAt == null || opts.now == null) return false
  const age = opts.now - line.audioRegenAt
  return age >= 0 && age < AUDIO_FORCE_REPEAT_MS
}

/** Nächste Zeilen dieses Laufs. Erledigte kommen nicht wieder dran. */
export function nextAudioBatch(lineIds: string[], done: ReadonlySet<string>): string[] {
  const queue: string[] = []
  const seen = new Set<string>()
  for (const id of lineIds) {
    if (!id || done.has(id) || seen.has(id)) continue
    seen.add(id)
    queue.push(id)
  }
  return queue.slice(0, TTS_ENSURE_BATCH)
}

/** Sprachzeilen, optional nur eine Person. Handlung bleibt draussen. */
export function speechLineIds(
  dialog: {
    targetLanguage?: string
    sourceLanguage?: string
    sections: { lines: AudioLine[] }[]
  },
  speaker?: string,
): string[] {
  const ids: string[] = []
  for (const section of dialog.sections) {
    for (const line of section.lines) {
      if (inferDialogLineKind(line) === 'action') continue
      if (!lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()) continue
      if (speaker && !lineBelongsToSpeaker(line, speaker)) continue
      ids.push(line.id)
    }
  }
  return ids
}
