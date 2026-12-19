import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { SmallImg } from '../story/SmallImg'
import { LineLanguageLayers } from '../components/LineLanguageLayers'
import { LanguageFlag } from '../components/LanguageFlag'
import { inferDialogLineKind, LANGUAGES, languageLabel, languageName, needsRomanization } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { shownSpeaker } from '../i18n/shownSpeaker'
import { getIncludeRomanization, setIncludeRomanization, getAskVisualQuestions, setAskVisualQuestions } from '../lib/preferences'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCreationPromptForDisplay } from '../../shared/dialog-image-context'
import { uniqueSpeakersInDialog, speakerGender } from '../../shared/speakers'
import { copyTextToClipboard } from '../utils/clipboard'
import {
  estimateAllSceneImages,
  estimateAllSectionImages,
  estimateBirkenbihl,
  estimateFillSource,
  estimateSceneImages,
  estimateSectionImage,
  estimateVisualTest,
  lineCount,
} from '../lib/costEstimates'
import { translateTargetUntilDone, translateTimeoutHintDe } from '../lib/translateTarget'
import { VisualBriefPanel } from '../components/VisualBriefPanel'
import { FilmProjectNav, FilmSaveStatusText, type FilmSaveStatus } from '../story/FilmProjectNav'
import { VoiceAlignButton } from '../story/VoiceAlignButton'
import { runAudioEnsurePass } from '../story/runAudioEnsurePass'
import { FilmStyleTabs } from '../story/FilmSceneGenerate'
import {
  DEFAULT_STORY_ART_STYLE,
  isStoryArtStyleId,
  type StoryArtStyleId,
} from '../../shared/story-art-styles'
import { StoryMetaSheet } from '../story/StoryMetaSheet'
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
import type { Dialog, DialogLineKind, FilmDraftMode, StoryMeta, VisualQuestion } from '../types'

