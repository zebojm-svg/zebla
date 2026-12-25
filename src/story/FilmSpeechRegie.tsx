import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCostAbout } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'
import { PRICE_RAPPEN } from '../../shared/price-table'
import { SPEECH_REGIE_RAPPEN, type SpeechRegiePlan } from '../../shared/speech-delivery'
import { runAudioEnsurePass } from './runAudioEnsurePass'

type Props = { dialog: Dialog; onDialog: (dialog: Dialog) => void }

/**
 * Sprech-Regie im Tab «Audio»: Die KI liest die Folge und schlägt pro Zeile die Sprechweise vor.
 * Erst nach «Ja» wird gespeichert und nur das Geänderte neu gesprochen.
 */
export function FilmSpeechRegie({ dialog, onDialog }: Props) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const [note, setNote] = useState('')
  const [plan, setPlan] = useState<SpeechRegiePlan | null>(null)
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const ask = async () => {
    const ok = await confirmCost({
      title: t('speechRegie.ask'),
      description: t('speechRegie.askCost'),
      items: [{ label: t('speechRegie.ask'), amount: formatCostAbout(SPEECH_REGIE_RAPPEN, t) }],
      totalHint: formatCostAbout(SPEECH_REGIE_RAPPEN, t),
    })
    if (!ok) return
    setBusy(t('speechRegie.thinking'))
    setError('')
    setMessage('')
    try {
      const { plan: next } = await api.tts.speechRegiePlan(dialog.id, note)
      setPlan(next)
      setChosen(new Set(next.items.filter((item) => item.changed).map((item) => item.lineId)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const apply = async () => {
    if (!plan) return
    const picked = plan.items.filter((item) => chosen.has(item.lineId))
    if (!picked.length) return
    const rappen = picked.length * PRICE_RAPPEN.voiceEleven
    const ok = await confirmCost({
      title: t('speechRegie.apply', { n: picked.length }),
      description: t('speechRegie.applyCost', { n: picked.length }),
      items: [{ label: t('speechRegie.apply', { n: picked.length }), amount: formatCostAbout(rappen, t) }],
      totalHint: formatCostAbout(rappen, t),
    })
    if (!ok) return
    setError('')
    try {
      setBusy(t('speechRegie.saving'))
      const saved = await api.tts.speechRegieApply(
        dialog.id,
        picked.map((item) => ({ lineId: item.lineId, delivery: item.delivery })),
      )
      onDialog(saved.dialog)
      if (saved.respeakIds.length) {
        setBusy(t('speechRegie.speaking', { n: saved.respeakIds.length }))
        const outcome = await runAudioEnsurePass({
          dialog: saved.dialog,
          force: true,
          lineIds: saved.respeakIds,
          onDialog,
        })
        setMessage(outcome.message || t('speechRegie.done', { n: outcome.done }))
      } else {
        setMessage(t('speechRegie.done', { n: 0 }))
      }
      setPlan(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const toggle = (id: string) =>
    setChosen((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const changed = plan?.items.filter((item) => item.changed) ?? []
  const same = plan ? plan.items.length - changed.length : 0
  return (
    <div className="speech-regie">
      <p className="muted">{t('speechRegie.intro')}</p>
      <textarea
        className="input speech-regie-note"
        rows={2}
        value={note}
        placeholder={t('speechRegie.notePlaceholder')}
        onChange={(event) => setNote(event.target.value)}
        disabled={Boolean(busy)}
      />
      <div className="button-row">
        <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => void ask()}>
          {busy && !plan ? busy : plan ? t('speechRegie.again') : t('speechRegie.ask')} · {formatCostAbout(SPEECH_REGIE_RAPPEN, t)}
        </button>
      </div>
      {error ? <p className="alert alert-error">{error}</p> : null}
      {message ? <p className="muted">{message}</p> : null}
      {plan ? (
        <div className="speech-regie-plan">
          {plan.summary ? <p className="speech-regie-summary">{plan.summary}</p> : null}
          {changed.length ? (
            <div className="button-row speech-regie-pick">
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChosen(new Set(changed.map((item) => item.lineId)))}>
                {t('speechRegie.pickAll')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setChosen(new Set(changed.filter((item) => item.thought).map((item) => item.lineId)))}
              >
                {t('speechRegie.pickThoughts')}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setChosen(new Set())}>
                {t('speechRegie.pickNone')}
              </button>
            </div>
          ) : null}
          {changed.length ? (
            <ul className="speech-regie-list">
              {changed.map((item) => (
                <li key={item.lineId}>
                  <label className="checkbox-label">
                    <input type="checkbox" checked={chosen.has(item.lineId)} onChange={() => toggle(item.lineId)} />
                    <span>
                      <strong>
                        {item.speaker}
                        {item.thought ? ` (${t('speechRegie.thought')})` : ''}:
                      </strong>{' '}
                      «{item.text}» → <em>{item.delivery.how}</em>
                      {item.delivery.cue ? <span className="muted"> («{item.delivery.cue}»)</span> : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">{t('speechRegie.nothing')}</p>
          )}
          {same > 0 ? <p className="muted">{t('speechRegie.same', { n: same })}</p> : null}
          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary"
              disabled={Boolean(busy) || chosen.size === 0}
              onClick={() => void apply()}
            >
              {busy || t('speechRegie.apply', { n: chosen.size })} · {formatCostAbout(chosen.size * PRICE_RAPPEN.voiceEleven, t)}
            </button>
            <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => setPlan(null)}>
              {t('common.cancel')}
            </button>
          </div>
        </div>
      ) : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </div>
  )
}
