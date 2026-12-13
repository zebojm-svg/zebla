import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client'
import { CompositeCanvas, type LayerAnimation, type LayerImage } from './CompositeCanvas'
import type { Dialog } from '../types'
import { isNarratorName, isStageSpeaker } from '../../shared/types'
import { sameFigureName, shownPlacementAction, type StageFigurePosePlan } from '../../shared/film-figure-sheet'
import { wearColorsFor } from '../../shared/film-figure-look'
import { personFieldAction } from '../../shared/film-stage-plan'
import { frameViewPercents, sharedPlacements, watchPicture } from '../../shared/film-stage-scene'
import { objectNotesForPicture } from '../../shared/film-stage-beautify'
import { resolveStagePlace, shownPlaceKey, type StagePlaceRef } from '../../shared/film-stage-places'
import type { ScenePlanRow } from '../../shared/film-stage-plan'
import { stageSuggestionDe, suggestPeopleForLine } from '../../shared/film-stage-suggest'
import type { FilmPlacement, FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import { SmallImg } from './SmallImg'
import {
  ARRANGE_CANVAS,
  arrangeLayersFromPanel,
  placementFromVisualMove,
  arrangeShouldTakeServer,
  layerIdToPlacement,
  movePlacementByPixels,
  panelHasStagePicture,
  panelWatchUrl,
  placementsToUpdates,
  scalePlacement,
} from '../../shared/film-still-arrange'

type Props = {
  dialogId: string
  panel: FilmStoryboardPanel
  interactive?: boolean
  figurePoses?: StageFigurePosePlan[] | null
  propNames?: string[]
  lineText?: string
  speaker?: string
  cast?: string[]
  places?: StagePlaceRef[]
  rooms?: Array<{ key: string; imageUrl?: string }>
  actionText?: string
  planned?: ScenePlanRow
  stageLooks?: Dialog['stageLooks']
  /** Erstes Bild der Szene. Seine Lage gilt, bis dieses Bild eigene Lage hat. */
  sceneMaster?: FilmStoryboardPanel
  scenePlanned?: ScenePlanRow
  sceneSize?: number
  /** Anschauen: schönes Bild oder die Bühne, ohne Werkstatt. */
  watch?: boolean
  onUpdated?: (dialog: Dialog, board: FilmStoryboard) => void
}

function toCanvasLayers(
  panel: FilmStoryboardPanel,
  dialogId: string,
  stageLooks: Dialog['stageLooks'],
  planned?: ScenePlanRow,
): LayerImage[] {
  const wear = wearColorsFor(
    { id: dialogId, stageLooks },
    panel.placements.map((pl) => pl.name),
  )
  const poses = (planned?.people ?? []).map((person) => ({ name: person.name, pose: person.pose }))
  return arrangeLayersFromPanel(panel, undefined, undefined, wear, poses).map((l) => ({ ...l }))
}

/** Was Abspielen zeigt: Grundbild mit Ausschnitt, Schulter-Bild, oder das Einzelbild. */
export function FilmWatchStill({
  dialog,
  board,
  panel,
}: {
  dialog: Dialog
  board: FilmStoryboard
  panel: FilmStoryboardPanel
}) {
  const shot = watchPicture(dialog, board, panel)
  if (!shot.url) return null
  const box = frameViewPercents(shot.frame)
  return (
    <div className="stage-frame">
      <SmallImg
        src={shot.url}
        alt={panel.caption || 'Bild'}
        style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}
      />
    </div>
  )
}

