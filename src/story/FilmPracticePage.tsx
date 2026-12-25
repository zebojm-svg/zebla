import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import type { Dialog } from '../types'
import { FilmProjectNav } from './FilmProjectNav'
import { PracticeRound } from './PracticeRound'
import { figureTemplateUrl } from '../../shared/film-figure-card'
import { filmSlides } from '../../shared/film-slides'
import { isFilmStoryboard } from '../../shared/film-storyboard'

/** Tab «Üben» einer eigenen Geschichte: Spiele aus den Zeilen, dem Ton und den Bildern. */
export function FilmPracticePage() {
  const { id } = useParams<{ id: string }>()
  const { t } = useI18n()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!id) return
    api.dialogs
      .get(id)
      .then(({ dialog: d }) => setDialog(d))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
  }, [id, t])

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
          storeKey={dialog.id}
          dialog={dialog}
          pictureFor={(lineId) => pictureOf.get(lineId) ?? ''}
          faceFor={(name) => figureTemplateUrl(dialog, name)}
        />
      </section>
    </div>
  )
}

/** Üben über einen Freigabe-Link: ohne Anmeldung, nur mit Zeilen und Ton. */
export function SharedPracticePage() {
  const { token } = useParams<{ token: string }>()
  const { t } = useI18n()
  const [dialog, setDialog] = useState<Pick<Dialog, 'title' | 'sourceLanguage' | 'targetLanguage' | 'sections'> | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    if (!token) return
    api.shared
      .get(token)
      .then(({ dialog: d }) => setDialog(d))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
  }, [token, t])
  if (error) return <div className="page"><p className="alert alert-error">{error}</p></div>
  if (!dialog || !token) return <div className="page"><p className="muted">{t('common.loading')}</p></div>
  return (
    <div className="page practice-shared">
      <div className="page-header">
        <h1>Üben: {dialog.title}</h1>
        <Link className="btn btn-secondary btn-sm" to={`/share/${token}/slideshow`}>
          ▶ Film anschauen
        </Link>
      </div>
      <section className="panel practice">
        <PracticeRound storeKey={`share-${token}`} dialog={dialog} />
      </section>
    </div>
  )
}
