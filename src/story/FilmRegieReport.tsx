import { useState } from 'react'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { countRegieSummary, isRegieReport, type RegieKind } from '../../shared/film-regie-aufsicht'
import type { MessageKey } from '../i18n/messages'
import type { Dialog } from '../types'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../../shared/film-storyboard'
import { FilmRegieFix } from './FilmRegieFix'
import { filmLineNumbers } from '../../shared/film-slides'
import { lineStoryText } from '../../shared/film-dialog-native'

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
  const [fixing, setFixing] = useState('')
  const board = isFilmStoryboard(dialog.filmStoryboard) ? normalizeFilmStoryboard(dialog.filmStoryboard) : null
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

  // Welche Zeile ein Befund meint, mit derselben Nummer wie im Editor.
  const lineRef = new Map(
    filmLineNumbers(dialog).map((row) => [row.line.id, { n: row.n, text: lineStoryText(row.line).slice(0, 90) }]),
  )
  const isOpen = (item: (typeof items)[number]) =>
    !item.done && !item.reverted && (!item.applied || Boolean(item.skipped)) && item.stufe === 'frage'
  const openItems = items.filter(isOpen)
  const restItems = items.filter((item) => !isOpen(item))
  const renderItem = (item: (typeof items)[number]) => (
    <li key={item.id} className="film-regie-item">
      <p>
        <strong>{t(KIND_KEY[item.kind])}</strong>
        {' · '}
        {item.done
          ? t('regieFix.findingDone')
          : item.applied && !item.reverted
            ? t('board.regieSafe')
            : item.reverted
              ? t('board.regieUndone')
              : t('board.regieAsk')}
        {item.skipped && !item.done ? ` · ${item.skipped}` : ''}
      </p>
      {item.lineId && lineRef.get(item.lineId) ? (
        <p className="muted film-regie-line">
          Zeile {lineRef.get(item.lineId)!.n}: «{lineRef.get(item.lineId)!.text}»
        </p>
      ) : null}
      <p>{item.warum}</p>
      {item.applied && !item.reverted && !item.done ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={locked}
          onClick={() => void run(item.id, () => api.ai.filmRegieRevert(dialog.id, item.id))}
        >
          {busy === item.id ? '…' : t('board.regieUndo')}
        </button>
      ) : null}
      {!item.applied && !item.reverted && !item.done && item.stufe === 'frage' ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={locked}
          onClick={() => void run(item.id, () => api.ai.filmRegieApply(dialog.id, item.id))}
        >
          {busy === item.id ? '…' : t('board.regieApply')}
        </button>
      ) : null}
      {board && !item.done && !item.reverted && (item.kind === 'figur' || item.kind === 'szene') && (!item.applied || item.skipped) ? (
        fixing === item.id ? (
          <FilmRegieFix
            dialog={dialog}
            board={board}
            target={{ kind: 'befund', findingId: item.id }}
            note=""
            onUpdated={(next, nextBoard) => onUpdated(next, nextBoard)}
            onClose={() => setFixing('')}
          />
        ) : (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={locked || Boolean(fixing)}
            onClick={() => setFixing(item.id)}
          >
            {t('regieFix.erledigen')}
          </button>
        )
      ) : null}
    </li>
  )

  return (
    <section className="film-regie" aria-label={t('board.regie')}>
      {openItems.length ? (
        <>
          <p className="film-regie-title">{t('board.regieOpen')}</p>
          <ul className="film-regie-list">{openItems.map(renderItem)}</ul>
        </>
      ) : title ? (
        <p className="film-regie-title">{title}</p>
      ) : null}
      <details className="film-regie-details">
        <summary>{t('board.regieDetails')}</summary>
        {title && openItems.length ? <p className="film-regie-title">{title}</p> : null}
        {report ? <p className="muted film-regie-cost">{t('board.regieCost', { n: report.costRappen })}</p> : null}
        {restItems.length ? <ul className="film-regie-list">{restItems.map(renderItem)}</ul> : null}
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
      </details>
    </section>
  )
}
