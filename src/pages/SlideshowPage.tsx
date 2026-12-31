import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { PlayWords } from '../components/PlayWords'
import { SlideshowKenBurnsImage } from '../components/SlideshowKenBurnsImage'
import { SlideshowVoicePanel } from '../components/SlideshowVoicePanel'
import { PinchZoomSurface } from '../components/PinchZoomSurface'
import { LanguageSwitcher } from '../components/LanguageSwitcher'
import { buildSpeakerIndexMap, useSpeechReader } from '../hooks/useSpeechReader'
import { api } from '../api/client'
import type { Dialog, DialogSection } from '../types'
import { languageLabel, languageName, needsRomanization } from '../types'
import {
  getIncludeRomanization,
  getShowTargetText,
  getShowTranslation,
  getUseCloudTts,
  setIncludeRomanization,
  setShowTargetText,
  setShowTranslation,
  setUseCloudTts,
  getPlayMusic,
  setPlayMusic,
} from '../lib/preferences'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { estimateMissingTts, estimateRegenerateTts } from '../lib/costEstimates'
import { exportDialogJson, exportDialogText } from '../utils/exportDialog'
import {
  lineGermanPlayback,
  linePlaybackSpeech,
  linePauseMs,
  lineSpeechText,
  slideHoldMs,
  speechTextDiffersFromLineText,
  storySpeaksGerman,
} from '../../shared/line-speech'
import { runAudioEnsurePass } from '../story/runAudioEnsurePass'
import { actionHoldMs, foleyForPicture, moodForScene, type FoleyKind } from '../../shared/film-scene-foley'
import { musicMoodLabel, placeBedFromText } from '../../shared/sound-library'
import { sameFigureName } from '../../shared/film-figure-sheet'
import { mouthRoundAt, patchFor, type LivingPatch } from '../../shared/film-mimic'
import { movePiecesAt, piecesOverlap } from '../../shared/film-moves'
import { widePiecesAt } from '../../shared/film-wide-living'
import { speakerOverlays } from '../../shared/film-speaker-shots'
import { closeUpForLine, closeUpStill } from '../../shared/film-close-ups'
import { playUrlFrom } from '../../shared/image-play'
import { decodePlayImage, warmPlayImages } from '../story/decodePlayImage'
import { inferDialogLineKind } from '../../shared/types'
import { genderFromStageLooks, lookupSpeakerRecord } from '../../shared/speakers'
import { createSceneBedMusic } from '../story/sceneBedMusic'
import { loadLibraryClip, loadLibraryClips, loadSceneMusic } from '../story/libraryAudio'
import { useQuietStoryOpen } from '../story/quietStoryOpen'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { shownSpeaker } from '../i18n/shownSpeaker'
import { VoiceAlignButton } from '../story/VoiceAlignButton'
import { FilmStillPicture } from '../story/FilmStillArrange'
import { dialogLinesOnPanel, isFilmStoryboard, normalizeFilmStoryboard, panelForDialogLine } from '../../shared/film-storyboard'
import { panelHasStagePicture, panelWatchUrl } from '../../shared/film-still-arrange'
import {
  frameViewBox,
  isAnimalFigure,
  scenePictureUrls,
  watchBase,
  watchMove,
  watchPicture,
  thoughtBubbleForWatch,
  watchPictureOnLine,
  type WatchMotion,
  type WatchStill,
} from '../../shared/film-stage-scene'
import { lineIsThought } from '../../shared/thought'
import { shotDurationMs } from '../../shared/film-kamera-regie'
import {
  BOOKEND_END_SEC,
  BOOKEND_FADE_SEC,
  BOOKEND_HOLD_SEC,
  BOOKEND_INTRO_SEC,
  CAST_CARD_SEC,
  castRollOf,
  filmShowsBookends,
} from '../../shared/film-bookend'
import { displayFilmTitle } from '../../shared/film-draft'
import { CardFace } from '../components/CardFace'
import type { DialogLine } from '../../shared/types'

/** Bedienung blendet sich nach so langer Ruhe aus. */
const UI_HIDE_MS = 3500
const SUB_OFF_KEY = 'zebla.subtitle.off'
const SUB_SCALE_KEY = 'zebla.subtitle.scale'
function clampSubScale(value: number): number {
  return Math.min(2.2, Math.max(0.6, Math.round(value * 100) / 100))
}
function readLocal(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? ''
  } catch {
    return ''
  }
}
function writeLocal(key: string, value: string) {
  try {
    if (value) window.localStorage.setItem(key, value)
    else window.localStorage.removeItem(key)
  } catch {
    /* ohne Speicher eben nur für diesmal */
  }
}

function actionSentence(line: DialogLine): string {
  return (line.nativeText || line.text || '').trim()
}

function pictureHeard(
  dialog: Dialog,
  panel: { lineIds?: string[]; soundCue?: string; stagePlaceKey?: string; caption?: string },
  sceneTitle?: string,
): string {
  const ids = new Set(panel.lineIds ?? [])
  const lines = dialog.sections.flatMap((section) => section.lines).filter((line) => ids.has(line.id))
  const bits = lines
    .filter((line) => {
      const kind = inferDialogLineKind(line)
      return kind === 'action' || kind === 'narrator'
    })
    .map((line) => `${line.nativeText || ''} ${line.text || ''} ${line.cueSound || ''}`)
  return [sceneTitle, panel.stagePlaceKey, panel.caption, panel.soundCue, ...bits].filter(Boolean).join(' ')
}

function soundsForPicture(cue: string | undefined, ...parts: Array<string | undefined>): FoleyKind[] {
  return foleyForPicture(cue, parts.filter(Boolean).join(' '))
}

function PlayBeat({
  line,
  speaker,
  targetLanguage,
  sourceLanguage,
  highlightIndex,
  showTarget,
  showGerman,
  karaoke,
  showRomanization,
}: {
  line: DialogLine
  speaker?: string
  targetLanguage?: string
  sourceLanguage?: string
  highlightIndex?: number | null
  showTarget?: boolean
  showGerman?: boolean
  karaoke?: boolean
  showRomanization?: boolean
}) {
  const { t } = useI18n()
  const who = shownSpeaker(speaker, t('chrome.narrator'))
  if (inferDialogLineKind(line) === 'action') {
    const sentence = actionSentence(line)
    if (!showGerman || !sentence) return null
    return <p className="play-action">{sentence}</p>
  }
  return (
    <PlayWords
      line={line}
      speaker={who}
      targetLanguage={targetLanguage}
      sourceLanguage={sourceLanguage}
      highlightIndex={highlightIndex}
      showTarget={showTarget}
      showGerman={showGerman}
      karaoke={karaoke}
      showRomanization={showRomanization}
    />
  )
}

function waitMs(ms: number, cancelled: () => boolean): Promise<boolean> {
  return new Promise((resolve) => {
    let left = ms
    const tick = () => {
      if (cancelled()) {
        resolve(true)
        return
      }
      if (left <= 0) {
        resolve(false)
        return
      }
      const slice = Math.min(200, left)
      left -= slice
      window.setTimeout(tick, slice)
    }
    tick()
  })
}

function pictureIndexForLine(
  pictures: Array<{ id: string; lineIds?: string[] }>,
  lineId: string,
  board: NonNullable<Dialog['filmStoryboard']>,
  dialog: Dialog,
): number {
  const linked = pictures.findIndex((panel) => (panel.lineIds ?? []).includes(lineId))
  if (linked >= 0) return linked
  const panel = panelForDialogLine(board, lineId, dialog)
  if (!panel) return -1
  return pictures.findIndex((item) => item.id === panel.id)
}

function pictureLines(
  dialog: Dialog,
  board: NonNullable<Dialog['filmStoryboard']>,
  panel: NonNullable<Dialog['filmStoryboard']>['panels'][number],
): DialogLine[] {
  const scene = board.scenes.find((item) => item.id === panel.sceneId)
  const peers = board.panels.filter((item) => item.sceneId === panel.sceneId)
  return dialogLinesOnPanel(panel, dialog, peers, scene?.title)
}

/** Grundbild mit Ausschnitt, sonst das übernommene Einzelbild, sonst Stammbild. */
function pictureShot(
  panel: NonNullable<Dialog['filmStoryboard']>['panels'][number],
  board: NonNullable<Dialog['filmStoryboard']>,
  dialog: Dialog,
) {
  return watchPicture(dialog, board, panel)
}

/** Ruhige Kamera: langsam hineinfahren, weich überblenden (wie in index.css). */
const WATCH_RIDE_MS = 2600
const WATCH_FADE_MS = 800

/**
 * Ausschnitt als Verschiebung und Vergrösserung. Das Bild bleibt gleich gross im Rahmen,
 * die Grafikkarte fährt es. Grösse und Lage zu ändern ruckelt bei grossen Bildern.
 */
function boxTransformStyle(box: { left: number; top: number; width: number; height: number }) {
  return {
    left: 0,
    top: 0,
    width: '100%',
    height: '100%',
    transformOrigin: '0 0',
    transform: `translate3d(${box.left}%, ${box.top}%, 0) scale(${box.width / 100}, ${box.height / 100})`,
  }
}

