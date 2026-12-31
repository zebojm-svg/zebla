import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { copyTextToClipboard } from '../utils/clipboard'
import { LanguageFlag } from '../components/LanguageFlag'
import type { ClassRoom, Dialog, DialogFolder } from '../types'
import { languageLabel } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { isStoryFolder, normalizeStoryMeta, STORY_LEVELS } from '../../shared/story-project'
import { SmallImg } from '../story/SmallImg'
import { CardMenu, type CardMenuEntry } from '../components/CardMenu'
import { previewUrlFromDialog } from '../../shared/film-publish'
import { PlayLanguagePicker } from '../story/PlayLanguagePicker'
import { filmLanguageAxes, playPath } from '../story/playLanguages'

function folderPath(
  folderId: string | null,
  folders: DialogFolder[],
): DialogFolder[] {
  if (!folderId) return []
  const byId = new Map(folders.map((f) => [f.id, f]))
  const path: DialogFolder[] = []
  let cur: string | null = folderId
  while (cur) {
    const folder = byId.get(cur)
    if (!folder) break
    path.unshift(folder)
    cur = folder.parentId
  }
  return path
}

function isDescendantFolder(
  folderId: string,
  potentialAncestorId: string,
  folders: DialogFolder[],
): boolean {
  const byId = new Map(folders.map((f) => [f.id, f]))
  let cur: string | null = folderId
  while (cur) {
    if (cur === potentialAncestorId) return true
    cur = byId.get(cur)?.parentId ?? null
  }
  return false
}

type MoveTarget = { kind: 'folder'; id: string | null; label: string }

function folderLabel(folderId: string, folders: DialogFolder[]): string {
  return folderPath(folderId, folders)
    .map((f) => f.name)
    .join(' / ')
}

function moveTargets(
  folders: DialogFolder[],
  opts: {
    excludeFolderId?: string
    scope: 'personal' | 'class'
    classId?: string | null
    rootLabel?: string
  },
): MoveTarget[] {
  const targets: MoveTarget[] = []
  if (opts.scope === 'personal') {
    targets.push({ kind: 'folder', id: null, label: opts.rootLabel ?? 'Hauptverzeichnis' })
  }

  for (const folder of folders) {
    if (opts.excludeFolderId && folder.id === opts.excludeFolderId) continue
    if (
      opts.excludeFolderId &&
      isDescendantFolder(folder.id, opts.excludeFolderId, folders)
    ) {
      continue
    }
    if (opts.scope === 'personal') {
      if (folder.scope === 'class') continue
    } else {
      if (folder.scope !== 'class' || folder.classId !== opts.classId) continue
    }
    targets.push({
      kind: 'folder',
      id: folder.id,
      label: folderLabel(folder.id, folders),
    })
  }
  return targets.sort((a, b) => a.label.localeCompare(b.label, 'de'))
}

/**
 * Filme in einem Sammelordner (z. B. einer Serie): direkt darin oder in einem Geschichtenordner darin.
 * main: die häufigste Zielsprache, extra: alle weiteren Sprachen. first: die älteste Folge, für das Titelbild.
 */
