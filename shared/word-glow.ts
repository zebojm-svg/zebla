import type { BirkenbihlWord } from './types.js'

/** Dieselben Wörter wie auf der Folie. Leerzeilen fallen weg, die Reihenfolge bleibt. */
export function playWords(words: Array<Pick<BirkenbihlWord, 'text' | 'translation' | 'romanization'>> | undefined) {
  return (words ?? []).filter(
    (word) => word.text?.trim() || word.translation?.trim() || word.romanization?.trim(),
  )
}

const ORIGINAL_SCRIPT = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u0590-\u05FF]/

/** Lateinische Lautschrift. Originalschrift (Dari, Arabisch, Hebräisch) zählt nicht. */
export function isPhoneticScript(value: string): boolean {
  const text = value.trim()
  if (!text || ORIGINAL_SCRIPT.test(text)) return false
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(text)
}

/**
 * Oben in der Wortspalte steht die Lautschrift, nie die Originalschrift.
 * Hat jedes Wort seine eigene, bleibt sie. Liegt die ganze Zeile in einem Feld
 * und die Wortzahl stimmt, wird sie 1:1 verteilt. Sonst bleibt die Spalte leer.
 */
export function columnPhonetics(
  words: Array<Pick<BirkenbihlWord, 'text' | 'translation' | 'romanization'>> | undefined,
): string[] {
  const list = playWords(words)
  const own = list.map((word) => {
    const roman = word.romanization?.trim() ?? ''
    return isPhoneticScript(roman) ? roman : ''
  })
  if (!list.length || own.every(Boolean)) return own
  const tokens = own
    .filter(Boolean)
    .join(' ')
    .split(/\s+/)
    .filter(Boolean)
  if (tokens.length === list.length && tokens.every((token) => isPhoneticScript(token))) return tokens
  return own
}

export type PhoneticRow = {
  id?: string
  romanization?: string[] | string
  words?: Array<{ romanization?: string }>
}

/** Eine KI-Zeile auf genau so viele Lautschrift-Wörter bringen. */
export function phoneticListFromRow(row: PhoneticRow | undefined, wordCount: number): string[] | null {
  if (!row || wordCount < 1) return null
  let tokens: string[] = []
  if (Array.isArray(row.romanization)) {
    tokens = row.romanization.map((item) => String(item ?? '').trim()).filter(Boolean)
  } else if (typeof row.romanization === 'string') {
    tokens = row.romanization.trim().split(/\s+/).filter(Boolean)
  } else if (row.words?.length) {
    tokens = row.words.map((word) => (word.romanization || '').trim()).filter(Boolean)
  }
  if (tokens.length === 1 && wordCount > 1) {
    const split = tokens[0]!.split(/\s+/).filter(Boolean)
    if (split.length === wordCount) tokens = split
  }
  if (tokens.length !== wordCount) return null
  if (tokens.some((token) => !isPhoneticScript(token))) return null
  return tokens
}

/** Lautschrift an die Wörter schreiben. Eine schon passende Einzel-Lautschrift bleibt. */
export function applyPhoneticRows<T extends { id: string; birkenbihl?: BirkenbihlWord[] }>(
  lines: T[],
  rows: PhoneticRow[],
): { lines: T[]; filled: number } {
  const used = new Set<number>()
  const rowFor = (id: string): PhoneticRow | undefined => {
    const byId = rows.findIndex((row) => row.id === id)
    if (byId >= 0 && !used.has(byId)) {
      used.add(byId)
      return rows[byId]
    }
    const next = rows.findIndex((_, index) => !used.has(index))
    if (next < 0) return undefined
    used.add(next)
    return rows[next]
  }
  let filled = 0
  const next = lines.map((line) => {
    const visible = playWords(line.birkenbihl)
    if (!visible.length || !line.birkenbihl || !lineNeedsWordPhonetic(line.birkenbihl)) return line
    const tokens = phoneticListFromRow(rowFor(line.id), visible.length)
    if (!tokens) return line
    let index = 0
    let changed = false
    const birkenbihl = line.birkenbihl.map((word) => {
      const shown = Boolean(word.text?.trim() || word.translation?.trim() || word.romanization?.trim())
      if (!shown) return word
      const phonetic = tokens[index++] || ''
      const current = (word.romanization || '').trim()
      if (!phonetic || current === phonetic) return word
      const parts = current.split(/\s+/).filter(Boolean)
      if (parts.length === 1 && isPhoneticScript(current)) return word
      changed = true
      return { ...word, romanization: phonetic }
    })
    if (!changed) return line
    filled += 1
    return { ...line, birkenbihl }
  })
  return { lines: next, filled }
}

/** True, wenn eine Sprachzeile noch keine Lautschrift pro Wort hat. */
export function lineNeedsWordPhonetic(
  words: Array<Pick<BirkenbihlWord, 'text' | 'translation' | 'romanization'>> | undefined,
): boolean {
  const list = playWords(words)
  if (!list.length) return false
  const phonetics = columnPhonetics(words)
  return phonetics.length !== list.length || phonetics.some((item) => !item)
}

/** Gewicht aus der Lautschrift dieses einen Wortes. Kein ganzer Satz. */
export function wordWeight(word: Pick<BirkenbihlWord, 'romanization'>): number {
  const phonetic = word.romanization?.trim() ?? ''
  if (!phonetic) return 1
  const vowels = phonetic.match(/[aeiouyäöüáéíóúàèìòùâêîôûœ]+/gi)
  if (vowels?.length) return vowels.length
  return Math.max(1, [...phonetic.replace(/\s/g, '')].length)
}

export function wordWeights(words: Array<Pick<BirkenbihlWord, 'romanization'>>): number[] {
  return words.map((word) => wordWeight(word))
}

/**
 * Der Ton dieser Zeile ist noch nicht zu Ende.
 * Ein frühes «ended» bei currentTime mitten in der Datei zählt nicht.
 */
export function toneStillPlaying(state: {
  started: boolean
  ended: boolean
  paused: boolean
  currentTime: number
  duration: number
}): boolean {
  if (!state.started) return true
  const dur = state.duration
  if (!Number.isFinite(dur) || dur <= 0) return !state.ended
  if (state.currentTime < dur - 0.25) return true
  return !state.ended && !state.paused
}

/** Welches Wort gerade gesprochen wird. Die Zeiten teilen die Datei nach dem Gewicht. */
export function glowIndexAt(weights: number[], timeSec: number, durationSec: number): number {
  if (!weights.length) return 0
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0
  const total = weights.reduce((sum, n) => sum + Math.max(1, n), 0)
  const time = Math.min(Math.max(timeSec, 0), durationSec - 0.0001)
  let cursor = 0
  for (let i = 0; i < weights.length; i++) {
    const slice = (Math.max(1, weights[i]!) / total) * durationSec
    if (time < cursor + slice || i === weights.length - 1) return i
    cursor += slice
  }
  return weights.length - 1
}
