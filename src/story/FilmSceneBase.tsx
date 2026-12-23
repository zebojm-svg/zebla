import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { sameFigureName } from '../../shared/film-figure-sheet'
import {
  acceptedShoulderUrl,
  sceneCastMode,
  frameForPanel,
  frameViewPercents,
  boxesForMimic,
  boxesForShoulder,
  sceneMaster,
  isAnimalFigure,
  namesOnStage,
  panFrame,
  sceneBaseUrl,
  sharedPlacements,
  shoulderViews,
  stageSceneGroups,
  stageSceneOf,
  canonicalThingName,
  thingNamesOnMaster,
  watchFrame,
  zoomFrame,
  type StageFrame,
} from '../../shared/film-stage-scene'
import { scenePlanRows } from '../../shared/film-stage-plan'
import { STAGE_PLACE_MISSING, stagePlaceForPanel, type StagePlaceRef } from '../../shared/film-stage-places'
import { drawnRoomRef } from '../../shared/film-stage-rooms'
import { acceptedMimicUrl, livingJobDone, livingJobs, MIMIC_MOODS } from '../../shared/film-mimic'
import {
  lineIdOnPanel,
  mimicCostRappen,
  mimicJobsFromPlan,
  shotWorldsOf,
} from '../../shared/film-kamera-regie'
import { livingCostFromJobs } from '../../shared/film-workflow'
import { timesPrice } from '../../shared/price-table'
import { formatCostAbout } from '../lib/costEstimates'
import { readImageFileAsDataUrl } from '../lib/readImageFile'
import { downloadImageUrl } from '../utils/downloadImage'
import { SmallImg } from './SmallImg'
import { FilmSceneViews } from './FilmSceneViews'
import { RedoFix } from './RedoFix'
import { FilmBriefCard } from './FilmDrehbuch'
import { groundBriefOf } from '../../shared/film-drehbuch'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { HelpInfo } from '../components/HelpInfo'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { useI18n } from '../i18n/I18nContext'
import { FilmRegieFix } from './FilmRegieFix'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  panel: FilmStoryboardPanel
  places?: StagePlaceRef[]
  planKey?: string
  isMaster: boolean
  disabled?: boolean
  /** Unter dem grossen Grundbild: nur Nochmals, Übernehmen und der Schulter-Knopf. */
  variant?: 'card'
  /** Im geöffneten Bild der Karte stehen diese Knöpfe schon unter dem Grundbild. */
  hideMasterTools?: boolean
  tools?: 'pictures' | 'mimic' | 'all'
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}

