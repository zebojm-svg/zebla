import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { LanguageFlag } from '../components/LanguageFlag'
import type { FilmDraftMode } from '../types'
import { LANGUAGES, languageLabel } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { FilmProjectNav, FilmSaveStatusText, type FilmSaveStatus } from '../story/FilmProjectNav'
import { FILM_DRAFT_MODES, EMPTY_FILM_TITLE, resolvedFilmTitle } from '../../shared/film-draft'
import { createFilmDraft, patchFilmDraft } from '../lib/filmDraftSave'
import { parseScript, scriptToDialogParts } from '../../shared/film-script-import'
import { placesFromSections } from '../../shared/film-stage-places'
import { EPISODE_TITLE_END } from '../../shared/story-project'
import { roomsForPlaces } from '../../shared/film-stage-rooms'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { LINA_SCRIPT_RAPPEN, SARA_SCRIPT_RAPPEN, type SaraPoint } from '../../shared/film-lina-script'
import { formatCostAbout } from '../lib/costEstimates'

/** Titel einer frisch angelegten Folge: das Drehbuch darf ihn ersetzen. */

/** Die drei KI-Wege und «Mein Drehbuch, wörtlich» ohne KI. */
type CreateMode = FilmDraftMode | 'script'

const SAVE_WAIT_MS = 1000

