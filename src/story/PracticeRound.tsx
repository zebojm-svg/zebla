import { useEffect, useMemo, useRef, useState } from 'react'
import {
  bareWord,
  buildRound,
  isMastered,
  markAnswer,
  practiceLines,
  type PracticeProgress,
  type PracticeTask,
} from '../../shared/practice'
import type { DialogLine } from '../types'
import { isRtlLanguage } from '../../shared/types'
import { GameBar } from '../game/GameBar'
import { Mascot } from '../game/Mascot'
import { addAnswer, checkAchievements, finishRound, readGame, writeGame, type Achievement } from '../game/gameState'
import { playAchievement, playCombo, playFanfare, playRight, playWrong } from '../game/sounds'
import { PracticeWords, SayLine, WordFace } from './practiceWords'
import { CardFace } from '../components/CardFace'
import { buildWordIndex, useSay } from './practiceWordsContext'

type PracticeDialog = {
  targetLanguage?: string
  sourceLanguage?: string
  sections: Array<{ lines: DialogLine[] }>
}

type Props = {
  /** Schlüssel für den Fortschritt im Browser (Geschichte oder Freigabe-Link). */
  storeKey: string
  dialog: PracticeDialog
  /** Bild zur Zeile, wenn es Bilder gibt. */
  pictureFor?: (lineId: string) => string
  /** Bild einer Figur für «Wer hat's gesagt?». */
  faceFor?: (name: string) => string
  /** Ist das Bild eine Figurenkarte? Dann nur das grosse Gesicht links zeigen. */
  faceIsCard?: (name: string) => boolean
  /** Anteil der Kartenbreite für das Porträt, wenn die Karte anders aufgebaut ist. */
  faceShareFor?: (name: string) => number | undefined
}

const STORE = 'zebla-practice:'
const ROMAN_KEY = 'zebla-practice-roman'

function readRoman(): boolean {
  try {
    return localStorage.getItem(ROMAN_KEY) !== 'off'
  } catch {
    return true
  }
}

function readProgress(key: string): PracticeProgress {
  try {
    const raw = localStorage.getItem(STORE + key)
    return raw ? (JSON.parse(raw) as PracticeProgress) : {}
  } catch {
    return {}
  }
}

function saveProgress(key: string, progress: PracticeProgress) {
  try {
    localStorage.setItem(STORE + key, JSON.stringify(progress))
  } catch {
    /* Speicher voll oder gesperrt: dann eben ohne Fortschritt. */
  }
}

