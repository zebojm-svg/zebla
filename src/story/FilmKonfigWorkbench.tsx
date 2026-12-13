import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { SmallImg } from './SmallImg'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { shownSpeaker } from '../i18n/shownSpeaker'
import type { Dialog } from '../types'
import { inferDialogLineKind } from '../../shared/types'
import { lineGermanText } from '../../shared/film-dialog-native'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { panelDialogueLines, sceneSpokenLines } from '../../shared/film-storyboard'
import {
  konfigKeyPanel,
  konfigKeyPerson,
  konfigKeyPlace,
  ensureRoomPlatePaintEn,
  KONFIG_CHAT_RETRY_DE,
  konfigPaintArchiveMerged,
  type KonfigAttachment,
  type KonfigPromptBundle,
  type KonfigSuggestedAttachment,
  type KonfigWorkbenchMode,
} from '../../shared/film-konfig'
import {
  activeAssetIdForPerson,
  activeAssetIdForPlace,
  assetsForRegiebuchName,
  formatKonfigAttachSummaryDe,
  KONFIG_SCENE_STILL_LABEL,
  konfigAttachUiLabel,
  normalizeActiveRefs,
  regiebuchNamesOnlyActive,
  regiebuchStaleFromActiveRefs,
  konfigMalerLeadEnPerson,
  konfigMalerLeadEnPlace,
  konfigAttachmentsFromActiveRefsForPanel,
  konfigCatalogIndexByAssetId,
  konfigCatalogPickSections,
  konfigCatalogThumbLabel,
  konfigSuggestionChipLabel,
  mergeKonfigAttachments,
  resolveKonfigSuggestion,
  type FilmKonfigActiveRefs,
} from '../../shared/film-konfig-active'
import { portraitFor } from '../../shared/film-portrait-plate'
import { roomPlateFor } from '../../shared/film-room-plate'
import { stillPackNumber } from '../../shared/film-still-pack'
import { REF_APPROVE_LABEL_DE } from '../../shared/film-ref-approval'
import { FilmRegiebuch } from './FilmRegiebuch'
import { KONFIG_STAGE3D_ATTACH_LABEL } from '../../shared/film-konfig-stage3d'

const FilmKonfigStage3d = lazy(() =>
  import('./FilmKonfigStage3d').then((m) => ({ default: m.FilmKonfigStage3d })),
)
import type { StoryArtStyleId } from '../../shared/story-art-styles'

const MODES: Array<{ id: KonfigWorkbenchMode; label: 'board.planFigures' | 'board.planRooms' | 'board.sceneStills' }> = [
  { id: 'figures', label: 'board.planFigures' },
  { id: 'rooms', label: 'board.planRooms' },
  { id: 'stills', label: 'board.sceneStills' },
]

type Props = {
  dialogId: string
  dialog?: Dialog | null
  board: FilmStoryboard
  styleId: StoryArtStyleId
  disabled?: boolean
  onApplied: (dialog: Dialog, board: FilmStoryboard) => void
  initialMode?: KonfigWorkbenchMode
  jumpPerson?: string
  jumpPlace?: string
  jumpPanelId?: string
}

