import { FilmVersions } from './FilmVersions'
import { TeamGuide } from './TeamGuide'
import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { displayFilmTitle, EMPTY_FILM_TITLE, resolvedFilmTitle } from '../../shared/film-draft'
import { languageName } from '../../shared/types'
import { useI18n } from '../i18n/I18nContext'
import { StoryPictogram, type StoryPictogramName } from './StoryPictogram'
import { filmPlayState, type FilmPlayState } from './filmPlayState'
import { storyWorkflow, type WorkflowState, type WorkflowStepId } from '../../shared/film-workflow'
import { useFilmUpdates } from './useFilmUpdates'

/** Der Stand eines Schritts als kleines Zeichen im Seitenmenü. */
function stateMark(state: WorkflowState | undefined): string {
  if (state === 'done') return '✓'
  if (state === 'stale') return '↻'
  if (state === 'error') return '!'
  if (state === 'running') return '…'
  return '○'
}

type Step = 'story' | 'dialog' | 'cast' | 'pictures' | 'mimic' | 'translate' | 'audio' | 'review' | 'practice'

function editionLabel(source: string, target: string): string {
  const from = languageName((source || 'de').slice(0, 2))
  const to = target ? languageName(target.slice(0, 2)) : ''
  if (!to || to === from) return from
  return `${from} → ${to}`
}

export type FilmSaveStatus = 'idle' | 'saving' | 'saved' | 'error'

export function FilmSaveStatusText({ status }: { status: FilmSaveStatus }) {
  if (status === 'idle') return null
  if (status === 'saving') {
    return (
      <span className="film-save-status is-saving" aria-live="polite">
        …
      </span>
    )
  }
  if (status === 'saved') {
    return (
      <span className="film-save-status" aria-live="polite">
        ✓
      </span>
    )
  }
  return (
    <span className="film-save-status is-error" aria-live="polite">
      !
    </span>
  )
}

type Props = {
  dialogId?: string
  title?: string
  /** Steht der Titel noch auf «Ohne Titel», gilt die erste Zeile des Textes. */
  prompt?: string
  onTitleChange?: (value: string) => void
  saveStatus?: FilmSaveStatus
  compact?: boolean
}

function fieldTitle(title: string | undefined, prompt: string | undefined): string {
  const typed = (title ?? '').trim()
  if (typed && typed !== EMPTY_FILM_TITLE) return typed
  const fromStory = resolvedFilmTitle('', prompt ?? '')
  return fromStory === EMPTY_FILM_TITLE ? '' : fromStory
}

