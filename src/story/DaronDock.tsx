import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import {
  DARON_COST_RAPPEN,
  filmTabFromPath,
  filmTabPath,
  teamMember,
  TAB_MEMBER,
  type DaronMessage,
  type FilmTab,
} from '../../shared/film-team'
import { openTeamIntro } from './teamIntroState'

type Shown = DaronMessage & { open?: FilmTab }

const TAB_LABEL: Record<FilmTab, string> = {
  story: 'Geschichte',
  dialog: 'Dialog',
  cast: 'Figuren',
  pictures: 'Bilder',
  mimic: 'Mimik',
  translate: 'Übersetzung',
  audio: 'Audio',
  review: 'Abnahme',
  practice: 'Üben',
}

/** Nicht über dem Abspielen, nicht auf geteilten oder öffentlichen Seiten. */
function hiddenOn(path: string): boolean {
  return /\/slideshow\b/.test(path) || /^\/(share|explore|login|sso)\b/.test(path) || /\/druck\b/.test(path)
}

/** Daron: klein unten rechts, ein Klick öffnet den Chat. */
export function DaronDock() {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [messages, setMessages] = useState<Shown[]>([])
  const listRef = useRef<HTMLDivElement | null>(null)
  const daron = teamMember('daron')
  const { dialogId, tab } = filmTabFromPath(location.pathname)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, open])

  if (!user || user.role === 'student' || window.self !== window.top || hiddenOn(location.pathname)) return null

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    const next: Shown[] = [...messages, { from: 'me', text: q }]
    setMessages(next)
    setText('')
    setBusy(true)
    try {
      const answer = await api.ai.daron({
        dialogId,
        tab,
        messages: next.map(({ from, text: t }) => ({ from, text: t })),
      })
      setMessages([...next, { from: 'daron', text: answer.antwort, open: answer.oeffnen }])
    } catch (err) {
      setMessages([
        ...next,
        { from: 'daron', text: err instanceof Error ? `Das hat nicht geklappt: ${err.message}` : 'Das hat nicht geklappt.' },
      ])
    } finally {
      setBusy(false)
    }
  }

  const helper = tab ? teamMember(TAB_MEMBER[tab]) : null

  return (
    <div className={`daron-dock${open ? ' is-open' : ''}`}>
      {open ? (
        <div className="daron-panel" role="dialog" aria-label="Chat mit Daron">
          <div className="daron-head">
            <img src={daron.avatar} alt="" />
            <div>
              <strong>Daron</strong>
              <span>Produktion</span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)} aria-label="Chat schliessen">
              ×
            </button>
          </div>
          <div className="daron-list" ref={listRef}>
            <div className="daron-msg is-daron">
              {dialogId
                ? `Hallo! Frag mich, was als Nächstes kommt oder wie etwas geht.${helper ? ` In diesem Tab hilft dir ${helper.name} (${helper.role}).` : ''}`
                : 'Hallo! Frag mich, wie du einen Film anfängst oder wie etwas in Zebla geht.'}
            </div>
            {messages.map((m, i) => (
              <div key={i} className={`daron-msg is-${m.from}`}>
                {m.text}
                {m.open && dialogId ? (
                  <button type="button" className="btn btn-secondary btn-sm daron-open" onClick={() => navigate(filmTabPath(dialogId, m.open!))}>
                    → {TAB_LABEL[m.open]} öffnen
                  </button>
                ) : null}
              </div>
            ))}
            {busy ? <div className="daron-msg is-daron is-busy">…</div> : null}
          </div>
          <div className="daron-quick">
            {dialogId ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void ask('Was kommt als Nächstes?')}>
                Was kommt als Nächstes?
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setOpen(false)
                openTeamIntro()
              }}
            >
              Team vorstellen
            </button>
          </div>
          <form
            className="daron-form"
            onSubmit={(e) => {
              e.preventDefault()
              void ask(text)
            }}
          >
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Frag Daron …" maxLength={1500} disabled={busy} />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>
              Senden
            </button>
          </form>
          <div className="daron-cost">etwa {DARON_COST_RAPPEN} Rappen pro Frage</div>
        </div>
      ) : null}
      <button
        type="button"
        className="daron-button"
        onClick={() => setOpen(!open)}
        title="Daron fragen"
        aria-label={open ? 'Chat mit Daron schliessen' : 'Daron fragen'}
      >
        <img src={daron.avatar} alt="" />
      </button>
    </div>
  )
}
