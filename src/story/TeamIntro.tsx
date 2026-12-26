import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n/I18nContext'
import { TEAM, TEAM_SLIDES, teamIntro, teamMember, teamRole, type TeamMemberId, type TeamVoices } from '../../shared/film-team'
import { TEAM_LANG_NAMES, TEAM_LANGS, teamText, type TeamTextKey } from '../../shared/film-team-texts'
import { markTeamIntroSeen, onTeamIntroOpen, setTeamLang, teamIntroSeen, teamLangFor } from './teamIntroState'
import { playTeamClip, setTeamSoundOn, speakAsMember, stopTeamSpeech, teamSoundOn, teamVoices } from './teamSpeech'

/**
 * Die Vorstellung des Produktionsteams: Daron begrüsst, jede Figur sagt, was sie macht,
 * und am Schluss wählt die Lehrperson, womit sie anfängt.
 * Erscheint einmal auf der Startseite, danach über Daron wieder aufrufbar.
 * Gesprochen: mit den Aufnahmen der Sprache, sonst mit der Browserstimme.
 */
export function TeamIntro() {
  const { user } = useAuth()
  const { lang: uiLang } = useI18n()
  const location = useLocation()
  const navigate = useNavigate()
  const [manual, setManual] = useState(false)
  const [closed, setClosed] = useState(false)
  const [index, setIndex] = useState(0)
  const [lang, setLang] = useState(() => teamLangFor(uiLang))
  const [sound, setSound] = useState(teamSoundOn)
  const [voices, setVoices] = useState<TeamVoices>({})
  const [seriesName, setSeriesName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canSee = Boolean(user) && user?.role !== 'student' && window.self === window.top
  const tx = (key: TeamTextKey) => teamText(lang, key)

  useEffect(
    () =>
      onTeamIntroOpen(() => {
        setIndex(0)
        setSeriesName(null)
        setError('')
        setManual(true)
      }),
    [],
  )

  // Einmal von selbst auf der Startseite, sonst nur auf Wunsch.
  const open = canSee && (manual || (!closed && location.pathname === '/' && !teamIntroSeen()))

  useEffect(() => {
    if (open) void teamVoices().then(setVoices)
  }, [open])

  const slideKey = TEAM_SLIDES[index] ?? 'outro'
  const speaker: TeamMemberId = slideKey === 'outro' ? 'daron' : slideKey
  const text = slideKey === 'outro' ? tx('intro.outro') : teamIntro(slideKey, lang)

  const speak = () => {
    const clip = voices[lang]?.[slideKey]
    if (clip) {
      void playTeamClip(clip).then((ok) => {
        if (!ok) speakAsMember(text, lang, speaker)
      })
    } else speakAsMember(text, lang, speaker)
  }

  // Jede Folie spricht von selbst, solange der Ton an ist.
  useEffect(() => {
    if (!open || !sound) return
    const clip = voices[lang]?.[slideKey]
    if (clip) {
      void playTeamClip(clip).then((ok) => {
        if (!ok) speakAsMember(text, lang, speaker)
      })
    } else speakAsMember(text, lang, speaker)
    return () => stopTeamSpeech()
  }, [open, sound, slideKey, lang, voices, text, speaker])

  if (!open) return null

  const member = teamMember(speaker)
  const last = index === TEAM_SLIDES.length - 1

  const close = () => {
    stopTeamSpeech()
    markTeamIntroSeen()
    setManual(false)
    setClosed(true)
  }
  const go = (path: string) => {
    close()
    navigate(path)
  }
  const startSeries = async () => {
    const name = (seriesName ?? '').trim()
    if (!name) return
    setBusy(true)
    setError('')
    try {
      const { folder } = await api.folders.create(name)
      go(`/serie/${folder.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : tx('ui.seriesError'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="team-intro-backdrop" role="dialog" aria-modal="true" aria-label={tx('ui.teamLabel')}>
      <div className="team-intro" dir={['ar', 'fa'].includes(lang) ? 'rtl' : 'ltr'}>
        <div className="team-intro-top">
          <div className="team-intro-faces" aria-hidden>
            {TEAM.map((m, i) => (
              <img
                key={m.id}
                src={m.avatar}
                alt=""
                className={`team-intro-face${m.id === speaker ? ' is-active' : ''}${i < index ? ' is-met' : ''}`}
              />
            ))}
          </div>
          <div className="team-intro-settings">
            <select
              value={lang}
              aria-label={tx('ui.language')}
              onChange={(e) => {
                setLang(e.target.value)
                setTeamLang(e.target.value, uiLang)
              }}
            >
              {TEAM_LANGS.map((code) => (
                <option key={code} value={code}>
                  {TEAM_LANG_NAMES[code]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-pressed={sound}
              title={tx('ui.sound')}
              onClick={() => {
                setSound(!sound)
                setTeamSoundOn(!sound)
              }}
            >
              {sound ? '🔊' : '🔇'}
            </button>
          </div>
        </div>
        <div className="team-intro-main">
          <button type="button" className="team-intro-avatar-btn" onClick={speak} title={tx('ui.sound')}>
            <img className="team-intro-avatar" src={member.avatar} alt={member.name} />
          </button>
          <div className="team-intro-bubble">
            <div className="team-intro-name">
              {member.name} <span>· {teamRole(member.id, lang)}</span>
            </div>
            <p>{text}</p>
          </div>
        </div>
        {last ? (
          seriesName !== null ? (
            <div className="team-intro-series">
              <label>
                {tx('ui.seriesAsk')}
                <input
                  autoFocus
                  value={seriesName}
                  maxLength={80}
                  onChange={(e) => setSeriesName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void startSeries()
                  }}
                  placeholder={tx('ui.seriesPlaceholder')}
                />
              </label>
              <div className="team-intro-buttons">
                <button type="button" className="btn btn-ghost" onClick={() => setSeriesName(null)} disabled={busy}>
                  {tx('ui.back')}
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void startSeries()} disabled={busy || !seriesName.trim()}>
                  {busy ? '…' : tx('ui.seriesStart')}
                </button>
              </div>
              {error ? <p className="team-intro-error">{error}</p> : null}
            </div>
          ) : (
            <div className="team-intro-choices">
              <button type="button" className="team-intro-choice" onClick={() => go('/create')}>
                <strong>{tx('ui.choiceIdea')}</strong>
                <span>{tx('ui.choiceIdeaSub')}</span>
              </button>
              <button type="button" className="team-intro-choice" onClick={() => go('/create?mode=script')}>
                <strong>{tx('ui.choiceScript')}</strong>
                <span>{tx('ui.choiceScriptSub')}</span>
              </button>
              <button type="button" className="team-intro-choice" onClick={() => setSeriesName('')}>
                <strong>{tx('ui.choiceSeries')}</strong>
                <span>{tx('ui.choiceSeriesSub')}</span>
              </button>
              <button type="button" className="team-intro-choice is-quiet" onClick={close}>
                <strong>{tx('ui.choiceLook')}</strong>
                <span>{tx('ui.choiceLookSub')}</span>
              </button>
            </div>
          )
        ) : (
          <div className="team-intro-buttons">
            <button type="button" className="btn btn-ghost" onClick={close}>
              {tx('ui.skip')}
            </button>
            <span className="team-intro-count">
              {index + 1} / {TEAM_SLIDES.length}
            </span>
            {index > 0 ? (
              <button type="button" className="btn btn-secondary" onClick={() => setIndex(index - 1)}>
                {tx('ui.back')}
              </button>
            ) : null}
            <button type="button" className="btn btn-primary" autoFocus onClick={() => setIndex(index + 1)}>
              {tx('ui.next')}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
