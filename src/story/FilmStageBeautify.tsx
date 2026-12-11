import { useState } from 'react'
import { api } from '../api/client'
import { arrangeLayersFromPanel } from '../../shared/film-still-arrange'
import { stageLayoutKey } from '../../shared/film-stage-beautify'
import { STAGE_PLACE_MISSING, stagePlaceForPanel, type StagePlaceRef } from '../../shared/film-stage-places'
import { drawnRoomRef, roomStammUrl } from '../../shared/film-stage-rooms'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'

type Props = {
  dialogId: string
  panel: FilmStoryboardPanel
  stageRooms?: Dialog['stageRooms']
  places?: StagePlaceRef[]
  planKey?: string
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

export function FilmStageBeautify({ dialogId, panel, stageRooms, places, planKey, disabled, onUpdated }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const hasStage = arrangeLayersFromPanel(panel).length > 0
  if (!hasStage) return null

  const pending = panel.stageBeautifyPendingUrl?.trim() || ''
  const accepted = panel.stageBeautifyUrl?.trim() || ''
  const layoutNow = stageLayoutKey({
    backgroundUrl: panel.background.imageUrl,
    placements: panel.placements,
    things: panel.stageThings,
    splitY: panel.stageSplitY,
  })
  const stageMoved = Boolean(accepted && panel.stageBeautifyLayout && panel.stageBeautifyLayout !== layoutNow)
  const place = stagePlaceForPanel(panel, places ?? [], planKey)
  const drawn = drawnRoomRef(stageRooms, place.key)
  const stamm = roomStammUrl(stageRooms, place.key)
  const isStamm = Boolean(accepted && stamm && accepted === stamm)

  const run = async (task: () => Promise<{ dialog: Dialog; board: FilmStoryboard }>) => {
    setBusy(true)
    setError('')
    try {
      const result = await task()
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verschönern ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="film-beautify">
      <button
        type="button"
        className="btn btn-primary"
        disabled={disabled || busy}
        onClick={() => {
          if (!drawn.url) {
            setError(STAGE_PLACE_MISSING)
            return
          }
          void run(() => api.ai.filmStageBeautify(dialogId, panel.id))
        }}
      >
        {busy ? 'Verschönere …' : 'Bild verschönern'}
      </button>
      <p className="muted">Die Bühne bleibt. Erst «Übernehmen» ersetzt das Bild.</p>
      {!stamm && pending ? (
        <p className="muted">Übernehmen merkt dieses Bild als Stammbild des Orts.</p>
      ) : null}
      {isStamm ? (
        <p className="muted">Stammbild dieses Orts. Die nächsten Bilder nehmen Möbel und Farben davon.</p>
      ) : null}
      {error ? <p className="alert alert-error">{error}</p> : null}
      {pending ? (
        <div className="film-beautify-proposal">
          <p className="muted">Vorschlag</p>
          <img src={pending} alt="Vorschlag zum Verschönern" />
          <div className="film-beautify-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={disabled || busy}
              onClick={() => void run(() => api.ai.filmStageBeautifyAccept(dialogId, panel.id))}
            >
              Übernehmen
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled || busy}
              onClick={() => {
                if (!drawn.url) {
                  setError(STAGE_PLACE_MISSING)
                  return
                }
                void run(() => api.ai.filmStageBeautify(dialogId, panel.id))
              }}
            >
              Nochmals
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled || busy}
              onClick={() => void run(() => api.ai.filmStageBeautifyDiscard(dialogId, panel.id))}
            >
              Bühne behalten
            </button>
          </div>
        </div>
      ) : null}
      {accepted ? (
        <div className="film-beautify-accepted">
          <p className="muted">Schönes Bild</p>
          <img src={accepted} alt="Übernommenes Bild" />
          {stageMoved ? <p className="muted">Bühne geändert – nochmals verschönern?</p> : null}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={disabled || busy || isStamm}
            onClick={() => void run(() => api.ai.filmStageStamm(dialogId, panel.id))}
          >
            Als Stammbild nehmen
          </button>
        </div>
      ) : null}
    </div>
  )
}
