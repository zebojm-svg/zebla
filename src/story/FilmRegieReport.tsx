import { useState } from 'react'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { countRegieSummary, isRegieReport, type RegieKind } from '../../shared/film-regie-aufsicht'
import type { MessageKey } from '../i18n/messages'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'

type Props = {
  dialog: Dialog
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard | null) => void
}

const KIND_KEY: Record<RegieKind, MessageKey> = {
  autor: 'board.regieKind.autor',
  szene: 'board.regieKind.szene',
  figur: 'board.regieKind.figur',
  stimme: 'board.regieKind.stimme',
  kamera: 'board.regieKind.kamera',
}

export function FilmRegieReport({ dialog, disabled, onUpdated }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const report = isRegieReport(dialog.regieReport) ? dialog.regieReport : null
  const visionOn = dialog.regieVisionOn === true || report?.visionOn === true
  const summary = countRegieSummary(report)
  const items = report?.corrections ?? []
  const locked = Boolean(disabled || busy)

  const run = async (id: string, fn: () => Promise<{ dialog: Dialog; board: FilmStoryboard | null }>) => {
    setBusy(id)
    try {
      const next = await fn()
      onUpdated(next.dialog, next.board)
    } finally {
      setBusy('')
    }
  }

  const toggleVision = async (on: boolean) => {
    setBusy('vision')
    try {
      const next = await api.ai.filmRegieVision(dialog.id, on)
      onUpdated(next.dialog, next.board ?? null)
    } finally {
      setBusy('')
    }
  }

  const title =
    summary.applied || summary.questions
      ? t('board.regieTitle', { n: summary.applied, q: summary.questions })
      : report
        ? t('board.regieTitleNone')
        : ''

  return (
    <section className="film-regie" aria-label={t('board.regie')}>
      {title ? <p className="film-regie-title">{title}</p> : null}
      {report ? (
        <p className="muted film-regie-cost">{t('board.regieCost', { n: report.costRappen })}</p>
      ) : null}
      {items.length ? (
        <ul className="film-regie-list">
          {items.map((item) => (
            <li key={item.id} className="film-regie-item">
              <p>
                <strong>{t(KIND_KEY[item.kind])}</strong>
                {' · '}
                {item.applied && !item.reverted ? t('board.regieSafe') : item.reverted ? t('board.regieUndone') : t('board.regieAsk')}
                {item.skipped ? ` · ${item.skipped}` : ''}
              </p>
              <p>{item.warum}</p>
              {item.applied && !item.reverted ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={locked}
                  onClick={() => void run(item.id, () => api.ai.filmRegieRevert(dialog.id, item.id))}
                >
                  {busy === item.id ? '…' : t('board.regieUndo')}
                </button>
              ) : null}
              {!item.applied && !item.reverted && item.stufe === 'frage' ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={locked}
                  onClick={() => void run(item.id, () => api.ai.filmRegieApply(dialog.id, item.id))}
                >
                  {busy === item.id ? '…' : t('board.regieApply')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {report?.vision?.length ? (
        <ul className="film-regie-list">
          {report.vision.map((note) => (
            <li key={note.panelId}>
              {note.ok ? t('board.regieVisionOk') : t('board.regieVisionBad')}: {note.note}
            </li>
          ))}
        </ul>
      ) : null}
      <label className="film-regie-vision">
        <input
          type="checkbox"
          checked={visionOn}
          disabled={locked}
          onChange={(event) => void toggleVision(event.target.checked)}
        />
        {t('board.regieVision')}
      </label>
    </section>
  )
}
