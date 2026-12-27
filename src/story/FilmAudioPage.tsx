import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useFilmUpdates } from './useFilmUpdates'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { FilmProjectNav } from './FilmProjectNav'
import { FilmGuide } from './FilmGuide'
import { FilmCastVoices } from './FilmCastVoices'
import { VoiceAlignButton } from './VoiceAlignButton'
import { FilmMusicPanel } from './FilmMusicPanel'
import { FilmHoerprobe } from './FilmHoerprobe'
import { FilmSpeechRegie } from './FilmSpeechRegie'
import { HelpInfo } from '../components/HelpInfo'
import { missingVoiceTakes, storyWorkflow } from '../../shared/film-workflow'
import { formatCostAbout } from '../lib/costEstimates'
import { useQuietStoryOpen } from './quietStoryOpen'
import type { Dialog } from '../types'
import { FilmSlideStepper } from './FilmSlideStepper'
import { FilmWorkspace } from './FilmWorkspace'
import { normalizeFilmStoryboard } from '../../shared/film-storyboard'

export function FilmAudioPage() {
  const { t } = useI18n()
  const { id } = useParams<{ id: string }>()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  useFilmUpdates(id, (d) => setDialog(d))
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  useQuietStoryOpen(dialog, setDialog, Boolean(dialog))
  const board = useMemo(() => (dialog?.filmStoryboard ? normalizeFilmStoryboard(dialog.filmStoryboard) : null), [dialog])

  useEffect(() => {
    if (!id) return
    api.dialogs
      .get(id)
      .then(({ dialog: d }) => setDialog(d))
      .catch((err) => setError(err instanceof Error ? err.message : t('common.error')))
      .finally(() => setLoading(false))
  }, [id, t])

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

  const guide = storyWorkflow(dialog)
  const takes = missingVoiceTakes(dialog)

  return (
    <div className="page">
      <FilmProjectNav dialogId={dialog.id} title={dialog.title} prompt={dialog.filmPrompt || dialog.creationPrompt || ''} />
      <FilmGuide dialog={dialog} current="audio" />
      <h1 className="sr-only">{t('audio.title')}</h1>
      {error ? <p className="alert alert-error">{shownError(error, t)}</p> : null}
      <FilmWorkspace title={`Werkzeuge · ${t('chrome.audio')}`} stage={<FilmSlideStepper dialog={dialog} board={board} onDialog={setDialog} />}>
      <section className="panel">
        <h2>
          {t('story.voices')} <HelpInfo topic="voices" vars={{ cost: formatCostAbout(guide.next?.rappen ?? 0, t) }} />
        </h2>
        <FilmCastVoices dialog={dialog} onDialogUpdated={setDialog} />
        <VoiceAlignButton dialog={dialog} onDialog={setDialog} />
      </section>
      <section className="panel">
        <h2>{t('speechRegie.title')}</h2>
        <FilmSpeechRegie dialog={dialog} onDialog={setDialog} />
      </section>
      <section className="panel">
        <h2>Hörprobe</h2>
        <FilmHoerprobe dialog={dialog} onDialog={setDialog} />
      </section>
      <section className="panel">
        <h2>{t('music.title')}</h2>
        <FilmMusicPanel dialog={dialog} onUpdated={setDialog} />
      </section>
      <div className="button-row">
        <Link className="btn btn-primary" to={`/dialog/${dialog.id}/slideshow`}>
          {t('audio.playNow')}
        </Link>
      </div>
      {takes > 0 ? (
        <p className="muted">
          {t('guide.voices')} · {formatCostAbout(guide.next?.rappen ?? 0, t)}
        </p>
      ) : null}
      </FilmWorkspace>
    </div>
  )
}
