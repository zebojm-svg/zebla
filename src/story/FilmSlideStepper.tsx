import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import { api } from '../api/client'
import type { Dialog, DialogLine } from '../types'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCostAbout } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'
import { PRICE_RAPPEN } from '../../shared/price-table'
import { lineStoryText, lineTargetText } from '../../shared/film-dialog-native'
import { regiePendingOf, regieStepRappen } from '../../shared/film-regie-fix'
import {
  filmLineSlides,
  RANGE_CHECK_RAPPEN,
  SLIDE_HINT_RAPPEN,
  type FilmLineSlide,
  type FilmSlide,
  type SlideHintPlan,
} from '../../shared/film-slides'
import { shotDurationMs } from '../../shared/film-kamera-regie'
import { lineIsThought } from '../../shared/thought'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { PhoneOverlay, SceneZoom } from '../pages/SlideshowPage'
import { PictureZoom, RegiePendingChoice } from './RegiePendingChoice'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import { createPortal } from 'react-dom'
import { useWorkspaceChatSlot } from './workspaceChatSlot'

type Props = {
  dialog: Dialog
  /** Noch keine Bilder: der Editor läuft trotzdem, mit Untertitel und Ton. */
  board: FilmStoryboard | null
  onDialog: (dialog: Dialog) => void
}

const PREFS_KEY = 'zebla-editor-player'
const RATES = [0.75, 0.9, 1, 1.15, 1.3]
const FULL_FRAME = { x: 0, y: 0, w: 1, h: 1 }

type Prefs = { rate: number; target: boolean; native: boolean }

function readPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') as Partial<Prefs>
    return {
      rate: RATES.includes(Number(raw.rate)) ? Number(raw.rate) : 1,
      target: raw.target !== false,
      native: raw.native === true,
    }
  } catch {
    return { rate: 1, target: true, native: false }
  }
}

/** Was «Ja» ungefähr kostet: neu sprechen pro Zeile, Bild malen. */
function planRappen(plan: SlideHintPlan): number {
  const spoken = new Set([...plan.zeilen.map((item) => item.lineId), ...plan.sprechweise.map((item) => item.lineId)])
  const pictures =
    (plan.bild ? regieStepRappen(plan.bild.step) : 0) + (plan.bilder ?? []).reduce((sum, entry) => sum + regieStepRappen(entry.step), 0)
  return spoken.size * PRICE_RAPPEN.voiceEleven + (plan.zeilen.length ? 1 : 0) + pictures
}

function planIsEmpty(plan: SlideHintPlan): boolean {
  return !plan.zeilen.length && !plan.sprechweise.length && !plan.bild && !plan.bilder?.length
}

/** Das Ja: Zeilen speichern, Sprechweise setzen, neu sprechen, Bilder malen. Gibt die Erfolgsmeldung zurück. */
async function applyPlan(
  plan: SlideHintPlan,
  dialog: Dialog,
  onDialog: (dialog: Dialog) => void,
  setBusy: (text: string) => void,
): Promise<string> {
  let current = dialog
  const respeak = new Set<string>()
  if (plan.zeilen.length) {
    setBusy('Speichere die Zeilen …')
    const saved = await api.ai.filmAbnahmeScript(
      dialog.id,
      plan.zeilen.map((entry) => ({
        lineId: entry.lineId,
        story: entry.story,
        target: entry.target,
      })),
    )
    current = saved.dialog
    onDialog(current)
    saved.respeakIds.forEach((id) => respeak.add(id))
  }
  if (plan.sprechweise.length) {
    setBusy('Speichere die Sprechweise …')
    const saved = await api.tts.speechRegieApply(
      dialog.id,
      plan.sprechweise.map((entry) => ({
        lineId: entry.lineId,
        delivery: entry.delivery,
      })),
    )
    current = saved.dialog
    onDialog(current)
    saved.respeakIds.forEach((id) => respeak.add(id))
    plan.sprechweise.forEach((entry) => respeak.add(entry.lineId))
  }
  if (respeak.size) {
    setBusy('Spreche neu und höre nach …')
    await runAudioEnsurePass({
      dialog: current,
      force: true,
      lineIds: [...respeak],
      onDialog,
    })
  }
  const steps = [...(plan.bild ? [plan.bild.step] : []), ...(plan.bilder ?? []).map((entry) => entry.step)]
  for (const [index, step] of steps.entries()) {
    setBusy(`Malt Bild ${index + 1} von ${steps.length} … (etwa eine halbe Minute pro Bild)`)
    const painted = await api.ai.filmRegieFixStep(dialog.id, step)
    onDialog(painted.dialog)
  }
  return steps.length ? 'Erledigt. Neue Bilder stehen beim jeweiligen Bild zum Vergleichen.' : 'Erledigt.'
}

