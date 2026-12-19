import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { stageCatalog } from '../../shared/film-stage-places'
import {
  formatPlanActions,
  formatPlanWho,
  mergePlanDrafts,
  PARK_KITCHEN_DIALOG_ID,
  parkKitchenPending,
  parsePlanPeople,
  scenePlanRows,
  stageStoryCast,
  stageWasTouched,
  touchedPlanQuestion,
  type ScenePlanRow,
} from '../../shared/film-stage-plan'
import { stillPackNumber } from '../../shared/film-still-pack'
import { eveningAnchor } from '../../shared/film-evening'
import {
  cameraChoicesFor,
  encodeCameraShot,
  shotWorldsOf,
  type CameraShot,
} from '../../shared/film-kamera-regie'
import { useI18n } from '../i18n/I18nContext'
import type { MessageKey } from '../i18n/messages'
import { dialogLinesOnPanel, type FilmStoryboard } from '../../shared/film-storyboard'
import { inferDialogLineKind, type DialogLine } from '../../shared/types'

type Draft = { placeKey: string; who: string; actions: string }

function lineWho(line: DialogLine): string {
  const kind = inferDialogLineKind(line)
  if (kind === 'narrator') return 'Erzähler'
  if (kind === 'action') return 'Handlung'
  return (line.speaker || '').trim() || 'Rede'
}

function shotLabel(
  shot: CameraShot,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const mood =
    shot.mood === 'hoert' ? t('plan.moodListen') : shot.mood === 'denkt' ? t('plan.moodThink') : t('plan.moodSpeak')
  if (shot.kind === 'totale') return t('plan.shotTotale')
  if (shot.kind === 'halbnah') return t('plan.shotHalbnah', { a: shot.a ?? '', b: shot.b ?? '' })
  if (shot.kind === 'nah') return t('plan.shotNah', { a: shot.a ?? '' })
  if (shot.kind === 'ding') return t('plan.shotDing', { thing: shot.thing ?? '' })
  if (shot.kind === 'mimik') return t('plan.shotMimik', { a: shot.a ?? '', mood })
  if (shot.kind === 'schwenk') return t('plan.shotSchwenk', { von: shot.von ?? '', nach: shot.nach ?? '' })
  if (shot.richtung === 'raus') return t('plan.shotZoomOut', { auf: shot.auf ?? '' })
  return t('plan.shotZoomIn', { auf: shot.auf ?? '' })
}

function draftsFrom(rows: ScenePlanRow[]): Record<string, Draft> {
  const out: Record<string, Draft> = {}
  for (const row of rows) {
    out[row.panelId] = {
      placeKey: row.placeKey,
      who: formatPlanWho(row.people),
      actions: formatPlanActions(row.people),
    }
  }
  return out
}

function rowsFromDrafts(
  order: ScenePlanRow[],
  drafts: Record<string, Draft>,
  cast: string[],
): ScenePlanRow[] {
  return order.map((row) => {
    const draft = drafts[row.panelId]
    if (!draft) return row
    return {
      panelId: row.panelId,
      placeKey: draft.placeKey,
      people: parsePlanPeople(draft.who, draft.actions, cast),
    }
  })
}