/** Hörknopf: spielt die Aufnahme der Zeile, auf Wunsch langsamer. */
function Listen({ url, autoPlay }: { url: string; autoPlay?: boolean }) {
  const audio = useRef<HTMLAudioElement | null>(null)
  const play = (rate: number) => {
    const el = audio.current
    if (!el) return
    el.pause()
    el.currentTime = 0
    el.playbackRate = rate
    void el.play().catch(() => undefined)
  }
  useEffect(() => {
    if (autoPlay) {
      const timer = window.setTimeout(() => play(1), 250)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [url, autoPlay])
  return (
    <div className="practice-listen">
      <audio ref={audio} src={url} preload="auto" />
      <button type="button" className="btn btn-primary" onClick={() => play(1)}>
        🔊 Anhören
      </button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => play(0.75)}>
        🐢 Langsam
      </button>
    </div>
  )
}

type Answer = { right: boolean } | null

function WhoTask({
  task,
  faceFor,
  faceIsCard,
  faceShareFor,
  onAnswer,
}: {
  task: Extract<PracticeTask, { kind: 'who' }>
  faceFor?: Props['faceFor']
  faceIsCard?: Props['faceIsCard']
  faceShareFor?: Props['faceShareFor']
  onAnswer: (right: boolean) => void
}) {
  const [picked, setPicked] = useState('')
  return (
    <>
      <p className="practice-question">Wer hat das gesagt?</p>
      <p className="practice-line">
        <SayLine text={task.target} />
      </p>
      <div className="practice-choices practice-choices--faces">
        {task.choices.map((name) => {
          const face = faceFor?.(name) ?? ''
          const state = picked ? (name === task.answer ? ' is-right' : name === picked ? ' is-wrong' : '') : ''
          return (
            <button
              key={name}
              type="button"
              className={`practice-choice${state}`}
              disabled={Boolean(picked)}
              onClick={() => {
                setPicked(name)
                onAnswer(name === task.answer)
              }}
            >
              {face ? faceIsCard?.(name) ? <CardFace url={face} shape="square" share={faceShareFor?.(name)} className="practice-face" /> : <img src={face} alt="" loading="lazy" /> : null}
              <span>{name}</span>
            </button>
          )
        })}
      </div>
    </>
  )
}

function PuzzleTask({ task, onAnswer }: { task: Extract<PracticeTask, { kind: 'puzzle' }>; onAnswer: (right: boolean) => void }) {
  const say = useSay()
  const [placed, setPlaced] = useState<number[]>([])
  const [checked, setChecked] = useState<boolean | null>(null)
  const left = task.words.map((word, index) => ({ word, index })).filter((item) => !placed.includes(item.index))
  const check = () => {
    const said = placed.map((index) => bareWord(task.words[index]!))
    const right = said.join(' ') === task.answer.map(bareWord).join(' ')
    setChecked(right)
    onAnswer(right)
  }
  return (
    <>
      <p className="practice-question">Bring die Wörter in die richtige Reihenfolge.</p>
      <div className={`practice-built${checked === true ? ' is-right' : checked === false ? ' is-wrong' : ''}`}>
        {placed.length ? (
          placed.map((index) => (
            <button
              key={index}
              type="button"
              className="practice-tile"
              disabled={checked !== null}
              onClick={() => setPlaced(placed.filter((item) => item !== index))}
            >
              <WordFace word={task.words[index]!} />
            </button>
          ))
        ) : (
          <span className="muted">Tippe die Wörter unten an.</span>
        )}
      </div>
      <div className="practice-tiles">
        {left.map((item) => (
          <button
            key={item.index}
            type="button"
            className="practice-tile"
            disabled={checked !== null}
            onClick={() => {
              say(item.word)
              setPlaced([...placed, item.index])
            }}
          >
            <WordFace word={item.word} />
          </button>
        ))}
      </div>
      {checked === null ? (
        <button type="button" className="btn btn-primary" disabled={left.length > 0} onClick={check}>
          Prüfen
        </button>
      ) : checked === false ? (
        <p className="practice-solution">
          Richtig wäre: <SayLine text={task.answer.join(' ')} />
        </p>
      ) : null}
    </>
  )
}

function GapTask({ task, onAnswer }: { task: Extract<PracticeTask, { kind: 'gap' }>; onAnswer: (right: boolean) => void }) {
  const say = useSay()
  const [picked, setPicked] = useState('')
  const glue = /^[,.;:!?…»)]/.test(task.after) ? '' : ' '
  return (
    <>
      <p className="practice-question">Welches Wort fehlt?</p>
      <p className="practice-line">
        {task.before ? <SayLine text={task.before} /> : null}{' '}
        <span className={`practice-gap${picked ? (picked === task.answer ? ' is-right' : ' is-wrong') : ''}`}>
          {picked ? <WordFace word={task.answer} /> : '_____'}
        </span>
        {glue}
        {task.after ? <SayLine text={task.after} /> : null}
      </p>
      <div className="practice-choices">
        {task.choices.map((word) => {
          const state = picked ? (word === task.answer ? ' is-right' : word === picked ? ' is-wrong' : '') : ''
          return (
            <button
              key={word}
              type="button"
              className={`practice-choice${state}`}
              disabled={Boolean(picked)}
              onClick={() => {
                say(word)
                setPicked(word)
                onAnswer(word === task.answer)
              }}
            >
              <WordFace word={word} />
            </button>
          )
        })}
      </div>
    </>
  )
}