/** Was die Regie vorschlägt, zum Lesen vor dem Ja. */
function PlanView({ plan }: { plan: SlideHintPlan }) {
  return (
    <>
      <p>
        <strong>Die Regie:</strong> {plan.antwort}
      </p>
      {plan.vorlagen?.length ? (
        <div className="slide-stepper-attach">
          <span className="muted">Angeschaut:</span>
          {plan.vorlagen.map((v) => (
            <span key={v.url} className="slide-stepper-chip">
              <img src={v.url} alt="" />
              {v.label}
            </span>
          ))}
        </div>
      ) : null}
      {plan.zeilen.map((entry) => (
        <p key={`z-${entry.lineId}`} className="abnahme-before">
          {entry.speaker}: {entry.beforeTarget || entry.beforeStory} → <strong>{entry.target || entry.story}</strong>
          {entry.story !== entry.beforeStory ? <span className="muted"> ({entry.story})</span> : null}
        </p>
      ))}
      {plan.sprechweise.map((entry) => (
        <p key={`s-${entry.lineId}`} className="abnahme-before">
          {entry.speaker} spricht neu: <strong>{entry.delivery.how}</strong>
          {entry.delivery.cue ? <span className="muted"> («{entry.delivery.cue}»)</span> : null}
        </p>
      ))}
      {plan.bild ? (
        <p className="abnahme-before">
          Bild: <strong>{plan.bild.plan || (plan.bild.step.tool === 'bild_neu' ? 'neu malen' : 'ändern')}</strong>
        </p>
      ) : null}
      {(plan.bilder ?? []).map((entry) => (
        <p key={`b-${entry.n}`} className="abnahme-before slide-stepper-planpic">
          <img src={entry.url} alt="" />
          Bild {entry.n}: <strong>{entry.plan || (entry.step.tool === 'bild_neu' ? 'neu malen' : 'ändern')}</strong>
        </p>
      ))}
    </>
  )
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  return Boolean(el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable))
}

/** Noch keine Aufnahme: der Browser liest vor, in der Zielsprache, sonst auf Deutsch. */
function browserSpeak(text: string, lang: string, rate: number, onEnd: () => void): () => void {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined
  if (!synth || !text.trim()) {
    const timer = window.setTimeout(onEnd, 1800 / rate)
    return () => window.clearTimeout(timer)
  }
  let ended = false
  const finish = () => {
    if (ended) return
    ended = true
    onEnd()
  }
  const utterance = new SpeechSynthesisUtterance(text)
  const code = lang.toLowerCase().slice(0, 2)
  utterance.lang = lang
  const voice = synth.getVoices().find((v) => v.lang.toLowerCase().replace('_', '-').startsWith(code))
  if (voice) utterance.voice = voice
  utterance.rate = rate
  utterance.onend = finish
  utterance.onerror = finish
  synth.cancel()
  synth.speak(utterance)
  // Falls der Browser kein Ende meldet: nach geschätzter Länge weiter.
  const guard = window.setTimeout(finish, Math.min(20_000, 1500 + (text.length * 90) / rate))
  return () => {
    ended = true
    window.clearTimeout(guard)
    synth.cancel()
  }
}

/** Ein eigenes Bild klein machen, bevor es mitgeht: höchstens 1280 Pixel, JPEG. */
async function shrinkFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Dieses Bild lässt sich nicht lesen.'))
      el.src = url
    })
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.85)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Der Film Bild für Bild, wie beim Abspielen: jede Zeile ein Bild mit Kamera und Untertitel,
 * durchnummeriert. Zu jedem Bild ein Hinweis an die Regie; sie sagt konkret, was sie ändern würde,
 * und erst das Ja führt es aus.
 */
