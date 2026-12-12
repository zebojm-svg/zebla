import { useState } from 'react'
import { api } from '../api/client'
import {
  eveningAnchor,
  eveningFigureNames,
  placesToDraw,
  planAlreadyRead,
  prepareOpen,
  readyToPaint,
  sheetsToDraw,
  looksToSuggest,
  grundbildMasters,
  styleSentenceToSave,
} from '../../shared/film-evening'
import { scenePlanRows } from '../../shared/film-stage-plan'
import { stageCatalog } from '../../shared/film-stage-places'
import { roomPlateFor } from '../../shared/film-stage-rooms'
import { sameFigureName } from '../../shared/film-figure-sheet'
import { getStoryStylePrompt } from '../../shared/story-art-styles'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'

type Props = {
  dialog: Dialog
  board: FilmStoryboard | null
  styleId: string
  disabled: boolean
  onBusy: (busy: boolean) => void
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

function jumpTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function costLine(count: number): string {
  if (count === 1) return 'Das ist 1 KI-Bild, eines für die Szene.'
  return `Das sind ${count} KI-Bilder, eines pro Szene.`
}

export function FilmEvening({ dialog, board, styleId, disabled, onBusy, onUpdated }: Props) {
  const [step, setStep] = useState('')
  const [error, setError] = useState('')
  const showPrepare = prepareOpen(dialog, board)
  const showPaint = readyToPaint(dialog, board)
  const showReview = showPaint
  const count = grundbildMasters(dialog, board).length
  const locked = disabled || step !== ''

  const fail = (err: unknown, fallback: string) => {
    setError(err instanceof Error ? err.message : fallback)
  }

  const applyPlan = async (nextDialog: Dialog, nextBoard: FilmStoryboard) => {
    const rows = scenePlanRows(nextDialog, nextBoard).rows.map((row) => ({
      panelId: row.panelId,
      placeKey: row.placeKey,
      people: row.people.map((person) => ({
        name: person.name,
        pose: person.pose,
        action: person.action,
      })),
    }))
    return api.ai.filmStagePlanApply(dialog.id, rows, true)
  }

  const prepare = async () => {
    if (locked || !showPrepare) return
    setError('')
    setStep('Bilder planen …')
    onBusy(true)
    let currentDialog = dialog
    let currentBoard = board
    try {
      if (!currentBoard) {
        const planned = await api.ai.filmStoryboard(dialog.id, false)
        currentDialog = planned.dialog
        currentBoard = planned.board
        onUpdated(currentDialog, currentBoard)
      }
      if (looksToSuggest(currentDialog, currentBoard).length) {
        setStep('Aussehen …')
        const looks = await api.ai.filmStageLooks(dialog.id)
        currentDialog = looks.dialog
        onUpdated(currentDialog, currentBoard)
      }
      if (styleSentenceToSave(currentDialog)) {
        setStep('Stil …')
        const sentence = getStoryStylePrompt(styleId)
        const styled = await api.ai.filmStageStyle(dialog.id, { sentence })
        currentDialog = styled.dialog
        onUpdated(currentDialog, currentBoard)
      }
      const places = placesToDraw(currentDialog)
      for (let i = 0; i < places.length; i++) {
        setStep(`Ort ${i + 1} von ${places.length} …`)
        const drawn = await api.ai.filmStageRoom(dialog.id, places[i]!.key)
        currentDialog = drawn.dialog
        currentBoard = drawn.board
        onUpdated(currentDialog, currentBoard)
      }
      const names = sheetsToDraw(currentDialog, currentBoard)
      for (let i = 0; i < names.length; i++) {
        setStep(`Figurenbogen ${i + 1} von ${names.length} …`)
        const drawn = await api.ai.filmStageFigure(dialog.id, names[i]!)
        currentDialog = drawn.dialog
        currentBoard = drawn.board
        onUpdated(currentDialog, currentBoard)
      }
      if (!planAlreadyRead(currentDialog)) {
        setStep('Geschichte lesen …')
        const read = await api.ai.filmStagePlanRead(dialog.id)
        currentDialog = read.dialog
        currentBoard = read.board
        onUpdated(currentDialog, currentBoard)
      }
      setStep('Auf die Bühnen …')
      const applied = await applyPlan(currentDialog, currentBoard)
      onUpdated(applied.dialog, applied.board)
      setStep('')
    } catch (err) {
      fail(err, 'Das Vorbereiten ist stehen geblieben.')
      setStep('')
    } finally {
      onBusy(false)
    }
  }

  const paint = async () => {
    if (locked || !showPaint || !board) return
    setError('')
    onBusy(true)
    const ids = grundbildMasters(dialog, board)
    try {
      for (let i = 0; i < ids.length; i++) {
        const panelId = ids[i]!
        setStep(`Grundbild ${i + 1} von ${ids.length} …`)
        const painted = await api.ai.filmStageSceneBeautify(dialog.id, panelId)
        onUpdated(painted.dialog, painted.board)
        const accepted = await api.ai.filmStageSceneBeautifyAccept(dialog.id, panelId)
        onUpdated(accepted.dialog, accepted.board)
        setStep('Personen und Dinge …')
        try {
          const found = await api.ai.filmStageScenePeople(dialog.id, panelId)
          onUpdated(found.dialog, found.board)
        } catch (err) {
          const msg = err instanceof Error ? err.message : ''
          if (!msg.includes('niemand')) throw err
        }
      }
      setStep('')
    } catch (err) {
      fail(err, 'Das Grundbild ist stehen geblieben.')
      setStep('')
    } finally {
      onBusy(false)
    }
  }

  const redoPlace = async (key: string) => {
    if (locked) return
    setError('')
    setStep('Ort nochmals …')
    onBusy(true)
    try {
      const drawn = await api.ai.filmStageRoom(dialog.id, key)
      onUpdated(drawn.dialog, drawn.board)
    } catch (err) {
      fail(err, 'Der Ort konnte nicht nochmals gezeichnet werden.')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  const redoSheet = async (name: string) => {
    if (locked) return
    setError('')
    setStep('Figurenbogen nochmals …')
    onBusy(true)
    try {
      const drawn = await api.ai.filmStageFigure(dialog.id, name)
      onUpdated(drawn.dialog, drawn.board)
    } catch (err) {
      fail(err, 'Der Figurenbogen konnte nicht nochmals gezeichnet werden.')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  const redoPlan = async () => {
    if (locked || !board) return
    setError('')
    setStep('Geschichte lesen …')
    onBusy(true)
    try {
      const read = await api.ai.filmStagePlanRead(dialog.id)
      onUpdated(read.dialog, read.board)
      setStep('Auf die Bühnen …')
      const applied = await applyPlan(read.dialog, read.board)
      onUpdated(applied.dialog, applied.board)
    } catch (err) {
      fail(err, 'Der Plan konnte nicht nochmals gelesen werden.')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  if (!showPrepare && !showReview) return null

  const places = stageCatalog(dialog).filter((place) => place.label !== 'Ort')
  const figures = eveningFigureNames(dialog, board)

  return (
    <div className="film-evening">
      {step ? (
        <p className="muted" aria-live="polite">
          {step}
        </p>
      ) : null}
      {error ? (
        <p className="alert alert-error" aria-live="polite">
          {error}
        </p>
      ) : null}
      {showPrepare ? (
        <button type="button" className="btn btn-primary" disabled={locked} onClick={() => void prepare()}>
          Alles vorbereiten
        </button>
      ) : null}
      {showReview ? (
        <>
          <h2>Bitte anschauen</h2>
          <div className="film-figure-actions">
            {places.map((place) => {
              const url = roomPlateFor(dialog.stageRooms, place.key)?.imageUrl
              return (
                <div key={place.key} className="film-evening-card">
                  <button type="button" className="film-figure-zoom" onClick={() => jumpTo(eveningAnchor('ort', place.key))}>
                    {url ? <img src={url} alt="" /> : <span className="film-stage-room-empty">Noch leer</span>}
                    <span>{place.label}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={locked}
                    onClick={() => void redoPlace(place.key)}
                  >
                    Nochmals
                  </button>
                </div>
              )
            })}
            {figures.map((name) => {
              const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
              const url = sheet?.sheetUrl?.trim()
              return (
                <div key={name} className="film-evening-card">
                  <button type="button" className="film-figure-zoom" onClick={() => jumpTo(eveningAnchor('figur', name))}>
                    {url ? <img src={url} alt="" /> : <span className="film-stage-room-empty">Noch leer</span>}
                    <span>{name}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={locked}
                    onClick={() => void redoSheet(name)}
                  >
                    Nochmals
                  </button>
                </div>
              )
            })}
            <div className="film-evening-card">
              <button type="button" className="btn btn-secondary" onClick={() => jumpTo(eveningAnchor('plan'))}>
                Plan
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={locked} onClick={() => void redoPlan()}>
                Nochmals
              </button>
            </div>
          </div>
          <p className="muted">{costLine(count)}</p>
          <button type="button" className="btn btn-primary" disabled={locked} onClick={() => void paint()}>
            Alle Grundbilder malen
          </button>
        </>
      ) : null}
    </div>
  )
}