export function FilmProjectNav({ dialogId, title, prompt, onTitleChange, saveStatus, compact }: Props) {
  const { t } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const path = location.pathname
  const controlled = onTitleChange !== undefined
  const [localTitle, setLocalTitle] = useState(title ?? '')
  const [navSave, setNavSave] = useState<FilmSaveStatus>('idle')
  const [busyDelete, setBusyDelete] = useState(false)
  const [titleReady, setTitleReady] = useState(controlled)
  const [edition, setEdition] = useState<{ source: string; target: string } | null>(null)
  const [playState, setPlayState] = useState<FilmPlayState | null>(null)
  const [states, setStates] = useState<Partial<Record<WorkflowStepId, WorkflowState>>>({})
  // Ändert eine Seite den Film (z. B. «Bild passt noch»), zeigt das Menü gleich den neuen Stand.
  useFilmUpdates(dialogId, (dialog) => {
    try {
      setStates(Object.fromEntries(storyWorkflow(dialog).steps.map((step) => [step.id, step.state])))
    } catch {
      /* alter Stand bleibt */
    }
  })
  const [series, setSeries] = useState<{ folderId: string; name: string } | null>(null)
  const loadedTitleRef = useRef(title ?? '')

  useEffect(() => {
    if (title === undefined || controlled) return
    const shown = fieldTitle(title, prompt)
    setLocalTitle(shown)
    const stored = (title ?? '').trim()
    loadedTitleRef.current = !stored || stored === EMPTY_FILM_TITLE ? stored || EMPTY_FILM_TITLE : shown
  }, [title, prompt, controlled])

  useEffect(() => {
    if (!dialogId || compact) {
      setEdition(null)
      return
    }
    let cancelled = false
    if (!controlled) setTitleReady(false)
    api.dialogs
      .get(dialogId)
      .then(({ dialog }) => {
        if (cancelled) return
        setEdition({
          source: dialog.sourceLanguage || 'de',
          target: dialog.targetLanguage || '',
        })
        setPlayState(filmPlayState(dialog))
        try {
          setStates(Object.fromEntries(storyWorkflow(dialog).steps.map((step) => [step.id, step.state])))
        } catch {
          setStates({})
        }
        // Liegt die Folge in einer Serie, führt ein Link zur Serienbibel.
        if (dialog.folderId) {
          void api.ai
            .seriesBible({ dialogId: dialog.id })
            .then(({ series: found }) => {
              if (!cancelled) setSeries(found ? { folderId: found.folderId, name: found.name } : null)
            })
            .catch(() => {})
        }
        if (controlled) return
        const shown = fieldTitle(dialog.title, dialog.filmPrompt || dialog.creationPrompt || prompt)
        setLocalTitle(shown)
        loadedTitleRef.current = (dialog.title ?? '').trim() === EMPTY_FILM_TITLE ? dialog.title : shown
        setTitleReady(true)
      })
      .catch(() => {
        if (cancelled) return
        setEdition(null)
        if (!controlled) setTitleReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [dialogId, controlled, compact, prompt])

  useEffect(() => {
    if (!dialogId || controlled || !titleReady) return
    const resolved = resolvedFilmTitle(localTitle, '')
    if (resolved === loadedTitleRef.current) return
    const timer = window.setTimeout(() => {
      setNavSave('saving')
      void api.dialogs
        .update(dialogId, { title: resolved })
        .then(() => {
          loadedTitleRef.current = resolved
          setNavSave('saved')
        })
        .catch(() => setNavSave('error'))
    }, 1000)
    return () => window.clearTimeout(timer)
  }, [localTitle, dialogId, controlled, titleReady])

  const shownTitle = controlled ? (title ?? '') : localTitle
  const status = saveStatus ?? navSave

  const worldActive = path.startsWith('/library') || path.startsWith('/story')
  const active: Step | null = worldActive
    ? null
    : path.includes('/abnahme')
      ? 'review'
    : path.includes('/ueben')
      ? 'practice'
    : path.includes('/mimik')
      ? 'mimic'
      : path.includes('/figuren')
        ? 'cast'
      : /^\/dialog\/[^/]+\/dialog\/?$/.test(path)
        ? 'dialog'
      : path.includes('/translate')
        ? 'translate'
        : path.includes('/audio') || path.includes('/slideshow')
          ? 'audio'
          : path.endsWith('/board') || path.endsWith('/export') || path.includes('/board/')
            ? 'pictures'
            : 'story'

  const href = (id: Step) => {
    if (!dialogId) return '/create'
    if (id === 'story') {
      if (path.startsWith('/create')) return `${path}${location.search}`
      return `/dialog/${dialogId}`
    }
    if (id === 'dialog') return `/dialog/${dialogId}/dialog`
    if (id === 'cast') return `/dialog/${dialogId}/figuren`
    if (id === 'pictures') return `/dialog/${dialogId}/board`
    if (id === 'mimic') return `/dialog/${dialogId}/mimik`
    if (id === 'translate') return `/dialog/${dialogId}/translate`
    if (id === 'review') return `/dialog/${dialogId}/abnahme`
    if (id === 'practice') return `/dialog/${dialogId}/ueben`
    return `/dialog/${dialogId}/audio`
  }

  // ▶ spielt ab, was schon gebaut ist; der Hinweis sagt, was noch fehlt.
  const playParts: string[] = []
  if (playState && playState.lines > 0) {
    playParts.push(t('chrome.playText'))
    playParts.push(
      playState.spoken > 0
        ? t('chrome.playAudio', { n: String(playState.spoken), m: String(playState.lines) })
        : t('chrome.playNoAudio'),
    )
    playParts.push(playState.pictures > 0 ? t('chrome.playPictures', { n: String(playState.pictures) }) : t('chrome.playNoPictures'))
  }
  const canPlay = Boolean(dialogId) && (playState ? playState.lines > 0 : true)
  const playTitle = !canPlay ? t('chrome.playNothing') : playParts.length ? `${t('chrome.play')}: ${playParts.join(' · ')}` : t('chrome.play')

  const onTitleInput = (value: string) => {
    if (controlled) onTitleChange?.(value)
    else setLocalTitle(value)
  }

  const handleDelete = async () => {
    if (!dialogId) return
    const label = displayFilmTitle(shownTitle || loadedTitleRef.current)
    if (
      !window.confirm(t('chrome.deleteConfirm', { title: label }))
    ) {
      return
    }
    setBusyDelete(true)
    try {
      await api.dialogs.delete(dialogId)
      navigate('/')
    } catch (err) {
      setBusyDelete(false)
      window.alert(err instanceof Error ? err.message : t('chrome.deleteError'))
    }
  }

  const steps: Array<{ id: Step; title: string; icon: StoryPictogramName; state?: WorkflowStepId }> = [
    { id: 'story', title: t('chrome.story'), icon: 'text', state: 'story' },
    { id: 'dialog', title: t('chrome.dialog'), icon: 'dialog', state: 'story' },
    { id: 'cast', title: t('chrome.cast'), icon: 'person' },
    { id: 'pictures', title: t('chrome.pictures'), icon: 'pictures', state: 'pictures' },
    { id: 'mimic', title: t('chrome.mimic'), icon: 'mimic', state: 'mimic' },
    { id: 'translate', title: t('chrome.translate'), icon: 'translate', state: 'translate' },
    { id: 'audio', title: t('chrome.audio'), icon: 'sound', state: 'audio' },
  ]
  const after: Array<{ id: Step; title: string; icon: StoryPictogramName }> = [
    { id: 'review', title: t('chrome.review'), icon: 'check' },
    { id: 'practice', title: 'Üben', icon: 'game' },
  ]
  const guideStep = active ? steps.find((s) => s.id === active) : undefined
  const guideState = guideStep?.state ? states[guideStep.state] : undefined
  const railLink = (step: { id: Step; title: string; icon: StoryPictogramName; state?: WorkflowStepId }) => {
    const isActive = active === step.id
    const state = step.state && dialogId ? states[step.state] : undefined
    return (
      <Link
        key={step.id}
        to={href(step.id)}
        className={`film-rail-step${isActive ? ' is-active' : ''}`}
        data-daron={`tab-${step.id}`}
        title={step.title}
        aria-current={isActive ? 'page' : undefined}
      >
        <StoryPictogram name={step.icon} />
        <span className="film-rail-caption">{step.title}</span>
        {state ? (
          <span className={`film-rail-mark is-${state}`} aria-label={state}>
            {stateMark(state)}
          </span>
        ) : null}
      </Link>
    )
  }

  return (
    <div className="film-project-shell">
      {dialogId && !compact ? (
        <div className="film-project-bar">
          <div className="film-project-title-row">
            <label className="film-project-title">
              <span className="film-project-title-label sr-only">{t('chrome.title')}</span>
              <input
                className="film-title-input"
                value={shownTitle}
                placeholder={t('chrome.untitled')}
                aria-label={t('chrome.filmTitle')}
                onChange={(e) => onTitleInput(e.target.value)}
              />
            </label>
            <FilmSaveStatusText status={status} />
            <FilmVersions dialogId={dialogId} />
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-danger"
              disabled={busyDelete}
              onClick={() => void handleDelete()}
              title={t('common.delete')}
              aria-label={t('chrome.deleteStory')}
            >
              {busyDelete ? '…' : '×'}
            </button>
          {edition ? (
            <div className="film-lang-row">
              <span className="film-lang-chip">{editionLabel(edition.source, edition.target)}</span>
              {dialogId ? (
                <Link className="film-lang-add" to={`/dialog/${dialogId}/translate`}>
                  {t('chrome.editionSoon')}
                </Link>
              ) : null}
              {series ? (
                <Link className="film-lang-chip film-series-link" to={`/serie/${series.folderId}`} title="Gilt für alle Folgen dieser Serie">
                  📖 Serienbibel · {series.name}
                </Link>
              ) : null}
            </div>
          ) : null}
          </div>
          {active ? <TeamGuide tab={active} state={guideState} /> : null}
        </div>
      ) : null}
      <nav className="film-rail" aria-label={t('dashboard.title')}>
        {steps.map(railLink)}
        <span className="film-rail-gap" />
        {dialogId ? (
          canPlay ? (
            <Link to={`/dialog/${dialogId}/slideshow`} data-daron="abspielen" className="film-rail-step film-nav-play" title={playTitle} aria-label={playTitle}>
              <StoryPictogram name="play" />
              <span className="film-rail-caption">{t('chrome.play')}</span>
            </Link>
          ) : (
            <span className="film-rail-step film-nav-play is-disabled" title={playTitle} aria-disabled="true">
              <StoryPictogram name="play" />
              <span className="film-rail-caption">{t('chrome.play')}</span>
            </span>
          )
        ) : null}
        {after.map(railLink)}
        <Link
          to={dialogId ? `/library?dialog=${dialogId}` : '/library'}
          className={`film-rail-step film-nav-library${worldActive ? ' is-active' : ''}`}
          title={t('chrome.library')}
          aria-current={worldActive ? 'page' : undefined}
        >
          <StoryPictogram name="world" />
          <span className="film-rail-caption">{t('chrome.catalog')}</span>
        </Link>
      </nav>
    </div>
  )
}
