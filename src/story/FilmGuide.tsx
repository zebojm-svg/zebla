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

type Props = {
  dialog: Dialog
  board?: FilmStoryboard | null
  current: WorkflowStepId
  nextSlot?: ReactNode
  extra?: ReactNode
}

const ORDER: WorkflowStepId[] = ['story', 'pictures', 'mimic', 'translate', 'audio']

function hrefFor(id: string, step: WorkflowStepId): string {
  if (step === 'story') return `/dialog/${id}`
  if (step === 'pictures') return `/dialog/${id}/board`
  if (step === 'mimic') return `/dialog/${id}/mimik`
  if (step === 'translate') return `/dialog/${id}/translate`
  return `/dialog/${id}/audio`
}

function mark(state: string): string {
  if (state === 'done') return '✓'
  if (state === 'stale') return '↻'
  if (state === 'error') return '!'
  if (state === 'running') return '…'
  return '○'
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
  const guide = storyWorkflow(dialog, board ?? null)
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
          {ORDER.map((id) => {
            const step = guide.steps.find((item) => item.id === id)
            const state = step?.state ?? 'open'
            return (
              <Link
                key={id}
                to={hrefFor(dialog.id, id)}
                className={`film-guide-chip is-${state}${current === id ? ' is-here' : ''}`}
                title={step?.reason}
                aria-current={current === id ? 'step' : undefined}
              >
                <span aria-hidden>{mark(state)}</span> {t(`chrome.${id}` as MessageKey)}
              </Link>
            )
          })}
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
          <span className="film-guide-next-wrap">
            {here && nextSlot ? (
              nextSlot
            ) : here ? (
              // Schon auf der richtigen Seite: zu den Knöpfen der Szenen springen statt auf sich selbst zu zeigen.
              <a className="btn btn-primary film-next-btn" href="#film-scenes">
                {nextButtonLabel(t, next)}
              </a>
            ) : (
              <Link className="btn btn-primary film-next-btn" to={nextHref}>
                {nextButtonLabel(t, next)}
              </Link>
            )}
            {help ? <HelpInfo topic={help} vars={{ cost: formatCostAbout(next.rappen, t) }} /> : null}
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
