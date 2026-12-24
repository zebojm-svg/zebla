import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import {
  alsoAsStep,
  regiePlanRappen,
  REGIE_FIX_PLAN_RAPPEN,
  type RegieFixAlso,
  type RegieFixPlan,
  type RegieFixStep,
  type RegieFixTarget,
} from '../../shared/film-regie-fix'
import { stageCatalog } from '../../shared/film-stage-places'
import { stageSceneGroups } from '../../shared/film-stage-scene'
import { viewShotsOf } from '../../shared/film-blickwinkel'
import { RegiePendingChoice } from './RegiePendingChoice'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  target: RegieFixTarget
  note: string
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
  onClose: () => void
  /** Neues Bild gleich hier übernehmen oder verwerfen. Aus, wenn die Seite das selbst zeigt. */
  showChoice?: boolean
}

type Phase = 'think' | 'ready' | 'run' | 'done' | 'error'

function usePictureName(dialog: Dialog, board: FilmStoryboard) {
  const { t } = useI18n()
  return (panelId: string, viewId?: string) => {
    const groups = stageSceneGroups(dialog, board)
    const index = groups.findIndex((group) => group.panelIds.includes(panelId))
    const n = index >= 0 ? index + 1 : '?'
    if (!viewId) return t('regieFix.pictureBase', { n })
    const view = board.panels.flatMap((panel) => viewShotsOf(panel)).find((item) => item.id === viewId)
    return t('regieFix.pictureView', { label: view?.label ?? viewId, n })
  }
}

