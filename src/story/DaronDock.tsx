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
import { openTeamIntro, teamIntroSeen, teamLangFor } from './teamIntroState'
import { logProtokoll } from '../lib/protokoll'
import { emitFilmUpdate } from './daronProdRun'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import { filmLineNumbers, SLIDE_HINT_RAPPEN, type SlideHintPlan } from '../../shared/film-slides'
import { isDaronSpot, type DaronSpot } from '../../shared/daron-spots'
import { boardOf } from '../../shared/film-workflow'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import type { Dialog } from '../types'
import { daronTipFor, type DaronTip } from './daronTips'
import { onDaronSignal } from './daronSignals'
import { pointAt } from './daronSpot'
import { useFilmUpdates } from './useFilmUpdates'

/** Linas Vorschlag zu einem Text-Auftrag: bleibt im Chat, auch wenn man den Tab wechselt. */
type LinaWork = {
  state: 'working' | 'ready' | 'applying' | 'done' | 'discarded' | 'empty' | 'error'
  antwort?: string
  zeilen?: Array<SlideHintPlan['zeilen'][number] & { n?: number }>
  error?: string
}

type Shown = DaronMessage & { open?: FilmTab; auftrag?: DaronAuftrag; erledigt?: boolean; lina?: LinaWork; zeige?: DaronSpot }

const KNOWN_KEY = 'zebla.daron.known'
const DISMISSED_KEY = 'zebla.daron.tipsOff'

function knownUser(): boolean {
  try {
    return window.localStorage.getItem(KNOWN_KEY) === '1' || teamIntroSeen()
  } catch {
    return true
  }
}

function markKnown(): void {
  try {
    window.localStorage.setItem(KNOWN_KEY, '1')
  } catch {
    /* egal */
  }
}

