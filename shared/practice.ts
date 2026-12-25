import { lineStoryText, lineTargetText } from './film-dialog-native'
import type { DialogLine } from './types'

/** Eine Zeile, aus der sich üben lässt: mit Aufnahme und Text in der Zielsprache. */
export type PracticeLine = {
  id: string
  speaker: string
  target: string
  story: string
  audioUrl: string
}

export type PracticeTask =
  | { kind: 'who'; lineId: string; audioUrl: string; target: string; story: string; choices: string[]; answer: string }
  | { kind: 'puzzle'; lineId: string; audioUrl: string; story: string; words: string[]; answer: string[] }
  | { kind: 'gap'; lineId: string; audioUrl: string; story: string; before: string; after: string; choices: string[]; answer: string }

/** Was die Person bei einer Zeile schon kann. Bleibt nur im Browser. */
export type PracticeMark = { right: number; wrong: number; last: 'right' | 'wrong'; at: number }
export type PracticeProgress = Record<string, PracticeMark>

export const ROUND_SIZE = 10

const NARRATOR = /^(erzähler|erzählerin|narrator|display|handy)$/i
/** Mehrere sprechen zusammen: keine Antwort für «Wer hat's gesagt?». */
const CHORUS = /^(beide|alle|both|all|tous|les deux|ensemble)$|\s(und|and|et|&)\s|,/i

type PracticeDialog = {
  targetLanguage?: string
  sourceLanguage?: string
  sections: Array<{ lines: DialogLine[] }>
}

export function practiceLines(dialog: PracticeDialog): PracticeLine[] {
  const out: PracticeLine[] = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (line.kind === 'action' || !line.audioUrl) continue
      const target = lineTargetText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()
      if (!target) continue
      out.push({
        id: line.id,
        speaker: (line.speaker || '').trim(),
        target,
        story: lineStoryText(line).trim(),
        audioUrl: line.audioUrl,
      })
    }
  }
  return out
}

