import { useState } from 'react'
import { api } from '../api/client'
import { LANGUAGES, languageLabel } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { estimateBirkenbihl, estimateTranslate, type CostEstimate } from '../lib/costEstimates'
import type { Dialog } from '../types'

type Props = {
  dialog: Pick<Dialog, 'id' | 'targetLanguage' | 'sourceLanguage' | 'fassungen' | 'eigeneSprachen' | 'sections'>
  confirmCost: (estimate: CostEstimate) => Promise<boolean>
  disabled?: boolean
}

type Stand = { source: string; lines: number; untertitel: number; birkenbihl: Record<string, number> }

/** Englisch zuerst: damit versteht fast jede Klasse auf der Welt den Film. */
const VORSCHLAG = 'en'
const MAX_RUNDEN = 120

/**
 * Tab Übersetzung: weitere eigene Sprachen. Untertitel und Wort für Wort in z. B. Englisch,
 * damit auch wer kein Deutsch kann mit dem Film die Zielsprache lernt.
 */
export function FilmEigeneSprachen({ dialog, confirmCost, disabled }: Props) {
  const { t } = useI18n()
  const [sources, setSources] = useState<string[]>([dialog.sourceLanguage, ...(dialog.eigeneSprachen ?? [])])
  const [stands, setStands] = useState<Record<string, Stand>>({})
  const [pick, setPick] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const targets = [dialog.targetLanguage, ...(dialog.fassungen ?? [])]
  const free = LANGUAGES.filter((l) => !sources.includes(l.code) && l.code !== dialog.targetLanguage)
  const suggest = free.some((l) => l.code === VORSCHLAG) ? VORSCHLAG : ''
  const chosen = pick || suggest
  const lineCount = dialog.sections.reduce((n, s) => n + s.lines.length, 0)

  async function run(code: string) {
    const ok = await confirmCost({
      ...estimateTranslate(lineCount, t),
      title: t('eigene.cost.title', { lang: languageLabel(code) }),
      description: t('eigene.cost.body', { n: targets.filter((x) => x !== code).length }),
      items: [
        ...estimateTranslate(lineCount, t).items,
        ...estimateBirkenbihl(lineCount * Math.max(1, targets.filter((x) => x !== code).length), t).items.slice(1),
      ],
    })
    if (!ok) return
    setBusy(code)
    setError('')
    setPick('')
    let stuck = 0
    let last = -1
    try {
      for (let i = 0; i < MAX_RUNDEN; i++) {
        const res = await api.ai.filmEigeneStep(dialog.id, code)
        setSources(res.sources)
        setStands((prev) => ({ ...prev, [code]: res.stand }))
        setMessage(res.message)
        if (res.fertig) break
        const progress = res.stand.untertitel + Object.values(res.stand.birkenbihl).reduce((a, b) => a + b, 0)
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

  const extra = sources.slice(1)

  return (
    <section className="film-fassungen film-eigene" aria-label={t('eigene.title')}>
      <h3>{t('eigene.title')}</h3>
      <p className="muted">{t('eigene.hint', { main: languageLabel(dialog.sourceLanguage) })}</p>
      {extra.length ? (
        <ul className="film-fassungen-list">
          {extra.map((code) => {
            const s = stands[code]
            return (
              <li key={code}>
                <b>{languageLabel(code)}</b>{' '}
                {s ? (
                  <span className="muted">
                    {t('eigene.stand', { u: s.untertitel, n: s.lines })}
                    {Object.entries(s.birkenbihl).map(([target, n]) => ` · ${languageLabel(target)} ${n}/${s.lines}`)}
                  </span>
                ) : null}{' '}
                <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy || disabled} onClick={() => void run(code)}>
                  {t('eigene.complete')}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}
      <div className="film-fassungen-add">
        <label className="lang-select-row">
          <span>{t('eigene.pick')}</span>
          <select value={chosen} disabled={!!busy || disabled} onChange={(e) => setPick(e.target.value)} aria-label={t('eigene.pick')}>
            <option value="">–</option>
            {free.map((l) => (
              <option key={l.code} value={l.code}>
                {languageLabel(l.code)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-primary btn-sm" disabled={!chosen || !!busy || disabled} onClick={() => void run(chosen)}>
          {t('eigene.add')}
        </button>
      </div>
      {busy ? <p className="muted" role="status">{t('fassung.running', { msg: message })}</p> : message ? <p className="muted" role="status">{message}</p> : null}
      {error ? <div className="alert alert-error">{shownError(error, t)}</div> : null}
    </section>
  )
}