function readDismissed(): Set<string> {
  try {
    return new Set(JSON.parse(window.sessionStorage.getItem(DISMISSED_KEY) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}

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
    if (!Array.isArray(list)) return []
    return list
      .filter((m) => m && (m.from === 'me' || m.from === 'daron') && typeof m.text === 'string')
      // Nach dem Neuladen läuft nichts mehr: Lina «arbeitet» nicht weiter.
      .map((m) => (m.lina && (m.lina.state === 'working' || m.lina.state === 'applying') ? { ...m, lina: { ...m.lina, state: 'error' as const, error: 'Unterbrochen durch Neuladen. Gib den Auftrag nochmals.' } } : m))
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
  const { dialogId, tab } = filmTabFromPath(location.pathname, location.search)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, open])

  const orderLabel = (auftrag: DaronAuftrag): string => {
    if (auftrag.art === 'hinweis') return tx('ui.orderHint', { name: teamMember(auftrag.an).name, n: String(auftrag.bild) })
    if (auftrag.art === 'pruefen') return tx('ui.orderCheck', { from: String(auftrag.von), to: String(auftrag.bis) })
    if (auftrag.art === 'nahaufnahmen') return tx('ui.orderClose')
    if (auftrag.art === 'produktion') return tx('ui.orderProd')
    if (auftrag.art === 'text') return `${tx('ui.orderText', { n: auftrag.zeilen.join(', ') })} · ca. ${Math.round(SLIDE_HINT_RAPPEN)} Rp.`
    if (auftrag.art === 'blickwinkel') return tx('ui.orderViews')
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
    if (auftrag.art === 'text') {
      markDone()
      void runTextOrder(index, auftrag)
      return
    }
    if (auftrag.art === 'blickwinkel') {
      markDone()
      putDaronOrder(dialogId, auftrag, tab === 'pictures')
      if (tab !== 'pictures') navigate(filmTabPath(dialogId, 'pictures'))
      return
    }
    markDone()
    const target = orderTab(auftrag, tab)
    // Gleicher Tab: die Seite holt den Auftrag sofort ab. Sonst holt ihn die neue Seite beim Laden.
    putDaronOrder(dialogId, auftrag, target === tab)
    if (target !== tab) navigate(filmTabPath(dialogId, target))
  }

  const setLina = (index: number, lina: LinaWork) =>
    setMessages((old) => old.map((m, j) => (j === index ? { ...m, lina } : m)))

  // Lina schreibt die Zeilen neu. Läuft hier im Chat: Tabwechsel verliert nichts.
  const runTextOrder = async (index: number, auftrag: Extract<DaronAuftrag, { art: 'text' }>) => {
    if (!dialogId) return
    setLina(index, { state: 'working' })
    try {
      const { dialog } = await api.dialogs.get(dialogId)
      const rows = filmLineNumbers(dialog)
      const first = rows.find((row) => row.n === auftrag.zeilen[0])
      if (!first) throw new Error('Diese Zeile gibt es nicht.')
      const note = `${auftrag.text} (betrifft Zeile ${auftrag.zeilen.join(', ')})`
      const { plan } = await api.ai.filmSlideHint(dialogId, '', note, first.line.id)
      const byId = new Map(rows.map((row) => [row.line.id, row.n]))
      const zeilen = (plan.zeilen ?? []).map((z) => ({ ...z, n: byId.get(z.lineId) }))
      logProtokoll('daron', `Lina: ${plan.antwort} [${zeilen.length} Zeilen]`)
      setLina(index, zeilen.length ? { state: 'ready', antwort: plan.antwort, zeilen } : { state: 'empty', antwort: plan.antwort })
    } catch (err) {
      setLina(index, { state: 'error', error: err instanceof Error ? err.message : tx('ui.orderError') })
    }
  }

  const applyText = async (index: number, lina: LinaWork) => {
    if (!dialogId || !lina.zeilen?.length) return
    setLina(index, { ...lina, state: 'applying' })
    try {
      const saved = await api.ai.filmAbnahmeScript(
        dialogId,
        lina.zeilen.map((z) => ({ lineId: z.lineId, story: z.story, target: z.target })),
      )
      emitFilmUpdate(saved.dialog)
      await runAudioEnsurePass({ dialog: saved.dialog, force: true, lineIds: saved.respeakIds, onDialog: (d) => emitFilmUpdate(d) })
      logProtokoll('daron', `Lina übernommen: ${lina.zeilen.map((z) => z.n).join(', ')}`)
      setLina(index, { ...lina, state: 'done' })
    } catch (err) {
      setLina(index, { ...lina, state: 'error', error: err instanceof Error ? err.message : tx('ui.orderError') })
    }
  }

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CHAT_KEY, JSON.stringify(messages.slice(-40)))
    } catch {
      // egal
    }
  }, [messages])

  // --- Daron als Berater: schaut auf den Film und meldet sich von selbst (ohne KI, kostet nichts). ---
  const [film, setFilm] = useState<{ dialog: Dialog; board: FilmStoryboard | null } | null>(null)
  const [retries, setRetries] = useState(0)
  const [dismissed, setDismissed] = useState<Set<string>>(readDismissed)
  const [newcomer, setNewcomer] = useState(() => !knownUser())
  const [idleSec, setIdleSec] = useState(0)
  const lastAction = useRef(0)
  // Erst nach der Anmeldung laden, sonst kommt «nicht angemeldet» zurück und Daron sieht den Film nie.
  const uid = user?.id ?? ''
  useEffect(() => {
    if (!dialogId || !uid) return
    let cancelled = false
    api.dialogs
      .get(dialogId)
      .then(({ dialog }) => {
        if (!cancelled) setFilm({ dialog, board: boardOf(dialog) ?? null })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [dialogId, uid])
  useFilmUpdates(dialogId, (dialog, board) => setFilm({ dialog, board: board ?? boardOf(dialog) ?? null }))
  useEffect(
    () =>
      onDaronSignal((signal) => {
        if (signal.kind === 'verworfen' && signal.dialogId === dialogId) setRetries(signal.count)
      }),
    [dialogId],
  )
  useEffect(() => {
    lastAction.current = Date.now()
    const onClick = () => {
      lastAction.current = Date.now()
      setIdleSec(0)
    }
    document.addEventListener('click', onClick, true)
    const timer = window.setInterval(() => setIdleSec(Math.round((Date.now() - lastAction.current) / 1000)), 15_000)
    return () => {
      document.removeEventListener('click', onClick, true)
      window.clearInterval(timer)
    }
  }, [location.pathname])
  const shownFilm = film && film.dialog.id === dialogId ? film : null
  const tip: DaronTip | null = daronTipFor({
    dialog: shownFilm?.dialog ?? null,
    board: shownFilm?.board ?? null,
    tab,
    idleSec,
    newcomer,
    retries,
    dismissed,
    nextLabel: (label) => label,
  })
  const dropTip = (id: string) => {
    const next = new Set(dismissed)
    next.add(id)
    setDismissed(next)
    try {
      window.sessionStorage.setItem(DISMISSED_KEY, JSON.stringify([...next].slice(-60)))
    } catch {
      /* egal */
    }
    if (id === 'new') {
      markKnown()
      setNewcomer(false)
    }
  }
  const showSpot = async (spot: DaronSpot | undefined, onTab?: FilmTab) => {
    if (!spot) return
    if (onTab && dialogId && onTab !== tab) navigate(filmTabPath(dialogId, onTab))
    await pointAt(spot)
  }
  const followTip = (current: DaronTip) => {
    dropTip(current.id)
    logProtokoll('daron', `Tipp angenommen: ${current.id}`)
    if (current.action === 'intro') {
      openTeamIntro()
      return
    }
    void showSpot(current.spot, current.tab)
  }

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
      const zeige = isDaronSpot(answer.zeige) ? answer.zeige : undefined
      setMessages([...next, { from: 'daron', text: answer.antwort, open: answer.oeffnen, auftrag: answer.auftrag, zeige }])
      if (zeige) void showSpot(zeige, answer.oeffnen)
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
                {m.lina ? (
                  <div className="daron-lina">
                    {m.lina.state === 'working' ? <p className="muted">{tx('ui.linaWorking')}</p> : null}
                    {m.lina.antwort && m.lina.state !== 'working' ? <p>{m.lina.antwort}</p> : null}
                    {m.lina.zeilen?.map((z) => (
                      <div key={z.lineId} className="daron-lina-line">
                        <strong>
                          {z.n ? `Zeile ${z.n} · ` : ''}
                          {z.speaker}
                        </strong>
                        <div className="daron-lina-before">{z.beforeStory}{z.beforeTarget ? ` | ${z.beforeTarget}` : ''}</div>
                        <div className="daron-lina-after">{z.story}{z.target ? ` | ${z.target}` : ''}</div>
                      </div>
                    ))}
                    {m.lina.state === 'empty' ? <p className="muted">{tx('ui.linaNothing')}</p> : null}
                    {m.lina.state === 'ready' ? (
                      <div className="daron-lina-actions">
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => void applyText(i, m.lina!)}>
                          {tx('ui.linaApply')}
                        </button>
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLina(i, { ...m.lina!, state: 'discarded' })}>
                          {tx('ui.linaDiscard')}
                        </button>
                      </div>
                    ) : null}
                    {m.lina.state === 'applying' ? <p className="muted">{tx('ui.linaApplying')}</p> : null}
                    {m.lina.state === 'done' ? <p className="muted">✓ {tx('ui.linaDone')}</p> : null}
                    {m.lina.state === 'discarded' ? <p className="muted">{tx('ui.linaDiscarded')}</p> : null}
                    {m.lina.state === 'error' ? <p className="redo-fix-error">{m.lina.error}</p> : null}
                  </div>
                ) : null}
                {m.zeige ? (
                  <button type="button" className="btn btn-ghost btn-sm daron-open" onClick={() => void showSpot(m.zeige, m.open)}>
                    👉 {tx('tip.show')}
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
      {tip && !open ? (
        <div className="daron-tip" role="status">
          <strong>{tx('tip.title')}</strong>
          <p>{tx(tip.key, tip.vars)}</p>
          <div className="daron-tip-actions">
            {tip.action === 'intro' || tip.spot ? (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => followTip(tip)}>
                {tip.action === 'intro' ? tx('tip.newBtn') : tx('tip.show')}
              </button>
            ) : null}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => dropTip(tip.id)}>
              {tx('tip.later')}
            </button>
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className={`daron-button${tip && !open ? ' has-tip' : ''}`}
        onClick={() => {
          markKnown()
          setOpen(!open)
        }}
        title={tx('ui.daronAsk')}
        aria-label={open ? tx('ui.daronClose') : tx('ui.daronAsk')}
      >
        <img src={daron.avatar} alt="" />
      </button>
    </div>
  )
}
