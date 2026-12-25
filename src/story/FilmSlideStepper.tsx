import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCostAbout } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'
import { PRICE_RAPPEN } from '../../shared/price-table'
import { lineStoryText, lineTargetText } from '../../shared/film-dialog-native'
import { regiePendingOf, regieStepRappen } from '../../shared/film-regie-fix'
import { filmSlides, SLIDE_HINT_RAPPEN, type FilmSlide, type SlideHintPlan } from '../../shared/film-slides'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { RegiePendingChoice, ZoomablePicture } from './RegiePendingChoice'
import { runAudioEnsurePass } from './runAudioEnsurePass'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  onDialog: (dialog: Dialog) => void
}

/** Was «Ja» ungefähr kostet: neu sprechen pro Zeile, Bild malen. */
function planRappen(plan: SlideHintPlan): number {
  const spoken = new Set([...plan.zeilen.map((item) => item.lineId), ...plan.sprechweise.map((item) => item.lineId)])
  return spoken.size * PRICE_RAPPEN.voiceEleven + (plan.zeilen.length ? 1 : 0) + (plan.bild ? regieStepRappen(plan.bild.step) : 0)
}

function planIsEmpty(plan: SlideHintPlan): boolean {
  return !plan.zeilen.length && !plan.sprechweise.length && !plan.bild
}

/**
 * Der Film Bild für Bild: Bild, Zeilen und Ton zusammen. Zu jedem Bild ein Hinweis an die Regie;
 * sie sagt konkret, was sie ändern würde, und erst das Ja führt es aus.
 */
