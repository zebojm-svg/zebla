import { readAbnahme, writeAbnahme, type AbnahmeStored } from './abnahmeStore'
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
import { RegiePendingChoice, ZoomablePicture } from './RegiePendingChoice'
import { filmPlayState } from './filmPlayState'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import { PRICE_RAPPEN } from '../../shared/price-table'
import { REGIE_FIX_PLAN_RAPPEN, regiePendingOf, regieStepRappen } from '../../shared/film-regie-fix'
import {
  ABNAHME_REPLY_RAPPEN,
  abnahmeRappen,
  type AbnahmeFinding,
  type AbnahmeKind,
  type AbnahmeLineFix,
  type AbnahmeReply,
} from '../../shared/film-abnahme'
import { normalizeFilmStoryboard, type FilmStoryboard } from '../../shared/film-storyboard'
import { appendBibleNote, SERIES_BIBLE_UPDATE_RAPPEN } from '../../shared/series-bible'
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

type Stored = AbnahmeStored
const readStored = readAbnahme
const writeStored = writeAbnahme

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
  const [series, setSeries] = useState<{ folderId: string; name: string; hasBible: boolean; others: number } | null>(null)
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()

  useEffect(() => {
    if (!id) return
    api.dialogs
      .get(id)
      .then(({ dialog: d }) => setDialog(d))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
    api.ai
      .seriesBible({ dialogId: id })
      .then(({ series: found }) =>
        setSeries(
          found
            ? {
                folderId: found.folderId,
                name: found.name,
                hasBible: Boolean(found.text.trim()),
                others: found.episodes.filter((item) => !item.current).length,
              }
            : null,
        ),
      )
      .catch(() => setSeries(null))
    // Leos Bericht liegt beim Film: gleich in jedem Browser. Ein älterer nur im Browser wird hochgeladen.
    api.ai
      .filmAbnahmeSaved(id)
      .then(({ saved }) => {
        const local = readStored(id)
        if (saved && (!local || saved.at >= local.at)) {
          writeStored(id, saved)
          setStored(saved)
        } else if (local) {
          void api.ai.filmAbnahmeSave(id, { report: local.report, done: local.done, at: local.at }).catch(() => undefined)
        }
      })
      .catch(() => undefined)
  }, [id, t])

  const board: FilmStoryboard | null = useMemo(
    () => (dialog?.filmStoryboard ? normalizeFilmStoryboard(dialog.filmStoryboard) : null),
    [dialog],
  )

  const save = (next: Stored | null) => {
    const fresh = Boolean(next && stored?.report !== next.report)
    setStored(next)
    if (!id) return
    writeStored(id, next)
    if (next) {
      void api.ai
        .filmAbnahmeSave(id, fresh ? { report: next.report, done: next.done, at: next.at } : { done: next.done })
        .catch(() => undefined)
    }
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
          entscheidest du: <strong>Erledigen</strong>, <strong>Passt so</strong> oder du schreibst der Regie zurück. Neu
          gemalte Bilder siehst du vorher und nachher gross: <strong>Übernehmen</strong> oder <strong>Verwerfen</strong>.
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
        {series ? (
          <div className="abnahme-series-bar">
            <span className="muted">
              {series.hasBible
                ? `Geprüft wird gegen die Serienbibel «${series.name}»${series.others ? ` und ${series.others} andere Folge${series.others > 1 ? 'n' : ''}` : ''}.`
                : `Diese Folge gehört zur Serie «${series.name}», die noch keine Bibel hat.`}
            </span>
            <Link className="btn btn-ghost btn-sm" to={`/serie/${series.folderId}`}>
              📖 Serienbibel
            </Link>
            <Link className="btn btn-ghost btn-sm" to={`/serie/${series.folderId}?nachfuehren=${dialog.id}`}>
              Bibel nach dieser Folge nachführen · {formatCostAbout(SERIES_BIBLE_UPDATE_RAPPEN, t)}
            </Link>
          </div>
        ) : null}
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
              seriesFolderId={series?.folderId ?? stored?.report.series?.folderId ?? ''}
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
  seriesFolderId,
}: {
  finding: AbnahmeFinding
  dialog: Dialog
  board: FilmStoryboard | null
  onDialog: (dialog: Dialog) => void
  onDone: () => void
  seriesFolderId: string
}) {
  const { t } = useI18n()
  const [fix, setFix] = useState(finding.fix ?? '')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  /** Text für die Regie mit Werkzeugkiste; leer = zu. */
  const [regieNote, setRegieNote] = useState('')
  const [comment, setComment] = useState('')
  const [reply, setReply] = useState<AbnahmeReply | null>(null)
  const [lineFixes, setLineFixes] = useState<AbnahmeLineFix[]>(finding.lineFixes ?? [])
  const [linesDone, setLinesDone] = useState(false)
  const [bibleDone, setBibleDone] = useState(false)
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
  const isPicture = finding.kind === 'bild' && Boolean(finding.target) && Boolean(board)
  const pending = isPicture && board && finding.target ? regiePendingOf(dialog, board, finding.target) : null
  const step = finding.step

  /** Hörprobe hat die Aufnahme nicht erkannt: Zeile neu sprechen (mit Hörprobe danach). */
  const respeak = async () => {
    setBusy('Spreche neu und höre nach …')
    setError('')
    try {
      await runAudioEnsurePass({ dialog, force: true, lineIds: finding.lineIds, onDialog })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }
  const respeakLines = finding.respeak
    ? dialog.sections.flatMap((section) => section.lines).filter((line) => finding.lineIds.includes(line.id) && line.audioUrl)
    : []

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

  /** Den Vorschlag der Abnahme direkt malen: keine zweite Überlegung. */
  const paintNow = async () => {
    if (!step) return
    setBusy('Malt das Bild … (etwa eine halbe Minute)')
    setError('')
    try {
      const result = await api.ai.filmRegieFixStep(dialog.id, step)
      onDialog(result.dialog)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  /** Nicht einverstanden: bei Bildern denkt die Regie mit allen Bildern und Karten neu, sonst antwortet sie kurz. */
  const sendComment = async (text: string) => {
    const note = text.trim()
    if (!note) return
    if (isPicture) {
      const proposal = finding.plan ? `\nDein Vorschlag war: ${finding.plan}` : ''
      const shown = pending ? '\nDas neue Bild ist schon gemalt und steht als Vorschlag da.' : ''
      setRegieNote(`Befund der Abnahme: ${finding.problem}${proposal}${shown}\nRückmeldung der Person: ${note}`)
      setComment('')
      return
    }
    setBusy('Die Regie liest deine Rückmeldung …')
    setError('')
    try {
      const result = await api.ai.filmAbnahmeReply(
        dialog.id,
        { kind: finding.kind, problem: finding.problem, lineIds: finding.lineIds, fix: fix || finding.fix, before: finding.before },
        note,
      )
      setReply(result.reply)
      if (result.reply.fix) setFix(result.reply.fix)
      setComment('')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const stepCost = step ? regieStepRappen(step) : 0
  const wantsLines = finding.kind === 'drehbuch' && lineFixes.length > 0
  const wantsBible = finding.kind === 'drehbuch' && Boolean(finding.bibleNote) && Boolean(seriesFolderId)

  const setLine = (lineId: string, patch: Partial<AbnahmeLineFix>) =>
    setLineFixes((prev) => prev.map((item) => (item.lineId === lineId ? { ...item, ...patch } : item)))

  /** Drehbuch: Zeilen ändern und neu sprechen. Fertig, wenn auch die Bibel (falls nötig) nachgeführt ist. */
  const applyLines = async () => {
    setBusy('Speichere die Zeilen …')
    setError('')
    try {
      const saved = await api.ai.filmAbnahmeScript(
        dialog.id,
        lineFixes.map((item) => ({ lineId: item.lineId, story: item.story.trim(), target: item.target.trim() })),
      )
      onDialog(saved.dialog)
      setBusy('Spreche neu …')
      await runAudioEnsurePass({ dialog: saved.dialog, force: true, lineIds: saved.respeakIds, onDialog })
      setLinesDone(true)
      if (!wantsBible || bibleDone) onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  /** Drehbuch, betrifft die Serie: den Satz unten in die Bibel schreiben. */
  const addToBible = async () => {
    if (!finding.bibleNote || !seriesFolderId) return
    setBusy('Schreibe in die Bibel …')
    setError('')
    try {
      const { series } = await api.ai.seriesBible({ folderId: seriesFolderId })
      if (!series) throw new Error('Die Serienbibel wurde nicht gefunden.')
      await api.ai.seriesBibleSave(seriesFolderId, appendBibleNote(series.text, finding.bibleNote, dialog.title || ''))
      setBibleDone(true)
      if (!wantsLines || linesDone) onDone()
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
        {finding.scope ? (
          <span className={`abnahme-scope is-${finding.scope}`}>
            {finding.scope === 'serie' ? 'betrifft die Serie' : 'nur diese Folge'}
          </span>
        ) : null}
        <span className="muted">
          {finding.scene}
          {finding.scene && lines ? ' · ' : ''}
          {lines}
        </span>
      </div>
      <div className={`abnahme-card-body${finding.pictureUrl && !pending ? ' has-picture' : ''}`}>
        {finding.pictureUrl && !pending ? <ZoomablePicture url={finding.pictureUrl} className="abnahme-picture" /> : null}
        <div>
          <p>{finding.problem}</p>
          {isPicture && finding.plan && !pending ? (
            <p className="abnahme-plan">
              <strong>Die Regie würde:</strong> {finding.plan}
            </p>
          ) : null}
          {finding.kind === 'sprache' ? (
            <div className="abnahme-fix">
              {finding.before ? <p className="abnahme-before">Jetzt: {finding.before}</p> : null}
              <label>
                Neu:
                <input className="input" value={fix} onChange={(event) => setFix(event.target.value)} disabled={Boolean(busy)} />
              </label>
            </div>
          ) : null}
          {wantsLines ? (
            <ul className="abnahme-lines">
              {lineFixes.map((item) => (
                <li key={item.lineId}>
                  <span className="muted">
                    Zeile {item.n} · {item.speaker}
                  </span>
                  <p className="abnahme-before">Jetzt: {item.beforeStory}{item.beforeTarget && item.beforeTarget !== item.beforeStory ? ` | ${item.beforeTarget}` : ''}</p>
                  <label>
                    Neu:
                    <input
                      className="input"
                      value={item.story}
                      disabled={Boolean(busy) || linesDone}
                      onChange={(event) => setLine(item.lineId, { story: event.target.value })}
                      aria-label="Neue Zeile, Geschichte"
                    />
                  </label>
                  {item.beforeTarget && item.beforeTarget !== item.beforeStory ? (
                    <label>
                      Zielsprache:
                      <input
                        className="input"
                        value={item.target}
                        disabled={Boolean(busy) || linesDone}
                        onChange={(event) => setLine(item.lineId, { target: event.target.value })}
                        aria-label="Neue Zeile, Zielsprache"
                      />
                    </label>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {finding.kind === 'drehbuch' && finding.bibleNote ? (
            <p className="abnahme-plan">
              <strong>Für die Serienbibel:</strong> {finding.bibleNote}
              {bibleDone ? ' ✓' : ''}
            </p>
          ) : null}
          {reply ? (
            <p className="abnahme-reply">
              <strong>Regie:</strong> {reply.antwort}
            </p>
          ) : null}
        </div>
      </div>
      {pending && board && finding.target ? (
        <RegiePendingChoice
          dialog={dialog}
          board={board}
          target={finding.target}
          onUpdated={(next) => onDialog(next)}
          onKept={onDone}
          onFeedback={(text) => void sendComment(text)}
        />
      ) : null}
      {regieNote && finding.target && board ? (
        <FilmRegieFix
          key={regieNote}
          dialog={dialog}
          board={board}
          target={finding.target}
          note={regieNote}
          showChoice={false}
          onUpdated={(next) => onDialog(next)}
          onClose={() => setRegieNote('')}
        />
      ) : null}
      {!pending ? (
        <div className="abnahme-card-actions">
          {finding.kind === 'sprache' ? (
            <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy) || !fix.trim()} onClick={() => void applyText()}>
              Erledigen: so ändern und neu sprechen · {formatCostAbout(PRICE_RAPPEN.voiceEleven + 1, t)}
            </button>
          ) : null}
          {wantsLines && !linesDone ? (
            <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => void applyLines()}>
              Erledigen: {lineFixes.length === 1 ? 'Zeile' : `${lineFixes.length} Zeilen`} ändern und neu sprechen ·{' '}
              {formatCostAbout(lineFixes.length * (PRICE_RAPPEN.voiceEleven + 1), t)}
            </button>
          ) : null}
          {wantsBible && !bibleDone ? (
            <button type="button" className={`btn btn-sm ${wantsLines ? 'btn-secondary' : 'btn-primary'}`} disabled={Boolean(busy)} onClick={() => void addToBible()}>
              In die Serienbibel schreiben
            </button>
          ) : null}
          {respeakLines.length ? (
            <>
              {respeakLines.map((line) => (
                <audio key={line.id} controls preload="none" src={line.audioUrl} className="abnahme-listen" />
              ))}
              <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => void respeak()}>
                Erledigen: neu sprechen · {formatCostAbout(respeakLines.length * PRICE_RAPPEN.voiceEleven, t)}
              </button>
            </>
          ) : null}
          {isPicture && step && !regieNote ? (
            <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => void paintNow()}>
              Erledigen: so malen · {formatCostAbout(stepCost, t)}
            </button>
          ) : null}
          {isPicture && !step && !regieNote ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={Boolean(busy)}
              onClick={() => setRegieNote(finding.problem)}
            >
              Erledigen: Regie fragen · {formatCostAbout(REGIE_FIX_PLAN_RAPPEN, t)}
            </button>
          ) : null}
          {goTo ? (
            <Link className="btn btn-secondary btn-sm" to={goTo.href}>
              {goTo.label}
            </Link>
          ) : null}
          <button type="button" className={`btn btn-sm ${reply?.passt ? 'btn-primary' : 'btn-ghost'}`} disabled={Boolean(busy)} onClick={onDone}>
            Passt so
          </button>
          {busy ? <span className="muted">{busy}</span> : null}
          {error ? <span className="error">{error}</span> : null}
        </div>
      ) : null}
      {!pending && !regieNote ? (
        <div className="redo-fix abnahme-comment">
          <input
            className="input redo-fix-input"
            type="text"
            value={comment}
            maxLength={400}
            disabled={Boolean(busy)}
            placeholder={isPicture ? 'Nicht einverstanden? Schreib der Regie, was du anders willst …' : 'Rückmeldung an die Regie …'}
            aria-label="Rückmeldung an die Regie"
            onChange={(event) => setComment(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void sendComment(comment)
            }}
          />
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={Boolean(busy) || !comment.trim()}
            onClick={() => void sendComment(comment)}
          >
            {isPicture ? `Regie fragen · ${formatCostAbout(REGIE_FIX_PLAN_RAPPEN, t)}` : `Antworten · ${formatCostAbout(ABNAHME_REPLY_RAPPEN, t)}`}
          </button>
        </div>
      ) : null}
    </li>
  )
}
