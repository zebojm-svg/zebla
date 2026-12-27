import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { sendDaronSignal } from './daronSignals'
import { useI18n } from '../i18n/I18nContext'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { regiePendingOf, type RegieFixTarget } from '../../shared/film-regie-fix'

/** Ein Bild gross anschauen: Klick oder Esc schliesst. */
export function PictureZoom({ url, onClose }: { url: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="picture-zoom" role="dialog" aria-modal="true" onClick={onClose}>
      <img src={url} alt="" />
      <button type="button" className="btn btn-secondary picture-zoom-close" onClick={onClose}>
        Schliessen
      </button>
    </div>
  )
}

/** Ein Bild, das man zum Vergrössern anklicken kann. */
export function ZoomablePicture({ url, className, label }: { url: string; className?: string; label?: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className={`zoomable-picture${className ? ` ${className}` : ''}`}
        onClick={() => setOpen(true)}
        title="Gross anschauen"
      >
        <img src={url} alt={label ?? ''} loading="lazy" />
        {label ? <span className="zoomable-picture-label">{label}</span> : null}
      </button>
      {open ? <PictureZoom url={url} onClose={() => setOpen(false)} /> : null}
    </>
  )
}

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  target: RegieFixTarget
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
  /** Nach «Übernehmen». */
  onKept?: () => void
  /** Noch nicht ganz: die Person schreibt, was anders sein soll. */
  onFeedback?: (comment: string) => void
}

/**
 * Die Regie hat ein Bild neu gemalt: vorher und neu nebeneinander, gross.
 * «Übernehmen» behält das neue, «Verwerfen» holt das alte zurück.
 */
export function RegiePendingChoice({ dialog, board, target, onUpdated, onKept, onFeedback }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [comment, setComment] = useState('')
  const pending = regiePendingOf(dialog, board, target)
  if (!pending) return null

  const settle = async (keep: boolean) => {
    setBusy(keep ? 'Übernehme …' : 'Verwerfe …')
    setError('')
    try {
      const result = await api.ai.filmRegieSettle(dialog.id, target, keep)
      onUpdated(result.dialog, result.board)
      if (keep) onKept?.()
      // Verworfen: Daron zählt mit, ob dasselbe Bild immer wieder nicht klappt.
      else sendDaronSignal({ kind: 'verworfen', dialogId: dialog.id, key: JSON.stringify(target) })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="regie-pending">
      <p className="regie-pending-title">Die Regie hat das Bild neu gemalt. Gefällt es dir?</p>
      <div className="regie-pending-pair">
        {pending.before ? <ZoomablePicture url={pending.before} label="Vorher" /> : null}
        <ZoomablePicture url={pending.after} label="Neu" className="is-new" />
      </div>
      <div className="abnahme-card-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => void settle(true)}>
          Übernehmen
        </button>
        <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(busy)} onClick={() => void settle(false)}>
          Verwerfen
        </button>
        {busy ? <span className="muted">{busy}</span> : null}
        {error ? <span className="error">{error}</span> : null}
      </div>
      {onFeedback ? (
        <div className="redo-fix">
          <input
            className="input redo-fix-input"
            type="text"
            value={comment}
            maxLength={400}
            disabled={Boolean(busy)}
            placeholder="Noch nicht ganz? Schreib, was anders sein soll …"
            aria-label="Rückmeldung zum neuen Bild"
            onChange={(event) => setComment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && comment.trim()) {
                onFeedback(comment.trim())
                setComment('')
              }
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={Boolean(busy) || !comment.trim()}
            onClick={() => {
              onFeedback(comment.trim())
              setComment('')
            }}
          >
            Regie fragen
          </button>
        </div>
      ) : null}
    </div>
  )
}
