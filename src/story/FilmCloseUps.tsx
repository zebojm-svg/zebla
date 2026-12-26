import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { closeUpGuess, closeUpSceneCostRappen } from '../../shared/film-close-ups'
import { closeUpWork, runCloseUps } from './filmCloseUpRun'
import { formatCostAbout } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'

type ConfirmCost = (input: {
  title: string
  description: string
  items: Array<{ label: string; amount: string }>
  totalHint: string
}) => Promise<boolean>

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  master: FilmStoryboardPanel
  disabled?: boolean
  confirmCost: ConfirmCost
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

/** Nahaufnahmen einer Szene: malen, ansehen, verwerfen, neu planen. */
export function FilmCloseUps({ dialog, board, master, disabled, confirmCost, onUpdated }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const work = closeUpWork(dialog, board, master.id)
  if (!work.lines.length) return null
  const order = dialog.sections.flatMap((section) => section.lines.map((line) => line.id))
  const num = (id: string) => order.indexOf(id) + 1

  const paint = async (replan = false) => {
    const rappen = replan ? closeUpSceneCostRappen(false, closeUpGuess(work.lines.length)) : work.rappen
    const cost = formatCostAbout(rappen, t)
    const ok = await confirmCost({
      title: t('board.closeAll'),
      description: t('board.closeCost'),
      items: [{ label: t('board.closeAll'), amount: cost }],
      totalHint: cost,
    })
    if (!ok) return
    setError('')
    try {
      const rejected = await runCloseUps(dialog, board, master.id, onUpdated, setBusy, t, replan)
      if (rejected) setError(t('board.closeRejected', { n: rejected }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Nahaufnahmen sind fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const drop = async (id: string) => {
    setBusy(id)
    try {
      const result = await api.ai.filmStageCloseUpRemove(dialog.id, master.id, id)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verwerfen ist fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="film-speaker-shots film-close-ups">
      <strong>{t('board.closeUps')}</strong>
      <div className="film-close-ups-actions">
        {work.open ? (
          <button type="button" className="btn btn-small" disabled={disabled || Boolean(busy)} onClick={() => void paint()}>
            {busy && !work.list.some((item) => item.id === busy)
              ? busy
              : `${t('board.closeAll')} · ${formatCostAbout(work.rappen, t)}`}
          </button>
        ) : null}
        {work.planned ? (
          <button type="button" className="btn btn-small btn-ghost" disabled={disabled || Boolean(busy)} onClick={() => void paint(true)}>
            {t('board.closeReplan')}
          </button>
        ) : null}
      </div>
      {work.list.length ? (
        <ul>
          {work.list.map((item) => (
            <li key={item.id}>
              {item.url ? <img src={item.url} alt="" loading="lazy" /> : <div className="film-close-up-empty" />}
              <span>
                <b>{item.figur}</b> · {item.ausdruck}
                <span className="muted">
                  {' '}
                  · {t('board.closeLines', { list: item.lineIds.map(num).filter((n) => n > 0).join(', ') })}
                </span>
                {item.failed ? (
                  <span className="muted">
                    {' '}
                    · {t('board.speakerFailed')}
                    {item.warum ? `: ${item.warum}` : ''}
                  </span>
                ) : null}
              </span>
              {item.url ? (
                <button type="button" className="btn btn-small" disabled={disabled || Boolean(busy)} onClick={() => void drop(item.id)}>
                  {t('board.speakerDrop')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {error ? <span className="redo-fix-error">{error}</span> : null}
    </div>
  )
}