/** Eine Runde mit etwa zehn Aufgaben, danach das Ergebnis und was noch nicht sitzt. */
export function PracticeRound({ storeKey, dialog, pictureFor, faceFor, faceIsCard, faceShareFor }: Props) {
  const [progress, setProgress] = useState<PracticeProgress>(() => readProgress(storeKey))
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 1e9))
  const [tasks, setTasks] = useState<PracticeTask[]>(() => buildRound(dialog, readProgress(storeKey), seed))
  const [at, setAt] = useState(0)
  const [answer, setAnswer] = useState<Answer>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [showHelp, setShowHelp] = useState(false)
  // Spiel: Serie richtiger Antworten, Punkte dieser Runde, Belohnung am Schluss.
  const [combo, setCombo] = useState(0)
  const [gain, setGain] = useState<{ xp: number; bonus: number; goal: boolean } | null>(null)
  const [roundXp, setRoundXp] = useState(0)
  const [reward, setReward] = useState<{ coins: number; streak: number; streakUp: boolean; usedFreeze: boolean; fresh: Achievement[] } | null>(null)
  const [wearing, setWearing] = useState(() => readGame().wearing)
  const [showRoman, setShowRoman] = useState(readRoman)
  const wordIndex = useMemo(() => buildWordIndex(dialog.sections), [dialog.sections])
  const hasRoman = useMemo(() => [...wordIndex.values()].some((info) => info.roman), [wordIndex])
  const romanToggle = hasRoman ? (
    <button
      type="button"
      className={`btn btn-secondary btn-sm practice-roman-toggle${showRoman ? ' is-on' : ''}`}
      aria-pressed={showRoman}
      onClick={() => {
        const next = !showRoman
        setShowRoman(next)
        try {
          localStorage.setItem(ROMAN_KEY, next ? 'on' : 'off')
        } catch {
          /* ohne Speicher gilt der Schalter nur jetzt */
        }
      }}
    >
      {showRoman ? 'Lautschrift aus' : 'Lautschrift ein'}
    </button>
  ) : null

  const lines = practiceLines(dialog)
  const mastered = lines.filter((line) => isMastered(progress[line.id])).length

  if (!lines.length) {
    return <p className="muted">Zum Üben braucht die Folge zuerst Ton. Im Tab «Audio» die Zeilen sprechen lassen.</p>
  }

  const restart = () => {
    const next = seed + 1
    setSeed(next)
    setTasks(buildRound(dialog, progress, next))
    setAt(0)
    setAnswer(null)
    setResults([])
    setShowHelp(false)
    setCombo(0)
    setGain(null)
    setRoundXp(0)
    setReward(null)
  }

  const endRound = (allResults: boolean[]) => {
    const right = allResults.filter(Boolean).length
    const done = finishRound(readGame(), right, tasks.length)
    const checked = checkAchievements(done.state)
    writeGame(checked.state)
    setWearing(checked.state.wearing)
    setReward({ coins: done.coins, streak: checked.state.streak, streakUp: done.streakUp, usedFreeze: done.usedFreeze, fresh: checked.fresh })
    if (!checked.state.muted) {
      playFanfare()
      if (checked.fresh.length) window.setTimeout(playAchievement, 700)
    }
  }

  if (at >= tasks.length) {
    const right = results.filter(Boolean).length
    const missed = tasks.filter((_, index) => results[index] === false)
    return (
      <PracticeWords index={wordIndex} lang={dialog.targetLanguage} showRoman={showRoman}>
      <div className="practice-done">
        <GameBar lang={dialog.targetLanguage} />
        <div className="game-reward">
          <Mascot lang={dialog.targetLanguage} mood={right >= tasks.length * 0.7 ? 'cheer' : 'happy'} wearing={wearing} size={130} />
          <div className="game-reward-stats">
            <span className="game-chip">⭐ +{roundXp}</span>
            {reward ? <span className="game-chip">🪙 +{reward.coins}</span> : null}
            {reward ? (
              <span className={`game-chip${reward.streakUp ? ' is-hot' : ''}`}>
                🔥 {reward.streak} {reward.streak === 1 ? 'Tag' : 'Tage'}
                {reward.usedFreeze ? ' 🧊' : ''}
              </span>
            ) : null}
          </div>
        </div>
        {reward?.fresh.length ? (
          <ul className="game-fresh">
            {reward.fresh.map((a) => (
              <li key={a.id}>
                <span className="game-prize-icon">{a.icon}</span>
                <span>
                  <strong>Neuer Erfolg: {a.title}</strong> · 🪙 +10
                  <br />
                  <span className="muted">{a.text}</span>
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <h2>
          {right} von {tasks.length} richtig {right === tasks.length ? '🎉' : right >= tasks.length * 0.7 ? '👍' : ''}
        </h2>
        <p>
          {mastered} von {lines.length} Sätzen sitzen schon.
        </p>
        {missed.length ? (
          <>
            <p className="muted">Noch einmal anhören:</p>
            <ul className="practice-missed" dir={dialog.targetLanguage && isRtlLanguage(dialog.targetLanguage) ? 'rtl' : undefined}>
              {missed.map((task) => (
                <li key={task.lineId}>
                  <Listen url={task.audioUrl} />
                  <SayLine text={lines.find((line) => line.id === task.lineId)?.target ?? ''} />
                  <span className="muted">{task.story}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <button type="button" className="btn btn-primary" onClick={restart}>
          Nächste Runde
        </button>
      </div>
      </PracticeWords>
    )
  }

  const task = tasks[at]!
  const picture = pictureFor?.(task.lineId) ?? ''
  const onAnswer = (right: boolean) => {
    setAnswer({ right })
    setResults([...results, right])
    const nextCombo = right ? combo + 1 : 0
    setCombo(nextCombo)
    const scored = addAnswer(readGame(), right, nextCombo)
    const checked = checkAchievements(scored.state)
    writeGame(checked.state)
    setRoundXp(roundXp + scored.xp)
    setGain(right ? { xp: scored.xp, bonus: scored.bonus, goal: scored.goalReached } : null)
    if (!checked.state.muted) {
      if (!right) playWrong()
      else if (nextCombo >= 3) playCombo()
      else playRight()
      if (checked.fresh.length || scored.goalReached) window.setTimeout(playAchievement, 400)
    }
    const next = markAnswer(progress, task.lineId, right)
    setProgress(next)
    saveProgress(storeKey, next)
  }

  return (
    <PracticeWords index={wordIndex} lang={dialog.targetLanguage} showRoman={showRoman}>
    <div className="practice-round">
      <GameBar lang={dialog.targetLanguage} />
      <div className="practice-progress" aria-label={`Aufgabe ${at + 1} von ${tasks.length}`}>
        {tasks.map((item, index) => (
          <span
            key={`${item.lineId}-${index}`}
            className={`practice-dot${index < results.length ? (results[index] ? ' is-right' : ' is-wrong') : index === at ? ' is-now' : ''}`}
          />
        ))}
      </div>
      {picture ? <img className="practice-picture" src={picture} alt="" /> : null}
      <div className="practice-tools">
        <Listen key={`${task.lineId}-${at}`} url={task.audioUrl} autoPlay />
        {romanToggle}
      </div>
      <p className="practice-tap-hint muted">Tippe ein Wort an, um es zu hören.</p>
      <div className="practice-task" key={`${task.kind}-${task.lineId}-${at}`} dir={dialog.targetLanguage && isRtlLanguage(dialog.targetLanguage) ? 'rtl' : undefined}>
        {task.kind === 'who' ? <WhoTask task={task} faceFor={faceFor} faceIsCard={faceIsCard} faceShareFor={faceShareFor} onAnswer={onAnswer} /> : null}
        {task.kind === 'puzzle' ? <PuzzleTask task={task} onAnswer={onAnswer} /> : null}
        {task.kind === 'gap' ? <GapTask task={task} onAnswer={onAnswer} /> : null}
      </div>
      {task.story ? (
        <button type="button" className="practice-help" onClick={() => setShowHelp(!showHelp)}>
          {showHelp ? task.story : 'Übersetzung zeigen'}
        </button>
      ) : null}
      {answer ? (
        <div className={`practice-feedback${answer.right ? ' is-right' : ' is-wrong'}`}>
          <Mascot lang={dialog.targetLanguage} mood={answer.right ? (combo >= 3 ? 'cheer' : 'happy') : 'sad'} wearing={wearing} size={64} />
          <strong>{answer.right ? 'Richtig!' : 'Noch nicht.'}</strong>
          {gain ? (
            <span className="game-gain" key={`${at}-gain`}>
              +{gain.xp} ⭐{gain.bonus ? ` · Serie ×${combo}!` : ''}
              {gain.goal ? ' · 🎯 Tagesziel geschafft! 🪙 +15' : ''}
            </span>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (at + 1 >= tasks.length) endRound(results)
              setAt(at + 1)
              setAnswer(null)
              setGain(null)
              setShowHelp(false)
            }}
          >
            {at + 1 < tasks.length ? 'Weiter' : 'Ergebnis'}
          </button>
        </div>
      ) : null}
    </div>
    </PracticeWords>
  )
}