/** Die Regie überlegt, zeigt ihren Plan und führt ihn nach dem Ja aus. */
export function FilmRegieFix({ dialog, board, target, note, onUpdated, onClose, showChoice = true }: Props) {
  const { t } = useI18n()
  const pictureName = usePictureName(dialog, board)
  const [phase, setPhase] = useState<Phase>('think')
  const [plan, setPlan] = useState<RegieFixPlan | null>(null)
  const [steps, setSteps] = useState<RegieFixStep[]>([])
  const [also, setAlso] = useState<RegieFixAlso[]>([])
  const [error, setError] = useState('')
  const [reply, setReply] = useState('')
  const [askOther, setAskOther] = useState(false)
  const [progress, setProgress] = useState({ n: 0, all: 0 })
  const history = useRef(note.trim())
  const started = useRef(false)

  const think = async (text: string) => {
    setPhase('think')
    setError('')
    try {
      const result = await api.ai.filmRegieFixPlan(dialog.id, target, text)
      setPlan(result.plan)
      setSteps(result.plan.schritte)
      setAlso(result.plan.auch)
      setPhase('ready')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Regie konnte nicht überlegen.')
      setPhase('error')
    }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    void think(history.current)
    // Nur beim Öffnen: ein Klick auf «Regie fragen» ist ein Aufruf.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const again = () => {
    const extra = reply.trim()
    if (!extra) return
    const before = plan ? `\nDein letzter Plan: ${plan.frage || plan.verstanden}` : ''
    history.current = `${history.current}${before}\nAntwort der Person: ${extra}`.trim()
    setReply('')
    setAskOther(false)
    void think(history.current)
  }

  const run = async () => {
    setPhase('run')
    setError('')
    setProgress({ n: 0, all: steps.length })
    try {
      for (let index = 0; index < steps.length; index += 1) {
        setProgress({ n: index + 1, all: steps.length })
        const result = await api.ai.filmRegieFixStep(dialog.id, steps[index]!)
        onUpdated(result.dialog, result.board)
      }
      if (target.kind === 'befund') {
        const result = await api.ai.filmRegieFixDone(dialog.id, target.findingId)
        onUpdated(result.dialog, result.board)
      }
      setPhase('done')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ein Schritt ist fehlgeschlagen.')
      setPhase('error')
    }
  }

  const stepLabel = (step: RegieFixStep) => {
    if (step.tool === 'aussehen') return t('regieFix.tool.aussehen', { name: step.name })
    if (step.tool === 'figur') return t('regieFix.tool.figur', { name: step.name })
    if (step.tool === 'raum') {
      const label = stageCatalog(dialog).find((place) => place.key === step.placeKey)?.label ?? step.placeKey
      return t('regieFix.tool.raum', { name: label })
    }
    const name = pictureName(step.panelId, step.viewId)
    return step.tool === 'bild_neu' ? t('regieFix.tool.bildNeu', { bild: name }) : t('regieFix.tool.bildAendern', { bild: name })
  }

  const madeBase = steps.some((step) => (step.tool === 'bild_aendern' || step.tool === 'bild_neu') && !step.viewId)
  const runRappen = regiePlanRappen(steps)

  return (
    <div className="film-regie-fix" role="status">
      {phase === 'think' ? <p className="muted">{t('regieFix.thinking')}</p> : null}
      {plan && phase !== 'think' ? (
        <>
          {plan.verstanden ? <p className="film-regie-fix-said">{plan.verstanden}</p> : null}
          {plan.frage ? (
            <p>
              <strong>{t('regieFix.question')}</strong> {plan.frage}
            </p>
          ) : null}
          {steps.length ? (
            <>
              <p className="muted">{t('regieFix.steps')}</p>
              <ol className="film-regie-fix-steps">
                {steps.map((step, index) => (
                  <li key={`${step.tool}-${index}`} className={phase === 'run' && progress.n === index + 1 ? 'is-now' : undefined}>
                    <strong>{stepLabel(step)}</strong>
                    {step.warum ? ` · ${step.warum}` : ''}
                  </li>
                ))}
              </ol>
            </>
          ) : !plan.frage ? (
            <p className="muted">{t('regieFix.noSteps')}</p>
          ) : null}
          {also.length && phase === 'ready' ? (
            <div className="film-regie-fix-also">
              <p className="muted">
                {t('regieFix.also')} {also.map((item) => pictureName(item.panelId, item.viewId)).join(', ')}
              </p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setSteps((prev) => [...prev, ...also.map(alsoAsStep)])
                  setAlso([])
                }}
              >
                {t('regieFix.alsoAdd')}
              </button>
            </div>
          ) : null}
          <p className="muted">
            {t('regieFix.cost', { plan: plan.planRappen || REGIE_FIX_PLAN_RAPPEN, run: runRappen })}
          </p>
        </>
      ) : null}
      {phase === 'run' ? <p className="muted">{t('regieFix.running', progress)}</p> : null}
      {phase === 'done' ? <p>{madeBase ? t('regieFix.doneBase') : t('regieFix.done')}</p> : null}
      {phase === 'done' && showChoice && target.kind === 'blickwinkel' ? (
        // Grundbilder zeigt die Szene selbst als Vorschlag; Blickwinkel hier.
        <RegiePendingChoice dialog={dialog} board={board} target={target} onUpdated={onUpdated} />
      ) : null}
      {error ? <p className="redo-fix-error">{error}</p> : null}
      {(phase === 'ready' && (plan?.frage || askOther)) || phase === 'error' ? (
        <div className="redo-fix">
          <input
            className="input redo-fix-input"
            type="text"
            value={reply}
            maxLength={400}
            placeholder={plan?.frage ? t('regieFix.answer') : t('regieFix.otherPlaceholder')}
            onChange={(event) => setReply(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') again()
            }}
          />
          <button type="button" className="btn btn-secondary btn-sm" disabled={!reply.trim()} onClick={again}>
            {t('regieFix.replan')}
          </button>
        </div>
      ) : null}
      <div className="film-beautify-actions">
        {phase === 'ready' && steps.length ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void run()}>
            {t('regieFix.run')}
          </button>
        ) : null}
        {phase === 'ready' && steps.length && !askOther ? (
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAskOther(true)}>
            {t('regieFix.other')}
          </button>
        ) : null}
        {phase !== 'run' && phase !== 'think' ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            {phase === 'done' ? t('regieFix.close') : t('regieFix.cancel')}
          </button>
        ) : null}
      </div>
    </div>
  )
}

type FieldProps = {
  dialog: Dialog
  board: FilmStoryboard
  target: RegieFixTarget
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

/** Feld «Was stimmt nicht?» mit «Regie fragen». Für Orte und Blickwinkel. */
export function RegieFixField({ dialog, board, target, disabled, onUpdated }: FieldProps) {
  const { t } = useI18n()
  const [note, setNote] = useState('')
  const [asked, setAsked] = useState('')
  if (asked) {
    return (
      <FilmRegieFix
        dialog={dialog}
        board={board}
        target={target}
        note={asked}
        onUpdated={onUpdated}
        onClose={() => setAsked('')}
      />
    )
  }
  return (
    <div className="redo-fix">
      <input
        className="input redo-fix-input"
        type="text"
        value={note}
        maxLength={400}
        disabled={disabled}
        placeholder={t('regieFix.placeholder')}
        aria-label={t('regieFix.placeholder')}
        onChange={(event) => setNote(event.target.value)}
      />
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disabled || !note.trim()}
        onClick={() => {
          setAsked(note.trim())
          setNote('')
        }}
      >
        {t('regieFix.ask', { n: REGIE_FIX_PLAN_RAPPEN })}
      </button>
    </div>
  )
}