/** Handy über dem Bild: die Nachrichten dieser Szene bis jetzt, die neueste unten. Auch der Editor zeigt es so. */
export function PhoneOverlay({
  messages,
  currentId,
  showTranslation,
}: {
  messages: DialogLine[]
  currentId?: string
  showTranslation: boolean
}) {
  return (
    <div className="slideshow-phone-frame" aria-hidden="false">
      <div className="slideshow-phone" role="img" aria-label="Handy">
        <div className="slideshow-phone-screen">
          <div className="slideshow-phone-bar" />
          <div className="slideshow-phone-messages">
            {messages.map((line) => {
              const text = (line.text || line.nativeText || '').trim()
              const native = (line.nativeText || '').trim()
              return (
                <div
                  key={line.id}
                  className={`slideshow-phone-msg${line.id === currentId ? ' is-new' : ''}`}
                >
                  <span>{text}</span>
                  {showTranslation && native && native !== text ? <small>{native}</small> : null}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

/** Das Bild beim Abspielen: Ausschnitt, Kamerafahrt und weiches Überblenden. Auch der Editor zeigt es so. */
export function SceneZoom({
  url,
  frame,
  alt,
  playing,
  alive,
  patches,
  mouthOpen,
  mouthRound,
  talking,
  moves,
  blinks: blinkPieces,
  overlays,
  motion,
  durationMs,
  bubble,
}: {
  url: string
  frame: { x: number; y: number; w: number; h: number; kind?: string; name?: string; mood?: string }
  alt: string
  playing: boolean
  alive?: boolean
  /** Lebendig: kleine Stücke über dem Bild (Augen zu, Blick, Mund zu oder offen). */
  patches?: {
    blink?: LivingPatch
    gaze?: LivingPatch
    mouthClosed?: LivingPatch
    mouthOpen?: LivingPatch
    mouthRound?: LivingPatch
    hand?: LivingPatch
  }
  mouthOpen?: boolean
  /** Gerade ein Wort mit o oder u: der runde Mund statt des offenen. */
  mouthRound?: boolean
  /** Diese Person spricht gerade: Dann bewegt sich die Hand ab und zu. */
  talking?: boolean
  /** Bewegungs-Regie: Stücke auf diesem Bild, «show» für die laufende Zeile. Blenden weich ein und aus. */
  moves?: Array<{ patch: LivingPatch; show: boolean }>
  /** Ganzes Bild: ein Blinzel-Stück pro Person. Jede Person blinzelt für sich. */
  blinks?: LivingPatch[]
  /** Sprecherbilder: ganze Bilder genau über dem Bild, das passende blendet weich ein. Sie fahren mit der Kamera mit. */
  overlays?: Array<{ url: string; show: boolean }>
  motion?: WatchMotion
  durationMs?: number
  bubble?: { x: number; y: number; w: number; h: number; stems: { x: number; y: number; r: number }[]; text: string } | null
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [viewAspect, setViewAspect] = useState(16 / 9)
  useLayoutEffect(() => {
    const el = frameRef.current
    if (!el) return
    const read = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      if (w < 2 || h < 2) return
      const next = w / h
      setViewAspect((prev) => (Math.abs(prev - next) < 0.01 ? prev : next))
    }
    read()
    const observer = new ResizeObserver(read)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const [liveFrame, setLiveFrame] = useState(frame)
  // Die Seite rechnet Bild und Fahrt bei jedem Neuzeichnen neu (z. B. pro markiertem Wort).
  // Nur wenn sich die Werte wirklich ändern, beginnt die Fahrt neu. Sonst springt sie zurück.
  const frameKey = `${url}|${frame.x}|${frame.y}|${frame.w}|${frame.h}`
  const motionKey = motion && playing ? `${JSON.stringify(motion.from)}>${JSON.stringify(motion.to)}` : ''
  const latest = useRef({ frame, motion, url })
  useLayoutEffect(() => {
    latest.current = { frame, motion, url }
  })
  const rodeUrl = useRef('')
  useLayoutEffect(() => {
    const { frame: nowFrame, motion: nowMotion, url: nowUrl } = latest.current
    if (!motionKey || !nowMotion) {
      rodeUrl.current = ''
      setLiveFrame(nowFrame)
      return
    }
    // Gleiches Bild: von der jetzigen Stelle weiterfahren statt zum Startpunkt zu springen.
    const continues = rodeUrl.current === nowUrl
    rodeUrl.current = nowUrl
    if (continues) {
      setLiveFrame({ ...nowFrame, ...nowMotion.to })
      return
    }
    setLiveFrame({ ...nowFrame, ...nowMotion.from })
    const frameId = window.requestAnimationFrame(() => {
      setLiveFrame({ ...nowFrame, ...nowMotion.to })
    })
    return () => window.cancelAnimationFrame(frameId)
  }, [frameKey, motionKey])
  const box = frameViewBox(liveFrame, viewAspect)
  const prevShot = useRef<{ url: string; frame: typeof frame } | null>(null)
  const [step, setStep] = useState<'ride' | 'fade' | 'still' | 'cut'>('cut')
  const [ghost, setGhost] = useState<{ url: string; frame: typeof frame } | null>(null)
  const hold = useRef<'base' | 'gaze'>('base')
  const [pose, setPose] = useState<'base' | 'blink' | 'gaze'>('base')
  const [decodedKey, setDecodedKey] = useState('')
  useEffect(() => {
    hold.current = 'base'
    setPose('base')
  }, [url])
  // Das Grundbild bleibt immer stehen. Lebendig legt nur kleine Stücke darüber, die genau zu diesem Bild gehören.
  const blinkPatch = alive ? patchFor(patches?.blink, url) : undefined
  const gazePatch = alive ? patchFor(patches?.gaze, url) : undefined
  const closedPatch = alive ? patchFor(patches?.mouthClosed, url) : undefined
  const openPatch = alive ? patchFor(patches?.mouthOpen, url) : undefined
  const roundPatch = alive ? patchFor(patches?.mouthRound, url) : undefined
  const handPatch = alive ? patchFor(patches?.hand, url) : undefined
  const blinkList = alive ? (blinkPieces ?? []).filter((patch) => Boolean(patchFor(patch, url))) : []
  const blinkListKey = blinkList.map((patch) => patch.url).join('|')
  const [blinkingUrl, setBlinkingUrl] = useState('')
  const [handUp, setHandUp] = useState(false)
  const handActive = Boolean(handPatch && talking && playing)
  useEffect(() => {
    if (!handActive) return
    // Wie beim Tippen oder einer kleinen Geste: kurz bewegen, dann wieder ruhig.
    let timer = 0
    let up = false
    const tick = () => {
      up = !up
      setHandUp(up)
      timer = window.setTimeout(tick, up ? 280 + Math.random() * 220 : 500 + Math.random() * 900)
    }
    timer = window.setTimeout(tick, 400)
    return () => {
      window.clearTimeout(timer)
      setHandUp(false)
    }
  }, [handActive])
  // Augen zuerst, Mund zuletzt: Überlappen sich die Stücke, gewinnt der Mund.
  const round = Boolean(roundPatch && mouthOpen && mouthRound)
  const movePieces = (moves ?? [])
    .filter((item) => Boolean(patchFor(item.patch, url)))
    .map((item) => ({ ...item, move: true }))
  const livingPieces = [
    { patch: gazePatch, show: pose === 'gaze' },
    { patch: blinkPatch, show: pose === 'blink' },
    { patch: handPatch, show: handActive && handUp },
    { patch: closedPatch, show: Boolean(closedPatch) && !mouthOpen },
    { patch: openPatch, show: Boolean(openPatch) && Boolean(mouthOpen) && !round },
    { patch: roundPatch, show: round },
  ]
    .concat(blinkList.map((patch) => ({ patch, show: blinkingUrl === patch.url })))
    .filter((piece): piece is { patch: LivingPatch; show: boolean } => Boolean(piece.patch))
    // Dreht jemand den Kopf, passen Blinzeln und Mund vom geraden Gesicht nicht mehr: dort ruhen sie.
    .map((piece) => ({
      ...piece,
      move: false,
      show: piece.show && !movePieces.some((item) => item.show && piecesOverlap(item.patch, piece.patch)),
    }))
  // Bewegungen zuunterst, Augen und Mund darüber.
  const pieces = [...movePieces, ...livingPieces]
  const playFaces = [playUrlFrom(url)]
  const active = playFaces[0]!
  const overlayList = overlays ?? []
  const faceKey = [
    active,
    ...overlayList.map((item) => playUrlFrom(item.url)),
    ...pieces.map((piece) => playUrlFrom(piece.patch.url)),
  ].join('|')
  const decodeList = faceKey.split('|')
  const facesRef = useRef(decodeList)
  facesRef.current = decodeList
  const decoded = decodedKey === faceKey && faceKey.length > 0
  useEffect(() => {
    if (!blinkPatch || !decoded) return
    let waitTimer = 0
    let holdTimer = 0
    let stopped = false
    let first = true
    const arm = () => {
      if (stopped) return
      const wait = first ? 800 : 3000 + Math.random() * 3000
      first = false
      waitTimer = window.setTimeout(() => {
        setPose('blink')
        holdTimer = window.setTimeout(() => {
          setPose(hold.current)
          arm()
        }, 150)
      }, wait)
    }
    arm()
    return () => {
      stopped = true
      window.clearTimeout(waitTimer)
      window.clearTimeout(holdTimer)
      setPose(hold.current)
    }
  }, [blinkPatch, decoded])
  useEffect(() => {
    const urls = blinkListKey ? blinkListKey.split('|') : []
    if (!urls.length || !decoded) return
    let waitTimer = 0
    let holdTimer = 0
    let stopped = false
    // Alle paar Sekunden blinzelt eine Person, nie alle zugleich.
    const arm = () => {
      if (stopped) return
      const wait = (2500 + Math.random() * 3000) / Math.max(1, Math.min(3, urls.length))
      waitTimer = window.setTimeout(() => {
        setBlinkingUrl(urls[Math.floor(Math.random() * urls.length)]!)
        holdTimer = window.setTimeout(() => {
          setBlinkingUrl('')
          arm()
        }, 150)
      }, wait)
    }
    arm()
    return () => {
      stopped = true
      window.clearTimeout(waitTimer)
      window.clearTimeout(holdTimer)
      setBlinkingUrl('')
    }
  }, [blinkListKey, decoded])
  useEffect(() => {
    if (!gazePatch || !decoded) return
    let waitTimer = 0
    let holdTimer = 0
    let stopped = false
    const arm = () => {
      if (stopped) return
      const wait = 8000 + Math.random() * 6000
      waitTimer = window.setTimeout(() => {
        hold.current = 'gaze'
        setPose((now) => (now === 'blink' ? now : 'gaze'))
        const stay = 1000 + Math.random() * 1000
        holdTimer = window.setTimeout(() => {
          if (hold.current === 'gaze') hold.current = 'base'
          setPose((now) => (now === 'gaze' ? 'base' : now))
          arm()
        }, stay)
      }, wait)
    }
    arm()
    return () => {
      stopped = true
      window.clearTimeout(waitTimer)
      window.clearTimeout(holdTimer)
      if (hold.current === 'gaze') hold.current = 'base'
    }
  }, [gazePatch, decoded])
  useLayoutEffect(() => {
    const prev = prevShot.current
    const sameAsPrev =
      prev?.url === url &&
      prev.frame.x === frame.x &&
      prev.frame.y === frame.y &&
      prev.frame.w === frame.w &&
      prev.frame.h === frame.h
    const move = watchMove(prev, { url, frame }, !playing)
    prevShot.current = { url, frame }
    if (sameAsPrev) return
    setStep(move.step)
    if (move.step !== 'fade' || !prev) {
      setGhost(null)
      return
    }
    setGhost(prev)
    const timer = window.setTimeout(() => setGhost(null), WATCH_FADE_MS + 150)
    return () => window.clearTimeout(timer)
  }, [url, frame.x, frame.y, frame.w, frame.h, playing])
  const mouthFlips = useRef(0)
  const blinks = useRef(0)
  useEffect(() => {
    mouthFlips.current = 0
    blinks.current = 0
    frameRef.current?.setAttribute('data-mouth-flips', '0')
    frameRef.current?.setAttribute('data-blinks', '0')
  }, [url])
  useEffect(() => {
    if (!faceKey) return
    let cancel = false
    const faces = facesRef.current
    void Promise.all(faces.map((face) => decodePlayImage(face))).then(() => {
      if (!cancel) setDecodedKey(faceKey)
    })
    return () => {
      cancel = true
    }
  }, [faceKey])
  const mouthMoves = Boolean(closedPatch || openPatch || roundPatch)
  useEffect(() => {
    if (!decoded || !mouthMoves) return
    mouthFlips.current += 1
    frameRef.current?.setAttribute('data-mouth-flips', String(mouthFlips.current))
  }, [mouthOpen, decoded, mouthMoves])
  useEffect(() => {
    if (!decoded || pose !== 'blink') return
    blinks.current += 1
    frameRef.current?.setAttribute('data-blinks', String(blinks.current))
  }, [pose, decoded])
  const ghostBox = ghost ? frameViewBox(ghost.frame, viewAspect) : null
  const rideMs = motion && playing ? Math.max(400, durationMs || motion.durationMs || 2500) : WATCH_RIDE_MS
  const pictureStyle = {
    ...boxTransformStyle(box),
    transition:
      (motion && playing) || (step === 'ride' && playing)
        ? `transform ${rideMs}ms ease-in-out`
        : step === 'ride'
          ? undefined
          : 'opacity 80ms linear',
  }
  return (
    <div
      ref={frameRef}
      className="slideshow-frame"
      data-living-picture={active}
      data-decoded={decoded ? '1' : '0'}
    >
      {ghost && ghostBox ? (
        <img
          className="slideshow-watch-picture slideshow-watch-ghost"
          src={playUrlFrom(ghost.url)}
          alt=""
          style={{
            ...boxTransformStyle(ghostBox),
            transition: 'none',
          }}
        />
      ) : null}
      {playFaces.map((face) => (
        <img
          key={face}
          className={`slideshow-watch-picture slideshow-play-layer${face === active && step === 'fade' ? ' slideshow-watch-fade-in' : ''}`}
          src={face}
          alt={face === active ? alt : ''}
          decoding="async"
          aria-hidden={face === active ? undefined : true}
          style={{
            ...pictureStyle,
            opacity: face === active ? 1 : 0,
          }}
        />
      ))}
      {overlayList.map((item) => (
        <img
          key={item.url}
          className="slideshow-watch-picture slideshow-play-layer slideshow-speaker-picture"
          src={playUrlFrom(item.url)}
          alt=""
          aria-hidden="true"
          decoding="async"
          style={{
            ...pictureStyle,
            opacity: item.show && decoded ? 1 : 0,
            transition: [pictureStyle.transition?.startsWith('transform') ? pictureStyle.transition : '', 'opacity 350ms ease-in-out']
              .filter(Boolean)
              .join(', '),
          }}
        />
      ))}
      {pieces.length && decoded ? (
        <div className="slideshow-watch-picture slideshow-play-layer slideshow-living-layer" aria-hidden="true" style={pictureStyle}>
          {pieces.map((piece) => (
            <img
              key={piece.patch.url}
              className={piece.move ? 'slideshow-living-piece slideshow-living-move' : 'slideshow-living-piece'}
              src={playUrlFrom(piece.patch.url)}
              alt=""
              decoding="async"
              style={{
                left: `${piece.patch.x * 100}%`,
                top: `${piece.patch.y * 100}%`,
                width: `${piece.patch.w * 100}%`,
                height: `${piece.patch.h * 100}%`,
                opacity: piece.show ? 1 : 0,
              }}
            />
          ))}
        </div>
      ) : null}
      {bubble ? (
        <>
          {bubble.stems.map((stem, index) => (
            <span
              key={index}
              className="thought-stem"
              style={{
                left: `${stem.x * 100}%`,
                top: `${stem.y * 100}%`,
                width: `${stem.r * 2 * 100}%`,
                aspectRatio: '1 / 1',
              }}
            />
          ))}
          <div
            className="thought-cloud"
            style={{
              left: `${bubble.x * 100}%`,
              top: `${bubble.y * 100}%`,
              width: `${bubble.w * 100}%`,
              height: `${bubble.h * 100}%`,
            }}
          >
            {bubble.text}
          </div>
        </>
      ) : null}
    </div>
  )
}

function playSpoken(audioBase64: string): Promise<void> {
  const audio = new Audio(`data:audio/mpeg;base64,${audioBase64}`)
  return new Promise((resolve, reject) => {
    audio.onended = () => resolve()
    audio.onerror = () => reject(new Error('Die Vergleichszeile hat nicht gespielt.'))
    void audio.play().catch(reject)
  })
}

const SCENE_PAUSE_MS = 1300

/** Im Editor eingebettet (iframe mit ?embed=1): ohne Kopfzeile, gesteuert vom Editor. */
const embedded =
  typeof window !== 'undefined' && window.self !== window.top && new URLSearchParams(window.location.search).get('embed') === '1'

function defaultPlayRate(dialog: Dialog | null | undefined): number {
  const lines = (dialog?.sections ?? []).flatMap((section) => section.lines).filter((line) => line.audioUrl)
  if (!lines.length) return 0.85
  const eleven = lines.filter((line) => line.audioVoice?.engine === "elevenlabs" && !line.audioVoice.slow).length
  return eleven * 2 >= lines.length ? 0.7 : 0.85
}

export function SlideshowPage() {
  const { id, token: shareToken } = useParams<{ id?: string; token?: string }>()
  const isPublic = Boolean(shareToken)
  const [searchParams, setSearchParams] = useSearchParams()
  /** Gewählte Zielsprache (Sprachfassung), leer = Hauptsprache des Films. */
  const sprache = (searchParams.get('sprache') ?? '').trim().toLowerCase()
  const [filmLangs, setFilmLangs] = useState<string[]>([])
  /** Gewählte eigene Sprache (Untertitel, Wort für Wort), leer = die eigene Sprache des Films. */
  const eigene = (searchParams.get('eigene') ?? '').trim().toLowerCase()
  const [ownLangs, setOwnLangs] = useState<string[]>([])
  const { t } = useI18n()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [slideIndex, setSlideIndex] = useState(0)
  const [lineIndex, setLineIndex] = useState(0)
  const [pictureIndex, setPictureIndex] = useState(0)
  const [playingPictures, setPlayingPictures] = useState(false)
  const [spokenLineId, setSpokenLineId] = useState<string | null>(null)
  /** Vorausschau: In der Pause schaut die Kamera schon auf die nächste Zeile. */
  const [aimLineId, setAimLineId] = useState<string | null>(null)
  /** Eingebettet im Editor: Der Editor zeigt auf diese Zeile; ohne Abspielen bleibt sie stehen. */
  const [pinLineId, setPinLineId] = useState<string | null>(null)
  const pendingLineIndex = useRef<number | null>(null)
  const playRun = useRef(0)
  const bedRef = useRef<ReturnType<typeof createSceneBedMusic> | null>(null)
  const getBed = () => {
    if (!bedRef.current) bedRef.current = createSceneBedMusic()
    return bedRef.current
  }
  // Ältere ElevenLabs-Aufnahmen sprechen in normalem Tempo: im Film 0.70. Langsam gesprochene (Google, neue ElevenLabs): 0.85.
  const [rateChoice, setRate] = useState<number | null>(null)
  const rate = rateChoice ?? defaultPlayRate(dialog)
  const [highlightWords, setHighlightWords] = useState(true)
  const [living, setLiving] = useState(true)
  // Lebendig pro Folge: gespeichert in der Folge (livingOff), gilt beim Abspielen, im Editor und für alle.
  const livingOff = dialog?.livingOff === true
  useEffect(() => {
    setLiving(!livingOff)
  }, [livingOff, dialog?.id])
  const [bookend, setBookend] = useState<'intro' | 'cast' | 'credits' | null>(null)
  // Abspann: zuerst über das letzte Bild auf Schwarz blenden, am Schluss alles ausblenden.
  const [bookendFade, setBookendFade] = useState(false)
  /** «Überspringen» im Vor- oder Abspann: der Film läuft weiter bzw. ist fertig. */
  const skipBookend = useRef(false)
  const [loading, setLoading] = useState(true)
  const [ttsHint, setTtsHint] = useState('')
  const [audioBusy, setAudioBusy] = useState(false)
  const [hearBusy, setHearBusy] = useState(false)
  const [exportBusy, setExportBusy] = useState(false)
  const [exportStatus, setExportStatus] = useState('')
  const [audioStatus, setAudioStatus] = useState('')
  const [playNote, setPlayNote] = useState('')
  const playPrepared = useRef(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const [useCloudTts, setUseCloudTtsState] = useState(true)
  const [showTargetText, setShowTargetTextState] = useState(true)
  const [showRomanization, setShowRomanizationState] = useState(true)
  const [showTranslation, setShowTranslationState] = useState(true)
  const [musicOn, setMusicOn] = useState(true)
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  /** Sprache des angezeigten Films; Neuladen behält sie bei. */
  const viewingOwn = !!eigene && !!ownLangs[0] && ownLangs[0].toLowerCase() !== eigene
  const viewingFassung = (!!sprache && !!filmLangs[0] && filmLangs[0].toLowerCase() !== sprache) || viewingOwn
  const takeDialog = useCallback(
    (next: Dialog) => {
      setFilmLangs([next.targetLanguage, ...(next.fassungen ?? []).filter((x) => x.toLowerCase() !== next.targetLanguage.toLowerCase())])
      setOwnLangs([next.sourceLanguage, ...(next.eigeneSprachen ?? []).filter((x) => x.toLowerCase() !== next.sourceLanguage.toLowerCase())])
      const otherTarget = !!sprache && next.targetLanguage.toLowerCase() !== sprache
      const otherOwn = !!eigene && next.sourceLanguage.toLowerCase() !== eigene
      if (!otherTarget && !otherOwn) {
        setDialog(next)
        return
      }
      void api.ai
        .filmSprache(next.id, otherTarget ? sprache : undefined, otherOwn ? eigene : undefined)
        .then((r) => setDialog(r.dialog))
        .catch(() => setDialog(next))
    },
    [sprache, eigene],
  )
  useQuietStoryOpen(dialog, takeDialog, !isPublic && !viewingFassung)

  useEffect(() => {
    if (!dialog) return
    let stop = false
    playPrepared.current = false
    const token = shareToken
    const dialogId = token ? '' : dialog.id
    void (async () => {
      await Promise.resolve()
      if (stop) return
      setPlayNote(t('slideshow.playImages'))
      let cursor: string | undefined
      try {
        for (let step = 0; step < 80 && !stop; step++) {
          const result = await api.imagePlay.ensure(dialogId, cursor, token)
          if (stop) return
          if (result.done || !result.cursor) break
          if (result.cursor === cursor && result.made === 0) break
          cursor = result.cursor
        }
      } catch {
        /* Die Fassung kommt beim nächsten Öffnen. */
      } finally {
        if (!stop) {
          playPrepared.current = true
          setPlayNote('')
        }
      }
    })()
    return () => {
      stop = true
    }
  }, [dialog?.id, shareToken, t])

  // Ohne Tondatei spricht der Browser: Mann oder Frau aus dem Film, nicht aus dem Namen raten.
  const speakerGenders = useMemo(() => {
    const out: Record<string, 'male' | 'female'> = {}
    for (const line of dialog?.sections.flatMap((s) => s.lines) ?? []) {
      const name = (line.speaker || '').trim()
      if (!name || out[name]) continue
      const g =
        lookupSpeakerRecord(dialog?.speakerProfiles, name)?.gender ??
        lookupSpeakerRecord(dialog?.speakerVoices, name)?.gender ??
        genderFromStageLooks(dialog?.stageLooks, name)
      if (g === 'male' || g === 'female') out[name] = g
    }
    return out
  }, [dialog?.sections, dialog?.speakerProfiles, dialog?.speakerVoices, dialog?.stageLooks])

  const { speakFrom, stop, speaking, activeLineId, highlightIndex, mouthOpen, cloudTtsReady, ttsError } =
    useSpeechReader(dialog?.targetLanguage ?? 'en', isPublic ? undefined : dialog?.id, isPublic ? undefined : takeDialog, {
      useCloudTts,
      sourceLanguage: dialog?.sourceLanguage,
      living,
      speakerGenders,
      audioLang: sprache && filmLangs[0] && filmLangs[0].toLowerCase() !== sprache ? sprache : undefined,
    })

  useEffect(() => {
    return () => {
      bedRef.current?.dispose()
      bedRef.current = null
    }
  }, [])

  useEffect(() => {
    if (shareToken) {
      setLoading(true)
      api.shared
        .get(shareToken, sprache, eigene)
        .then(({ dialog: d, targets, sources }) => {
          setFilmLangs(targets ?? [d.targetLanguage])
          setOwnLangs(sources ?? [d.sourceLanguage])
          setDialog({
            ...d,
            id: `share-${shareToken}`,
            userId: '',
            folderId: null,
            createdAt: '',
            updatedAt: '',
            shareToken,
          })
        })
        .finally(() => setLoading(false))
      return
    }
    if (!id) return
    api.dialogs
      .get(id)
      .then(({ dialog: d }) => takeDialog(d))
      .finally(() => setLoading(false))
  }, [id, shareToken, sprache, eigene, takeDialog])

  const mimicFixed = useRef('')
  useEffect(() => {
    if (isPublic || !id || !dialog || mimicFixed.current === id) return
    mimicFixed.current = id
    void api.ai
      .filmStageMimicPresent(id)
      .then(({ dialog: next }) => takeDialog(next))
      .catch(() => {
        /* Die Anzeige stellt Abwesende schon um. */
      })
  }, [isPublic, id, dialog, takeDialog])

  useEffect(() => {
    return () => stop()
  }, [stop])

  useEffect(() => {
    if (!dialog) return
    const recorded = dialog.sections.some((section) => section.lines.some((line) => Boolean(line.audioUrl)))
    setUseCloudTtsState(getUseCloudTts(dialog.targetLanguage, recorded))
    setShowTargetTextState(getShowTargetText())
    setShowRomanizationState(getIncludeRomanization())
    setShowTranslationState(getShowTranslation())
  }, [dialog?.id, dialog?.targetLanguage])

  useEffect(() => {
    if (!dialog || useCloudTts || !['fa', 'ar'].some((code) => dialog.targetLanguage.startsWith(code))) {
      setTtsHint('')
      return
    }
    if (cloudTtsReady || ttsError) {
      setTtsHint('')
      return
    }
    const checkVoices = () => {
      const prefix = dialog.targetLanguage
      const matched = window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith(prefix))
      if (matched.length === 0) {
        setTtsHint(
          `Keine Sprachausgabe-Stimme für ${languageName(prefix)} gefunden. Unter Windows: Einstellungen → Zeit und Sprache → Sprache → Sprachpaket mit „Sprachausgabe“ installieren, Browser neu starten.`,
        )
      } else {
        setTtsHint('')
      }
    }
    checkVoices()
    window.speechSynthesis.onvoiceschanged = checkVoices
    const timer = window.setTimeout(checkVoices, 500)
    return () => {
      window.speechSynthesis.onvoiceschanged = null
      window.clearTimeout(timer)
    }
  }, [dialog, cloudTtsReady, ttsError, useCloudTts])

  useEffect(() => {
    setLineIndex(pendingLineIndex.current ?? 0)
    pendingLineIndex.current = null
  }, [slideIndex])

  const section: DialogSection | undefined = dialog?.sections[slideIndex]
  const lastSection = dialog?.sections[dialog.sections.length - 1]
  const lastLineOfDialog = lastSection?.lines[lastSection.lines.length - 1]
  const atSectionEnd = section ? lineIndex >= section.lines.length : true
  const dialogFinished =
    !!dialog &&
    dialog.sections.length > 0 &&
    slideIndex >= dialog.sections.length - 1 &&
    atSectionEnd

  const previewLines = dialogFinished && lastLineOfDialog
    ? [lastLineOfDialog]
    : atSectionEnd && slideIndex < (dialog?.sections.length ?? 1) - 1
      ? []
      : (section?.lines.slice(lineIndex, lineIndex + 1) ?? [])

  const displayLine = dialogFinished && lastLineOfDialog
    ? lastLineOfDialog
    : (section?.lines.find((l) => l.id === activeLineId) ?? section?.lines[lineIndex])

  async function hearBoth() {
    if (!dialog || !displayLine || hearBusy) return
    stop()
    setHearBusy(true)
    setAudioStatus('')
    try {
      const heard = await api.tts.hearBoth(dialog.id, displayLine.id)
      await playSpoken(heard.google.audioBase64)
      if ('audioBase64' in heard.eleven) {
        await playSpoken(heard.eleven.audioBase64)
        setAudioStatus(
          `${t('slideshow.voiceGoogle')}: ${heard.google.voiceLabel}. ${t('slideshow.voiceEleven')}: ${heard.eleven.voiceLabel}.`,
        )
      } else {
        setAudioStatus(heard.eleven.error)
      }
    } catch (err) {
      setAudioStatus(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setHearBusy(false)
    }
  }
  // Einmal pro Geschichte rechnen, nicht bei jedem Neuzeichnen: alle Bilder zusammen brauchen sonst über eine Sekunde.
  const board = useMemo(
    () => (dialog && isFilmStoryboard(dialog.filmStoryboard) ? normalizeFilmStoryboard(dialog.filmStoryboard) : null),
    [dialog],
  )
  // Vorspann: die Figuren mit Namen, nacheinander.
  const castRoll = useMemo(() => (dialog ? castRollOf(dialog, board) : []), [dialog, board])
  // Karten früh laden: Im Vorspann ist jede nur gut drei Sekunden zu sehen.
  useEffect(() => {
    for (const card of castRoll) {
      const img = new Image()
      img.src = card.url
    }
  }, [castRoll])
  const shots = useMemo(() => {
    const map = new Map<string, ReturnType<typeof pictureShot>>()
    if (dialog && board) for (const panel of board.panels) map.set(panel.id, pictureShot(panel, board, dialog))
    return map
  }, [dialog, board])
  const pictures = useMemo(
    () =>
      dialog && board
        ? board.panels.filter((panel) => shots.get(panel.id)?.url || panelHasStagePicture(panel))
        : [],
    [dialog, board, shots],
  )
  const safePicture = pictures.length ? Math.min(pictureIndex, pictures.length - 1) : 0
  const picture = pictures[safePicture]
  const shownLines = dialog && board && picture ? pictureLines(dialog, board, picture) : []
  const pinned = !playingPictures && pinLineId ? shownLines.find((line) => line.id === pinLineId) : undefined
  const shotLineId = pinned
    ? pinned.id
    : playingPictures && aimLineId && shownLines.some((line) => line.id === aimLineId)
      ? aimLineId
      : playingPictures && spokenLineId
        ? spokenLineId
        : shownLines[0]?.id
  // Nahaufnahme: Spricht eine Figur, zeigt der Film sie nah; sonst das Bild der Zeile.
  const closeLineId = playingPictures ? spokenLineId || shotLineId : shotLineId
  const linePicture =
    dialog && board && picture && shotLineId
      ? watchPictureOnLine(dialog, board, picture, shownLines.map((line) => line.id), shotLineId)
      : null
  // Ein eigenes Regie-Bild (z. B. ganz dunkel, nur Augen) gilt über alle seine Zeilen: keine Nahaufnahme darüber.
  const closeLinePicture =
    dialog && board && picture && closeLineId && closeLineId !== shotLineId && shownLines.some((line) => line.id === closeLineId)
      ? watchPictureOnLine(dialog, board, picture, shownLines.map((line) => line.id), closeLineId)
      : linePicture
  const onOwnCopy =
    !!closeLinePicture?.url &&
    (board?.panels ?? []).some((panel) =>
      (panel.stageViewShots ?? []).some((view) => view.copy && !view.failed && view.url?.trim() === closeLinePicture.url),
    )
  const closeUp = onOwnCopy ? undefined : closeUpForLine(board, closeLineId)
  const shownPicture: WatchStill | null =
    dialog && board && picture
      ? closeUp
        ? closeUpStill(closeUp)
        : linePicture ?? (shots.get(picture.id) ?? pictureShot(picture, board, dialog))
      : null
  const mimicFace =
    shownPicture?.frame.kind === 'mimik'
      ? (
          (picture && board && dialog ? watchBase(dialog, board, picture.id)?.holder.stageMimicShots : undefined) ??
          picture?.stageMimicShots ??
          []
        ).find(
          (shot) =>
            shot.mood === shownPicture.frame.mood &&
            sameFigureName(shot.name, shownPicture.frame.name || ''),
        )
      : undefined
  const spokenLine = spokenLineId
    ? dialog?.sections.flatMap((item) => item.lines).find((item) => item.id === spokenLineId)
    : undefined
  const textLines = playingPictures && spokenLine ? [spokenLine] : pinned ? [pinned] : shownLines
  const thoughtLine = playingPictures
    ? spokenLine
    : textLines.length === 1 && textLines[0] && lineIsThought(textLines[0])
      ? textLines[0]
      : undefined
  const thoughtBubble =
    dialog && thoughtLine && lineIsThought(thoughtLine)
      ? thoughtBubbleForWatch(dialog, thoughtLine, shownPicture)
      : null
  // Handy-Einblendung: «Display:»-Zeilen erscheinen als Nachrichten auf einem Handy über dem Bild.
  const screenLine = textLines.length === 1 && textLines[0]?.onScreen ? textLines[0] : undefined
  const phoneMessages = (() => {
    if (!dialog || !screenLine) return []
    const sec = dialog.sections.find((item) => item.lines.some((line) => line.id === screenLine.id))
    if (!sec) return []
    const upTo = sec.lines.slice(0, sec.lines.findIndex((line) => line.id === screenLine.id) + 1)
    return upTo.filter((line) => line.onScreen).slice(-4)
  })()
  const speaksGerman = dialog
    ? storySpeaksGerman(
        dialog.sections.flatMap((section) => section.lines),
        dialog.targetLanguage,
        dialog.sourceLanguage,
      )
    : false
  const watchPanel =
    board && displayLine ? panelForDialogLine(board, displayLine.id, dialog) : undefined
  const watchUrl = watchPanel ? panelWatchUrl(watchPanel) : ''
  const displayImageUrl =
    watchUrl || displayLine?.imageUrl || section?.imageUrl || lastSection?.imageUrl

  const playContinuous = async (fromSection: number, fromLine: number) => {
    if (!dialog) return
    const langs = { target: dialog.targetLanguage, source: dialog.sourceLanguage }
    const german = storySpeaksGerman(
      dialog.sections.flatMap((section) => section.lines),
      langs.target,
      langs.source,
    )
    const map = buildSpeakerIndexMap(dialog.sections.flatMap((section) => section.lines))
    for (let si = fromSection; si < dialog.sections.length; si++) {
      const sec = dialog.sections[si]
      const startLi = si === fromSection ? fromLine : 0
      setSlideIndex(si)
      setLineIndex(startLi)
      const lines = german
        ? sec.lines.map((line) => {
            const speech = lineGermanPlayback(line, langs.target, langs.source)
            if (!speech) return line
            return {
              ...line,
              text: speech,
              birkenbihl: undefined,
              audioUrl: undefined,
              playbackText: speech,
              playbackLang: langs.source || 'de',
            }
          })
        : sec.lines
      // Mit Aufnahmen streicht der Karaoke-Balken selbst; das Wort-für-Wort-Leuchten würde die Seite nur ständig neu zeichnen.
      const stopped = await speakFrom(lines, map, startLi, rate, highlightWords && !(useCloudTts && cloudTtsReady), setLineIndex)
      if (stopped) break
      // Szenenwechsel: etwas länger durchatmen.
      if (si < dialog.sections.length - 1) await new Promise((done) => window.setTimeout(done, SCENE_PAUSE_MS))
    }
  }

  const endPictures = () => {
    playRun.current += 1
    setPlayingPictures(false)
    setAimLineId(null)
    setSpokenLineId(null)
    stop()
    bedRef.current?.pause()
  }

  const playPictures = async (from: number, fromLineId?: string) => {
    if (!dialog || !board || pictures.length === 0) return
    const run = ++playRun.current
    setPlayingPictures(true)
    const langs = { target: dialog.targetLanguage, source: dialog.sourceLanguage }
    const german = storySpeaksGerman(
      dialog.sections.flatMap((section) => section.lines),
      langs.target,
      langs.source,
    )
    const speakerMap = buildSpeakerIndexMap(dialog.sections.flatMap((section) => section.lines))
    try {
      const started = Date.now()
      while (!playPrepared.current && Date.now() - started < 120_000) {
        if (playRun.current !== run) return
        const waiting = await waitMs(300, () => playRun.current !== run)
        if (waiting || playRun.current !== run) return
      }
      const bed = getBed()
      await bed.prepare()
      bed.setMusic(musicOn)
      const firstLineId = dialog.sections[0]?.lines[0]?.id
      if (from <= 0 && (!fromLineId || fromLineId === firstLineId) && filmShowsBookends(dialog.filmBookends)) {
        setBookend('intro')
        if (musicOn) {
          bed.setMusic(true)
          bed.playMusic(await loadLibraryClip(bed, 'music', 'froehlich'))
        }
        skipBookend.current = false
        await waitMs(BOOKEND_INTRO_SEC * 1000, () => playRun.current !== run || skipBookend.current)
        if (playRun.current !== run) return
        if (castRoll.length && !skipBookend.current) {
          setBookend('cast')
          const castMs = (castRoll.length * CAST_CARD_SEC + 1.2) * 1000
          await waitMs(castMs, () => playRun.current !== run || skipBookend.current)
          if (playRun.current !== run) return
        }
        skipBookend.current = false
        setBookend(null)
      }
      const allLines = dialog.sections.flatMap((section) => section.lines)
      let reached = from <= 0
      let lastPicture = -1
      let lastScene = ''
      let lastRoom = ''
      for (const line of allLines) {
        if (playRun.current !== run) return
        const pictureAt = pictureIndexForLine(pictures, line.id, board, dialog)
        if (!reached) {
          if (fromLineId ? line.id === fromLineId : pictureAt >= from) reached = true
          else continue
        }
        if (pictureAt >= 0) setPictureIndex(pictureAt)
        setAimLineId(null)
        setSpokenLineId(line.id)
        const panel = pictures[pictureAt]
        const sceneTitle = panel ? board.scenes.find((scene) => scene.id === panel.sceneId)?.title : ''
        const heard = panel ? pictureHeard(dialog, panel, sceneTitle) : ''
        if (pictureAt !== lastPicture) {
          lastPicture = pictureAt
          const scene = panel ? board.scenes.find((item) => item.id === panel.sceneId) : undefined
          const sceneId = scene?.id ?? ''
          if (sceneId !== lastScene) {
            if (lastScene) {
              const skipped = await waitMs(SCENE_PAUSE_MS, () => playRun.current !== run)
              if (skipped) return
            }
            lastScene = sceneId
            if (sceneId) await warmPlayImages(scenePictureUrls(dialog, board, sceneId))
            bed.playMusic(await loadSceneMusic(bed, dialog.id, scene))
            // Nächste Szene schon jetzt laden, damit der Wechsel nicht wartet.
            const nextScene = board.scenes[board.scenes.findIndex((item) => item.id === sceneId) + 1]
            if (nextScene) {
              void warmPlayImages(scenePictureUrls(dialog, board, nextScene.id))
              void loadSceneMusic(bed, dialog.id, nextScene)
            }
          }
          const roomId = placeBedFromText(heard)
          if (roomId !== lastRoom) {
            lastRoom = roomId
            bed.playRoom(await loadLibraryClip(bed, 'room', roomId))
          }
        }
        const lineKind = inferDialogLineKind(line)
        const events = soundsForPicture(
          panel?.soundCue,
          line.nativeText,
          line.text,
          line.cueSound,
          panel?.stagePlaceKey,
          panel?.caption,
          sceneTitle,
        )
        const clips = events.length ? await loadLibraryClips(bed, 'foley', events) : []
        if (lineKind === 'narrator' && clips.length) bed.playFoley(clips)
        if (lineKind === 'action') {
            const hold = events.length ? actionHoldMs(events) : actionHoldMs([])
            if (clips.length) bed.playFoley(clips)
            const stopped = await waitMs(hold, () => playRun.current !== run)
            if (stopped) return
            continue
          }
          const ready = lineSpeechText(line, langs.target, langs.source).trim()
          const speech = (
            german
              ? lineGermanPlayback(line, langs.target, langs.source)
              : linePlaybackSpeech(line, langs.target, langs.source)
          ).trim()
          if (!speech) {
            const stopped = await waitMs(
              slideHoldMs(line, rate, langs.target, langs.source),
              () => playRun.current !== run,
            )
            if (stopped) return
            continue
          }
          bed.duck(true)
          const stopped = await speakFrom(
            [
              {
                ...line,
                text: speech,
                birkenbihl: undefined,
                glowWords: line.birkenbihl,
                audioUrl: german || !ready ? undefined : line.audioUrl,
                playbackText: german ? speech : undefined,
                playbackLang: german ? langs.source || 'de' : undefined,
              },
            ],
            speakerMap,
            0,
            rate,
            highlightWords && !(useCloudTts && cloudTtsReady),
          )
          bed.duck(false)
          if (stopped || playRun.current !== run) return
          const after = allLines[allLines.indexOf(line) + 1]
          if (after && pictureIndexForLine(pictures, after.id, board, dialog) === pictureAt) setAimLineId(after.id)
          const paused = await waitMs(linePauseMs(line, after, rate), () => playRun.current !== run)
          if (paused) return
      }
      if (playRun.current === run && filmShowsBookends(dialog.filmBookends)) {
        const bed = getBed()
        // Das letzte Bild bleibt kurz stehen, dann Schwarz mit Logo. Die Musik läuft weiter, der Raum-Ton geht.
        skipBookend.current = false
        const done = () => playRun.current !== run || skipBookend.current
        if (!(await waitMs(BOOKEND_HOLD_SEC * 1000, done))) {
          bed.playRoom(null)
          setBookendFade(false)
          setBookend('credits')
          if (!(await waitMs(BOOKEND_END_SEC * 1000, done))) {
            setBookendFade(true)
            bed.fadeOut(BOOKEND_FADE_SEC)
            await waitMs(BOOKEND_FADE_SEC * 1000, done)
          }
        }
        skipBookend.current = false
      }
    } finally {
      setBookend(null)
      setBookendFade(false)
      getBed().pause()
      if (playRun.current === run) {
        setPlayingPictures(false)
        setAimLineId(null)
        setSpokenLineId(null)
      }
    }
  }

  const goPrev = () => {
    if (pictures.length) {
      endPictures()
      setPictureIndex((i) => Math.max(0, i - 1))
      return
    }
    stop()
    if (!dialog || !section) return
    if (lineIndex > 0) {
      setLineIndex((i) => i - 1)
      return
    }
    if (slideIndex > 0) {
      const prev = dialog.sections[slideIndex - 1]
      setSlideIndex((i) => i - 1)
      setLineIndex(Math.max(0, prev.lines.length - 1))
    }
  }

  const goNext = () => {
    if (pictures.length) {
      endPictures()
      setPictureIndex((i) => Math.min(pictures.length - 1, i + 1))
      return
    }
    stop()
    if (!dialog || !section) return
    if (lineIndex < section.lines.length - 1) {
      setLineIndex((i) => i + 1)
      return
    }
    if (slideIndex < dialog.sections.length - 1) {
      setSlideIndex((i) => i + 1)
      setLineIndex(0)
    }
  }

  const goToStart = () => {
    if (pictures.length) {
      endPictures()
      setPictureIndex(0)
      return
    }
    stop()
    setSlideIndex(0)
    setLineIndex(0)
  }

  const canGoPrev = pictures.length ? safePicture > 0 : slideIndex > 0 || lineIndex > 0
  const canGoNext = pictures.length
    ? safePicture < pictures.length - 1
    : Boolean(
        dialog &&
          section &&
          (lineIndex < section.lines.length - 1 || slideIndex < dialog.sections.length - 1),
      )

  const allLines = dialog?.sections.flatMap((s) => s.lines) ?? []
  const speechLines = allLines.filter(
    (l) => inferDialogLineKind(l) !== 'action' && Boolean(lineSpeechText(l).trim()),
  )
  const soundLineCount = allLines.length - speechLines.length
  const lineNeedsAudio = (l: (typeof allLines)[number]) =>
    Boolean(lineSpeechText(l)) && (!l.audioUrl || speechTextDiffersFromLineText(l))
  const audioReadyCount = speechLines.filter(
    (l) => l.audioUrl && !speechTextDiffersFromLineText(l),
  ).length
  const audioLine =
    speechLines.length > 0
      ? `${audioReadyCount}/${speechLines.length} Sprachzeilen gespeichert${
          soundLineCount > 0 ? ` (${soundLineCount} Geräuschzeilen ohne Stimme)` : ''
        }`
      : ''
  const audioComplete = speechLines.length === 0 || audioReadyCount >= speechLines.length
  const hasStoredAudio = allLines.some((l) => l.audioUrl)
  const exportError = useMemo(() => {
    if (!dialog) return null
    const lines = dialog.sections.flatMap((s) => s.lines).filter((l) => lineSpeechText(l))
    if (lines.length === 0) return t('slideshow.noLines')
    const missing = lines.filter((l) => lineNeedsAudio(l)).length
    if (missing > 0) {
      return t('slideshow.missingAudio', { count: missing })
    }
    return null
  }, [dialog, t])

  const scriptDisplayOptions = {
    showTargetText,
    showRomanization,
    showTranslation,
  }

  const savedLine = (item: Dialog) => {
    const lines = item.sections.flatMap((section) => section.lines)
    const speech = lines.filter(
      (line) => inferDialogLineKind(line) !== 'action' && Boolean(lineSpeechText(line).trim()),
    )
    const saved = speech.filter(
      (line) => line.audioUrl && lineSpeechText(line) && !speechTextDiffersFromLineText(line),
    ).length
    const sounds = lines.length - speech.length
    const extra = sounds > 0 ? ` (${sounds} Geräuschzeilen ohne Stimme)` : ''
    return `${saved}/${speech.length} Sprachzeilen gespeichert${extra}`
  }

  const runEnsureAudio = async (force: boolean) => {
    if (!dialog || !cloudTtsReady) return
    setAudioBusy(true)
    setAudioStatus('')
    const lineIds = dialog.sections.flatMap((section) => section.lines).flatMap((line) => {
      if (inferDialogLineKind(line) === 'action') return []
      if (!lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()) return []
      if (!force && line.audioUrl && !speechTextDiffersFromLineText(line)) return []
      return [line.id]
    })
    try {
      const result = await runAudioEnsurePass({
        dialog,
        rate,
        force,
        lineIds,
        onDialog: (next) => {
          setDialog(next)
          setAudioStatus(savedLine(next))
        },
      })
      const ready = savedLine(result.dialog)
      setAudioStatus(result.message ? `${ready}. ${result.message}` : ready)
    } catch (err) {
      setAudioStatus(err instanceof Error ? err.message : t('slideshow.audioFail'))
    } finally {
      setAudioBusy(false)
    }
  }

  const handleEnsureAudio = async () => {
    if (!dialog || !cloudTtsReady) return
    const missing = allLines.filter((l) => lineNeedsAudio(l)).length
    if (missing === 0) {
      setAudioStatus(audioLine || t('slideshow.ready'))
      return
    }
    if (!(await confirmCost(estimateMissingTts(dialog, t)))) return
    await runEnsureAudio(false)
  }

  const handleRegenerateAudio = async () => {
    if (!dialog || !cloudTtsReady) return
    const withSpeech = allLines.filter((l) => lineSpeechText(l)).length
    if (withSpeech === 0) return
    if (!(await confirmCost(estimateRegenerateTts(dialog, t)))) return
    await runEnsureAudio(true)
  }

  useEffect(() => {
    setMusicOn(getPlayMusic())
  }, [])

  /** Ein Knopf für Abspielen und Anhalten, auch für Leertaste und Tippen. */
  const togglePlay = () => {
    if (!dialog) return
    if (pictures.length) {
      if (playingPictures || speaking) endPictures()
      else void playPictures(safePicture, pinned?.id)
      return
    }
    if (speaking) {
      stop()
      return
    }
    if (atSectionEnd && slideIndex >= dialog.sections.length - 1) return
    if (atSectionEnd && slideIndex < dialog.sections.length - 1) {
      setSlideIndex((i) => i + 1)
      setLineIndex(0)
      void playContinuous(slideIndex + 1, 0)
    } else {
      void playContinuous(slideIndex, lineIndex)
    }
  }

  // Bedienung blendet sich aus, Bild und Untertitel bleiben.
  const [uiShown, setUiShown] = useState(true)
  const hideTimer = useRef<number | undefined>(undefined)
  // Nicht ausblenden, solange die Maus auf der Bedienung ist oder dort etwas gewählt wird.
  const hideLater = () => {
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => {
      const busy = document.querySelector(
        '.slideshow-top:hover, .slideshow-controls--dock:hover, .slideshow-tools:hover, .slideshow-sub-tools:hover',
      )
      const focused = document.activeElement?.closest('.slideshow-top, .slideshow-controls--dock, .slideshow-tools')
      const typing = focused && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '')
      if (busy || typing) hideLater()
      else setUiShown(false)
    }, UI_HIDE_MS)
  }
  const showUi = () => {
    setUiShown(true)
    hideLater()
  }
  const hideUi = () => {
    window.clearTimeout(hideTimer.current)
    setUiShown(false)
  }
  useEffect(() => {
    hideLater()
    return () => window.clearTimeout(hideTimer.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [subOff, setSubOff] = useState(() => readLocal(SUB_OFF_KEY) === '1')
  const [subScale, setSubScale] = useState(() => clampSubScale(Number(readLocal(SUB_SCALE_KEY)) || 1))
  useEffect(() => writeLocal(SUB_OFF_KEY, subOff ? '1' : ''), [subOff])
  useEffect(() => writeLocal(SUB_SCALE_KEY, String(subScale)), [subScale])
  const swipe = useRef<{ x: number; y: number } | null>(null)

  // Beim Abspielen bleibt der Bildschirm an (Handy, Tablet, Laptop).
  const isPlaying = playingPictures || speaking
  useEffect(() => {
    if (!isPlaying || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const grab = () => {
      if (gone || document.visibilityState !== 'visible') return
      navigator.wakeLock
        .request('screen')
        .then((next) => {
          if (gone) void next.release()
          else lock = next
        })
        .catch(() => {})
    }
    grab()
    // Nach dem Wechsel in einen anderen Tab gibt der Browser die Sperre frei: zurück holen.
    document.addEventListener('visibilitychange', grab)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', grab)
      void lock?.release().catch(() => {})
    }
  }, [isPlaying])

  // Die Seite passt immer ins Fenster: kein Hineinzoomen des Browsers (das Bild selbst lässt sich zoomen).
  const [zoomedIn, setZoomedIn] = useState(false)
  useEffect(() => {
    const blockZoom = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault()
    }
    window.addEventListener('wheel', blockZoom, { passive: false })
    const view = window.visualViewport
    const check = () => setZoomedIn(Boolean(view && view.scale > 1.02))
    check()
    view?.addEventListener('resize', check)
    return () => {
      window.removeEventListener('wheel', blockZoom)
      view?.removeEventListener('resize', check)
    }
  }, [])
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {})
    else void document.documentElement.requestFullscreen?.().catch(() => {})
  }
  const keys = useRef({ play: () => {}, prev: () => {}, next: () => {}, show: () => {}, full: () => {} })
  useEffect(() => {
    keys.current = { play: togglePlay, prev: goPrev, next: goNext, show: showUi, full: toggleFullscreen }
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null
      if (el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))) return
      if (event.key === ' ' || event.key === 'k') {
        event.preventDefault()
        keys.current.play()
      } else if (event.key === 'f' || event.key === 'F') keys.current.full()
      else if (event.key === 'ArrowRight') keys.current.next()
      else if (event.key === 'ArrowLeft') keys.current.prev()
      keys.current.show()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // Eingebettet im Editor: Der Editor sagt, wohin; die Seite meldet, welche Zeile gerade läuft.
  const embedRun = useRef<(data: { type?: string; lineId?: string }) => void>(() => {})
  useEffect(() => {
    embedRun.current = (data) => {
      if (!dialog) return
      if (data.type === 'zebla-toggle') {
        togglePlay()
        return
      }
      if (data.type === 'zebla-reload') {
        if (id) void api.dialogs.get(id).then(({ dialog: next }) => takeDialog(next)).catch(() => {})
        return
      }
      if (data.type !== 'zebla-goto' || !data.lineId) return
      const lineId = data.lineId
      if (pictures.length && board) {
        endPictures()
        const at = pictureIndexForLine(pictures, lineId, board, dialog)
        if (at >= 0) setPictureIndex(at)
        setPinLineId(lineId)
        return
      }
      stop()
      const si = dialog.sections.findIndex((item) => item.lines.some((line) => line.id === lineId))
      if (si < 0) return
      const li = dialog.sections[si]!.lines.findIndex((line) => line.id === lineId)
      if (si !== slideIndex) pendingLineIndex.current = li
      setSlideIndex(si)
      setLineIndex(li)
    }
  })
  useEffect(() => {
    if (!embedded) return
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== window.parent) return
      const data = event.data as { type?: string; lineId?: string } | null
      if (data && typeof data === 'object') embedRun.current(data)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
  const reportLineId = playingPictures
    ? spokenLineId
    : pictures.length
      ? (pinned?.id ?? shownLines[0]?.id ?? null)
      : (displayLine?.id ?? null)
  const reportPlaying = playingPictures || speaking
  const ready = Boolean(dialog)
  useEffect(() => {
    if (!embedded || !ready) return
    window.parent.postMessage({ type: 'zebla-player', lineId: reportLineId, playing: reportPlaying }, window.location.origin)
  }, [ready, reportLineId, reportPlaying])

  if (loading) {
    return (
      <div className="slideshow-page page-center">
        <p className="muted">{t('common.loading')}</p>
      </div>
    )
  }

  if (!dialog || dialog.sections.length === 0 || !section) {
    return (
      <div className="slideshow-page page-center">
        <p>{t('slideshow.noDialog')}</p>
        <Link to={isPublic ? '/explore' : '/'}>{t('nav.back')}</Link>
      </div>
    )
  }

  const backHref = isPublic
    ? `/share/${encodeURIComponent(shareToken!)}`
    : `/dialog/${dialog.id}`

  const uiVisible = uiShown || toolsOpen
  return (
    <div
      className={`slideshow-page slideshow-v2${uiVisible ? '' : ' is-ui-hidden'}${embedded ? ' is-embed' : ''}`}
      onMouseMove={showUi}
      onKeyDown={showUi}
      onChange={showUi}
      onPointerDown={(event) => {
        // Klick auf die Bedienung hält sie offen; der Klick ins Bild schaltet selbst um.
        if ((event.target as HTMLElement).closest('.slideshow-image-wrap')) return
        showUi()
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0]
        swipe.current = touch ? { x: touch.clientX, y: touch.clientY } : null
      }}
      onTouchMove={(event) => {
        const touch = event.touches[0]
        const start = swipe.current
        if (!touch || !start) return
        // Von rechts hereinwischen: Bedienung zeigen.
        if (start.x > window.innerWidth - 48 && start.x - touch.clientX > 30) {
          swipe.current = null
          showUi()
        }
      }}
    >
      <div className="slideshow-top">
      <div className="slideshow-topbar">
        <Link to={backHref} className="btn btn-ghost slideshow-back">
          {isPublic ? t('slideshow.backPublic') : t('nav.edit')}
        </Link>
        <span className="slideshow-title">{dialog.title}</span>
        <Link
          to={`${shareToken ? `/share/${shareToken}/ueben` : `/dialog/${dialog.id}/ueben`}${sprache ? `?sprache=${sprache}` : ''}`}
          className="btn btn-ghost btn-sm slideshow-practice"
        >
          Üben
        </Link>
        <span className="slideshow-counter">
          {pictures.length
            ? t('slideshow.picture', { current: safePicture + 1, total: pictures.length })
            : t('slideshow.section', {
                current: slideIndex + 1,
                total: dialog.sections.length,
              })}
        </span>
        {document.fullscreenEnabled ? (
          <button
            type="button"
            className="slideshow-gear"
            aria-label={fullscreen ? t('slideshow.fullscreenOff') : t('slideshow.fullscreen')}
            title={`${fullscreen ? t('slideshow.fullscreenOff') : t('slideshow.fullscreen')} (F)`}
            onClick={toggleFullscreen}
          >
            {fullscreen ? '🗗' : '⛶'}
          </button>
        ) : null}
        <button
          type="button"
          className="slideshow-gear"
          aria-label={t('slideshow.settings')}
          title={t('slideshow.settings')}
          aria-expanded={toolsOpen}
          onClick={() => setToolsOpen((open) => !open)}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path
              fill="currentColor"
              d="M19.4 13.5a7.4 7.4 0 0 0 .1-1.5 7.4 7.4 0 0 0-.1-1.5l2-1.6a.5.5 0 0 0 .1-.6l-1.9-3.3a.5.5 0 0 0-.6-.2l-2.4 1a7.2 7.2 0 0 0-2.6-1.5l-.4-2.5a.5.5 0 0 0-.5-.4h-3.8a.5.5 0 0 0-.5.4l-.4 2.5a7.2 7.2 0 0 0-2.6 1.5l-2.4-1a.5.5 0 0 0-.6.2L2.4 8.3a.5.5 0 0 0 .1.6l2 1.6a7.4 7.4 0 0 0 0 3l-2 1.6a.5.5 0 0 0-.1.6l1.9 3.3a.5.5 0 0 0 .6.2l2.4-1a7.2 7.2 0 0 0 2.6 1.5l.4 2.5a.5.5 0 0 0 .5.4h3.8a.5.5 0 0 0 .5-.4l.4-2.5a7.2 7.2 0 0 0 2.6-1.5l2.4 1a.5.5 0 0 0 .6-.2l1.9-3.3a.5.5 0 0 0-.1-.6l-2-1.6ZM12 15.5A3.5 3.5 0 1 1 12 8a3.5 3.5 0 0 1 0 7.5Z"
            />
          </svg>
        </button>
      </div>

      {ttsHint && <div className="alert alert-warn slideshow-tts-hint">{ttsHint}</div>}
      {playNote ? <p className="muted slideshow-setting">{playNote}</p> : null}
      {zoomedIn ? <div className="alert alert-warn slideshow-tts-hint">{t('slideshow.zoomedIn')}</div> : null}
      </div>

      {toolsOpen ? (
      <div className="slideshow-tools panel">
      {!isPublic ? <LanguageSwitcher className="lang-switcher--slideshow" /> : null}
      <div className="slideshow-settings panel">
        {!isPublic && (
        <label className="checkbox-label slideshow-setting">
          <input
            type="checkbox"
            checked={useCloudTts}
            onChange={(e) => {
              const on = e.target.checked
              setUseCloudTtsState(on)
              setUseCloudTts(on)
            }}
          />
          <span>
            {t('slideshow.cloudTts')}{' '}
            <span className="muted slideshow-setting-hint">
              {t('slideshow.cloudTtsHint')}
            </span>
          </span>
        </label>
        )}
        {!isPublic && (
          <fieldset className="slideshow-script-toggles">
            <legend>{t('slideshow.voiceGoogle')} / {t('slideshow.voiceEleven')}</legend>
            <label className="checkbox-label slideshow-setting">
              <input
                type="radio"
                name="speech-engine"
                checked={(dialog.speechEngine ?? 'elevenlabs') === 'google'}
                onChange={() => {
                  void api.dialogs.update(dialog.id, { speechEngine: 'google' }).then(({ dialog: next }) => takeDialog(next))
                }}
              />
              <span>{t('slideshow.voiceGoogle')}</span>
            </label>
            <label className="checkbox-label slideshow-setting">
              <input
                type="radio"
                name="speech-engine"
                checked={(dialog.speechEngine ?? 'elevenlabs') !== 'google'}
                onChange={() => {
                  void api.dialogs.update(dialog.id, { speechEngine: 'elevenlabs' }).then(({ dialog: next }) => takeDialog(next))
                }}
              />
              <span>{t('slideshow.voiceEleven')}</span>
            </label>
            <p className="muted slideshow-setting">
              {displayLine?.audioVoice?.model && displayLine.audioVoice.voiceLabel
                ? t('slideshow.voiceHeard', {
                    engine: displayLine.audioVoice.engine === 'elevenlabs' ? t('slideshow.voiceEleven') : t('slideshow.voiceGoogle'),
                    model: displayLine.audioVoice.model,
                    voice: displayLine.audioVoice.voiceLabel,
                  })
                : t('slideshow.voiceUnknown')}
            </p>
            {dialog.targetLanguage.toLowerCase() === 'fa-af' ? (
              <p className="muted slideshow-setting">{t('slideshow.dariVoice')}</p>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={audioBusy || speaking || exportBusy || hearBusy || !displayLine || viewingFassung}
              onClick={() => void hearBoth()}
            >
              {hearBusy ? t('slideshow.wait') : t('slideshow.hearBoth')}
            </button>
          </fieldset>
        )}
        <label className="checkbox-label slideshow-setting">
          <input
            type="checkbox"
            checked={musicOn}
            onChange={(e) => {
              const on = e.target.checked
              setMusicOn(on)
              setPlayMusic(on)
              getBed().setMusic(on)
            }}
          />
          <span>{t('slideshow.music')}</span>
        </label>
        {!isPublic && picture && board ? (
          <p className="slideshow-setting muted">
            {t('slideshow.musicHint')}:{' '}
            {musicMoodLabel(moodForScene(board.scenes.find((item) => item.id === picture.sceneId)))}
          </p>
        ) : null}
        {!useCloudTts && (
          <p className="muted slideshow-setting-note">{t('slideshow.windowsTts')}</p>
        )}
      </div>

      {useCloudTts && ttsError && !isPublic && (
        <div className="alert alert-error slideshow-tts-hint">
          {shownError(ttsError, t)}
          {(ttsError.includes('Vertex AI User') || ttsError.includes('Service-Account')) && (
            <p style={{ marginTop: '0.5rem', marginBottom: 0 }}>
              <a
                href="https://console.cloud.google.com/iam-admin/iam?project=zebla-f517e"
                target="_blank"
                rel="noreferrer"
                style={{ color: 'inherit' }}
              >
                IAM: Rolle „Vertex AI User“ vergeben →
              </a>
            </p>
          )}
          {ttsError.includes('Vertex AI') &&
            !ttsError.includes('Vertex AI User') &&
            !ttsError.includes('Service-Account') && (
              <p style={{ marginTop: '0.5rem', marginBottom: 0 }}>
                <a
                  href="https://console.cloud.google.com/apis/library/aiplatform.googleapis.com?project=zebla-f517e"
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'inherit' }}
                >
                  Vertex AI API aktivieren →
                </a>
              </p>
            )}
        </div>
      )}
      {useCloudTts && cloudTtsReady && !ttsError && !isPublic && (
        <div className="slideshow-cloud-tts">
          {t('slideshow.cloudTts')}
          {(dialog.speechEngine ?? 'elevenlabs') === 'google'
            ? dialog.targetLanguage.startsWith('fa')
              ? ' (Gemini)'
              : ' (Google)'
            : ' (ElevenLabs)'}
          {audioLine && <span className="slideshow-audio-count"> {audioLine}</span>}
        </div>
      )}

      {audioStatus && audioStatus !== audioLine && !isPublic && (
        <div className="alert alert-warn slideshow-tts-hint">{audioStatus}</div>
      )}

      {!isPublic ? (
        <VoiceAlignButton
          dialog={dialog}
          disabled={audioBusy || speaking || exportBusy}
          onDialog={setDialog}
        />
      ) : null}

      {!isPublic && useCloudTts && cloudTtsReady && !ttsError && (
        <div className="slideshow-export-block">
          <div className="slideshow-export-bar">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={audioBusy || speaking || exportBusy || audioComplete}
              onClick={() => void handleEnsureAudio()}
            >
              {audioBusy ? t('slideshow.audioBusy') : audioComplete ? t('slideshow.ready') : t('slideshow.prepareAudio')}
            </button>
            {hasStoredAudio && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={audioBusy || speaking || exportBusy}
                onClick={() => void handleRegenerateAudio()}
                title={t('slideshow.regenerateAudio')}
              >
                {audioBusy ? t('slideshow.audioBusy') : t('slideshow.regenerateAudio')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={exportBusy || speaking}
              onClick={() => exportDialogText(dialog)}
            >
              {t('slideshow.exportTxt')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={exportBusy || speaking}
              onClick={() => exportDialogJson(dialog)}
            >
              {t('slideshow.exportJson')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={exportBusy || speaking || !!exportError}
              title={exportError ?? undefined}
              onClick={async () => {
                setExportBusy(true)
                setExportStatus('')
                setAudioStatus('')
                try {
                  const { exportDialogMp3 } = await import('../utils/exportDialogMedia')
                  await exportDialogMp3(dialog, {
                    rate,
                    ...scriptDisplayOptions,
                    targetLanguage: dialog.targetLanguage,
                    nativeLanguage: dialog.sourceLanguage,
                    onProgress: setExportStatus,
                  })
                } catch (err) {
                  setAudioStatus(err instanceof Error ? err.message : t('common.error'))
                } finally {
                  setExportBusy(false)
                  setExportStatus('')
                }
              }}
            >
              {t('slideshow.exportMp3')}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={exportBusy || speaking || !!exportError}
              title={exportError ?? undefined}
              onClick={async () => {
                setExportBusy(true)
                setExportStatus('')
                setAudioStatus('')
                try {
                  const { exportDialogMp4 } = await import('../utils/exportDialogMedia')
                  await exportDialogMp4(dialog, {
                    rate,
                    ...scriptDisplayOptions,
                    targetLanguage: dialog.targetLanguage,
                    nativeLanguage: dialog.sourceLanguage,
                    onProgress: setExportStatus,
                    ...(filmShowsBookends(dialog.filmBookends)
                      ? {
                          bookend: {
                            title: displayFilmTitle(dialog.filmTitles?.[(dialog.targetLanguage ?? '').toLowerCase()] || dialog.title),
                            credits: t('slideshow.credits'),
                          },
                        }
                      : {}),
                  })
                } catch (err) {
                  setAudioStatus(err instanceof Error ? err.message : t('common.error'))
                } finally {
                  setExportBusy(false)
                  setExportStatus('')
                }
              }}
            >
              {t('slideshow.exportMp4')}
            </button>
          </div>
          <p className="muted slideshow-export-info">
            {t('slideshow.exportInfo', { rate: rate.toFixed(2) })}
          </p>
          {exportStatus && (
            <p className="muted slideshow-export-info">{exportStatus}</p>
          )}
        </div>
      )}

      {!isPublic && useCloudTts && cloudTtsReady && !ttsError && (
        <SlideshowVoicePanel
          dialog={dialog}
          setDialog={setDialog}
          disabled={audioBusy || speaking || exportBusy}
          onStatus={setAudioStatus}
        />
      )}
      </div>
      ) : null}

      {costPending && !isPublic && (
        <CostConfirmDialog
          estimate={costPending.estimate}
          onConfirm={() => closeCost(true)}
          onCancel={() => closeCost(false)}
        />
      )}

      <div className="slideshow-body">
      <div className="slideshow-stage">
        {bookend && dialog ? (
          <div className={`slideshow-bookend slideshow-bookend--${bookend}${bookendFade ? ' is-fading' : ''}`}>
            {bookend === 'cast' ? (
              <div className="slideshow-cast" aria-label={displayFilmTitle(dialog.title)}>
                <p className="slideshow-cast-title">{displayFilmTitle(dialog.title)}</p>
                {castRoll.map((card, i) => (
                  <figure
                    key={card.name}
                    className={`slideshow-cast-card${i % 2 ? ' is-low' : ''}`}
                    style={{ animationDelay: `${i * CAST_CARD_SEC}s`, animationDuration: `${CAST_CARD_SEC * 2}s` }}
                  >
                    {card.portrait ? (
                      <CardFace url={card.url} shape="tall" share={card.faceShare} className="slideshow-cast-face" />
                    ) : (
                      <img src={card.url} alt="" style={card.focus ? { objectPosition: card.focus } : undefined} />
                    )}
                    <figcaption>{card.name}</figcaption>
                  </figure>
                ))}
              </div>
            ) : bookend === 'intro' ? (
              <>
                <h1 className="slideshow-bookend-title" lang={dialog.targetLanguage}>
                  {displayFilmTitle(dialog.filmTitles?.[(dialog.targetLanguage ?? '').toLowerCase()] || dialog.title)}
                </h1>
                <img className="slideshow-bookend-logo" src="/icon-512.png" alt="Zebla" />
              </>
            ) : (
              <>
                <img className="slideshow-bookend-logo" src="/zebotools-logo.png" alt="zebotools" />
                <p className="slideshow-bookend-more">{t('slideshow.credits')}</p>
              </>
            )}
            <button
              type="button"
              className="slideshow-bookend-skip"
              onClick={(e) => {
                e.stopPropagation()
                skipBookend.current = true
              }}
            >
              {t('slideshow.skip')} ⏭
            </button>
          </div>
        ) : null}
        <div
          className="slideshow-image-wrap"
          onClick={() => (uiShown ? hideUi() : showUi())}
        >
          <PinchZoomSurface className="slideshow-image-zoom">
            {shownPicture?.url ? (
              <SceneZoom
                url={shownPicture.url}
                frame={shownPicture.frame}
                alt={picture?.caption || 'Bild'}
                playing={playingPictures}
                motion={playingPictures ? shownPicture.motion : undefined}
                durationMs={spokenLine ? shotDurationMs(spokenLine) : shownPicture.motion?.durationMs}
                alive={
                  living &&
                  ((shownPicture.frame.kind === 'mimik' &&
                    !isAnimalFigure(dialog, shownPicture.frame.name || '')) ||
                    shownPicture.frame.kind !== 'mimik')
                }
                overlays={
                  shownPicture.frame.kind !== 'mimik'
                    ? speakerOverlays(
                        board,
                        shownPicture.url,
                        (playingPictures
                          ? spokenLine
                          : dialog?.sections.flatMap((item) => item.lines).find((item) => item.id === shotLineId)
                        )?.speaker,
                      )
                    : undefined
                }
                blinks={
                  living && shownPicture.frame.kind !== 'mimik'
                    ? widePiecesAt(board, shownPicture.url, undefined).blinks
                    : undefined
                }
                patches={
                  shownPicture.frame.kind === 'mimik'
                    ? {
                        blink: mimicFace?.patches?.blink,
                        gaze: mimicFace?.patches?.gaze,
                        mouthClosed:
                          shownPicture.frame.mood === 'spricht' ? mimicFace?.patches?.mouthClosed : undefined,
                        mouthRound:
                          shownPicture.frame.mood === 'spricht' ? mimicFace?.patches?.mouthRound : undefined,
                        hand: shownPicture.frame.mood === 'spricht' ? mimicFace?.patches?.hand : undefined,
                      }
                    : spokenLine
                      ? (() => {
                          // Ganzes Bild: zuerst das Mund-Stück dieser Person auf genau diesem Bild.
                          const wideMouth = widePiecesAt(board, shownPicture.url, spokenLine.speaker).mouth
                          if (wideMouth || shownPicture.frame.kind !== 'halbnah') return { mouthOpen: wideMouth }
                          const bench = (picture && board
                            ? watchBase(dialog, board, picture.id)?.holder.stageBenchMouths ?? []
                            : []
                          ).find(
                            (shot) =>
                              Boolean(shot.patch) &&
                              sameFigureName(shot.name, spokenLine.speaker) &&
                              !isAnimalFigure(dialog, shot.name),
                          )
                          return { mouthOpen: bench?.patch, mouthRound: bench?.round }
                        })()
                      : undefined
                }
                // Der Mund bewegt sich nur bei der Person, die gerade spricht. Beim Erzähler bleibt er zu.
                mouthOpen={Boolean(
                  mouthOpen &&
                    speaking &&
                    spokenLine &&
                    activeLineId === spokenLine.id &&
                    (shownPicture.frame.kind !== 'mimik' ||
                      sameFigureName(shownPicture.frame.name || '', spokenLine.speaker || '')),
                )}
                mouthRound={
                  speaking && spokenLine && activeLineId === spokenLine.id
                    ? mouthRoundAt(spokenLine.text, highlightIndex)
                    : false
                }
                moves={
                  living && board && dialog
                    ? movePiecesAt(
                        board.panels.flatMap((item) => item.stageMoves ?? []),
                        shownPicture.url,
                        playingPictures && spokenLineId ? spokenLineId : shotLineId,
                        dialog.sections.flatMap((section) => section.lines.map((line) => line.id)),
                      )
                    : undefined
                }
                talking={Boolean(
                  speaking &&
                    spokenLine &&
                    activeLineId === spokenLine.id &&
                    sameFigureName(shownPicture.frame.name || '', spokenLine.speaker || ''),
                )}
                bubble={thoughtBubble}
              />
            ) : pictures.length && picture ? (
              <FilmStillPicture
                dialogId={dialog.id}
                panel={picture}
                interactive={false}
                watch
                stageLooks={dialog.stageLooks}
              />
            ) : watchPanel && !watchUrl && panelHasStagePicture(watchPanel) && displayLine ? (
              <FilmStillPicture
                dialogId={dialog.id}
                panel={watchPanel}
                interactive={false}
                watch
                stageLooks={dialog.stageLooks}
              />
            ) : displayImageUrl && displayLine ? (
              <SlideshowKenBurnsImage
                imageUrl={displayImageUrl}
                speaker={displayLine.speaker}
                lineText={displayLine.text}
                rate={rate}
                animate={speaking && activeLineId === displayLine.id}
              />
            ) : (
              <div className="slideshow-image-placeholder">
                <p>{section.title}</p>
              </div>
            )}
          </PinchZoomSurface>
          {phoneMessages.length ? (
            <PhoneOverlay
              key={phoneMessages[0]?.id}
              messages={phoneMessages}
              currentId={screenLine?.id}
              showTranslation={showTranslation}
            />
          ) : null}
        </div>

        {subOff ? (
          <button type="button" className="slideshow-sub-show" onClick={() => setSubOff(false)} title={t('slideshow.subShow')}>
            {t('slideshow.subShow')}
          </button>
        ) : (
        <div className="slideshow-sub" style={{ ['--sub-scale' as string]: String(subScale) }}>
        <div className="slideshow-sub-tools" role="group" aria-label={t('slideshow.subTools')}>
          <button type="button" onClick={() => setSubScale((v) => clampSubScale(v - 0.15))} aria-label={t('slideshow.subSmaller')} title={t('slideshow.subSmaller')}>−</button>
          <button type="button" onClick={() => setSubScale((v) => clampSubScale(v + 0.15))} aria-label={t('slideshow.subBigger')} title={t('slideshow.subBigger')}>+</button>
          <button type="button" onClick={() => setSubOff(true)} aria-label={t('slideshow.subHide')} title={t('slideshow.subHide')}>_</button>
        </div>
        <PinchZoomSurface className="slideshow-preview">
          {speaksGerman ? (
            <p className="slideshow-german-fallback">
              {t('slideshow.speaksSource', {
                lang: languageLabel(dialog.sourceLanguage || 'de'),
              })}{' '}
              {!isPublic ? (
                <Link to={`/dialog/${dialog.id}`} className="btn btn-primary">
                  {t('editor.makeTarget')}
                </Link>
              ) : null}
            </p>
          ) : null}
          {pictures.length ? (
            textLines.length > 0 ? (
              // Untertitel: nur die Zeile, die gerade dran ist.
              textLines.slice(0, 1).map((line) => (
                <div
                  key={line.id}
                  className={`slideshow-preview-line ${
                    spokenLineId === line.id || activeLineId === line.id ? 'is-active' : ''
                  }`}
                >
                  <PlayBeat
                    line={line}
                    speaker={line.speaker}
                    targetLanguage={dialog.targetLanguage}
                    sourceLanguage={dialog.sourceLanguage}
                    highlightIndex={speaking && activeLineId === line.id ? highlightIndex : null}
                    karaoke={highlightWords && useCloudTts && cloudTtsReady}
                    showTarget={showTargetText}
                    showGerman={showTranslation}
                    showRomanization={showRomanization}
                  />
                </div>
              ))
            ) : (
              <p className="muted">{t('slideshow.noLine')}</p>
            )
          ) : atSectionEnd && !dialogFinished ? (
            <p className="slideshow-done-hint">{t('slideshow.sectionEnd')}</p>
          ) : previewLines.length > 0 ? (
            previewLines.map((line) => (
              <div
                key={line.id}
                className={`slideshow-preview-line ${activeLineId === line.id ? 'is-active' : ''}`}
              >
                <PlayBeat
                  line={line}
                  speaker={line.speaker}
                  highlightIndex={speaking && activeLineId === line.id ? highlightIndex : null}
                  karaoke={highlightWords && useCloudTts && cloudTtsReady}
                  targetLanguage={dialog.targetLanguage}
                  sourceLanguage={dialog.sourceLanguage}
                  showTarget={showTargetText}
                  showGerman={showTranslation}
                  showRomanization={showRomanization}
                />
              </div>
            ))
          ) : null}
        </PinchZoomSurface>
        </div>
        )}
      </div>

      <div className="slideshow-controls slideshow-controls--dock slideshow-rail">
        <div className="slideshow-nav-row">
          <button
            type="button"
            className="btn btn-secondary slideshow-nav-btn"
            onClick={goToStart}
            aria-label={t('slideshow.start')}
            title={t('slideshow.start')}
          >
            ⏮
          </button>
          <button
            type="button"
            className="btn btn-secondary slideshow-nav-btn"
            disabled={!canGoPrev}
            onClick={goPrev}
            aria-label={t('slideshow.prev')}
          >
            ←
          </button>
          <button
            type="button"
            className="btn btn-primary slideshow-play-btn"
            onClick={togglePlay}
            disabled={!pictures.length && !speaking && atSectionEnd && slideIndex >= dialog.sections.length - 1}
            aria-label={playingPictures || speaking ? t('slideshow.pause') : t('slideshow.play')}
            title={`${playingPictures || speaking ? t('slideshow.pause') : t('slideshow.play')} (Leertaste)`}
          >
            {playingPictures || speaking ? '⏸' : '▶'}
          </button>
          <button
            type="button"
            className="btn btn-secondary slideshow-nav-btn"
            disabled={!canGoNext}
            onClick={goNext}
            aria-label={t('slideshow.next')}
          >
            →
          </button>
        </div>
        <div className="slideshow-playback-row">
          {filmLangs.length > 1 ? (
            <label className="slideshow-lang-pick">
              <span aria-hidden="true">🌍</span>
              <select
                aria-label={t('slideshow.filmLang')}
                value={(sprache || filmLangs[0]).toLowerCase()}
                onChange={(e) => {
                  stop()
                  const code = e.target.value
                  const next = new URLSearchParams(searchParams)
                  if (code === filmLangs[0].toLowerCase()) next.delete('sprache')
                  else next.set('sprache', code)
                  setSearchParams(next, { replace: true })
                }}
              >
                {filmLangs.map((code) => (
                  <option key={code} value={code.toLowerCase()}>
                    {languageLabel(code)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {ownLangs.length > 1 ? (
            <label className="slideshow-lang-pick">
              <span aria-hidden="true">💬</span>
              <select
                aria-label={t('slideshow.eigene')}
                value={(eigene || ownLangs[0]).toLowerCase()}
                onChange={(e) => {
                  stop()
                  const code = e.target.value
                  const next = new URLSearchParams(searchParams)
                  if (code === ownLangs[0].toLowerCase()) next.delete('eigene')
                  else next.set('eigene', code)
                  setSearchParams(next, { replace: true })
                }}
              >
                {ownLangs.map((code) => (
                  <option key={code} value={code.toLowerCase()}>
                    {languageLabel(code)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="checkbox-label slideshow-checkbox">
            <input
              type="checkbox"
              checked={showTargetText}
              onChange={(e) => {
                setShowTargetTextState(e.target.checked)
                setShowTargetText(e.target.checked)
              }}
            />
            {languageName(dialog.targetLanguage)}
          </label>
          {needsRomanization(dialog.targetLanguage) ? (
            <label className="checkbox-label slideshow-checkbox">
              <input
                type="checkbox"
                checked={showRomanization}
                onChange={(e) => {
                  setShowRomanizationState(e.target.checked)
                  setIncludeRomanization(e.target.checked)
                }}
              />
              {t('slideshow.showRomanization')}
            </label>
          ) : null}
          <label className="checkbox-label slideshow-checkbox">
            <input
              type="checkbox"
              checked={showTranslation}
              onChange={(e) => {
                setShowTranslationState(e.target.checked)
                setShowTranslation(e.target.checked)
              }}
            />
            {t('slideshow.birkenbihlShort', { lang: languageName(dialog.sourceLanguage) })}
          </label>
          <label className="slideshow-rate">
            <span>🐢</span>
            <input
              type="range"
              min={0.4}
              max={1.3}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
            />
            <span className="slideshow-rate-value">{rate.toFixed(2)}×</span>
          </label>
          <label className="checkbox-label slideshow-checkbox">
            <input
              type="checkbox"
              checked={highlightWords}
              onChange={(e) => setHighlightWords(e.target.checked)}
            />
            {t('slideshow.words')}
          </label>
          <label className="checkbox-label slideshow-checkbox">
            <input
              type="checkbox"
              checked={living}
              onChange={(e) => {
                const on = e.target.checked
                setLiving(on)
                // Eigene Folge: Zebla merkt sich den Schalter für diese Folge, überall.
                if (!isPublic && dialog?.id) {
                  void api.dialogs.update(dialog.id, { livingOff: !on }).catch(() => undefined)
                }
              }}
            />
            {t('slideshow.living')}
          </label>
          {!isPublic ? (
            <label className="checkbox-label slideshow-checkbox">
              <input
                type="checkbox"
                checked={filmShowsBookends(dialog.filmBookends)}
                onChange={(e) => {
                  const filmBookends = e.target.checked
                  setDialog({ ...dialog, filmBookends })
                  void api.dialogs.update(dialog.id, { filmBookends }).then(({ dialog: next }) => takeDialog(next))
                }}
              />
              {t('slideshow.bookends')}
            </label>
          ) : null}
        </div>
      </div>
      </div>
    </div>
  )
}
