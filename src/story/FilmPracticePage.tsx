import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import type { Dialog } from '../types'
import { languageLabel } from '../types'
import { FilmProjectNav } from './FilmProjectNav'
import { PracticeRound } from './PracticeRound'
import { figureCardOf, figureSourceKind, figureTemplateUrl } from '../../shared/film-figure-card'
import { filmSlides } from '../../shared/film-slides'
import { isFilmStoryboard } from '../../shared/film-storyboard'

/** Sprachwahl für Üben: dieselbe Folge in einer anderen Zielsprache. Die Wahl steht in der Adresse (?sprache=ru). */
function PracticeLangPick({ langs, value }: { langs: string[]; value: string }) {
  const [params, setParams] = useSearchParams()
  if (langs.length < 2) return null
  return (
    <label className="slideshow-lang-pick practice-lang-pick">
      <span aria-hidden="true">🌍</span>
      <select
        aria-label="Sprache zum Üben"
        value={value.toLowerCase()}
        onChange={(e) => {
          const next = new URLSearchParams(params)
          if (e.target.value === langs[0].toLowerCase()) next.delete('sprache')
          else next.set('sprache', e.target.value)
          setParams(next, { replace: true })
        }}
      >
        {langs.map((code) => (
          <option key={code} value={code.toLowerCase()}>
            {languageLabel(code)}
          </option>
        ))}
      </select>
    </label>
  )
}

/** Fortschritt je Sprache getrennt: die Hauptsprache behält ihren alten Schlüssel. */
function practiceKey(base: string, langs: string[], lang: string): string {
  return !lang || !langs[0] || lang.toLowerCase() === langs[0].toLowerCase() ? base : `${base}:${lang.toLowerCase()}`
}

/** Tab «Üben» einer eigenen Geschichte: Spiele aus den Zeilen, dem Ton und den Bildern. */
export function FilmPracticePage() {
  const { id } = useParams<{ id: string }>()
  const { t } = useI18n()
  const [params] = useSearchParams()
  const sprache = (params.get('sprache') ?? '').trim().toLowerCase()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [langs, setLangs] = useState<string[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    const load = sprache
      ? api.ai.filmSprache(id, sprache).then((r) => {
          setLangs(r.targets)
          return r.dialog
        })
      : api.dialogs.get(id).then(({ dialog: d }) => {
          setLangs([d.targetLanguage, ...(d.fassungen ?? [])])
          return d
        })
    load
      .then((d) => {
        setError('')
        setDialog(d)
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
  }, [id, sprache, t])

  const pictureOf = useMemo(() => {
    const map = new Map<string, string>()
    if (dialog && isFilmStoryboard(dialog.filmStoryboard)) {
      for (const slide of filmSlides(dialog, dialog.filmStoryboard)) for (const lineId of slide.lineIds) map.set(lineId, slide.url)
    }
    return map
  }, [dialog])

  if (error) return <div className="page"><p className="alert alert-error">{error}</p></div>
  if (!dialog) return <div className="page"><p className="muted">{t('common.loading')}</p></div>

  return (
    <div className="page">
      <FilmProjectNav dialogId={dialog.id} title={dialog.title} prompt={dialog.filmPrompt || dialog.creationPrompt || ''} />
      <div className="page-header">
        <h1>Üben</h1>
        <PracticeLangPick langs={langs} value={dialog.targetLanguage} />
      </div>
      <section className="panel practice">
        <p className="muted">
          Kurze Runden aus dieser Folge: <strong>Wer hat's gesagt?</strong>, <strong>Satzpuzzle</strong> und{' '}
          <strong>Welches Wort fehlt?</strong>. Was noch nicht sitzt, kommt öfter dran. Der Fortschritt bleibt in diesem Browser.
          {dialog.shareToken ? (
            <>
              {' '}
              Schülerinnen und Schüler üben über den Freigabe-Link:{' '}
              <Link to={`/share/${dialog.shareToken}/ueben`}>Üben-Link öffnen</Link>.
            </>
          ) : null}
        </p>
        <PracticeRound
          key={practiceKey(dialog.id, langs, dialog.targetLanguage)}
          storeKey={practiceKey(dialog.id, langs, dialog.targetLanguage)}
          dialog={dialog}
          pictureFor={(lineId) => pictureOf.get(lineId) ?? ''}
          faceFor={(name) => figureTemplateUrl(dialog, name)}
          faceIsCard={(name) => figureSourceKind(dialog, name) === 'card'}
          faceShareFor={(name) => figureCardOf(dialog.stageFigureCards, name)?.faceShare}
        />
      </section>
    </div>
  )
}

/** Üben über einen Freigabe-Link: ohne Anmeldung, nur mit Zeilen und Ton. */
export function SharedPracticePage() {
  const { token } = useParams<{ token: string }>()
  const { t } = useI18n()
  const [params] = useSearchParams()
  const sprache = (params.get('sprache') ?? '').trim().toLowerCase()
  const [dialog, setDialog] = useState<Pick<Dialog, 'title' | 'sourceLanguage' | 'targetLanguage' | 'sections'> | null>(null)
  const [langs, setLangs] = useState<string[]>([])
  const [error, setError] = useState('')
  useEffect(() => {
    if (!token) return
    api.shared
      .get(token, sprache)
      .then(({ dialog: d, targets }) => {
        setLangs(targets ?? [d.targetLanguage])
        setDialog(d)
      })
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
  }, [token, sprache, t])
  if (error) return <div className="page"><p className="alert alert-error">{error}</p></div>
  if (!dialog || !token) return <div className="page"><p className="muted">{t('common.loading')}</p></div>
  return (
    <div className="page practice-shared">
      <div className="page-header">
        <h1>Üben: {dialog.title}</h1>
        <PracticeLangPick langs={langs} value={dialog.targetLanguage} />
        <Link className="btn btn-secondary btn-sm" to={`/share/${token}/slideshow${sprache ? `?sprache=${sprache}` : ''}`}>
          ▶ Film anschauen
        </Link>
      </div>
      <section className="panel practice">
        <PracticeRound
          key={practiceKey(`share-${token}`, langs, dialog.targetLanguage)}
          storeKey={practiceKey(`share-${token}`, langs, dialog.targetLanguage)}
          dialog={dialog}
        />
      </section>
    </div>
  )
}
