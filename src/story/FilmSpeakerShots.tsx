import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { useI18n } from '../i18n/I18nContext'
import { speakerWorkByScene, speakerWorkCostRappen } from '../../shared/film-speaker-shots'
import { formatCostAbout } from '../lib/costEstimates'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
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

/** Sprecherbilder einer Szene: malen (nur diese Szene), ansehen, verwerfen. */
export function FilmSpeakerShots({ dialog, board, master, disabled, confirmCost, onUpdated }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const shots = master.stageSpeakerShots ?? []
  const work = speakerWorkByScene(dialog, board).filter((item) => item.panelId === master.id)
  const open = work[0]?.toPaint.length ?? 0
  const rappen = speakerWorkCostRappen(work)
  if (!shots.length && !open) return null

  const paint = async () => {
    const cost = formatCostAbout(rappen, t)
    const ok = await confirmCost({
      title: t('board.speakerAll', { n: open }),
      description: t('board.speakerCost'),
      items: [{ label: t('board.speakerAll', { n: open }), amount: cost }],
      totalHint: cost,
    })
    if (!ok) return
    setError('')
    let rejected = 0
    try {
      let latest = { dialog, board }
      if (work[0]?.unplanned) {
        setBusy(t('board.speakerPlanning', { i: 1, n: 1 }))
        latest = await api.ai.filmStageSpeakerPlan(dialog.id, master.id)
        onUpdated(latest.dialog, latest.board)
      }
      const todo = speakerWorkByScene(latest.dialog, latest.board).find((item) => item.panelId === master.id)?.toPaint ?? []
      for (let i = 0; i < todo.length; i += 1) {
        setBusy(t('board.speakerPainting', { i: i + 1, n: todo.length }))
        const result = await api.ai.filmStageSpeakerPaint(dialog.id, master.id, todo[i]!.base, todo[i]!.speaker)
        onUpdated(result.dialog, result.board)
        if (!result.ok) rejected += 1
      }
      if (rejected) setError(t('board.speakerRejected', { n: rejected }))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Sprecherbild ist fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const drop = async (base: string, speaker: string) => {
    setBusy(`${base}|${speaker}`)
    setError('')
    try {
      const result = await api.ai.filmStageSpeakerRemove(dialog.id, master.id, base, speaker)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verwerfen ist fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="film-speaker-shots">
      <strong>{t('board.speakers')}</strong>
      {open ? (
        <button type="button" className="btn btn-small" disabled={disabled || Boolean(busy)} onClick={() => void paint()}>
          {busy && !busy.includes('|') ? busy : `${t('board.speakerAll', { n: open })} · ${formatCostAbout(rappen, t)}`}
        </button>
      ) : null}
      <ul>
        {shots.map((shot) => {
          const key = `${shot.base}|${shot.speaker}`
          const state = shot.url
            ? ''
            : shot.skip
              ? t('board.speakerSkip')
              : shot.failed
                ? `${t('board.speakerFailed')}${shot.warum ? `: ${shot.warum}` : ''}`
                : t('board.speakerOpen')
          return (
            <li key={key}>
              <img src={shot.url || shot.base} alt="" loading="lazy" className={shot.url ? '' : 'muted-image'} />
              <span>
                <b>{shot.speaker}</b>
                {state ? <span className="muted"> · {state}</span> : null}
              </span>
              {shot.url ? (
                <button
                  type="button"
                  className="btn btn-small"
                  disabled={disabled || Boolean(busy)}
                  onClick={() => void drop(shot.base, shot.speaker)}
                >
                  {t('board.speakerDrop')}
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      {error ? <span className="redo-fix-error">{error}</span> : null}
    </div>
  )
}
