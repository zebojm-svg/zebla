import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import {
  frameForPanel,
  frameViewPercents,
  panFrame,
  sceneBaseUrl,
  sharedPlacements,
  stageSceneGroups,
  stageSceneOf,
  zoomFrame,
  type StageFrame,
} from '../../shared/film-stage-scene'
import { STAGE_PLACE_MISSING, stagePlaceForPanel, type StagePlaceRef } from '../../shared/film-stage-places'
import { drawnRoomRef } from '../../shared/film-stage-rooms'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  panel: FilmStoryboardPanel
  places?: StagePlaceRef[]
  planKey?: string
  isMaster: boolean
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

export function FilmSceneBase({
  dialog,
  board,
  panel,
  places,
  planKey,
  isMaster,
  disabled,
  onUpdated,
}: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const storedFrame = frameForPanel(dialog, board, panel)
  const [live, setLive] = useState<StageFrame | null>(null)
  const frame = live ?? storedFrame
  const url = sceneBaseUrl(dialog, board, panel.id)
  const pending = isMaster ? panel.stageSceneBasePendingUrl?.trim() || '' : ''
  const accepted = isMaster ? panel.stageSceneBaseUrl?.trim() || '' : url
  const place = stagePlaceForPanel(panel, places ?? [], planKey)
  const drawn = drawnRoomRef(dialog.stageRooms, place.key)
  const group = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  const onStage =
    master && master.id !== panel.id && !panel.stageLayoutOwn
      ? sharedPlacements(master.placements, panel.placements)
      : panel.placements
  const people = onStage.map((item) => item.name.trim()).filter(Boolean)
  const saveTimer = useRef<number | null>(null)
  const cropRef = useRef<HTMLDivElement | null>(null)
  const frameRef = useRef(frame)
  frameRef.current = frame
  const saveFrameRef = useRef<(next: StageFrame) => void>(() => {})

  useEffect(() => {
    setLive(null)
  }, [panel.id])
  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [])
  useEffect(() => {
    const node = cropRef.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      const current = frameRef.current
      if (current.kind === 'totale') return
      event.preventDefault()
      const next = zoomFrame(current, event.deltaY > 0 ? 1.06 : 0.94)
      setLive(next)
      saveFrameRef.current(next)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [url])

  const run = async (task: () => Promise<{ dialog: Dialog; board: FilmStoryboard }>) => {
    setBusy(true)
    setError('')
    try {
      const result = await task()
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Grundbild ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const saveFrame = (next: StageFrame) => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void api.ai
        .filmStageFrame(dialog.id, panel.id, next)
        .then((result) => onUpdated(result.dialog, result.board))
        .catch((err) => setError(err instanceof Error ? err.message : 'Der Ausschnitt konnte nicht gespeichert werden.'))
    }, 400)
  }
  saveFrameRef.current = saveFrame

  const acceptBase = async () => {
    setBusy(true)
    setError('')
    try {
      const accepted = await api.ai.filmStageSceneBeautifyAccept(dialog.id, panel.id)
      onUpdated(accepted.dialog, accepted.board)
      try {
        const found = await api.ai.filmStageScenePeople(dialog.id, panel.id)
        onUpdated(found.dialog, found.board)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Die Personen im Grundbild wurden nicht gefunden. Der Ausschnitt bleibt bei der Puppe.',
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Grundbild ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const choose = (value: string) => {
    let next: StageFrame = { kind: 'totale', x: 0, y: 0, w: 1, h: 1 }
    if (value === 'halbnah') {
      const marked = { ...panel, stageFrame: { kind: 'halbnah' as const, x: 0, y: 0, w: 1, h: 1 } }
      next = frameForPanel(dialog, { ...board, panels: board.panels.map((item) => (item.id === panel.id ? marked : item)) }, marked)
    } else if (value.startsWith('nah:')) {
      const name = value.slice(4)
      const marked = { ...panel, stageFrame: { kind: 'nah' as const, name, x: 0, y: 0, w: 1, h: 1 } }
      next = frameForPanel(dialog, { ...board, panels: board.panels.map((item) => (item.id === panel.id ? marked : item)) }, marked)
    }
    setLive(next)
    saveFrame(next)
  }

  const value = frame.kind === 'nah' && frame.name ? `nah:${frame.name}` : frame.kind
  const view = frameViewPercents(frame)

  return (
    <div className="film-scene-base">
      <label>
        Einstellung
        <select
          aria-label="Einstellung"
          value={value}
          disabled={disabled || busy}
          onChange={(event) => choose(event.target.value)}
        >
          <option value="totale">Totale</option>
          {people.map((name) => (
            <option key={name} value={`nah:${name}`}>
              Nah: {name}
            </option>
          ))}
          {people.length > 1 ? <option value="halbnah">Beide halbnah</option> : null}
        </select>
      </label>
      {url ? (
        <div
          ref={cropRef}
          className="stage-frame"
          title={frame.kind === 'totale' ? 'Totale' : 'Ausschnitt ziehen, Mausrad vergrössert'}
          onPointerDown={(event) => {
            if (frame.kind === 'totale') return
            const box = event.currentTarget.getBoundingClientRect()
            const startX = event.clientX
            const startY = event.clientY
            const start = frame
            const move = (ev: PointerEvent) => {
              const dx = ((ev.clientX - startX) / box.width) * start.w
              const dy = ((ev.clientY - startY) / box.height) * start.h
              const next = panFrame(start, dx, dy)
              setLive(next)
              saveFrame(next)
            }
            const up = () => {
              window.removeEventListener('pointermove', move)
              window.removeEventListener('pointerup', up)
            }
            window.addEventListener('pointermove', move)
            window.addEventListener('pointerup', up)
          }}
        >
          <img
            src={url}
            alt={frame.kind === 'totale' ? 'Totale' : 'Ausschnitt'}
            style={{ left: `${view.left}%`, top: `${view.top}%`, width: `${view.width}%`, height: `${view.height}%` }}
          />
        </div>
      ) : (
        <p className="muted">Der Ausschnitt gilt, sobald das Grundbild da ist.</p>
      )}
      {isMaster ? (
        <>
          <button
            type="button"
            className="btn btn-primary"
            disabled={disabled || busy}
            onClick={() => {
              if (!drawn.url) {
                setError(STAGE_PLACE_MISSING)
                return
              }
              void run(() => api.ai.filmStageSceneBeautify(dialog.id, panel.id))
            }}
          >
            {busy ? 'Zeichne …' : 'Grundbild dieser Szene'}
          </button>
          <p className="muted">Ein Bild für die ganze Szene. Nah und halbnah sind Ausschnitte daraus.</p>
          {pending ? (
            <div className="film-beautify-proposal">
              <p className="muted">Vorschlag</p>
              <img src={pending} alt="Vorschlag für das Grundbild" />
              <div className="film-beautify-actions">
                <button type="button" className="btn btn-primary" disabled={disabled || busy} onClick={() => void acceptBase()}>
                  Übernehmen
                </button>
                <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={() => void run(() => api.ai.filmStageSceneBeautify(dialog.id, panel.id))}>
                  Nochmals
                </button>
                <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={() => void run(() => api.ai.filmStageSceneBeautifyDiscard(dialog.id, panel.id))}>
                  Verwerfen
                </button>
              </div>
            </div>
          ) : null}
          {accepted && !pending ? <p className="muted">Grundbild dieser Szene.</p> : null}
        </>
      ) : (
        <p className="muted">Das Grundbild gilt für die ganze Szene.</p>
      )}
      {error ? <p className="alert alert-error">{error}</p> : null}
    </div>
  )
}

export function FilmScenePeopleButton({
  dialogId,
  panelId,
  disabled,
  onUpdated,
}: {
  dialogId: string
  panelId: string
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return (
    <div className="film-scene-people">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled || busy}
        onClick={() => {
          setBusy(true)
          setError('')
          void api.ai
            .filmStageScenePeople(dialogId, panelId)
            .then((result) => onUpdated(result.dialog, result.board))
            .catch((err) =>
              setError(err instanceof Error ? err.message : 'Die Personen im Grundbild wurden nicht gefunden.'),
            )
            .finally(() => setBusy(false))
        }}
      >
        {busy ? 'Suche Personen …' : 'Personen im Grundbild neu finden'}
      </button>
      {error ? <p className="alert alert-error">{error}</p> : null}
    </div>
  )
}