/** Satzzeichen weg, für den Vergleich von Wörtern. */
export function bareWord(word: string): string {
  return word
    .toLocaleLowerCase()
    .replace(/^[\s"'«»„“”‚‘’()[\]¿¡…,.:;!?،؛؟-]+|[\s"'«»„“”‚‘’()[\]¿¡…,.:;!?،؛؟-]+$/gu, '')
}

/** Wörter einer Zeile; ein allein stehendes Satzzeichen («?» im Französischen) bleibt beim Wort davor. */
function wordsOf(text: string): string[] {
  const out: string[] = []
  for (const token of text.split(/\s+/).filter(Boolean)) {
    if (!bareWord(token) && out.length) out[out.length - 1] = `${out[out.length - 1]} ${token}`
    else if (bareWord(token)) out.push(token)
  }
  return out
}

/** Namen: Wörter aus den Figurennamen und Wörter, die mitten im Satz gross geschrieben sind. */
function nameWords(lines: PracticeLine[]): Set<string> {
  const out = new Set<string>()
  for (const line of lines) for (const part of line.speaker.split(/\s+/)) if (bareWord(part)) out.add(bareWord(part))
  for (const line of lines) {
    const words = line.target.split(/\s+/)
    words.forEach((word, index) => {
      const prev = words[index - 1] ?? ''
      if (index > 0 && !/[.!?…:»"]$/.test(prev) && /^\p{Lu}/u.test(word)) out.add(bareWord(word))
    })
  }
  return out
}

/** Gleichmässig verteilter Zufall mit festem Startwert: eine Runde bleibt gleich, solange sie läuft. */
function random(seed: number): () => number {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

function shuffle<T>(items: T[], next: () => number): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(next() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

export function isMastered(mark: PracticeMark | undefined): boolean {
  return Boolean(mark && mark.last === 'right' && mark.right >= 2 && mark.right > mark.wrong)
}

/** Eine Runde: etwa zehn Aufgaben, gemischt. Was noch nicht sitzt, kommt zuerst dran. */
export function buildRound(dialog: PracticeDialog, progress: PracticeProgress, seed: number): PracticeTask[] {
  const next = random(seed)
  const lines = practiceLines(dialog)
  if (!lines.length) return []
  const speakers = [...new Set(lines.map((line) => line.speaker).filter((name) => name && !NARRATOR.test(name) && !CHORUS.test(name)))]
  const names = nameWords(lines)
  const allWords = [...new Set(lines.flatMap((line) => wordsOf(line.target).map(bareWord)))].filter((word) => word.length >= 3)

  // Nicht gekonnte zuerst, danach der Rest; innerhalb zufällig.
  const open = shuffle(lines.filter((line) => !isMastered(progress[line.id])), next)
  const known = shuffle(lines.filter((line) => isMastered(progress[line.id])), next)
  const order = [...open, ...known]

  const kinds: PracticeTask['kind'][] = ['who', 'puzzle', 'gap']
  const tasks: PracticeTask[] = []
  let turn = Math.floor(next() * kinds.length)
  for (const line of order) {
    if (tasks.length >= ROUND_SIZE) break
    for (let tries = 0; tries < kinds.length; tries += 1) {
      const kind = kinds[(turn + tries) % kinds.length]!
      const task = makeTask(kind, line, speakers, names, allWords, next)
      if (task) {
        tasks.push(task)
        turn += 1
        break
      }
    }
  }
  return tasks
}

function makeTask(
  kind: PracticeTask['kind'],
  line: PracticeLine,
  speakers: string[],
  names: Set<string>,
  allWords: string[],
  next: () => number,
): PracticeTask | null {
  const words = wordsOf(line.target)
  if (kind === 'who') {
    // Zu kurze Zeilen («Non.») könnte jeder gesagt haben.
    if (!speakers.includes(line.speaker) || speakers.length < 2 || words.length < 3) return null
    const others = shuffle(
      speakers.filter((name) => name !== line.speaker),
      next,
    ).slice(0, 2)
    return {
      kind,
      lineId: line.id,
      audioUrl: line.audioUrl,
      target: line.target,
      story: line.story,
      choices: shuffle([line.speaker, ...others], next),
      answer: line.speaker,
    }
  }
  if (kind === 'puzzle') {
    if (words.length < 3 || words.length > 9) return null
    let mixed = shuffle(words, next)
    for (let i = 0; i < 4 && mixed.join(' ') === words.join(' '); i += 1) mixed = shuffle(words, next)
    if (mixed.join(' ') === words.join(' ')) return null
    return { kind, lineId: line.id, audioUrl: line.audioUrl, story: line.story, words: mixed, answer: words }
  }
  // Lücke: das längste Wort, das kein Name ist.
  if (words.length < 3) return null
  const candidates = words
    .map((word, index) => ({ word, index, bare: bareWord(word) }))
    .filter((item) => item.bare.length >= 4 && !names.has(item.bare) && !/\d/.test(item.bare))
    .sort((a, b) => b.bare.length - a.bare.length)
  const pick = candidates[0]
  if (!pick) return null
  const lineWords = new Set(words.map(bareWord))
  const near = allWords
    .filter((word) => !lineWords.has(word) && !names.has(word) && Math.abs(word.length - pick.bare.length) <= 3)
  const wrong = shuffle(near, next).slice(0, 2)
  if (wrong.length < 2) return null
  // Satzzeichen am Wort bleiben stehen, nur das Wort selbst fehlt.
  const lead = pick.word.slice(0, pick.word.toLocaleLowerCase().indexOf(pick.bare))
  const tail = pick.word.slice(lead.length + pick.bare.length)
  const before = `${words.slice(0, pick.index).join(' ')} ${lead}`.trim()
  const after = `${tail} ${words.slice(pick.index + 1).join(' ')}`.trim()
  return {
    kind: 'gap',
    lineId: line.id,
    audioUrl: line.audioUrl,
    story: line.story,
    before,
    after,
    choices: shuffle([pick.bare, ...wrong], next),
    answer: pick.bare,
  }
}

export function markAnswer(progress: PracticeProgress, lineId: string, right: boolean): PracticeProgress {
  const old = progress[lineId] ?? { right: 0, wrong: 0, last: 'wrong' as const, at: 0 }
  return {
    ...progress,
    [lineId]: {
      right: old.right + (right ? 1 : 0),
      wrong: old.wrong + (right ? 0 : 1),
      last: right ? 'right' : 'wrong',
      at: Date.now(),
    },
  }
}
