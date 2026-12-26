import { useState } from 'react'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { mimicCostRappen } from '../../shared/film-kamera-regie'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { useI18n } from '../i18n/I18nContext'
import { paintSceneMimic, scenesNeedingMimic } from './filmMimicRun'
import { api } from '../api/client'
import { livingCostFromJobs, livingJobsByScene } from '../../shared/film-workflow'
import { formatCostAbout } from '../lib/costEstimates'
import { livingVisibleLines, wideJobCostRappen, wideLivingJobs } from '../../shared/film-wide-living'
import { addRappen } from '../../shared/price-table'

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
  const living = n ? [] : livingJobsByScene(dialog, board)
  const livingJobs = living.flatMap((scene) => scene.jobs)
  const closeN = livingJobs.length + livingJobs.filter((job) => job.part === 'mouth').length
  const wide = n ? [] : wideLivingJobs(dialog, board)
  const livingN = closeN + wide.length
  const livingRappen = addRappen(livingCostFromJobs(livingJobs).rappen, wide.length * wideJobCostRappen())

  // Sind die Gesichter da, macht derselbe Knopf alle Szenen lebendig. Eine Kostenfrage für alle.
  const livingAll = async () => {
    if (!livingN) return
    const cost = livingCostFromJobs(livingJobs)
    const seen = livingVisibleLines(
      dialog,
      board,
      livingJobs.map((job) => ({ name: job.name, mood: job.mood })),
      wide,
    )
    const items = [
      ...(wide.length
        ? [{ label: t('board.livingWide', { n: wide.length }), amount: formatCostAbout(wide.length * wideJobCostRappen(), t) }]
        : []),
      ...(closeN ? [{ label: t('board.livingClose', { n: closeN }), amount: formatCostAbout(cost.rappen, t) }] : []),
    ]
    const ok = await confirmCost({
      title: t('board.livingAll', { n: livingN }),
      description: t('board.livingVisible', { lines: seen.lines, total: seen.total }),
      items,
      totalHint: formatCostAbout(livingRappen, t),
    })
    if (!ok) return
    onBusy?.(true)
    setNotes([])
    const found: string[] = []
    try {
      for (let i = 0; i < living.length; i += 1) {
        setProgress(t('board.livingAllRunning', { i: i + 1, n: living.length }))
        for (const job of living[i]!.jobs) {
          try {
            const result = await api.ai.filmStageLiving(dialog.id, living[i]!.panelId, job.name, job.mood, job.part)
            onUpdated(result.dialog, result.board)
          } catch (err) {
            found.push(err instanceof Error ? err.message : 'Die lebendige Nahaufnahme ist fehlgeschlagen.')
          }
        }
      }
      for (let i = 0; i < wide.length; i += 1) {
        setProgress(t('board.livingWideRunning', { i: i + 1, n: wide.length }))
        const job = wide[i]!
        try {
          const result = await api.ai.filmStageWideLiving(dialog.id, job.panelId, job.url, job.part)
          onUpdated(result.dialog, result.board)
          if (!result.ok) found.push(t('board.livingWideNone'))
        } catch (err) {
          found.push(err instanceof Error ? err.message : 'Das ganze Bild ist fehlgeschlagen.')
        }
      }
      setProgress(found.length ? '' : t('board.mimicAllDone'))
      setNotes([...new Set(found)])
    } finally {
      onBusy?.(false)
    }
  }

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
      ) : livingN > 0 ? (
        <button
          type="button"
          className="btn btn-primary film-next-btn"
          disabled={disabled || Boolean(running)}
          onClick={() => void livingAll()}
        >
          {running ? progress : `${t('board.livingAll', { n: livingN })} · ${formatCostAbout(livingRappen, t)}`}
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
