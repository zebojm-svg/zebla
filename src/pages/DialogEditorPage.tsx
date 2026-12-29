import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useFilmUpdates } from '../story/useFilmUpdates'
import { api } from '../api/client'
import { SmallImg } from '../story/SmallImg'
import { LineLanguageLayers } from '../components/LineLanguageLayers'
import { LanguageFlag } from '../components/LanguageFlag'
import { inferDialogLineKind, LANGUAGES, languageLabel, languageName, needsRomanization } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { shownSpeaker } from '../i18n/shownSpeaker'
import { getIncludeRomanization, setIncludeRomanization } from '../lib/preferences'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCreationPromptForDisplay } from '../../shared/dialog-image-context'
import {
  estimateBirkenbihl,
  estimateFillSource,
  formatCostAbout,
  lineCount,
} from '../lib/costEstimates'
import { translateTargetUntilDone, translateTimeoutHintDe } from '../lib/translateTarget'
import { FilmProjectNav, FilmSaveStatusText, type FilmSaveStatus } from '../story/FilmProjectNav'
import { FilmGuide } from '../story/FilmGuide'
import { FilmSprachfassungen } from '../story/FilmSprachfassungen'
import { FilmEigeneSprachen } from '../story/FilmEigeneSprachen'
import { FilmDialogTools } from '../story/FilmDialogTools'
import { dialogRegieOf } from '../story/dialogRegie'
import { shotLabel } from '../story/shotLabel'
import { cameraChoicesFor, encodeCameraShot } from '../../shared/film-kamera-regie'
import { HelpInfo } from '../components/HelpInfo'
import { timesPrice } from '../../shared/price-table'
import { EMPTY_FILM_TITLE, FILM_DRAFT_MODES, displayFilmTitle, isPlaceholderDraftSection } from '../../shared/film-draft'
import {
  dialogNeedsNativeFill,
  dialogNeedsTargetTranslation,
  repeatedDialogSectionTitles,
} from '../../shared/film-storyboard'
import {
  countMissingSourceText,
  countRemainingTargetWork,
  lineGermanText,
  lineTargetText,
} from '../../shared/film-dialog-native'
import { normalizeStoryMeta } from '../../shared/story-project'
import { patchFilmDraft } from '../lib/filmDraftSave'
import { useQuietStoryOpen } from '../story/quietStoryOpen'
import { FilmSlideStepper } from '../story/FilmSlideStepper'
import { FilmWorkspace } from '../story/FilmWorkspace'
import { filmLineNumbers } from '../../shared/film-slides'
import type { Dialog, DialogLineKind, FilmDraftMode, StoryMeta } from '../types'

/** Im Tab «Dialog» mit Bildern: alle Zeilen eingeklappt, oben läuft der Film Bild für Bild. */
function LineListWrap({ collapsed, children }: { collapsed: boolean; children: ReactNode }) {
  if (!collapsed) return <>{children}</>
  return (
    <details className="panel line-list-wrap">
      <summary>Alle Zeilen einzeln bearbeiten (Text, Art, Kamera)</summary>
      {children}
    </details>
  )
}