export function FilmSceneBase({
  dialog,
  board,
  panel,
  places,
  planKey,
  isMaster,
  disabled,
  variant,
  hideMasterTools,
  tools = 'all',
  onUpdated,
}: Props) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const groundBrief = isMaster ? groundBriefOf(panel) : undefined
  const baseFileRef = useRef<HTMLInputElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [baseNote, setBaseNote] = useState('')
  const [shoulderNotes, setShoulderNotes] = useState<Record<string, string>>({})
  const storedFrame = frameForPanel(dialog, board, panel)
  const [live, setLive] = useState<StageFrame | null>(null)
  const frame = live ?? storedFrame
  const url = sceneBaseUrl(dialog, board, panel.id)
  const pending = isMaster ? panel.stageSceneBasePendingUrl?.trim() || '' : ''
  const accepted = isMaster ? panel.stageSceneBaseUrl?.trim() || '' : url
  const place = stagePlaceForPanel(panel, places ?? [], planKey)
  const drawn = drawnRoomRef(dialog.stageRooms, place.key)
  const group = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const master = board.panels.find((item) => item.id === group?.panelIds[0])
  const onStage =
    master && master.id !== panel.id && !panel.stageLayoutOwn
      ? sharedPlacements(master.placements, panel.placements)
      : panel.placements
  const people = namesOnStage(onStage)
  const humans = people.filter((name) => !isAnimalFigure(dialog, name))
  const shoulderBoxes = boxesForShoulder(master?.stagePeopleBoxes ?? [], humans)
  const planPeople =
    scenePlanRows(dialog, board).rows.find((row) => row.panelId === panel.id)?.people.map((person) => person.name) ??
    []
  const views = humans.length === 2 ? shoulderViews(shoulderBoxes) : []
  const cast = sceneCastMode(dialog, board, panel.id)
  const mimicNames =
    planPeople.length > 0
      ? cast.speakers.filter((name) => planPeople.some((person) => sameFigureName(person, name)))
      : cast.speakers
  const shotSceneKey = (() => {
    const { lines } = shotWorldsOf(dialog, board)
    const lineId = lineIdOnPanel(dialog, panel)
    return lines.find((item) => item.id === lineId)?.sceneKey ?? '1'
  })()
  const mimicJobs = mimicJobsFromPlan(dialog.stageShotPlan, shotSceneKey, mimicNames)
  const mimicPending = mimicJobs.filter(
    (job) => !acceptedMimicUrl(master?.stageMimicShots, job.name, job.mood, sameFigureName),
  )
  const mimicN = mimicPending.length
  const shotUrl =
    frame.kind === 'schulter' && frame.name ? acceptedShoulderUrl(master?.stageShoulderShots, frame.name) : ''
  const mimicUrl =
    frame.kind === 'mimik' && frame.name && frame.mood
      ? acceptedMimicUrl(master?.stageMimicShots, frame.name, frame.mood, sameFigureName)
      : ''
  const showUrl = shotUrl || mimicUrl || url
  const showFrame =
    frame.kind === 'schulter' && !shotUrl && frame.name
      ? watchFrame(dialog, board, panel, url, frame)
      : frame.kind === 'schulter'
        ? { ...frame, x: 0, y: 0, w: 1, h: 1 }
        : frame.kind === 'mimik' && !mimicUrl && frame.name
          ? watchFrame(dialog, board, panel, url, frame)
          : frame.kind === 'mimik'
            ? { ...frame, x: 0, y: 0, w: 1, h: 1 }
            : frame
  const saveTimer = useRef<number | null>(null)
  const cropRef = useRef<HTMLDivElement | null>(null)
  const frameRef = useRef(frame)
  frameRef.current = frame
  const saveFrameRef = useRef<(next: StageFrame) => void>(() => {})

  useEffect(() => {
    setLive(null)
  }, [panel.id])
  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [])
  useEffect(() => {
    const node = cropRef.current
    if (!node) return
    const onWheel = (event: WheelEvent) => {
      const current = frameRef.current
      if (current.kind === 'totale' || current.kind === 'schulter' || current.kind === 'mimik') return
      event.preventDefault()
      const next = zoomFrame(current, event.deltaY > 0 ? 1.06 : 0.94)
      setLive(next)
      saveFrameRef.current(next)
    }
    node.addEventListener('wheel', onWheel, { passive: false })
    return () => node.removeEventListener('wheel', onWheel)
  }, [url])

  const run = async (task: () => Promise<{ dialog: Dialog; board: FilmStoryboard }>) => {
    setBusy(true)
    setError('')
    try {
      const result = await task()
      onUpdated(result.dialog, result.board)
      return true
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Grundbild ist fehlgeschlagen.')
      return false
    } finally {
      setBusy(false)
    }
  }

  // Mit Kritik überlegt zuerst die Regie. Ohne Kritik: einfach nochmals malen.
  const [regieAsk, setRegieAsk] = useState('')
  const redoBase = () => {
    const note = baseNote.trim()
    if (note) {
      setRegieAsk(note)
      setBaseNote('')
      return
    }
    void run(() => api.ai.filmStageSceneBeautify(dialog.id, panel.id, ''))
  }
  const regieCard = regieAsk ? (
    <FilmRegieFix
      dialog={dialog}
      board={board}
      target={{ kind: 'grundbild', panelId: panel.id }}
      note={regieAsk}
      onUpdated={onUpdated}
      onClose={() => setRegieAsk('')}
    />
  ) : null

  const saveFrame = (next: StageFrame) => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      void api.ai
        .filmStageFrame(dialog.id, panel.id, next)
        .then((result) => onUpdated(result.dialog, result.board))
        .catch((err) => setError(err instanceof Error ? err.message : 'Der Ausschnitt konnte nicht gespeichert werden.'))
    }, 400)
  }
  saveFrameRef.current = saveFrame

  const paintBase = () => {
    if (!drawn.url) {
      setError(STAGE_PLACE_MISSING)
      return
    }
    void run(() => api.ai.filmStageSceneBeautify(dialog.id, panel.id))
  }

  const uploadOwnBase = (file: File | undefined) => {
    if (!file) return
    void run(async () => {
      const dataUrl = await readImageFileAsDataUrl(file)
      return api.ai.filmStageSceneUpload(dialog.id, panel.id, dataUrl)
    })
  }

  const baseFileInput = (
    <input
      ref={baseFileRef}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      hidden
      onChange={(event) => {
        const file = event.target.files?.[0]
        event.target.value = ''
        uploadOwnBase(file)
      }}
    />
  )

  const baseUploadRow = (
    <>
      {baseFileInput}
      <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={() => baseFileRef.current?.click()}>
        {t('board.baseUpload')}
      </button>
      <HelpInfo topic="uploadBase" vars={{ cost: formatCostAbout(timesPrice(1, 'peopleLook'), t) }} />
      {accepted ? (
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          disabled={busy}
          onClick={() => void downloadImageUrl(accepted, `${panel.id}-grundbild.png`)}
        >
          {t('board.download')}
        </button>
      ) : null}
    </>
  )

  const acceptBase = async () => {
    setBusy(true)
    setError('')
    try {
      const accepted = await api.ai.filmStageSceneBeautifyAccept(dialog.id, panel.id)
      onUpdated(accepted.dialog, accepted.board)
      try {
        const found = await api.ai.filmStageScenePeople(dialog.id, panel.id)
        onUpdated(found.dialog, found.board)
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Die Personen im Grundbild wurden nicht gefunden. Der Ausschnitt bleibt bei der Puppe.',
        )
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Grundbild ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const choose = (value: string) => {
    let next: StageFrame = { kind: 'totale', x: 0, y: 0, w: 1, h: 1 }
    if (value === 'halbnah') {
      const marked = { ...panel, stageFrame: { kind: 'halbnah' as const, x: 0, y: 0, w: 1, h: 1 } }
      next = frameForPanel(dialog, { ...board, panels: board.panels.map((item) => (item.id === panel.id ? marked : item)) }, marked)
    } else if (value.startsWith('nah:')) {
      const name = value.slice(4)
      const marked = { ...panel, stageFrame: { kind: 'nah' as const, name, x: 0, y: 0, w: 1, h: 1 } }
      next = frameForPanel(dialog, { ...board, panels: board.panels.map((item) => (item.id === panel.id ? marked : item)) }, marked)
    } else if (value.startsWith('schulter:')) {
      const name = value.slice('schulter:'.length)
      next = { kind: 'schulter', name, x: 0, y: 0, w: 1, h: 1 }
    } else if (value.startsWith('mimik:')) {
      const [, name, mood] = value.split(':')
      if (mood === 'spricht' || mood === 'hoert' || mood === 'denkt') {
        next = { kind: 'mimik', name, mood, x: 0, y: 0, w: 1, h: 1 }
      }
    }
    const fresh: StageFrame = {
      kind: next.kind,
      ...(next.name ? { name: next.name } : {}),
      ...(next.mood ? { mood: next.mood } : {}),
      x: next.x,
      y: next.y,
      w: next.w,
      h: next.h,
      hand: true,
    }
    setLive(fresh)
    saveFrame(fresh)
  }

  const paintShoulders = async (only?: string) => {
    if (humans.length !== 2) {
      setError('Blickwinkel über die Schulter gibt es bei zwei Personen.')
      return
    }
    const pair = shoulderViews(boxesForShoulder(master?.stagePeopleBoxes ?? [], humans))
    if (pair.length !== 2) {
      setError('Zuerst unter Mehr die Personen im Grundbild finden.')
      return
    }
    const faces = only ? pair.filter((view) => sameFigureName(view.faceName, only)) : pair
    setBusy(true)
    setError('')
    try {
      for (const view of faces) {
        const result = await api.ai.filmStageShoulder(
          dialog.id,
          panel.id,
          view.faceName,
          shoulderNotes[view.faceName],
        )
        onUpdated(result.dialog, result.board)
        setShoulderNotes((prev) => ({ ...prev, [view.faceName]: '' }))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Der Blickwinkel ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const paintMimic = async () => {
    if (!mimicN) return
    const cents = mimicCostRappen(mimicN)
    const ok = await confirmCost({
      title: t('board.mimic', { n: mimicN }),
      description: t('board.mimicCost', { n: mimicN, cents }),
      items: [{ label: t('board.mimic', { n: mimicN }), amount: t('board.mimicCost', { n: mimicN, cents }) }],
      totalHint: t('board.mimicCost', { n: mimicN, cents }),
    })
    if (!ok) return
    const wanted = mimicPending
    setBusy(true)
    setError('')
    try {
      let peopleBoxes = master?.stagePeopleBoxes ?? []
      const names = [...new Set(wanted.map((job) => job.name))]
      const stillMissing = (boxes: typeof peopleBoxes) =>
        names.filter((name) => !boxesForMimic(boxes, [name]).length)
      let missing = stillMissing(peopleBoxes)
      if (missing.length) {
        try {
          const found = await api.ai.filmStageScenePeople(dialog.id, panel.id)
          onUpdated(found.dialog, found.board)
          const holder =
            sceneMaster(dialog, found.board, panel.id) ??
            found.board.panels.find((item) => item.id === panel.id)
          peopleBoxes = holder?.stagePeopleBoxes ?? []
          missing = stillMissing(peopleBoxes)
        } catch (err) {
          if (!boxesForMimic(peopleBoxes, names).length) throw err
        }
      }
      const ready = wanted.filter((job) => boxesForMimic(peopleBoxes, [job.name]).length)
      if (!ready.length) {
        const who = (missing.length ? missing : names).join(', ')
        const verb = (missing.length ? missing : names).length === 1 ? 'wurde' : 'wurden'
        setError(`${who} ${verb} im Grundbild nicht gefunden.`)
        return
      }
      for (const job of ready) {
        const result = await api.ai.filmStageMimic(dialog.id, panel.id, job.name, job.mood)
        onUpdated(result.dialog, result.board)
      }
      const laid = await api.ai.filmStageMimicPlan(dialog.id, panel.id)
      onUpdated(laid.dialog, laid.board)
      if (missing.length) {
        const verb = missing.length === 1 ? 'wurde' : 'wurden'
        setError(`${missing.join(', ')} ${verb} im Grundbild nicht gefunden. Die anderen sind gemalt.`)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Mimik ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  const layMimic = () => {
    void run(() => api.ai.filmStageMimicPlan(dialog.id, panel.id))
  }

  const livingJobsAll = (master?.stageMimicShots?.length ?? 0) > 0
    ? [
        ...livingJobs(
          master?.stageMimicShots,
          (name) => !isAnimalFigure(dialog, name),
        ),
        ...cast.speakers
          .filter((name) => !isAnimalFigure(dialog, name))
          .map((name) => ({ name, mood: 'spricht' as const, part: 'mouth' as const })),
      ]
    : []
  // Nur was noch fehlt: ein zweiter Klick malt nicht alles noch einmal.
  const livingJobsHere = livingJobsAll.filter(
    (job) => !livingJobDone(job, master?.stageMimicShots, master?.stageBenchMouths, sameFigureName),
  )
  const livingN =
    livingJobsHere.length + livingJobsHere.filter((job) => job.part === 'mouth').length
  const paintLiving = async () => {
    if (livingN < 1) return
    const livingCost = livingCostFromJobs(livingJobsHere)
    const ok = await confirmCost({
      title: t('board.living', { n: livingN }),
      description: t('help.living.cost', { cost: formatCostAbout(livingCost.rappen, t) }),
      items: [
        ...(livingCost.lite
          ? [{ label: t('board.living', { n: livingCost.lite }), amount: formatCostAbout(timesPrice(livingCost.lite, 'imageLite1k'), t) }]
          : []),
        ...(livingCost.mouths
          ? [{ label: t('help.living.what'), amount: formatCostAbout(timesPrice(livingCost.mouths, 'mouth4k'), t) }]
          : []),
      ],
      totalHint: formatCostAbout(livingCost.rappen, t),
    })
    if (!ok) return
    setBusy(true)
    setError('')
    try {
      for (const job of livingJobsHere) {
        const result = await api.ai.filmStageLiving(dialog.id, panel.id, job.name, job.mood, job.part)
        onUpdated(result.dialog, result.board)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die lebendige Nahaufnahme ist fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }
  const mimicReady = (master?.stageMimicShots ?? []).some((shot) => shot.url?.trim())
  const livingButton = livingN > 0 ? (
    <>
      <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy} onClick={() => void paintLiving()}>
        {busy ? t('board.drawing') : t('board.living', { n: livingN })}
      </button>
      <HelpInfo topic="living" vars={{ cost: formatCostAbout(livingCostFromJobs(livingJobsHere).rappen, t) }} />
    </>
  ) : null

  const value =
    frame.kind === 'nah' && frame.name
      ? `nah:${canonicalThingName(frame.name)}`
      : frame.kind === 'schulter' && frame.name
        ? `schulter:${frame.name}`
        : frame.kind === 'mimik' && frame.name && frame.mood
          ? `mimik:${frame.name}:${frame.mood}`
          : frame.kind
  const view = frameViewPercents(showFrame)

  if (variant === 'card') {
    if (!isMaster || (!pending && !accepted)) return null
    if (tools === 'mimic' && (!accepted || pending)) return null
    return (
      <div className="film-scene-master-tools">
        {tools !== 'mimic' && groundBrief ? (
          <FilmBriefCard
            dialog={dialog}
            master={panel}
            brief={groundBrief}
            disabled={disabled || busy}
            confirmCost={confirmCost}
            onUpdated={onUpdated}
          />
        ) : null}
        {tools !== 'mimic' && pending ? (
          <div className="film-beautify-proposal">
            <p className="muted">{t('board.suggest')}</p>
            <SmallImg src={pending} alt={t('board.suggestAlt')} />
            <div className="film-beautify-actions">
              <button type="button" className="btn btn-primary" disabled={disabled || busy} onClick={() => void acceptBase()}>
                {t('board.take')}
              </button>
              <div className="redo-fix">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={disabled || busy}
                  onClick={redoBase}
                >
                  {t('board.again')}
                </button>
                <RedoFix value={baseNote} disabled={disabled || busy} onChange={setBaseNote} />
              </div>
              <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={() => void run(() => api.ai.filmStageSceneBeautifyDiscard(dialog.id, panel.id))}>
                {t('board.drop')}
              </button>
            </div>
          </div>
        ) : tools !== 'mimic' ? (
          <div className="redo-fix">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={disabled || busy}
              onClick={redoBase}
            >
              {t('board.again')}
            </button>
            <RedoFix value={baseNote} disabled={disabled || busy} onChange={setBaseNote} />
          </div>
        ) : null}
        {tools !== 'pictures' && accepted && !pending && cast.mimic && mimicN > 0 ? (
          <>
            <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy} onClick={() => void paintMimic()}>
              {busy ? t('board.drawing') : t('board.mimic', { n: mimicN })}
            </button>
            <HelpInfo topic="mimic" vars={{ cost: formatCostAbout(mimicCostRappen(mimicN), t) }} />
          </>
        ) : null}
        {tools !== 'pictures' && accepted && !pending && mimicReady ? (
          <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy} onClick={layMimic}>
            {t('board.mimicLay')}
          </button>
        ) : null}
        {tools !== 'pictures' && accepted && !pending ? livingButton : null}
        {tools !== 'mimic' && accepted && !pending && cast.facing && humans.length === 2 ? (
          <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy} onClick={() => void paintShoulders()}>
            {busy ? t('board.drawing') : t('board.shoulderShort')}
          </button>
        ) : null}
        {tools !== 'mimic' && accepted && !pending ? (
          <FilmSceneViews
            dialog={dialog}
            board={board}
            master={panel}
            disabled={disabled || busy}
            compact
            confirmCost={confirmCost}
            onUpdated={onUpdated}
          />
        ) : null}
        {regieCard}
        {error ? <p className="redo-fix-error">{error}</p> : null}
        {costPending ? (
          <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
        ) : null}
      </div>
    )
  }

  return (
    <div className="film-scene-base">
      <label>
        {t('board.setting')}
        <select
          aria-label={t('board.setting')}
          value={value}
          disabled={disabled || busy}
          onChange={(event) => choose(event.target.value)}
        >
          <option value="totale">{t('board.shotWide')}</option>
          {people.map((name) => (
            <option key={name} value={`nah:${name}`}>
              {t('board.shotCloseOf', { name })}
            </option>
          ))}
          {thingNamesOnMaster(master?.stageThingBoxes ?? []).map((name) => (
            <option key={`ding-${name}`} value={`nah:${name}`}>
              {t('board.shotCloseOf', { name })}
            </option>
          ))}
          <option value="halbnah">{planPeople.length > 1 ? t('board.shotBoth') : t('board.shotMedium')}</option>
          {cast.mimic
            ? mimicNames.flatMap((name) =>
                MIMIC_MOODS.map((mood) => (
                  <option key={`mimik:${name}:${mood}`} value={`mimik:${name}:${mood}`}>
                    {t('board.shotFaceOf', {
                      name: `${name} ${
                        mood === 'spricht'
                          ? t('board.moodSpeak')
                          : mood === 'hoert'
                            ? t('board.moodListen')
                            : t('board.moodThink')
                      }`,
                    })}
                  </option>
                )),
              )
            : null}
          {cast.facing && humans.length === 2
            ? humans.map((name) => {
                const ready = Boolean(acceptedShoulderUrl(master?.stageShoulderShots, name))
                return (
                  <option key={`schulter:${name}`} value={`schulter:${name}`}>
                    {`${t('board.shotShoulderOf', { name })}${ready ? '' : t('board.notYetParen')}`}
                  </option>
                )
              })
            : null}
        </select>
      </label>
      {frame.kind === 'schulter' && !shotUrl ? <p className="muted">{t('board.notYet')}</p> : null}
      {frame.kind === 'mimik' && !mimicUrl ? <p className="muted">{t('board.notYet')}</p> : null}
      {showUrl ? (
        <div
          ref={cropRef}
          className="stage-frame"
          title={
            frame.kind === 'schulter'
              ? shotUrl
                ? t('board.shotShoulderOf', { name: frame.name ?? '' })
                : t('board.notYet')
              : frame.kind === 'totale'
                ? t('board.shotWide')
                : t('board.cropHint')
          }
          onPointerDown={(event) => {
            if (frame.kind === 'totale' || frame.kind === 'schulter') return
            const box = event.currentTarget.getBoundingClientRect()
            const startX = event.clientX
            const startY = event.clientY
            const start = frame
            const move = (ev: PointerEvent) => {
              const dx = ((ev.clientX - startX) / box.width) * start.w
              const dy = ((ev.clientY - startY) / box.height) * start.h
              const next = panFrame(start, dx, dy)
              setLive(next)
              saveFrame(next)
            }
            const up = () => {
              window.removeEventListener('pointermove', move)
              window.removeEventListener('pointerup', up)
            }
            window.addEventListener('pointermove', move)
            window.addEventListener('pointerup', up)
          }}
        >
          <SmallImg
            src={showUrl}
            alt={
              frame.kind === 'schulter'
                ? t('board.shotShoulderOf', { name: frame.name ?? '' })
                : frame.kind === 'totale'
                  ? t('board.shotWide')
                  : t('board.crop')
            }
            style={{ left: `${view.left}%`, top: `${view.top}%`, width: `${view.width}%`, height: `${view.height}%` }}
          />
        </div>
      ) : (
        <p className="muted">{t('board.cropWait')}</p>
      )}
      {isMaster && hideMasterTools && !accepted && !pending ? (
        <>
          <button type="button" className="btn btn-primary" disabled={disabled || busy} onClick={paintBase}>
            {busy ? t('board.drawing') : t('board.base')}
          </button>
          {baseUploadRow}
          <p className="muted">{t('board.baseHint')}</p>
        </>
      ) : null}
      {isMaster && !hideMasterTools ? (
        <>
          {groundBrief ? (
            <FilmBriefCard
            dialog={dialog}
            master={panel}
            brief={groundBrief}
            disabled={disabled || busy}
            confirmCost={confirmCost}
            onUpdated={onUpdated}
          />
          ) : null}
          <button type="button" className="btn btn-primary" disabled={disabled || busy} onClick={paintBase}>
            {busy ? t('board.drawing') : t('board.base')}
          </button>
          {baseUploadRow}
          <p className="muted">{t('board.baseHint')}</p>
          {pending ? (
            <div className="film-beautify-proposal">
              <p className="muted">{t('board.suggest')}</p>
              <SmallImg src={pending} alt={t('board.suggestAlt')} />
              <div className="film-beautify-actions">
                <button type="button" className="btn btn-primary" disabled={disabled || busy} onClick={() => void acceptBase()}>
                  {t('board.take')}
                </button>
                <div className="redo-fix">
                  <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={redoBase}>
                    {t('board.again')}
                  </button>
                  <RedoFix value={baseNote} disabled={disabled || busy} onChange={setBaseNote} />
                </div>
                <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={() => void run(() => api.ai.filmStageSceneBeautifyDiscard(dialog.id, panel.id))}>
                  {t('board.drop')}
                </button>
              </div>
            </div>
          ) : null}
          {accepted && !pending ? (
            <>
              <p className="muted">{t('board.baseDone')}</p>
              <div className="redo-fix">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={disabled || busy}
                  onClick={redoBase}
                >
                  {t('board.again')}
                </button>
                <RedoFix value={baseNote} disabled={disabled || busy} onChange={setBaseNote} />
              </div>
            </>
          ) : null}
          {tools !== 'pictures' && accepted && !pending && cast.mimic && mimicN > 0 ? (
            <>
              <button type="button" className="btn btn-primary" disabled={disabled || busy} onClick={() => void paintMimic()}>
                {busy ? t('board.drawing') : t('board.mimic', { n: mimicN })}
              </button>
              <HelpInfo topic="mimic" vars={{ cost: formatCostAbout(mimicCostRappen(mimicN), t) }} />
            </>
          ) : null}
          {tools !== 'pictures' && accepted && !pending && mimicReady ? (
            <button type="button" className="btn btn-secondary" disabled={disabled || busy} onClick={layMimic}>
              {t('board.mimicLay')}
            </button>
          ) : null}
          {tools !== 'pictures' && accepted && !pending ? livingButton : null}
          {tools !== 'mimic' && accepted && !pending && cast.facing && humans.length === 2 ? (
            <>
              {views.some((item) => {
                const shot = (master?.stageShoulderShots ?? []).find((entry) =>
                  sameFigureName(entry.faceName, item.faceName),
                )
                return Boolean(shot?.url?.trim() || shot?.pendingUrl?.trim())
              }) ? null : (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={disabled || busy}
                  onClick={() => void paintShoulders()}
                >
                  {busy ? t('board.drawing') : t('board.shoulderPaint')}
                </button>
              )}
              {views.map((item) => {
                const shot = (master?.stageShoulderShots ?? []).find((entry) =>
                  sameFigureName(entry.faceName, item.faceName),
                )
                const proposal = shot?.pendingUrl?.trim() || ''
                const kept = shot?.url?.trim() || ''
                if (proposal) {
                  return (
                    <div key={item.faceName} className="film-beautify-proposal">
                      <p className="muted">{t('board.shotShoulderOf', { name: item.faceName })}</p>
                      <SmallImg src={proposal} alt={t('board.shotShoulderOf', { name: item.faceName })} />
                      <div className="film-beautify-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={disabled || busy}
                          onClick={() =>
                            void run(() => api.ai.filmStageShoulderAccept(dialog.id, panel.id, item.faceName))
                          }
                        >
                          {t('board.take')}
                        </button>
                        <div className="redo-fix">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={disabled || busy}
                            onClick={() => void paintShoulders(item.faceName)}
                          >
                            {t('board.again')}
                          </button>
                          <RedoFix
                            value={shoulderNotes[item.faceName] ?? ''}
                            disabled={disabled || busy}
                            onChange={(value) =>
                              setShoulderNotes((prev) => ({ ...prev, [item.faceName]: value }))
                            }
                          />
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={disabled || busy}
                          onClick={() =>
                            void run(() => api.ai.filmStageShoulderDiscard(dialog.id, panel.id, item.faceName))
                          }
                        >
                          {t('board.drop')}
                        </button>
                      </div>
                    </div>
                  )
                }
                if (kept) {
                  return (
                    <div key={item.faceName} className="film-shoulder-kept">
                      <p className="muted">{t('board.shotShoulderOf', { name: item.faceName })}</p>
                      <SmallImg src={kept} alt={t('board.shotShoulderOf', { name: item.faceName })} />
                      <div className="film-beautify-actions">
                        <div className="redo-fix">
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={disabled || busy}
                            onClick={() => void paintShoulders(item.faceName)}
                          >
                            {t('board.again')}
                          </button>
                          <RedoFix
                            value={shoulderNotes[item.faceName] ?? ''}
                            disabled={disabled || busy}
                            onChange={(value) =>
                              setShoulderNotes((prev) => ({ ...prev, [item.faceName]: value }))
                            }
                          />
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          disabled={disabled || busy}
                          onClick={() =>
                            void run(() => api.ai.filmStageShoulderRemove(dialog.id, panel.id, item.faceName))
                          }
                        >
                          {t('board.remove')}
                        </button>
                      </div>
                    </div>
                  )
                }
                return (
                  <button
                    key={item.faceName}
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || busy}
                    onClick={() => void paintShoulders(item.faceName)}
                  >
                    {busy ? t('board.drawing') : t('board.shoulderOne', { name: item.faceName })}
                  </button>
                )
              })}
            </>
          ) : null}
          {tools !== 'mimic' && accepted && !pending ? (
            <FilmSceneViews
              dialog={dialog}
              board={board}
              master={panel}
              disabled={disabled || busy}
              confirmCost={confirmCost}
              onUpdated={onUpdated}
            />
          ) : null}
        </>
      ) : (
        <p className="muted">{t('board.baseAll')}</p>
      )}
      {regieCard}
      {error ? <p className="alert alert-error">{error}</p> : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </div>
  )
}

const peopleFindListeners = new Set<(busy: boolean) => void>()
let peopleFindBusy = false

function setPeopleFindBusy(next: boolean) {
  peopleFindBusy = next
  for (const listen of peopleFindListeners) listen(next)
}

export function FilmScenePeopleButton({
  dialogId,
  panelId,
  disabled,
  onUpdated,
}: {
  dialogId: string
  panelId: string
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  const [others, setOthers] = useState(peopleFindBusy)
  const [error, setError] = useState('')
  useEffect(() => {
    peopleFindListeners.add(setOthers)
    return () => {
      peopleFindListeners.delete(setOthers)
    }
  }, [])
  return (
    <div className="film-scene-people">
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled || busy || others}
        onClick={() => {
          if (peopleFindBusy || disabled) return
          setPeopleFindBusy(true)
          setBusy(true)
          setError('')
          void api.ai
            .filmStageScenePeople(dialogId, panelId)
            .then((result) => onUpdated(result.dialog, result.board))
            .catch((err) =>
              setError(err instanceof Error ? err.message : t('board.findFail')),
            )
            .finally(() => {
              setBusy(false)
              setPeopleFindBusy(false)
            })
        }}
      >
        {busy ? t('board.findBusy') : t('board.findPeople')}
      </button>
      {error ? <p className="alert alert-error">{error}</p> : null}
    </div>
  )
}
