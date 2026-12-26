import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { TeamGuide } from './TeamGuide'
import { formatCostAbout } from '../lib/costEstimates'
import {
  SERIES_BIBLE_MAX,
  SERIES_BIBLE_UPDATE_RAPPEN,
  type SeriesBible,
  type SeriesBibleProposal,
} from '../../shared/series-bible'

/** Fett mit **…** innerhalb einer Zeile. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith('**') && part.endsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part,
  )
}

/** Die Bibel lesbar zeigen: Überschriften, Listen, Absätze. Mehr braucht es nicht. */
export function BibleText({ text }: { text: string }) {
  const blocks: ReactNode[] = []
  let list: string[] = []
  const flush = () => {
    if (!list.length) return
    blocks.push(
      <ul key={`l${blocks.length}`}>
        {list.map((item, index) => (
          <li key={index}>{inline(item)}</li>
        ))}
      </ul>,
    )
    list = []
  }
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd()
    if (/^\s*[-*]\s+/.test(line)) {
      list.push(line.replace(/^\s*[-*]\s+/, ''))
      continue
    }
    if (/^\s*\d+\.\s+/.test(line)) {
      list.push(line.trim())
      continue
    }
    flush()
    if (!line.trim()) continue
    if (line.startsWith('### ')) blocks.push(<h4 key={blocks.length}>{inline(line.slice(4))}</h4>)
    else if (line.startsWith('## ')) blocks.push(<h3 key={blocks.length}>{inline(line.slice(3))}</h3>)
    else if (line.startsWith('# ')) blocks.push(<h2 key={blocks.length}>{inline(line.slice(2))}</h2>)
    else blocks.push(<p key={blocks.length}>{inline(line)}</p>)
  }
  flush()
  return <div className="series-bible-text">{blocks}</div>
}

/**
 * Serienbibel: gilt für alle Folgen einer Serie. Lesen, bearbeiten und nach einer Folge
 * von der Regie nachführen lassen.
 */