export function FilmStillPicture({
  dialogId,
  panel,
  interactive = false,
  figurePoses,
  propNames,
  lineText,
  speaker,
  cast,
  places,
  rooms,
  actionText,
  planned,
  stageLooks,
  sceneMaster,
  scenePlanned,
  sceneSize,
  watch = false,
  onUpdated,
}: Props) {
  const stageLayers = arrangeLayersFromPanel(panel)
  const hasStage = stageLayers.some((layer) => layer.id === 'bg' || layer.id.startsWith('fig-'))
  const watchUrl = panelWatchUrl(panel)

  if (watch) {
    if (watchUrl) {
      return <SmallImg className="film-watch-still" src={watchUrl} alt={panel.caption || 'Bild'} />
    }
    if (hasStage || panelHasStagePicture(panel)) {
      return (
        <FilmStillArrange
          dialogId={dialogId}
          panel={panel}
          interactive={false}
          watch
          planned={planned}
          stageLooks={stageLooks}
        />
      )
    }
    return <div className="film-still-placeholder">Noch kein Bild</div>
  }

  if (hasStage) {
    return (
      <div className="film-still-workshop">
        <p className="muted film-arrange-hint">Bühne — Raum und Figuren. Das ist das Bild.</p>
        <FilmStillArrange
          dialogId={dialogId}
          panel={panel}
          interactive={interactive}
          figurePoses={figurePoses}
          propNames={propNames}
          lineText={lineText}
          speaker={speaker}
          cast={cast}
          places={places}
          rooms={rooms}
          actionText={actionText}
          planned={planned}
          stageLooks={stageLooks}
          sceneMaster={sceneMaster}
          scenePlanned={scenePlanned}
          sceneSize={sceneSize}
          onUpdated={onUpdated}
        />
      </div>
    )
  }
  return (
    <div>
      {panel.stillUrl ? (
        <div className="film-still-flat">
          <p className="muted film-arrange-hint">
            Früheres gemaltes Bild. Die Bühne (Raum und Figuren) ist hier noch leer.
          </p>
          <SmallImg src={panel.stillUrl} alt={panel.caption} />
        </div>
      ) : !interactive ? (
        <div className="film-still-placeholder">Bühne leer</div>
      ) : null}
      {interactive ? (
        <FilmStillArrange
          dialogId={dialogId}
          panel={panel}
          interactive
          figurePoses={figurePoses}
          propNames={propNames}
          lineText={lineText}
          speaker={speaker}
          cast={cast}
          places={places}
          rooms={rooms}
          actionText={actionText}
          planned={planned}
          stageLooks={stageLooks}
          sceneMaster={sceneMaster}
          scenePlanned={scenePlanned}
          sceneSize={sceneSize}
          onUpdated={onUpdated}
        />
      ) : null}
    </div>
  )
}

