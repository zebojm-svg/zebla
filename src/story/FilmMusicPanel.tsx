import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { isFilmStoryboard, type FilmStoryboard } from '../../shared/film-storyboard'
import { moodForScene } from '../../shared/film-scene-foley'
import { MUSIC_PIECES, musicMoodLabel } from '../../shared/sound-library'
import { timesPrice } from '../../shared/price-table'
import { formatCostAbout } from '../lib/costEstimates'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { sceneMusicBlob } from './libraryAudio'

type Props = {
  dialog: Dialog
  onUpdated: (dialog: Dialog) => void
}

type Scene = FilmStoryboard['scenes'][number]

/** Hintergrundmusik pro Szene: Stimmung wählen, anhören, eigenes Stück machen lassen. */
export function FilmMusicPanel({ dialog, onUpdated }: Props) {
  const { t } = useI18n()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [wishes, setWishes] = useState<Record<string, string>>({})
  const [playing, setPlaying] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef('')
  const { pending, confirm, close } = useCostConfirm()

  const stopPlay = () => {
    audioRef.current?.pause()
    audioRef.current = null
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = ''
    setPlaying('')
  }

  useEffect(() => () => stopPlay(), [])

  const board = isFilmStoryboard(dialog.filmStoryboard) ? (dialog.filmStoryboard as FilmStoryboard) : null
  const scenes: Scene[] = board?.scenes ?? []

  if (scenes.length === 0) {
    return <p className="muted">{t('music.noScenes')}</p>
  }

  const listen = async (scene: Scene) => {
    if (playing === scene.id) {
      stopPlay()
      return
    }
    stopPlay()
    setError('')
    setPlaying(scene.id)
    const blob = await sceneMusicBlob(dialog.id, scene)
    if (!blob) {
      setPlaying('')
      setError(t('music.missing'))
      return
    }
    const url = URL.createObjectURL(blob)
    urlRef.current = url
    const audio = new Audio(url)
    audio.volume = 0.6
    audio.onended = () => stopPlay()
    audioRef.current = audio
    audio.play().catch(() => stopPlay())
  }

  const pick = async (scene: Scene, mood: string) => {
    setBusy(scene.id)
    setError('')
    try {
      const { dialog: next } = await api.ai.sceneMusicMood(dialog.id, scene.id, mood)
      onUpdated(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const makeOne = async (scene: Scene, current: Dialog): Promise<Dialog> => {
    const { dialog: next } = await api.ai.sceneMusicMake(current.id, scene.id, wishes[scene.id] ?? '')
    return next
  }

  const make = async (list: Scene[]) => {
    if (list.length === 0) return
    const cost = formatCostAbout(timesPrice(list.length, 'musicOwn'), t)
    const ok = await confirm({
      title: t('music.makeTitle'),
      description: t('music.makeCost', { n: list.length }),
      items: [{ label: t('music.makeTitle'), amount: cost }],
      totalHint: cost,
    })
    if (!ok) return
    stopPlay()
    setError('')
    let current = dialog
    try {
      for (const scene of list) {
        setBusy(scene.id)
        current = await makeOne(scene, current)
        onUpdated(current)
        setWishes((old) => ({ ...old, [scene.id]: '' }))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('music.makeFail'))
    } finally {
      setBusy('')
    }
  }

  const drop = async (scene: Scene) => {
    stopPlay()
    setBusy(scene.id)
    setError('')
    try {
      const { dialog: next } = await api.ai.sceneMusicDrop(dialog.id, scene.id)
      onUpdated(next)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const withoutOwn = scenes.filter((scene) => !scene.musicOwnAt)
  const autoLabel = (scene: Scene) =>
    t('music.auto', { mood: musicMoodLabel(moodForScene({ ...scene, musicMood: undefined, musicPicked: undefined } as Scene)) })

  return (
    <div className="film-music">
      <p className="muted film-dialog-hint">{t('music.hint')}</p>
      {error ? <p className="alert alert-error">{error}</p> : null}
      <ul className="film-music-list">
        {scenes.map((scene, i) => {
          const own = Boolean(scene.musicOwnAt)
          const working = busy === scene.id
          return (
            <li key={scene.id} className="film-music-scene">
              <div className="film-music-head">
                <strong>
                  {t('dialog.scene', { n: i + 1 })} · {scene.title}
                </strong>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={Boolean(busy)}
                  onClick={() => void listen(scene)}
                >
                  {playing === scene.id ? `■ ${t('dialog.stop')}` : `▶ ${t('music.listen')}`}
                </button>
              </div>
              {own ? (
                <p className="film-music-own">
                  ✓ {t('music.ownDone')}
                  {scene.musicOwnWish ? ` · «${scene.musicOwnWish}»` : ''}
                </p>
              ) : (
                <label className="film-music-mood">
                  {t('music.mood')}{' '}
                  <select
                    value={scene.musicPicked ? moodForScene(scene) : ''}
                    disabled={Boolean(busy)}
                    onChange={(event) => void pick(scene, event.target.value)}
                  >
                    <option value="">{autoLabel(scene)}</option>
                    {MUSIC_PIECES.map((piece) => (
                      <option key={piece.id} value={piece.id}>
                        {piece.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="button-row film-music-make">
                <input
                  type="text"
                  value={wishes[scene.id] ?? ''}
                  disabled={Boolean(busy)}
                  placeholder={t('music.wish')}
                  onChange={(event) => setWishes((old) => ({ ...old, [scene.id]: event.target.value }))}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={Boolean(busy)}
                  onClick={() => void make([scene])}
                >
                  {working ? t('music.making') : own ? t('music.again') : t('music.makeOne')}
                </button>
                {own ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={Boolean(busy)}
                    onClick={() => void drop(scene)}
                  >
                    {t('music.useLibrary')}
                  </button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
      {withoutOwn.length > 1 ? (
        <div className="button-row">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={Boolean(busy)}
            onClick={() => void make(withoutOwn)}
          >
            {t('music.makeAll', { n: withoutOwn.length })} ·{' '}
            {formatCostAbout(timesPrice(withoutOwn.length, 'musicOwn'), t)}
          </button>
        </div>
      ) : null}
      {pending ? (
        <CostConfirmDialog estimate={pending.estimate} onConfirm={() => close(true)} onCancel={() => close(false)} />
      ) : null}
    </div>
  )
}
