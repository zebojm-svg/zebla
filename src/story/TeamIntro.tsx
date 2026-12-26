import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { TEAM, TEAM_OUTRO, teamMember } from '../../shared/film-team'
import { markTeamIntroSeen, onTeamIntroOpen, teamIntroSeen } from './teamIntroState'

/**
 * Die Vorstellung des Produktionsteams: Daron begrüsst, jede Figur sagt, was sie macht,
 * und am Schluss wählt die Lehrperson, womit sie anfängt.
 * Erscheint einmal auf der Startseite, danach über Daron wieder aufrufbar.
 */
export function TeamIntro() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [manual, setManual] = useState(false)
  const [closed, setClosed] = useState(false)
  const [index, setIndex] = useState(0)
  const [seriesName, setSeriesName] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canSee = Boolean(user) && user?.role !== 'student' && window.self === window.top

  useEffect(() => onTeamIntroOpen(() => {
    setIndex(0)
    setSeriesName(null)
    setError('')
    setManual(true)
  }), [])

  // Einmal von selbst auf der Startseite, sonst nur auf Wunsch.
  const open = manual || (!closed && location.pathname === '/' && !teamIntroSeen())

  if (!open || !canSee) return null

  const slides = [...TEAM.map((m) => ({ member: m, text: m.intro })), { member: teamMember('daron'), text: TEAM_OUTRO }]
  const last = index === slides.length - 1
  const slide = slides[index]

  const close = () => {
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
      setError(err instanceof Error ? err.message : 'Der Ordner konnte nicht angelegt werden.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="team-intro-backdrop" role="dialog" aria-modal="true" aria-label="Das Produktionsteam">
      <div className="team-intro">
        <div className="team-intro-faces" aria-hidden>
          {TEAM.map((m, i) => (
            <img
              key={m.id}
              src={m.avatar}
              alt=""
              className={`team-intro-face${m.id === slide.member.id ? ' is-active' : ''}${i < index ? ' is-met' : ''}`}
            />
          ))}
        </div>
        <div className="team-intro-main">
          <img className="team-intro-avatar" src={slide.member.avatar} alt={slide.member.name} />
          <div className="team-intro-bubble">
            <div className="team-intro-name">
              {slide.member.name} <span>· {slide.member.role}</span>
            </div>
            <p>{slide.text}</p>
          </div>
        </div>
        {last ? (
          seriesName !== null ? (
            <div className="team-intro-series">
              <label>
                Wie heisst die Serie?
                <input
                  autoFocus
                  value={seriesName}
                  maxLength={80}
                  onChange={(e) => setSeriesName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void startSeries()
                  }}
                  placeholder="z. B. Raum 14"
                />
              </label>
              <div className="team-intro-buttons">
                <button type="button" className="btn btn-ghost" onClick={() => setSeriesName(null)} disabled={busy}>
                  Zurück
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void startSeries()} disabled={busy || !seriesName.trim()}>
                  {busy ? '…' : 'Serie anlegen und mit Sara beginnen'}
                </button>
              </div>
              {error ? <p className="team-intro-error">{error}</p> : null}
            </div>
          ) : (
            <div className="team-intro-choices">
              <button type="button" className="team-intro-choice" onClick={() => go('/create')}>
                <strong>Neuer Film aus einer Idee</strong>
                <span>Lina macht aus ein paar Sätzen Szenen und Dialog.</span>
              </button>
              <button type="button" className="team-intro-choice" onClick={() => go('/create?mode=script')}>
                <strong>Ich habe schon ein Drehbuch</strong>
                <span>Du fügst es ein, Lina teilt es in Szenen und Zeilen.</span>
              </button>
              <button type="button" className="team-intro-choice" onClick={() => setSeriesName('')}>
                <strong>Neue Serie beginnen</strong>
                <span>Sara schreibt mit dir die Serienbibel, dann kommen die Folgen.</span>
              </button>
              <button type="button" className="team-intro-choice is-quiet" onClick={close}>
                <strong>Erst umschauen</strong>
                <span>Daron bleibt unten rechts, wenn du Fragen hast.</span>
              </button>
            </div>
          )
        ) : (
          <div className="team-intro-buttons">
            <button type="button" className="btn btn-ghost" onClick={close}>
              Überspringen
            </button>
            <span className="team-intro-count">
              {index + 1} / {slides.length}
            </span>
            {index > 0 ? (
              <button type="button" className="btn btn-secondary" onClick={() => setIndex(index - 1)}>
                Zurück
              </button>
            ) : null}
            <button type="button" className="btn btn-primary" autoFocus onClick={() => setIndex(index + 1)}>
              Weiter
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
