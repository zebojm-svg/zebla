import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../i18n/I18nContext'
import { teamText } from '../../shared/film-team-texts'
import { setTeamSoundOn, speakAsMember, stopTeamSpeech, teamSoundOn } from './teamSpeech'
import {
  DARON_COST_RAPPEN,
  filmTabFromPath,
  filmTabPath,
  teamMember,
  TAB_MEMBER,
  teamRole,
  type DaronAuftrag,
  type DaronMessage,
  type FilmTab,
} from '../../shared/film-team'
import { putDaronOrder } from './daronOrders'
import { DaronProduction } from './DaronProduction'
import { prodRunning } from './daronProdRun'
import { openTeamIntro, teamLangFor } from './teamIntroState'
import { logProtokoll } from '../lib/protokoll'

type Shown = DaronMessage & { open?: FilmTab; auftrag?: DaronAuftrag; erledigt?: boolean }

/** In welchem Tab ein Auftrag ausgeführt wird. Hinweise und Prüfen gehen an den Bild-Editor. */
function orderTab(auftrag: DaronAuftrag, current: FilmTab | undefined): FilmTab {
  if (auftrag.art === 'nahaufnahmen') return 'mimic'
  if (auftrag.art === 'hinweis') {
    if (auftrag.an === 'noah') return 'audio'
    if (auftrag.an === 'lina') return current === 'translate' ? 'translate' : 'dialog'
    if (auftrag.an === 'maya') return 'translate'
    return current === 'pictures' ? 'pictures' : 'mimic'
  }
  const editor: FilmTab[] = ['dialog', 'translate', 'pictures', 'mimic', 'audio']
  return current && editor.includes(current) ? current : 'dialog'
}

const CHAT_KEY = 'zebla.daron.chat'

