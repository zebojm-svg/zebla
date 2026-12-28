import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { LANGUAGES, languageLabel } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { estimateBirkenbihl, estimateTranslate, type CostEstimate } from '../lib/costEstimates'
import type { FassungStand, SprachBefund, SprachPruefung } from '../../shared/film-fassungen'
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
  const [checks, setChecks] = useState<Record<string, SprachPruefung | null>>({})
  const [openCheck, setOpenCheck] = useState('')
  const [edits, setEdits] = useState<Record<string, string>>({})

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
          const saved = await api.ai.filmSprachePruefung(dialog.id, code).catch(() => null)
          if (off) return
          if (saved?.pruefung) setChecks((prev) => ({ ...prev, [code]: saved.pruefung }))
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

  async function runCheck(code: string) {
    const lines = stands[code]?.text || 40
    const ok = await confirmCost({
      title: t('fassung.check.costTitle', { lang: languageLabel(code) }),
      description: t('fassung.check.costBody'),
      items: [{ label: t('cost.dialogLines'), amount: String(lines) }],
      totalHint: t('fassung.check.cost'),
    })
    if (!ok) return
    setBusy(code)
    setError('')
    setMessage(t('fassung.check.running', { lang: languageLabel(code) }))
    try {
      const res = await api.ai.filmSprachePruefung(dialog.id, code, true)
      setChecks((prev) => ({ ...prev, [code]: res.pruefung }))
      setOpenCheck(code)
      setMessage(res.pruefung?.befunde.length ? t('fassung.check.found', { n: res.pruefung.befunde.length }) : t('fassung.check.none'))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(null)
    }
  }

  async function fix(code: string, b: SprachBefund, mode: 'text' | 'ton' | 'weg') {
    setBusy(code)
    setError('')
    try {
      const res = await api.ai.filmSpracheFix(dialog.id, code, b.lineId, mode, mode === 'text' ? (edits[b.lineId] ?? b.vorschlag ?? b.text) : undefined)
      setChecks((prev) => ({ ...prev, [code]: res.pruefung }))
      setStands((prev) => ({ ...prev, [code]: res.stand }))
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(null)
      return
    }
    setBusy(null)
    // Neuer Text: Birkenbihl gleich wieder dazu (wenig Kosten). Den Ton spricht man danach mit «Stimmen sprechen».
    if (mode === 'text') await runSteps(code, 'text')
  }

  const shownCheck = openCheck ? checks[openCheck] : null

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
                {s && !textOpen && s.text > 0 ? (
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy || disabled} onClick={() => void runCheck(code)}>
                    {checks[code] ? t('fassung.check.again') : t('fassung.check.run')}
                  </button>
                ) : null}
                {checks[code] ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-expanded={openCheck === code}
                    onClick={() => setOpenCheck(openCheck === code ? '' : code)}
                  >
                    {t('fassung.check.show', { n: checks[code]!.befunde.length })}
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
      {shownCheck ? (
        <div className="film-fassungen-check">
          <h4>
            {t('fassung.check.title', { lang: languageLabel(openCheck) })}{' '}
            <small className="muted">
              {t('fassung.check.meta', { n: shownCheck.geprueft, date: new Date(shownCheck.at).toLocaleString('de-CH') })}
            </small>
          </h4>
          {shownCheck.befunde.length === 0 ? <p className="muted">{t('fassung.check.none')}</p> : null}
          <ol className="film-fassungen-befunde">
            {shownCheck.befunde.map((b) => (
              <li key={`${b.lineId}-${b.art}`}>
                <p>
                  <b>
                    {t('fassung.check.line', { nr: b.nr })} · {b.speaker}
                  </b>{' '}
                  {b.art === 'ton' ? <span className="chip">{t('fassung.check.tonChip')}</span> : null}
                </p>
                <p className="muted">{b.native}</p>
                <p lang={openCheck}>{b.text}</p>
                <p>{b.problem}</p>
                {b.art === 'uebersetzung' ? (
                  <label className="film-fassungen-fix">
                    <span>{t('fassung.check.newText')}</span>
                    <input
                      className="input"
                      lang={openCheck}
                      dir="auto"
                      value={edits[b.lineId] ?? b.vorschlag ?? b.text}
                      onChange={(e) => setEdits((prev) => ({ ...prev, [b.lineId]: e.target.value }))}
                    />
                  </label>
                ) : null}
                <span className="film-fassungen-actions">
                  {b.art === 'uebersetzung' ? (
                    <button type="button" className="btn btn-primary btn-sm" disabled={!!busy || disabled} onClick={() => void fix(openCheck, b, 'text')}>
                      {t('fassung.check.take')}
                    </button>
                  ) : (
                    <button type="button" className="btn btn-primary btn-sm" disabled={!!busy || disabled} onClick={() => void fix(openCheck, b, 'ton')}>
                      {t('fassung.check.reSpeak')}
                    </button>
                  )}
                  <button type="button" className="btn btn-secondary btn-sm" disabled={!!busy || disabled} onClick={() => void fix(openCheck, b, 'weg')}>
                    {t('fassung.check.fine')}
                  </button>
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {busy ? <p className="muted" role="status">{t('fassung.running', { msg: message })}</p> : message ? <p className="muted" role="status">{message}</p> : null}
      {error ? <div className="alert alert-error">{shownError(error, t)}</div> : null}
    </section>
  )
}