export function FilmSlideStepper({ dialog, board, onDialog }: Props) {
  const slides = useMemo(() => filmLineSlides(dialog, board), [dialog, board])
  const pictures = useMemo(() => {
    const seen = new Map<string, number>()
    for (const item of slides) if (item.url && !seen.has(item.url)) seen.set(item.url, item.n)
    return [...seen].map(([url, n]) => ({ url, n }))
  }, [slides])
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [prefs, setPrefs] = useState<Prefs>(readPrefs)
  const count = slides.length
  const at = Math.min(index, Math.max(0, count - 1))
  const cur = slides[at]

  const changePrefs = (patch: Partial<Prefs>) => {
    setPrefs((old) => {
      const next = { ...old, ...patch }
      try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(next))
      } catch {
        /* nur merken, wenn es geht */
      }
      return next
    })
  }
  const goTo = (n: number) => setIndex(Math.max(0, Math.min(count - 1, n)))

  // Tasten: Pfeile blättern, Leertaste spielt oder hält an. Nicht beim Schreiben in ein Feld.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(count - 1, i + 1))
      else if (event.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1))
      else if (event.key === ' ') setPlaying((p) => !p)
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count])

  // Abspielen: die Zeile mit ihrem Ton, dann eine kurze Pause und weiter zum nächsten Bild.
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const rateRef = useRef(prefs.rate)
  useEffect(() => {
    rateRef.current = prefs.rate
    if (audioRef.current) audioRef.current.playbackRate = prefs.rate
  }, [prefs.rate])
  const audioUrl = cur?.line.audioUrl ?? ''
  const targetText = cur ? lineTargetText(cur.line, dialog.targetLanguage, dialog.sourceLanguage) : ''
  const sayText = targetText || (cur ? lineStoryText(cur.line) : '')
  const sayLang = targetText ? dialog.targetLanguage || 'de' : dialog.sourceLanguage || 'de'
  useEffect(() => {
    if (!playing) return
    if (!audioRef.current) audioRef.current = new Audio()
    const audio = audioRef.current
    let stopped = false
    let timer = 0
    const advance = () => {
      if (stopped) return
      if (at >= count - 1) setPlaying(false)
      else setIndex(at + 1)
    }
    let stopSpeech: (() => void) | null = null
    if (!audioUrl) {
      stopSpeech = browserSpeak(sayText, sayLang, rateRef.current, () => {
        timer = window.setTimeout(advance, 650 / rateRef.current)
      })
    } else {
      audio.src = audioUrl
      audio.playbackRate = rateRef.current
      audio.onended = () => {
        timer = window.setTimeout(advance, 650 / rateRef.current)
      }
      audio.onerror = () => {
        timer = window.setTimeout(advance, 600)
      }
      void audio.play().catch(() => {
        timer = window.setTimeout(advance, 800)
      })
    }
    return () => {
      stopped = true
      window.clearTimeout(timer)
      audio.onended = null
      audio.onerror = null
      audio.pause()
      stopSpeech?.()
    }
  }, [playing, at, count, audioUrl, sayText, sayLang])
  useEffect(() => () => audioRef.current?.pause(), [])

  if (!cur) return null

  const stage = <Stage dialog={dialog} item={cur} prefs={prefs} playing={playing} />
  const controls = (
    <div className="slide-stepper-controls">
      <button type="button" className="btn btn-ghost btn-sm" title="Zum Anfang" disabled={at === 0} onClick={() => goTo(0)}>
        ⏮
      </button>
      <button type="button" className="btn btn-ghost btn-sm" title="Zurück (Pfeil links)" disabled={at === 0} onClick={() => goTo(at - 1)}>
        ◀
      </button>
      <button type="button" className="btn btn-primary btn-sm" title="Leertaste" onClick={() => setPlaying((p) => !p)}>
        {playing ? '❚❚ Anhalten' : '▶ Abspielen'}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        title="Weiter (Pfeil rechts)"
        disabled={at >= count - 1}
        onClick={() => goTo(at + 1)}
      >
        ▶
      </button>
      <label className="slide-stepper-goto">
        Bild
        <input
          className="input"
          type="number"
          min={1}
          max={slides[count - 1]?.n ?? count}
          value={cur.n}
          onChange={(event) => {
            const n = Math.floor(Number(event.target.value))
            const found = slides.findIndex((item) => item.n === n)
            if (found >= 0) goTo(found)
          }}
        />
        von {slides[count - 1]?.n ?? count}
      </label>
      <label className="slide-stepper-rate" title="Tempo">
        <select className="input" value={prefs.rate} onChange={(event) => changePrefs({ rate: Number(event.target.value) })}>
          {RATES.map((rate) => (
            <option key={rate} value={rate}>
              {rate === 1 ? 'normal' : rate < 1 ? `langsam ${rate}×` : `schnell ${rate}×`}
            </option>
          ))}
        </select>
      </label>
      <label className="slide-stepper-check">
        <input type="checkbox" checked={prefs.target} onChange={(event) => changePrefs({ target: event.target.checked })} />
        Zielsprache
      </label>
      <label className="slide-stepper-check">
        <input type="checkbox" checked={prefs.native} onChange={(event) => changePrefs({ native: event.target.checked })} />
        Deutsch
      </label>
    </div>
  )

  return (
    <>
      <GroupCard
        key={cur.slide?.key ?? cur.line.id}
        dialog={dialog}
        board={board}
        onDialog={onDialog}
        slides={slides}
        pictures={pictures}
        item={cur}
        stage={stage}
        controls={controls}
        onJump={(n) => {
          const found = slides.findIndex((entry) => entry.n === n)
          if (found >= 0) goTo(found)
        }}
      />
      <InSlot>
        <RangeCheck dialog={dialog} onDialog={onDialog} from={cur.n} last={slides[count - 1]?.n ?? count} />
      </InSlot>
    </>
  )
}