export function FilmSlideStepper({ dialog, board, onDialog }: Props) {
  const slides = useMemo(() => filmSlides(dialog, board), [dialog, board])
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const at = Math.min(index, Math.max(0, slides.length - 1))
  const slide = slides[at]
  const go = (step: number) => setIndex(Math.max(0, Math.min(slides.length - 1, at + step)))

  // Pfeiltasten blättern, ausser beim Schreiben in ein Feld.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null
      if (el && (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (event.key === 'ArrowRight') setIndex((i) => Math.min(slides.length - 1, i + 1))
      else if (event.key === 'ArrowLeft') setIndex((i) => Math.max(0, i - 1))
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [slides.length])

  if (!slide) return null
  return (
    <SlideCard
      key={slide.key}
      dialog={dialog}
      board={board}
      onDialog={onDialog}
      slide={slide}
      at={at}
      count={slides.length}
      onGo={go}
      playing={playing}
      onPlaying={setPlaying}
      onEnded={() => {
        if (at >= slides.length - 1) setPlaying(false)
        else go(1)
      }}
    />
  )
}

type CardProps = Props & {
  slide: FilmSlide
  at: number
  count: number
  onGo: (step: number) => void
  playing: boolean
  onPlaying: (playing: boolean) => void
  onEnded: () => void
}

/** Ein Bild mit seinen Zeilen und dem Gespräch mit der Regie. Neues Bild: neues Gespräch. */
function SlideCard({ dialog, board, onDialog, slide, at, count, onGo, playing, onPlaying, onEnded }: CardProps) {
  const { t } = useI18n()
  const [note, setNote] = useState('')
  const [reply, setReply] = useState('')
  const [plan, setPlan] = useState<SlideHintPlan | null>(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const history = useRef('')
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()

  const allLines = dialog.sections.flatMap((section) => section.lines)
  const lines = slide.lineIds.map((id) => allLines.find((line) => line.id === id)).filter((line) => line !== undefined)
  const pending = regiePendingOf(dialog, board, slide.target)

  const go = onGo

  // Abspielen: die Zeilen dieses Bildes nacheinander, dann weiter zum nächsten Bild.
  const [speaking, setSpeaking] = useState(-1)
  const endedRef = useRef(onEnded)
  useEffect(() => {
    endedRef.current = onEnded
  })
  const audioKey = lines.map((line) => line.audioUrl ?? '').join('|')
  useEffect(() => {
    if (!playing) return
    const urls = audioKey.split('|')
    const audio = new Audio()
    let at = -1
    let stopped = false
    let timer = 0
    const next = () => {
      if (stopped) return
      at += 1
      if (at >= urls.length) {
        setSpeaking(-1)
        timer = window.setTimeout(() => !stopped && endedRef.current(), 600)
        return
      }
      setSpeaking(at)
      const url = urls[at]
      if (!url) {
        timer = window.setTimeout(next, 1500)
        return
      }
      audio.src = url
      void audio.play().catch(() => {
        timer = window.setTimeout(next, 800)
      })
    }
    audio.onended = () => {
      timer = window.setTimeout(next, 700)
    }
    audio.onerror = () => {
      timer = window.setTimeout(next, 500)
    }
    timer = window.setTimeout(next, 300)
    return () => {
      stopped = true
      window.clearTimeout(timer)
      audio.pause()
      audio.src = ''
      setSpeaking(-1)
    }
  }, [playing, audioKey])
  const spoken = speaking >= 0 ? lines[speaking] : undefined

  const ask = async (text: string) => {
    const said = text.trim()
    if (!said) return
    const ok = await confirmCost({
      title: 'Regie fragen',
      description: 'Die Regie schaut das Bild und die Zeilen an und sagt, was sie ändern würde. Geändert wird noch nichts.',
      items: [{ label: 'Regie überlegt', amount: formatCostAbout(SLIDE_HINT_RAPPEN, t) }],
      totalHint: formatCostAbout(SLIDE_HINT_RAPPEN, t),
    })
    if (!ok) return
    history.current = history.current
      ? `${history.current}\nDein Vorschlag war: ${plan?.antwort ?? ''}\nDie Person antwortet: ${said}`
      : said
    setBusy('Die Regie schaut sich das Bild an …')
    setError('')
    setDone('')
    try {
      const result = await api.ai.filmSlideHint(dialog.id, slide.url, history.current, slide.lineIds[0])
      setPlan(result.plan)
      setNote('')
      setReply('')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const apply = async () => {
    if (!plan) return
    setError('')
    let current = dialog
    const respeak = new Set<string>()
    try {
      if (plan.zeilen.length) {
        setBusy('Speichere die Zeilen …')
        const saved = await api.ai.filmAbnahmeScript(
          dialog.id,
          plan.zeilen.map((item) => ({ lineId: item.lineId, story: item.story, target: item.target })),
        )
        current = saved.dialog
        onDialog(current)
        saved.respeakIds.forEach((id) => respeak.add(id))
      }
      if (plan.sprechweise.length) {
        setBusy('Speichere die Sprechweise …')
        const saved = await api.tts.speechRegieApply(
          dialog.id,
          plan.sprechweise.map((item) => ({ lineId: item.lineId, delivery: item.delivery })),
        )
        current = saved.dialog
        onDialog(current)
        saved.respeakIds.forEach((id) => respeak.add(id))
        plan.sprechweise.forEach((item) => respeak.add(item.lineId))
      }
      if (respeak.size) {
        setBusy('Spreche neu und höre nach …')
        await runAudioEnsurePass({ dialog: current, force: true, lineIds: [...respeak], onDialog })
      }
      if (plan.bild) {
        setBusy('Malt das Bild … (etwa eine halbe Minute)')
        const painted = await api.ai.filmRegieFixStep(dialog.id, plan.bild.step)
        onDialog(painted.dialog)
      }
      setPlan(null)
      history.current = ''
      setDone(plan.bild ? 'Erledigt. Das neue Bild steht unten zum Vergleichen.' : 'Erledigt.')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="panel slide-stepper">
      <div className="slide-stepper-head">
        <button type="button" className="btn btn-secondary btn-sm" disabled={at === 0 || Boolean(busy)} onClick={() => go(-1)}>
          ◀ Zurück
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy)} onClick={() => onPlaying(!playing)}>
          {playing ? '❚❚ Anhalten' : '▶ Abspielen'}
        </button>
        <strong>
          Bild {at + 1} von {count}
        </strong>
        <span className="muted">
          {slide.scene} · {lines.length} {lines.length === 1 ? 'Zeile' : 'Zeilen'}
        </span>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={at >= count - 1 || Boolean(busy)}
          onClick={() => go(1)}
        >
          Weiter ▶
        </button>
      </div>
      <div className="slide-stepper-body">
        {pending ? (
          <RegiePendingChoice
            dialog={dialog}
            board={board}
            target={slide.target}
            onUpdated={(next) => onDialog(next)}
            onKept={() => setDone('Das neue Bild ist übernommen.')}
            onFeedback={(comment) => void ask(`Das neue Bild ist gemalt. ${comment}`)}
          />
        ) : (
          <div className="slide-stepper-stage">
            <ZoomablePicture url={slide.url} className="slide-stepper-picture" />
            {spoken ? (
              <p className="slide-stepper-sub">
                {lineTargetText(spoken, dialog.targetLanguage, dialog.sourceLanguage) || lineStoryText(spoken)}
              </p>
            ) : null}
          </div>
        )}
        <ol className="slide-stepper-lines">
          {lines.map((line, lineIndex) => {
            const story = lineStoryText(line)
            const target = lineTargetText(line, dialog.targetLanguage, dialog.sourceLanguage)
            return (
              <li key={line.id} className={lineIndex === speaking ? 'is-speaking' : undefined}>
                <div>
                  <strong>{line.speaker || t('chrome.narrator')}</strong>
                  {line.thought ? <span className="muted"> · denkt</span> : null}
                  {line.onScreen ? <span className="muted"> · auf dem Handy</span> : null}
                  {line.speechDelivery?.how ? <span className="muted"> · {line.speechDelivery.how}</span> : null}
                </div>
                <div>{story}</div>
                {target && target !== story ? <div className="muted">{target}</div> : null}
                {line.audioCheck && !line.audioCheck.ok ? (
                  <div className="alert alert-warn">Hörprobe: {line.audioCheck.problem || 'klingt nicht wie die Zeile'}</div>
                ) : null}
                {line.audioUrl ? <audio controls preload="none" src={line.audioUrl} /> : null}
              </li>
            )
          })}
        </ol>
      </div>

      {plan ? (
        <div className="slide-stepper-plan">
          <p>
            <strong>Die Regie:</strong> {plan.antwort}
          </p>
          {plan.zeilen.map((item) => (
            <p key={`z-${item.lineId}`} className="abnahme-before">
              {item.speaker}: {item.beforeTarget || item.beforeStory} → <strong>{item.target || item.story}</strong>
              {item.story !== item.beforeStory ? <span className="muted"> ({item.story})</span> : null}
            </p>
          ))}
          {plan.sprechweise.map((item) => (
            <p key={`s-${item.lineId}`} className="abnahme-before">
              {item.speaker} spricht neu: <strong>{item.delivery.how}</strong>
            </p>
          ))}
          {plan.bild ? (
            <p className="abnahme-before">
              Bild: <strong>{plan.bild.plan || (plan.bild.step.tool === 'bild_neu' ? 'neu malen' : 'ändern')}</strong>
            </p>
          ) : null}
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
            <textarea className="input" rows={2} value={reply} disabled={Boolean(busy)} onChange={(e) => setReply(e.target.value)} />
          </label>
          <button type="button" className="btn btn-secondary btn-sm" disabled={Boolean(busy) || !reply.trim()} onClick={() => void ask(reply)}>
            Nochmals fragen · {formatCostAbout(SLIDE_HINT_RAPPEN, t)}
          </button>
        </div>
      ) : (
        <div className="slide-stepper-ask">
          <label className="slide-stepper-hint">
            <span className="muted">Was stimmt an diesem Bild nicht? Text, Ton oder Bild, die Regie findet heraus, was zu ändern ist.</span>
            <textarea
              className="input"
              rows={2}
              value={note}
              disabled={Boolean(busy)}
              placeholder="z. B. «Jonas klingt zu dramatisch» oder «das Wort versteht niemand» oder «Leyla fehlt der Schal»"
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <button type="button" className="btn btn-primary btn-sm" disabled={Boolean(busy) || !note.trim()} onClick={() => void ask(note)}>
            Regie fragen · {formatCostAbout(SLIDE_HINT_RAPPEN, t)}
          </button>
        </div>
      )}
      {busy ? <p className="muted">{busy}</p> : null}
      {done ? <p className="alert alert-success">{done}</p> : null}
      {error ? <p className="alert alert-error">{error}</p> : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </section>
  )
}
