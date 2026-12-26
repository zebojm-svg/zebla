import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FilmSlideStepper } from './FilmSlideStepper'
import { FilmWorkspace } from './FilmWorkspace'
import { filmSlides } from '../../shared/film-slides'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api/client'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { useI18n } from '../i18n/I18nContext'
import { shownError } from '../i18n/shownError'
import { estimateBirkenbihl, estimateFillSource, formatCostAbout } from '../lib/costEstimates'
import { countMissingSourceText } from '../../shared/film-dialog-native'
import type { MessageKey } from '../i18n/messages'
import { FilmProjectNav } from './FilmProjectNav'
import {
  FilmBeatColumns,
  FilmBeatNotes,
  FilmPackActions,
  FilmPackFields,
  FilmPackSpeakerSelect,
  FilmRegiePlanNote,
  FilmRegieCheckNote,
  FilmSceneGenerateBar,
  FilmRefApprovalToggle,
  FilmStillFixBar,
  FilmStillHistory,
  FilmStyleTabs,
} from './FilmSceneGenerate'
import { stillPackNumber } from '../../shared/film-still-pack'
import { FilmKonfigWorkbench } from './FilmKonfigWorkbench'
import { filmKonfigModeActive, KONFIG_MODE_BANNER_DE } from '../../shared/film-konfig'
import { FilmScenePreviewPlayer } from './FilmScenePreview'
import { stageCatalog } from '../../shared/film-stage-places'
import { scenePlanRows, type ScenePlanRow } from '../../shared/film-stage-plan'
import { FilmScenePlan } from './FilmScenePlan'
import { FilmMimicAll } from './FilmMimicAll'
import { scenesNeedingMimic } from './filmMimicRun'
import { moodForScene } from '../../shared/film-scene-foley'
import { musicMoodLabel } from '../../shared/sound-library'
import { FilmDetails } from './FilmDetails'
import { FilmStillPicture, FilmWatchStill } from './FilmStillArrange'
import { SmallImg } from './SmallImg'
import { FilmDrehbuch } from './FilmDrehbuch'
import { FilmSceneBase, FilmScenePeopleButton } from './FilmSceneBase'
import { FilmStageBeautify } from './FilmStageBeautify'
import { frameForPanel, frameViewPercents, sceneBaseUrl, stageSceneGroups, stageSceneOf, watchPicture } from '../../shared/film-stage-scene'
import { FilmStageSetup } from './FilmStageSetup'
import { FilmEvening } from './FilmEvening'
import { FilmRegieReport } from './FilmRegieReport'
import { FilmGuide } from './FilmGuide'
import { FilmViewsAll } from './FilmViewsAll'
import { livingJobsOpen, storyWorkflow } from '../../shared/film-workflow'
import { wideLivingJobs } from '../../shared/film-wide-living'
import { speakerWorkByScene } from '../../shared/film-speaker-shots'
import { StoryMetaSheet } from './StoryMetaSheet'
import { scenePictureStatus } from '../../shared/film-workflow'
import { normalizeStoryMeta } from '../../shared/story-project'
import { useSceneStills } from './generateSceneStills'
import type { Dialog } from '../types'
import type { FilmPlan, FilmStoryboard, FilmStoryboardPanel } from '../../shared/film-storyboard'
import {
  dialogNeedsNativeFill,
  dialogNeedsTargetTranslation,
  expectedSceneShotCount,
  boardFollowsDialog,
  filmScenesFromDialog,
  normalizeFilmStoryboard,
  panelDialogueLines,
  panelsForDialogScene,
  repeatedDialogSectionTitles,
  sceneShotPlanDe,
} from '../../shared/film-storyboard'
import {
  DEFAULT_STORY_ART_STYLE,
  isStoryArtStyleId,
  preferSceneStyle,
  type StoryArtStyleId,
} from '../../shared/story-art-styles'
import { estimatePrintPagesDe } from '../../shared/film-print'
import { stageCastNames, stageLineInput } from '../../shared/film-stage-suggest'
import { inferDialogLineKind } from '../../shared/types'
import { FoleyChip } from './FoleyChip'
import { useQuietStoryOpen } from './quietStoryOpen'

function settingLabel(
  dialog: Dialog,
  board: FilmStoryboard,
  panel: FilmStoryboardPanel,
  people: number,
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
): string {
  const frame = frameForPanel(dialog, board, panel)
  if (frame.kind === 'nah') return frame.name ? t('board.shotCloseOf', { name: frame.name }) : t('board.shotClose')
  if (frame.kind === 'schulter') {
    return frame.name ? t('board.shotShoulderOf', { name: frame.name }) : t('board.shotShoulder')
  }
  if (frame.kind === 'mimik') {
    const mood =
      frame.mood === 'hoert'
        ? t('board.moodListen')
        : frame.mood === 'denkt'
          ? t('board.moodThink')
          : frame.mood === 'spricht'
            ? t('board.moodSpeak')
            : ''
    return frame.name ? `${t('board.shotFaceOf', { name: frame.name })} ${mood}`.trim() : t('board.shotFace')
  }
  if (frame.kind === 'halbnah') return people > 1 ? t('board.shotBoth') : t('board.shotMedium')
  return t('board.shotWide')
}