/** Steht die Bühne in einem Arbeitsplatz, kommt die Regie in dessen rechte Spalte. */
function InSlot({ children }: { children: ReactNode }) {
  const slot = useWorkspaceChatSlot()
  return slot ? createPortal(children, slot) : <>{children}</>
}

/** Einen Bereich selbständig prüfen lassen, z. B. Bild 10 bis 25. Die Regie schlägt vor, erst das Ja ändert. */
function RangeCheck({ dialog, onDialog, from, last }: { dialog: Dialog; onDialog: (dialog: Dialog) => void; from: number; last: number }) {
  const { t } = useI18n()
  const [lo, setLo] = useState('')
  const [hi, setHi] = useState('')
  const [note, setNote] = useState('')
  const [plan, setPlan] = useState<SlideHintPlan | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const start = Math.max(1, Math.min(last, Number(lo) || from))
  const end = Math.max(start, Math.min(last, Number(hi) || Math.min(last, start + 14)))

  const check = async () => {
    const ok = await confirmCost({
      title: `Bild ${start} bis ${end} prüfen`,
      description:
        'Die Regie liest das ganze Drehbuch, schaut die Bilder im Bereich an und sucht Fehler in Text, Übersetzung, Ton und Bild. Geändert wird noch nichts.',
      items: [
        {
          label: 'Regie prüft',
          amount: formatCostAbout(RANGE_CHECK_RAPPEN, t),
        },
      ],
      totalHint: formatCostAbout(RANGE_CHECK_RAPPEN, t),
    })
    if (!ok) return
    setBusy(`Die Regie prüft Bild ${start} bis ${end} … (bis eine Minute)`)
    setError('')
    setDone('')
    setPlan(null)
    try {
      const result = await api.ai.filmRangeCheck(dialog.id, start, end, note)
      setPlan(result.plan)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const apply = async () => {
    if (!plan) return
    setError('')
    try {
      setDone(await applyPlan(plan, dialog, onDialog, setBusy))
      setPlan(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="panel slide-stepper-range">
      <h3>Bereich prüfen lassen</h3>
      <div className="slide-stepper-controls">
        <label className="slide-stepper-goto">
          Bild
          <input
            className="input"
            type="number"
            min={1}
            max={last}
            placeholder={String(start)}
            value={lo}
            onChange={(e) => setLo(e.target.value)}
          />
        </label>
        <label className="slide-stepper-goto">
          bis
          <input
            className="input"
            type="number"
            min={1}
            max={last}
            placeholder={String(end)}
            value={hi}
            onChange={(e) => setHi(e.target.value)}
          />
        </label>
        <input
          className="input slide-stepper-range-note"
          value={note}
          placeholder="Worauf achten? (freiwillig, z. B. «Passt das zur Bibel?»)"
          onChange={(e) => setNote(e.target.value)}
        />
        <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => void check()}>
          Prüfen · {formatCostAbout(RANGE_CHECK_RAPPEN, t)}
        </button>
      </div>
      {plan ? (
        <div className="slide-stepper-plan">
          <PlanView plan={plan} />
          <div className="button-row">
            {!planIsEmpty(plan) ? (
              <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => void apply()}>
                Ja, alles so machen · {formatCostAbout(planRappen(plan), t)}
              </button>
            ) : null}
            <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => setPlan(null)}>
              Nein
            </button>
          </div>
        </div>
      ) : null}
      {busy ? <p className="muted">{busy}</p> : null}
      {done ? <p className="alert alert-success">{done}</p> : null}
      {error ? <p className="alert alert-error">{error}</p> : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </section>
  )
}

/** Das Bild wie beim Abspielen: dieselbe Kamera (Ausschnitt, Fahrt, Überblenden), darunter der Untertitel. */
function Stage({ dialog, item, prefs, playing }: { dialog: Dialog; item: FilmLineSlide; prefs: Prefs; playing: boolean }) {
  const [zoom, setZoom] = useState(false)
  const { t } = useI18n()
  const story = lineStoryText(item.line)
  const target = lineTargetText(item.line, dialog.targetLanguage, dialog.sourceLanguage)
  const thought = lineIsThought(item.line)
  // Handy-Einblendung wie beim Abspielen: die Nachrichten dieser Szene bis zu dieser Zeile.
  const phone = (() => {
    if (!item.line.onScreen) return []
    const sec = dialog.sections.find((section) => section.lines.some((line) => line.id === item.line.id))
    if (!sec) return []
    const upTo = sec.lines.slice(0, sec.lines.findIndex((line) => line.id === item.line.id) + 1)
    return upTo.filter((line) => line.onScreen).slice(-4)
  })()
  return (
    <div className="slide-stepper-player">
      <div className="slide-stepper-window">
        {item.url ? (
          <SceneZoom
            url={item.url}
            frame={item.frame ?? FULL_FRAME}
            alt={`Bild ${item.n}`}
            playing={playing}
            motion={playing ? item.motion : undefined}
            durationMs={shotDurationMs(item.line) / prefs.rate}
          />
        ) : (
          <span className="slide-stepper-nopic">Zu dieser Zeile gibt es noch kein Bild.</span>
        )}
        {phone.length ? (
          <PhoneOverlay key={phone[0]?.id} messages={phone} currentId={item.line.id} showTranslation={prefs.native} />
        ) : null}
        <span className="slide-stepper-number">Bild {item.n}</span>
        {item.url ? (
          <button type="button" className="slide-stepper-full" title="Ganzes Bild gross anschauen" onClick={() => setZoom(true)}>
            ⤢
          </button>
        ) : null}
      </div>
      <div className={`slide-stepper-subbar${thought ? ' is-thought' : ''}`}>
        <span className="slide-stepper-who">
          {item.line.onScreen ? '📱 ' : ''}
          {item.line.speaker || t('chrome.narrator')}
          {thought ? ' denkt' : ''}
        </span>
        {prefs.target && target ? <span className="slide-stepper-target">{target}</span> : null}
        {prefs.native && story && story !== target ? <span className="slide-stepper-native">{story}</span> : null}
      </div>
      {zoom && item.url ? <PictureZoom url={item.url} onClose={() => setZoom(false)} /> : null}
    </div>
  )
}

type Attachment = {
  key: string
  label: string
  preview: string
  ref?: string
  upload?: string
}

type CardProps = Props & {
  slides: FilmLineSlide[]
  pictures: Array<{ url: string; n: number }>
  item: FilmLineSlide
  stage: ReactNode
  controls: ReactNode
  onJump: (n: number) => void
}

/** Das Bild mit seinen Zeilen und dem Gespräch mit der Regie. Neues Bild: neues Gespräch. */
function GroupCard({ dialog, board, onDialog, slides, pictures, item, stage, controls, onJump }: CardProps) {
  const { t } = useI18n()
  const [note, setNote] = useState('')
  const [reply, setReply] = useState('')
  const [plan, setPlan] = useState<SlideHintPlan | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const [attach, setAttach] = useState<Attachment[]>([])
  const [picking, setPicking] = useState(false)
  const history = useRef('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()

  const slide: FilmSlide | undefined = item.slide
  const groupLines = slide ? slides.filter((entry) => slide.lineIds.includes(entry.line.id)) : [item]
  const pending = slide && board ? regiePendingOf(dialog, board, slide.target) : null

  const addUpload = async (file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return
    try {
      const data = await shrinkFile(file)
      setAttach((old) =>
        [
          ...old,
          {
            key: `u-${Date.now()}`,
            label: file.name || 'eigenes Bild',
            preview: data,
            upload: data,
          },
        ].slice(-4),
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    }
  }
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = [...event.clipboardData.items].find((entry) => entry.type.startsWith('image/'))?.getAsFile()
    if (!file) return
    event.preventDefault()
    void addUpload(file)
  }

  const ask = async (text: string) => {
    const said = text.trim()
    if (!said) return
    const ok = await confirmCost({
      title: 'Regie fragen',
      description: 'Die Regie schaut das Bild, die Zeilen und deine Vorlagen an und sagt, was sie ändern würde. Geändert wird noch nichts.',
      items: [
        {
          label: 'Regie überlegt',
          amount: formatCostAbout(SLIDE_HINT_RAPPEN, t),
        },
      ],
      totalHint: formatCostAbout(SLIDE_HINT_RAPPEN, t),
    })
    if (!ok) return
    const where = `(Die Person schaut gerade Bild ${item.n}.)`
    history.current = history.current
      ? `${history.current}\nDein Vorschlag war: ${plan?.antwort ?? ''}\nDie Person antwortet ${where}: ${said}`
      : `${where} ${said}`
    setBusy('Die Regie schaut sich das Bild an …')
    setError('')
    setDone('')
    try {
      const result = await api.ai.filmSlideHint(dialog.id, slide?.url ?? '', history.current, slide?.lineIds[0] ?? item.line.id, {
        refs: attach.flatMap((entry) => (entry.ref ? [entry.ref] : [])),
        uploads: attach.flatMap((entry) => (entry.upload ? [entry.upload] : [])),
      })
      setPlan(result.plan)
      setNote('')
      setReply('')
      // Gespeicherte eigene Bilder gehen beim nächsten Mal als Adresse mit, nicht nochmals hoch.
      const savedUploads = (result.plan.vorlagen ?? []).filter((v) => v.label === 'eigenes Bild der Person').map((v) => v.url)
      setAttach((old) => {
        let next = 0
        return old.map((entry) => {
          if (!entry.upload) return entry
          const url = savedUploads[next]
          next += 1
          return url ? { ...entry, upload: undefined, ref: url } : entry
        })
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const apply = async () => {
    if (!plan) return
    setError('')
    try {
      const message = await applyPlan(plan, dialog, onDialog, setBusy)
      setPlan(null)
      setAttach([])
      history.current = ''
      setDone(message)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const lineRow = (entry: FilmLineSlide) => {
    const line: DialogLine = entry.line
    const story = lineStoryText(line)
    const target = lineTargetText(line, dialog.targetLanguage, dialog.sourceLanguage)
    return (
      <li key={line.id} className={entry.n === item.n ? 'is-speaking' : undefined}>
        <div>
          <button type="button" className="slide-stepper-n" title={`Zu Bild ${entry.n}`} onClick={() => onJump(entry.n)}>
            {entry.n}
          </button>{' '}
          <strong>{line.speaker || t('chrome.narrator')}</strong>
          {lineIsThought(line) ? <span className="muted"> · denkt</span> : null}
          {line.onScreen ? <span className="muted"> · auf dem Handy</span> : null}
          {line.speechDelivery?.how ? <span className="muted"> · {line.speechDelivery.how}</span> : null}
        </div>
        <div>{story}</div>
        {target && target !== story ? <div className="muted">{target}</div> : null}
        {line.audioCheck && !line.audioCheck.ok ? (
          <div className="alert alert-warn">Hörprobe: {line.audioCheck.problem || 'klingt nicht wie die Zeile'}</div>
        ) : null}
        {line.audioUrl ? <audio controls preload="none" src={line.audioUrl} title={`Audio ${entry.n}`} /> : null}
      </li>
    )
  }

  const attachRow = (
    <div className="slide-stepper-attach">
      {attach.map((entry) => (
        <span key={entry.key} className="slide-stepper-chip">
          <img src={entry.preview} alt="" />
          {entry.label}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Weglassen"
            onClick={() => setAttach((old) => old.filter((o) => o.key !== entry.key))}
          >
            ✕
          </button>
        </span>
      ))}
      <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={() => setPicking((p) => !p)}>
        ＋ Bild aus der Folge
      </button>
      <button type="button" className="btn btn-ghost btn-sm" disabled={Boolean(busy)} onClick={() => fileRef.current?.click()}>
        ＋ Eigenes Bild
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void addUpload(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {picking ? (
        <div className="slide-stepper-picker">
          {pictures.map((picture) => (
            <button
              key={picture.url}
              type="button"
              className="slide-stepper-pick"
              onClick={() => {
                setAttach((old) =>
                  old.some((o) => o.ref === picture.url)
                    ? old
                    : [
                        ...old,
                        {
                          key: `r-${picture.url}`,
                          label: `Bild ${picture.n}`,
                          preview: picture.url,
                          ref: picture.url,
                        },
                      ].slice(-4),
                )
                setPicking(false)
              }}
            >
              <img src={picture.url} alt="" loading="lazy" />
              <span>Bild {picture.n}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )

  return (
    <section className="panel slide-stepper">
      <div className="slide-stepper-body">
        <div className="slide-stepper-main">
          {pending && slide && board ? (
            <RegiePendingChoice
              dialog={dialog}
              board={board}
              target={slide.target}
              onUpdated={(next) => onDialog(next)}
              onKept={() => setDone('Das neue Bild ist übernommen.')}
              onFeedback={(comment) => void ask(`Das neue Bild ist gemalt. ${comment}`)}
            />
          ) : (
            stage
          )}
          {controls}
        </div>
        <div className="slide-stepper-side">
          <p className="muted slide-stepper-scene">
            {item.scene} · {groupLines.length} {groupLines.length === 1 ? 'Zeile' : 'Zeilen'} auf diesem Bild
          </p>
          <ol className="slide-stepper-lines">{groupLines.map(lineRow)}</ol>
        </div>
      </div>

      <InSlot>
      <p className="muted slide-stepper-chat-where">Zu Bild {item.n}</p>
      {plan ? (
        <div className="slide-stepper-plan">
          <PlanView plan={plan} />
          <div className="button-row">
            {!planIsEmpty(plan) ? (
              <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => void apply()}>
                Ja, so machen · {formatCostAbout(planRappen(plan), t)}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={Boolean(busy)}
              onClick={() => {
                setPlan(null)
                history.current = ''
              }}
            >
              Nein
            </button>
          </div>
          <label className="slide-stepper-hint">
            <span className="muted">Anders machen: sag der Regie, was nicht passt</span>
            <textarea
              className="input"
              rows={2}
              value={reply}
              disabled={Boolean(busy)}
              onPaste={onPaste}
              onChange={(e) => setReply(e.target.value)}
            />
          </label>
          {attachRow}
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={Boolean(busy) || !reply.trim()}
            onClick={() => void ask(reply)}
          >
            Nochmals fragen · {formatCostAbout(SLIDE_HINT_RAPPEN, t)}
          </button>
        </div>
      ) : (
        <div className="slide-stepper-ask">
          <label className="slide-stepper-hint">
            <span className="muted">
              Was stimmt nicht? Text, Übersetzung, Ton oder Bild. Du kannst andere Bilder mit Nummer nennen («wie Bild 38») oder ein Bild
              anhängen oder einfügen.
            </span>
            <textarea
              className="input"
              rows={2}
              value={note}
              disabled={Boolean(busy)}
              placeholder="z. B. «Jonas klingt zu dramatisch» · «Audio 41 ist zu schnell» · «mach Jonas wie auf Bild 12»"
              onPaste={onPaste}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          {attachRow}
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy) || !note.trim()} onClick={() => void ask(note)}>
            Regie fragen · {formatCostAbout(SLIDE_HINT_RAPPEN, t)}
          </button>
        </div>
      )}
      {busy ? <p className="muted">{busy}</p> : null}
      {done ? <p className="alert alert-success">{done}</p> : null}
      {error ? <p className="alert alert-error">{error}</p> : null}
      </InSlot>
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </section>
  )
}
