import type { DialogLine } from '../types'
import { isRtlLanguage } from '../types'
import { columnPhonetics, playWords } from '../../shared/word-glow'

type Props = {
  line: DialogLine
  targetLanguage?: string
  sourceLanguage?: string
  highlightIndex?: number | null
  showTarget?: boolean
  showGerman?: boolean
  speaker?: string
}

/** Lautschrift oben, deutsches Birkenbihl direkt darunter. Pro Wort aus der Wortliste. */
export function PlayWords({
  line,
  targetLanguage,
  sourceLanguage,
  highlightIndex,
  showTarget,
  showGerman,
  speaker,
}: Props) {
  const words = playWords(line.birkenbihl)
  const phonetics = columnPhonetics(line.birkenbihl)
  const targetRtl = targetLanguage ? isRtlLanguage(targetLanguage) : false
  const german = (line.nativeText || '').trim()
  const target = (line.text || '').trim()

  return (
    <div className="play-line">
      {speaker ? <p className="play-speaker">{speaker}</p> : null}
      {words.length ? (
        <div className={`play-words ${targetRtl ? 'play-words--rtl' : ''}`} dir={targetRtl ? 'rtl' : 'ltr'}>
          {words.map((word, index) => (
            <span key={index} className={`play-word ${highlightIndex === index ? 'play-word--lit' : ''}`}>
              <span className="play-word-phonetic" lang="de" dir="ltr">
                {phonetics[index] || '·'}
              </span>
              <span className="play-word-de" lang={sourceLanguage || 'de'} dir="ltr">
                {word.translation?.trim() || '·'}
              </span>
            </span>
          ))}
        </div>
      ) : (
        <p className="play-script-small">{target || german}</p>
      )}
      {showTarget && target ? (
        <p className="play-script-small" dir={targetRtl ? 'rtl' : undefined} lang={targetLanguage}>
          {target}
        </p>
      ) : null}
      {showGerman && german ? (
        <p className="play-script-small" lang={sourceLanguage || 'de'}>
          {german}
        </p>
      ) : null}
    </div>
  )
}
