import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { displayFilmTitle, EMPTY_FILM_TITLE, resolvedFilmTitle } from '../../shared/film-draft'
import { filmStepStatus } from '../../shared/film-step-status'
import { languageName } from '../../shared/types'

type Step = 'dialog' | 'board' | 'sound' | 'play'

function editionLabel(source: string, target: string): string {
  const from = languageName((source || 'de').slice(0, 2))
  const to = target ? languageName(target.slice(0, 2)) : ''
  if (!to || to === from) return from
  return `${from} → ${to}`
}

const STEPS: Array<{ id: Step; num: string; title: string; badge: string }> = [
  { id: 'dialog', num: '1', title: 'Text', badge: 'pro Sprache' },
  { id: 'board', num: '2', title: 'Bilder', badge: 'alle Sprachen' },
  { id: 'sound', num: '3', title: 'Ton', badge: 'pro Sprache' },
  { id: 'play', num: '4', title: 'Abspielen', badge: 'pro Sprache' },
]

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
  onTitleChange?: (value: string) => void
  saveStatus?: FilmSaveStatus
  compact?: boolean
}

export function FilmProjectNav({ dialogId, title, onTitleChange, saveStatus, compact }: Props) {
  const location = useLocation()
  const navigate = useNavigate()
  const path = location.pathname
  const controlled = onTitleChange !== undefined
  const [localTitle, setLocalTitle] = useState(title ?? '')
  const [navSave, setNavSave] = useState<FilmSaveStatus>('idle')
  const [busyDelete, setBusyDelete] = useState(false)
  const [titleReady, setTitleReady] = useState(controlled)
  const [edition, setEdition] = useState<{ source: string; target: string } | null>(null)
  const [stepStatus, setStepStatus] = useState<ReturnType<typeof filmStepStatus> | null>(null)
  const loadedTitleRef = useRef(title ?? '')

  useEffect(() => {
    if (title !== undefined) setLocalTitle(title)
  }, [title])

  useEffect(() => {
    if (!dialogId) {
      setEdition(null)
      setStepStatus(null)
      return
    }
    let cancelled = false
    if (!controlled && !compact) setTitleReady(false)
    api.dialogs
      .get(dialogId)
      .then(({ dialog }) => {
        if (cancelled) return
        setEdition({
          source: dialog.sourceLanguage || 'de',
          target: dialog.targetLanguage || '',
        })
        setStepStatus(filmStepStatus(dialog))
        if (controlled || compact) return
        setLocalTitle(dialog.title === EMPTY_FILM_TITLE ? '' : dialog.title)
        loadedTitleRef.current = dialog.title
        setTitleReady(true)
      })
      .catch(() => {
        if (cancelled) return
        setEdition(null)
        setStepStatus(null)
        if (!controlled && !compact) setTitleReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [dialogId, controlled, compact])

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
  const onBoard = path.endsWith('/board') || path.endsWith('/export')
  const onVoices = onBoard && location.hash === '#stimmen'
  const active: Step | null = worldActive
    ? null
    : path.includes('/slideshow')
      ? 'play'
      : onVoices
        ? 'sound'
        : onBoard
          ? 'board'
          : 'dialog'

  const href = (id: Step) => {
    if (!dialogId) return '/create'
    if (id === 'dialog') {
      if (path.startsWith('/create')) return `${path}${location.search}`
      return `/dialog/${dialogId}`
    }
    if (id === 'board') return `/dialog/${dialogId}/board`
    if (id === 'sound') return `/dialog/${dialogId}/board#stimmen`
    return `/dialog/${dialogId}/slideshow`
  }

  const statusOf = (id: Step) => {
    if (!stepStatus) return '…'
    if (id === 'dialog') return stepStatus.lines
    if (id === 'board') return stepStatus.pictures
    if (id === 'sound') return stepStatus.voices
    return stepStatus.play
  }

  const onTitleInput = (value: string) => {
    if (controlled) onTitleChange?.(value)
    else setLocalTitle(value)
  }

  const handleDelete = async () => {
    if (!dialogId) return
    const label = displayFilmTitle(shownTitle || loadedTitleRef.current)
    if (
      !window.confirm(
        `„${label}“ wirklich löschen? Das kann man nicht rückgängig machen.`,
      )
    ) {
      return
    }
    setBusyDelete(true)
    try {
      await api.dialogs.delete(dialogId)
      navigate('/')
    } catch (err) {
      setBusyDelete(false)
      window.alert(err instanceof Error ? err.message : 'Löschen fehlgeschlagen.')
    }
  }

  return (
    <div className="film-project-shell">
      {dialogId && !compact ? (
        <div className="film-project-bar">
          <div className="film-project-title-row">
            <label className="film-project-title">
              <span className="film-project-title-label">Titel</span>
              <input
                className="film-title-input"
                value={shownTitle}
                placeholder={EMPTY_FILM_TITLE}
                aria-label="Filmtitel"
                onChange={(e) => onTitleInput(e.target.value)}
              />
            </label>
            <FilmSaveStatusText status={status} />
            <button
              type="button"
              className="btn btn-ghost btn-sm btn-danger"
              disabled={busyDelete}
              onClick={() => void handleDelete()}
              title="Löschen"
              aria-label="Geschichte löschen"
            >
              {busyDelete ? '…' : '×'}
            </button>
          </div>
          {edition ? (
            <div className="film-lang-row">
              <span className="film-lang-chip">{editionLabel(edition.source, edition.target)}</span>
              <button type="button" className="film-lang-add" disabled>
                + Sprachfassung – kommt bald
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <nav className="film-step-grid" aria-label="Geschichte">
        {STEPS.map((step) => {
          const isActive = active === step.id
          return (
            <Link
              key={step.id}
              to={href(step.id)}
              className={`film-step${isActive ? ' is-active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
            >
              <span className="film-step-kicker">
                {step.num} {step.title}
              </span>
              <span className="film-step-status">{statusOf(step.id)}</span>
              <span className="film-step-badge">{step.badge}</span>
            </Link>
          )
        })}
      </nav>
      <Link
        to={dialogId ? `/library?dialog=${dialogId}` : '/library'}
        className={`film-step-catalog${worldActive ? ' is-active' : ''}`}
        aria-current={worldActive ? 'page' : undefined}
      >
        Katalog
      </Link>
    </div>
  )
}