function seriesOf(
  folderId: string,
  folders: DialogFolder[],
  dialogs: Dialog[],
): { first: Dialog | null; films: Dialog[]; count: number; main: string; extra: string[]; sources: string[] } {
  const inner = new Set(folders.filter((f) => f.parentId === folderId && f.kind === 'story').map((f) => f.id))
  const films = dialogs
    .filter((d) => d.folderId === folderId || (d.folderId != null && inner.has(d.folderId)))
    .sort((a, b) => String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')))
  const counts = new Map<string, number>()
  for (const d of films) if (d.targetLanguage) counts.set(d.targetLanguage, (counts.get(d.targetLanguage) ?? 0) + 1)
  const main = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
  const extra = [...new Set(films.flatMap((d) => [d.targetLanguage, ...(d.fassungen ?? [])]))].filter(
    (c): c is string => Boolean(c) && c !== main,
  )
  const sources = [...new Set(films.flatMap((d) => filmLanguageAxes(d).sources))]
  return { first: films[0] ?? null, films, count: films.length, main, extra, sources }
}

/** Titelbild einer Kachel: das erste Grundbild, sonst irgendein Bild der Geschichte. */
function coverOf(dialog: Dialog | null | undefined): string {
  if (!dialog) return ''
  const panels = (dialog.filmStoryboard as { panels?: Array<{ stageSceneBaseUrl?: string }> } | null | undefined)?.panels ?? []
  for (const panel of panels) {
    if (panel.stageSceneBaseUrl?.trim()) return panel.stageSceneBaseUrl
  }
  return previewUrlFromDialog(dialog as Parameters<typeof previewUrlFromDialog>[0])
}

/** Sprachen einer Zeile: oben zum Lernen, dahinter die eigenen Sprachen (Untertitel, Wort für Wort). */
function LangAxes({ targets, sources, t }: { targets: string[]; sources: string[]; t: ReturnType<typeof useI18n>['t'] }) {
  return (
    <span className="lang-axes">
      <span className="lang-axis" title={targets.map((c) => languageLabel(c)).join(', ')}>
        <span className="lang-axis-label">{t('play.learn')}</span>
        {targets.map((c) => (
          <LanguageFlag key={c} code={c} />
        ))}
      </span>
      {sources.length ? (
        <span className="lang-axis" title={sources.map((c) => languageLabel(c)).join(', ')}>
          <span className="lang-axis-label">{t('play.with')}</span>
          {sources.map((c) => (
            <LanguageFlag key={c} code={c} />
          ))}
        </span>
      ) : null}
    </span>
  )
}

/** Zwei Knöpfe: Bearbeiten und Abspielen. Hat der Film mehrere Sprachen, fragt Abspielen nach dem Paar. */
function RowActions({ dialog, onPlay, t }: { dialog: Dialog; onPlay: (d: Dialog) => void; t: ReturnType<typeof useI18n>['t'] }) {
  const navigate = useNavigate()
  const { targets, sources } = filmLanguageAxes(dialog)
  const pairs = targets.length * sources.length
  return (
    <span className="tile-icons">
      <Link to={`/dialog/${dialog.id}`} className="btn btn-secondary btn-sm">
        ✏️ {t('dash.edit')}
      </Link>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        onClick={() => (pairs > 1 ? onPlay(dialog) : navigate(playPath(dialog, targets[0] ?? '', sources[0] ?? '')))}
      >
        ▶ {t('dash.play')}
      </button>
    </span>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const { t } = useI18n()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const currentFolderId = searchParams.get('folder')

  const [folders, setFolders] = useState<DialogFolder[]>([])
  const [dialogs, setDialogs] = useState<Dialog[]>([])
  const [classes, setClasses] = useState<ClassRoom[]>([])
  const [loading, setLoading] = useState(true)
  const [aiReady, setAiReady] = useState(true)
  const [error, setError] = useState('')

  const [moveItem, setMoveItem] = useState<
    { type: 'folder' | 'dialog'; id: string; name: string; scope: 'personal' | 'class'; classId?: string | null } | null
  >(null)
  const [moveTargetId, setMoveTargetId] = useState<string>('')

  const [copyDialog, setCopyDialog] = useState<Dialog | null>(null)
  const [copyTargetFolderId, setCopyTargetFolderId] = useState('')
  const [copyBusy, setCopyBusy] = useState(false)
  const [shareBusyId, setShareBusyId] = useState<string | null>(null)
  const [shareCopiedId, setShareCopiedId] = useState<string | null>(null)
  const [levelFilter, setLevelFilter] = useState('')
  const [levelEditId, setLevelEditId] = useState<string | null>(null)
  const [playDialog, setPlayDialog] = useState<Dialog | null>(null)
  const [viewMode, setViewModeState] = useState<'list' | 'tiles'>(() =>
    typeof localStorage !== 'undefined' && localStorage.getItem('zebla-library-view') === 'tiles' ? 'tiles' : 'list',
  )
  const setViewMode = (mode: 'list' | 'tiles') => {
    setViewModeState(mode)
    try {
      localStorage.setItem('zebla-library-view', mode)
    } catch {
      /* egal */
    }
  }
  const [wrapBusyId, setWrapBusyId] = useState<string | null>(null)
  const [films, setFilms] = useState<
    Array<{
      id: string
      title: string
      previewUrl: string
      ownerName: string
      filmLive: boolean
      projectLive: boolean
      shareToken: string | null
      forkedFromTitle: string | null
    }>
  >([])
  const [queue, setQueue] = useState<
    Array<{
      id: string
      title: string
      ownerName: string
      filmLive: boolean
      projectLive: boolean
      filmPending: boolean
      projectPending: boolean
      shareToken: string | null
    }>
  >([])

  const loadLibrary = useCallback(async () => {
    const [libRes, statusRes] = await Promise.all([
      api.library.list(),
      api.ai.status(),
    ])
    setFolders(libRes.folders)
    setDialogs(libRes.dialogs)
    setClasses(libRes.classes)
    setAiReady(statusRes.configured)
    const filmRes = await api.films.list()
    setFilms(filmRes.films)
    if (user?.publishAdmin) {
      const waiting = await api.films.queue()
      setQueue(waiting.queue)
    } else {
      setQueue([])
    }
  }, [user?.publishAdmin])

  useEffect(() => {
    loadLibrary()
      .catch((err) => setError(err instanceof Error ? err.message : t('dash.loadError')))
      .finally(() => setLoading(false))
  }, [loadLibrary])

  const breadcrumbs = useMemo(
    () => folderPath(currentFolderId, folders),
    [currentFolderId, folders],
  )

  const currentFolder = useMemo(
    () => (currentFolderId ? folders.find((f) => f.id === currentFolderId) ?? null : null),
    [currentFolderId, folders],
  )

  const inClassFolder = currentFolder?.scope === 'class'
  const inStoryFolder = isStoryFolder(currentFolder)

  const isTeacherOrMaster = user?.role === 'teacher' || user?.role === 'master'
  const canManageClassFolders = isTeacherOrMaster && inClassFolder
  const canCreateFolder = !inStoryFolder && (!inClassFolder || canManageClassFolders)

  const classRootFolderIds = useMemo(
    () => new Set(classes.map((c) => c.rootFolderId)),
    [classes],
  )

  const classFoldersForCopy = useMemo(
    () =>
      folders
        .filter((f) => f.scope === 'class')
        .sort((a, b) => folderLabel(a.id, folders).localeCompare(folderLabel(b.id, folders), 'de')),
    [folders],
  )

  const hasClassFolders = classFoldersForCopy.length > 0

  const levelOfFolder = (folder: DialogFolder): string =>
    isStoryFolder(folder) ? (dialogs.find((d) => d.folderId === folder.id)?.storyMeta?.level ?? '') : ''

  const allChildFolders = useMemo(
    () =>
      folders
        .filter((f) => (f.parentId ?? null) === (currentFolderId ?? null))
        .sort((a, b) => a.name.localeCompare(b.name, 'de')),
    [folders, currentFolderId],
  )

  const allChildDialogs = useMemo(
    () =>
      dialogs
        .filter((d) => (d.folderId ?? null) === (currentFolderId ?? null))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [dialogs, currentFolderId],
  )

  /** Niveaus, die hier vorkommen: nur dann zeigt die Seite den Filter. */
  const levelsHere = STORY_LEVELS.filter(
    (level) =>
      allChildDialogs.some((d) => d.storyMeta?.level === level) ||
      allChildFolders.some((f) => levelOfFolder(f) === level),
  )
  const activeLevel = levelsHere.some((level) => level === levelFilter) ? levelFilter : ''
  const childFolders = activeLevel
    ? allChildFolders.filter((f) => !isStoryFolder(f) || levelOfFolder(f) === activeLevel)
    : allChildFolders
  const childDialogs = activeLevel
    ? allChildDialogs.filter((d) => d.storyMeta?.level === activeLevel)
    : allChildDialogs

  const saveLevel = async (dialog: Dialog, level: string) => {
    setLevelEditId(null)
    setError('')
    try {
      const { dialog: updated } = await api.dialogs.update(dialog.id, {
        storyMeta: normalizeStoryMeta({ ...dialog.storyMeta, level }),
      })
      setDialogs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.levelError'))
    }
  }

  const levelPicker = (dialog: Dialog) =>
    levelEditId === dialog.id ? (
      <select
        className="input tile-level-select"
        autoFocus
        aria-label={t('dash.setLevel')}
        value={dialog.storyMeta?.level ?? ''}
        onChange={(e) => void saveLevel(dialog, e.target.value)}
        onBlur={() => setLevelEditId(null)}
      >
        <option value="">{t('dash.levelNone')}</option>
        {STORY_LEVELS.map((level) => (
          <option key={level} value={level}>
            {level}
          </option>
        ))}
      </select>
    ) : null

  const openFolder = (folderId: string) => {
    setSearchParams({ folder: folderId })
  }

  const goToRoot = () => setSearchParams({})

  const isClassTeacher = (classId: string | null | undefined) => {
    if (!user || !classId) return false
    if (user.role === 'master') return true
    const classroom = classes.find((c) => c.id === classId)
    return !!classroom && classroom.teacherId === user.id
  }

  const canEditDialog = (dialog: Dialog) => {
    if (!user) return false
    if (dialog.userId === user.id) return true
    if (user.role === 'master') return true
    return isClassTeacher(dialog.classId)
  }

  const canManageFolder = (folder: DialogFolder) => {
    if (folder.scope === 'class') {
      if (classRootFolderIds.has(folder.id) || folder.parentId === null) return false
      return isTeacherOrMaster
    }
    return true
  }

  const createFolder = async () => {
    if (!canCreateFolder) return
    const name = window.prompt(t('dash.folderAsk'))
    if (!name?.trim()) return
    setError('')
    try {
      const { folder } = await api.folders.create(name.trim(), currentFolderId)
      setFolders((prev) => [...prev, folder].sort((a, b) => a.name.localeCompare(b.name, 'de')))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.folderCreateError'))
    }
  }

  const renameFolder = async (folder: DialogFolder) => {
    if (!canManageFolder(folder)) return
    const name = window.prompt(t('dash.folderRename'), folder.name)
    if (!name?.trim() || name.trim() === folder.name) return
    setError('')
    try {
      const { folder: updated } = await api.folders.update(folder.id, { name: name.trim() })
      setFolders((prev) => prev.map((f) => (f.id === updated.id ? updated : f)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.renameError'))
    }
  }

  const renameDialog = async (dialog: Dialog) => {
    if (!canEditDialog(dialog)) return
    const title = window.prompt(t('dash.storyRename'), dialog.title)
    if (!title?.trim() || title.trim() === dialog.title) return
    setError('')
    try {
      const { dialog: updated } = await api.dialogs.update(dialog.id, { title: title.trim() })
      setDialogs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.renameError'))
    }
  }

  /** Teilen: Link erzeugen, öffentlich listen, Zwischenablage (mit Fallback). */
  const shareDialog = async (dialog: Dialog) => {
    if (!canEditDialog(dialog) || dialog.classId) return
    setError('')
    setShareBusyId(dialog.id)
    try {
      let token = dialog.shareToken ?? null
      if (!token) {
        const { dialog: updated } = await api.dialogs.setSharing(dialog.id, true)
        setDialogs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
        token = updated.shareToken ?? null
      }
      if (!token) throw new Error(t('dash.shareFail'))
      const url = `${window.location.origin}/share/${token}`
      await copyTextToClipboard(url)
      setShareCopiedId(dialog.id)
      setTimeout(() => setShareCopiedId(null), 2500)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.shareError'))
    } finally {
      setShareBusyId(null)
    }
  }

  const publishProject = async (dialog: Dialog, level: 'film' | 'project') => {
    if (dialog.userId !== user?.id || dialog.classId) return
    setError('')
    setShareBusyId(dialog.id)
    try {
      const { dialog: updated } = await api.dialogs.publish(dialog.id, level)
      setDialogs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
      await loadLibrary()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.shareError'))
    } finally {
      setShareBusyId(null)
    }
  }

  /** Alle eigenen Folgen einer Serie veröffentlichen (nur die, die es noch nicht sind). */
  const publishSeries = async (films: Dialog[], busyId: string) => {
    const todo = films.filter(
      (d) => d.userId === user?.id && !d.classId && d.filmPublish !== 'live' && d.filmPublish !== 'pending',
    )
    if (!todo.length) return
    setError('')
    setShareBusyId(busyId)
    try {
      for (const d of todo) await api.dialogs.publish(d.id, 'film')
      await loadLibrary()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.shareError'))
    } finally {
      setShareBusyId(null)
    }
  }

  const reviewProject = async (
    id: string,
    level: 'film' | 'project',
    decision: 'live' | 'none',
  ) => {
    setError('')
    setShareBusyId(id)
    try {
      await api.dialogs.review(id, level, decision)
      await loadLibrary()
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.shareError'))
    } finally {
      setShareBusyId(null)
    }
  }

  const stopSharing = async (dialog: Dialog) => {
    if (!canEditDialog(dialog)) return
    setError('')
    setShareBusyId(dialog.id)
    try {
      const { dialog: updated } = await api.dialogs.setSharing(dialog.id, false)
      setDialogs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.shareStopError'))
    } finally {
      setShareBusyId(null)
    }
  }

  const shareFolder = async (folder: DialogFolder) => {
    if (folder.scope === 'class' || !isTeacherOrMaster) return
    setError('')
    setShareBusyId(folder.id)
    try {
      const { updated, dialogs: touched } = await api.folders.setSharing(folder.id, true)
      if (updated === 0) {
        setError(t('dash.folderShareEmpty'))
        return
      }
      setDialogs((prev) => {
        const byId = new Map(touched.map((d) => [d.id, d]))
        return prev.map((d) => byId.get(d.id) ?? d)
      })
      const url = `${window.location.origin}/explore`
      await copyTextToClipboard(url)
      setShareCopiedId(folder.id)
      setTimeout(() => setShareCopiedId(null), 2500)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.folderShareError'))
    } finally {
      setShareBusyId(null)
    }
  }

  const stopShareFolder = async (folder: DialogFolder) => {
    if (folder.scope === 'class' || !isTeacherOrMaster) return
    setError('')
    setShareBusyId(folder.id)
    try {
      const { dialogs: touched } = await api.folders.setSharing(folder.id, false)
      setDialogs((prev) => {
        const byId = new Map(touched.map((d) => [d.id, d]))
        return prev.map((d) => byId.get(d.id) ?? d)
      })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.shareStopError'))
    } finally {
      setShareBusyId(null)
    }
  }

  const [episodeBusyId, setEpisodeBusyId] = useState<string | null>(null)
  const newEpisode = async (dialog: Dialog) => {
    setError('')
    setEpisodeBusyId(dialog.id)
    try {
      const { folder, dialog: created } = await api.storyProjects.episode(dialog.id)
      navigate(`/create?${new URLSearchParams({ id: created.id, folder: folder.id, mode: 'script' }).toString()}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.episodeError'))
    } finally {
      setEpisodeBusyId(null)
    }
  }

  const wrapDialog = async (dialog: Dialog) => {
    if (!canEditDialog(dialog)) return
    setError('')
    setWrapBusyId(dialog.id)
    try {
      const { folder, dialog: updated } = await api.storyProjects.wrap(dialog.id)
      setFolders((prev) => {
        if (prev.some((f) => f.id === folder.id)) {
          return prev.map((f) => (f.id === folder.id ? folder : f))
        }
        return [...prev, folder].sort((a, b) => a.name.localeCompare(b.name, 'de'))
      })
      setDialogs((prev) => prev.map((d) => (d.id === updated.id ? updated : d)))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.moveIntoError'))
    } finally {
      setWrapBusyId(null)
    }
  }

  const deleteFolder = async (folder: DialogFolder) => {
    if (!canManageFolder(folder)) return
    const story = isStoryFolder(folder)
    if (
      !confirm(
        story
          ? t('dash.deleteStoryAsk', { name: folder.name })
          : t('dash.deleteFolderAsk', { name: folder.name }),
      )
    ) {
      return
    }
    setError('')
    try {
      if (story) await api.storyProjects.delete(folder.id)
      else await api.folders.delete(folder.id)
      await loadLibrary()
      if (currentFolderId === folder.id) {
        if (folder.parentId) setSearchParams({ folder: folder.parentId })
        else goToRoot()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.deleteError'))
    }
  }

  const deleteDialog = async (dialog: Dialog) => {
    if (!canEditDialog(dialog)) return
    if (!confirm(t('chrome.deleteConfirm', { title: dialog.title }))) return
    setError('')
    try {
      await api.dialogs.delete(dialog.id)
      setDialogs((d) => d.filter((x) => x.id !== dialog.id))
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.deleteError'))
    }
  }

  const openMoveFolder = (folder: DialogFolder) => {
    if (!canManageFolder(folder)) return
    setMoveItem({
      type: 'folder',
      id: folder.id,
      name: folder.name,
      scope: folder.scope,
      classId: folder.classId,
    })
    setMoveTargetId(folder.parentId ?? '')
  }

  const openMoveDialog = (dialog: Dialog) => {
    if (!canEditDialog(dialog)) return
    const folder = dialog.folderId
      ? folders.find((f) => f.id === dialog.folderId)
      : null
    const scope = folder?.scope === 'class' || dialog.classId ? 'class' : 'personal'
    setMoveItem({
      type: 'dialog',
      id: dialog.id,
      name: dialog.title,
      scope,
      classId: dialog.classId ?? folder?.classId ?? null,
    })
    setMoveTargetId(dialog.folderId ?? '')
  }

  const confirmMove = async () => {
    if (!moveItem) return
    const targetId = moveTargetId === '' ? null : moveTargetId
    setError('')
    try {
      if (moveItem.type === 'folder') {
        const { folder } = await api.folders.update(moveItem.id, { parentId: targetId })
        setFolders((prev) => prev.map((f) => (f.id === folder.id ? folder : f)))
      } else {
        const { dialog } = await api.dialogs.update(moveItem.id, { folderId: targetId })
        setDialogs((prev) => prev.map((d) => (d.id === dialog.id ? dialog : d)))
      }
      setMoveItem(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.moveError'))
    }
  }

  const openCopyToClass = (dialog: Dialog) => {
    const first = classFoldersForCopy[0]
    setCopyDialog(dialog)
    setCopyTargetFolderId(first?.id ?? '')
  }

  const confirmCopyToClass = async () => {
    if (!copyDialog || !copyTargetFolderId) return
    const targetFolder = folders.find((f) => f.id === copyTargetFolderId)
    if (!targetFolder?.classId) {
      setError(t('dash.classOnly'))
      return
    }
    setCopyBusy(true)
    setError('')
    try {
      const { dialog } = await api.dialogs.copyToClass(
        copyDialog.id,
        targetFolder.classId,
        targetFolder.id,
      )
      setDialogs((prev) => [...prev, dialog])
      setCopyDialog(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dash.copyError'))
    } finally {
      setCopyBusy(false)
    }
  }

  const storyDialog = inStoryFolder ? childDialogs[0] ?? null : null
  const createLink = storyDialog
    ? `/dialog/${storyDialog.id}`
    : currentFolderId
      ? `/create?folder=${currentFolderId}`
      : '/create'
  const showNewStory = !inStoryFolder || !storyDialog
  const isEmpty = childFolders.length === 0 && childDialogs.length === 0
  if (loading) {
    return (
      <div className="page-center">
        <p className="muted">{t('dash.loading')}</p>
      </div>
    )
  }

  const moveOptions = moveItem
    ? moveTargets(folders, {
        excludeFolderId: moveItem.type === 'folder' ? moveItem.id : undefined,
        scope: moveItem.scope,
        classId: moveItem.classId,
        rootLabel: t('dashboard.root'),
      })
    : []

  return (
    <div className="dashboard">
      <div className="page-header">
        <div>
          <h1>{t('dashboard.title')}</h1>
          <p className="muted">{t('dash.lead')}</p>
        </div>
        <div className="header-actions">
          <Link to="/library" className="btn btn-secondary" title={t('chrome.catalog')}>
            {t('chrome.catalog')}
          </Link>
          {canCreateFolder && (
            <button type="button" className="btn btn-ghost" onClick={createFolder}>
              + {t('dashboard.newFolder')}
            </button>
          )}
          <Link to={createLink} className="btn btn-primary">
            {inStoryFolder && storyDialog ? t('dashboard.open') : `+ ${t('dashboard.newDialog')}`}
          </Link>
        </div>
      </div>

      <nav className="breadcrumb" aria-label={t('dash.path')}>
        <button type="button" className="breadcrumb-link" onClick={goToRoot}>
          {t('dashboard.root')}
        </button>
        {breadcrumbs.map((folder) => (
          <span key={folder.id} className="breadcrumb-segment">
            <span className="breadcrumb-sep">/</span>
            <button
              type="button"
              className="breadcrumb-link"
              onClick={() => openFolder(folder.id)}
            >
              {folder.name}
            </button>
          </span>
        ))}
      </nav>

      {error && <div className="alert alert-warn">{error}</div>}

      {!currentFolderId && user?.publishAdmin && queue.length > 0 && (
        <section>
          <h2 className="film-shelf-title">{t('dash.waiting')}</h2>
          <div className="film-shelf">
            {queue.map((item) => (
              <article key={item.id} className="film-card">
                <div className="film-card-body">
                  <h3>{item.title}</h3>
                  {item.ownerName ? <p className="dialog-meta">{item.ownerName}</p> : null}
                  <div className="library-card-actions">
                    <Link
                      to={item.shareToken ? `/share/${item.shareToken}` : `/dialog/${item.id}`}
                      className="btn btn-ghost btn-sm"
                    >
                      {t('dash.view')}
                    </Link>
                    {item.projectPending ? (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={shareBusyId === item.id}
                          onClick={() => void reviewProject(item.id, 'project', 'live')}
                        >
                          {t('dash.approve')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === item.id}
                          onClick={() => void reviewProject(item.id, 'project', 'none')}
                        >
                          {t('dash.reject')}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={shareBusyId === item.id}
                          onClick={() => void reviewProject(item.id, 'film', 'live')}
                        >
                          {t('dash.approve')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === item.id}
                          onClick={() => void reviewProject(item.id, 'film', 'none')}
                        >
                          {t('dash.reject')}
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {!currentFolderId && (
        <section>
          <h2 className="film-shelf-title">{t('dash.films')}</h2>
          {films.length === 0 ? (
            <p className="muted">{t('dash.emptyHome')}</p>
          ) : (
            <div className="film-shelf">
              {films.map((film) => (
                <article key={film.id} className="film-card">
                  {film.previewUrl ? (
                    <SmallImg src={film.previewUrl} alt="" />
                  ) : (
                    <div className="film-card-fallback" />
                  )}
                  <div className="film-card-body">
                    <h3>{film.title}</h3>
                    {film.ownerName ? <p className="dialog-meta">{film.ownerName}</p> : null}
                    {film.filmLive ? <span className="film-shield">{t('dash.filmPublic')}</span> : null}
                    {film.projectLive ? (
                      <span className="film-shield">{t('dash.projectOpen')}</span>
                    ) : null}
                    <div className="library-card-actions">
                      {film.shareToken ? (
                        <Link to={`/share/${film.shareToken}`} className="btn btn-primary btn-sm">
                          {t('chrome.play')}
                        </Link>
                      ) : null}
                      {film.projectLive ? (
                        <Link to={`/dialog/${film.id}`} className="btn btn-ghost btn-sm">
                          {t('dash.view')}
                        </Link>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {!currentFolderId ? <h2 className="film-shelf-title">{t('dash.myProjects')}</h2> : null}

      {inClassFolder && (
        <div className="alert alert-info">
          {t('dash.classNote')}
        </div>
      )}

      {!aiReady && (
        <div className="alert alert-warn">
          {t('dash.aiOff')}
        </div>
      )}

      {isEmpty ? (
        <div className="empty-state">
          <h2>
            {inStoryFolder
              ? t('dash.emptyStory')
              : currentFolderId
                ? t('dash.emptyFolder')
                : t('dash.emptyHome')}
          </h2>
          <p>
            {inStoryFolder
              ? t('dash.emptyStoryHint')
              : currentFolderId
                ? inClassFolder
                  ? canManageClassFolders
                    ? t('dash.emptyClassTeacher')
                    : t('dash.emptyClassStudent')
                  : t('dash.emptyHere')
                : t('dash.emptyHomeHint')}
          </p>
          <div className="empty-state-actions">
            <Link to="/library" className="btn btn-secondary">
              {t('chrome.catalog')}
            </Link>
            {canCreateFolder && (
              <button type="button" className="btn btn-ghost" onClick={createFolder}>
                {t('dash.newFolder')}
              </button>
            )}
            {showNewStory && (
              <Link to={createLink} className="btn btn-primary">
                {t('dash.newStory')}
              </Link>
            )}
          </div>
        </div>
      ) : (
        <>
        {levelsHere.length ? (
          <div className="level-filter" role="group" aria-label={t('dash.levelFilter')}>
            <button
              type="button"
              className={`level-filter-chip${activeLevel ? '' : ' is-on'}`}
              onClick={() => setLevelFilter('')}
            >
              {t('dash.levelAll')}
            </button>
            {levelsHere.map((level) => (
              <button
                key={level}
                type="button"
                className={`level-filter-chip${activeLevel === level ? ' is-on' : ''}`}
                onClick={() => setLevelFilter(level)}
              >
                {level}
              </button>
            ))}
          </div>
        ) : null}
        <div className="library-view-toggle" role="group" aria-label={t('dash.viewMode')}>
          <button type="button" className={`level-filter-chip${viewMode === 'list' ? ' is-on' : ''}`} onClick={() => setViewMode('list')}>
            ☰ {t('dash.viewList')}
          </button>
          <button type="button" className={`level-filter-chip${viewMode === 'tiles' ? ' is-on' : ''}`} onClick={() => setViewMode('tiles')}>
            ▦ {t('dash.viewTiles')}
          </button>
        </div>
        <div className={`library-grid${viewMode === 'list' ? ' is-list' : ''}`}>
          {childFolders.map((folder) => {
            const isClassRoot =
              folder.scope === 'class' &&
              (folder.parentId === null || classRootFolderIds.has(folder.id))
            const showFolderActions = canManageFolder(folder)
            const story = isStoryFolder(folder)
            const storyDialog =
              dialogs.find((d) => d.folderId === folder.id) ?? null
            const series = story ? null : seriesOf(folder.id, folders, dialogs)
            const cover = story ? coverOf(storyDialog) : folder.coverUrl || coverOf(series?.first)
            const shareable = folder.scope !== 'class' && isTeacherOrMaster
            const menu: CardMenuEntry[] = showFolderActions
              ? [
                  { label: t('dashboard.rename'), onClick: () => void renameFolder(folder) },
                  { label: t('dashboard.move'), onClick: () => openMoveFolder(folder) },
                  story && storyDialog && canEditDialog(storyDialog) && {
                    label: t('dash.setLevel'),
                    onClick: () => setLevelEditId(storyDialog.id),
                  },
                  story && storyDialog && storyDialog.userId === user?.id && {
                    label: episodeBusyId === storyDialog.id ? '…' : t('dash.newEpisode'),
                    title: t('dash.newEpisodeTitle'),
                    disabled: episodeBusyId === storyDialog.id,
                    onClick: () => void newEpisode(storyDialog),
                  },
                  story && storyDialog && storyDialog.userId === user?.id && !storyDialog.classId
                    ? {
                        label:
                          shareCopiedId === storyDialog.id
                            ? t('dash.linkCopied')
                            : storyDialog.shareToken
                              ? t('dash.copyLink')
                              : t('dash.share'),
                        title: t('dash.shareTitle'),
                        disabled: shareBusyId === storyDialog.id,
                        onClick: () => void shareDialog(storyDialog),
                      }
                    : null,
                  story &&
                    storyDialog &&
                    storyDialog.userId === user?.id &&
                    !storyDialog.classId &&
                    storyDialog.filmPublish !== 'live' &&
                    storyDialog.filmPublish !== 'pending' && {
                      label: t('dash.publishFilm'),
                      disabled: shareBusyId === storyDialog.id,
                      onClick: () => void publishProject(storyDialog, 'film'),
                    },
                  !story &&
                    series &&
                    series.films.some(
                      (d) => d.userId === user?.id && !d.classId && d.filmPublish !== 'live' && d.filmPublish !== 'pending',
                    ) && {
                      label: shareBusyId === folder.id ? '…' : t('dash.publishSeries'),
                      disabled: shareBusyId === folder.id,
                      onClick: () => void publishSeries(series.films, folder.id),
                    },
                  shareable && {
                    label: shareCopiedId === folder.id ? t('dash.linkCopied') : t('dash.public'),
                    title: t('dash.publicAll'),
                    disabled: shareBusyId === folder.id,
                    onClick: () => void shareFolder(folder),
                  },
                  shareable &&
                    dialogs.some((d) => d.folderId === folder.id && !d.classId && d.shareToken) && {
                      label: t('editor.stopShare'),
                      disabled: shareBusyId === folder.id,
                      onClick: () => void stopShareFolder(folder),
                    },
                  { label: t('common.delete'), danger: true, onClick: () => void deleteFolder(folder) },
                ]
              : []
            return (
              <article
                key={folder.id}
                className={`library-card tile-card${isClassRoot ? ' class-folder-card' : ''}${story ? ' story-tile' : ' folder-tile'}`}
              >
                <button
                  type="button"
                  className="tile-cover"
                  onClick={() => openFolder(folder.id)}
                  aria-label={folder.name}
                >
                  {cover ? (
                    <SmallImg src={cover} alt="" />
                  ) : (
                    <span className="tile-cover-icon" aria-hidden>
                      {isClassRoot ? '🏫' : story ? '🎬' : '📁'}
                    </span>
                  )}
                </button>
                <div className="tile-body">
                  <h3 className="tile-title">
                    <button type="button" className="tile-title-link" onClick={() => openFolder(folder.id)}>
                      {folder.name}
                    </button>
                  </h3>
                  {story && storyDialog ? (
                    <p className="dialog-meta tile-meta">
                      {storyDialog.storyMeta?.level ? (
                        <span className="level-chip">{storyDialog.storyMeta.level}</span>
                      ) : null}
                      <LangAxes {...filmLanguageAxes(storyDialog)} t={t} />
                      ·{' '}
                      {storyDialog.sections.length === 1
                        ? t('dash.sectionOne', { n: storyDialog.sections.length })
                        : t('dash.sectionMany', { n: storyDialog.sections.length })}
                    </p>
                  ) : series && series.count > 0 ? (
                    <p className="dialog-meta tile-meta">
                      <LangAxes targets={[series.main, ...series.extra].filter(Boolean)} sources={series.sources} t={t} />
                      · {series.count === 1 ? t('dash.episodeOne') : t('dash.episodeMany', { n: series.count })}
                    </p>
                  ) : (
                    <p className="dialog-meta tile-meta">{story ? t('dash.story') : t('dash.folder')}</p>
                  )}
                  {storyDialog ? levelPicker(storyDialog) : null}
                  {storyDialog?.filmPublish === 'live' ? (
                    <span className="film-shield">{t('dash.filmPublic')}</span>
                  ) : null}
                  <div className="tile-actions">
                    {story && storyDialog ? (
                      <RowActions dialog={storyDialog} onPlay={setPlayDialog} t={t} />
                    ) : story ? (
                      <Link to={`/create?folder=${folder.id}`} className="btn btn-primary btn-sm">
                        {t('dash.continue')}
                      </Link>
                    ) : (
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => openFolder(folder.id)}>
                        📂 {t('dash.open')}
                      </button>
                    )}
                    <CardMenu label={t('dash.more')} items={menu} />
                  </div>
                </div>
              </article>
            )
          })}

          {childDialogs.map((d) => {
            const editable = canEditDialog(d)
            const isPersonal = !d.classId
            const mine = d.userId === user?.id
            const cover = coverOf(d)
            const menu: CardMenuEntry[] = editable
              ? [
                  { label: t('dashboard.rename'), onClick: () => void renameDialog(d) },
                  { label: t('dashboard.move'), onClick: () => openMoveDialog(d) },
                  { label: t('dash.setLevel'), onClick: () => setLevelEditId(d.id) },
                  mine && {
                    label: episodeBusyId === d.id ? '…' : t('dash.newEpisode'),
                    title: t('dash.newEpisodeTitle'),
                    disabled: episodeBusyId === d.id,
                    onClick: () => void newEpisode(d),
                  },
                  !inStoryFolder && {
                    label: wrapBusyId === d.id ? '…' : t('dash.asStory'),
                    title: t('dash.asStoryTitle'),
                    disabled: wrapBusyId === d.id,
                    onClick: () => void wrapDialog(d),
                  },
                  isPersonal &&
                    (mine || isTeacherOrMaster) && {
                      label:
                        shareCopiedId === d.id
                          ? t('dash.linkCopied')
                          : d.shareToken
                            ? t('dash.copyLink')
                            : t('dash.share'),
                      title: t('dash.shareTitle'),
                      disabled: shareBusyId === d.id,
                      onClick: () => void shareDialog(d),
                    },
                  isPersonal &&
                    (mine || isTeacherOrMaster) &&
                    d.shareToken && {
                      label: t('editor.stopShare'),
                      disabled: shareBusyId === d.id,
                      onClick: () => void stopSharing(d),
                    },
                  isPersonal &&
                    mine &&
                    d.filmPublish !== 'live' &&
                    d.filmPublish !== 'pending' && {
                      label: t('dash.publishFilm'),
                      disabled: shareBusyId === d.id,
                      onClick: () => void publishProject(d, 'film'),
                    },
                  isPersonal &&
                    mine &&
                    d.projectPublish !== 'live' &&
                    d.projectPublish !== 'pending' && {
                      label: t('dash.publishProject'),
                      disabled: shareBusyId === d.id,
                      onClick: () => void publishProject(d, 'project'),
                    },
                  isPersonal &&
                    hasClassFolders &&
                    isTeacherOrMaster && { label: t('dash.copyTitle'), onClick: () => openCopyToClass(d) },
                  { label: t('common.delete'), danger: true, onClick: () => void deleteDialog(d) },
                ]
              : []
            return (
              <article key={d.id} className="library-card tile-card story-tile">
                <Link to={`/dialog/${d.id}`} className="tile-cover" aria-label={d.title || t('chrome.untitled')}>
                  {cover ? (
                    <SmallImg src={cover} alt="" />
                  ) : (
                    <span className="tile-cover-icon" aria-hidden>
                      🎬
                    </span>
                  )}
                </Link>
                <div className="tile-body">
                  <h3 className="tile-title">
                    <Link to={`/dialog/${d.id}`} className="tile-title-link">
                      {d.title?.trim() ? d.title : t('chrome.untitled')}
                    </Link>
                  </h3>
                  <p className="dialog-meta tile-meta">
                    {d.storyMeta?.level ? <span className="level-chip">{d.storyMeta.level}</span> : null}
                    <LangAxes {...filmLanguageAxes(d)} t={t} />
                    ·{' '}
                    {d.sections.length === 1
                      ? t('dash.sectionOne', { n: d.sections.length })
                      : t('dash.sectionMany', { n: d.sections.length })}
                    {inStoryFolder ? ` · ${t('dash.inThisStory')}` : ''}
                  </p>
                  {levelPicker(d)}
                  {d.forkedFromTitle ? (
                    <p className="dialog-meta">{t('dash.afterTemplate', { name: d.forkedFromTitle })}</p>
                  ) : null}
                  {d.filmPublish === 'live' ? <span className="film-shield">{t('dash.filmPublic')}</span> : null}
                  {d.projectPublish === 'live' ? (
                    <span className="film-shield">{t('dash.projectOpen')}</span>
                  ) : null}
                  {d.filmPublish === 'pending' || d.projectPublish === 'pending' ? (
                    <span className="film-shield">{t('dash.waiting')}</span>
                  ) : null}
                  <div className="tile-actions">
                    {editable ? (
                      <RowActions dialog={d} onPlay={setPlayDialog} t={t} />
                    ) : (
                      <span className="tile-icons">
                        <Link to={`/dialog/${d.id}`} className="btn btn-secondary btn-sm">
                          {t('dash.view')}
                        </Link>
                        <Link to={`/dialog/${d.id}/slideshow`} className="btn btn-secondary btn-sm">
                          {t('dash.slideshow')}
                        </Link>
                      </span>
                    )}
                    <CardMenu label={t('dash.more')} items={menu} />
                  </div>
                </div>
              </article>
            )
          })}
        </div>
        </>
      )}

      {playDialog ? <PlayLanguagePicker dialog={playDialog} onClose={() => setPlayDialog(null)} /> : null}

      {moveItem && (
        <div className="modal-backdrop" onClick={() => setMoveItem(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('dashboard.move')}</h2>
            <p className="muted">{t('dash.moveTo', { name: moveItem.name })}</p>
            <select
              className="input"
              value={moveTargetId}
              onChange={(e) => setMoveTargetId(e.target.value)}
            >
              {moveOptions.map((opt) => (
                <option key={opt.id ?? 'root'} value={opt.id ?? ''}>
                  {opt.label}
                </option>
              ))}
            </select>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setMoveItem(null)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="btn btn-primary" onClick={confirmMove}>
                {t('dashboard.move')}
              </button>
            </div>
          </div>
        </div>
      )}

      {copyDialog && (
        <div className="modal-backdrop" onClick={() => !copyBusy && setCopyDialog(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h2>{t('dash.copyTitle')}</h2>
            <p className="muted">
              {t('dash.copyAsk', { name: copyDialog.title })}
            </p>
            <select
              className="input"
              value={copyTargetFolderId}
              onChange={(e) => setCopyTargetFolderId(e.target.value)}
            >
              {classFoldersForCopy.map((folder) => (
                <option key={folder.id} value={folder.id}>
                  {folderLabel(folder.id, folders)}
                </option>
              ))}
            </select>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                disabled={copyBusy}
                onClick={() => setCopyDialog(null)}
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={copyBusy || !copyTargetFolderId}
                onClick={confirmCopyToClass}
              >
                {copyBusy ? t('dash.copying') : t('dash.copy')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
