import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { moveCostRappen, movePatch } from '../../shared/film-moves'
import { addRappen, timesPrice } from '../../shared/price-table'
import { formatCostAbout } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'

type Props = {
  dialog: Dialog
  master: FilmStoryboardPanel
  disabled?: boolean
  confirmCost: (input: {
    title: string
    description: string
    items: Array<{ label: string; amount: string }>
    totalHint: string
  }) => Promise<boolean>
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

/** Bewegungs-Regie einer Szene: planen, ansehen, streichen, malen. */
export function FilmStageMoves({ dialog, master, disabled, confirmCost, onUpdated }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const moves = master.stageMoves ?? []
  const order = dialog.sections.flatMap((section) => section.lines.map((line) => line.id))
  const num = (id: string) => order.indexOf(id) + 1
  const open = moves.filter((move) => !movePatch(move, moves))
  const cost = addRappen(...open.map((move) => moveCostRappen(move, moves)))

  const plan = async () => {
    const price = formatCostAbout(timesPrice(1, 'textFlash'), t)
    const ok = await confirmCost({
      title: t('board.movesPlan'),
      description: t('board.movesNone'),
      items: [{ label: t('board.movesPlan'), amount: price }],
      totalHint: price,
    })
    if (!ok) return
    setBusy(t('board.movesPlanning'))
    setError('')
    try {
      const result = await api.ai.filmStageMovesPlan(dialog.id, master.id)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Regie konnte nicht planen.')
    } finally {
      setBusy('')
    }
  }

  const paint = async () => {
    if (!open.length) return
    const total = formatCostAbout(cost, t)
    const ok = await confirmCost({
      title: t('board.movesPaint', { n: open.length }),
      description: t('board.movesPaint', { n: open.length }),
      items: open.map((move) => ({
        label: `${move.name}: ${move.was}`,
        amount: formatCostAbout(moveCostRappen(move, moves), t),
      })),
      totalHint: total,
    })
    if (!ok) return
    setError('')
    let failed = 0
    try {
      // Gleiche Bewegungen zuletzt: Dann ist ihr Vorbild schon gemalt.
      const queue = [...open].sort((a, b) => Number(Boolean(a.sameAs)) - Number(Boolean(b.sameAs)))
      for (const [index, move] of queue.entries()) {
        setBusy(t('board.movesPainting', { i: index + 1, n: queue.length }))
        const result = await api.ai.filmStageMovePaint(dialog.id, master.id, move.id)
        if (!result.ok) failed += 1
        onUpdated(result.dialog, result.board)
      }
      if (failed) setError(t('board.moveFailed'))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Bewegung ist fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const remove = async (moveId: string) => {
    setError('')
    try {
      const result = await api.ai.filmStageMoveRemove(dialog.id, master.id, moveId)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Streichen ging nicht.')
    }
  }

  const sorted = [...moves].sort((a, b) => num(a.lineId) - num(b.lineId))
  return (
    <div className="film-stage-moves">
      <div className="film-stage-moves-head">
        <strong>{t('board.moves')}</strong>
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || Boolean(busy)} onClick={() => void plan()}>
          {moves.length ? t('board.movesReplan') : t('board.movesPlan')}
        </button>
        {open.length ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={disabled || Boolean(busy)} onClick={() => void paint()}>
            {t('board.movesPaint', { n: open.length })} · {formatCostAbout(cost, t)}
          </button>
        ) : null}
        {busy ? <span className="muted">{busy}</span> : null}
      </div>
      {!moves.length ? <p className="muted small">{t('board.movesNone')}</p> : null}
      {sorted.length ? (
        <ul className="film-stage-moves-list">
          {sorted.map((move) => {
            const from = num(move.lineId)
            const to = num(move.toLineId)
            const done = Boolean(movePatch(move, moves))
            const state = done
              ? move.patch
                ? t('board.moveDone')
                : t('board.moveSame')
              : move.failed
                ? t('board.moveFailed')
                : move.sameAs
                  ? t('board.moveSame')
                  : `${t('board.moveNew')}, ${formatCostAbout(moveCostRappen(move, moves), t)}`
            return (
              <li key={move.id}>
                <span className="film-stage-moves-lines">
                  {to > from ? t('board.moveLines', { from, to }) : t('board.moveLine', { from })}
                </span>{' '}
                <strong>{move.name}</strong> {move.was} <span className="muted small">· {state}</span>{' '}
                <button type="button" className="btn btn-ghost btn-sm" disabled={disabled || Boolean(busy)} onClick={() => void remove(move.id)}>
                  {t('board.moveRemove')}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
      {error ? <p className="error small">{error}</p> : null}
    </div>
  )
}
