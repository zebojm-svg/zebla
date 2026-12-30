import { createContext, useContext } from 'react'
import { bareWord } from '../../shared/practice'
import { isPhoneticScript, playWords } from '../../shared/word-glow'
import type { DialogLine } from '../types'

/** Ein Wort der Zielsprache: Lautschrift und, wenn es Wortzeiten gibt, das Stück aus der Aufnahme. */
export type WordInfo = { roman: string; audioUrl?: string; start?: number; end?: number }

export type WordsApi = {
  roman: (word: string) => string
  say: (word: string) => void
  showRoman: boolean
}

export const WordsContext = createContext<WordsApi>({ roman: () => '', say: () => undefined, showRoman: false })

/** Zu jedem Wort der Folge: Lautschrift und wo es in der Aufnahme steht. Das erste Vorkommen gilt. */
export function buildWordIndex(sections: Array<{ lines: DialogLine[] }>): Map<string, WordInfo> {
  const out = new Map<string, WordInfo>()
  for (const section of sections ?? []) {
    for (const line of section.lines ?? []) {
      const words = playWords(line.birkenbihl)
      if (!words.length) continue
      const times = line.wordTimes && line.wordTimes.length === words.length ? line.wordTimes : undefined
      words.forEach((word, index) => {
        const roman = word.romanization?.trim() && isPhoneticScript(word.romanization) ? word.romanization.trim() : ''
        const start = times?.[index]
        const end = times ? (times[index + 1] ?? line.audioDurationSec ?? (start ?? 0) + 1) : undefined
        const audio = times && line.audioUrl ? { audioUrl: line.audioUrl, start, end } : {}
        const tokens = (word.text ?? '').split(/\s+/).filter((token) => bareWord(token))
        const romans = roman.split(/\s+/).filter(Boolean)
        // «de la» ist ein Birkenbihl-Wort: jedes Teilwort bekommt seine Lautschrift, wenn die Zahl passt.
        tokens.forEach((token, part) => {
          const key = bareWord(token)
          if (!key || out.has(key)) return
          const own = tokens.length === 1 ? roman : romans.length === tokens.length ? romans[part]! : ''
          out.set(key, { roman: own, ...audio })
        })
      })
    }
  }
  return out
}

export function useSay(): (word: string) => void {
  return useContext(WordsContext).say
}

/** Spielt ein Stück der Aufnahme ab und hält danach an. Gibt den Zeitgeber zurück. */
export function playSpan(el: HTMLAudioElement, url: string, start: number, end: number, onFail: () => void): number {
  if (el.src !== url) el.src = url
  const from = Math.max(0, start - 0.05)
  const go = () => {
    el.currentTime = from
    void el.play().catch(onFail)
  }
  if (el.readyState >= 1) go()
  else el.addEventListener('loadedmetadata', go, { once: true })
  return window.setTimeout(() => el.pause(), (end - from + 0.15) * 1000)
}
