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

/** Gewicht aus der Lautschrift dieses einen Wortes. Satzzeichen halten kurz an. */
export function wordWeight(word: { romanization?: string; text?: string }): number {
  const text = word.text?.trim() ?? ''
  // Ohne Lautschrift: Bei lateinischer Schrift zählt das Wort selbst.
  const phonetic = word.romanization?.trim() || (/[a-zà-ÿ]/i.test(text) ? text : '')
  let syllables = 1
  if (phonetic) {
    const vowels = phonetic.match(/[aeiouyäöüáéíóúàèìòùâêîôûœ]+/gi)
    syllables = vowels?.length || Math.max(1, [...phonetic.replace(/\s/g, '')].length)
  }
  const mark = word.text?.trim() ?? ''
  if (/[.!?…]$/.test(mark)) return syllables + 2
  if (/[,;:]$/.test(mark)) return syllables + 1
  return syllables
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

/** Welches Wort gerade gesprochen wird. Stille am Anfang und Ende zählt nicht mit. */
export function glowIndexAt(weights: number[], timeSec: number, durationSec: number): number {
  if (!weights.length) return 0
  if (!Number.isFinite(durationSec) || durationSec <= 0) return 0
  const edge = Math.min(0.15, durationSec * 0.08)
  const span = Math.max(0.3, durationSec - edge * 2)
  const total = weights.reduce((sum, n) => sum + Math.max(1, n), 0)
  const time = Math.min(Math.max(timeSec - edge, 0), span - 0.0001)
  let cursor = 0
  for (let i = 0; i < weights.length; i++) {
    const slice = (Math.max(1, weights[i]!) / total) * span
    if (time < cursor + slice || i === weights.length - 1) return i
    cursor += slice
  }
  return weights.length - 1
}

/**
 * Mund auf während eines Wortes, kurz zu zwischen den Wörtern und bei einem Satzzeichen.
 * Gespeicherte Wortzeiten, sonst dieselbe Silben-Schätzung wie das Mitleuchten.
 */
export function mouthOpenAt(
  timeSec: number,
  durationSec: number,
  words: Array<Pick<BirkenbihlWord, 'text' | 'romanization'> & { translation?: string }> | undefined,
  wordTimes?: number[],
): boolean {
  const list = playWords(words?.map((word) => ({ ...word, translation: word.translation ?? '' })))
  if (!list.length || !Number.isFinite(timeSec) || !Number.isFinite(durationSec) || durationSec <= 0) {
    return false
  }
  const phonetics = columnPhonetics(list)
  const weighted = list.map((word, index) => ({
    text: word.text,
    romanization: phonetics[index] || word.romanization,
  }))
  const spans =
    wordTimes && wordTimes.length === list.length
      ? wordTimes.map((start, index) => ({
          start: start ?? 0,
          end: wordTimes[index + 1] ?? durationSec,
        }))
      : syllableSpans(wordWeights(weighted), durationSec)
  for (let i = 0; i < spans.length; i++) {
    const start = spans[i]!.start
    const end = Math.max(start, spans[i]!.end)
    if (timeSec < start || timeSec >= end) continue
    const text = weighted[i]?.text?.trim() ?? ''
    const mark = /[.!?…,;:]$/.test(text)
    const room = end - start
    const tail = Math.min(mark ? 0.22 : 0.08, room * 0.35)
    if (tail > 0 && timeSec >= end - tail) return false
    // Im Wort im Silbentakt auf und zu, sonst bleibt der Mund bei genauen Wortzeiten fast immer offen.
    const phase = (timeSec - start) % MOUTH_CYCLE_SEC
    return phase < MOUTH_CYCLE_SEC * 0.6
  }
  return false
}

/** Etwa vier Mundbewegungen pro Sekunde, wie eine Silbe. */
const MOUTH_CYCLE_SEC = 0.24

function syllableSpans(weights: number[], durationSec: number): Array<{ start: number; end: number }> {
  const edge = Math.min(0.15, durationSec * 0.08)
  const span = Math.max(0.3, durationSec - edge * 2)
  const total = weights.reduce((sum, n) => sum + Math.max(1, n), 0) || 1
  let cursor = edge
  return weights.map((weight) => {
    const slice = (Math.max(1, weight) / total) * span
    const start = cursor
    cursor += slice
    return { start, end: cursor }
  })
}

/** Wort aus gespeicherten Startzeiten (Sekunden). */
export function glowIndexFromTimes(starts: number[], timeSec: number): number {
  if (!starts.length) return 0
  let index = 0
  for (let i = 0; i < starts.length; i++) {
    if (timeSec + 0.02 >= (starts[i] ?? 0)) index = i
  }
  return index
}

/** Startzeit je Wort aus den Zeichenzeiten von ElevenLabs. */
export function wordStartsFromAlignment(text: string, characters: string[], starts: number[]): number[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  const joined = characters.join('')
  const times: number[] = []
  let cursor = 0
  for (const word of words) {
    const at = joined.indexOf(word, cursor)
    if (at < 0) {
      times.push(times.length ? times[times.length - 1]! : 0)
      continue
    }
    times.push(starts[at] ?? 0)
    cursor = at + word.length
  }
  return times
}

/**
 * Gespeicherte Wortzeiten zählen manchmal ein frei stehendes Satzzeichen mit
 * («salle 14 ?» → 9 Zeiten für 8 Wörter). Solche Zeiten fallen weg, wenn es dann aufgeht.
 */
export function alignWordStarts(
  text: string,
  starts: number[] | undefined,
  wordCount: number,
  words?: Array<{ text?: string }>,
): number[] | null {
  if (!starts?.length || wordCount <= 0) return null
  if (starts.length === wordCount) return starts
  const tokens = text.trim().split(/\s+/).filter(Boolean)
  if (tokens.length !== starts.length) return null
  const norm = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  if (words && words.length === wordCount) {
    // Wort für Wort dem Satz zuordnen: jedes Wort nimmt die Zeit des nächsten gleichen Stücks.
    const out: number[] = []
    let j = 0
    for (const word of words) {
      const want = norm(word.text ?? '')
      while (j < tokens.length && norm(tokens[j]!) !== want) j++
      if (j >= tokens.length) break
      out.push(starts[j]!)
      j++
    }
    if (out.length === wordCount) return out
  }
  const kept = starts.filter((_, i) => /[\p{L}\p{N}]/u.test(tokens[i] ?? ''))
  return kept.length === wordCount ? kept : null
}

/**
 * Wie weit der Balken über jedes Wort gestrichen ist (0 bis 1), für die Zeit t.
 * Mit Startzeiten: jedes Wort füllt sich bis zum Start des nächsten, so schnell, wie es gesprochen wird.
 * Ohne: nach Länge der Wörter über die ganze Aufnahme verteilt.
 */
export function karaokeFills(
  t: number,
  duration: number,
  wordCount: number,
  starts: number[] | null,
  weights: number[],
): number[] {
  const out = new Array<number>(wordCount).fill(0)
  if (wordCount <= 0 || !(duration > 0)) return out
  const tail = Math.min(0.25, duration * 0.08)
  const end = Math.max(0.1, duration - tail)
  let bounds: number[]
  if (starts && starts.length === wordCount) {
    bounds = [...starts, end]
  } else {
    const edge = Math.min(0.15, duration * 0.08)
    const span = Math.max(0.1, end - edge)
    const total = weights.reduce((sum, n) => sum + Math.max(1, n), 0) || wordCount
    bounds = [edge]
    for (let i = 0; i < wordCount; i++) bounds.push(bounds[i]! + (Math.max(1, weights[i] ?? 1) / total) * span)
  }
  for (let i = 0; i < wordCount; i++) {
    const a = bounds[i]!
    const b = Math.max(a + 0.05, bounds[i + 1] ?? end)
    out[i] = t <= a ? 0 : t >= b ? 1 : (t - a) / (b - a)
  }
  return out
}