export function FilmStillArrange({
  dialogId,
  panel,
  interactive = true,
  figurePoses,
  propNames,
  lineText,
  speaker,
  cast,
  places,
  rooms,
  actionText,
  planned,
  stageLooks,
  sceneMaster,
  scenePlanned,
  sceneSize = 1,
  watch = false,
  onUpdated,
}: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const [local, setLocal] = useState(panel)
  const [suggestBusy, setSuggestBusy] = useState(false)
  const [suggestError, setSuggestError] = useState('')
  const [addingPlace, setAddingPlace] = useState(false)
  const [newPlace, setNewPlace] = useState('')
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null)
  const [sheetNote, setSheetNote] = useState('')
  const saveTimer = useRef<number | null>(null)
  const saveInFlight = useRef(0)
  const dragging = useRef(false)
  const epoch = useRef(0)
  const panelRef = useRef(panel)
  panelRef.current = panel
  const localRef = useRef(panel)
  localRef.current = local

  const placeSynced = useRef('')
  const saveOpen = () => saveTimer.current !== null || saveInFlight.current > 0

  const takeServerIfIdle = () => {
    if (!arrangeShouldTakeServer({ dragging: dragging.current, saveOpen: saveOpen() })) return
    setLocal(panelRef.current)
  }

  useEffect(() => {
    const next = panelRef.current
    const structure = (item: FilmStoryboardPanel) =>
      [
        item.stagePlaceKey ?? '',
        item.background.imageUrl ?? '',
        ...item.placements.map((pl) => `${pl.name}:${pl.poseId}:${pl.imageUrl ?? ''}`),
      ].join('|')
    if (structure(next) !== structure(localRef.current) || arrangeShouldTakeServer({ dragging: dragging.current, saveOpen: saveOpen() })) {
      setLocal(next)
    }
  }, [panel])

  useEffect(() => {
    if (!interactive) return
    const key = shownPlaceKey(local, places ?? [], planned?.placeKey)
    if (!key) return
    const stored = local.stagePlaceKey?.trim() ?? ''
    const plate = (rooms ?? []).find((room) => room.key === key)?.imageUrl?.trim() ?? ''
    const needsKey = stored !== key
    const needsPlate = Boolean(plate) && local.background.imageUrl !== plate
    if (!needsKey && !needsPlate) return
    const mark = `${local.id}|${key}|${plate}`
    if (placeSynced.current === mark) return
    placeSynced.current = mark
    void choosePlace({ placeKey: key })
  }, [interactive, local.id, local.stagePlaceKey, local.background.imageUrl, rooms, places, planned?.placeKey])

  const dirty = useRef(false)
  const seenPanel = useRef(panel.id)
  if (seenPanel.current !== panel.id) {
    seenPanel.current = panel.id
    dirty.current = false
  }
  const followScene =
    sceneSize > 1 &&
    !local.stageLayoutOwn &&
    Boolean(sceneMaster && sceneMaster.id !== local.id) &&
    !dirty.current
  const shown: FilmStoryboardPanel = followScene && sceneMaster
    ? {
        ...local,
        placements: sharedPlacements(sceneMaster.placements, local.placements),
        stageSplitY: sceneMaster.stageSplitY ?? local.stageSplitY,
      }
    : local
  const layers = useMemo(
    () => toCanvasLayers(shown, dialogId, stageLooks, followScene ? scenePlanned ?? planned : planned),
    [shown, dialogId, stageLooks, followScene, scenePlanned, planned],
  )
  const scopeRef = useRef<'scene' | 'panel'>(panel.stageLayoutOwn ? 'panel' : 'scene')
  const [scope, setScope] = useState<'scene' | 'panel'>(panel.stageLayoutOwn ? 'panel' : 'scene')
  scopeRef.current = scope
  const animations = useMemo<LayerAnimation[]>(() => {
    if (interactive) return []
    return layers
      .filter((l) => l.id.startsWith('fig-'))
      .flatMap((l) => [
        { layerId: l.id, type: 'bob' as const, amplitude: 1.4, period: 3400 },
        {
          layerId: l.id,
          type: 'blink' as const,
          blinkDuration: 130,
          blinkInterval: [2800, 6200] as [number, number],
        },
      ])
  }, [interactive, layers])

  const persist = (next: FilmStoryboardPanel) => {
    if (!interactive || !onUpdated) return
    next = {
      ...next,
      placements: next.placements.map((pl) => {
        const action = personFieldAction(planned?.people ?? [], pl.name, pl.action)
        if (!action || action === (pl.action ?? '').trim()) return pl
        return { ...pl, action }
      }),
    }
    epoch.current += 1
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null
      const mine = epoch.current
      saveInFlight.current += 1
      const call = sceneSize > 1
        ? api.ai.filmStageSceneLayout(
            dialogId,
            next.id,
            placementsToUpdates(next),
            scopeRef.current,
            next.stageThings,
            next.stageSplitY,
          )
        : api.ai.filmPanelLayout(dialogId, next.id, placementsToUpdates(next), next.stageThings, next.stageSplitY)
      void call
        .then(({ dialog, board }) => {
          if (mine !== epoch.current) return
          onUpdated(dialog, board)
        })
        .catch(() => {
          /* Lage bleibt lokal */
        })
        .finally(() => {
          saveInFlight.current -= 1
        })
    }, 700)
  }

  const choosePlace = async (input: { placeKey?: string; label?: string }) => {
    if (!interactive || !onUpdated) return
    if (input.label !== undefined && !input.label.trim()) return
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    epoch.current += 1
    setSuggestBusy(true)
    setSuggestError('')
    try {
      const result = await api.ai.filmStagePlace(dialogId, local.id, input)
      const next = result.board.panels.find((item) => item.id === local.id)
      if (next) setLocal(next)
      setAddingPlace(false)
      setNewPlace('')
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setSuggestError(err instanceof Error ? err.message : 'Der Ort konnte nicht gewechselt werden.')
    } finally {
      setSuggestBusy(false)
    }
  }

  const takeSuggested = async (dropName?: string) => {
    if (!interactive || !onUpdated) return
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = null
    }
    epoch.current += 1
    setSuggestBusy(true)
    setSuggestError('')
    try {
      const result = await api.ai.filmStageSuggest(dialogId, local.id, dropName)
      const next = result.board.panels.find((item) => item.id === local.id)
      if (next) setLocal(next)
      onUpdated(result.dialog, result.board)
    } catch (err) {
      setSuggestError(err instanceof Error ? err.message : 'Der Vorschlag konnte nicht gesetzt werden.')
    } finally {
      setSuggestBusy(false)
    }
  }

  const patchPlacement = (layerId: string, fn: (pl: FilmPlacement) => FilmPlacement) => {
    const pl = layerIdToPlacement(shown, layerId)
    if (!pl) return
    const nextPl = fn(pl)
    dirty.current = true
    const next: FilmStoryboardPanel = {
      ...shown,
      placements: shown.placements.map((p) => (p === pl ? nextPl : p)),
    }
    setLocal(next)
    persist(next)
  }

  const chooseScope = (nextScope: 'scene' | 'panel') => {
    setScope(nextScope)
    scopeRef.current = nextScope
    if (!interactive || !onUpdated || sceneSize < 2) return
    void api.ai
      .filmStageSceneLayout(
        dialogId,
        shown.id,
        placementsToUpdates(shown),
        nextScope,
        shown.stageThings,
        shown.stageSplitY,
      )
      .then((result) => {
        const next = result.board.panels.find((item) => item.id === shown.id)
        if (next) setLocal(next)
        onUpdated(result.dialog, result.board)
      })
      .catch(() => {
        /* die Frage bleibt sichtbar */
      })
  }

  return (
    <div
      className={`film-arrange${interactive ? ' is-edit' : ''}`}
      onContextMenu={(event) => {
        if (!interactive) return
        const target = event.target
        if (target instanceof Element && target.closest('input, textarea, select, .film-stage-menu')) return
        event.preventDefault()
        setMenuAt({ x: event.clientX, y: event.clientY })
      }}
      onPointerDown={() => {
        dragging.current = true
      }}
      onPointerUp={() => {
        dragging.current = false
        takeServerIfIdle()
      }}
      onPointerCancel={() => {
        dragging.current = false
        takeServerIfIdle()
      }}
    >
      <div className="film-arrange-frame">
        <CompositeCanvas
          width={ARRANGE_CANVAS.width}
          height={ARRANGE_CANVAS.height}
          className="film-arrange-canvas"
          layers={layers}
          animations={animations}
          selectedLayerId={interactive ? selected : null}
          onSelectLayer={interactive ? setSelected : undefined}
          onDragLayer={
            interactive
              ? (layerId, dx, dy) => {
                  const layer = layers.find((item) => item.id === layerId)
                  patchPlacement(layerId, (pl) =>
                    layer ? placementFromVisualMove(pl, layer, dx, dy) : movePlacementByPixels(pl, dx, dy),
                  )
                }
              : undefined
          }
          onWheelLayer={
            interactive
              ? (layerId, deltaScale) => {
                  patchPlacement(layerId, (pl) => scalePlacement(pl, 1 + deltaScale))
                }
              : undefined
          }
          onSheetFigure={() =>
            setSheetNote(
              'Das ist der ganze Figurenbogen, keine einzelne Pose. Bitte den Bogen neu schneiden.',
            )
          }
        />
        {interactive && (shown.stageSplitY ?? 0) > 8 ? (
          <div
            className="film-stage-edge"
            style={{ top: `${shown.stageSplitY}%` }}
            title="Tischkante oder Sitzfläche ziehen"
            onPointerDown={(event) => {
              event.stopPropagation()
              event.preventDefault()
              dragging.current = true
              const frame = event.currentTarget.parentElement
              const move = (ev: PointerEvent) => {
                if (!frame) return
                const rect = frame.getBoundingClientRect()
                const y = ((ev.clientY - rect.top) / rect.height) * 100
                const stageSplitY = Math.round(Math.min(85, Math.max(15, y)))
                dirty.current = true
                const next: FilmStoryboardPanel = { ...shown, stageSplitY }
                setLocal(next)
                persist(next)
              }
              const up = () => {
                dragging.current = false
                window.removeEventListener('pointermove', move)
                window.removeEventListener('pointerup', up)
              }
              window.addEventListener('pointermove', move)
              window.addEventListener('pointerup', up)
            }}
          />
        ) : null}
      </div>
      {interactive ? (
        <p className="muted film-arrange-hint">
          <strong>Figuren stellen:</strong> ziehen zum Verschieben, Mausrad zum
          Verkleinern/Vergrößern — ohne KI. Z.B. neben die Rolltreppe. Schatten sitzt unter den
          Füßen.
        </p>
      ) : null}
      {false && !watch
        ? (() => {
        const missing = local.placements.filter((pl) => !pl.imageUrl?.trim())
        if (!missing.length) return null
        const names = missing.map((pl) => pl.name).join(' und ')
        return (
          <p className="alert alert-warn">
            {names} {missing.length === 1 ? 'hat' : 'haben'} noch keinen Ausschnitt. Unter Stil und Orte den
            Figurenbogen neu schneiden.
          </p>
        )
      })()
        : null}
      {interactive && sceneSize > 1 ? (
        <fieldset className="film-scene-scope">
          <legend>Ziehen gilt für</legend>
          <label>
            <input
              type="radio"
              name={`szene-${local.id}`}
              checked={scope === 'scene'}
              onChange={() => chooseScope('scene')}
            />
            Ganze Szene
          </label>
          <label>
            <input
              type="radio"
              name={`szene-${local.id}`}
              checked={scope === 'panel'}
              onChange={() => chooseScope('panel')}
            />
            Nur dieses Bild
          </label>
        </fieldset>
      ) : null}
      {interactive && places?.length ? (
        <div className="film-place-row">
          <label>
            Ort
            <select
              value={shownPlaceKey(local, places, planned?.placeKey)}
              disabled={suggestBusy}
              aria-label="Ort"
              onChange={(event) => {
                const value = event.target.value
                if (value === '__neu') {
                  setAddingPlace(true)
                  return
                }
                if (value) void choosePlace({ placeKey: value })
              }}
            >
              {shownPlaceKey(local, places, planned?.placeKey) ? null : (
                <option value="">Ort wählen</option>
              )}
              {places.map((place) => (
                <option key={place.key} value={place.key}>
                  {place.label}
                </option>
              ))}
              <option value="__neu">neuer Ort…</option>
            </select>
          </label>
          {addingPlace ? (
            <>
              <input
                value={newPlace}
                placeholder="Name des Orts"
                aria-label="Neuer Ort"
                onChange={(event) => setNewPlace(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void choosePlace({ label: newPlace })
                }}
              />
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={suggestBusy || !newPlace.trim()}
                onClick={() => void choosePlace({ label: newPlace })}
              >
                Fertig
              </button>
            </>
          ) : null}
        </div>
      ) : null}
      {interactive ? (
        <div className="film-line-suggest">
          <p className="muted">
            Vorschlag: {stageSuggestionDe(
              planned
                ? (places ?? []).find((place) => place.key === planned.placeKey)?.label ||
                  resolveStagePlace(local, places ?? []).label
                : resolveStagePlace(local, places ?? []).label,
              planned
                ? planned.people
                : suggestPeopleForLine({
                    lineText: lineText || local.caption || '',
                    actionText: actionText || local.imageCue || '',
                    speaker,
                    cast: cast ?? [],
                  }),
            )}
          </p>
          {(local.stageSplitY ?? 0) > 8 ? (
            <p className="muted film-line-suggest-note">Die Linie auf die Tischkante oder die Sitzfläche ziehen.</p>
          ) : null}
          {suggestError ? <p className="alert alert-error">{suggestError}</p> : null}
          {sheetNote ? <p className="alert alert-error">{sheetNote}</p> : null}
        </div>
      ) : null}
      {interactive ? (
        <div className="film-figure-do">
          {local.placements.map((pl, index) => {
            if (isStageSpeaker(pl.name) || isNarratorName(pl.name)) return null
            const texts = (figurePoses ?? [])
              .filter((item) => sameFigureName(item.name, pl.name))
              .flatMap((item) => item.poses.map((pose) => pose.text))
            const kept = personFieldAction(planned?.people ?? [], pl.name, pl.action)
            const shown = kept || shownPlacementAction({
              action: pl.action,
              poseId: pl.poseId,
              poseHint: pl.poseHint,
              poseTexts: texts,
              lineText: [local.caption, local.imageCue].filter(Boolean).join('. '),
            })
            return (
              <label key={`${index}-${pl.name}`}>
                <span>
                  {pl.name}: Was tut die Figur?
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={suggestBusy}
                    onClick={() => void takeSuggested(pl.name)}
                  >
                    weg
                  </button>
                </span>
                <input
                  value={shown}
                  onChange={(event) => {
                    const action = event.target.value
                    const next: FilmStoryboardPanel = {
                      ...local,
                      placements: local.placements.map((item, i) => (i === index ? { ...item, action } : item)),
                    }
                    setLocal(next)
                    persist(next)
                  }}
                />
              </label>
            )
          })}
          <label>
            Dinge auf diesem Bild
            <input
              value={objectNotesForPicture({
                typed: local.stageThings,
                propNames: propNames ?? [],
                lineText: lineText || local.caption || '',
              })}
              onChange={(event) => {
                const next: FilmStoryboardPanel = { ...local, stageThings: event.target.value }
                setLocal(next)
                persist(next)
              }}
            />
          </label>
        </div>
      ) : null}
      {menuAt ? (
        <>
          <button
            type="button"
            className="film-stage-menu-back"
            aria-label="Menü schliessen"
            onClick={() => setMenuAt(null)}
          />
          <div className="film-stage-menu" style={{ left: menuAt.x, top: menuAt.y }} role="menu">
            <button
              type="button"
              role="menuitem"
              disabled={suggestBusy}
              onClick={() => {
                setMenuAt(null)
                void takeSuggested()
              }}
            >
              Vorschlag
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const stageSplitY = (local.stageSplitY ?? 0) > 8 ? 0 : 62
                const next: FilmStoryboardPanel = { ...local, stageSplitY }
                setLocal(next)
                persist(next)
                setMenuAt(null)
              }}
            >
              {(local.stageSplitY ?? 0) > 8 ? 'Kante weg' : 'Figur sitzt dahinter'}
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
