import { useContext, useEffect, useMemo, useRef, type ReactNode } from 'react'
import { bareWord } from '../../shared/practice'
import { playSpan, WordsContext, type WordInfo, type WordsApi } from './practiceWordsContext'

/** Stellt Lautschrift und Vorlesen für alle Wörter einer Übungsrunde bereit. */
export function PracticeWords({
  index,
  lang,
  showRoman,
  children,
}: {
  index: Map<string, WordInfo>
  lang?: string
  showRoman: boolean
  children: ReactNode
}) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const stopAt = useRef<number | null>(null)
  useEffect(
    () => () => {
      audio.current?.pause()
      if (stopAt.current) window.clearTimeout(stopAt.current)
    },
    [],
  )
  const value = useMemo<WordsApi>(() => {
    const browserSay = (word: string) => {
      if (!('speechSynthesis' in window)) return
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(word)
      if (lang) utter.lang = lang
      utter.rate = 0.85
      window.speechSynthesis.speak(utter)
    }
    return {
      showRoman,
      roman: (word) => index.get(bareWord(word))?.roman ?? '',
      say: (word) => {
        const info = index.get(bareWord(word))
        if (stopAt.current) window.clearTimeout(stopAt.current)
        audio.current?.pause()
        // Mit Wortzeiten: das Wort aus der echten Aufnahme, in der schönen Stimme. Sonst liest der Browser.
        if (info?.audioUrl && info.start !== undefined && info.end !== undefined && info.end > info.start) {
          if (!audio.current) audio.current = new Audio()
          stopAt.current = playSpan(audio.current, info.audioUrl, info.start, info.end, () => browserSay(word))
          return
        }
        browserSay(word)
      },
    }
  }, [index, lang, showRoman])
  return <WordsContext.Provider value={value}>{children}</WordsContext.Provider>
}

/** Ein Wort mit Lautschrift darunter. */
export function WordFace({ word }: { word: string }) {
  const { roman, showRoman } = useContext(WordsContext)
  const sound = showRoman ? roman(word) : ''
  return (
    <span className="practice-word">
      <span dir="auto">{word}</span>
      {sound ? <small className="practice-roman">{sound}</small> : null}
    </span>
  )
}

/** Ein Satz, in dem man jedes Wort antippen und hören kann. */
export function SayLine({ text, className }: { text: string; className?: string }) {
  const { say } = useContext(WordsContext)
  const words = text.split(/\s+/).filter(Boolean)
  return (
    <span className={`practice-say-line${className ? ` ${className}` : ''}`} dir="auto">
      {words.map((word, index) => (
        <button key={`${word}-${index}`} type="button" className="practice-say" onClick={() => say(word)} title="Anhören">
          <WordFace word={word} />
        </button>
      ))}
    </span>
  )
}

