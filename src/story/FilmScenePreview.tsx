import { useEffect, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import { shownSpeaker } from '../i18n/shownSpeaker'
import { buildSpeakerIndexMap, useSpeechReader } from '../hooks/useSpeechReader'
import { quietMusicLabel, type Dialog } from '../types'
import type { FilmScene, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { scenePlayBeats } from '../../shared/film-storyboard'
import { LineLanguageLayers } from '../components/LineLanguageLayers'
import { foleyDurationMs, foleyFlagsFromNote, SCENE_ESTABLISHING_MS } from '../../shared/film-scene-foley'
import { panelHasStagePicture } from '../../shared/film-still-arrange'
import { watchPicture } from '../../shared/film-stage-scene'
import { isFilmStoryboard } from '../../shared/film-storyboard'
import { FilmStillPicture, FilmWatchStill } from './FilmStillArrange'
import { createSceneBedMusic } from './sceneBedMusic'
import { api, FILM_PLAN_TIMEOUT_MS } from '../api/client'

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

type Props = {
  dialogId: string
  dialog: Dialog
  scene: FilmScene
  panels: FilmStoryboardPanel[]
  onDialogUpdated: (dialog: Dialog) => void
}

export function FilmScenePreviewPlayer({
  dialogId,
  dialog,
  scene,
  panels,
  onDialogUpdated,
}: Props) {
  const { t } = useI18n()
  const beats = scenePlayBeats(panels, dialog, scene.title)
  const board = isFilmStoryboard(dialog.filmStoryboard) ? dialog.filmStoryboard : null
  const hasPicture = panels.some(
    (panel) => Boolean((board && watchPicture(dialog, board, panel).url) || panelHasStagePicture(panel)),
  )
  const {
    speakFrom,
    stop,
    unlockPlayback,
    playBlob,
    speaking,
    cloudTtsReady,
    ttsError,
    activeLineId,
  } = useSpeechReader(dialog.targetLanguage, dialogId, onDialogUpdated)
  const voiceBlobs = useRef<Map<string, Blob>>(new Map())
  const warming = useRef<Map<string, Promise<Blob>>>(new Map())
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [waitingVoice, setWaitingVoice] = useState(false)
  const [playError, setPlayError] = useState<string | null>(null)
  const [musicOn, setMusicOn] = useState(true)
  const [musicKind, setMusicKind] = useState<'ki' | 'einfach'>('einfach')
  const [waitingMusic, setWaitingMusic] = useState(false)
  const runId = useRef(0)
  const cancelled = useRef(false)
  const musicOnRef = useRef(true)
  const musicRef = useRef<ReturnType<typeof createSceneBedMusic> | null>(null)
  const bedReady = useRef(false)

  musicOnRef.current = musicOn

  const getMusic = () => {
    if (!musicRef.current) musicRef.current = createSceneBedMusic()
    return musicRef.current
  }

  useEffect(() => {
    return () => {
      cancelled.current = true
      stop()
      musicRef.current?.dispose()
      musicRef.current = null
    }
  }, [stop])

  useEffect(() => {
    if (beats.length === 0) return
    if (index >= beats.length) setIndex(0)
  }, [beats.length, index])

  if (!hasPicture) return null

  const current = beats[index] ?? beats[0]
  const currentPanel = current
    ? panels.find((p) => p.id === current.panelId)
    : undefined
  const shownPanel = currentPanel
  const pictureBeats = beats.filter((b) => !b.establishing)
  const spokenBeats = beats.filter((b) => !b.silent && !b.establishing && b.line)
  const nowLine = current?.silent || current?.establishing ? undefined : current?.line
  const soundNote = [
    dialog.soundDirection,
    scene.noteDe,
    ...panels.map((p) => p.soundCue),
  ]
    .map((s) => s?.trim())
    .filter(Boolean)
    .join(' · ')

  const pause = () => {
    cancelled.current = true
    runId.current += 1
    stop()
    musicRef.current?.pause()
    setWaitingVoice(false)
    setWaitingMusic(false)
    setPlaying(false)
  }

  const warmLine = (lineId: string): Promise<Blob> => {
    const cached = voiceBlobs.current.get(lineId)
    if (cached) return Promise.resolve(cached)
    const inflight = warming.current.get(lineId)
    if (inflight) return inflight
    const job = (async () => {
      try {
        await api.tts.getOrCreate({ dialogId, lineId, rate: 0.95 }, FILM_PLAN_TIMEOUT_MS)
        const blob = await api.tts.lineAudio(dialogId, lineId)
        voiceBlobs.current.set(lineId, blob)
        return blob
      } finally {
        warming.current.delete(lineId)
      }
    })()
    warming.current.set(lineId, job)
    return job
  }

  const speakLineAudio = async (lineId: string, blob: Blob, beatLine: { speaker: string; text: string; audioUrl?: string }) => {
    const bed = getMusic()
    await bed.prepare()
    const viaEl = await playBlob(blob, lineId, 0.95)
    if (viaEl) return
    try {
      const buf = await bed.decodeVoice(await blob.arrayBuffer())
      await bed.playVoice(buf, 0.95)
      return
    } catch {
      /* Web Audio decode failed */
    }
    const speakLine = {
      id: lineId,
      speaker: beatLine.speaker || 'Sprecher',
      text: beatLine.text,
      audioUrl: beatLine.audioUrl,
    }
    await speakFrom([speakLine], buildSpeakerIndexMap([speakLine]), 0, 0.95, false)
  }

  const ensureKiBed = async () => {
    if (bedReady.current) return
    const bed = getMusic()
    setWaitingMusic(true)
    try {
      const result = await api.ai.filmSceneMusic(dialogId)
      if (result.fallback) {
        setMusicKind('einfach')
        return
      }
      const blob = await api.ai.filmSceneMusicAudio(dialogId)
      const ok = await bed.loadBed(await blob.arrayBuffer())
      bedReady.current = ok
      setMusicKind(ok ? 'ki' : 'einfach')
    } catch {
      setMusicKind('einfach')
    } finally {
      setWaitingMusic(false)
    }
  }

  const play = async (from: number) => {
    const id = ++runId.current
    cancelled.current = false
    setPlayError(null)
    unlockPlayback()
    setPlaying(true)
    const bed = getMusic()
    await bed.prepare()
    if (musicOnRef.current) await ensureKiBed()
    if (cancelled.current || id !== runId.current) return
    const foley = foleyFlagsFromNote(soundNote)
    if (musicOnRef.current) await bed.start(foley)
    for (let i = from; i < beats.length; i++) {
      if (cancelled.current || id !== runId.current) break
      setIndex(i)
      const beat = beats[i]!
      if (beat.establishing || beat.silent || !beat.line) {
        const next = beats.slice(i + 1).find((b) => b.line && !b.silent)
        if (next?.line?.lineId) {
          setWaitingVoice(true)
          void warmLine(next.line.lineId).catch((err) => {
            setPlayError(err instanceof Error ? err.message : 'Stimme konnte nicht geladen werden.')
          })
        }
        const events = beat.foley ?? []
        if (events.length) getMusic().playFoley(events)
        await sleep(events.length ? foleyDurationMs(events) : SCENE_ESTABLISHING_MS)
        continue
      }
      const lineId = beat.line.lineId || beat.panelId
      const nextSpoken = beats.slice(i + 1).find((b) => b.line && !b.silent)
      if (nextSpoken?.line?.lineId) void warmLine(nextSpoken.line.lineId).catch(() => undefined)
      setWaitingVoice(true)
      let blob: Blob
      try {
        blob = await warmLine(lineId)
      } catch (err) {
        setWaitingVoice(false)
        setPlayError(err instanceof Error ? err.message : 'Stimme konnte nicht geladen werden.')
        const speakLine = {
          id: lineId,
          speaker: beat.line.speaker || 'Sprecher',
          text: beat.line.text,
          audioUrl: beat.line.audioUrl,
        }
        await speakFrom([speakLine], buildSpeakerIndexMap([speakLine]), 0, 0.95, false)
        continue
      }
      setWaitingVoice(false)
      if (cancelled.current || id !== runId.current) break
      setPlayError(null)
      await speakLineAudio(lineId, blob, beat.line)
    }
    if (id === runId.current) {
      musicRef.current?.pause()
      setWaitingVoice(false)
      setPlaying(false)
    }
  }

  const onToggle = () => {
    if (playing || speaking) {
      pause()
      return
    }
    const start = index >= beats.length - 1 && !playing ? 0 : index
    void play(start)
  }

  const onMusicToggle = () => {
    const next = !musicOn
    setMusicOn(next)
    if (playing || speaking) {
      if (next) {
        void (async () => {
          await ensureKiBed()
          await getMusic().start(foleyFlagsFromNote(soundNote))
        })()
      }
      else musicRef.current?.pauseBed()
    }
  }

  const voiceLabel = cloudTtsReady ? 'KI-Stimme' : 'Browser-Stimme'

  return (
    <div className="film-scene-player">
      <p className="muted film-scene-player-note">
        <strong>Szene anhören:</strong> jedes gemalte Bild der Reihe nach — Zwischenbilder mit
        Geräusch (Wasser, Pfeifen, Klopfen), Erzähler spricht, Dialog spricht. Deutsch, Zielsprache
        und Birkenbihl stehen je als eigene Zeile.
      </p>
      <p className="muted film-scene-player-voice">
        {voiceLabel}
        {musicOn ? (musicKind === 'ki' ? ' · KI-Musik an' : ' · Musik an') : ' · Musik aus'}
        {soundNote ? ` · ${soundNote}` : ''}
      </p>
      {ttsError ? <div className="alert alert-error">{ttsError}</div> : null}
      {playError ? <div className="alert alert-warn">{playError}</div> : null}
      {waitingMusic ? (
        <p className="film-scene-player-wait">
          Musik wird vorbereitet — beim ersten Mal etwa eine Minute, dann kommt die Szene.
        </p>
      ) : null}
      {waitingVoice ? (
        <p className="film-scene-player-wait">Stimme wird vorbereitet — bitte warten, dann kommt der Dialog.</p>
      ) : null}
      {spokenBeats.length === 0 ? (
        <p className="alert alert-warn">Kein Dialog in dieser Szene — deshalb spricht niemand.</p>
      ) : null}
      <div className="film-scene-player-frame">
        {shownPanel && board && watchPicture(dialog, board, shownPanel).url ? (
          <FilmWatchStill dialog={dialog} board={board} panel={shownPanel} />
        ) : shownPanel && panelHasStagePicture(shownPanel) ? (
          <FilmStillPicture
            dialogId={dialogId}
            panel={shownPanel}
            interactive={false}
            watch
            stageLooks={dialog.stageLooks}
          />
        ) : current?.stillUrl ? (
          <img src={current.stillUrl} alt={current.caption || 'Standbild'} />
        ) : (
          <div className="film-still-placeholder">Noch kein gemaltes Bild</div>
        )}
      </div>
      {pictureBeats.some((beat) => {
        const panel = panels.find((item) => item.id === beat.panelId)
        return Boolean((panel && board && watchPicture(dialog, board, panel).url) || beat.stillUrl)
      }) ? (
        <ol className="film-play-stills">
          {pictureBeats.map((beat) => {
            const panel = panels.find((item) => item.id === beat.panelId)
            const shot = panel && board ? watchPicture(dialog, board, panel) : null
            return (
              <li
                key={beat.panelId}
                className={current?.panelId === beat.panelId ? 'is-now' : undefined}
              >
                {panel && board && shot?.url ? (
                  <FilmWatchStill dialog={dialog} board={board} panel={panel} />
                ) : beat.stillUrl ? (
                  <img src={beat.stillUrl} alt={beat.caption || 'Standbild'} />
                ) : (
                  <span className="film-still-placeholder">–</span>
                )}
              </li>
            )
          })}
        </ol>
      ) : null}
      <p className="film-scene-player-count">
        {current?.establishing
          ? `Raum anschauen${scene.title ? ` · ${scene.title}` : ''}`
          : current?.silent
            ? `${current.caption || 'Zwischenbild'}${scene.title ? ` · ${scene.title}` : ''}`
            : `Zeile ${(current?.lineIndex ?? 0) + 1} von ${current?.lineTotal || spokenBeats.length}${
                scene.title ? ` · ${scene.title}` : ''
              }`}
      </p>
      {current?.silent && current.caption ? (
        <div className="film-play-now">
          <p className="film-play-now-speaker">{current.caption}</p>
          {current.soundCue ? (
            <p className="muted film-play-now-de">Ton: {current.soundCue}</p>
          ) : null}
        </div>
      ) : nowLine ? (
        <div className="film-play-now">
          <p className="film-play-now-speaker">Jetzt: {nowLine.speaker}</p>
          <LineLanguageLayers
            nativeText={nowLine.nativeDe}
            targetText={nowLine.text}
            birkenbihl={nowLine.birkenbihl}
            targetLanguage={dialog.targetLanguage}
            sourceLanguage={dialog.sourceLanguage}
            kind={nowLine.kind}
            missingNativeHint={t('editor.noNative')}
            missingTargetHint={t('board.targetOnText')}
          />
        </div>
      ) : (
        <p className="muted film-play-now">Erst das Bild, dann spricht jemand.</p>
      )}
      {spokenBeats.length > 0 ? (
        <ol className="film-play-list">
          {spokenBeats.map((beat) => {
            const line = beat.line
            if (!line) return null
            const isNow =
              (playing || speaking) &&
              (activeLineId === line.lineId || current?.line?.lineId === line.lineId)
            return (
              <li key={line.lineId || beat.panelId + beat.lineIndex} className={isNow ? 'is-now' : undefined}>
                <strong>{shownSpeaker(line.speaker, t('chrome.narrator'))}</strong>
                {line.nativeDe ? ` — ${line.nativeDe}` : ` — ${line.text}`}
              </li>
            )
          })}
        </ol>
      ) : null}
      <div className="film-scene-player-controls">
        <button type="button" className="btn btn-story-studio" onClick={onToggle}>
          {playing || speaking ? t('board.pause') : t('board.playScene')}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          aria-pressed={musicOn}
          title={quietMusicLabel(dialog.targetLanguage)}
          onClick={onMusicToggle}
        >
          {musicOn ? 'Musik aus' : quietMusicLabel(dialog.targetLanguage)}
        </button>
      </div>
    </div>
  )
}