export function FilmKonfigWorkbench({
  dialogId,
  dialog,
  board,
  styleId,
  disabled,
  onApplied,
  initialMode = 'figures',
  jumpPerson,
  jumpPlace,
  jumpPanelId,
}: Props) {
  const { t } = useI18n()
  const [mode, setMode] = useState<KonfigWorkbenchMode>(initialMode)
  const [selectedPerson, setSelectedPerson] = useState('')
  const [selectedPlace, setSelectedPlace] = useState('')
  const [selectedSceneId, setSelectedSceneId] = useState(board.scenes[0]?.id ?? '')
  const [selectedPanelId, setSelectedPanelId] = useState('')
  const [chatDraft, setChatDraft] = useState('')
  const [paintDraft, setPaintDraft] = useState('')
  const [attachments, setAttachments] = useState<KonfigAttachment[]>([])
  const [busy, setBusy] = useState<
    'chat' | 'paint' | 'regie-review' | 'save' | 'adopt' | 'regiebuch' | 'active' | 'sync' | ''
  >('')
  const [regiebuchConflict, setRegiebuchConflict] = useState<string[]>([])
  const [syncConflict, setSyncConflict] = useState<string[]>([])
  const [activeRefs, setActiveRefs] = useState<FilmKonfigActiveRefs>(() => normalizeActiveRefs(board.konfig))
  const [hideOtherCatalog, setHideOtherCatalog] = useState(false)
  const [regiebuchNamesOnly, setRegiebuchNamesOnly] = useState<boolean | undefined>(
    () => board.konfig?.regiebuchNamesOnly,
  )
  const [adoptRefApproved, setAdoptRefApproved] = useState(false)
  const [sendLastStillToPainter, setSendLastStillToPainter] = useState(false)
  const stillSeedStarted = useRef(new Set<string>())
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [chatWarn, setChatWarn] = useState('')
  const [chatRetryMsg, setChatRetryMsg] = useState('')
  const [catalogAssets, setCatalogAssets] = useState<
    import('../../shared/story-types').StoryLibraryAsset[]
  >([])
  const [refLightbox, setRefLightbox] = useState<{ url: string; title: string } | null>(null)
  const pasteRef = useRef<HTMLInputElement>(null)

  const continuity = board.continuity

  const catalogIndex = useMemo(() => konfigCatalogIndexByAssetId(catalogAssets), [catalogAssets])

  useEffect(() => {
    void api.story.listLibrary().then(({ assets }) => setCatalogAssets(assets))
  }, [])

  useEffect(() => {
    setActiveRefs(normalizeActiveRefs(board.konfig))
    setRegiebuchNamesOnly(board.konfig?.regiebuchNamesOnly)
  }, [board.konfig?.activeRefs, board.konfig?.regiebuchNamesOnly, board.updatedAt])

  useEffect(() => {
    if (jumpPerson) {
      setMode('figures')
      setSelectedPerson(jumpPerson)
    }
    if (jumpPlace) {
      setMode('rooms')
      setSelectedPlace(jumpPlace)
    }
    if (jumpPanelId) {
      setMode('stills')
      setSelectedPanelId(jumpPanelId)
      const panel = board.panels.find((p) => p.id === jumpPanelId)
      if (panel) setSelectedSceneId(panel.sceneId)
    }
  }, [jumpPerson, jumpPlace, jumpPanelId, board.panels])

  useEffect(() => {
    if (!selectedPerson && continuity?.people[0]) setSelectedPerson(continuity.people[0].name)
    if (!selectedPlace && continuity?.places[0]) setSelectedPlace(continuity.places[0].name)
  }, [continuity, selectedPerson, selectedPlace])

  const targetKey = useMemo(() => {
    if (mode === 'figures' && selectedPerson) return konfigKeyPerson(selectedPerson)
    if (mode === 'rooms' && selectedPlace) return konfigKeyPlace(selectedPlace)
    if (mode === 'stills' && selectedPanelId) return konfigKeyPanel(selectedPanelId)
    return ''
  }, [mode, selectedPerson, selectedPlace, selectedPanelId])

  const bundle: KonfigPromptBundle | undefined = targetKey ? board.konfig?.bundles[targetKey] : undefined

  useEffect(() => {
    setPaintDraft(
      bundle?.paintEn ??
        defaultPaintEn(mode, board, selectedPerson, selectedPlace, selectedPanelId, catalogAssets),
    )
    let att = bundle?.attachments ?? []
    const panelForAtt = board.panels.find((p) => p.id === selectedPanelId)
    if (mode === 'stills' && panelForAtt && continuity && catalogAssets.length) {
      att = konfigAttachmentsFromActiveRefsForPanel(
        continuity,
        activeRefs,
        catalogAssets,
        panelForAtt,
        att,
        dialog ?? undefined,
      )
    }
    setAttachments(att)
    setSendLastStillToPainter(Boolean(bundle?.sendLastStillToPainter))
  }, [
    bundle?.key,
    bundle?.updatedAt,
    bundle?.attachments,
    mode,
    selectedPerson,
    selectedPlace,
    selectedPanelId,
    catalogAssets,
    continuity,
    activeRefs,
    board.panels,
    dialog,
  ])

  const scenePanels = useMemo(
    () =>
      board.panels
        .filter((p) => p.sceneId === selectedSceneId)
        .sort((a, b) => a.panelIndex - b.panelIndex),
    [board.panels, selectedSceneId],
  )

  useEffect(() => {
    if (!selectedPanelId && scenePanels[0]) setSelectedPanelId(scenePanels[0].id)
  }, [scenePanels, selectedPanelId])

  const locked = disabled || busy !== ''

  useEffect(() => {
    if (mode !== 'stills' || !selectedPanelId || locked || !catalogAssets.length) return
    const key = konfigKeyPanel(selectedPanelId)
    if (stillSeedStarted.current.has(key)) return
    const b = board.konfig?.bundles[key]
    const panelRow = board.panels.find((p) => p.id === selectedPanelId)
    if (
      panelRow?.stillUrl?.startsWith('http') &&
      (b?.approvedAt || b?.regieReview?.ok || b?.paintEn?.trim())
    ) {
      stillSeedStarted.current.add(key)
      return
    }
    if (b?.chat?.length && (b.suggestedAttachments?.length ?? 0) > 0) {
      stillSeedStarted.current.add(key)
      return
    }
    stillSeedStarted.current.add(key)
    void api.ai
      .filmKonfigSeedStill(dialogId, selectedPanelId)
      .then((result) => {
        onApplied(result.dialog, result.board)
        if (result.bundle && !panelRow?.stillUrl?.startsWith('http')) {
          setPaintDraft(result.bundle.paintEn)
          setAttachments(result.bundle.attachments ?? [])
        }
        if (result.seededChat) {
          setStatus('Die Regie hat einen ersten Vorschlag für Prompt und Anhänge gemacht.')
        }
      })
      .catch(() => {
        /* Seed ist optional — kein harter Fehler. */
      })
  }, [mode, selectedPanelId, catalogAssets.length, dialogId, board.konfig?.bundles, locked, onApplied])

  const hiddenSet = useMemo(() => {
    if (!hideOtherCatalog) return new Set<string>()
    const hidden = new Set<string>()
    for (const person of continuity?.people ?? []) {
      const pick =
        activeAssetIdForPerson(activeRefs, person.name) ||
        portraitFor(continuity?.portraitStamps, person.name)?.assetId
      for (const asset of assetsForRegiebuchName(catalogAssets, 'character', person.name, new Set())) {
        if (pick && asset.id !== pick) hidden.add(asset.id)
      }
    }
    for (const place of continuity?.places ?? []) {
      const pick =
        activeAssetIdForPlace(activeRefs, place.name) ||
        roomPlateFor(continuity?.plates, place.name)?.assetId
      for (const asset of assetsForRegiebuchName(catalogAssets, 'environment', place.name, new Set())) {
        if (pick && asset.id !== pick) hidden.add(asset.id)
      }
    }
    return hidden
  }, [hideOtherCatalog, continuity, activeRefs, catalogAssets])

  const catalogSections = useMemo(
    () =>
      konfigCatalogPickSections({
        library: catalogAssets,
        board,
        continuity,
        active: activeRefs,
        currentPanelId: mode === 'stills' ? selectedPanelId : undefined,
        hiddenAssetIds: hiddenSet,
      }),
    [catalogAssets, board, continuity, activeRefs, mode, selectedPanelId, hiddenSet],
  )

  const namesOnlyEffective = useMemo(
    () => regiebuchNamesOnlyActive(continuity, activeRefs, regiebuchNamesOnly),
    [continuity, activeRefs, regiebuchNamesOnly],
  )

  const regiebuchStale = useMemo(
    () =>
      regiebuchStaleFromActiveRefs(continuity, activeRefs, catalogAssets, board.konfig?.bundles, {
        namesOnly: namesOnlyEffective,
      }),
    [continuity, activeRefs, catalogAssets, board.konfig?.bundles, namesOnlyEffective],
  )

  const saveActiveRefs = async (
    next: FilmKonfigActiveRefs,
    namesOnly?: boolean,
  ) => {
    setBusy('active')
    setError('')
    try {
      const result = await api.ai.filmKonfigActiveRefs(dialogId, next, namesOnly)
      setActiveRefs(normalizeActiveRefs(result.board.konfig))
      onApplied(result.dialog, result.board)
      setStatus('Aktive Referenzen gespeichert.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const pickActivePerson = (name: string, assetId: string) => {
    const key = name.trim().toLowerCase()
    const next: FilmKonfigActiveRefs = {
      ...activeRefs,
      personAssetId: { ...activeRefs.personAssetId, [key]: assetId },
    }
    setActiveRefs(next)
    void saveActiveRefs(next, regiebuchNamesOnly)
  }

  const pickActivePlace = (name: string, assetId: string) => {
    const key = name.trim().toLowerCase()
    const next: FilmKonfigActiveRefs = {
      ...activeRefs,
      placeAssetId: { ...activeRefs.placeAssetId, [key]: assetId },
    }
    setActiveRefs(next)
    void saveActiveRefs(next, regiebuchNamesOnly)
  }

  const toggleRegiebuchNamesOnly = (checked: boolean) => {
    const explicit = checked ? true : false
    setRegiebuchNamesOnly(explicit)
    void saveActiveRefs(activeRefs, explicit)
  }

  const proposeRegiebuchSync = async () => {
    setBusy('sync')
    setError('')
    setSyncConflict([])
    setStatus('Die Regie liest Dialog und Referenzen …')
    try {
      const result = await api.ai.filmKonfigRegiebuchSyncPropose(dialogId)
      onApplied(result.dialog, result.board)
      setStatus(result.proposal.noteDe ?? 'Vorschlag steht — bitte bestätigen.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Vorschlag fehlgeschlagen.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const applyRegiebuchSync = async (force = false) => {
    setBusy('sync')
    setError('')
  setSyncConflict([])
    try {
      const result = await api.ai.filmKonfigRegiebuchSyncApply(dialogId, force)
      if (!force && result.conflicts?.length) {
        setSyncConflict(result.conflicts)
        setStatus(result.noteDe)
        return
      }
      onApplied(result.dialog, result.board)
      setSyncConflict([])
      setStatus(result.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regiebuch konnte nicht angepasst werden.')
    } finally {
      setBusy('')
    }
  }

  const sendChat = async (overrideMsg?: string) => {
    const msg = (overrideMsg ?? chatDraft).trim()
    if (!msg) return
    const target =
      mode === 'figures' ? selectedPerson : mode === 'rooms' ? selectedPlace : selectedPanelId
    if (!target) return
    setBusy('chat')
    setError('')
    setChatWarn('')
    setStatus('Die Regie antwortet …')
    try {
      const result = await api.ai.filmKonfigChat(dialogId, mode, target, msg, attachments)
      onApplied(result.dialog, result.board)
      setChatDraft('')
      setPaintDraft(result.bundle.paintEn)
      setAttachments(result.bundle.attachments)
      if (result.chatNeedsRetry) {
        setChatRetryMsg(msg)
        setChatWarn(result.chatWarnDe ?? KONFIG_CHAT_RETRY_DE)
        setStatus('Der Chat steht — bitte noch einmal senden.')
      } else {
        setChatRetryMsg('')
        setStatus('Die Regie hat den Prompt aktualisiert.')
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Chat fehlgeschlagen.'
      if (/JSON der KI war ungültig/i.test(text)) {
        setChatRetryMsg(msg)
        setChatWarn(KONFIG_CHAT_RETRY_DE)
        setError('')
        setStatus('')
      } else {
        setError(text)
        setStatus('')
      }
    } finally {
      setBusy('')
    }
  }

  const clearMalerFromChat = async () => {
    if (!targetKey || !bundle?.lastResultUrl) return
    setBusy('save')
    setError('')
    try {
      const next: KonfigPromptBundle = {
        ...bundle,
        lastResultUrl: undefined,
        updatedAt: new Date().toISOString(),
      }
      const result = await api.ai.filmKonfigBundle(dialogId, next)
      onApplied(result.dialog, result.board)
      setChatWarn('')
      setChatRetryMsg('')
      setStatus('Das Malerbild wird beim nächsten Chat nicht mehr mitgeschickt.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konnte nicht speichern.')
    } finally {
      setBusy('')
    }
  }

  const savePrompt = async () => {
    if (!targetKey || !bundle) return
    setBusy('save')
    setError('')
    try {
      const next: KonfigPromptBundle = {
        ...bundle,
        paintEn: paintDraft.trim(),
        attachments,
        ...(mode === 'stills'
          ? { sendLastStillToPainter: sendLastStillToPainter || undefined }
          : {}),
        updatedAt: new Date().toISOString(),
      }
      const result = await api.ai.filmKonfigBundle(dialogId, next)
      onApplied(result.dialog, result.board)
      setStatus('Prompt gespeichert.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const applyLookDe = async (force = false) => {
    if (!targetKey) return
    setBusy('regiebuch')
    setError('')
    setRegiebuchConflict([])
    setStatus('Regiebuch wird angepasst …')
    try {
      const result = await api.ai.filmKonfigRegiebuchLookDe(dialogId, targetKey, force)
      if (!force && result.conflicts?.length) {
        setRegiebuchConflict(result.conflicts)
        setStatus(result.noteDe)
        return
      }
      onApplied(result.dialog, result.board)
      setRegiebuchConflict([])
      setStatus(result.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regiebuch konnte nicht gespeichert werden.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const adoptImage = async () => {
    if (!targetKey) return
    setBusy('adopt')
    setError('')
    setStatus('Bild wird übernommen …')
    try {
      const result = await api.ai.filmKonfigAdopt(
        dialogId,
        targetKey,
        mode === 'stills' ? adoptRefApproved : undefined,
      )
      onApplied(result.dialog, result.board)
      setStatus(result.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Übernehmen fehlgeschlagen.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const sendPaint = async () => {
    if (!targetKey) return
    if (!paintDraft.trim()) {
      setError('Der Prompt an den Maler ist noch leer.')
      return
    }
    setBusy('paint')
    setError('')
    setStatus('Der Maler läuft … (kann einige Minuten brauchen)')
    try {
      const base = bundle ?? {
        key: targetKey,
        kind: mode === 'figures' ? 'person' : mode === 'rooms' ? 'place' : 'panel',
        target:
          mode === 'figures' ? selectedPerson : mode === 'rooms' ? selectedPlace : selectedPanelId,
        chat: [],
        paintEn: paintDraft,
        attachments,
        attachmentsSummaryDe: attachmentSummaryDe(attachments),
        updatedAt: new Date().toISOString(),
      }
      const saved = await api.ai.filmKonfigBundle(dialogId, {
        ...base,
        paintEn: paintDraft.trim(),
        attachments,
        ...(mode === 'stills'
          ? { sendLastStillToPainter: sendLastStillToPainter || undefined }
          : {}),
      })
      onApplied(saved.dialog, saved.board)
      const painted = await api.ai.filmKonfigPaint(dialogId, targetKey, styleId)
      onApplied(painted.dialog, painted.board)
      if (mode === 'stills' && painted.reviewPending) {
        setStatus('Neues Bild ist da — die Regie prüft genau diese Vorschau (kein zweites Malen).')
        setBusy('regie-review')
        try {
          const reviewed = await api.ai.filmKonfigReviewAfterPaint(dialogId, targetKey)
          onApplied(reviewed.dialog, reviewed.board)
          setStatus(reviewed.noteDe)
        } catch (reviewErr) {
          setError(
            reviewErr instanceof Error
              ? reviewErr.message
              : 'Regie-Prüfung fehlgeschlagen — das neue Bild bleibt trotzdem in der Vorschau.',
          )
          setStatus('Neues Bild ist gespeichert. Regie-Prüfung offen — Seite neu laden oder kurz warten.')
        }
      } else {
        setStatus(painted.noteDe)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Malen fehlgeschlagen.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const attachmentFromCatalogAsset = (
    asset: import('../../shared/story-types').StoryLibraryAsset,
    labelDe?: string,
    slot?: KonfigAttachment['slot'],
    slotName?: string,
  ): KonfigAttachment => {
    const resolvedSlot =
      slot ??
      (asset.type === 'character' ? 'person' : asset.type === 'environment' ? 'place' : 'extra')
    const resolvedSlotName =
      slotName?.trim() ||
      (resolvedSlot === 'place' && selectedPlace
        ? selectedPlace
        : resolvedSlot === 'person' && selectedPerson
          ? selectedPerson
          : asset.name)
    return {
      id: `catalog-${asset.id}-${Date.now().toString(36)}`,
      labelDe: labelDe?.trim() || asset.description?.trim() || asset.name,
      url: asset.imageUrl as string,
      source: 'catalog',
      assetId: asset.id,
      slot: resolvedSlot,
      slotName: resolvedSlotName,
    }
  }

  const addCatalogAsset = (asset: import('../../shared/story-types').StoryLibraryAsset) => {
    if (!asset.imageUrl) return
    setAttachments((prev) => mergeKonfigAttachments(prev, [attachmentFromCatalogAsset(asset)]))
  }

  const addStillPanelRef = (stillUrl: string, labelDe: string) => {
    if (!stillUrl.startsWith('http')) return
    const attach: KonfigAttachment = {
      id: `still-ref-${Date.now().toString(36)}`,
      labelDe,
      url: stillUrl,
      source: 'catalog',
      slot: 'extra',
      slotName: labelDe,
    }
    setAttachments((prev) => mergeKonfigAttachments(prev, [attach]))
  }

  const restoreStill = async (imageUrl: string) => {
    if (!targetKey) return
    setBusy('save')
    setError('')
    try {
      const result = await api.ai.filmKonfigRestoreStill(dialogId, targetKey, imageUrl)
      onApplied(result.dialog, result.board)
      setStatus(result.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Wiederherstellen fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const applyReviewCorrection = async () => {
    if (!bundle || !targetKey) return
    const review = bundle.regieReview
    if (!review || review.ok) return
    setBusy('save')
    setError('')
    try {
      let nextAttachments = [...attachments]
      if (review.suggestedAttachments?.length) {
        for (const s of review.suggestedAttachments) {
          const resolved = resolveKonfigSuggestion(s, catalogAssets, activeRefs, continuity)
          if (!resolved) continue
          nextAttachments = mergeKonfigAttachments(nextAttachments, [
            attachmentFromCatalogAsset(
              resolved.asset,
              resolved.labelDe,
              resolved.slot,
              resolved.slotName,
            ),
          ])
        }
      }
      if (review.attachArchiveUrl?.startsWith('http')) {
        const archiveAttach: KonfigAttachment = {
          id: `archive-ref-${Date.now().toString(36)}`,
          labelDe: 'Anlage Fehlversuch (Regie)',
          url: review.attachArchiveUrl,
          source: 'paste',
          slot: 'extra',
          slotName: 'Fehlversuch',
        }
        nextAttachments = mergeKonfigAttachments(nextAttachments, [archiveAttach])
      }
      const nextPaint = review.suggestedPaintEn?.trim() || review.fixEn?.trim() || paintDraft
      const next: KonfigPromptBundle = {
        ...bundle,
        paintEn: nextPaint,
        ...(review.suggestedCameraDe?.trim() ? { cameraDe: review.suggestedCameraDe.trim() } : {}),
        attachments: nextAttachments,
        attachmentsSummaryDe: attachmentSummaryDe(nextAttachments),
        ...(review.suggestedAttachments?.length ? { suggestedAttachments: review.suggestedAttachments } : {}),
        updatedAt: new Date().toISOString(),
      }
      const result = await api.ai.filmKonfigBundle(dialogId, next)
      onApplied(result.dialog, result.board)
      setPaintDraft(nextPaint)
      setAttachments(nextAttachments)
      setStatus(
        'Korrekturvorschlag übernommen — «Altes Szenenbild»-Haken nur an, wenn du bewusst vom Fehlversuch aus weiterbauen willst.',
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Korrektur konnte nicht übernommen werden.')
    } finally {
      setBusy('')
    }
  }

  const applySuggestedAttachments = async (only?: KonfigSuggestedAttachment) => {
    if (!bundle || !targetKey) return
    const suggestions = only ? [only] : (bundle.suggestedAttachments ?? [])
    if (!suggestions.length) return
    const added: KonfigAttachment[] = []
    for (const s of suggestions) {
      const resolved = resolveKonfigSuggestion(s, catalogAssets, activeRefs, continuity)
      if (!resolved) continue
      added.push(
        attachmentFromCatalogAsset(
          resolved.asset,
          resolved.labelDe,
          resolved.slot,
          resolved.slotName,
        ),
      )
    }
    if (!added.length) {
      setError('Die Empfehlung konnte keinem Katalog-Bild zugeordnet werden.')
      return
    }
    const nextAttachments = mergeKonfigAttachments(attachments, added)
    setAttachments(nextAttachments)
    setBusy('save')
    setError('')
    try {
      const rest =
        only && bundle.suggestedAttachments
          ? bundle.suggestedAttachments.filter((x) => x !== only)
          : undefined
      const next: KonfigPromptBundle = {
        ...bundle,
        attachments: nextAttachments,
        updatedAt: new Date().toISOString(),
      }
      if (only && rest?.length) next.suggestedAttachments = rest
      else delete next.suggestedAttachments
      const result = await api.ai.filmKonfigBundle(dialogId, next)
      onApplied(result.dialog, result.board)
      setStatus('Empfohlene Anhänge übernommen.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const onPasteFile = useCallback(
    async (file: File, labelDe?: string) => {
      const reader = new FileReader()
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'))
        reader.readAsDataURL(file)
      })
      const { attachment } = await api.ai.filmKonfigAttach(dialogId, dataUrl, labelDe?.trim() || file.name)
      setAttachments((prev) => [...prev, attachment])
    },
    [dialogId],
  )

  const onStage3dCapture = useCallback(
    async (file: File) => {
      await onPasteFile(file, KONFIG_STAGE3D_ATTACH_LABEL)
      setStatus('3D-Skizze hängt am Prompt — Perspektive und Pult-Position bleiben so.')
    },
    [onPasteFile],
  )

  const panel = board.panels.find((p) => p.id === selectedPanelId)
  const scene = board.scenes.find((s) => s.id === selectedSceneId)
  const sceneTitle = scene?.title ?? ''
  const currentPanelLineIds = useMemo(() => {
    if (!panel || !dialog) return new Set<string>()
    const lines = panelDialogueLines(panel, dialog, scenePanels, sceneTitle)
    const ids = new Set(panel.lineIds ?? [])
    for (const line of lines) {
      if (line.lineId) ids.add(line.lineId)
    }
    return ids
  }, [panel, dialog, scenePanels, sceneTitle])
  const sceneDialogLines = useMemo(() => {
    if (!dialog) return []
    return sceneSpokenLines(scenePanels, dialog, sceneTitle)
  }, [dialog, scenePanels, sceneTitle])
  const paintArchive = useMemo(() => {
    if (mode === 'stills' && panel) {
      return konfigPaintArchiveMerged(bundle?.paintArchive, panel.regieAttempts)
    }
    return konfigPaintArchiveMerged(bundle?.paintArchive, undefined)
  }, [mode, panel, bundle?.paintArchive, panel?.regieAttempts])
  const resultUrl = useMemo(() => {
    if (mode === 'stills' && panel?.stillUrl?.startsWith('http')) {
      return panel.stillUrl
    }
    if (bundle?.lastResultUrl?.startsWith('http')) return bundle.lastResultUrl
    if (mode === 'figures' && selectedPerson) {
      return portraitFor(continuity?.portraitStamps, selectedPerson)?.url
    }
    if (mode === 'rooms' && selectedPlace) {
      return roomPlateFor(continuity?.plates, selectedPlace)?.url
    }
    return panel?.stillUrl
  }, [
    mode,
    panel?.stillUrl,
    bundle?.lastResultUrl,
    selectedPerson,
    selectedPlace,
    continuity?.portraitStamps,
    continuity?.plates,
  ])
  const previewVersion = useMemo(() => {
    if (!resultUrl?.startsWith('http')) return ''
    const entry = paintArchive.find((e) => e.url === resultUrl)
    return entry?.at ?? ''
  }, [resultUrl, paintArchive])
  const resultUrlDisplay =
    resultUrl?.startsWith('http') && previewVersion
      ? `${resultUrl}${resultUrl.includes('?') ? '&' : '?'}v=${encodeURIComponent(previewVersion)}`
      : resultUrl
  const regieReviewForPreview = useMemo(() => {
    const r = bundle?.regieReview
    if (!r || !panel?.stillUrl?.startsWith('http')) return r
    if (!r.stillUrl || r.stillUrl === panel.stillUrl) return r
    return undefined
  }, [bundle?.regieReview, panel?.stillUrl])
  const malerContextLabel =
    bundle?.lastResultUrl?.startsWith('http')
      ? 'Letztes Bild vom Maler — die Regie sieht es beim nächsten Chat.'
      : ''
  const discussPaintStarter =
    mode === 'rooms'
      ? 'Schau dir das letzte Raumbild an: stimmen Wände, Möbel und Perspektive? Das Puppenhaus von oben war falsch — ich will Augenhöhe im Raum.'
      : mode === 'figures'
        ? 'Schau dir das letzte Stammbild an: stimmt Gesicht, Haare und Kleidung?'
        : 'Schau dir das letzte Szenenbild an: passt es zum Satz und zur Kamera?'
  const adoptLabel =
    mode === 'stills' ? 'Bild übernehmen' : 'Bild als Referenz übernehmen'
  const adoptHint = bundle?.approvedAt
    ? 'Dieses Bild gilt schon als Referenz — du musst nicht noch einmal senden.'
    : resultUrl
      ? 'Passt dir dieses Bild? Dann übernehmen — der Maler läuft nicht noch einmal.'
      : ''

  const syncProposal = board.konfig?.regiebuchSyncProposal

  const openRefPreview = (url: string | undefined | null, title: string) => {
    if (!url?.startsWith('http')) return
    setRefLightbox({ url, title })
  }

  return (
    <section className="film-konfig" aria-label="Konfig Regieseite">
      {refLightbox ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setRefLightbox(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setRefLightbox(null)
          }}
        >
          <h2 id="film-konfig-ref-lightbox-title" className="visually-hidden">
            {refLightbox.title}
          </h2>
          <figure
            className="modal film-konfig-ref-lightbox"
            role="dialog"
            aria-labelledby="film-konfig-ref-lightbox-title"
            onClick={(e) => e.stopPropagation()}
          >
            <img src={refLightbox.url} alt={refLightbox.title} />
            <figcaption className="muted">{refLightbox.title}</figcaption>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setRefLightbox(null)}>
                Schliessen
              </button>
            </div>
          </figure>
        </div>
      ) : null}
      <div className="film-konfig-zones muted">
        <p>
          <strong>Konfig</strong> (Reiter unten): hier planst und änderst du — Figuren, Räume, Szenenbilder, Chat,
          Senden an den Maler.
        </p>
        <p>
          <strong>Aktive Referenzen</strong> (Kasten darunter): welche Katalog-Bilder <em>diese Geschichte</em> für Chat
          und Maler nutzt — nicht der ganze Katalog.
        </p>
        <p>
          <strong>
            <Link to={`/library?dialog=${dialogId}`}>Bibliothek: Bilder speichern &amp; holen</Link>
          </strong>{' '}
          — über alle Geschichten; «Nehmen» legt ein Bild im Katalog ab, hier wählst du es als aktiv.
        </p>
      </div>
      {regiebuchStale ? (
        <div className="alert alert-warn film-konfig-banner" role="status">
          {regiebuchStale.bannerDe}
        </div>
      ) : null}
      <div className="film-konfig-active-refs">
        <h2 className="film-konfig-col-title">Aktive Referenzen — für diese Geschichte</h2>
        <p className="muted">
          Pro Person und Ort genau ein Katalogbild — nur diese gehen in Chat und Maler. Klick aufs Vorschaubild öffnet
          es gross, damit du mit der Regie drüber reden kannst. Viele gleiche Namen im Katalog? Hier eine wählen, Rest
          optional ausblenden.
        </p>
        <label className="film-konfig-field film-konfig-adopt-opt">
          <input
            type="checkbox"
            checked={hideOtherCatalog}
            disabled={locked}
            onChange={(e) => setHideOtherCatalog(e.target.checked)}
          />
          <span>Andere Katalog-Doppelte in der Auswahl ausblenden</span>
        </label>
        <label className="film-konfig-field film-konfig-adopt-opt">
          <input
            type="checkbox"
            checked={namesOnlyEffective}
            disabled={locked}
            onChange={(e) => toggleRegiebuchNamesOnly(e.target.checked)}
          />
          <span>
            Drehbuch: nur Namen + Notizen
            {regiebuchNamesOnly === undefined && namesOnlyEffective ? ' (automatisch, weil alle Referenzen gewählt)' : ''}
          </span>
        </label>
        <ul className="film-konfig-active-list">
          {(continuity?.people ?? []).map((person) => {
            const options = assetsForRegiebuchName(catalogAssets, 'character', person.name, hiddenSet)
            const value =
              activeAssetIdForPerson(activeRefs, person.name) ||
              portraitFor(continuity?.portraitStamps, person.name)?.assetId ||
              ''
            return (
              <li key={person.name} className="film-konfig-active-row">
                <span className="film-konfig-active-label">{person.name}</span>
                <select
                  className="input"
                  disabled={locked || !options.length}
                  value={value}
                  onChange={(e) => pickActivePerson(person.name, e.target.value)}
                >
                  <option value="">{options.length ? '— wählen —' : 'Kein Katalogbild'}</option>
                  {options.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </select>
                {value ? (
                  <button
                    type="button"
                    className="film-konfig-active-thumb-btn"
                    title={`${person.name}: Referenzbild in gross`}
                    onClick={() => openRefPreview(options.find((a) => a.id === value)?.imageUrl, person.name)}
                  >
                    <SmallImg
                      className="film-konfig-active-thumb"
                      src={options.find((a) => a.id === value)?.imageUrl}
                      alt=""
                    />
                  </button>
                ) : null}
              </li>
            )
          })}
          {(continuity?.places ?? []).map((place) => {
            const options = assetsForRegiebuchName(catalogAssets, 'environment', place.name, hiddenSet)
            const value =
              activeAssetIdForPlace(activeRefs, place.name) ||
              roomPlateFor(continuity?.plates, place.name)?.assetId ||
              ''
            return (
              <li key={place.name} className="film-konfig-active-row">
                <span className="film-konfig-active-label">{place.name}</span>
                <select
                  className="input"
                  disabled={locked || !options.length}
                  value={value}
                  onChange={(e) => pickActivePlace(place.name, e.target.value)}
                >
                  <option value="">{options.length ? '— wählen —' : 'Kein Raumbild'}</option>
                  {options.map((asset) => (
                    <option key={asset.id} value={asset.id}>
                      {asset.name}
                    </option>
                  ))}
                </select>
                {value ? (
                  <button
                    type="button"
                    className="film-konfig-active-thumb-btn"
                    title={`${place.name}: Referenzbild in gross`}
                    onClick={() => openRefPreview(options.find((a) => a.id === value)?.imageUrl, place.name)}
                  >
                    <SmallImg
                      className="film-konfig-active-thumb"
                      src={options.find((a) => a.id === value)?.imageUrl}
                      alt=""
                    />
                  </button>
                ) : null}
              </li>
            )
          })}
        </ul>
        <div className="film-konfig-prompt-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={locked}
            onClick={() => void proposeRegiebuchSync()}
          >
            {busy === 'sync' ? '…' : 'Drehbuch an Referenzen anpassen'}
          </button>
        </div>
        {syncProposal ? (
          <div className="film-konfig-regiebuch-pending">
            <p className="muted">
              <strong>Vorschlag fürs ganze Regiebuch:</strong>{' '}
              {namesOnlyEffective
                ? syncProposal.noteDe ||
                  'Nur Kurzzeiger — Aussehen und Räume stehen in den aktiven Katalog-Bildern.'
                : syncProposal.noteDe}
            </p>
            <ul className="film-konfig-sync-list">
              {syncProposal.people.map((p) => (
                <li key={p.name}>
                  <strong>{p.name}:</strong> {p.lookDe}
                  {p.conflictDe ? ` — ${p.conflictDe}` : ''}
                </li>
              ))}
              {syncProposal.places.map((p) => (
                <li key={p.name}>
                  <strong>{p.name}:</strong> {p.lookDe}
                  {p.conflictDe ? ` — ${p.conflictDe}` : ''}
                </li>
              ))}
            </ul>
            {syncConflict.length ? (
              <p className="alert alert-warn" role="alert">
                {syncConflict.join(' ')}{' '}
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={locked}
                  onClick={() => void applyRegiebuchSync(true)}
                >
                  Trotzdem ins Regiebuch
                </button>
              </p>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={locked}
              onClick={() => void applyRegiebuchSync(false)}
            >
              {busy === 'sync' ? '…' : 'Vorschlag ins Regiebuch übernehmen'}
            </button>
          </div>
        ) : null}
      </div>
      <p className="muted film-konfig-modes-lead">Planen und ändern — Figuren, Räume, dann Szenenbilder.</p>
      <div className="film-konfig-modes" role="tablist">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            className={`film-konfig-mode${mode === item.id ? ' is-active' : ''}`}
            disabled={locked}
            onClick={() => setMode(item.id)}
          >
            {t(item.label)}
          </button>
        ))}
      </div>

      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="alert alert-info" role="status">
          {status}
        </p>
      ) : null}

      <FilmRegiebuch
        dialogId={dialogId}
        board={board}
        styleId={styleId}
        disabled={locked}
        onApplied={onApplied}
      />

      <div className="film-konfig-layout">
        <aside className="film-konfig-sidebar">
          {mode === 'figures' ? (
            <>
              <h2 className="film-konfig-side-title">Figuren</h2>
              <ul className="film-konfig-list">
                {(continuity?.people ?? []).map((person) => (
                  <li key={person.name}>
                    <button
                      type="button"
                      className={`film-konfig-pick${selectedPerson === person.name ? ' is-active' : ''}`}
                      disabled={locked}
                      onClick={() => setSelectedPerson(person.name)}
                    >
                      {person.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {mode === 'rooms' ? (
            <>
              <h2 className="film-konfig-side-title">Räume</h2>
              <ul className="film-konfig-list">
                {(continuity?.places ?? []).map((place) => (
                  <li key={place.name}>
                    <button
                      type="button"
                      className={`film-konfig-pick${selectedPlace === place.name ? ' is-active' : ''}`}
                      disabled={locked}
                      onClick={() => setSelectedPlace(place.name)}
                    >
                      {place.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {mode === 'stills' ? (
            <>
              <h2 className="film-konfig-side-title">Szenenbilder</h2>
              <label className="film-konfig-field">
                <span className="muted">Szene</span>
                <select
                  className="input"
                  value={selectedSceneId}
                  disabled={locked}
                  onChange={(e) => {
                    setSelectedSceneId(e.target.value)
                    setSelectedPanelId('')
                  }}
                >
                  {board.scenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.title}
                    </option>
                  ))}
                </select>
              </label>
              <ul className="film-konfig-list">
                {scenePanels.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={`film-konfig-pick${selectedPanelId === p.id ? ' is-active' : ''}`}
                      disabled={locked}
                      onClick={() => setSelectedPanelId(p.id)}
                    >
                      {KONFIG_SCENE_STILL_LABEL} {stillPackNumber(board, p)} — {p.caption.slice(0, 42)}
                      {p.caption.length > 42 ? '…' : ''}
                    </button>
                  </li>
                ))}
              </ul>
              {panel ? (
                <p className="film-konfig-jump">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const name = panel.closeupSpeaker || panel.placements[0]?.name
                      if (name) {
                        setMode('figures')
                        setSelectedPerson(name)
                      }
                    }}
                  >
                    Zurück zu Figur {panel.closeupSpeaker || panel.placements[0]?.name || '…'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setMode('rooms')
                      setSelectedPlace(panel.settingHint || continuity?.places[0]?.name || '')
                    }}
                  >
                    Raum {panel.settingHint || continuity?.places[0]?.name || '…'} planen
                  </button>
                </p>
              ) : null}
            </>
          ) : null}
        </aside>

        <div className="film-konfig-work">
          <div className="film-konfig-chat-col">
            <h2 className="film-konfig-col-title">Chat mit der Regie</h2>
            {malerContextLabel ? (
              <div className="film-konfig-painter-ctx" role="status">
                <p>{malerContextLabel}</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={locked}
                  onClick={() => void clearMalerFromChat()}
                >
                  Malerbild aus dem Chat nehmen
                </button>
              </div>
            ) : null}
            {chatWarn ? (
              <p className="alert alert-warn" role="alert">
                {chatWarn}{' '}
                {chatRetryMsg ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={locked}
                    onClick={() => void sendChat(chatRetryMsg)}
                  >
                    {busy === 'chat' ? '…' : 'Nochmal senden'}
                  </button>
                ) : null}
              </p>
            ) : null}
            <div className="film-konfig-thread" aria-live="polite">
              {(bundle?.chat ?? []).length === 0 ? (
                <p className="muted">Schreib, wie die Figur, der Raum oder das Bild aussehen soll.</p>
              ) : (
                bundle?.chat.map((turn, index) => (
                  <div
                    key={`${turn.at}-${index}`}
                    className={`film-konfig-msg film-konfig-msg--${turn.role}`}
                  >
                    <span className="film-konfig-msg-who">
                      {turn.role === 'user' ? 'Du' : 'Regie'}
                    </span>
                    <p>{turn.text}</p>
                  </div>
                ))
              )}
            </div>
            <label className="film-konfig-field">
              <span className="muted">Deine Nachricht</span>
              <textarea
                className="input"
                rows={3}
                value={chatDraft}
                disabled={locked}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="z.B. Lena trägt ein rotes Kleid und eine Brille …"
              />
            </label>
            {mode === 'rooms' && bundle?.lookDePending ? (
              <div className="film-konfig-regiebuch-pending">
                <p className="muted">
                  <strong>Vorschlag fürs Regiebuch:</strong> {bundle.lookDePending}
                </p>
                {bundle.lookDeConflictDe ? (
                  <p className="alert alert-warn" role="alert">
                    {bundle.lookDeConflictDe}
                  </p>
                ) : null}
                {regiebuchConflict.length ? (
                  <p className="alert alert-warn" role="alert">
                    {regiebuchConflict.join(' ')}{' '}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={locked}
                      onClick={() => void applyLookDe(true)}
                    >
                      Trotzdem ins Regiebuch
                    </button>
                  </p>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={locked}
                  onClick={() => void applyLookDe(false)}
                >
                  {busy === 'regiebuch' ? '…' : 'Ins Regiebuch übernehmen'}
                </button>
              </div>
            ) : null}
            <div className="film-konfig-chat-actions">
              {bundle?.lastResultUrl?.startsWith('http') ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={locked}
                  onClick={() => setChatDraft(discussPaintStarter)}
                >
                  Weiter mit diesem Bild besprechen
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-secondary"
                disabled={locked || !chatDraft.trim()}
                onClick={() => void sendChat()}
              >
                {busy === 'chat' ? '…' : 'An Regie senden'}
              </button>
            </div>

            {(bundle?.suggestedAttachments?.length ?? 0) > 0 ? (
              <div className="film-konfig-suggest" role="status">
                <p className="film-konfig-suggest-title">Regie empfiehlt diese Anhänge</p>
                <div className="film-konfig-suggest-chips">
                  {(bundle?.suggestedAttachments ?? []).map((s, i) => (
                    <button
                      key={`${s.slotName ?? s.assetId ?? i}`}
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={locked}
                      onClick={() => void applySuggestedAttachments(s)}
                    >
                      {konfigSuggestionChipLabel(s, catalogIndex)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={locked}
                  onClick={() => void applySuggestedAttachments()}
                >
                  Empfehlung übernehmen
                </button>
              </div>
            ) : null}

            <details className="film-konfig-attach">
              <summary>Anhänge (Katalog oder Foto)</summary>
              <p className="muted">
                Aus dem{' '}
                <Link to={`/library?dialog=${dialogId}`}>Katalog</Link> oder Foto einfügen. Die Regie
                sagt im Chat, wofür jedes Bild gilt. Auf ein Vorschaubild klicken = gross ansehen.
              </p>
              <div className="film-konfig-attach-list">
                {attachments.map((a, i) => (
                  <figure key={a.id} className="film-konfig-attach-item">
                    <button
                      type="button"
                      className="film-konfig-preview-thumb-btn"
                      onClick={() => openRefPreview(a.url, konfigAttachUiLabel(a, i))}
                    >
                      <SmallImg src={a.url} alt="" className="film-konfig-preview-thumb" />
                    </button>
                    <figcaption>
                      {konfigAttachUiLabel(a, i)}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                      >
                        Entfernen
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
              {catalogSections.map((section) => {
                const body = (
                  <div className="film-konfig-catalog-pick">
                    {section.items.map((item) => {
                      if (item.kind === 'still') {
                        return (
                          <div key={item.panelId} className="film-konfig-catalog-btn">
                            <button
                              type="button"
                              className="film-konfig-preview-thumb-btn"
                              title={`${item.labelDe} — gross ansehen`}
                              onClick={() => openRefPreview(item.stillUrl, item.labelDe)}
                            >
                              <SmallImg src={item.stillUrl} alt="" className="film-konfig-preview-thumb" />
                            </button>
                            <button
                              type="button"
                              className="film-konfig-catalog-add"
                              onClick={() => addStillPanelRef(item.stillUrl, item.labelDe)}
                            >
                              <span>{item.labelDe}</span>
                              {item.subtitleDe ? (
                                <span className="film-konfig-catalog-thumb-sub">{item.subtitleDe}</span>
                              ) : null}
                            </button>
                          </div>
                        )
                      }
                      const { asset, catalogNumber: n, subtitleDe } = item
                      return (
                        <div key={asset.id} className="film-konfig-catalog-btn">
                          <button
                            type="button"
                            className="film-konfig-preview-thumb-btn"
                            title={`Bild ${n}: ${asset.name} — gross ansehen`}
                            onClick={() => openRefPreview(asset.imageUrl, `Bild ${n}: ${asset.name}`)}
                          >
                            <span className="film-konfig-catalog-num" aria-hidden>
                              {n}
                            </span>
                            <SmallImg src={asset.imageUrl} alt="" className="film-konfig-preview-thumb" />
                          </button>
                          <button
                            type="button"
                            className="film-konfig-catalog-add"
                            onClick={() => addCatalogAsset(asset)}
                          >
                            <span>{konfigCatalogThumbLabel(asset, n).split('\n')[0]}</span>
                            {subtitleDe ? (
                              <span className="film-konfig-catalog-thumb-sub">{subtitleDe}</span>
                            ) : null}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )
                if (section.collapsed) {
                  return (
                    <details key={section.id} className="film-konfig-catalog-section">
                      <summary className="film-konfig-catalog-section-title">{section.titleDe}</summary>
                      {body}
                    </details>
                  )
                }
                return (
                  <div key={section.id} className="film-konfig-catalog-section">
                    <p className="film-konfig-catalog-section-title">{section.titleDe}</p>
                    {body}
                  </div>
                )
              })}
              <input
                ref={pasteRef}
                type="file"
                accept="image/*"
                className="visually-hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void onPasteFile(file).catch(() => setError('Foto konnte nicht hochgeladen werden.'))
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => pasteRef.current?.click()}
              >
                Foto wählen oder einfügen
              </button>
            </details>
          </div>

          <div className="film-konfig-prompt-col">
            <h2 className="film-konfig-col-title">Prompt an den Maler</h2>
            {mode === 'stills' ? (
              <p className="muted film-konfig-still-help">
                Die Regie schreibt hier die <strong>Einstellung und Handlung</strong> für genau dieses Bild.
                Aussehen von Personen und Raum kommt aus den <strong>aktiven Referenzen</strong> (Anlage …) — nicht
                noch einmal als langer Text im Prompt.
              </p>
            ) : null}
            {mode === 'stills' && dialog && scene ? (
              <section className="film-konfig-dialog" aria-label="Dialog dieser Szene">
                <h3 className="film-konfig-dialog-title">
                  Dialog — {scene.title || 'Szene'}
                  {panel ? (
                    <span className="muted">
                      {' '}
                      · {KONFIG_SCENE_STILL_LABEL} {stillPackNumber(board, panel)}
                    </span>
                  ) : null}
                </h3>
                {sceneDialogLines.length ? (
                  <ol className="film-konfig-dialog-lines">
                    {sceneDialogLines.map((line) => {
                      const kind = line.kind ?? inferDialogLineKind(line)
                      const text = lineGermanText(line, dialog.targetLanguage, dialog.sourceLanguage)
                      const rawSpeaker = line.speaker?.trim() || ''
                      const speaker =
                        kind === 'action'
                          ? t('editor.lineAction')
                          : rawSpeaker
                            ? shownSpeaker(rawSpeaker, t('chrome.narrator'))
                            : '—'
                      const active = currentPanelLineIds.has(line.id)
                      return (
                        <li
                          key={line.id}
                          className={`film-konfig-dialog-line${active ? ' is-active' : ''}`}
                        >
                          <span className="film-konfig-dialog-who">
                            {speaker}
                            {kind === 'narrator' ? ` (${t('chrome.narrator')})` : kind === 'action' ? '' : null}
                          </span>
                          <span className="film-konfig-dialog-text">{text || '—'}</span>
                        </li>
                      )
                    })}
                  </ol>
                ) : (
                  <p className="muted">Für diese Szene steht noch kein Dialogtext bereit.</p>
                )}
              </section>
            ) : null}
            {mode === 'stills' && panel ? (
              <section className="film-konfig-handlung" aria-label="Handlung für Maler">
                <h3 className="film-konfig-handlung-title">Handlung für Maler</h3>
                <p className="film-konfig-handlung-line">
                  <span className="muted">Satz / Handlung:</span> {panel.caption}
                </p>
                {panel.directorNote ? (
                  <p className="film-konfig-handlung-line">
                    <span className="muted">Regie-Notiz:</span> {panel.directorNote}
                  </p>
                ) : null}
                {bundle?.cameraDe ? (
                  <p className="film-konfig-handlung-line">
                    <span className="muted">Kamera:</span> {bundle.cameraDe}
                  </p>
                ) : panel.regiePlan?.cameraDe ? (
                  <p className="film-konfig-handlung-line">
                    <span className="muted">Kamera (Plan):</span> {panel.regiePlan.cameraDe}
                  </p>
                ) : null}
              </section>
            ) : null}
            {mode === 'stills' ? (
              <Suspense fallback={<p className="muted">3D-Raum wird geladen …</p>}>
                <FilmKonfigStage3d disabled={locked} busy={busy !== ''} onCapture={onStage3dCapture} />
              </Suspense>
            ) : null}
            <p className="muted film-konfig-attach-sum">
              {bundle?.attachmentsSummaryDe || attachmentSummaryDe(attachments) || 'Noch keine Anhänge.'}
            </p>
            <textarea
              className="input film-konfig-paint"
              rows={14}
              value={paintDraft}
              disabled={locked}
              onChange={(e) => setPaintDraft(e.target.value)}
              spellCheck={false}
            />
            {mode === 'stills' ? (
              <label className="film-konfig-field film-konfig-adopt-opt">
                <input
                  type="checkbox"
                  checked={sendLastStillToPainter}
                  disabled={locked}
                  onChange={(e) => setSendLastStillToPainter(e.target.checked)}
                />
                <span>
                  Altes Szenenbild als Referenz mitschicken (sonst nur aktive Referenzen und deine
                  Anhänge)
                </span>
              </label>
            ) : null}
            <div className="film-konfig-prompt-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={locked}
                onClick={() => void savePrompt()}
              >
                {busy === 'save' ? '…' : 'Prompt speichern'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={locked || !paintDraft.trim()}
                onClick={() => void sendPaint()}
              >
                {busy === 'paint' ? 'Maler läuft …' : t('board.sendPaint')}
              </button>
            </div>
            {busy === 'regie-review' ? (
              <p className="muted film-konfig-review-pending" role="status">
                Schritt 2: Die Regie schaut genau das Vorschaubild an — der Maler zeichnet nicht noch einmal.
              </p>
            ) : null}
            {regieReviewForPreview ? (
              <section
                className={`film-konfig-review${regieReviewForPreview.ok ? ' is-ok' : ' is-warn'}`}
                aria-label="Regie-Prüfung"
              >
                <h3 className="film-konfig-review-title">
                  {regieReviewForPreview.ok
                    ? 'Regie: Bild passt'
                    : regieReviewForPreview.checked
                      ? 'Regie: Korrektur vorschlagen'
                      : 'Regie: Prüfung unklar'}
                </h3>
                <p className="muted film-konfig-review-still-hint">Beurteilung gilt für die Vorschau oben.</p>
                <p className="film-konfig-review-note">
                  {regieReviewForPreview.replyDe || regieReviewForPreview.noteDe || '—'}
                </p>
                {!regieReviewForPreview.ok &&
                (regieReviewForPreview.suggestedPaintEn || regieReviewForPreview.fixEn) ? (
                  <p className="muted film-konfig-review-prompt">
                    <span className="film-konfig-review-label">Vorschlag Maler:</span>{' '}
                    {(regieReviewForPreview.suggestedPaintEn || regieReviewForPreview.fixEn || '').slice(0, 280)}
                    {(regieReviewForPreview.suggestedPaintEn || regieReviewForPreview.fixEn || '').length > 280
                      ? '…'
                      : ''}
                  </p>
                ) : null}
                {!regieReviewForPreview.ok &&
                (regieReviewForPreview.suggestedPaintEn ||
                  regieReviewForPreview.fixEn ||
                  regieReviewForPreview.suggestedAttachments?.length ||
                  regieReviewForPreview.attachArchiveUrl) ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={locked}
                    onClick={() => void applyReviewCorrection()}
                  >
                    Korrekturvorschlag übernehmen
                  </button>
                ) : null}
              </section>
            ) : null}
            {paintArchive.length ? (
              <details className="film-konfig-archive" open>
                <summary>Verlauf der Versuche ({paintArchive.length})</summary>
                <ul className="film-konfig-archive-list">
                  {[...paintArchive].reverse().map((entry, revIdx) => {
                    const n = paintArchive.length - revIdx
                    const isCurrent = mode === 'stills' && entry.url === panel?.stillUrl
                    const isReviewed =
                      Boolean(regieReviewForPreview?.stillUrl && entry.url === regieReviewForPreview.stillUrl)
                    return (
                      <li
                        key={`${entry.url}-${entry.at}`}
                        className={`film-konfig-archive-item${isCurrent ? ' is-current' : ''}${isReviewed ? ' is-regie-reviewed' : ''}`}
                      >
                        <button
                          type="button"
                          className="film-konfig-preview-thumb-btn"
                          onClick={() => openRefPreview(entry.url, `Versuch ${n}`)}
                        >
                          <SmallImg src={entry.url} alt="" className="film-konfig-result-img" />
                        </button>
                        <span className="film-konfig-archive-meta">
                          Versuch {n}
                          {isCurrent ? ' · Vorschau' : ''}
                          {isReviewed ? ' · Regie' : ''}
                          {entry.ok === false ? ' · beanstandet' : entry.ok ? ' · ok' : ''}
                        </span>
                        {mode === 'stills' && entry.url !== panel?.stillUrl ? (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            disabled={locked}
                            onClick={() => void restoreStill(entry.url)}
                          >
                            Aktuell setzen
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={locked}
                          onClick={() => addStillPanelRef(entry.url, `Versuch ${n}`)}
                        >
                          Als Anhang
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </details>
            ) : null}
            {resultUrl ? (
              <figure className="film-konfig-result">
                <button
                  type="button"
                  className="film-konfig-preview-thumb-btn film-konfig-result-thumb-btn"
                  onClick={() => openRefPreview(resultUrl, 'Vorschau des Bildes')}
                >
                  <SmallImg
                    src={resultUrlDisplay}
                    alt="Vorschau des Bildes"
                    className="film-konfig-result-img"
                  />
                </button>
                <figcaption className="muted">
                  {busy === 'regie-review'
                    ? 'Vorschau — die Regie prüft genau dieses Bild (ein Malen, ein Prüfschritt).'
                    : bundle?.approvedAt
                      ? 'Übernommene Referenz'
                      : regieReviewForPreview
                        ? 'Vorschau — zuletzt von der Regie beurteilt'
                        : 'Vorschau — letztes gemaltes Bild'}
                </figcaption>
                {adoptHint ? <p className="muted film-konfig-adopt-hint">{adoptHint}</p> : null}
                {mode === 'stills' ? (
                  <label className="film-konfig-field film-konfig-adopt-opt">
                    <input
                      type="checkbox"
                      checked={adoptRefApproved}
                      disabled={locked}
                      onChange={(e) => setAdoptRefApproved(e.target.checked)}
                    />
                    <span>{REF_APPROVE_LABEL_DE}</span>
                  </label>
                ) : null}
                <div className="film-konfig-prompt-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={locked || Boolean(bundle?.approvedAt)}
                    onClick={() => void adoptImage()}
                  >
                    {busy === 'adopt' ? '…' : adoptLabel}
                  </button>
                </div>
              </figure>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

function attachmentSummaryDe(attachments: KonfigAttachment[]): string {
  return formatKonfigAttachSummaryDe(attachments)
}

function defaultPaintEn(
  mode: KonfigWorkbenchMode,
  board: FilmStoryboard,
  person: string,
  place: string,
  panelId: string,
  catalogAssets: import('../../shared/story-types').StoryLibraryAsset[],
): string {
  const c = board.continuity
  const active = normalizeActiveRefs(board.konfig)
  if (mode === 'figures' && person) {
    const row = c?.people.find((p) => p.name === person)
    if (row && activeAssetIdForPerson(active, person)) {
      return konfigMalerLeadEnPerson(row, active, catalogAssets)
    }
    return row?.lookEn ?? ''
  }
  if (mode === 'rooms' && place) {
    const row = c?.places.find((p) => p.name === place)
    if (row && activeAssetIdForPlace(active, place)) {
      return ensureRoomPlatePaintEn(konfigMalerLeadEnPlace(row, active, catalogAssets))
    }
    const look = row?.lookEn ?? ''
    return look ? ensureRoomPlatePaintEn(look) : ''
  }
  if (mode === 'stills' && panelId) {
    const panel = board.panels.find((p) => p.id === panelId)
    return panel?.regiePlan?.paintEn ?? panel?.imageCue ?? panel?.caption ?? ''
  }
  return ''
}