export function DialogEditorPage({ mode = 'story' }: { mode?: 'story' | 'dialog' | 'translate' }) {
  const { t, lang } = useI18n()
  const navigate = useNavigate()
  const [readingId, setReadingId] = useState('')
  const { id } = useParams<{ id: string }>()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  useFilmUpdates(id, (d) => setDialog(d))
  useQuietStoryOpen(dialog, setDialog, Boolean(dialog))
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [targetFeedback, setTargetFeedback] = useState('')
  const [remainingLines, setRemainingLines] = useState<number | null>(null)
  const [includeRomanization, setIncludeRomanizationState] = useState(true)
  const [imageDirectionDraft, setImageDirectionDraft] = useState('')
  const [soundDirectionDraft, setSoundDirectionDraft] = useState('')
  const [speechDirectionDraft, setSpeechDirectionDraft] = useState('')
  const [filmPromptDraft, setFilmPromptDraft] = useState('')
  const [titleDraft, setTitleDraft] = useState('')
  const [storyMetaDraft, setStoryMetaDraft] = useState<StoryMeta>(normalizeStoryMeta(null))
  const [saveStatus, setSaveStatus] = useState<FilmSaveStatus>('idle')
  const [draftMode, setDraftMode] = useState<FilmDraftMode>('lucky')
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()

  const skipSaveRef = useRef(true)
  const persistChain = useRef(Promise.resolve())
  const titleRef = useRef('')
  const promptRef = useRef('')
  const metaRef = useRef<StoryMeta>(normalizeStoryMeta(null))
  const dirtyRef = useRef(false)
  titleRef.current = titleDraft
  promptRef.current = filmPromptDraft
  metaRef.current = storyMetaDraft

  const reload = async (opts?: { keepDrafts?: boolean }) => {
    if (!id) return
    const { dialog: d } = await api.dialogs.get(id)
    setDialog(d)
    setIncludeRomanizationState(getIncludeRomanization())
    setImageDirectionDraft(d.imageDirection ?? '')
    setSoundDirectionDraft(d.soundDirection ?? '')
    setSpeechDirectionDraft(d.speechDirection ?? '')
    if (!opts?.keepDrafts && !dirtyRef.current) {
      skipSaveRef.current = true
      setFilmPromptDraft(d.filmPrompt ?? d.creationPrompt ?? '')
      setTitleDraft(d.title === EMPTY_FILM_TITLE ? '' : d.title)
      setStoryMetaDraft(normalizeStoryMeta(d.storyMeta))
    }
  }

  const persistMeta = () => {
    if (!id) return persistChain.current
    persistChain.current = persistChain.current.then(async () => {
      setSaveStatus('saving')
      try {
        const d = await patchFilmDraft(id, {
          title: titleRef.current,
          filmPrompt: promptRef.current,
          storyMeta: normalizeStoryMeta(metaRef.current),
        })
        setDialog(d)
        dirtyRef.current = false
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
    skipSaveRef.current = true
    dirtyRef.current = false
    setSaveStatus('idle')
    reload()
      .catch((err) => setError(err instanceof Error ? err.message : 'Fehler'))
      .finally(() => setLoading(false))
  }, [id])

  useEffect(() => {
    if (loading || !dialog) return
    if (window.location.hash !== '#ki-werkzeuge') return
    document.getElementById('ki-werkzeuge')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [loading, dialog])

  useEffect(() => {
    if (loading) return
    if (skipSaveRef.current) {
      skipSaveRef.current = false
      return
    }
    dirtyRef.current = true
    const timer = window.setTimeout(() => void persistMeta(), 1000)
    return () => window.clearTimeout(timer)
  }, [titleDraft, filmPromptDraft, storyMetaDraft, loading, id])

  useEffect(() => {
    const flush = () => {
      if (dirtyRef.current) void persistMeta()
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
  }, [id])

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusy(key)
    setError('')
    setStatus('')
    try {
      await fn()
    } catch (err) {
      const msg = shownError(err instanceof Error ? err.message : t('common.error'), t)
      setError(msg)
      setTargetFeedback(msg || '0')
    } finally {
      setBusy(null)
    }
  }

  const applyTranslateResult = (result: {
    dialog: Dialog
    unchanged?: boolean
    translatedCount?: number
    remainingCount?: number
    message?: string
  }) => {
    setDialog(result.dialog)
    if (result.unchanged) {
      setStatus(result.message || 'Die Zielsprache stand schon.')
      if (dialogNeedsTargetTranslation(result.dialog)) {
        throw new Error(
          result.message ||
            'Die Zielsprache ist leer geblieben. Bitte noch einmal «Zielsprache machen» drücken.',
        )
      }
      return
    }
    const n = result.translatedCount
    setStatus(
      result.message ||
        (typeof n === 'number'
          ? `${n} Zeile${n === 1 ? '' : 'n'} auf ${languageName(result.dialog.targetLanguage)}.`
          : `${languageName(result.dialog.targetLanguage)}, Birkenbihl und Lautschrift stehen als eigene Zeilen. Die Regie bleibt Deutsch.`),
    )
    if (dialogNeedsTargetTranslation(result.dialog)) {
      throw new Error(
        'Keine Zeile übersetzt. Die Deutsch-Zeile ist geblieben, die Zielsprache ist leer. Bitte noch einmal «Zielsprache machen» drücken.',
      )
    }
  }

  const runTranslate = async (lang: string, current: Dialog) => {
    const remaining = countRemainingTargetWork(current)
    const start = `POST /api/translate … ${remaining} Zeile${remaining === 1 ? '' : 'n'} offen.`
    console.info('[zebla:zielsprache]', 'click', {
      dialogId: current.id,
      lang,
      remaining,
      targetLanguage: current.targetLanguage,
      sourceLanguage: current.sourceLanguage || 'de',
    })
    setTargetFeedback(start)
    setStatus(start)
    setRemainingLines(remaining)
    try {
      const result = await translateTargetUntilDone({
        dialogId: current.id,
        targetLanguage: lang,
        includeRomanization,
        onProgress: (info) => {
          setDialog(info.dialog)
          setRemainingLines(info.remainingCount)
          const msg =
            (info.message ||
              (info.remainingCount > 0
                ? `${t('editor.targetRunning')} ${t('editor.linesLeft', { n: info.remainingCount })}`
                : t('editor.manyScenes', { n: info.translatedCount }))).trim() ||
            '0 Zeilen'
          setTargetFeedback(msg)
          setStatus(msg)
        },
      })
      applyTranslateResult(result)
      const done = (result.message || `${result.translatedCount ?? 0} Zeilen`).trim() || '0 Zeilen'
      setTargetFeedback(done)
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Zielsprache fehlgeschlagen.'
      throw new Error(translateTimeoutHintDe(raw) || '0 Zeilen')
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
        <p>{t('board.missing')}</p>
        <Link to="/">{t('nav.back')}</Link>
      </div>
    )
  }


  const regie = dialogRegieOf(dialog)
  const lines = dialog.sections.reduce((n, section) => n + section.lines.length, 0)

  const saveLineCue = async (
    sectionId: string,
    lineId: string,
    field: 'cueImage' | 'cueSound' | 'cueSpeech',
    value: string,
  ) => {
    const sections = dialog.sections.map((sec) =>
      sec.id !== sectionId
        ? sec
        : {
            ...sec,
            lines: sec.lines.map((ln) =>
              ln.id === lineId ? { ...ln, [field]: value.trim() || undefined } : ln,
            ),
          },
    )
    await runAction(`cue-${lineId}-${field}`, async () => {
      const { dialog: d } = await api.dialogs.update(dialog.id, { sections })
      setDialog(d)
    })
  }

  const saveLineThought = async (sectionId: string, lineId: string, thought: boolean) => {
    const sections = dialog.sections.map((sec) =>
      sec.id !== sectionId
        ? sec
        : {
            ...sec,
            lines: sec.lines.map((ln) =>
              ln.id === lineId
                ? { ...ln, thought: thought || undefined, cueSpeech: thought && !(ln.cueSpeech || '').trim() ? 'in Gedanken' : ln.cueSpeech }
                : ln,
            ),
          },
    )
    await runAction(`thought-${lineId}`, async () => {
      const { dialog: d } = await api.dialogs.update(dialog.id, { sections })
      setDialog(d)
    })
  }

  const saveLineKind = async (sectionId: string, lineId: string, kind: DialogLineKind) => {
    const sections = dialog.sections.map((sec) =>
      sec.id !== sectionId
        ? sec
        : {
            ...sec,
            lines: sec.lines.map((ln) => {
              if (ln.id !== lineId) return ln
              const speaker =
                kind === 'action' && (!ln.speaker.trim() || inferDialogLineKind(ln) === 'speech')
                  ? ln.speaker.trim() || 'Handlung'
                  : kind === 'narrator' && inferDialogLineKind(ln) !== 'narrator'
                    ? ln.speaker.trim() || 'Erzähler'
                    : ln.speaker
              return { ...ln, kind, speaker }
            }),
          },
    )
    await runAction(`kind-${lineId}`, async () => {
      const { dialog: d } = await api.dialogs.update(dialog.id, { sections })
      setDialog(d)
    })
  }

  /** Hat der Film schon Text in der Zielsprache, wechselt man sie nicht mehr: sonst stimmen Angabe und Text nicht überein. */
  const targetLocked = dialog.sections.some((s) => s.lines.some((l) => !!l.text?.trim()))

  return (
    <div className="editor-page">
      <FilmProjectNav
        dialogId={dialog.id}
        title={titleDraft}
        onTitleChange={setTitleDraft}
        saveStatus={saveStatus}
      />
      <FilmGuide dialog={dialog} current={mode === 'translate' ? 'translate' : 'story'} />
      <div className="page-header">
        <div>
          <h1 className={mode === 'story' ? undefined : 'sr-only'}>{displayFilmTitle(titleDraft)}</h1>
          <p className="muted">
            <span className="dialog-lang-flag-inline" aria-hidden>
              <LanguageFlag
                code={mode === 'translate' ? dialog.targetLanguage : dialog.sourceLanguage || lang}
                size="md"
              />
            </span>{' '}
            {languageLabel(mode === 'translate' ? dialog.targetLanguage : dialog.sourceLanguage || lang)} ·{' '}
            {dialog.sections.length === 1
              ? t('editor.oneScene', { n: dialog.sections.length })
              : t('editor.manyScenes', { n: dialog.sections.length })}{' '}
            <FilmSaveStatusText status={saveStatus} />
          </p>
        </div>
        <div className="header-actions">
          {mode === 'story' ? (
          <label className="lang-select-row">
            <span>{t('create.sourceLang')}</span>
            <select
              value={dialog.sourceLanguage || lang}
              disabled={!!busy}
              aria-label={t('create.sourceLang')}
              onChange={(e) => {
                const sourceLanguage = e.target.value
                void runAction('source-lang', async () => {
                  const { dialog: d } = await api.dialogs.update(dialog.id, { sourceLanguage })
                  setDialog(d)
                })
              }}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {languageLabel(l.code)}
                </option>
              ))}
            </select>
          </label>
          ) : null}
          {mode === 'translate' ? (
          <label className="lang-select-row">
            <span>{t('create.targetLang')}</span>
            <select
              value={dialog.targetLanguage}
              disabled={!!busy || targetLocked}
              title={targetLocked ? t('fassung.mainLocked') : undefined}
              aria-label={t('create.targetLang')}
              onChange={(e) => {
                const next = e.target.value
                void runAction('lang', async () => {
                  const { dialog: d } = await api.dialogs.update(dialog.id, { targetLanguage: next })
                  setDialog(d)
                })
              }}
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {languageLabel(l.code)}
                </option>
              ))}
            </select>
            {targetLocked ? <small className="muted">{t('fassung.mainLocked')}</small> : null}
          </label>
          ) : null}
        </div>
      </div>

      {error && <div className="alert alert-error">{shownError(error, t)}</div>}
      {status && <div className="alert alert-warn">{status}</div>}
      {mode === 'translate' && dialogNeedsNativeFill(dialog) ? (
        <div className="alert alert-warn">
          <p>
            {t('editor.missingNative', {
              button:
                countMissingSourceText(dialog) > 0
                  ? t('editor.fillSource', { n: countMissingSourceText(dialog) })
                  : t('editor.germanUnder'),
            })}
          </p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!!busy}
            onClick={async () => {
              const missing = countMissingSourceText(dialog)
              if (missing > 0) {
                if (!(await confirmCost(estimateFillSource(missing, t)))) return
                await runAction('fill-source', async () => {
                  const { dialog: d } = await api.ai.fillSource(dialog.id)
                  setDialog(d)
                  setStatus(t('editor.fillSourceDone'))
                })
                return
              }
              if (!(await confirmCost(estimateBirkenbihl(lineCount(dialog), t)))) return
              await runAction('native-fill', async () => {
                const { dialog: d } = await api.ai.birkenbihl(
                  dialog.id,
                  dialog.sourceLanguage || lang,
                  includeRomanization,
                )
                setDialog(d)
                setStatus(t('editor.underDone'))
              })
            }}
          >
            {busy === 'fill-source' || busy === 'native-fill'
              ? t('slideshow.wait')
              : countMissingSourceText(dialog) > 0
                ? t('editor.fillSource', { n: countMissingSourceText(dialog) })
                : t('editor.germanUnder')}
          </button>
          {countMissingSourceText(dialog) === 0 && needsRomanization(dialog.targetLanguage) ? (
            <label className="checkbox-label tool-checkbox">
              <input
                type="checkbox"
                checked={includeRomanization}
                onChange={(e) => {
                  const on = e.target.checked
                  setIncludeRomanizationState(on)
                  setIncludeRomanization(on)
                }}
              />
              {t('editor.romanize')}
            </label>
          ) : null}
        </div>
      ) : null}
      {repeatedDialogSectionTitles(dialog).length > 0 ? (
        <p className="alert alert-warn">
          {t('editor.sameDialog')}
        </p>
      ) : null}

      {/* Wer spielt mit + Räume + Licht: Schritt 2. Stimmen: Schritt 5. */}

      <FilmWorkspace
        title={`Werkzeuge · ${mode === 'translate' ? t('chrome.translate') : t('chrome.dialog')}`}
        stage={
          (mode === 'dialog' || mode === 'translate') && filmLineNumbers(dialog).length ? (
            <FilmSlideStepper dialog={dialog} board={regie.board ?? null} onDialog={setDialog} />
          ) : null
        }
      >
      {mode === 'dialog' ? (
        <FilmDialogTools
          dialog={dialog}
          regie={regie}
          disabled={!!busy}
          onUpdated={setDialog}
          onReading={(lineId) => {
            setReadingId(lineId)
            if (lineId) document.getElementById(`line-${lineId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
          }}
        />
      ) : (
      <section className="panel dialog-meta-panel">
        <h2>{mode === 'translate' ? t('chrome.translate') : t('chrome.story')}</h2>
        {mode === 'story' ? (
        <>
        <label className="dialog-meta-block">
          <span className="dialog-meta-label">{t('editor.what')}</span>
          <textarea
            rows={8}
            value={filmPromptDraft}
            onChange={(e) => setFilmPromptDraft(e.target.value)}
            placeholder={t('editor.whatPh')}
          />
        </label>
        {formatCreationPromptForDisplay(dialog) && (
          <details className="dialog-meta-block">
            <summary className="dialog-meta-label">{t('editor.original')}</summary>
            <pre className="dialog-meta-pre">{formatCreationPromptForDisplay(dialog)}</pre>
          </details>
        )}
        <details className="dialog-meta-block">
          <summary className="dialog-meta-label">{t('editor.senses')}</summary>
          <label className="dialog-meta-block">
            <span className="dialog-meta-label">{t('editor.picture')}</span>
            <textarea
              rows={2}
              value={imageDirectionDraft}
              onChange={(e) => setImageDirectionDraft(e.target.value)}
              placeholder={t('editor.picturePh')}
            />
          </label>
          <label className="dialog-meta-block">
            <span className="dialog-meta-label">{t('editor.sound')}</span>
            <textarea
              rows={2}
              value={soundDirectionDraft}
              onChange={(e) => setSoundDirectionDraft(e.target.value)}
              placeholder={t('editor.soundPh')}
            />
          </label>
          <label className="dialog-meta-block">
            <span className="dialog-meta-label">{t('editor.speech')}</span>
            <textarea
              rows={2}
              value={speechDirectionDraft}
              onChange={(e) => setSpeechDirectionDraft(e.target.value)}
              placeholder={t('editor.speechPh')}
            />
          </label>
        </details>
        <div className="dialog-meta-block">
          <fieldset className="film-draft-modes is-compact">
            <legend>{t('editor.legend')}</legend>
            <div className="film-draft-mode-row" role="radiogroup">
              {FILM_DRAFT_MODES.map((m) => (
                <label key={m.id} className={`film-draft-pill${draftMode === m.id ? ' is-on' : ''}`}>
                  <input
                    type="radio"
                    name="editor-film-draft-mode"
                    checked={draftMode === m.id}
                    onChange={() => setDraftMode(m.id)}
                  />
                  {m.id === 'embellish'
                    ? t('editor.modeEmbellish')
                    : m.id === 'ask'
                      ? t('editor.modeAsk')
                      : t('editor.modeLucky')}
                </label>
              ))}
            </div>
            <p className="muted film-draft-mode-hint">
              {draftMode === 'embellish'
                ? t('editor.modeEmbellishHint')
                : draftMode === 'ask'
                  ? t('editor.modeAskHint')
                  : t('editor.modeLuckyHint')}
            </p>
          </fieldset>
          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!!busy || !filmPromptDraft.trim()}
              onClick={() =>
                void runAction('film-from-prompt', async () => {
                  await persistMeta()
                  const placeholder = dialog.sections.every((s) => isPlaceholderDraftSection(s))
                  if (
                    !placeholder &&
                    dialog.sections.some((s) =>
                      s.lines.some((l) => (l.nativeText || l.text || '').trim()),
                    ) &&
                    !window.confirm(t('editor.replaceAsk'))
                  ) {
                    return
                  }
                  const asking = draftMode === 'ask'
                  const result = await api.ai.filmFromPrompt(
                    filmPromptDraft.trim(),
                    dialog.targetLanguage,
                    asking ? 'ask' : draftMode,
                    undefined,
                    dialog.sourceLanguage || 'de',
                  )
                  if (result.questions?.length) {
                    setStatus(
                      `Die KI hat Rückfragen: ${result.questions.join(' · ')} Bitte unten im Text antworten oder «Auf gut Glück» wählen.`,
                    )
                    return
                  }
                  if (!result.title || !result.sections?.length) {
                    throw new Error('Kein Dialog gekommen.')
                  }
                  const { dialog: d } = await api.dialogs.update(dialog.id, {
                    title: titleDraft.trim() || result.title,
                    sections: result.sections,
                    filmPrompt: filmPromptDraft,
                    imageDirection: result.imageDirection,
                    soundDirection: result.soundDirection,
                    speechDirection: result.speechDirection,
                    filmInventory: result.filmInventory ?? null,
                    filmStoryboard: null,
                    filmPlan: null,
                  })
                  setDialog(d)
                  if (result.imageDirection) setImageDirectionDraft(result.imageDirection)
                  if (result.soundDirection) setSoundDirectionDraft(result.soundDirection)
                  if (result.speechDirection) setSpeechDirectionDraft(result.speechDirection)
                  const n = d.sections.length
                  setStatus(t('editor.madeScenes', { n }))
                  navigate(`/dialog/${d.id}/dialog`)
                })
              }
            >
              {busy === 'film-from-prompt' ? t('editor.thinking') : t('editor.makeDialog')}
            </button>
            <HelpInfo topic="makeDialog" vars={{ cost: formatCostAbout(timesPrice(1, 'textPro'), t) }} />
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={!!busy}
              onClick={() =>
                void runAction('image-direction', async () => {
                  await persistMeta()
                  const { dialog: d } = await api.dialogs.update(dialog.id, {
                    filmPrompt: filmPromptDraft,
                    imageDirection: imageDirectionDraft.trim() || filmPromptDraft.trim(),
                    soundDirection: soundDirectionDraft.trim(),
                    speechDirection: speechDirectionDraft.trim(),
                    visualBrief: null,
                  })
                  setDialog(d)
                  setStatus(t('editor.visionSaved'))
                })
              }
            >
              {busy === 'image-direction' ? '…' : t('editor.saveVision')}
            </button>
            <FilmSaveStatusText status={saveStatus} />
          </div>
          <div className="dialog-target-feedback" aria-live="polite">
            {busy === 'target-lang' || busy === 'translate' ? (
              <p className="alert alert-warn">
                {t('editor.targetRunning')} {targetFeedback || status || '0'}
              </p>
            ) : error ? (
              <p className="alert alert-error">{error || targetFeedback || '0 Zeilen'}</p>
            ) : (
              targetFeedback ? <p className="alert alert-warn">{targetFeedback}</p> : null
            )}
          </div>
          <p className="muted dialog-meta-hint">{t('editor.hint')}</p>
        </div>
        </>
        ) : (
        <div className="dialog-meta-block">
          <div className="button-row">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={!!busy}
              onClick={() =>
                void runAction('target-lang', async () => {
                  await runTranslate(dialog.targetLanguage, dialog)
                })
              }
            >
              {busy === 'target-lang'
                ? remainingLines && remainingLines > 0
                  ? t('editor.linesLeft', { n: remainingLines })
                  : t('editor.targetRunning')
                : t('editor.makeTarget')}
            </button>
            <HelpInfo topic="target" vars={{ cost: formatCostAbout(timesPrice(1, 'textFlash'), t) }} />
          </div>
          <div className="dialog-target-feedback" aria-live="polite">
            {busy === 'target-lang' || busy === 'translate' ? (
              <p className="alert alert-warn">
                {t('editor.targetRunning')} {targetFeedback || status || '0'}
              </p>
            ) : error ? (
              <p className="alert alert-error">{error || targetFeedback || '0 Zeilen'}</p>
            ) : (
              targetFeedback ? <p className="alert alert-warn">{targetFeedback}</p> : null
            )}
          </div>
        </div>
        )}

        
      </section>

      )}
      </FilmWorkspace>
      


      {mode === 'story' ? (
        lines > 0 ? (
          <section className="panel film-dialog-link">
            <p>{t('editor.dialogReady', { n: lines })}</p>
            <Link className="btn btn-primary" to={`/dialog/${dialog.id}/dialog`}>
              {t('editor.toDialog')}
            </Link>
          </section>
        ) : null
      ) : null}
      {mode === 'dialog' && !regie.board ? <p className="muted">{t('dialog.noPictures')}</p> : null}
      {mode === 'dialog' && !regie.board ? <p className="muted">{t('dialog.editHint')}</p> : null}

      <LineListWrap collapsed={mode === 'dialog' && Boolean(regie.board)}>
      {mode !== 'story' && dialog.sections.map((section) => (
        <section key={section.id} className="panel section-panel">
          <div className="section-header">
            <h2>{section.title}</h2>
            <div className="section-actions" />
          </div>

          {section.imageUrl && (
            <SmallImg src={section.imageUrl} alt={section.title} className="section-image" />
          )}

          <div className="dialog-lines">
            {section.lines.map((line) => {
              const info = mode === 'dialog' ? regie.byLine.get(line.id) : undefined
              const choices = info ? cameraChoicesFor(info.world) : []
              const cameraValue = info?.shot ? encodeCameraShot(info.shot) : ''
              const thumb = mode === 'dialog' ? info?.thumbUrl || line.imageUrl : line.imageUrl
              return (
              <div key={line.id}>
              {info?.sceneStart ? (
                <div className="film-dialog-scene">
                  <strong>{t('dialog.scene', { n: info.sceneStart.number })}</strong>
                  {info.sceneStart.seeDe ? (
                    <span>
                      {' '}
                      · {t('dialog.regieWord')}: {info.sceneStart.seeDe}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div id={`line-${line.id}`} className={`dialog-line${readingId === line.id ? ' is-reading' : ''}`}>
                <div className="dialog-line-body">
                  <div className="dialog-line-head">
                    <strong className="speaker">{shownSpeaker(line.speaker, t('chrome.narrator'))}</strong>
                    <select
                      className="input dialog-line-kind"
                      value={inferDialogLineKind(line)}
                      disabled={!!busy}
                      aria-label={t('editor.lineKind')}
                      onChange={(e) => {
                        const kind = e.target.value as DialogLineKind
                        if (kind !== inferDialogLineKind(line)) {
                          void saveLineKind(section.id, line.id, kind)
                        }
                      }}
                    >
                      <option value="speech">{t('editor.lineSpeech')}</option>
                      <option value="action">{t('editor.lineAction')}</option>
                      <option value="narrator">{t('chrome.narrator')}</option>
                    </select>
                    {mode === 'dialog' && inferDialogLineKind(line) === 'speech' ? (
                      <label className="checkbox-label dialog-line-thought">
                        <input
                          type="checkbox"
                          checked={Boolean(line.thought)}
                          disabled={!!busy}
                          onChange={(e) => {
                            void saveLineThought(section.id, line.id, e.target.checked)
                          }}
                        />
                        {t('editor.thought')}
                      </label>
                    ) : null}
                  </div>
                  {mode === 'dialog' ? (
                    <textarea
                      key={`${line.id}-${lineGermanText(line, dialog.targetLanguage, dialog.sourceLanguage)}`}
                      className="input dialog-line-edit"
                      rows={2}
                      defaultValue={lineGermanText(line, dialog.targetLanguage, dialog.sourceLanguage)}
                      disabled={!!busy}
                      onBlur={(e) => {
                        const next = e.target.value.trim()
                        const before = lineGermanText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()
                        if (!next || next === before) return
                        void runAction(`text-${line.id}`, async () => {
                          const { dialog: d } = await api.ai.rewriteLine(dialog.id, line.id, next)
                          setDialog(d)
                        })
                      }}
                    />
                  ) : (
                  <LineLanguageLayers
                    nativeText={lineGermanText(
                      line,
                      dialog.targetLanguage,
                      dialog.sourceLanguage,
                    )}
                    targetText={mode !== 'translate' ? '' : lineTargetText(
                      line,
                      dialog.targetLanguage,
                      dialog.sourceLanguage,
                    )}
                    birkenbihl={mode !== 'translate' ? undefined : line.birkenbihl}
                    targetLanguage={dialog.targetLanguage}
                    sourceLanguage={dialog.sourceLanguage}
                    showRomanization={mode === 'translate' && includeRomanization}
                    kind={inferDialogLineKind(line)}
                    hideTarget={mode !== 'translate'}
                  />
                  )}
                  {info ? (
                    <div className="film-dialog-regie">
                      <label>
                        <span className="muted">{t('dialog.camera')}</span>
                        <select
                          className="input"
                          value={choices.some((item) => item.value === cameraValue) ? cameraValue : ''}
                          disabled={!!busy}
                          onChange={(e) => {
                            const picked = choices.find((item) => item.value === e.target.value)
                            if (!picked) return
                            void runAction(`shot-${line.id}`, async () => {
                              const result = await api.ai.filmStageShotSave(dialog.id, line.id, picked.shot)
                              setDialog(result.dialog)
                            })
                          }}
                        >
                          {cameraValue && !choices.some((item) => item.value === cameraValue) ? (
                            <option value={cameraValue}>{info.shot ? shotLabel(info.shot, t) : t('dialog.camera')}</option>
                          ) : (
                            <option value="">{t('dialog.cameraAuto')}</option>
                          )}
                          {choices.map((choice) => (
                            <option key={choice.value} value={choice.value}>
                              {shotLabel(choice.shot, t)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {info.viewDe ? (
                        <p className="film-dialog-view">
                          <span className="muted">{t('dialog.viewLabel')}:</span> {info.viewDe}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                  <div className="film-line-cues" hidden={mode !== 'dialog'}>
                    <input
                      className="input"
                      defaultValue={line.cueImage ?? ''}
                      placeholder={t('editor.cueImagePh')}
                      disabled={!!busy}
                      onBlur={(e) => {
                        if ((e.target.value.trim() || '') !== (line.cueImage ?? '')) {
                          void saveLineCue(section.id, line.id, 'cueImage', e.target.value)
                        }
                      }}
                    />
                    <input
                      className="input"
                      defaultValue={line.cueSound ?? ''}
                      placeholder={t('editor.cueSoundPh')}
                      disabled={!!busy}
                      onBlur={(e) => {
                        if ((e.target.value.trim() || '') !== (line.cueSound ?? '')) {
                          void saveLineCue(section.id, line.id, 'cueSound', e.target.value)
                        }
                      }}
                    />
                    <input
                      className="input"
                      defaultValue={line.cueSpeech ?? ''}
                      placeholder={t('editor.cueSpeechPh')}
                      disabled={!!busy}
                      onBlur={(e) => {
                        if ((e.target.value.trim() || '') !== (line.cueSpeech ?? '')) {
                          void saveLineCue(section.id, line.id, 'cueSpeech', e.target.value)
                        }
                      }}
                    />
                  </div>
                </div>
                {thumb ? <SmallImg src={thumb} alt="" className="line-thumb" /> : null}
              </div>
              </div>
              )
            })}
          </div>
        </section>
      ))}
      </LineListWrap>

      {mode === 'translate' ? (
        <>
          <FilmSprachfassungen dialog={dialog} confirmCost={confirmCost} disabled={!!busy} />
          <FilmEigeneSprachen dialog={dialog} confirmCost={confirmCost} disabled={!!busy} />
        </>
      ) : null}

      {costPending && (
        <CostConfirmDialog
          estimate={costPending.estimate}
          onConfirm={() => closeCost(true)}
          onCancel={() => closeCost(false)}
        />
      )}
    </div>
  )
}
