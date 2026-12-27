import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n/I18nContext'
import { storyWorkflow, type WorkflowStepId } from '../../shared/film-workflow'
import { formatCostAbout } from '../lib/costEstimates'
import { HelpInfo, type HelpTopic } from '../components/HelpInfo'
import type { MessageKey } from '../i18n/messages'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { nextButtonLabel } from './workflowLabel'
import { api } from '../api/client'
import { filmLineNumbers } from '../../shared/film-slides'
import { emitFilmUpdate } from './daronProdRun'

type Props = {
  dialog: Dialog
  board?: FilmStoryboard | null
  current: WorkflowStepId
  nextSlot?: ReactNode
  extra?: ReactNode
}

function hrefFor(id: string, step: WorkflowStepId): string {
  if (step === 'story') return `/dialog/${id}`
  if (step === 'pictures') return `/dialog/${id}/board`
  if (step === 'mimic') return `/dialog/${id}/mimik`
  if (step === 'translate') return `/dialog/${id}/translate`
  return `/dialog/${id}/audio`
}

function helpFor(action: string): HelpTopic | null {
  if (action === 'write') return 'makeDialog'
  if (action === 'prepare') return 'prepare'
  if (action === 'paint') return 'paint'
  if (action === 'mimic') return 'mimic'
  if (action === 'translate') return 'target'
  if (action === 'voices') return 'voices'
  return null
}

export function FilmGuide({ dialog, board, current, nextSlot, extra }: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [fitBusy, setFitBusy] = useState(false)
  const [fitError, setFitError] = useState('')
  const guide = storyWorkflow(dialog, board ?? null)
  const staleLines = guide.steps.find((step) => step.id === 'pictures' && step.state === 'stale')?.stale?.lines ?? []
  const numbers = staleLines.length ? filmLineNumbers(dialog) : null
  const staleNs = staleLines.map((id) => numbers?.find((row) => row.line.id === id)?.n).filter((n): n is number => typeof n === 'number')
  const markFit = async () => {
    setFitBusy(true)
    setFitError('')
    try {
      const { dialog: next } = await api.ai.filmPicturesFit(dialog.id, staleLines)
      emitFilmUpdate(next)
    } catch (err) {
      setFitError(err instanceof Error ? err.message : String(err))
    } finally {
      setFitBusy(false)
    }
  }
  const next = guide.next
  const help = next
    ? next.action === 'mimic' && next.items.some((item) => item.label.includes('Mund') || item.label.includes('Lebendig'))
      ? 'living'
      : helpFor(next.action)
    : null
  const nextHref = next ? (next.action === 'play' ? `/dialog/${dialog.id}/slideshow` : hrefFor(dialog.id, next.step)) : ''
  const here = next && next.step === current && next.action !== 'play'

  return (
    <section className="film-guide" aria-label={t('guide.title')}>
      <div className="film-guide-row">
        {/* Checkliste: jeder Punkt ist ein Link, die Reihenfolge ist frei. */}
        <nav className="film-guide-checklist" aria-label={t('guide.title')}>
          {/* Der Stand pro Schritt steht jetzt im Seitenmenü links. */}
          <button
            type="button"
            className="film-guide-toggle"
            aria-expanded={open}
            onClick={() => setOpen((on) => !on)}
            title={open ? t('guide.collapse') : t('guide.expand')}
          >
            {open ? '▴' : '▾'}
          </button>
        </nav>
        {next ? (
          <span className="film-guide-next-wrap" data-daron="naechster-schritt">
            {here && nextSlot ? (
              nextSlot
            ) : here ? (
              // Schon auf der richtigen Seite: zu den Knöpfen der Szenen springen statt auf sich selbst zu zeigen.
              <a className="btn btn-primary film-next-btn" href="#film-scenes">
                {nextButtonLabel(t, next)}
              </a>
            ) : next.action === 'play' ? (
              <Link className="btn btn-primary film-next-btn" to={nextHref}>
                {nextButtonLabel(t, next)}
              </Link>
            ) : (
              // Gehört zu einem anderen Schritt: nur ein kleiner Hinweis, das Seitenmenü zeigt den Stand schon.
              <Link className="film-next-link" to={nextHref}>
                Als Nächstes: {nextButtonLabel(t, next)} →
              </Link>
            )}
            {help && (here || next.action === 'play') ? <HelpInfo topic={help} vars={{ cost: formatCostAbout(next.rappen, t) }} /> : null}
            {next.action === 'play' ? (
              // Alles gemacht: als Letztes schaut die Regie den Film an.
              <Link className="btn btn-secondary" to={`/dialog/${dialog.id}/abnahme`}>
                {t('guide.review')}
              </Link>
            ) : null}
          </span>
        ) : null}
        {current === 'mimic' ? (
          <Link className="btn btn-ghost btn-sm" to={`/dialog/${dialog.id}/translate`}>
            {t('board.skipMimic')}
          </Link>
        ) : null}
      </div>
      {staleLines.length ? (
        <p className="film-guide-stale">
          {t('guide.staleFit', { lines: staleNs.join(', ') })}{' '}
          <button type="button" className="btn btn-secondary btn-sm" data-daron="bilder-passen" disabled={fitBusy} onClick={() => void markFit()}>
            {fitBusy ? '…' : t('guide.staleFitBtn')}
          </button>
          {fitError ? <span className="alert alert-warn">{fitError}</span> : null}
        </p>
      ) : null}
      {guide.regieQuestions > 0 ? (
        <p className="film-guide-regie">{t('guide.regieQ', { n: guide.regieQuestions })}</p>
      ) : null}
      {extra}
      {open ? (
        <ul className="film-guide-list">
          {guide.steps.map((step) => (
            <li key={step.id}>
              <Link to={hrefFor(dialog.id, step.id)}>
                {t(`chrome.${step.id}` as MessageKey)} · {t(`guide.${step.state === 'done' ? 'done' : step.state === 'stale' ? 'stale' : step.state === 'error' ? 'error' : step.state === 'running' ? 'running' : 'open'}` as MessageKey)}
              </Link>
              <span className="muted"> {step.reason}</span>
              {step.stale && (step.stale.lines.length || step.stale.pictures.length || step.stale.voices.length) ? (
                <span className="muted">
                  {' '}
                  {step.stale.lines.length ? t('guide.staleLines', { n: step.stale.lines.length }) : ''}
                  {step.stale.pictures.length ? ` · ${t('guide.stalePictures', { n: step.stale.pictures.length })}` : ''}
                  {step.stale.voices.length ? ` · ${t('guide.staleVoices', { n: step.stale.voices.length })}` : ''}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