function matchClass(kind: string) {
  if (kind === 'reuse') return 'is-reuse'
  if (kind === 'transform') return 'is-transform'
  return 'is-missing'
}

function packIsSilent(
  lines: ReturnType<typeof panelDialogueLines>,
  panel: FilmStoryboardPanel,
): boolean {
  const line = lines[0]
  if (!line) return !panel.closeupSpeaker
  return line.kind === 'action' || !line.speaker?.trim() || line.speaker === 'Handlung'
}

function PanelCard({
  panel,
  dialog,
  board,
  sceneTitle,
  scenePanels,
  busy,
  painting,
  error,
  status,
  canRemove,
  onComment,
  onInsert,
  onRemove,
  onCorrect,
  onSaveStillMark,
  onPack,
  onRewrite,
  onSketch,
  onLayout,
  onRefApproval,
  refHighlight,
  detailsOpenOverride,
  planned,
  planRows,
}: {
  panel: FilmStoryboardPanel
  dialog: Dialog
  board: FilmStoryboard
  sceneTitle: string
  scenePanels: FilmStoryboardPanel[]
  busy: boolean
  painting?: boolean
  error?: string
  status?: string
  canRemove: boolean
  onComment: (comment: string) => void
  onInsert: (text: string) => void
  onRemove: () => void
  onCorrect: (note: string) => void
  onSaveStillMark: (note: string, mark: boolean) => void
  onPack: (fields: {
    speaker?: string | null
    imageCue?: string
    directorNote?: string
    soundCue?: string
  }) => void
  onRewrite: (lineId: string, nativeText: string) => Promise<void>
  onSketch: () => void
  onLayout: (dialog: Dialog, board: FilmStoryboard) => void
  onRefApproval?: (approved: boolean) => void
  refHighlight?: boolean
  detailsOpenOverride?: boolean
  planned?: ScenePlanRow
  planRows?: ScenePlanRow[]
}) {
  const { t } = useI18n()
  const [comment, setComment] = useState(panel.comment ?? '')
  const [nativeBusy, setNativeBusy] = useState(false)
  const bg = panel.background
  const lines = panelDialogueLines(panel, dialog, scenePanels, sceneTitle)
  const silent = packIsSilent(lines, panel)
  const placeGroup = stageSceneOf(stageSceneGroups(dialog, board), panel.id)
  const sceneMaster = board.panels.find((item) => item.id === placeGroup?.panelIds[0])
  const scenePlanned = planRows?.find((row) => row.panelId === sceneMaster?.id)

  useEffect(() => {
    setComment(panel.comment ?? '')
  }, [panel.id, panel.comment])

  const confirmNative = async (lineId: string, nativeText: string) => {
    setNativeBusy(true)
    try {
      await onRewrite(lineId, nativeText)
    } catch {
      /* Fehler steht oben auf der Seite */
    } finally {
      setNativeBusy(false)
    }
  }

  return (
    <article
      id={`film-panel-${panel.id}`}
      className={`film-panel${panel.stillMarkRedo ? ' film-panel--mark-redo' : ''}${refHighlight ? ' film-panel--ref-highlight' : ''}`}
    >
      <FilmBeatColumns
        packNumber={stillPackNumber(board, panel)}
        picture={
          <>
            <FilmWatchStill dialog={dialog} board={board} panel={panel} />
            <FilmStillPicture
              dialogId={dialog.id}
              panel={panel}
              interactive
              figurePoses={[
                ...(dialog.stageFigurePoses ?? []),
                ...(dialog.stageFigures ?? []).map((sheet) => ({
                  name: sheet.name,
                  poses: sheet.poses.map((pose) => ({ id: pose.id, text: pose.text || pose.label })),
                })),
              ]}
              propNames={(dialog.filmInventory?.props ?? []).map((prop) => prop.nameDe)}
              {...stageLineInput(dialog, scenePanels, panel)}
              cast={stageCastNames([
                ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
                ...board.panels.flatMap((item) => item.placements.map((pl) => pl.name)),
              ])}
              places={stageCatalog(dialog)}
              rooms={dialog.stageRooms ?? []}
              planned={planned}
              stageLooks={dialog.stageLooks}
              sceneMaster={sceneMaster}
              scenePlanned={scenePlanned}
              sceneSize={placeGroup?.panelIds.length ?? 1}
              onUpdated={onLayout}
            />
            <FilmSceneBase
              dialog={dialog}
              board={board}
              panel={panel}
              places={stageCatalog(dialog)}
              planKey={planned?.placeKey}
              isMaster={!sceneMaster || sceneMaster.id === panel.id}
              disabled={busy}
              onUpdated={onLayout}
            />
          </>
        }
        underPicture={
          <>
          <FilmDetails className="film-more" summary={t('board.more')}>
            <p className="muted">{t('board.moreHint')}</p>
            {sceneBaseUrl(dialog, board, panel.id) && (!sceneMaster || sceneMaster.id === panel.id) ? (
              <FilmScenePeopleButton
                dialogId={dialog.id}
                panelId={panel.id}
                disabled={busy}
                onUpdated={onLayout}
              />
            ) : null}
            <FilmStageBeautify
              dialogId={dialog.id}
              panel={panel}
              stageRooms={dialog.stageRooms}
              places={stageCatalog(dialog)}
              planKey={planned?.placeKey}
              disabled={busy}
              onUpdated={onLayout}
            />
            <FilmRefApprovalToggle
              panel={panel}
              busy={busy}
              onToggle={(approved) => onRefApproval?.(approved)}
            />
            <FilmStillFixBar
              panel={panel}
              board={board}
              busy={busy}
              error={error}
              status={painting ? status : undefined}
              onCorrect={onCorrect}
              onSaveMark={onSaveStillMark}
            />
          </FilmDetails>
          </>
        }
        lines={lines}
        silent={silent}
        speakerRow={
          <FilmPackSpeakerSelect
            dialog={dialog}
            panel={panel}
            lines={lines}
            busy={busy}
            onChange={(speaker) => onPack({ speaker })}
          />
        }
        extraFields={<FilmPackFields panel={panel} busy={busy} onSave={onPack} />}
        packActions={
          <FilmPackActions
            busy={busy}
            canRemove={canRemove}
            onRemove={onRemove}
            onInsert={onInsert}
          />
        }
        targetLanguage={dialog.targetLanguage}
        sourceLanguage={dialog.sourceLanguage}
        nativeBusy={nativeBusy}
        onConfirmNative={(lineId, nativeText) => void confirmNative(lineId, nativeText)}
        detailsOpenOverride={detailsOpenOverride}
        notes={
          <>
            {painting ? <p className="film-beat-count">wird neu gemalt …</p> : null}
            <FilmRegiePlanNote panel={panel} />
            <FilmRegieCheckNote panel={panel} />
            <FilmBeatNotes panel={panel} dialog={dialog} hideCues />
            <FilmStillHistory panel={panel} openOverride={detailsOpenOverride} />
            <div className="film-tweak">
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={onSketch}>
                {panel.sketchUrl ? 'Skizze neu' : 'Skizze'}
              </button>
            </div>
            <label className="film-comment">
              <span className="muted">Kommentar zur Zeile</span>
              <textarea
                className="input"
                rows={2}
                value={comment}
                disabled={busy}
                placeholder="Notiz nur für dich …"
                onChange={(e) => setComment(e.target.value)}
                onBlur={() => {
                  if (comment.trim() !== (panel.comment ?? '')) onComment(comment)
                }}
              />
            </label>
            <div className="film-matches">
              {panel.placements.map((pl) => (
                <span
                  key={`${pl.name}-m-${pl.poseId}`}
                  className={`film-match ${matchClass(pl.match)}`}
                  title={pl.matchNoteDe}
                >
                  {pl.name}
                </span>
              ))}
              <span className={`film-match ${matchClass(bg.match)}`} title={bg.matchNoteDe}>
                Raum
              </span>
            </div>
          </>
        }
      />
    </article>
  )
}