export function DialogEditorPage() {
  const { t, lang } = useI18n()
  const { id } = useParams<{ id: string }>()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  useQuietStoryOpen(dialog, setDialog, Boolean(dialog))
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [targetFeedback, setTargetFeedback] = useState('')
  const [remainingLines, setRemainingLines] = useState<number | null>(null)
  const [translateLang, setTranslateLang] = useState('en')
  const [includeRomanization, setIncludeRomanizationState] = useState(true)
  const [shareBusy, setShareBusy] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)
  const [imageDirectionDraft, setImageDirectionDraft] = useState('')
  const [soundDirectionDraft, setSoundDirectionDraft] = useState('')
  const [speechDirectionDraft, setSpeechDirectionDraft] = useState('')
  const [filmPromptDraft, setFilmPromptDraft] = useState('')
  const [titleDraft, setTitleDraft] = useState('')
  const [storyMetaDraft, setStoryMetaDraft] = useState<StoryMeta>(normalizeStoryMeta(null))
  const [saveStatus, setSaveStatus] = useState<FilmSaveStatus>('idle')
  const [draftMode, setDraftMode] = useState<FilmDraftMode>('lucky')
  const [askVisualQuestions, setAskVisualQuestionsState] = useState(true)
  const [visualQuestions, setVisualQuestions] = useState<VisualQuestion[]>([])
  const [pendingSectionId, setPendingSectionId] = useState<string | null>(null)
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
    setTranslateLang(d.targetLanguage)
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
    setAskVisualQuestionsState(getAskVisualQuestions())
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

  const shareUrl =
    dialog.shareToken && typeof window !== 'undefined'
      ? `${window.location.origin}/share/${dialog.shareToken}`
      : ''

  const toggleSharing = async (enabled: boolean) => {
    setShareBusy(true)
    setError('')
    try {
      const { dialog: d } = await api.dialogs.setSharing(dialog.id, enabled)
      setDialog(d)
      setShareCopied(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Freigabe fehlgeschlagen.')
    } finally {
      setShareBusy(false)
    }
  }

  const copyShareLink = async () => {
    if (!shareUrl) return
    await copyTextToClipboard(shareUrl)
    setShareCopied(true)
    setTimeout(() => setShareCopied(false), 2500)
  }

  const generateSceneImages = async (sectionId: string, start: Dialog): Promise<Dialog> => {
    let beatIndex = -1
    let replan = !start.visualScript?.beats?.length
    let current = start
    let done = false
    while (!done) {
      setStatus(
        beatIndex < 0
          ? 'Vorbereitung (ein Schritt, ca. 20–40 s) …'
          : replan
            ? 'KI plant Bilderskript …'
            : `Bild ${beatIndex + 1} … (ca. 15–30 s)`,
      )
      const res = await api.ai.imageLines(
        current.id,
        sectionId,
        beatIndex,
        replan,
        false,
        false,
      )
      current = res.dialog
      setDialog(res.dialog)
      if (beatIndex < 0) {
        if (res.prepPending) {
          setStatus(res.reason ?? 'Nächstes Portrait …')
          replan = false
          await new Promise((r) => setTimeout(r, 1500))
          continue
        }
        beatIndex = 0
        replan = false
        continue
      }
      done = res.done
      beatIndex++
      replan = false
      if (!done) await new Promise((r) => setTimeout(r, 800))
    }
    setStatus(`Fertig – Bilder für diesen Abschnitt. Schon erzeugte Bilder wurden behalten.`)
    return current
  }

  const runPictureStory = async (sectionId: string, fromDialog?: Dialog) => {
    let current = fromDialog ?? dialog
    setPendingSectionId(sectionId)

    const ask = askVisualQuestions
    if (!current.visualBrief?.directorPromptEn) {
      setStatus('Bild-Regie liest Dialog und Hinweise …')
      const res = await api.ai.visualBrief(current.id, { askQuestions: ask })
      current = res.dialog
      setDialog(res.dialog)
      if (res.questions?.length) {
        setVisualQuestions(res.questions)
        setStatus('Bitte die Fragen zur Bild-Regie beantworten.')
        return
      }
      setVisualQuestions([])
    }

    if (!current.visualBrief?.testApproved) {
      if (!current.visualBrief?.testImageUrl) {
        setStatus('Testbild wird erzeugt (ca. 20–40 s) …')
        const t = await api.ai.visualTest(current.id)
        current = t.dialog
        setDialog(t.dialog)
      }
      setStatus('Bitte das Testbild prüfen.')
      return
    }

    const longOneBlock =
      current.sections.length === 1 && (current.sections[0]?.lines.length ?? 0) >= 8
    if (longOneBlock) {
      setStatus('Teile die Geschichte in Szenen (Sofa, Küche, …) …')
      const split = await api.ai.split(current.id)
      if (split.dialog) {
        current = split.dialog
        setDialog(split.dialog)
      }
      for (const sec of current.sections) {
        current = await generateSceneImages(sec.id, current)
      }
      return
    }

    if (current.sections.length > 1) {
      for (const sec of current.sections) {
        current = await generateSceneImages(sec.id, current)
      }
      return
    }

    await generateSceneImages(sectionId, current)
  }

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

  return (
    <div className="editor-page">
      <FilmProjectNav
        dialogId={dialog.id}
        title={titleDraft}
        onTitleChange={setTitleDraft}
        saveStatus={saveStatus}
      />
      <div className="page-header">
        <div>
          <h1>{displayFilmTitle(titleDraft)}</h1>
          <p className="muted">
            <span className="dialog-lang-flag-inline" aria-hidden>
              <LanguageFlag code={dialog.targetLanguage} size="md" />
            </span>{' '}
            {languageLabel(dialog.targetLanguage)} ·{' '}
            {dialog.sections.length === 1
              ? t('editor.oneScene', { n: dialog.sections.length })
              : t('editor.manyScenes', { n: dialog.sections.length })}{' '}
            <FilmSaveStatusText status={saveStatus} />
          </p>
        </div>
        <div className="header-actions">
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
          <label className="lang-select-row">
            <span>{t('create.targetLang')}</span>
            <select
              value={dialog.targetLanguage}
              disabled={!!busy}
              aria-label={t('create.targetLang')}
              onChange={(e) => {
                const next = e.target.value
                void runAction('lang', async () => {
                  const { dialog: d } = await api.dialogs.update(dialog.id, { targetLanguage: next })
                  setDialog(d)
                  setTranslateLang(next)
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
        </div>
      </div>

      {error && <div className="alert alert-error">{shownError(error, t)}</div>}
      {status && <div className="alert alert-warn">{status}</div>}
      {dialogNeedsNativeFill(dialog) ? (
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

      <StoryMetaSheet
        value={storyMetaDraft}
        disabled={!!busy}
        onChange={(next) => setStoryMetaDraft(next)}
      />

      <section className="panel dialog-meta-panel">
        <h2>{t('chrome.text')}</h2>
        <VoiceAlignButton dialog={dialog} disabled={!!busy} onDialog={setDialog} />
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
          <fieldset className="film-draft-modes">
            <legend>{t('editor.legend')}</legend>
            {FILM_DRAFT_MODES.map((m) => (
              <label key={m.id} className={`film-draft-mode${draftMode === m.id ? ' is-on' : ''}`}>
                <input
                  type="radio"
                  name="editor-film-draft-mode"
                  checked={draftMode === m.id}
                  onChange={() => setDraftMode(m.id)}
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
                })
              }
            >
              {busy === 'film-from-prompt' ? t('editor.thinking') : t('editor.makeDialog')}
            </button>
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
              <p className="alert alert-warn">{targetFeedback || status || t('editor.noClick')}</p>
            )}
          </div>
          <p className="muted dialog-meta-hint">{t('editor.hint')}</p>
        </div>

        <VisualBriefPanel
          dialog={dialog}
          questions={visualQuestions}
          askQuestions={askVisualQuestions}
          onAskQuestionsChange={(on) => {
            setAskVisualQuestionsState(on)
            setAskVisualQuestions(on)
          }}
          busy={!!busy}
          onAnswer={(answers) => {
            void runAction('visual-brief', async () => {
              setStatus('Bild-Regie schreibt den Zwischen-Prompt …')
              const res = await api.ai.visualBrief(dialog.id, {
                answers,
                askQuestions: false,
              })
              setDialog(res.dialog)
              setVisualQuestions(res.questions ?? [])
              if (pendingSectionId && !res.questions?.length) {
                await runPictureStory(pendingSectionId, res.dialog)
              }
            })
          }}
          onApproveTest={() => {
            void runAction('visual-test', async () => {
              const res = await api.ai.visualTest(dialog.id, { approve: true })
              setDialog(res.dialog)
              if (pendingSectionId) await runPictureStory(pendingSectionId, res.dialog)
            })
          }}
          onCommentTest={(comment) => {
            void runAction('visual-test', async () => {
              if (!(await confirmCost(estimateVisualTest(t)))) return
              setStatus('Neues Testbild …')
              const res = await api.ai.visualTest(dialog.id, { comment })
              setDialog(res.dialog)
            })
          }}
        />

        {uniqueSpeakersInDialog(dialog).length > 0 && (
          <div className="dialog-meta-block speaker-gender-block">
            <h3 className="dialog-meta-label">{t('editor.speakerSex')}</h3>
            <p className="muted dialog-meta-hint">{t('editor.speakerSexHint')}</p>
            <div className="speaker-gender-grid">
              {uniqueSpeakersInDialog(dialog).map((speaker) => (
                <label key={speaker} className="speaker-gender-row">
                  <span className="speaker-gender-name">{shownSpeaker(speaker, t('chrome.narrator'))}</span>
                  <select
                    value={speakerGender(dialog, speaker) ?? ''}
                    disabled={!!busy}
                    onChange={(e) => {
                      const val = e.target.value as 'male' | 'female' | ''
                      void runAction(`gender-${speaker}`, async () => {
                        const profiles = { ...(dialog.speakerProfiles ?? {}) }
                        if (val) profiles[speaker] = { gender: val }
                        else delete profiles[speaker]
                        const characterBible = dialog.characterBible?.map((c) =>
                          c.name === speaker && val ? { ...c, gender: val } : c,
                        )
                        const { dialog: d } = await api.dialogs.update(dialog.id, {
                          speakerProfiles: profiles,
                          characterBible,
                        })
                        setDialog(d)
                        setStatus(t('editor.sexSaved'))
                      })
                    }}
                  >
                    <option value="">{t('editor.auto')}</option>
                    <option value="female">{t('editor.female')}</option>
                    <option value="male">{t('editor.male')}</option>
                  </select>
                </label>
              ))}
            </div>
          </div>
        )}
      </section>

      <section className="panel toolbar-panel" id="ki-werkzeuge">
        <h2>{t('editor.tools')}</h2>
        <div className="toolbar-grid">
          <div className="tool-group">
            <span className="tool-label">{t('editor.natural')}</span>
            <p className="tool-hint muted">{t('editor.naturalHint')}</p>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!!busy}
              onClick={() =>
                void runAction('natural-dialog', async () => {
                  if (
                    !(await confirmCost({
                      title: t('editor.natural'),
                      description: t('editor.naturalHint'),
                      items: [],
                      totalHint: '',
                    }))
                  ) {
                    return
                  }
                  const { dialog: next, changed, changedIds } = await api.ai.naturalDialog(dialog.id)
                  setDialog(next)
                  setStatus(changed ? `${changed}` : t('editor.natural'))
                  if (changedIds?.length) {
                    const spoken = await runAudioEnsurePass({
                      dialog: next,
                      force: true,
                      lineIds: changedIds,
                      onDialog: setDialog,
                    })
                    if (spoken.message) setStatus(spoken.message)
                  }
                })
              }
            >
              {busy === 'natural-dialog' ? t('editor.thinking') : t('editor.natural')}
            </button>
          </div>
          <div className="tool-group">
            <span className="tool-label">{t('editor.makeTarget')}</span>
            <p className="tool-hint muted">{t('editor.makeHint')}</p>
            <div className="tool-controls">
              <span className="lang-select-row">
                <LanguageFlag code={translateLang} size="sm" />
                <select value={translateLang} onChange={(e) => setTranslateLang(e.target.value)}>
                  {LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {languageLabel(l.code)}
                    </option>
                  ))}
                </select>
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!!busy}
                onClick={() =>
                  void runAction('translate', async () => {
                    await runTranslate(translateLang, dialog)
                  })
                }
              >
                {busy === 'translate'
                  ? remainingLines && remainingLines > 0
                    ? t('editor.linesLeft', { n: remainingLines })
                    : t('editor.targetRunning')
                  : t('editor.makeTarget')}
              </button>
            </div>
          </div>

          <div className="tool-group">
            <span className="tool-label">{t('editor.sections')}</span>
            <div className="tool-controls tool-controls--single">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!!busy}
                onClick={() =>
                  runAction('split', async () => {
                    const { dialog: d } = await api.ai.split(dialog.id)
                    setDialog(d)
                  })
                }
              >
                {busy === 'split' ? '…' : t('editor.split')}
              </button>
            </div>
          </div>

          <div className="tool-group">
            <span className="tool-label">{t('chrome.pictures')}</span>
            <FilmStyleTabs
              value={
                dialog.paintStyleId && isStoryArtStyleId(dialog.paintStyleId)
                  ? dialog.paintStyleId
                  : DEFAULT_STORY_ART_STYLE
              }
              disabled={!!busy}
              lead={t('editor.styleLead')}
              onChange={(next: StoryArtStyleId) => {
                const plan = dialog.filmPlan
                  ? {
                      ...dialog.filmPlan,
                      scenes: dialog.filmPlan.scenes.map((scene) => ({ ...scene, styleId: next })),
                      updatedAt: new Date().toISOString(),
                    }
                  : undefined
                setDialog({ ...dialog, paintStyleId: next, filmPlan: plan ?? dialog.filmPlan })
                void api.dialogs
                  .update(dialog.id, {
                    paintStyleId: next,
                    ...(plan ? { filmPlan: plan } : {}),
                  })
                  .then(({ dialog: saved }) => setDialog(saved))
                  .catch((err) =>
                    setError(err instanceof Error ? err.message : 'Stil konnte nicht gespeichert werden.'),
                  )
              }}
            />
            <div className="tool-controls tool-controls--stack">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!!busy}
                onClick={async () => {
                  if (
                    !(await confirmCost(
                      estimateAllSceneImages(dialog.sections.length, t),
                    ))
                  )
                    return
                  await runAction('scenes-all', async () => {
                    let current = dialog
                    let generated = 0
                    for (let si = 0; si < current.sections.length; si++) {
                      const section = current.sections[si]
                      let beatIndex = -1
                      let replan = si === 0 && !current.visualScript?.beats?.length
                      let done = false
                      while (!done) {
                        setStatus(
                          beatIndex < 0
                            ? `Abschnitt ${si + 1}/${current.sections.length}: Vorbereitung …`
                            : `Abschnitt ${si + 1}/${current.sections.length}: neues Bild ${beatIndex + 1} …`,
                        )
                        const res = await api.ai.imageLines(
                          current.id,
                          section.id,
                          beatIndex,
                          replan,
                          false,
                          beatIndex >= 0,
                        )
                        current = res.dialog
                        setDialog(res.dialog)
                        if (beatIndex < 0) {
                          if (res.prepPending) {
                            replan = false
                            await new Promise((r) => setTimeout(r, 1500))
                            continue
                          }
                          beatIndex = 0
                          replan = false
                          continue
                        }
                        generated++
                        done = res.done
                        beatIndex++
                        replan = false
                        if (!done) {
                          await new Promise((r) => setTimeout(r, 2500))
                        }
                      }
                    }
                    setStatus(
                      `Fertig – ${generated} Dialogbild${generated !== 1 ? 'er' : ''} neu erzeugt. Seite ggf. einmal hart neu laden (Strg+F5), falls der Browser noch alte Vorschaubilder zeigt.`,
                    )
                  })
                }}
              >
                {busy === 'scenes-all' ? t('editor.generating') : t('editor.allDialogPics')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!!busy}
                onClick={async () => {
                  if (
                    !(await confirmCost(
                      estimateAllSectionImages(dialog.sections.length, t),
                    ))
                  )
                    return
                  await runAction('images', async () => {
                    let current = dialog
                    for (let i = 0; i < current.sections.length; i++) {
                      const section = current.sections[i]
                      setStatus(
                        `Generiere Titelbild ${i + 1} von ${current.sections.length} (ca. 15–30 s) …`,
                      )
                      const { dialog: d } = await api.ai.image(current.id, section.id)
                      current = d
                      setDialog(d)
                      if (i < current.sections.length - 1) {
                        await new Promise((resolve) => setTimeout(resolve, 3000))
                      }
                    }
                  })
                }}
              >
                {busy === 'images' ? t('editor.generating') : t('editor.allTitles')}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section className="panel share-panel">
        <h2>{t('editor.share')}</h2>
        <p className="muted share-hint">{t('editor.shareHint')}</p>
        {dialog.shareToken ? (
          <div className="share-active">
            <div className="share-link-row">
              <input
                className="share-link-input"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
              />
              <button
                type="button"
                className="btn btn-secondary"
                disabled={shareBusy}
                onClick={() => void copyShareLink()}
              >
                {shareCopied ? t('editor.copied') : t('dash.copyLink')}
              </button>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-danger"
              disabled={shareBusy}
              onClick={() => void toggleSharing(false)}
            >
              {t('editor.stopShare')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-secondary"
            disabled={shareBusy || !!dialog.classId}
            onClick={() => void toggleSharing(true)}
            title={
              dialog.classId
                ? t('editor.classNoShare')
                : undefined
            }
          >
            {shareBusy ? '…' : t('editor.makeShare')}
          </button>
        )}
      </section>

      {dialog.sections.map((section) => (
        <section key={section.id} className="panel section-panel">
          <div className="section-header">
            <h2>{section.title}</h2>
            <div className="section-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!!busy}
                onClick={async () => {
                  if (!(await confirmCost(estimateSectionImage(t)))) return
                  await runAction(`img-${section.id}`, async () => {
                    setStatus('Bild wird generiert (ca. 15–30 Sekunden) …')
                    const { dialog: d } = await api.ai.image(dialog.id, section.id)
                    setDialog(d)
                  })
                }}
              >
                {busy === `img-${section.id}` ? '…' : 'Titelbild'}
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={!!busy}
                onClick={async () => {
                  if (!(await confirmCost(estimateSceneImages(2, t)))) return
                  await runAction(`scenes-${section.id}`, async () => {
                    await runPictureStory(section.id)
                  })
                }}
              >
                {busy === `scenes-${section.id}` ? '…' : 'Bilder / Bilderskript (KI)'}
              </button>
            </div>
          </div>

          {section.imageUrl && (
            <SmallImg src={section.imageUrl} alt={section.title} className="section-image" />
          )}

          <div className="dialog-lines">
            {section.lines.map((line) => (
              <div key={line.id} className="dialog-line">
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
                    {inferDialogLineKind(line) === 'speech' ? (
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
                  <LineLanguageLayers
                    nativeText={lineGermanText(
                      line,
                      dialog.targetLanguage,
                      dialog.sourceLanguage,
                    )}
                    targetText={lineTargetText(
                      line,
                      dialog.targetLanguage,
                      dialog.sourceLanguage,
                    )}
                    birkenbihl={line.birkenbihl}
                    targetLanguage={dialog.targetLanguage}
                    sourceLanguage={dialog.sourceLanguage}
                    showRomanization={includeRomanization}
                    kind={inferDialogLineKind(line)}
                  />
                  <div className="film-line-cues">
                    <input
                      className="input"
                      defaultValue={line.cueImage ?? ''}
                      placeholder="Bild: sitzt links …"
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
                      placeholder="Ton: Kessel pfeift …"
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
                      placeholder="Sprache: flüstert …"
                      disabled={!!busy}
                      onBlur={(e) => {
                        if ((e.target.value.trim() || '') !== (line.cueSpeech ?? '')) {
                          void saveLineCue(section.id, line.id, 'cueSpeech', e.target.value)
                        }
                      }}
                    />
                  </div>
                </div>
                {line.imageUrl && (
                  <SmallImg
                    src={line.imageUrl}
                    alt=""
                    className="line-thumb"
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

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
