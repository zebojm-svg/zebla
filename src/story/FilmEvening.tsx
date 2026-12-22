import { useState } from 'react'
import { SmallImg } from './SmallImg'
import { useI18n } from '../i18n/I18nContext'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import {
  eveningAnchor,
  eveningFigureNames,
  placesToDraw,
  planAlreadyRead,
  prepareOpen,
  readyToPaint,
  sheetsToDraw,
  looksToSuggest,
  grundbildMasters,
  mastersMissingPeople,
  reviewOpen,
  sheetsWithoutLook,
  styleSentenceToSave,
} from '../../shared/film-evening'
import { scenePlanRows } from '../../shared/film-stage-plan'
import { sceneBaseUrl, stageSceneGroups } from '../../shared/film-stage-scene'
import { stageCatalog } from '../../shared/film-stage-places'
import { roomPlateFor } from '../../shared/film-stage-rooms'
import { figureTemplateUrl } from '../../shared/film-figure-card'
import { getStoryStylePrompt } from '../../shared/story-art-styles'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { RedoFix } from './RedoFix'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { HelpInfo } from '../components/HelpInfo'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { estimatePrepare } from '../lib/costEstimates'
import { prepareCostItems, storyWorkflow } from '../../shared/film-workflow'
import { formatCostAbout } from '../lib/costEstimates'
import { timesPrice } from '../../shared/price-table'
import { nextButtonLabel } from './workflowLabel'

type Props = {
  dialog: Dialog
  board: FilmStoryboard | null
  styleId: string
  disabled: boolean
  /** Nur der eine grosse Knopf für den nächsten Schritt. */
  quiet?: boolean
  onBusy: (busy: boolean) => void
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

function jumpTo(id: string, dialogId?: string) {
  const target = document.getElementById(id)
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    return
  }
  // Figuren und Orte stehen im Tab «Figuren & Räume».
  if (dialogId && (id.startsWith('zebla-ort-') || id.startsWith('zebla-figur-'))) {
    window.location.assign(`/dialog/${dialogId}/figuren#${id}`)
  }
}

function costLine(count: number): string {
  if (count === 1) return 'Das ist 1 KI-Bild, eines für die Szene.'
  return `Das sind ${count} KI-Bilder, eines pro Szene.`
}