export function SeriesBiblePage() {
  const { t } = useI18n()
  const { folderId } = useParams<{ folderId: string }>()
  const [params] = useSearchParams()
  const [series, setSeries] = useState<SeriesBible | null>(null)
  const [draft, setDraft] = useState('')
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [episodeId, setEpisodeId] = useState(params.get('nachfuehren') ?? '')
  const [proposal, setProposal] = useState<SeriesBibleProposal | null>(null)
  const [idea, setIdea] = useState('')
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()

  useEffect(() => {
    if (!folderId) return
    api.ai
      .seriesBible({ folderId })
      .then(({ series: found }) => {
        setSeries(found)
        setDraft(found?.text ?? '')
        if (found && !found.text.trim()) setEditing(true)
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
  }, [folderId, t])

  const dirty = series ? draft !== series.text : false
  const episodes = useMemo(() => series?.episodes ?? [], [series])
  const chosen = episodeId || episodes[episodes.length - 1]?.dialogId || ''

  if (loading) {
    return (
      <div className="page-center">
        <p className="muted">{t('common.loading')}</p>
      </div>
    )
  }
  if (!series) {
    return (
      <div className="page-center">
        <p>{error || 'Diese Serie wurde nicht gefunden.'}</p>
        <Link to="/library">{t('nav.back')}</Link>
      </div>
    )
  }

  const save = async (text: string) => {
    setBusy('Speichere …')
    setError('')
    try {
      const { series: next } = await api.ai.seriesBibleSave(series.folderId, text)
      setSeries(next)
      setDraft(next.text)
      setSaved(true)
      window.setTimeout(() => setSaved(false), 2000)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const draftWithSara = async () => {
    if (!series || !idea.trim()) return
    const ok = await confirmCost({
      title: 'Sara schreibt die Bibel',
      description: 'Sara macht aus deiner Idee eine erste Bibel mit Figuren, Orten, Geheimnis und Folgenplan. Du kannst danach alles ändern. Gespeichert wird erst, wenn du auf «Speichern» klickst.',
      items: [{ label: 'Bibel schreiben', amount: formatCostAbout(SERIES_BIBLE_UPDATE_RAPPEN, t) }],
      totalHint: formatCostAbout(SERIES_BIBLE_UPDATE_RAPPEN, t),
    })
    if (!ok) return
    setBusy('Sara schreibt … (etwa eine Minute)')
    setError('')
    try {
      const { text } = await api.ai.seriesBibleDraft(series.folderId, idea, draft)
      setDraft(text)
      setEditing(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const propose = async () => {
    if (!chosen) return
    const title = episodes.find((item) => item.dialogId === chosen)?.title ?? 'diese Folge'
    const ok = await confirmCost({
      title: 'Bibel nachführen',
      description: `Die Regie liest die Bibel und «${title}» und schlägt vor, was in der Bibel neu feststeht, welche Fäden aufgegangen sind und wie der Plan der nächsten Folgen weitergeht. Gespeichert wird erst, wenn du übernimmst.`,
      items: [{ label: 'Bibel nachführen', amount: formatCostAbout(SERIES_BIBLE_UPDATE_RAPPEN, t) }],
      totalHint: formatCostAbout(SERIES_BIBLE_UPDATE_RAPPEN, t),
    })
    if (!ok) return
    setBusy('Die Regie liest Bibel und Folge … (etwa eine Minute)')
    setError('')
    try {
      const { proposal: next } = await api.ai.seriesBibleUpdate(chosen)
      setProposal(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="page series-bible-page">
      <div className="page-header">
        <h1>Serienbibel · {series.name}</h1>
      </div>
      <TeamGuide
        memberId="sara"
        hint={
          series.text.trim()
            ? 'Hier steht, was für alle Folgen gilt. Nach jeder fertigen Folge schlage ich unten vor, was neu dazukommt.'
            : 'Erzähl mir deine Idee für die Serie. Ich schreibe daraus eine erste Bibel, die du danach anpassen kannst.'
        }
      />
      <section className="panel">
        <p className="muted">
          Die Bibel gilt für alle Folgen von «{series.name}». Die Abnahme prüft jede Folge gegen sie und gegen die anderen
          Folgen. Nach einer Folge führt die Regie sie nach.
        </p>
        {episodes.length ? (
          <ol className="series-bible-episodes">
            {episodes.map((item) => (
              <li key={item.dialogId}>
                <Link to={`/dialog/${item.dialogId}`}>{item.title}</Link>
                {' · '}
                <Link to={`/dialog/${item.dialogId}/abnahme`}>Abnahme</Link>
              </li>
            ))}
          </ol>
        ) : (
          <p className="muted">
            In diesem Ordner liegt noch keine Folge.{' '}
            {series.text.trim() ? <Link to={`/create?folder=${series.folderId}`}>Erste Folge anlegen</Link> : null}
          </p>
        )}
      </section>

      <section className="panel">
        <div className="abnahme-actions">
          {editing ? (
            <>
              <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !dirty} onClick={() => void save(draft)}>
                Speichern
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={Boolean(busy)}
                onClick={() => {
                  setDraft(series.text)
                  setEditing(false)
                }}
              >
                {dirty ? 'Änderungen verwerfen' : 'Fertig'}
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-secondary" onClick={() => setEditing(true)}>
              Bearbeiten
            </button>
          )}
          {series.previousText && !editing ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={Boolean(busy)}
              onClick={() => {
                if (window.confirm('Die Fassung vor dem letzten Speichern zurückholen?')) void save(series.previousText ?? '')
              }}
            >
              Letzte Fassung zurückholen
            </button>
          ) : null}
          {saved ? <span className="muted">Gespeichert ✓</span> : null}
          {series.updatedAt ? (
            <span className="muted">Stand: {new Date(series.updatedAt).toLocaleString('de-CH')}</span>
          ) : null}
        </div>
        {editing ? (
          <div className="series-bible-sara">
            <textarea
              className="input"
              rows={3}
              value={idea}
              maxLength={6000}
              onChange={(event) => setIdea(event.target.value)}
              placeholder={series.text.trim() ? 'Was soll Sara ergänzen oder ändern?' : 'Deine Idee, z. B.: Drei Jugendliche finden in ihrer Schule einen Raum, den es nicht geben dürfte …'}
              aria-label="Idee für Sara"
            />
            <button type="button" className="btn btn-secondary" disabled={Boolean(busy) || !idea.trim()} onClick={() => void draftWithSara()}>
              {series.text.trim() || draft.trim() ? 'Sara überarbeiten lassen' : 'Sara schreiben lassen'}
            </button>
          </div>
        ) : null}
        {editing ? (
          <textarea
            className="input series-bible-edit"
            value={draft}
            maxLength={SERIES_BIBLE_MAX}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="# Titel der Serie&#10;&#10;## Worum es geht&#10;…"
            aria-label="Serienbibel"
          />
        ) : series.text.trim() ? (
          <BibleText text={series.text} />
        ) : (
          <p className="muted">Noch keine Bibel.</p>
        )}
      </section>

      <section className="panel">
        <h2>Nach einer Folge nachführen</h2>
        <p className="muted">
          Wenn eine Folge fertig ist, schaut die Regie, was jetzt feststeht, und schlägt die neue Bibel vor: Kanon, offene
          Fäden und den Plan der nächsten Folgen.
        </p>
        <div className="abnahme-actions">
          <select className="input" value={chosen} onChange={(event) => setEpisodeId(event.target.value)} disabled={Boolean(busy)}>
            {episodes.map((item) => (
              <option key={item.dialogId} value={item.dialogId}>
                {item.title}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !chosen || dirty} onClick={() => void propose()}>
            Bibel nachführen · {formatCostAbout(SERIES_BIBLE_UPDATE_RAPPEN, t)}
          </button>
          {dirty ? <span className="muted">Zuerst speichern.</span> : null}
        </div>
        {proposal ? (
          <div className="regie-pending">
            <p className="regie-pending-title">Vorschlag der Regie</p>
            {proposal.changes.length ? (
              <ul>
                {proposal.changes.map((item, index) => (
                  <li key={index}>{item}</li>
                ))}
              </ul>
            ) : (
              <p className="muted">Die Regie sieht nichts, was sich ändern müsste.</p>
            )}
            <details>
              <summary>Neue Bibel ganz lesen</summary>
              <BibleText text={proposal.text} />
            </details>
            <div className="abnahme-card-actions">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={Boolean(busy)}
                onClick={() => {
                  void save(proposal.text).then(() => setProposal(null))
                }}
              >
                Übernehmen
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(busy)} onClick={() => setProposal(null)}>
                Verwerfen
              </button>
            </div>
          </div>
        ) : null}
      </section>
      {busy ? <p className="muted" role="status">{busy}</p> : null}
      {error ? <p className="error">{error}</p> : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </div>
  )
}
