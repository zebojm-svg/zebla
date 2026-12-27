import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode } from 'react'
import { onDaronOrder, takeDaronOrder, type DaronOrder } from './daronOrders'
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
import { lineIsThought } from '../../shared/thought'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { RegiePendingChoice } from './RegiePendingChoice'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import { createPortal } from 'react-dom'
import { useWorkspaceChatSlot } from './workspaceChatSlot'

const EMBED_WIDTH = 960
const EMBED_HEIGHT = 640

type Props = {
  dialog: Dialog
  /** Noch keine Bilder: der Editor läuft trotzdem, mit Untertitel und Ton. */
  board: FilmStoryboard | null
  onDialog: (dialog: Dialog) => void
}


/** Was «Ja» ungefähr kostet: neu sprechen pro Zeile, Bild malen. */
function planRappen(plan: SlideHintPlan): number {
  const spoken = new Set([...plan.zeilen.map((item) => item.lineId), ...plan.sprechweise.map((item) => item.lineId)])
  const pictures =
    (plan.bild ? regieStepRappen(plan.bild.step) : 0) + (plan.bilder ?? []).reduce((sum, entry) => sum + regieStepRappen(entry.step), 0)
  return spoken.size * PRICE_RAPPEN.voiceEleven + (plan.zeilen.length ? 1 : 0) + pictures
}

function planIsEmpty(plan: SlideHintPlan): boolean {
  return !plan.zeilen.length && !plan.sprechweise.length && !plan.blase?.length && !plan.bild && !plan.bilder?.length
}

