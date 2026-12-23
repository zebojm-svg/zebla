import { useState } from 'react'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { mimicCostRappen } from '../../shared/film-kamera-regie'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { useI18n } from '../i18n/I18nContext'
import { paintSceneMimic, scenesNeedingMimic } from './filmMimicRun'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  disabled?: boolean
  onBusy?: (busy: boolean) => void
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

/** Der grosse Knopf oben auf der Seite «Mimik»: malt die fehlenden Gesichter aller Szenen nacheinander. */
export function FilmMimicAll({ dialog, board, disabled, onBusy, onUpdated }: Props) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const [progress, setProgress] = useState('')
  const [notes, setNotes] = useState<string[]>([])
  const scenes = scenesNeedingMimic(dialog, board)
  const n = scenes.reduce((sum, scene) => sum + scene.jobs.length, 0)

  const paintAll = async () => {
    if (!n) return
    const cents = mimicCostRappen(n)
    const ok = await confirmCost({
      title: t('board.mimicAll', { n }),
      description: t('board.mimicCost', { n, cents }),
      items: [{ label: t('board.mimicAll', { n }), amount: t('board.mimicCost', { n, cents }) }],
      totalHint: t('board.mimicCost', { n, cents }),
    })
    if (!ok) return
    onBusy?.(true)
    setNotes([])
    let latest = { dialog, board }
    const keep = (next: Dialog, nextBoard: FilmStoryboard) => {
      latest = { dialog: next, board: nextBoard }
      onUpdated(next, nextBoard)
    }
    const found: string[] = []
    try {
      for (let i = 0; i < scenes.length; i += 1) {
        setProgress(t('board.mimicAllRunning', { i: i + 1, n: scenes.length }))
        const panel = latest.board.panels.find((item) => item.id === scenes[i].panel.id) ?? scenes[i].panel
        try {
          const note = await paintSceneMimic(latest.dialog, latest.board, panel, scenes[i].jobs, keep)
          if (note) found.push(note)
        } catch (err) {
          // Eine Szene scheitert: die anderen trotzdem malen.
          found.push(err instanceof Error ? err.message : 'Die Mimik ist fehlgeschlagen.')
        }
      }
      setProgress(found.length ? '' : t('board.mimicAllDone'))
      setNotes(found)
    } finally {
      onBusy?.(false)
    }
  }

  const running = progress && progress !== t('board.mimicAllDone')
  return (
    <span className="film-mimic-all">
      {n > 0 ? (
        <button
          type="button"
          className="btn btn-primary film-next-btn"
          disabled={disabled || Boolean(running)}
          onClick={() => void paintAll()}
        >
          {running ? progress : t('board.mimicAll', { n })}
        </button>
      ) : progress ? (
        <span className="muted">{progress}</span>
      ) : null}
      {notes.map((note) => (
        <span key={note} className="redo-fix-error">
          {note}
        </span>
      ))}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </span>
  )
}