export function FilmScenePlan({
  dialog,
  board,
  disabled,
  onUpdated,
}: {
  dialog: Dialog
  board: FilmStoryboard
  disabled?: boolean
  onUpdated: (dialog: Dialog, board: FilmStoryboard) => void
}) {
  const { t } = useI18n()
  const places = stageCatalog(dialog)
  const cast = useMemo(() => stageStoryCast(dialog, board), [dialog, board])
  const planned = scenePlanRows(dialog, board)
  const serverKey = JSON.stringify(dialog.stageScenePlan ?? null)
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => draftsFrom(planned.rows))
  const draftsRef = useRef(drafts)
  const serverDraftsRef = useRef(drafts)
  const focusRef = useRef('')
  const kitchenOnce = useRef(false)
  const [source, setSource] = useState(planned.source)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [ask, setAsk] = useState('')
  const tail = useRef<Promise<unknown>>(Promise.resolve())

  const enqueue = <T,>(job: () => Promise<T>): Promise<T> => {
    const run = tail.current.then(job, job)
    tail.current = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  const putDraft = (panelId: string, draft: Draft) => {
    const next = { ...draftsRef.current, [panelId]: draft }
    draftsRef.current = next
    setDrafts(next)
  }

  const panelKey = board.panels.map((panel) => panel.id).join('|')
  useEffect(() => {
    const next = scenePlanRows(dialog, board)
    const fresh = draftsFrom(next.rows)
    const merged = mergePlanDrafts(fresh, draftsRef.current, serverDraftsRef.current, focusRef.current)
    serverDraftsRef.current = fresh
    if (JSON.stringify(merged) !== JSON.stringify(draftsRef.current)) {
      draftsRef.current = merged
      setDrafts(merged)
    }
    setSource(next.source)
  }, [serverKey, panelKey, dialog, board])

  useEffect(() => {
    if (disabled || dialog.id !== PARK_KITCHEN_DIALOG_ID || kitchenOnce.current || focusRef.current) return
    if (!parkKitchenPending(dialog, board)) return
    const ids = board.panels.slice(8, 14).map((panel) => panel.id)
    if (ids.length < 6) return
    kitchenOnce.current = true
    const rows = scenePlanRows(dialog, board).rows
    void enqueue(async () => {
      setBusy('anwenden')
      setError('')
      try {
        const result = await api.ai.filmStagePlanApply(dialog.id, rows, true, ids)
        onUpdated(result.dialog, result.board)
      } catch (err) {
        kitchenOnce.current = false
        setError(err instanceof Error ? err.message : t('plan.applyError'))
      } finally {
        setBusy('')
      }
    })
  }, [dialog, board, disabled, serverKey])

  const liveRows = () => rowsFromDrafts(planned.rows, draftsRef.current, cast)
  const { lines: shotLines, worlds: shotWorlds } = useMemo(() => shotWorldsOf(dialog, board), [dialog, board])

  const save = (nextRows: ScenePlanRow[], nextSource: 'regel' | 'gelesen') =>
    enqueue(async () => {
      setError('')
      const result = await api.ai.filmStagePlanSave(dialog.id, nextSource, nextRows)
      onUpdated(result.dialog, result.board)
    })

  const readStory = () =>
    enqueue(async () => {
      setBusy('lesen')
      setError('')
      setAsk('')
      try {
        const result = await api.ai.filmStagePlanRead(dialog.id)
        onUpdated(result.dialog, result.board)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Die Geschichte liess sich nicht lesen.')
      } finally {
        setBusy('')
      }
    })

  const planCamera = () =>
    enqueue(async () => {
      setBusy('kamera')
      setError('')
      setAsk('')
      try {
        const result = await api.ai.filmStageShot(dialog.id)
        onUpdated(result.dialog, result.board)
      } catch (err) {
        setError(err instanceof Error ? err.message : t('plan.directError'))
      } finally {
        setBusy('')
      }
    })

  const saveCamera = (lineId: string, shot: CameraShot) =>
    enqueue(async () => {
      setError('')
      const result = await api.ai.filmStageShotSave(dialog.id, lineId, shot)
      onUpdated(result.dialog, result.board)
    })

  const apply = (includeTouched: boolean, keepAsk = false) =>
    enqueue(async () => {
      setBusy('anwenden')
      setError('')
      if (!keepAsk) setAsk('')
      try {
        const result = await api.ai.filmStagePlanApply(dialog.id, liveRows(), includeTouched)
        onUpdated(result.dialog, result.board)
      } catch (err) {
        setError(err instanceof Error ? err.message : t('plan.applyError'))
      } finally {
        setBusy('')
      }
    })

  const startApply = () => {
    const rows = liveRows()
    const question = touchedPlanQuestion(board, rows)
    if (!question) {
      void apply(true)
      return
    }
    const free = rows.some((row) => {
      const panel = board.panels.find((item) => item.id === row.panelId)
      return Boolean(panel && !stageWasTouched(panel, row.placeKey))
    })
    if (free) {
      setAsk(`${question} Die übrigen Bilder werden jetzt gesetzt.`)
      void apply(false, true)
      return
    }
    setAsk(`${question} Diese Bilder bleiben, bis du «Auch diese ändern» drückst.`)
  }

  return (
    <section id={eveningAnchor('plan')} className="film-scene-plan">
      <h2>{t('plan.title')}</h2>
      <p className="muted">
        {source === 'gelesen' ? t('plan.read') : t('plan.simple')} {t('plan.noImage')}
      </p>
      <div className="film-scene-plan-scroll">
        <table>
          <thead>
            <tr>
              <th>{t('plan.picture')}</th>
              <th>{t('plan.place')}</th>
              <th>{t('plan.who')}</th>
              <th>{t('plan.pose')}</th>
              <th>{t('plan.camera')}</th>
            </tr>
          </thead>
          <tbody>
            {planned.rows.map((row) => {
              const draft = drafts[row.panelId] ?? {
                placeKey: row.placeKey,
                who: formatPlanWho(row.people),
                actions: formatPlanActions(row.people),
              }
              const panel = board.panels.find((item) => item.id === row.panelId)
              const number = panel ? stillPackNumber(board, panel) : 0
              const panelLines = panel ? dialogLinesOnPanel(panel, dialog) : []
              const fallbackWorld = {
                sceneKey: '1',
                people: row.people.map((person) => person.name),
                things: (panel?.stageThingBoxes ?? []).map((item) => item.name),
                speakers: [],
              }
              return (
                <tr key={row.panelId}>
                  <th>{t('plan.pictureN', { n: number })}</th>
                  <td>
                    <select
                      aria-label={t('plan.placeOf', { n: number })}
                      value={places.some((place) => place.key === draft.placeKey) ? draft.placeKey : ''}
                      disabled={disabled || busy !== ''}
                      onFocus={() => {
                        focusRef.current = row.panelId
                      }}
                      onChange={(event) => putDraft(row.panelId, { ...draft, placeKey: event.target.value })}
                      onBlur={() => {
                        if (focusRef.current === row.panelId) focusRef.current = ''
                        void save(liveRows(), source).catch((err) =>
                          setError(err instanceof Error ? err.message : t('plan.saveError')),
                        )
                      }}
                    >
                      {places.some((place) => place.key === draft.placeKey) ? null : <option value="">{t('plan.place')}</option>}
                      {places.map((place) => (
                        <option key={place.key} value={place.key}>
                          {place.label}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input
                      aria-label={t('plan.whoOn', { n: number })}
                      value={draft.who}
                      disabled={disabled || busy !== ''}
                      onFocus={() => {
                        focusRef.current = row.panelId
                      }}
                      onChange={(event) => putDraft(row.panelId, { ...draft, who: event.target.value })}
                      onBlur={() => {
                        if (focusRef.current === row.panelId) focusRef.current = ''
                        const current = draftsRef.current[row.panelId] ?? draft
                        const people = parsePlanPeople(current.who, current.actions, cast)
                        const typed = current.who.split(/[,;\n]+/).filter((part) => part.trim()).length
                        const warning =
                          people.length < typed ? 'Nur Figuren der Geschichte. Unbekannte Namen fallen weg.' : ''
                        void save(liveRows(), source)
                          .then(() => {
                            if (warning) setError(warning)
                          })
                          .catch((err) =>
                            setError(err instanceof Error ? err.message : t('plan.saveError')),
                          )
                      }}
                    />
                  </td>
                  <td>
                    <textarea
                      aria-label={t('plan.poseOn', { n: number })}
                      rows={Math.max(2, row.people.length || 2)}
                      value={draft.actions}
                      disabled={disabled || busy !== ''}
                      onFocus={() => {
                        focusRef.current = row.panelId
                      }}
                      onChange={(event) => putDraft(row.panelId, { ...draft, actions: event.target.value })}
                      onBlur={() => {
                        if (focusRef.current === row.panelId) focusRef.current = ''
                        void save(liveRows(), source).catch((err) =>
                          setError(err instanceof Error ? err.message : t('plan.saveError')),
                        )
                      }}
                    />
                  </td>
                  <td>
                    <div className="film-scene-plan-camera">
                      {panelLines.map((line) => {
                        const sceneKey = shotLines.find((item) => item.id === line.id)?.sceneKey
                        const world = shotWorlds.find((item) => item.sceneKey === sceneKey) ?? fallbackWorld
                        const choices = cameraChoicesFor(world)
                        const stored = dialog.stageShotPlan?.lines?.[line.id]
                        const cameraValue = stored ? encodeCameraShot(stored) : ''
                        const who = lineWho(line)
                        return (
                          <label key={line.id}>
                            <span className="muted">{who}</span>
                            <select
                              aria-label={t('plan.cameraOnLine', { who })}
                              value={choices.some((item) => item.value === cameraValue) ? cameraValue : ''}
                              disabled={disabled || busy !== ''}
                              onChange={(event) => {
                                const picked = choices.find((item) => item.value === event.target.value)
                                if (!picked) return
                                void saveCamera(line.id, picked.shot).catch((err) =>
                                  setError(err instanceof Error ? err.message : t('plan.saveError')),
                                )
                              }}
                            >
                              {cameraValue && !choices.some((item) => item.value === cameraValue) ? (
                                <option value={cameraValue}>{stored ? shotLabel(stored, t) : t('plan.camera')}</option>
                              ) : (
                                <option value="">{t('plan.camera')}</option>
                              )}
                              {choices.map((choice) => (
                                <option key={choice.value} value={choice.value}>
                                  {shotLabel(choice.shot, t)}
                                </option>
                              ))}
                            </select>
                          </label>
                        )
                      })}
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {ask ? (
        <div className="film-scene-plan-ask alert alert-warn">
          <p>{ask}</p>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy !== ''} onClick={() => void apply(true)}>
            {t('plan.changeThese')}
          </button>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy !== ''} onClick={() => setAsk('')}>
            {t('plan.keepThese')}
          </button>
        </div>
      ) : null}
      <div className="film-scene-plan-actions">
        <button type="button" className="btn btn-secondary" disabled={disabled || busy !== ''} onClick={() => void readStory()}>
          {busy === 'lesen' ? t('plan.reading') : source === 'gelesen' ? t('plan.readAgain') : t('plan.readOnce')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={disabled || busy !== ''} onClick={startApply}>
          {busy === 'anwenden' ? t('plan.applying') : t('plan.applyAll')}
        </button>
        <button type="button" className="btn btn-secondary" disabled={disabled || busy !== ''} onClick={() => void planCamera()}>
          {busy === 'kamera' ? t('plan.directing') : t('plan.direct')}
        </button>
      </div>
      {error ? <p className="alert alert-error">{error}</p> : null}
    </section>
  )
}