/** Text-Blase pro Gedanke an oder aus. zeigen: true = Text-Blase über dem Bild. */
async function saveBubbles(dialog: Dialog, show: Map<string, boolean>): Promise<Dialog> {
  const sections = dialog.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      const zeigen = show.get(line.id)
      if (zeigen === undefined) return line
      const { thoughtBubbleOff: _off, ...rest } = line
      void _off
      return zeigen ? rest : { ...rest, thoughtBubbleOff: true }
    }),
  }))
  const { dialog: saved } = await api.dialogs.update(dialog.id, { sections })
  return saved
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
  if (plan.blase?.length) {
    setBusy('Speichere die Gedankenblasen …')
    current = await saveBubbles(current, new Map(plan.blase.map((entry) => [entry.lineId, entry.zeigen])))
    onDialog(current)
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
      {plan.blase?.map((entry) => (
        <p key={`b-${entry.lineId}`} className="abnahme-before">
          Bild {entry.n}: Text-Blase <strong>{entry.zeigen ? 'wieder zeigen' : 'ausblenden'}</strong>
          {entry.zeigen ? null : <span className="muted"> (der Gedanke ist ins Bild gemalt)</span>}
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
  // Ein Auftrag von Daron (Hinweis zu einem Bild oder Bereich prüfen) wird hier abgeholt.
  const [order, setOrder] = useState<DaronOrder | null>(() => takeDaronOrder(dialog.id, ['hinweis', 'pruefen']))
  const [index, setIndex] = useState(() => {
    if (order?.art !== 'hinweis') return 0
    return Math.max(0, slides.findIndex((item) => item.n === order.bild))
  })
  const [playing, setPlaying] = useState(false)
  const count = slides.length
  const at = Math.min(index, Math.max(0, count - 1))
  const cur = slides[at]

  // Die Bühne ist das echte Abspielen (eingebettet): Musik, Vorspann, Karaoke, Wort für Wort, Handy.
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const send = (data: { type: string; lineId?: string }) =>
    frameRef.current?.contentWindow?.postMessage(data, window.location.origin)
  const fromPlayer = useRef(false)
  const readyRef = useRef(false)
  const slidesRef = useRef(slides)
  const curLineId = cur?.line.id ?? ''
  const curRef = useRef(curLineId)
  useEffect(() => {
    slidesRef.current = slides
    curRef.current = curLineId
  })
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return
      const data = event.data as { type?: string; lineId?: string | null; playing?: boolean } | null
      if (!data || data.type !== 'zebla-player') return
      setPlaying(Boolean(data.playing))
      if (!data.lineId) return
      // Beim ersten Melden: das Abspielen auf das Bild des Editors stellen.
      if (!readyRef.current) {
        readyRef.current = true
        if (data.lineId !== curRef.current) {
          send({ type: 'zebla-goto', lineId: curRef.current })
          return
        }
      }
      const found = slidesRef.current.findIndex((item) => item.line.id === data.lineId)
      if (found >= 0 && slidesRef.current[found]!.line.id !== curRef.current) {
        fromPlayer.current = true
        setIndex(found)
      }
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])
  useEffect(() => {
    if (!curLineId || !readyRef.current) return
    if (fromPlayer.current) {
      fromPlayer.current = false
      return
    }
    send({ type: 'zebla-goto', lineId: curLineId })
  }, [curLineId])
  // Hat die Regie etwas geändert, lädt das Abspielen die Geschichte neu und bleibt beim Bild.
  const stamp = dialog.updatedAt || ''
  const firstStamp = useRef(stamp)
  useEffect(() => {
    if (stamp === firstStamp.current) return
    firstStamp.current = stamp
    send({ type: 'zebla-reload' })
  }, [stamp])

  const goTo = (n: number) => setIndex(Math.max(0, Math.min(count - 1, n)))

  useEffect(
    () =>
      onDaronOrder(() => {
        const next = takeDaronOrder(dialog.id, ['hinweis', 'pruefen'])
        if (!next) return
        if (next.art === 'hinweis') {
          const found = slidesRef.current.findIndex((item) => item.n === next.bild)
          if (found >= 0) setIndex(found)
        }
        setOrder(next)
      }),
    [dialog.id],
  )

  // Tasten ausserhalb des Abspielens: Pfeile blättern, Leertaste spielt oder hält an. Nicht beim Schreiben.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(count - 1, i + 1))
      else if (event.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1))
      else if (event.key === ' ') send({ type: 'zebla-toggle' })
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [count])

  const [src] = useState(() => `/dialog/${encodeURIComponent(dialog.id)}/slideshow?embed=1`)
  // Das Abspielen sieht immer aus wie am Computer: fest 960 Pixel breit, verkleinert auf die Spalte.
  const boxRef = useRef<HTMLDivElement | null>(null)
  const [scale, setScale] = useState(1)
  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    const measure = () => setScale(Math.min(1.4, Math.max(0.3, box.clientWidth / EMBED_WIDTH)))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  if (!cur) return null

  const stage = (
    <div className="slide-stepper-player">
      <div ref={boxRef} className="slide-stepper-embed-box" style={{ height: EMBED_HEIGHT * scale }}>
        <iframe
          ref={frameRef}
          className="slide-stepper-embed"
          src={src}
          title="Abspielen"
          allow="autoplay; fullscreen; screen-wake-lock"
          style={{ width: EMBED_WIDTH, height: EMBED_HEIGHT, transform: `scale(${scale})` }}
        />
      </div>
    </div>
  )
  const controls = (
    <div className="slide-stepper-controls">
      <button type="button" className="btn btn-ghost btn-sm" title="Zum Anfang" disabled={at === 0} onClick={() => goTo(0)}>
        ⏮
      </button>
      <button type="button" className="btn btn-ghost btn-sm" title="Zurück (Pfeil links)" disabled={at === 0} onClick={() => goTo(at - 1)}>
        ◀
      </button>
      <button type="button" className="btn btn-primary btn-sm" title="Leertaste" onClick={() => send({ type: 'zebla-toggle' })}>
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
      <span className="muted slide-stepper-hint">Tempo, Untertitel und Musik: Zahnrad im Bild</span>
    </div>
  )

  return (
    <>
      {/* Ausserhalb der Bild-Karte: Das Abspielen bleibt geladen, wenn das Bild wechselt. */}
      <div className="slide-stepper-stage">
        {stage}
        {controls}
      </div>
      <GroupCard
        key={cur.slide?.key ?? cur.line.id}
        dialog={dialog}
        board={board}
        onDialog={onDialog}
        slides={slides}
        pictures={pictures}
        item={cur}
        stage={null}
        controls={null}
        order={order?.art === 'hinweis' && order.bild === cur.n ? order : null}
        onOrderDone={() => setOrder(null)}
        onJump={(n) => {
          const found = slides.findIndex((entry) => entry.n === n)
          if (found >= 0) goTo(found)
        }}
      />
      <InSlot>
        <RangeCheck
          dialog={dialog}
          onDialog={onDialog}
          from={cur.n}
          last={slides[count - 1]?.n ?? count}
          order={order?.art === 'pruefen' ? order : null}
          onOrderDone={() => setOrder(null)}
        />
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
function RangeCheck({
  dialog,
  onDialog,
  from,
  last,
  order,
  onOrderDone,
}: {
  dialog: Dialog
  onDialog: (dialog: Dialog) => void
  from: number
  last: number
  order?: DaronOrder | null
  onOrderDone?: () => void
}) {
  const { t } = useI18n()
  const [lo, setLo] = useState('')
  const [hi, setHi] = useState('')
  const [note, setNote] = useState('')
  const [plan, setPlan] = useState<SlideHintPlan | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const startNow = Math.max(1, Math.min(last, Number(lo) || from))
  const endNow = Math.max(startNow, Math.min(last, Number(hi) || Math.min(last, startNow + 14)))

  const check = async (range?: { start: number; end: number; note?: string }) => {
    const start = range?.start ?? startNow
    const end = range?.end ?? endNow
    const what = range ? range.note ?? '' : note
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
      const result = await api.ai.filmRangeCheck(dialog.id, start, end, what)
      setPlan(result.plan)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  // Auftrag von Daron: Bereich übernehmen und gleich fragen (die Kostenfrage kommt wie sonst).
  useEffect(() => {
    if (!order || order.art !== 'pruefen') return
    const timer = window.setTimeout(() => {
      onOrderDone?.()
      void check({ start: order.von, end: order.bis, note: order.text })
    }, 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order])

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
            placeholder={String(startNow)}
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
            placeholder={String(endNow)}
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
  order?: DaronOrder | null
  onOrderDone?: () => void
  stage: ReactNode
  controls: ReactNode
  onJump: (n: number) => void
}

/** Das Bild mit seinen Zeilen und dem Gespräch mit der Regie. Neues Bild: neues Gespräch. */
function GroupCard({ dialog, board, onDialog, slides, pictures, item, order, onOrderDone, stage, controls, onJump }: CardProps) {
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

  // Auftrag von Daron für dieses Bild: wie ein eigener Hinweis an die Regie (die Kostenfrage kommt wie sonst).
  useEffect(() => {
    if (!order || order.art !== 'hinweis') return
    const timer = window.setTimeout(() => {
      onOrderDone?.()
      void ask(order.text)
    }, 0)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order])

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

  const toggleBubble = async (line: DialogLine) => {
    setError('')
    setBusy('Speichere …')
    try {
      onDialog(await saveBubbles(dialog, new Map([[line.id, Boolean(line.thoughtBubbleOff)]])))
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
          {lineIsThought(line) ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={Boolean(busy)}
              title={line.thoughtBubbleOff ? 'Die Text-Blase wieder über dem Bild zeigen' : 'Keine Text-Blase, z. B. wenn die Blase ins Bild gemalt ist'}
              onClick={() => void toggleBubble(line)}
            >
              {line.thoughtBubbleOff ? 'Text-Blase: aus' : 'Text-Blase: an'}
            </button>
          ) : null}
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
            ) : (
              // Die Regie hat nur geantwortet oder zurückgefragt: annehmen oder bei der eigenen Idee bleiben.
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={Boolean(busy)}
                  onClick={() => void ask('Ja, mach es so, wie du vorschlägst. Plane die Änderung jetzt konkret.')}
                >
                  Vorschlag der Regie annehmen · {formatCostAbout(SLIDE_HINT_RAPPEN, t)}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={Boolean(busy)}
                  onClick={() => void ask('Mach es trotzdem so, wie ich es zuerst gesagt habe. Plane die Änderung jetzt konkret.')}
                >
                  Trotzdem wie ich wollte · {formatCostAbout(SLIDE_HINT_RAPPEN, t)}
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-ghost"
              disabled={Boolean(busy)}
              title="Nichts wird geändert"
              onClick={() => {
                setPlan(null)
                history.current = ''
              }}
            >
              Abbrechen
            </button>
          </div>
          <p className="muted slide-stepper-plan-note">
            {planIsEmpty(plan)
              ? 'Die Regie ändert noch nichts. Nimmst du ihren Vorschlag an oder bleibst bei deiner Idee, plant sie die Änderung; dann siehst du genau, was passiert, und sagst nochmals Ja.'
              : 'Erst «Ja, so machen» ändert etwas. «Abbrechen» lässt alles, wie es ist.'}
          </p>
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
        <div className="slide-stepper-ask" data-daron="regie-feld">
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
