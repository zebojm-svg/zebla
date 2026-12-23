import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCostAbout } from '../lib/costEstimates'
import { FilmProjectNav } from './FilmProjectNav'
import { FilmGuide } from './FilmGuide'
import { FilmRegieFix } from './FilmRegieFix'
import { filmPlayState } from './filmPlayState'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import { PRICE_RAPPEN } from '../../shared/price-table'
import { REGIE_FIX_PLAN_RAPPEN } from '../../shared/film-regie-fix'
import { abnahmeRappen, type AbnahmeFinding, type AbnahmeKind, type AbnahmeReport } from '../../shared/film-abnahme'
import { normalizeFilmStoryboard, type FilmStoryboard } from '../../shared/film-storyboard'
import type { Dialog } from '../types'

const KIND_LABEL: Record<AbnahmeKind, string> = {
  sprache: 'Sprache',
  bild: 'Bild',
  drehbuch: 'Drehbuch',
  ton: 'Ton',
}

function nowMs() {
  return Date.now()
}

function storeKey(id: string) {
  return `zebla.abnahme.${id}`
}

type Stored = { report: AbnahmeReport; done: string[]; at: number }

function readStored(id: string): Stored | null {
  try {
    const raw = window.localStorage.getItem(storeKey(id))
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}

function writeStored(id: string, value: Stored | null) {
  try {
    if (value) window.localStorage.setItem(storeKey(id), JSON.stringify(value))
    else window.localStorage.removeItem(storeKey(id))
  } catch {
    /* Speicher voll oder gesperrt */
  }
}

/**
 * Tab «Abnahme»: Die Regie schaut den ganzen Film an und listet, was hakt.
 * Jeder Befund: «Erledigen» oder «Passt so».
 */
export function FilmAbnahmePage() {
  const { t } = useI18n()
  const { id } = useParams<{ id: string }>()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [stored, setStored] = useState<Stored | null>(() => (id ? readStored(id) : null))
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()

  useEffect(() => {
    if (!id) return
    api.dialogs
      .get(id)
      .then(({ dialog: d }) => setDialog(d))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
  }, [id, t])

  const board: FilmStoryboard | null = useMemo(
    () => (dialog?.filmStoryboard ? normalizeFilmStoryboard(dialog.filmStoryboard) : null),
    [dialog],
  )

  const save = (next: Stored | null) => {
    setStored(next)
    if (id) writeStored(id, next)
  }

  if (loading) {
    return (
      <div className="page-center">
        <p className="muted">{t('common.loading')}</p>
      </div>
    )
  }
  if (!dialog) {
    return (
      <div className="page-center">
        <p>{error || t('board.missing')}</p>
        <Link to="/">{t('nav.back')}</Link>
      </div>
    )
  }

  const play = filmPlayState(dialog)
  const price = abnahmeRappen(play.pictures)

  const runReview = async () => {
    const ok = await confirmCost({
      title: 'Regie: Film abnehmen',
      description: `Die Regie liest alle ${play.lines} Zeilen mit Übersetzung, schaut ${play.pictures} Bilder mit ihren Zeilen an und misst das Tempo. Geändert wird noch nichts.`,
      items: [{ label: 'Film abnehmen', amount: formatCostAbout(price, t) }],
      totalHint: formatCostAbout(price, t),
    })
    if (!ok) return
    setBusy('Die Regie schaut den Film an … (etwa eine Minute)')
    setError('')
    try {
      const { report } = await api.ai.filmAbnahme(dialog.id)
      save({ report, done: [], at: nowMs() })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const markDone = (findingId: string) => {
    if (!stored) return
    save({ ...stored, done: [...new Set([...stored.done, findingId])] })
  }

  const open = stored ? stored.report.findings.filter((item) => !stored.done.includes(item.id)) : []
  const closed = stored ? stored.report.findings.length - open.length : 0

  return (
    <div className="page">
      <FilmProjectNav dialogId={dialog.id} title={dialog.title} prompt={dialog.filmPrompt || dialog.creationPrompt || ''} />
      <FilmGuide dialog={dialog} current="audio" />
      <div className="page-header">
        <h1>Abnahme</h1>
      </div>
      <section className="panel abnahme">
        <p className="muted">
          Die Regie schaut den fertigen Film an wie ein Zuschauer mit Drehbuch: Sprachfehler in der Übersetzung,
          Bilder, die nicht zu ihren Zeilen passen, fehlende Bild-Marken und zu schnelles Sprechen. Bei jedem Befund
          entscheidest du: <strong>Erledigen</strong> oder <strong>Passt so</strong>.
        </p>
        <div className="abnahme-actions">
          <button type="button" className="btn btn-primary" disabled={Boolean(busy) || play.lines === 0} onClick={() => void runReview()}>
            {stored ? 'Nochmals abnehmen' : 'Regie: Film abnehmen'} · {formatCostAbout(price, t)}
          </button>
          {stored ? (
            <span className="muted">
              {open.length} offen{closed ? ` · ${closed} erledigt` : ''} · {new Date(stored.at).toLocaleString('de-CH')}
            </span>
          ) : null}
        </div>
        {busy ? <p className="muted" role="status">{busy}</p> : null}
        {error ? <p className="error">{error}</p> : null}
        {stored?.report.summary ? <p className="abnahme-summary">{stored.report.summary}</p> : null}
        {stored && !open.length ? (
          <p className="abnahme-clean">Nichts mehr offen. Der Film ist abgenommen.</p>
        ) : null}
        <ul className="abnahme-list">
          {open.map((finding) => (
            <AbnahmeCard
              key={finding.id}
              finding={finding}
              dialog={dialog}
              board={board}
              onDialog={setDialog}
              onDone={() => markDone(finding.id)}
            />
          ))}
        </ul>
      </section>
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </div>
  )
}

function AbnahmeCard({
  finding,
  dialog,
  board,
  onDialog,
  onDone,
}: {
  finding: AbnahmeFinding
  dialog: Dialog
  board: FilmStoryboard | null
  onDialog: (dialog: Dialog) => void
  onDone: () => void
}) {
  const { t } = useI18n()
  const [fix, setFix] = useState(finding.fix ?? '')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [regie, setRegie] = useState(false)
  const lines = finding.lineNos.length
    ? `Zeile${finding.lineNos.length > 1 ? 'n' : ''} ${finding.lineNos.slice(0, 6).join(', ')}${finding.lineNos.length > 6 ? ' …' : ''}`
    : ''
  const goTo =
    finding.kind === 'ton'
      ? { href: `/dialog/${dialog.id}/audio`, label: 'Zum Tab «Audio»' }
      : finding.kind === 'drehbuch'
        ? /Bild-Marke|Blickwinkel/.test(finding.problem)
          ? { href: `/dialog/${dialog.id}/board`, label: 'Zum Tab «Bilder»' }
          : { href: `/dialog/${dialog.id}/dialog`, label: 'Zum Tab «Dialog»' }
        : null

  const applyText = async () => {
    const lineId = finding.lineIds[0]
    if (!lineId || !fix.trim()) return
    setBusy('Speichere …')
    setError('')
    try {
      const saved = await api.ai.filmAbnahmeText(dialog.id, lineId, fix.trim())
      onDialog(saved.dialog)
      setBusy('Spreche neu …')
      await runAudioEnsurePass({ dialog: saved.dialog, force: true, lineIds: saved.respeakIds, onDialog })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <li className={`abnahme-card is-${finding.kind}${finding.important ? ' is-important' : ''}`}>
      <div className="abnahme-card-head">
        <span className="abnahme-kind">{KIND_LABEL[finding.kind]}</span>
        {finding.important ? <span className="abnahme-important">wichtig</span> : null}
        <span className="muted">
          {finding.scene}
          {finding.scene && lines ? ' · ' : ''}
          {lines}
        </span>
      </div>
      <div className="abnahme-card-body">
        {finding.pictureUrl ? <img className="abnahme-thumb" src={finding.pictureUrl} alt="" loading="lazy" /> : null}
        <div>
          <p>{finding.problem}</p>
          {finding.kind === 'sprache' ? (
            <div className="abnahme-fix">
              {finding.before ? <p className="abnahme-before">Jetzt: {finding.before}</p> : null}
              <label>
                Neu:
                <input className="input" value={fix} onChange={(event) => setFix(event.target.value)} disabled={Boolean(busy)} />
              </label>
            </div>
          ) : null}
        </div>
      </div>
      {regie && finding.target && board ? (
        <FilmRegieFix
          dialog={dialog}
          board={board}
          target={finding.target}
          note={finding.problem}
          onUpdated={(next) => onDialog(next)}
          onClose={() => setRegie(false)}
        />
      ) : null}
      <div className="abnahme-card-actions">
        {finding.kind === 'sprache' ? (
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy) || !fix.trim()} onClick={() => void applyText()}>
            Erledigen: so ändern und neu sprechen · {formatCostAbout(PRICE_RAPPEN.voiceEleven + 1, t)}
          </button>
        ) : null}
        {finding.kind === 'bild' && finding.target && board && !regie ? (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setRegie(true)}>
            Erledigen: Regie fragen · {formatCostAbout(REGIE_FIX_PLAN_RAPPEN, t)}
          </button>
        ) : null}
        {goTo ? (
          <Link className="btn btn-secondary btn-sm" to={goTo.href}>
            {goTo.label}
          </Link>
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={onDone}>
          {finding.kind === 'bild' && regie ? 'Erledigt' : 'Passt so'}
        </button>
        {busy ? <span className="muted">{busy}</span> : null}
        {error ? <span className="error">{error}</span> : null}
      </div>
    </li>
  )
}
