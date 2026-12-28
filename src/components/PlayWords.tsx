import { useEffect, useRef } from 'react'
import type { DialogLine } from '../types'
import { isRtlLanguage, needsRomanization } from '../types'
import { alignWordStarts, columnPhonetics, karaokeFills, playWords, wordWeights } from '../../shared/word-glow'
import { speechClock } from '../story/speechClock'

type Props = {
  line: DialogLine
  targetLanguage?: string
  sourceLanguage?: string
  highlightIndex?: number | null
  showTarget?: boolean
  showGerman?: boolean
  speaker?: string
  /** Gelber Balken, der im Takt der Aufnahme über die Wörter streicht (statt Wort für Wort aufleuchten). */
  karaoke?: boolean
  /** Lautschrift unter der fremden Schrift zeigen (nur Sprachen in anderer Schrift). */
  showRomanization?: boolean
}

/**
 * Pro Wort eine Spalte: oben das Wort, darunter Deutsch (Birkenbihl).
 * Fremde Schrift (Russisch, Persisch, Koreanisch …): Wort gross, Lautschrift klein dazwischen;
 * Rechts-nach-links-Sprachen laufen von rechts nach links.
 */
export function PlayWords({
  line,
  targetLanguage,
  sourceLanguage,
  highlightIndex,
  showTarget,
  showGerman,
  speaker,
  karaoke,
  showRomanization = true,
}: Props) {
  const words = playWords(line.birkenbihl)
  const phonetics = columnPhonetics(line.birkenbihl)
  const wordRefs = useRef<Array<HTMLSpanElement | null>>([])
  const wordCount = words.length
  const lineText = line.text || ''
  const wordTimes = line.wordTimes
  const birkenbihl = line.birkenbihl

  useEffect(() => {
    const els = wordRefs.current
    const paint = (fills: number[]) => {
      for (let i = 0; i < wordCount; i++) {
        const el = els[i]
        if (!el) continue
        const v = (Math.round((fills[i] ?? 0) * 200) / 200).toString()
        if (el.style.getPropertyValue('--k') !== v) el.style.setProperty('--k', v)
      }
    }
    if (!karaoke || !wordCount) {
      paint([])
      return
    }
    const starts = alignWordStarts(lineText, wordTimes, wordCount, playWords(birkenbihl))
    const visible = playWords(birkenbihl)
    const weights = wordWeights(visible.map((word, index) => ({ ...word, romanization: columnPhonetics(birkenbihl)[index] || word.romanization })))
    let raf = 0
    let done = false
    const tick = () => {
      const clock = speechClock()
      if (clock && clock.lineId === line.id) {
        const fills = karaokeFills(clock.now(), clock.duration(), wordCount, starts, weights)
        paint(fills)
        done = fills[wordCount - 1] === 1
      } else if (done) {
        paint(new Array<number>(wordCount).fill(1))
      }
      raf = window.requestAnimationFrame(tick)
    }
    raf = window.requestAnimationFrame(tick)
    return () => {
      window.cancelAnimationFrame(raf)
      paint([])
    }
  }, [karaoke, wordCount, lineText, wordTimes, birkenbihl, line.id])
  const latinScript = targetLanguage ? !needsRomanization(targetLanguage) : false
  const targetRtl = targetLanguage ? isRtlLanguage(targetLanguage) : false
  const german = (line.nativeText || '').trim()
  const target = (line.text || '').trim()
  /** Fremde Schrift steht schon Wort für Wort oben: der ganze Satz wäre doppelt. */
  const scriptInWords = !latinScript && words.length > 0
  const showScript = showTarget !== false

  return (
    <div className="play-line">
      {speaker ? <p className="play-speaker">{speaker}</p> : null}
      {words.length ? (
        <div
          className={`play-words${karaoke ? ' play-words--karaoke' : ''}${scriptInWords ? ' play-words--script' : ''}`}
          dir={scriptInWords && targetRtl ? 'rtl' : 'ltr'}
        >
          {words.map((word, index) => (
            <span
              key={index}
              ref={(el) => {
                wordRefs.current[index] = el
              }}
              className={`play-word ${!karaoke && highlightIndex === index ? 'play-word--lit' : ''}`}
            >
              {latinScript ? (
                <span className="play-word-phonetic" lang={targetLanguage} dir="ltr">
                  {word.text?.trim() || ''}
                </span>
              ) : (
                <>
                  {showScript ? (
                    <span className="play-word-script" lang={targetLanguage} dir={targetRtl ? 'rtl' : 'ltr'}>
                      {word.text?.trim() || ''}
                    </span>
                  ) : null}
                  {showRomanization || !showScript ? (
                    <span className="play-word-phonetic play-word-phonetic--small" dir="ltr">
                      {phonetics[index] || ''}
                    </span>
                  ) : null}
                </>
              )}
              <span
                className="play-word-de"
                lang={sourceLanguage || 'de'}
                dir={sourceLanguage && isRtlLanguage(sourceLanguage) ? 'rtl' : 'ltr'}
              >
                {word.translation?.trim() || ''}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <p className="play-script-small">{target || german}</p>
      )}
      {showTarget && target && !scriptInWords ? (
        <p className="play-script-small" dir={targetRtl ? 'rtl' : undefined} lang={targetLanguage}>
          {target}
        </p>
      ) : null}
      {showGerman && german ? (
        <p
          className="play-script-small"
          lang={sourceLanguage || 'de'}
          dir={sourceLanguage && isRtlLanguage(sourceLanguage) ? 'rtl' : undefined}
        >
          {german}
        </p>
      ) : null}
    </div>
  )
}