export function FilmEvening({ dialog, board, styleId, disabled, quiet, onBusy, onUpdated }: Props) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const [step, setStep] = useState('')
  const [error, setError] = useState('')
  const [notes, setNotes] = useState<Record<string, string>>({})
  const guide = storyWorkflow(dialog, board)
  const showPrepare = prepareOpen(dialog, board)
  const showPaint = readyToPaint(dialog, board)
  const showReview = reviewOpen(dialog, board)
  const count = grundbildMasters(dialog, board).length
  const locked = disabled || step !== ''

  const fail = (err: unknown, fallback: string, label = '') => {
    const msg = err instanceof Error ? err.message : fallback
    setError(!label || msg.includes(label) ? msg : `${label}: ${msg}`)
  }

  const applyPlan = async (nextDialog: Dialog, nextBoard: FilmStoryboard) => {
    const rows = scenePlanRows(nextDialog, nextBoard).rows.map((row) => ({
      panelId: row.panelId,
      placeKey: row.placeKey,
      people: row.people.map((person) => ({
        name: person.name,
        pose: person.pose,
        action: person.action,
      })),
    }))
    return api.ai.filmStagePlanApply(dialog.id, rows, true)
  }

  const prepare = async () => {
    if (locked || !showPrepare) return
    if (!(await confirmCost(estimatePrepare(prepareCostItems(dialog, board), t)))) return
    setError('')
    setStep('Bilder planen …')
    onBusy(true)
    let currentDialog = dialog
    let currentBoard = board
    let label = 'Bilder planen'
    const ensureLooks = async () => {
      if (!sheetsWithoutLook(currentDialog, currentBoard).length) return
      label = 'Aussehen'
      if (looksToSuggest(currentDialog, currentBoard).length) {
        setStep('Aussehen …')
        const looks = await api.ai.filmStageLooks(dialog.id)
        currentDialog = looks.dialog
        onUpdated(currentDialog, currentBoard!)
      }
      const still = sheetsWithoutLook(currentDialog, currentBoard)
      if (still.length) {
        throw new Error(`Aussehen von ${still.join(' und ')} fehlt. Die Karte wurde nicht gemalt.`)
      }
    }
    try {
      if (!currentBoard) {
        setStep('Bilder planen …')
        const planned = await api.ai.filmStoryboard(dialog.id, false)
        currentDialog = planned.dialog
        currentBoard = planned.board
        onUpdated(currentDialog, currentBoard)
      }
      await ensureLooks()
      const styleSentence = styleSentenceToSave(currentDialog) ? getStoryStylePrompt(styleId) : ''
      const keepStyle = async (next: Dialog): Promise<Dialog> => {
        if (!styleSentence || next.stageStyleSentence?.trim()) return next
        const again = await api.ai.filmStageStyle(dialog.id, { sentence: styleSentence })
        return again.dialog.stageStyleSentence?.trim()
          ? again.dialog
          : { ...again.dialog, stageStyleSentence: styleSentence }
      }
      if (styleSentence) {
        label = 'Stil'
        setStep('Stil …')
        const styled = await api.ai.filmStageStyle(dialog.id, { sentence: styleSentence })
        currentDialog = await keepStyle(styled.dialog)
        onUpdated(currentDialog, currentBoard)
      }
      if (!planAlreadyRead(currentDialog)) {
        label = 'Geschichte lesen'
        setStep('Geschichte lesen …')
        const read = await api.ai.filmStagePlanRead(dialog.id)
        currentDialog = read.dialog
        currentBoard = read.board
        onUpdated(currentDialog, currentBoard)
      }
      label = 'Kamera'
      setStep('Kamera …')
      const shots = await api.ai.filmStageShot(dialog.id)
      currentDialog = shots.dialog
      currentBoard = shots.board
      onUpdated(currentDialog, currentBoard)
      label = 'Regie'
      setStep('Regie …')
      const directed = await api.ai.filmRegie(dialog.id)
      currentDialog = directed.dialog
      currentBoard = directed.board ?? currentBoard
      onUpdated(currentDialog, currentBoard)
      const places = placesToDraw(currentDialog)
      for (let i = 0; i < places.length; i++) {
        label = `Ort ${places[i]!.label}`
        setStep(`Ort ${i + 1} von ${places.length} …`)
        const drawn = await api.ai.filmStageRoom(dialog.id, places[i]!.key)
        currentDialog = await keepStyle(drawn.dialog)
        currentBoard = drawn.board
        onUpdated(currentDialog, currentBoard)
      }
      label = 'Figurenkarte'
      await ensureLooks()
      const names = sheetsToDraw(currentDialog, currentBoard)
      for (let i = 0; i < names.length; i++) {
        label = `Figurenkarte ${names[i]}`
        setStep(`Figurenkarte ${i + 1} von ${names.length} …`)
        const drawn = await api.ai.filmStageFigure(dialog.id, names[i]!)
        currentDialog = await keepStyle(drawn.dialog)
        currentBoard = drawn.board
        onUpdated(currentDialog, currentBoard)
      }
      label = 'Auf die Bühnen'
      setStep('Auf die Bühnen …')
      const applied = await applyPlan(currentDialog, currentBoard)
      onUpdated(applied.dialog, applied.board)
      setStep('')
    } catch (err) {
      fail(err, 'Das Vorbereiten ist stehen geblieben.', label)
      setStep('')
    } finally {
      onBusy(false)
    }
  }

  const paint = async () => {
    if (locked || !showPaint || !board) return
    const n = grundbildMasters(dialog, board).length
    const rappen = timesPrice(n, 'imageGood4k')
    if (
      !(await confirmCost({
        title: t('guide.paint'),
        description: t('help.paint.cost', { cost: formatCostAbout(rappen, t) }),
        items: [{ label: t('guide.nPictures', { n }), amount: formatCostAbout(rappen, t) }],
        totalHint: formatCostAbout(rappen, t),
      }))
    ) {
      return
    }
    setError('')
    onBusy(true)
    const ids = grundbildMasters(dialog, board)
    let picture = dialog
    let shown = board
    let label = 'Grundbild'
    const markPeople = async (panelId: string, index: number, total: number) => {
      label = `Personen und Dinge, Grundbild ${index}`
      setStep(`Personen und Dinge, Grundbild ${index} von ${total} …`)
      try {
        const found = await api.ai.filmStageScenePeople(dialog.id, panelId)
        picture = found.dialog
        shown = found.board
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (!msg.includes('niemand')) throw err
      }
    }
    try {
      for (let i = 0; i < ids.length; i++) {
        const panelId = ids[i]!
        label = `Grundbild ${i + 1}`
        setStep(`Grundbild ${i + 1} von ${ids.length} …`)
        const painted = await api.ai.filmStageSceneBeautify(dialog.id, panelId)
        picture = painted.dialog
        shown = painted.board
        const accepted = await api.ai.filmStageSceneBeautifyAccept(dialog.id, panelId)
        picture = accepted.dialog
        shown = accepted.board
        await markPeople(panelId, i + 1, ids.length)
        onUpdated(picture, shown)
      }
      const again = mastersMissingPeople(picture, shown).filter((id) => ids.includes(id))
      for (const panelId of again) {
        const index = ids.indexOf(panelId) + 1
        await markPeople(panelId, index, ids.length)
        onUpdated(picture, shown)
      }
      if (picture.regieVisionOn) {
        label = 'Regie'
        setStep('Regie schaut die Bilder an …')
        const seen = await api.ai.filmRegieVision(dialog.id)
        picture = seen.dialog
        shown = seen.board ?? shown
        onUpdated(picture, shown)
      }
      setStep('')
    } catch (err) {
      fail(err, 'Das Grundbild ist stehen geblieben.', label)
      setStep('')
    } finally {
      onBusy(false)
    }
  }

  const redoPlace = async (key: string, note?: string) => {
    if (locked) return
    setError('')
    setStep('Ort nochmals …')
    onBusy(true)
    try {
      const drawn = await api.ai.filmStageRoom(dialog.id, key, note)
      onUpdated(drawn.dialog, drawn.board)
      setNotes((prev) => ({ ...prev, [`ort:${key}`]: '' }))
    } catch (err) {
      fail(err, 'Der Ort konnte nicht nochmals gezeichnet werden.')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  const redoSheet = async (name: string, note?: string) => {
    if (locked) return
    setError('')
    setStep('Figurenkarte nochmals …')
    onBusy(true)
    try {
      const drawn = await api.ai.filmStageFigure(dialog.id, name, undefined, note)
      onUpdated(drawn.dialog, drawn.board)
      setNotes((prev) => ({ ...prev, [`figur:${name}`]: '' }))
    } catch (err) {
      fail(err, 'Die Figurenkarte konnte nicht nochmals gezeichnet werden.')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  const redoPlan = async () => {
    if (locked || !board) return
    setError('')
    setStep('Geschichte lesen …')
    onBusy(true)
    try {
      const read = await api.ai.filmStagePlanRead(dialog.id)
      onUpdated(read.dialog, read.board)
      setStep('Auf die Bühnen …')
      const applied = await applyPlan(read.dialog, read.board)
      onUpdated(applied.dialog, applied.board)
    } catch (err) {
      fail(err, 'Der Plan konnte nicht nochmals gelesen werden.')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  const redoMaster = async (panelId: string, note?: string) => {
    if (locked) return
    setError('')
    setStep('Grundbild nochmals …')
    onBusy(true)
    try {
      const painted = await api.ai.filmStageSceneBeautify(dialog.id, panelId, note)
      onUpdated(painted.dialog, painted.board)
      setNotes((prev) => ({ ...prev, [`bild:${panelId}`]: '' }))
      const accepted = await api.ai.filmStageSceneBeautifyAccept(dialog.id, panelId)
      onUpdated(accepted.dialog, accepted.board)
      setStep('Personen und Dinge, Grundbild nochmals …')
      try {
        const found = await api.ai.filmStageScenePeople(dialog.id, panelId)
        onUpdated(found.dialog, found.board)
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (!msg.includes('niemand')) throw err
      }
    } catch (err) {
      fail(err, 'Das Grundbild konnte nicht nochmals gemalt werden.', 'Grundbild')
    } finally {
      setStep('')
      onBusy(false)
    }
  }

  if (quiet) {
    const missingPeople = mastersMissingPeople(dialog, board).length > 0
    return (
      <div className="film-next-action">
        {step ? (
          <p className="muted" aria-live="polite">
            {step}
          </p>
        ) : null}
        {error ? (
          <p className="alert alert-error" aria-live="polite">
            {error}
          </p>
        ) : null}
        {showPrepare ? (
          <>
            <button type="button" className="btn btn-primary film-next-btn" disabled={locked} onClick={() => void prepare()}>
              {guide.next?.action === 'prepare' ? nextButtonLabel(t, guide.next) : t('guide.prepare')}
            </button>
            <HelpInfo topic="prepare" vars={{ cost: formatCostAbout(guide.prepareTotal.rappen, t) }} />
          </>
        ) : showPaint ? (
          <>
            <button type="button" className="btn btn-primary film-next-btn" disabled={locked} onClick={() => void paint()}>
              {guide.next?.action === 'paint' ? nextButtonLabel(t, guide.next) : t('guide.paint')}
            </button>
            <HelpInfo topic="paint" vars={{ cost: formatCostAbout(guide.next?.rappen ?? 0, t) }} />
          </>
        ) : missingPeople ? (
          <button type="button" className="btn btn-primary film-next-btn" disabled={locked} onClick={() => jumpTo('film-scenes')}>
            Bitte anschauen
          </button>
        ) : (
          <Link className="btn btn-primary film-next-btn" to={`/dialog/${dialog.id}/slideshow`}>
            {t('chrome.play')}
          </Link>
        )}
        {costPending ? (
          <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
        ) : null}
      </div>
    )
  }

  if (!showPrepare && !showReview) return null

  const places = stageCatalog(dialog).filter((place) => place.label !== 'Ort')
  const figures = eveningFigureNames(dialog, board)
  const masters = board
    ? stageSceneGroups(dialog, board)
        .map((group) => {
          const panelId = group.panelIds[0] ?? ''
          const url = panelId ? sceneBaseUrl(dialog, board, panelId) : ''
          const place = stageCatalog(dialog).find((item) => item.key === group.placeKey)
          return { panelId, url, label: place?.label || 'Grundbild' }
        })
        .filter((item) => item.panelId && item.url)
    : []

  return (
    <div className="film-evening">
      {step ? (
        <p className="muted" aria-live="polite">
          {step}
        </p>
      ) : null}
      {error ? (
        <p className="alert alert-error" aria-live="polite">
          {error}
        </p>
      ) : null}
      {showPrepare ? (
        <>
          <button type="button" className="btn btn-primary" disabled={locked} onClick={() => void prepare()}>
            {t('guide.prepare')}
          </button>
          <HelpInfo topic="prepare" vars={{ cost: formatCostAbout(guide.prepareTotal.rappen, t) }} />
        </>
      ) : null}
      {showReview ? (
        <>
          <h2>Bitte anschauen</h2>
          <div className="film-figure-actions">
            {places.map((place) => {
              const url = roomPlateFor(dialog.stageRooms, place.key)?.imageUrl
              return (
                <div key={place.key} className="film-evening-card">
                  <button type="button" className="film-figure-zoom" onClick={() => jumpTo(eveningAnchor('ort', place.key), dialog.id)}>
                    {url ? <SmallImg src={url} alt="" /> : <span className="film-stage-room-empty">Noch leer</span>}
                    <span>{place.label}</span>
                  </button>
                  <div className="redo-fix">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={locked}
                      onClick={() => void redoPlace(place.key, notes[`ort:${place.key}`])}
                    >
                      {t('board.again')}
                    </button>
                    <RedoFix
                      value={notes[`ort:${place.key}`] ?? ''}
                      disabled={locked}
                      onChange={(value) => setNotes((prev) => ({ ...prev, [`ort:${place.key}`]: value }))}
                    />
                  </div>
                </div>
              )
            })}
            {figures.map((name) => {
              const url = figureTemplateUrl(dialog, name)
              return (
                <div key={name} className="film-evening-card">
                  <button type="button" className="film-figure-zoom" onClick={() => jumpTo(eveningAnchor('figur', name), dialog.id)}>
                    {url ? <SmallImg src={url} alt="" /> : <span className="film-stage-room-empty">Noch leer</span>}
                    <span>{name}</span>
                  </button>
                  <div className="redo-fix">
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={locked}
                      onClick={() => void redoSheet(name, notes[`figur:${name}`])}
                    >
                      {t('board.again')}
                    </button>
                    <RedoFix
                      value={notes[`figur:${name}`] ?? ''}
                      disabled={locked}
                      onChange={(value) => setNotes((prev) => ({ ...prev, [`figur:${name}`]: value }))}
                    />
                  </div>
                </div>
              )
            })}
            {masters.map((item) => (
              <div key={item.panelId} className="film-evening-card">
                <button type="button" className="film-figure-zoom" onClick={() => jumpTo(`film-panel-${item.panelId}`)}>
                  <SmallImg src={item.url} alt="" />
                  <span>{item.label}</span>
                </button>
                <div className="redo-fix">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={locked}
                    onClick={() => void redoMaster(item.panelId, notes[`bild:${item.panelId}`])}
                  >
                    {t('board.again')}
                  </button>
                  <RedoFix
                    value={notes[`bild:${item.panelId}`] ?? ''}
                    disabled={locked}
                    onChange={(value) => setNotes((prev) => ({ ...prev, [`bild:${item.panelId}`]: value }))}
                  />
                </div>
              </div>
            ))}
            <div className="film-evening-card">
              <button type="button" className="btn btn-secondary" onClick={() => jumpTo(eveningAnchor('plan'))}>
                Plan
              </button>
              <button type="button" className="btn btn-secondary btn-sm" disabled={locked} onClick={() => void redoPlan()}>
                {t('board.again')}
              </button>
            </div>
          </div>
          {count > 0 ? (
            <>
              <p className="muted">{costLine(count)}</p>
              <button type="button" className="btn btn-primary" disabled={locked} onClick={() => void paint()}>
                {t('guide.paint')}
              </button>
              <HelpInfo topic="paint" vars={{ cost: formatCostAbout(timesPrice(count, 'imageGood4k'), t) }} />
            </>
          ) : null}
        </>
      ) : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </div>
  )
}