/** Die Kacheln pro Einstellung: eingeklappt, sobald es Bilder gibt; oben läuft der Film Bild für Bild. */
function ShotFold({ folded, count, children }: { folded: boolean; count: number; children: ReactNode }) {
  if (!folded) return <>{children}</>
  return (
    <details className="film-shot-fold">
      <summary>Einstellungen einzeln ({count}) · Ausschnitt, Geräusch</summary>
      {children}
    </details>
  )
}

export function FilmStoryboardPage({ view = 'pictures' }: { view?: 'pictures' | 'mimic' | 'cast' }) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const { id } = useParams<{ id: string }>()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [board, setBoard] = useState<FilmStoryboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [nativeBusy, setNativeBusy] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  const [styles, setStyles] = useState<Record<string, string>>({})
  const [sceneDetailsOpen, setSceneDetailsOpen] = useState<Record<string, boolean | undefined>>({})
  const [openPanelId, setOpenPanelId] = useState<string | null>(null)
  useQuietStoryOpen(dialog, setDialog, Boolean(dialog))

  const load = async () => {
    if (!id) return
    const { dialog: d } = await api.dialogs.get(id)
    setDialog(d)
    const nextBoard = d.filmStoryboard ? normalizeFilmStoryboard(d.filmStoryboard) : null
    setBoard(nextBoard)
    if (nextBoard) {
      const fromPlan = d.filmPlan
      const next: Record<string, string> = {}
      for (const scene of nextBoard.scenes) {
        next[scene.id] = preferSceneStyle(
          fromPlan?.scenes.find((s) => s.sceneId === scene.id)?.styleId,
        )
      }
      setStyles(next)
    }
  }

  useEffect(() => {
    load()
      .catch((err) => setError(err instanceof Error ? err.message : 'Fehler'))
      .finally(() => setLoading(false))
  }, [id])

  const mimicFixed = useRef('')
  useEffect(() => {
    if (!id || !board || mimicFixed.current === id) return
    mimicFixed.current = id
    void api.ai
      .filmStageMimicPresent(id)
      .then((result) => apply(result.dialog, result.board))
      .catch(() => {
        /* Die Anzeige stellt Abwesende schon um. Speichern kann beim nächsten Mal noch. */
      })
  }, [id, board])

  const boardLoaded = Boolean(board)
  useEffect(() => {
    if (view !== 'cast' || !boardLoaded) return
    const hash = window.location.hash.slice(1)
    if (!hash) return
    const timer = window.setTimeout(() => {
      document.getElementById(hash)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 100)
    return () => window.clearTimeout(timer)
  }, [view, boardLoaded])

  const apply = (d: Dialog, b: FilmStoryboard) => {
    setDialog(d)
    setBoard(normalizeFilmStoryboard(b))
    const fromPlan = d.filmPlan
    setStyles((prev) => {
      const next = { ...prev }
      for (const scene of normalizeFilmStoryboard(b).scenes) {
        if (!next[scene.id]) {
          next[scene.id] = preferSceneStyle(
            fromPlan?.scenes.find((s) => s.sceneId === scene.id)?.styleId,
          )
        }
      }
      return next
    })
  }

  const cardsSynced = useRef('')
  useEffect(() => {
    if (!id || !dialog || cardsSynced.current === id) return
    cardsSynced.current = id
    void api.ai
      .filmFigureCardsSync(id)
      .then((result) => {
        if (result.dialog && result.board) apply(result.dialog, result.board)
        else if (result.dialog) setDialog(result.dialog)
      })
      .catch(() => {
        /* Katalog-Sync darf das Öffnen nicht blockieren */
      })
  }, [id, dialog])

  const stills = useSceneStills(id, apply)
  const refHighlight = new Set(stills.refHighlightIds)

  useEffect(() => {
    const first = stills.refHighlightIds[0]
    if (!first) return
    document.getElementById(`film-panel-${first}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [stills.refHighlightIds])
  const locked = busy || nativeBusy || stills.busySceneId !== null
  const planRows = useMemo(
    () => (dialog && board ? scenePlanRows(dialog, board).rows : []),
    [dialog, board],
  )
  const needsNativeFill = dialog ? dialogNeedsNativeFill(dialog) : false
  const needsTarget = dialog ? dialogNeedsTargetTranslation(dialog) : false

  const run = async (fn: () => Promise<{ dialog: Dialog; board: FilmStoryboard }>) => {
    setBusy(true)
    setError('')
    try {
      const result = await fn()
      apply(result.dialog, result.board)
      return result
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler')
      return null
    } finally {
      setBusy(false)
    }
  }

  const fetchGerman = async () => {
    if (!id || !dialog) return
    const missing = countMissingSourceText(dialog)
    if (missing > 0) {
      if (!(await confirmCost(estimateFillSource(missing, t)))) return
    } else if (!(await confirmCost(estimateBirkenbihl(dialog.sections.reduce((n, s) => n + s.lines.length, 0), t)))) {
      return
    }
    setNativeBusy(true)
    setError('')
    try {
      const { dialog: next } =
        missing > 0
          ? await api.ai.fillSource(id)
          : await api.ai.birkenbihl(id, dialog.sourceLanguage || 'de')
      setDialog(next)
    } catch (err) {
      setError(shownError(err instanceof Error ? err.message : t('error.translate'), t))
    } finally {
      setNativeBusy(false)
    }
  }

  const scenes = useMemo(
    () => (board && dialog ? filmScenesFromDialog(dialog, board) : []),
    [board, dialog],
  )
  const hasSlides = useMemo(() => Boolean(board && dialog && filmSlides(dialog, board).length), [board, dialog])
  const boardFitsDialog = Boolean(board && dialog && boardFollowsDialog(board, dialog))
  const repeatedTitles = dialog ? repeatedDialogSectionTitles(dialog) : []

  if (loading) {
    return (
      <div className="page-center">
        <p className="muted">{t('board.loading')}</p>
      </div>
    )
  }

  if (!dialog || !id) {
    return (
      <div className="page-center">
        <p>{t('board.missing')}</p>
        <Link to="/">{t('board.back')}</Link>
      </div>
    )
  }

  const activeStyle: StoryArtStyleId = (() => {
    if (dialog.paintStyleId && isStoryArtStyleId(dialog.paintStyleId)) return dialog.paintStyleId
    const first = board?.scenes[0]
    const saved = first ? styles[first.id] : undefined
    return saved && isStoryArtStyleId(saved) ? saved : DEFAULT_STORY_ART_STYLE
  })()

  const chooseStyle = (next: StoryArtStyleId) => {
    if (!board) return
    setStyles((prev) => {
      const updated = { ...prev }
      for (const scene of board.scenes) updated[scene.id] = next
      return updated
    })
    const plan: FilmPlan = {
      version: 1,
      targetLanguage: dialog.filmPlan?.targetLanguage ?? dialog.targetLanguage,
      scenes: board.scenes.map((scene) => ({
        sceneId: scene.id,
        styleId: next,
        noteDe: dialog.filmPlan?.scenes.find((item) => item.sceneId === scene.id)?.noteDe,
      })),
      timelineNotes: dialog.filmPlan?.timelineNotes ?? [],
      updatedAt: new Date().toISOString(),
    }
    void api.dialogs
      .update(dialog.id, { paintStyleId: next, filmPlan: plan })
      .then(({ dialog: saved }) => setDialog(saved))
      .catch((err) => setError(err instanceof Error ? err.message : t('board.styleError')))
  }

  const planPictures = () => {
    if (board) {
      const ok = window.confirm(
        t('board.resetAsk'),
      )
      if (!ok) return
      void run(() => api.ai.filmStoryboardReset(id))
      return
    }
    void run(() => api.ai.filmStoryboard(id, false))
  }

  const paintOneScene = (panelId: string, rappen: number) => {
    if (!id) return
    void (async () => {
      const ok = await confirmCost({
        title: t('guide.paint'),
        description: t('help.paint.cost', { cost: formatCostAbout(rappen, t) }),
        items: [{ label: t('guide.nPictures', { n: 1 }), amount: formatCostAbout(rappen, t) }],
        totalHint: formatCostAbout(rappen, t),
      })
      if (!ok) return
      await run(async () => {
        await api.ai.filmStageSceneBeautify(id, panelId)
        return api.ai.filmStageSceneBeautifyAccept(id, panelId)
      })
    })()
  }

  return (
    <div className="page film-board-page">
      <FilmProjectNav
        dialogId={dialog.id}
        title={dialog.title}
        prompt={dialog.filmPrompt || dialog.creationPrompt || ''}
      />
      <div className="page-header film-board-head sr-only">
        <h1>{view === 'mimic' ? t('chrome.mimic') : view === 'cast' ? t('chrome.cast') : t('board.title')}</h1>
      </div>
      {view === 'cast' ? null : (
      <FilmGuide
        dialog={dialog}
        board={board}
        current={view === 'mimic' ? 'mimic' : 'pictures'}
        nextSlot={
          view === 'pictures' && board && storyWorkflow(dialog, board).next?.action === 'views' ? (
            <FilmViewsAll dialog={dialog} board={board} disabled={locked} onBusy={setBusy} onUpdated={apply} />
          ) : view === 'pictures' ? (
            <FilmEvening
              quiet
              dialog={dialog}
              board={board}
              styleId={activeStyle}
              disabled={locked}
              onBusy={setBusy}
              onUpdated={apply}
            />
          ) : view === 'mimic' && board && (scenesNeedingMimic(dialog, board).length || livingJobsOpen(dialog, board).length || wideLivingJobs(dialog, board).length || speakerWorkByScene(dialog, board).length) ? (
            <FilmMimicAll dialog={dialog} board={board} disabled={locked} onBusy={setBusy} onUpdated={apply} />
          ) : null
        }
      />
      )}
      {view === 'cast' ? (
        <StoryMetaSheet
          hideVoices
          disabled={locked}
          value={dialog.storyMeta}
          onChange={(next) => {
            const storyMeta = normalizeStoryMeta(next)
            setDialog({ ...dialog, storyMeta })
            void api.dialogs.update(dialog.id, { storyMeta }).then(({ dialog: saved }) => setDialog(saved))
          }}
        />
      ) : null}

      {error ? (
        <p className="alert alert-error" aria-live="polite">
          {shownError(error, t)}
        </p>
      ) : null}
      {dialog && needsTarget ? (
        <p className="alert alert-warn">{t('board.targetOnText')}</p>
      ) : null}
      {dialog && needsNativeFill ? (
        <div className="alert alert-warn">
          <p>
            {countMissingSourceText(dialog) > 0
              ? t('board.needGerman', {
                  button: t('editor.fillSource', { n: countMissingSourceText(dialog) }),
                })
              : t('board.needBirkenbihl', { button: t('editor.germanUnder') })}
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={locked}
            onClick={() => void fetchGerman()}
          >
            {nativeBusy
              ? '…'
              : countMissingSourceText(dialog) > 0
                ? t('editor.fillSource', { n: countMissingSourceText(dialog) })
                : t('editor.germanUnder')}
          </button>
        </div>
      ) : null}
      {repeatedTitles.length > 0 ? (
        <p className="alert alert-warn">
          {t('board.repeated', { names: repeatedTitles.join(', ') })}
        </p>
      ) : null}
      {board && dialog && !boardFitsDialog ? (
        <p className="alert alert-warn">
          {t('board.stale')}
        </p>
      ) : null}

      <FilmWorkspace
        title={`Werkzeuge · ${view === 'mimic' ? t('chrome.mimic') : t('chrome.pictures')}`}
        stage={
          board && view !== 'cast' && hasSlides ? (
            <FilmSlideStepper dialog={dialog} board={board} onDialog={(next) => apply(next, next.filmStoryboard ?? board)} />
          ) : null
        }
      >
      {view === 'pictures' ? (
            <FilmRegieReport
              dialog={dialog}
              disabled={locked}
              onUpdated={(next, nextBoard) => {
                if (nextBoard) apply(next, nextBoard)
                else setDialog(next)
              }}
            />
          ) : null}
      {board ? (
        <>
          {view === 'pictures' ? (
            <>
              <details className="film-regie-details">
                <summary>{t('board.scenePlanFold')}</summary>
                <FilmScenePlan dialog={dialog} board={board} disabled={locked} onUpdated={apply} />
              </details>
              <details className="film-regie-details">
                <summary>{t('board.briefsTitle')}</summary>
                <FilmDrehbuch dialog={dialog} board={board} disabled={locked} confirmCost={confirmCost} onUpdated={apply} />
              </details>
            </>
          ) : null}
          {view === 'cast' ? (
            <>
              <FilmStageSetup
                dialog={dialog}
                board={board}
                disabled={locked}
                onDialog={setDialog}
                onBoard={apply}
              />
              <FilmDetails className="film-more-settings" summary={t('board.styleChoice')}>
                <FilmStyleTabs value={activeStyle} disabled={locked} onChange={(next) => chooseStyle(next)} />
              </FilmDetails>
            </>
          ) : (
          <div id="film-scenes" className="film-scene-list">
          <details className="film-scene-fold" open={!hasSlides}>
          <summary>
            {view === 'mimic' ? 'Mimik pro Szene' : 'Szenen einzeln: Grundbild, Blickwinkel'} ({scenes.length})
          </summary>
            {scenes.map((scene, sceneIndex) => {
              const panels = panelsForDialogScene(board, dialog, scene.id)
              const masterPanel = panels[0]
              const group = masterPanel ? stageSceneOf(stageSceneGroups(dialog, board), masterPanel.id) : undefined
              const master = board.panels.find((item) => item.id === group?.panelIds[0]) ?? masterPanel
              const hero = master ? sceneBaseUrl(dialog, board, master.id) : ''
              const open = panels.find((panel) => panel.id === openPanelId)
              return (
                <section key={scene.id} className="film-scene-card">
                  <h2>{scene.title}</h2>
                  {view === 'pictures' ? (() => {
                    const status = scenePictureStatus(dialog, board, scene.id)
                    return (
                      <div className="film-scene-status">
                        <p className="muted">
                          {status.action === 'paint'
                            ? t('board.sceneNextPaint', { cost: formatCostAbout(status.rappen, t) })
                            : status.action === 'people'
                              ? t('board.sceneNextPeople', { cost: formatCostAbout(status.rappen, t) })
                              : t('board.sceneDone')}
                        </p>
                        {status.action === 'paint' && master ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={locked}
                            onClick={() => paintOneScene(master.id, status.rappen)}
                          >
                            {t('board.sceneNextPaint', { cost: formatCostAbout(status.rappen, t) })}
                          </button>
                        ) : null}
                        {status.action === 'people' && master ? (
                          <FilmScenePeopleButton
                            dialogId={dialog.id}
                            panelId={master.id}
                            disabled={locked}
                            onUpdated={apply}
                          />
                        ) : null}
                      </div>
                    )
                  })() : null}
                  <p className="muted">{t('slideshow.musicHint')}: {musicMoodLabel(moodForScene(scene))}</p>
                  {hero ? (
                    <SmallImg
                      className="film-scene-hero"
                      src={hero}
                      alt={t('board.heroAlt', { title: scene.title })}
                      eager={sceneIndex === 0}
                    />
                  ) : (
                    <p className="film-scene-hero film-scene-hero-empty">{t('board.noHero')}</p>
                  )}
                  {master ? (
                    <FilmSceneBase
                      variant="card"
                      tools={view}
                      dialog={dialog}
                      board={board}
                      panel={master}
                      places={stageCatalog(dialog)}
                      planKey={planRows.find((row) => row.panelId === master.id)?.placeKey}
                      isMaster
                      disabled={locked}
                      onUpdated={apply}
                    />
                  ) : null}
                  <ShotFold folded={hasSlides} count={panels.length}>
                  {panels.length ? (
                    <div className="film-shot-row">
                      {panels.map((panel, index) => {
                        const people =
                          planRows.find((row) => row.panelId === panel.id)?.people.length ?? 0
                        const shot = watchPicture(dialog, board, panel)
                        const view = frameViewPercents(shot.frame)
                        const told = dialog.sections
                          .flatMap((section) => section.lines)
                          .filter((line) => (panel.lineIds ?? []).includes(line.id))
                          .filter((line) => {
                            const kind = inferDialogLineKind(line)
                            return kind === 'action' || kind === 'narrator'
                          })
                          .map((line) => `${line.nativeText || ''} ${line.text || ''}`)
                          .join(' ')
                        const heard = [panel.caption, panel.stagePlaceKey, scene.title, told]
                          .filter(Boolean)
                          .join(' ')
                        return (
                          <div key={panel.id} className="film-shot-wrap">
                            <button
                              type="button"
                              className={`film-shot${openPanelId === panel.id ? ' is-open' : ''}`}
                              onClick={() => setOpenPanelId((current) => (current === panel.id ? null : panel.id))}
                            >
                              {shot.url ? (
                                <span className="film-shot-window">
                                  <SmallImg
                                    src={shot.url}
                                    alt=""
                                    style={{
                                      left: `${view.left}%`,
                                      top: `${view.top}%`,
                                      width: `${view.width}%`,
                                      height: `${view.height}%`,
                                    }}
                                  />
                                </span>
                              ) : (
                                <span className="film-shot-empty">{index + 1}</span>
                              )}
                              <span>{settingLabel(dialog, board, panel, people, t)}</span>
                            </button>
                            <FoleyChip
                              soundCue={panel.soundCue}
                              heard={heard}
                              disabled={locked}
                              onChange={(soundCue) => {
                                void api.ai
                                  .filmStoryboardCues(dialog.id, panel.id, { soundCue })
                                  .then(({ dialog: next, board: nextBoard }) => apply(next, nextBoard))
                              }}
                            />
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <p className="muted">{t('board.noShots')}</p>
                  )}
                  {open ? (
                    <div className="film-shot-open">
                      <FilmSceneBase
                        dialog={dialog}
                        board={board}
                        panel={open}
                        places={stageCatalog(dialog)}
                        planKey={planRows.find((row) => row.panelId === open.id)?.placeKey}
                        isMaster={!master || master.id === open.id}
                        hideMasterTools
                        tools={view}
                        disabled={locked}
                        onUpdated={apply}
                      />
                    </div>
                  ) : null}
                  </ShotFold>
                </section>
              )
            })}
          </details>
          </div>

          )}

          {view === 'pictures' ? (
          <>
          <FilmDetails className="film-more-settings" summary={t('board.moreSettings')}>
            <div className="film-more-actions">
              <Link className="btn btn-ghost" to={`/dialog/${dialog.id}/board/druck`} title="Alle Bilder mit Regie zum Ausdruck">
                Druckansicht
              </Link>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={locked}
                onClick={() => planPictures()}
                title="Alte Bilder löschen, vom deutschen Dialog neu"
              >
                {busy ? '…' : t('board.planPictures')}
              </button>
            </div>
          {scenes.map((scene) => {
            const panels = panelsForDialogScene(board, dialog, scene.id)
            const checked = picked.includes(scene.id)
            return (
              <section key={scene.id} className="film-scene">
                <header className="film-scene-head">
                  <label className="film-scene-pick">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setPicked((prev) =>
                          checked ? prev.filter((x) => x !== scene.id) : [...prev, scene.id],
                        )
                      }
                    />
                    <h2>{scene.title}</h2>
                  </label>
                  {panels.length > 0 ? (
                    <div className="film-scene-actions no-print">
                      <span className="muted film-scene-print-estimate">
                        {estimatePrintPagesDe(panels, false)}
                      </span>
                      <Link
                        className="btn btn-ghost btn-sm"
                        to={`/dialog/${dialog.id}/board/druck?szene=${encodeURIComponent(scene.id)}`}
                      >
                        {t('board.print')}
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setSceneDetailsOpen((prev) => ({ ...prev, [scene.id]: true }))}
                      >
                        {t('board.expandAll')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setSceneDetailsOpen((prev) => ({ ...prev, [scene.id]: false }))}
                      >
                        {t('board.collapse')}
                      </button>
                    </div>
                  ) : null}
                </header>
                {panels.length === 0 ? (
                  <p className="muted">{t('board.noShotsPlan')}</p>
                ) : null}
                <FilmSceneGenerateBar
                    dialogId={dialog.id}
                    scene={scene}
                    panels={panels}
                    board={board}
                    konfigMode={filmKonfigModeActive(board)}
                    styleId={activeStyle}
                    onStyleChange={(next) => setStyles((prev) => ({ ...prev, [scene.id]: next }))}
                    busy={stills.busySceneId === scene.id}
                    extraDisabled={locked && stills.busySceneId !== scene.id}
                    progress={
                      stills.progress?.sceneId === scene.id
                        ? {
                            current: stills.progress.current,
                            total: stills.progress.total,
                            preparing: stills.progress.preparing,
                            stepDe: stills.progress.stepDe,
                            reviewing: stills.progress.reviewing,
                            reviewChecked: stills.progress.reviewChecked,
                            reviewTotal: stills.progress.reviewTotal,
                          }
                        : null
                    }
                    error={stills.errors[scene.id]}
                    status={stills.busySceneId === scene.id ? stills.status : ''}
                    completion={stills.completion[scene.id]}
                    runLog={stills.runLog[scene.id]}
                    onDismissCompletion={() => stills.clearCompletion(scene.id)}
                    onGenerate={(force, skipPlates) =>
                      void stills.generate(scene.id, panels, activeStyle, force, skipPlates)
                    }
                    onPreparePlates={() =>
                      void (async () => {
                        for (let step = 0; step < 48; step++) {
                          const prepared = await api.ai.filmPrepare(id, activeStyle)
                          apply(prepared.dialog, prepared.board)
                          if (prepared.done || prepared.plateErrorDe) break
                        }
                      })()
                    }
                    onReview={() => void stills.reviewScene(scene.id, panels, true)}
                    onRepaintReview={() =>
                      void stills.repaintReviewIssues(scene.id, panels, activeStyle, scene.sceneReview)
                    }
                    onRematch={() => void run(() => api.ai.filmLibraryRematch(id))}
                    onApproveSceneRefs={() => void run(() => api.ai.filmApproveSceneRefs(dialog.id, scene.id))}
                    shotPlanDe={sceneShotPlanDe(panels)}
                    expectedShots={expectedSceneShotCount(dialog, scene.id)}
                    onStop={stills.stop}
                    stopping={stills.stopping}
                    stoppedNote={stills.stopped[scene.id]}
                  />
                <FilmScenePreviewPlayer
                  dialogId={dialog.id}
                  dialog={dialog}
                  scene={scene}
                  panels={panels}
                  onDialogUpdated={setDialog}
                />
                <FilmDetails
                  className="film-scene-more"
                  summary="Zur ganzen Szene"
                  openOverride={sceneDetailsOpen[scene.id]}
                >
                  <textarea
                    className="input"
                    rows={2}
                    defaultValue={scene.noteDe}
                    placeholder="Ort, wer dabei ist …"
                    disabled={locked}
                    onBlur={(e) => {
                      if (e.target.value.trim() !== (scene.noteDe ?? '')) {
                        void run(() => api.ai.filmSceneNote(id, scene.id, e.target.value))
                      }
                    }}
                  />
                </FilmDetails>
                <div className="film-panel-grid">
                  {panels.map((panel) => (
                    <PanelCard
                      key={panel.id}
                      panel={panel}
                      planned={planRows.find((row) => row.panelId === panel.id)}
                      planRows={planRows}
                      refHighlight={refHighlight.has(panel.id)}
                      detailsOpenOverride={sceneDetailsOpen[scene.id]}
                      dialog={dialog}
                      board={board}
                      sceneTitle={scene.title}
                      scenePanels={panels}
                      busy={locked}
                      canRemove={board.panels.length > 1}
                      onLayout={apply}
                      painting={stills.busyPanelId === panel.id}
                      error={stills.errors[panel.id]}
                      status={stills.status}
                      onComment={(comment) =>
                        void run(() => api.ai.filmStoryboardComment(id, panel.id, comment))
                      }
                      onPack={(fields) =>
                        void run(() => api.ai.filmPack(id, panel.id, fields))
                      }
                      onRewrite={async (lineId, nativeText) => {
                        setError('')
                        try {
                          const { dialog: next } = await api.ai.rewriteLine(id, lineId, nativeText)
                          setDialog(next)
                        } catch (err) {
                          setError(err instanceof Error ? err.message : 'Text konnte nicht angepasst werden.')
                          throw err
                        }
                      }}
                      onCorrect={(note) =>
                        void stills.generateOne(
                          scene.id,
                          panel,
                          activeStyle,
                          note,
                        )
                      }
                      onSaveStillMark={(note, mark) =>
                        void run(() =>
                          api.ai.filmPack(id, panel.id, { stillCorrection: note, stillMarkRedo: mark }),
                        )
                      }
                      onRemove={() => void run(() => api.ai.filmRemovePanel(id, panel.id))}
                      onInsert={(text) =>
                        void (async () => {
                          setBusy(true)
                          setError('')
                          try {
                            const result = await api.ai.filmInsertPanel(id, panel.id, text)
                            apply(result.dialog, result.board)
                            const at = result.board.panels.findIndex((p) => p.id === panel.id)
                            const created = at >= 0 ? result.board.panels[at + 1] : undefined
                            if (created) {
                              await stills.generateOne(
                                scene.id,
                                created,
                                activeStyle,
                              )
                            }
                          } catch (err) {
                            setError(err instanceof Error ? err.message : 'Fehler')
                          } finally {
                            setBusy(false)
                          }
                        })()
                      }
                      onSketch={() => void run(() => api.ai.filmSketch(id, panel.id))}
                      onRefApproval={(approved) => {
                        void run(() => api.ai.filmPack(id, panel.id, { refApprovedByUser: approved }))
                        if (approved) stills.clearRefHighlight()
                      }}
                    />
                  ))}
                </div>
              </section>
            )
          })}
          <FilmDetails className="film-experimental" summary={t('board.experimental')}>
            <p className="muted">
              Regie, Konfig und 3D. Nicht der normale Weg. Die Bühne oben ist das Bild.
            </p>
            <div className="film-scene-toolbar">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy || picked.length === 0 || locked}
                onClick={() => void run(() => api.ai.filmStoryboardRegenerate(id, picked))}
              >
                Gewählte Szene(n) anpassen
              </button>
            </div>
            {filmKonfigModeActive(board) ? (
              <p className="alert alert-warn film-konfig-banner">{KONFIG_MODE_BANNER_DE}</p>
            ) : null}
            <FilmKonfigWorkbench
              dialogId={dialog.id}
              dialog={dialog}
              board={board}
              styleId={activeStyle}
              disabled={locked}
              onApplied={apply}
            />
          </FilmDetails>
          </FilmDetails>
          </>
          ) : null}
        </>
      ) : (
        <div className="empty-state">
          <p>{t('board.germanEnough')}</p>
          <button
            type="button"
            className="btn btn-primary"
            disabled={locked}
            onClick={() => planPictures()}
            title={t('board.planPictures')}
          >
            {busy ? t('board.planning') : t('board.planPictures')}
          </button>
        </div>
      )}
      </FilmWorkspace>
      {costPending && (
        <CostConfirmDialog
          estimate={costPending.estimate}
          onConfirm={() => closeCost(true)}
          onCancel={() => closeCost(false)}
        />
      )}
    </div>
  )
}
