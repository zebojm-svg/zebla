import { lineSpeechText } from './line-speech.js'
import type { Dialog, DialogLine } from './types.js'

/** Unter dieser Zeichen-pro-Sekunde klingt eine Zeile zu lang. */
export const PACE_FLOOR = 5

export function speechCharCount(text: string): number {
  return [...text.trim()].length
}

export function charsPerSecond(chars: number, seconds: number): number {
  if (!Number.isFinite(seconds) || seconds <= 0 || chars <= 0) return 0
  return chars / seconds
}

/** Median erst ab drei Zeilen. Eine einzelne Ausreisser-Zeile zieht ihn nicht herunter. */
export function paceMedian(samples: number[]): number | null {
  const nums = samples.filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b)
  if (nums.length < 3) return null
  const mid = Math.floor(nums.length / 2)
  return nums.length % 2 ? nums[mid]! : (nums[mid - 1]! + nums[mid]!) / 2
}

/** Zu langsam: unter 0,6 mal dem Median dieser Sprache, oder unter 5 Zeichen pro Sekunde. */
export function paceTooSlow(perSecond: number, median: number | null): boolean {
  if (!Number.isFinite(perSecond) || perSecond <= 0) return true
  if (perSecond < PACE_FLOOR) return true
  if (median != null && median > 0 && perSecond < 0.6 * median) return true
  return false
}

export function lineOrdinal(dialog: Dialog, lineId: string): number {
  let n = 0
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      n += 1
      if (line.id === lineId) return n
    }
  }
  return 0
}

export function paceHint(ordinal: number): string {
  return `Zeile ${ordinal} klingt zu lang`
}

/** Zeichen pro Sekunde der anderen Zeilen. Langsame Zeilen zählen nicht in den Median. */
export function paceSamples(dialog: Dialog, exceptLineId?: string): number[] {
  const samples: number[] = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (exceptLineId && line.id === exceptLineId) continue
      if (line.audioPace === 'slow') continue
      const seconds = line.audioDurationSec
      if (!seconds || seconds <= 0) continue
      const chars = speechCharCount(lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage))
      const pace = charsPerSecond(chars, seconds)
      if (pace > 0) samples.push(pace)
    }
  }
  return samples
}

export function slowPaceHints(dialog: Dialog): string[] {
  const hints: string[] = []
  let n = 0
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      n += 1
      if (line.audioPace === 'slow') hints.push(paceHint(n))
    }
  }
  return hints
}

export function firstSpokenLine(dialog: Dialog): DialogLine | undefined {
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (line.kind === 'action') continue
      return line
    }
  }
  return undefined
}
