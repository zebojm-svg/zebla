import { useEffect, useRef, useState } from 'react'
import { onDaronOrder, takeDaronOrder } from './daronOrders'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { openViewShots, viewCostRappen } from '../../shared/film-blickwinkel'
import { scriptViewsUnplanned } from '../../shared/film-workflow'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { useI18n } from '../i18n/I18nContext'
import { formatCostAbout } from '../lib/costEstimates'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  disabled?: boolean
  onBusy?: (busy: boolean) => void
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

function openViews(board: FilmStoryboard) {
  return board.panels.flatMap((panel) => openViewShots(panel).map((view) => ({ panelId: panel.id, viewId: view.id })))
}

/**
 * Der grosse Knopf im Leitfaden: holt die Blickwinkel aus den Bild-Marken des Drehbuchs (kostenlos)
 * und malt dann alle fehlenden nacheinander. Eine Kostenfrage für alles.
 */
export function FilmViewsAll({ dialog, board, disabled, onBusy, onUpdated }: Props) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const [progress, setProgress] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const n = openViews(board).length + scriptViewsUnplanned(dialog, board)
  const running = Boolean(progress)

  const paintAll = async () => {
    if (!n) return
    const rappen = viewCostRappen(n)
    const ok = await confirmCost({
      title: t('guide.views', { n }),
      description: t('board.viewsPaintHint'),
      items: [{ label: t('guide.views', { n }), amount: formatCostAbout(rappen, t) }],
      totalHint: formatCostAbout(rappen, t),
    })
    if (!ok) return
    onBusy?.(true)
    setError('')
    setNote('')
    let latest = { dialog, board }
    let good = 0
    let bad = 0
    try {
      if (scriptViewsUnplanned(dialog, board) > 0) {
        setProgress(t('board.viewsPlan'))
        const planned = await api.ai.filmStageViewsPlan(dialog.id)
        latest = { dialog: planned.dialog, board: planned.board }
        onUpdated(planned.dialog, planned.board)
      }
      const todo = openViews(latest.board)
      for (let i = 0; i < todo.length; i += 1) {
        setProgress(t('board.viewsAllRunning', { i: i + 1, n: todo.length }))
        try {
          const result = await api.ai.filmStageView(dialog.id, todo[i]!.panelId, todo[i]!.viewId)
          latest = { dialog: result.dialog, board: result.board }
          onUpdated(result.dialog, result.board)
          if (result.ok) good += 1
          else bad += 1
        } catch {
          // Ein Blickwinkel scheitert: die anderen trotzdem malen.
          bad += 1
        }
      }
      setNote(t('board.viewsAllDone', { ok: good, bad }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Blickwinkel liessen sich nicht malen.')
    } finally {
      setProgress('')
      onBusy?.(false)
    }
  }

  // Auftrag von Daron: Kira malt die offenen Blickwinkel (mit der üblichen Kostenfrage).
  const paintRef = useRef(paintAll)
  useEffect(() => {
    paintRef.current = paintAll
  })
  useEffect(() => {
    const pick = () => {
      if (takeDaronOrder(dialog.id, ['blickwinkel'])) void paintRef.current()
    }
    const timer = window.setTimeout(pick, 300)
    const off = onDaronOrder(pick)
    return () => {
      window.clearTimeout(timer)
      off()
    }
  }, [dialog.id])

  return (
    <span className="film-mimic-all">
      {n > 0 || running ? (
        <button type="button" className="btn btn-primary film-next-btn" disabled={disabled || running} onClick={() => void paintAll()}>
          {running ? progress : `${t('guide.views', { n })} · ${formatCostAbout(viewCostRappen(n), t)}`}
        </button>
      ) : null}
      {note ? <span className="muted">{note}</span> : null}
      {error ? <span className="redo-fix-error">{error}</span> : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </span>
  )
}