export function CreateDialogPage() {
  const { t, lang } = useI18n()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const folderId = searchParams.get('folder')
  const urlId = searchParams.get('id')

  const [targetLanguage, setTargetLanguage] = useState('fr')
  const [title, setTitle] = useState('')
  const [filmPrompt, setFilmPrompt] = useState('')
  const [dialogId, setDialogId] = useState<string | null>(urlId)
  const [draftMode, setDraftMode] = useState<CreateMode>(searchParams.get('mode') === 'script' ? 'script' : 'lucky')
  const [infoOpen, setInfoOpen] = useState(false)
  const [questions, setQuestions] = useState<string[]>([])
  const [answers, setAnswers] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [booting, setBooting] = useState(!!urlId)
  const [error, setError] = useState('')
  const [saveStatus, setSaveStatus] = useState<FilmSaveStatus>('idle')
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const [linaBusy, setLinaBusy] = useState(false)
  const [linaStep, setLinaStep] = useState('')
  const [linaNote, setLinaNote] = useState('')
  const [saraPoints, setSaraPoints] = useState<SaraPoint[]>([])
  // Lina schreibt das Drehbuch aus der Serienbibel (und dem Text im Feld als Wunsch). Danach liest die Person und übernimmt.
  const writeWithLina = async () => {
    const id = dialogIdRef.current
    if (!id || linaBusy) return
    const ok = await confirmCost({
      title: 'Lina schreibt das Drehbuch',
      description: 'Lina liest die Serienbibel und die fertigen Folgen und schreibt daraus das Drehbuch dieser Folge. Was im Feld steht, nimmt sie als Wunsch dazu.',
      items: [
        { label: 'Drehbuch aus der Serienbibel', amount: formatCostAbout(LINA_SCRIPT_RAPPEN, t) },
        { label: 'Sara prüft gegen Bibel und fertige Folgen', amount: formatCostAbout(SARA_SCRIPT_RAPPEN, t) },
        { label: 'Lina überarbeitet, falls Sara etwas findet', amount: formatCostAbout(LINA_SCRIPT_RAPPEN, t) },
      ],
      totalHint: `${formatCostAbout(LINA_SCRIPT_RAPPEN + SARA_SCRIPT_RAPPEN, t)} bis ${formatCostAbout(LINA_SCRIPT_RAPPEN * 2 + SARA_SCRIPT_RAPPEN, t)}`,
    })
    if (!ok) return
    setLinaBusy(true)
    setLinaNote('')
    setSaraPoints([])
    setError('')
    try {
      const idea = promptRef.current
      setLinaStep('Lina schreibt … (etwa eine Minute)')
      const first = await api.ai.filmLinaScript(id, idea)
      setDraftMode('script')
      setFilmPrompt(first.script)
      setLinaStep('Sara prüft gegen die Bibel …')
      let punkte: SaraPoint[] = []
      try {
        punkte = (await api.ai.filmSaraScript(id, first.script)).punkte
      } catch (err) {
        setLinaNote(`Sara konnte nicht prüfen (${err instanceof Error ? err.message : String(err)}). Lies das Drehbuch selbst durch.`)
        return
      }
      if (!punkte.length) {
        setLinaNote('Lina hat das Drehbuch geschrieben, Sara hat es gegen die Bibel geprüft und nichts gefunden. Lies es durch und klick dann «Drehbuch übernehmen».')
        return
      }
      setSaraPoints(punkte)
      setLinaStep(`Lina überarbeitet ${punkte.length} Punkte von Sara …`)
      try {
        const second = await api.ai.filmLinaScript(id, idea, { draft: first.script, punkte })
        setFilmPrompt(second.script)
        setLinaNote(`Sara hat ${punkte.length} Punkte gefunden, Lina hat das Drehbuch damit überarbeitet. Lies es durch und klick dann «Drehbuch übernehmen».`)
      } catch (err) {
        setLinaNote(`Sara hat ${punkte.length} Punkte gefunden, aber Lina konnte nicht überarbeiten (${err instanceof Error ? err.message : String(err)}). Das Drehbuch ist noch der erste Entwurf.`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLinaBusy(false)
      setLinaStep('')
    }
  }

  // Sara prüft das Drehbuch im Feld, z. B. nach eigenen Änderungen.
  const checkWithSara = async () => {
    const id = dialogIdRef.current
    if (!id || linaBusy || !promptRef.current.trim()) return
    const ok = await confirmCost({
      title: 'Sara prüft das Drehbuch',
      description: 'Sara liest das Drehbuch im Feld gegen die Serienbibel und die fertigen Folgen und meldet Widersprüche. Sie ändert nichts.',
      items: [{ label: 'Prüfung', amount: formatCostAbout(SARA_SCRIPT_RAPPEN, t) }],
      totalHint: formatCostAbout(SARA_SCRIPT_RAPPEN, t),
    })
    if (!ok) return
    setLinaBusy(true)
    setLinaStep('Sara prüft gegen die Bibel …')
    setError('')
    try {
      const { punkte } = await api.ai.filmSaraScript(id, promptRef.current)
      setSaraPoints(punkte)
      setLinaNote(punkte.length ? `Sara hat ${punkte.length} Punkte gefunden.` : 'Sara hat nichts gefunden. Das Drehbuch passt zur Bibel.')
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLinaBusy(false)
      setLinaStep('')
    }
  }

  const dialogIdRef = useRef<string | null>(urlId)
  const skipSaveRef = useRef(true)
  const persistChain = useRef(Promise.resolve())
  const titleRef = useRef(title)
  const promptRef = useRef(filmPrompt)
  const langRef = useRef(targetLanguage)
  titleRef.current = title
  promptRef.current = filmPrompt
  langRef.current = targetLanguage

  useEffect(() => {
    if (!urlId) {
      skipSaveRef.current = false
      return
    }
    let cancelled = false
    api.dialogs
      .get(urlId)
      .then(({ dialog }) => {
        if (cancelled) return
        dialogIdRef.current = dialog.id
        setDialogId(dialog.id)
        setTitle(dialog.title === EMPTY_FILM_TITLE ? '' : dialog.title)
        setFilmPrompt(dialog.filmPrompt ?? dialog.creationPrompt ?? '')
        setTargetLanguage(dialog.targetLanguage)
        setSaveStatus('saved')
        skipSaveRef.current = true
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Konnte den Entwurf nicht laden.')
      })
      .finally(() => {
        if (!cancelled) setBooting(false)
      })
    return () => {
      cancelled = true
    }
    // Nur beim ersten Öffnen laden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const persist = () => {
    persistChain.current = persistChain.current.then(async () => {
      const nextTitle = titleRef.current
      const nextPrompt = promptRef.current
      if (!nextTitle.trim() && !nextPrompt.trim()) return
      setSaveStatus('saving')
      try {
        if (!dialogIdRef.current) {
          const dialog = await createFilmDraft({
            title: nextTitle,
            filmPrompt: nextPrompt,
            targetLanguage: langRef.current,
            folderId: folderId ?? null,
          })
          dialogIdRef.current = dialog.id
          setDialogId(dialog.id)
          const next = new URLSearchParams()
          const nextFolder = dialog.folderId ?? folderId
          if (nextFolder) next.set('folder', nextFolder)
          next.set('id', dialog.id)
          navigate(`/create?${next.toString()}`, { replace: true })
        } else {
          await patchFilmDraft(dialogIdRef.current, {
            title: nextTitle,
            filmPrompt: nextPrompt,
            targetLanguage: langRef.current,
          })
        }
        setSaveStatus('saved')
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Speichern fehlgeschlagen.'
        if (/nicht gefunden/i.test(msg)) return
        setSaveStatus('error')
        setError(msg)
      }
    })
    return persistChain.current
  }

  useEffect(() => {
    if (booting) return
    if (skipSaveRef.current) {
      skipSaveRef.current = false
      return
    }
    if (!title.trim() && !filmPrompt.trim()) return
    const timer = window.setTimeout(() => void persist(), SAVE_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [title, filmPrompt, targetLanguage, booting])

  useEffect(() => {
    const flush = () => {
      if (!titleRef.current.trim() && !promptRef.current.trim()) return
      void persist()
    }
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onHide)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onHide)
      flush()
    }
  }, [])

  const saveFromResult = async (result: {
    title?: string
    sections?: import('../types').DialogSection[]
    imageDirection?: string
    soundDirection?: string
    speechDirection?: string
    filmInventory?: import('../types').FilmInventory | null
    stageRooms?: import('../types').Dialog['stageRooms']
  }) => {
    if (!result.title || !result.sections?.length) {
      throw new Error(t('create.noDialog'))
    }
    const keptPrompt = promptRef.current
    const keptTitle = resolvedFilmTitle(titleRef.current, keptPrompt)
    const payload = {
      title: titleRef.current.trim() ? keptTitle : result.title.trim() || keptTitle,
      sourceLanguage: lang,
      targetLanguage: langRef.current,
      length: 'long' as const,
      sections: result.sections,
      folderId: folderId ?? null,
      creationMode: 'topic' as const,
      creationPrompt: keptPrompt.trim(),
      filmPrompt: keptPrompt,
      imageDirection: result.imageDirection,
      soundDirection: result.soundDirection,
      speechDirection: result.speechDirection,
      filmInventory: result.filmInventory ?? null,
    }
    if (dialogIdRef.current) {
      const { dialog } = await api.dialogs.update(dialogIdRef.current, {
        title: payload.title,
        sections: payload.sections,
        filmPrompt: payload.filmPrompt,
        creationPrompt: payload.creationPrompt,
        imageDirection: payload.imageDirection,
        soundDirection: payload.soundDirection,
        speechDirection: payload.speechDirection,
        targetLanguage: payload.targetLanguage,
        filmInventory: result.filmInventory ?? null,
        filmStoryboard: null,
        filmPlan: null,
        ...(result.stageRooms ? { stageRooms: result.stageRooms } : {}),
      })
      navigate(`/dialog/${dialog.id}`)
      return
    }
    const { dialog } = await api.dialogs.create(payload)
    navigate(`/dialog/${dialog.id}`)
  }

  const answersText = questions
    .map((q, i) => {
      const a = answers[i]?.trim()
      return a ? `Frage: ${q}\nAntwort: ${a}` : ''
    })
    .filter(Boolean)
    .join('\n\n')

  const script = useMemo(
    () => (draftMode === 'script' && filmPrompt.trim() ? parseScript(filmPrompt) : null),
    [draftMode, filmPrompt],
  )

  const handleGo = async () => {
    if (!filmPrompt.trim()) return
    setLoading(true)
    setError('')
    try {
      await persist()
      if (draftMode === 'script') {
        const parsed = parseScript(promptRef.current)
        if (!parsed.stats.lines) throw new Error('Im Drehbuch ist keine Szene mit Zeilen. Eine Szene beginnt mit «## Szene …».')
        const parts = scriptToDialogParts(parsed.sections)
        // Neue Folge: Räume, die die Serie schon hat, gehen an die Szenen am gleichen Ort.
        let stageRooms: import('../types').Dialog['stageRooms'] | undefined
        if (dialogIdRef.current) {
          const { dialog: draft } = await api.dialogs.get(dialogIdRef.current)
          if (draft.stageRooms?.length) stageRooms = roomsForPlaces(draft.stageRooms, placesFromSections(parts.sections))
        }
        if (parsed.title && EPISODE_TITLE_END.test(titleRef.current)) titleRef.current = ''
        await saveFromResult({
          stageRooms,
          title: parsed.title || resolvedFilmTitle(titleRef.current, promptRef.current),
          sections: parts.sections,
          filmInventory: parts.filmInventory,
        })
        return
      }
      const asking = draftMode === 'ask' && questions.length === 0
      const result = await api.ai.filmFromPrompt(
        filmPrompt.trim(),
        targetLanguage,
        asking ? 'ask' : draftMode === 'ask' ? 'embellish' : draftMode,
        asking ? undefined : answersText || undefined,
        lang,
      )
      if (result.questions?.length) {
        setQuestions(result.questions)
        setAnswers(result.questions.map(() => ''))
        return
      }
      await saveFromResult(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="create-page">
      <FilmProjectNav
        dialogId={dialogId ?? undefined}
        title={title}
        onTitleChange={setTitle}
        saveStatus={saveStatus}
      />
      <div className="page-header">
        <div>
          <h1>{t('create.title')}</h1>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {booting && <p className="muted">{t('create.loading')}</p>}

      <label>
        {t('create.filmTitle')}
        <input
          className="film-title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={EMPTY_FILM_TITLE}
          disabled={booting}
        />
      </label>

      <label className="settings-lang-only">
        {t('create.targetLang')}
        <span className="lang-select-row">
          <LanguageFlag code={targetLanguage} size="md" />
          <select
            value={targetLanguage}
            onChange={(e) => setTargetLanguage(e.target.value)}
            disabled={booting}
          >
            {LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {languageLabel(l.code)}
              </option>
            ))}
          </select>
        </span>
      </label>

      <section className="panel story-sofa-cta film-prompt-panel">
        <div className="film-prompt-head">
          <h2>{t('create.yourFilm')}</h2>
          <button
            type="button"
            className="film-info-btn"
            aria-expanded={infoOpen}
            aria-label={t('create.fieldHint')}
            onClick={() => setInfoOpen((v) => !v)}
          >
            i
          </button>
        </div>
        {infoOpen && (
          <p className="muted film-prompt-info">
            Ein Fenster für alles: Handlung, Dialog, Bild, Ton, Sprache. Die KI trennt selbst, was gesprochen
            wird und was Regie ist. Beliebig viele Figuren, beliebig lang — auch ein 15-Minuten-Film. Stil (Foto
            oder Zeichnung) erst später beim Film. Der Text wird laufend gespeichert.
          </p>
        )}
        <textarea
          className="film-prompt-input"
          rows={14}
          value={filmPrompt}
          disabled={booting}
          onChange={(e) => {
            setFilmPrompt(e.target.value)
            if (questions.length) {
              setQuestions([])
              setAnswers([])
            }
          }}
          placeholder={
            'Julien und Tara im Herbstpark. Julien sitzt auf der Bank, Tara kommt mit Skateboard.\nJulien: Schön hier.\nTara winkt und ruft Juhe.\nVögel, dann Stille. Julien flüstert.'
          }
        />

        <fieldset className="film-draft-modes">
          <legend>{t('editor.legend')}</legend>
          {FILM_DRAFT_MODES.map((m) => (
            <label key={m.id} className={`film-draft-mode${draftMode === m.id ? ' is-on' : ''}`}>
              <input
                type="radio"
                name="film-draft-mode"
                checked={draftMode === m.id}
                onChange={() => {
                  setDraftMode(m.id)
                  setQuestions([])
                  setAnswers([])
                }}
              />
              <span>
                <strong>
                  {m.id === 'embellish'
                    ? t('editor.modeEmbellish')
                    : m.id === 'ask'
                      ? t('editor.modeAsk')
                      : t('editor.modeLucky')}
                </strong>
                <span className="muted">
                  {m.id === 'embellish'
                    ? t('editor.modeEmbellishHint')
                    : m.id === 'ask'
                      ? t('editor.modeAskHint')
                      : t('editor.modeLuckyHint')}
                </span>
              </span>
            </label>
          ))}
          <label className={`film-draft-mode${draftMode === 'script' ? ' is-on' : ''}`}>
            <input
              type="radio"
              name="film-draft-mode"
              checked={draftMode === 'script'}
              onChange={() => {
                setDraftMode('script')
                setQuestions([])
                setAnswers([])
              }}
            />
            <span>
              <strong>{t('editor.modeScript')}</strong>
              <span className="muted">{t('editor.modeScriptHint')}</span>
            </span>
          </label>
        </fieldset>

        {script && (
          <div className="script-preview">
            <p>
              <strong>
                {script.stats.scenes} Szenen · {script.stats.lines} Zeilen · {script.stats.pictures} Bilder ·{' '}
                {script.stats.narrator} Erzähler-Zeilen
              </strong>
            </p>
            <p className="muted">
              Figuren: {script.stats.figures.length ? script.stats.figures.join(', ') : 'noch keine'}
              {script.ignored > 0 && ` · ${script.ignored} Zeilen ausserhalb der Szenen werden nicht übernommen`}
            </p>
            {script.issues.length > 0 && (
              <div className="alert alert-error">
                <p>Diese Zeilen kommen nicht hinein:</p>
                <ul>
                  {script.issues.map((issue, i) => (
                    <li key={`${issue.lineNo}-${i}`}>
                      {issue.lineNo > 0 && `Zeile ${issue.lineNo}: `}«{issue.text}» – {issue.why}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {questions.length > 0 && (
          <div className="film-questions">
            <h3>{t('editor.modeAsk')}</h3>
            {questions.map((q, i) => (
              <label key={`${q}-${i}`}>
                {q}
                <input
                  type="text"
                  value={answers[i] ?? ''}
                  onChange={(e) => {
                    const next = [...answers]
                    next[i] = e.target.value
                    setAnswers(next)
                  }}
                />
              </label>
            ))}
          </div>
        )}

        {linaNote ? <p className="alert alert-info">{linaNote}</p> : null}
        {saraPoints.length ? (
          <details className="alert alert-info" open>
            <summary>Saras Punkte</summary>
            <ol>
              {saraPoints.map((point, index) => (
                <li key={index}>
                  <strong>{point.stelle}</strong> {point.problem}
                  {point.vorschlag ? <> <em>Vorschlag: {point.vorschlag}</em></> : null}
                </li>
              ))}
            </ol>
          </details>
        ) : null}
        <div className="button-row">
          {dialogId ? (
            <button type="button" className="btn btn-secondary" data-daron="lina-drehbuch" onClick={() => void writeWithLina()} disabled={linaBusy || loading || booting}>
              {linaBusy ? linaStep || 'Lina schreibt …' : `✍ Lina schreibt das Drehbuch · ca. ${Math.round(LINA_SCRIPT_RAPPEN + SARA_SCRIPT_RAPPEN)}–${Math.round(LINA_SCRIPT_RAPPEN * 2 + SARA_SCRIPT_RAPPEN)} Rp.`}
            </button>
          ) : null}
          {dialogId && draftMode === 'script' && filmPrompt.trim() ? (
            <button type="button" className="btn btn-secondary" data-daron="sara-pruefen" onClick={() => void checkWithSara()} disabled={linaBusy || loading || booting}>
              {`🔎 Sara prüft · ca. ${Math.round(SARA_SCRIPT_RAPPEN)} Rp.`}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleGo()}
            disabled={loading || booting || !filmPrompt.trim() || (script !== null && !script.stats.lines)}
          >
            {loading
              ? 'Denke nach …'
              : draftMode === 'script'
                ? 'Drehbuch übernehmen'
                : questions.length
                ? 'Mit Antworten weiter'
                : draftMode === 'ask'
                  ? 'Rückfragen stellen'
                  : 'Dialog daraus machen'}
          </button>
          <FilmSaveStatusText status={saveStatus} />
        </div>
        {costPending ? (
          <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
        ) : null}
      </section>
    </div>
  )
}
