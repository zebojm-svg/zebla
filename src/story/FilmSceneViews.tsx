import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import {
  openViewShots,
  VIEW_PLAN_RAPPEN,
  viewCostRappen,
  viewShotsOf,
} from '../../shared/film-blickwinkel'
import { formatCostAbout } from '../lib/costEstimates'
import type { CostEstimate } from '../lib/costEstimates'
import { SmallImg } from './SmallImg'
import { FilmBriefCard } from './FilmDrehbuch'
import { briefsOf, viewBriefOf } from '../../shared/film-drehbuch'
import { useI18n } from '../i18n/I18nContext'
import { RegieFixField } from './FilmRegieFix'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  /** Erstes Bild der Szene, dort liegen die Blickwinkel. */
  master: FilmStoryboardPanel
  disabled?: boolean
  compact?: boolean
  confirmCost: (estimate: CostEstimate) => Promise<boolean>
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

/** Neue Blickwinkel einer Szene: planen (ganze Geschichte), malen, entfernen. */
export function FilmSceneViews({ dialog, board, master, disabled, compact, confirmCost, onUpdated }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const views = viewShotsOf(master).filter((view) => !view.stop)
  const open = openViewShots(master)
  const anyPlanned = board.panels.some((panel) => viewShotsOf(panel).length > 0)
  // Mit Drehbuch kommen die Blickwinkel von dort, nicht aus einer eigenen Planung.
  const fromBrief = board.panels.some((panel) => briefsOf(panel).length > 0)
  const btn = compact ? 'btn btn-secondary btn-sm' : 'btn btn-secondary'

  const plan = async () => {
    const rappen = VIEW_PLAN_RAPPEN
    const ok = await confirmCost({
      title: anyPlanned ? t('board.viewsReplan') : t('board.viewsPlan'),
      description: t('board.viewsPlanHint'),
      items: [{ label: t('board.viewsPlan'), amount: formatCostAbout(rappen, t) }],
      totalHint: formatCostAbout(rappen, t),
    })
    if (!ok) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      const result = await api.ai.filmStageViewsPlan(dialog.id)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Blickwinkel liessen sich nicht planen.')
    } finally {
      setBusy(false)
    }
  }

  const paint = async (only?: string) => {
    const todo = only ? views.filter((view) => view.id === only) : open
    if (!todo.length) return
    const rappen = viewCostRappen(todo.length)
    const ok = await confirmCost({
      title: t('board.viewsPaint', { n: todo.length }),
      description: t('board.viewsPaintHint'),
      items: [{ label: t('board.viewsPaint', { n: todo.length }), amount: formatCostAbout(rappen, t) }],
      totalHint: formatCostAbout(rappen, t),
    })
    if (!ok) return
    setBusy(true)
    setError('')
    setNote('')
    let good = 0
    let bad = 0
    try {
      for (const view of todo) {
        const result = await api.ai.filmStageView(dialog.id, master.id, view.id)
        onUpdated(result.dialog, result.board)
        if (result.ok) good += 1
        else bad += 1
      }
      setNote(t('board.viewsDone', { ok: good, bad }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Blickwinkel ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const remove = async (viewId: string) => {
    setBusy(true)
    setError('')
    try {
      const result = await api.ai.filmStageViewRemove(dialog.id, master.id, viewId)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Blickwinkel liess sich nicht entfernen.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="film-scene-views">
      <p className="muted">
        <strong>{t('board.viewsTitle')}</strong>
      </p>
      {anyPlanned && !views.length ? <p className="muted">{t('board.viewsNone')}</p> : null}
      {views.map((view) => (
        <div key={view.id} className="film-shoulder-kept">
          {(() => {
            const brief = viewBriefOf(master, view.id)
            return brief ? (
              <FilmBriefCard
                dialog={dialog}
                master={master}
                brief={brief}
                disabled={disabled || busy}
                confirmCost={confirmCost}
                onUpdated={onUpdated}
              />
            ) : (
              <p className="muted">{view.label}</p>
            )
          })()}
          {view.url ? (
            <SmallImg src={view.url} alt={view.label} />
          ) : (
            <p className="muted">{view.failed ? t('board.viewFailed') : t('board.viewWait')}</p>
          )}
          <div className="film-beautify-actions">
            {view.url || view.failed ? (
              <button type="button" className={btn} disabled={disabled || busy} onClick={() => void paint(view.id)}>
                {t('board.again')}
              </button>
            ) : null}
            <button type="button" className={btn} disabled={disabled || busy} onClick={() => void remove(view.id)}>
              {t('board.remove')}
            </button>
          </div>
          {view.url ? (
            <RegieFixField
              dialog={dialog}
              board={board}
              target={{ kind: 'blickwinkel', panelId: master.id, viewId: view.id }}
              disabled={disabled || busy}
              onUpdated={onUpdated}
            />
          ) : null}
        </div>
      ))}
      <div className="film-beautify-actions">
        {open.length ? (
          <button
            type="button"
            className={compact ? 'btn btn-primary btn-sm' : 'btn btn-primary'}
            disabled={disabled || busy}
            onClick={() => void paint()}
          >
            {busy ? t('board.drawing') : t('board.viewsPaint', { n: open.length })}
          </button>
        ) : null}
        {fromBrief ? null : (
          <button type="button" className={btn} disabled={disabled || busy} onClick={() => void plan()}>
            {busy && !open.length ? t('board.drawing') : anyPlanned ? t('board.viewsReplan') : t('board.viewsPlan')}
          </button>
        )}
      </div>
      {fromBrief ? <p className="muted">{t('board.viewsFromBrief')}</p> : null}
      {note ? <p className="muted">{note}</p> : null}
      {error ? <p className="redo-fix-error">{error}</p> : null}
    </div>
  )
}
