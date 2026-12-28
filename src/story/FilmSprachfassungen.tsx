import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { LANGUAGES, languageLabel } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { estimateBirkenbihl, estimateTranslate, type CostEstimate } from '../lib/costEstimates'
import type { FassungStand } from '../../shared/film-fassungen'
import type { Dialog } from '../types'

type Props = {
  dialog: Pick<Dialog, 'id' | 'targetLanguage' | 'sourceLanguage' | 'fassungen'>
  /** Fragt vor Kosten nach (useCostConfirm der Seite). */
  confirmCost: (estimate: CostEstimate) => Promise<boolean>
  disabled?: boolean
}

/** Höchstens so viele Runden ohne Fortschritt, dann hält die Schleife an. */
const MAX_RUNDEN = 60

/** Tab Übersetzung: weitere Zielsprachen eines Films (Sprachfassungen). */
export function FilmSprachfassungen({ dialog, confirmCost, disabled }: Props) {
  const { t } = useI18n()
  const [targets, setTargets] = useState<string[]>([dialog.targetLanguage, ...(dialog.fassungen ?? [])])
  const [stands, setStands] = useState<Record<string, FassungStand>>({})
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let off = false
    void (async () => {
      try {
        const res = await api.ai.filmSprache(dialog.id)
        if (off) return
        setTargets(res.targets)
        for (const code of res.targets.slice(1)) {
          const r = await api.ai.filmSprache(dialog.id, code)
          if (off) return
          setStands((prev) => ({ ...prev, [code]: r.stand }))
        }
      } catch {
        /* Karte bleibt leer, der Rest der Seite geht. */
      }
    })()
    return () => {
      off = true
    }
  }, [dialog.id])

  const extra = targets.slice(1)
  const free = LANGUAGES.filter(
    (l) => l.code !== dialog.sourceLanguage && !targets.includes(l.code),
  )

  async function runSteps(code: string, step: 'text' | 'ton') {
    setBusy(code)
    setError('')
    let stuck = 0
    let last = -1
    try {
      for (let i = 0; i < MAX_RUNDEN; i++) {
        const res = await api.ai.filmSpracheStep(dialog.id, code, step)
        setTargets(res.targets)
        setStands((prev) => ({ ...prev, [code]: res.stand }))
        setMessage(res.message)
        if (res.fertig) break
        const progress = step === 'ton' ? res.stand.audio : res.stand.text + res.stand.birkenbihl
        stuck = progress > last ? 0 : stuck + 1
        last = progress
        if (stuck >= 2) {
          setMessage(t('fassung.stuck'))
          break
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  async function addText(code: string) {
    const lines = stands[code]?.lines || stands[dialog.targetLanguage]?.lines || 40
    const base = estimateTranslate(lines, t)
    const bb = estimateBirkenbihl(lines, t)
    const ok = await confirmCost({
      ...base,
      title: t('fassung.costText.title', { lang: languageLabel(code) }),
      description: t('fassung.costText.body'),
      items: [...base.items, ...bb.items.slice(1)],
    })
    if (!ok) return
    setPick('')
    await runSteps(code, 'text')
  }

  async function addVoices(code: string, open: number) {
    const ok = await confirmCost({
      title: t('fassung.costVoice.title', { lang: languageLabel(code) }),
      description: t('fassung.costVoice.body'),
      items: [{ label: t('cost.dialogLines'), amount: String(open) }],
      totalHint: t('fassung.voiceCost'),
    })
    if (!ok) return
    await runSteps(code, 'ton')
  }

  return (
    <section className="film-fassungen card" aria-labelledby="film-fassungen-title">
      <h3 id="film-fassungen-title">{t('fassung.title')}</h3>
      <p className="muted">{t('fassung.intro')}</p>
      <ul className="film-fassungen-list">
        <li>
          <b>{languageLabel(dialog.targetLanguage)}</b> <span className="muted">· {t('fassung.main')}</span>
        </li>
        {extra.map((code) => {
          const s = stands[code]
          const textOpen = s ? s.text < s.lines || s.birkenbihl < s.lines : false
          const voiceOpen = s ? Math.max(0, s.text - s.audio) : 0
          return (
            <li key={code}>
              <b>{languageLabel(code)}</b>{' '}
              {s ? (
                <span className="muted">
                  · {t('fassung.stand', { text: s.text, lines: s.lines, bb: s.birkenbihl, audio: s.audio })}
                  {s.veraltet.length ? ` · ${t('fassung.old', { n: s.veraltet.length })}` : ''}
                </span>
              ) : null}
              <span className="film-fassungen-actions">
                {textOpen ? (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy || disabled} onClick={() => void addText(code)}>
                    {t('fassung.moreText')}
                  </button>
                ) : null}
                {s && !textOpen && voiceOpen > 0 ? (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy || disabled} onClick={() => void addVoices(code, voiceOpen)}>
                    {t('fassung.voices', { n: voiceOpen })}
                  </button>
                ) : null}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="film-fassungen-add">
        <label className="lang-select-row">
          <span>{t('fassung.pick')}</span>
          <select value={pick} disabled={!!busy || disabled} onChange={(e) => setPick(e.target.value)} aria-label={t('fassung.pick')}>
            <option value="">–</option>
            {free.map((l) => (
              <option key={l.code} value={l.code}>
                {languageLabel(l.code)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-primary btn-sm" disabled={!pick || !!busy || disabled} onClick={() => void addText(pick)}>
          {t('fassung.add')}
        </button>
      </div>
      {busy ? <p className="muted" role="status">{t('fassung.running', { msg: message })}</p> : message ? <p className="muted" role="status">{message}</p> : null}
      {error ? <div className="alert alert-error">{shownError(error, t)}</div> : null}
    </section>
  )
}

