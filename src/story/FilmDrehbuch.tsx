import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import {
  BRIEF_FIX_RAPPEN,
  briefsOf,
  DREHBUCH_RAPPEN,
  type PictureBrief,
} from '../../shared/film-drehbuch'
import { formatCostAbout } from '../lib/costEstimates'
import type { CostEstimate } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'

type Confirm = (estimate: CostEstimate) => Promise<boolean>
type Updated = (dialog: Dialog, board: FilmStoryboard) => void

/** Oben im Schritt «Bilder»: Drehbuch für alle Bilder schreiben lassen. */
export function FilmDrehbuch({
  dialog,
  board,
  disabled,
  confirmCost,
  onUpdated,
}: {
  dialog: Dialog
  board: FilmStoryboard
  disabled?: boolean
  confirmCost: Confirm
  onUpdated: Updated
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const all = board.panels.flatMap((panel) => briefsOf(panel))
  const look = all.filter((brief) => brief.regieOk === false).length

  const write = async () => {
    const ok = await confirmCost({
      title: all.length ? t('board.briefsRewrite') : t('board.briefsWrite'),
      description: t('board.briefsHint'),
      items: [{ label: t('board.briefsWrite'), amount: formatCostAbout(DREHBUCH_RAPPEN, t) }],
      totalHint: formatCostAbout(DREHBUCH_RAPPEN, t),
    })
    if (!ok) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      const result = await api.ai.filmDrehbuchWrite(dialog.id)
      onUpdated(result.dialog, result.board)
      setNote(
        [t('board.briefsDone', { n: result.count, look: result.needLook }), result.overallDe].filter(Boolean).join(' '),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Drehbuch liess sich nicht schreiben.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="film-drehbuch card">
      <p>
        <strong>{t('board.briefsTitle')}</strong>
      </p>
      <p className="muted">
        {all.length ? t('board.briefsHave', { n: all.length, look }) : t('board.briefsNone')}
      </p>
      <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={() => void write()}>
        {busy ? t('board.briefsBusy') : all.length ? t('board.briefsRewrite') : t('board.briefsWrite')}
      </button>
      {note ? <p className="muted">{note}</p> : null}
      {error ? <p className="redo-fix-error">{error}</p> : null}
    </section>
  )
}

/** Ein Auftrag aus dem Drehbuch: was man sieht, welche Vorlagen, was die Regie sagt. Mit «Auftrag ändern». */
export function FilmBriefCard({
  dialog,
  master,
  brief,
  disabled,
  confirmCost,
  onUpdated,
}: {
  dialog: Dialog
  master: FilmStoryboardPanel
  brief: PictureBrief
  disabled?: boolean
  confirmCost: Confirm
  onUpdated: Updated
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const refs = brief.refs
    .map((key) => (key === 'stil' ? t('board.briefRefStyle') : key.startsWith('figur:') ? key.slice(6) : key))
    .join(', ')

  const fix = async () => {
    const said = text.trim()
    if (!said) return
    const ok = await confirmCost({
      title: t('board.briefFix'),
      description: t('board.briefFixHint'),
      items: [{ label: t('board.briefFix'), amount: formatCostAbout(BRIEF_FIX_RAPPEN, t) }],
      totalHint: formatCostAbout(BRIEF_FIX_RAPPEN, t),
    })
    if (!ok) return
    setBusy(true)
    setError('')
    try {
      const result = await api.ai.filmDrehbuchFix(dialog.id, master.id, brief.id, said)
      onUpdated(result.dialog, result.board)
      setText('')
      setOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Auftrag liess sich nicht ändern.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="film-brief">
      <p>
        <span className="muted">{t('board.briefLabel')}</span> {brief.seeDe}
      </p>
      <p className="muted">
        {t('board.briefRefs')}: {refs || t('board.briefRefsNone')}
        {brief.whyDe ? ` · ${brief.whyDe}` : ''}
      </p>
      {brief.regieDe ? (
        <p className={brief.regieOk === false ? 'alert alert-warn' : 'muted'}>
          {t('board.briefRegie')}: {brief.regieDe}
        </p>
      ) : null}
      {brief.noteDe ? (
        <p className="muted">
          {t('board.briefYourNote')}: {brief.noteDe}
        </p>
      ) : null}
      {open ? (
        <div className="redo-fix">
          <input
            type="text"
            value={text}
            placeholder={t('board.briefFixPlaceholder')}
            disabled={disabled || busy}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy || !text.trim()} onClick={() => void fix()}>
            {busy ? t('board.briefsBusy') : t('board.briefFix')}
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn-secondary btn-sm" disabled={disabled} onClick={() => setOpen(true)}>
          {t('board.briefFix')}
        </button>
      )}
      {error ? <p className="redo-fix-error">{error}</p> : null}
    </div>
  )
}
