import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import type { Dialog } from '../types'
import { teamMember } from '../../shared/film-team'
import { teamText } from '../../shared/film-team-texts'
import { filmTabPath } from '../../shared/film-team'
import { onProdChange, prodPlan, prodRunning, readProd, runProd, stopProd, clearProd, type ProdState } from './daronProdRun'

type Tx = (key: Parameters<typeof teamText>[1], vars?: Record<string, string>) => string

function fr(rappen: number): string {
  return (Math.round(rappen) / 100).toFixed(2)
}

/** Daron macht den Film fertig: Plan mit Kosten, Kontingent, Fortschritt, Anhalten und Weitermachen. */
export function DaronProduction({ dialogId, tx }: { dialogId: string; tx: Tx }) {
  const { t } = useI18n()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [state, setState] = useState<ProdState | null>(() => readProd(dialogId))
  const [budget, setBudget] = useState('')
  const [error, setError] = useState('')

  useEffect(() => onProdChange(() => setState(readProd(dialogId))), [dialogId])
  useEffect(() => {
    let alive = true
    api.dialogs
      .get(dialogId)
      .then((res) => {
        if (alive) setDialog(res.dialog)
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'Der Film konnte nicht geladen werden.')
      })
    return () => {
      alive = false
    }
  }, [dialogId, state?.status])

  if (error) return <div className="daron-prod redo-fix-error">{error}</div>
  if (!dialog) return <div className="daron-prod muted">…</div>

  const lines = dialog.sections.reduce((n, s) => n + s.lines.length, 0)
  if (!lines) return <div className="daron-prod">{tx('prod.noScript')}</div>

  const plan = prodPlan(dialog, state?.done ?? [])
  const open = plan.filter((step) => step.open)
  const total = open.reduce((sum, step) => sum + step.rappen, 0)
  const spent = state?.spentRappen ?? 0
  const suggested = Math.max(1, Math.ceil(((total + spent) * 1.25) / 50) / 2)
  const budgetFr = budget || (state ? fr(state.budgetRappen) : suggested.toFixed(2))
  const budgetRappen = Math.round(Number.parseFloat(budgetFr.replace(',', '.')) * 100) || 0
  const isRunning = prodRunning() === dialogId
  const busyElsewhere = Boolean(prodRunning()) && !isRunning

  const start = () => {
    if (!budgetRappen) return
    void runProd(dialog, budgetRappen, t)
  }

  return (
    <div className="daron-prod">
      <strong>{tx('prod.title')}</strong>
      <ul className="daron-prod-steps">
        {plan.map((step) => {
          const done = state?.done.includes(step.id) || !step.open
          const now = state?.current === step.id
          return (
            <li key={step.id} className={now ? 'is-now' : done ? 'is-done' : ''}>
              <span>{done ? '✓' : now ? '…' : '○'}</span>
              <img src={teamMember(step.member).avatar} alt="" width={20} height={20} />
              <span>
                {teamMember(step.member).name}: {tx(`prod.step.${step.id}`)}
                {!done && step.rappen ? <span className="muted"> · ≈ {fr(step.rappen)} Fr.</span> : null}
              </span>
            </li>
          )
        })}
      </ul>
      {state?.step && isRunning ? <div className="muted">{state.step}</div> : null}
      {state?.note && !isRunning ? <div>{state.note}</div> : null}
      <div className="muted">
        {tx('prod.money', { spent: fr(spent), budget: state ? fr(state.budgetRappen) : budgetFr, open: fr(total) })}
      </div>
      {isRunning ? (
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => stopProd()}>
          {tx('prod.stop')}
        </button>
      ) : state?.status === 'done' ? (
        <div className="daron-prod-row">
          <Link className="btn btn-secondary btn-sm" to={filmTabPath(dialogId, 'review')}>
            {tx('prod.toReview')}
          </Link>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => clearProd(dialogId)}>
            {tx('prod.reset')}
          </button>
        </div>
      ) : (
        <div className="daron-prod-row">
          <label>
            {tx('prod.budget')}{' '}
            <input className="input" inputMode="decimal" value={budgetFr} onChange={(e) => setBudget(e.target.value)} style={{ width: '5rem' }} /> Fr.
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={busyElsewhere || !budgetRappen || !open.length} onClick={start}>
            {state ? tx('prod.resume') : tx('prod.start')}
          </button>
        </div>
      )}
      {!isRunning && state?.status !== 'done' ? <div className="muted daron-prod-small">{tx('prod.hint')}</div> : null}
    </div>
  )
}