function readChat(): Shown[] {
  try {
    const list = JSON.parse(window.sessionStorage.getItem(CHAT_KEY) ?? '[]') as Shown[]
    return Array.isArray(list) ? list.filter((m) => m && (m.from === 'me' || m.from === 'daron') && typeof m.text === 'string') : []
  } catch {
    return []
  }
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
  // Der Chat übersteht ein Neuladen der Seite (bis der Tab zu ist).
  const [messages, setMessages] = useState<Shown[]>(readChat)
  const listRef = useRef<HTMLDivElement | null>(null)
  const { lang: uiLang } = useI18n()
  const lang = teamLangFor(uiLang)
  const [voice, setVoice] = useState(teamSoundOn)
  // Die Produktions-Karte: über den Knopf, einen Auftrag von Daron, oder solange Daron arbeitet.
  const [prodOpen, setProdOpen] = useState(false)
  const tx = (key: Parameters<typeof teamText>[1], vars?: Record<string, string>) => teamText(lang, key, vars)
  const daron = teamMember('daron')
  const { dialogId, tab } = filmTabFromPath(location.pathname)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, open])

  const orderLabel = (auftrag: DaronAuftrag): string => {
    if (auftrag.art === 'hinweis') return tx('ui.orderHint', { name: teamMember(auftrag.an).name, n: String(auftrag.bild) })
    if (auftrag.art === 'pruefen') return tx('ui.orderCheck', { from: String(auftrag.von), to: String(auftrag.bis) })
    if (auftrag.art === 'nahaufnahmen') return tx('ui.orderClose')
    if (auftrag.art === 'produktion') return tx('ui.orderProd')
    return tx(auftrag.an ? 'ui.orderLivingOn' : 'ui.orderLivingOff')
  }

  // Ein Klick gibt den Auftrag weiter. Kosten fragt die ausführende Stelle wie sonst auch.
  const runOrder = async (index: number, auftrag: DaronAuftrag) => {
    if (!dialogId) return
    logProtokoll('daron', `Auftrag ausgelöst: ${JSON.stringify(auftrag)}`)
    const markDone = () => setMessages((old) => old.map((m, j) => (j === index ? { ...m, erledigt: true } : m)))
    if (auftrag.art === 'produktion') {
      markDone()
      setProdOpen(true)
      return
    }
    if (auftrag.art === 'lebendig') {
      try {
        await api.dialogs.update(dialogId, { livingOff: !auftrag.an })
        markDone()
        window.location.reload()
      } catch {
        setMessages((old) => [...old, { from: 'daron', text: tx('ui.orderError') }])
      }
      return
    }
    markDone()
    const target = orderTab(auftrag, tab)
    // Gleicher Tab: die Seite holt den Auftrag sofort ab. Sonst holt ihn die neue Seite beim Laden.
    putDaronOrder(dialogId, auftrag, target === tab)
    if (target !== tab) navigate(filmTabPath(dialogId, target))
  }

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-40)))
    } catch {
      // egal
    }
  }, [messages])

  if (!user || user.role === 'student' || window.self !== window.top || hiddenOn(location.pathname)) return null

  const ask = async (question: string) => {
    const q = question.trim()
    if (!q || busy) return
    const next: Shown[] = [...messages, { from: 'me', text: q }]
    setMessages(next)
    setText('')
    setBusy(true)
    logProtokoll('daron', `Frage${dialogId ? ` (Film ${dialogId}, Tab ${tab ?? '–'})` : ''}: ${q}`)
    try {
      const answer = await api.ai.daron({
        dialogId,
        tab,
        lang,
        messages: next.map(({ from, text: t }) => ({ from, text: t })),
      })
      setMessages([...next, { from: 'daron', text: answer.antwort, open: answer.oeffnen, auftrag: answer.auftrag }])
      logProtokoll('daron', `Antwort: ${answer.antwort}${answer.oeffnen ? ` [öffnen: ${answer.oeffnen}]` : ''}${answer.auftrag ? ` [Auftrag: ${JSON.stringify(answer.auftrag)}]` : ''}`)
      if (voice) speakAsMember(answer.antwort, lang, 'daron')
    } catch (err) {
      setMessages([
        ...next,
        { from: 'daron', text: tx('ui.failed', { msg: err instanceof Error ? err.message : '…' }) },
      ])
    } finally {
      setBusy(false)
    }
  }

  const helper = tab ? teamMember(TAB_MEMBER[tab]) : null

  return (
    <div className={`daron-dock${open ? ' is-open' : ''}`} dir={['ar', 'fa'].includes(lang) ? 'rtl' : 'ltr'}>
      {open ? (
        <div className="daron-panel" role="dialog" aria-label={tx('ui.daronChat')}>
          <div className="daron-head">
            <img src={daron.avatar} alt="" />
            <div>
              <strong>Daron</strong>
              <span>{teamRole('daron', lang)}</span>
            </div>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-pressed={voice}
              title={voice ? tx('ui.voiceOn') : tx('ui.voiceOff')}
              onClick={() => {
                setVoice(!voice)
                setTeamSoundOn(!voice)
              }}
            >
              {voice ? '🔊' : '🔇'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                stopTeamSpeech()
                setOpen(false)
              }}
              aria-label={tx('ui.daronClose')}
            >
              ×
            </button>
          </div>
          <div className="daron-list" ref={listRef}>
            <div className="daron-msg is-daron">
              {dialogId
                ? `${tx('ui.helloFilm')}${helper ? ` ${tx('ui.helloHelper', { name: helper.name, role: teamRole(helper.id, lang) })}` : ''}`
                : tx('ui.helloHome')}
            </div>
            {messages.map((m, i) => (
              <div key={i} className={`daron-msg is-${m.from}`}>
                {m.text}
                {m.auftrag && dialogId ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm daron-open"
                    disabled={m.erledigt || busy}
                    onClick={() => void runOrder(i, m.auftrag!)}
                  >
                    {m.erledigt ? tx('ui.orderDone') : orderLabel(m.auftrag)}
                  </button>
                ) : null}
                {m.open && dialogId ? (
                  <button type="button" className="btn btn-secondary btn-sm daron-open" onClick={() => navigate(filmTabPath(dialogId, m.open!))}>
                    {tx('ui.open', { tab: tx(`tab.${m.open}`) })}
                  </button>
                ) : null}
              </div>
            ))}
            {busy ? <div className="daron-msg is-daron is-busy">…</div> : null}
            {dialogId && (prodOpen || prodRunning() === dialogId) ? <DaronProduction dialogId={dialogId} tx={tx} /> : null}
          </div>
          <div className="daron-quick">
            {dialogId ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => void ask(tx('ui.quickNext'))}>
                {tx('ui.quickNext')}
              </button>
            ) : null}
            {dialogId ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProdOpen((v) => !v)}>
                {tx('ui.quickProd')}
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
              {tx('ui.quickTeam')}
            </button>
            {messages.length ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setMessages([])}>
                {tx('ui.clear')}
              </button>
            ) : null}
          </div>
          <form
            className="daron-form"
            onSubmit={(e) => {
              e.preventDefault()
              void ask(text)
            }}
          >
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={tx('ui.placeholder')} maxLength={1500} disabled={busy} />
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !text.trim()}>
              {tx('ui.send')}
            </button>
          </form>
          <div className="daron-cost">{tx('ui.cost', { n: String(DARON_COST_RAPPEN) })}</div>
        </div>
      ) : null}
      <button
        type="button"
        className="daron-button"
        onClick={() => setOpen(!open)}
        title={tx('ui.daronAsk')}
        aria-label={open ? tx('ui.daronClose') : tx('ui.daronAsk')}
      >
        <img src={daron.avatar} alt="" />
      </button>
    </div>
  )
}
