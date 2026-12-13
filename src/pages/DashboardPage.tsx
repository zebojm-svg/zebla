import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { copyTextToClipboard } from '../utils/clipboard'
import { LanguageFlag } from '../components/LanguageFlag'
import type { ClassRoom, Dialog, DialogFolder } from '../types'
import { languageLabel } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { isStoryFolder } from '../../shared/story-project'
import { StoryPictogram } from '../story/StoryPictogram'
import { SmallImg } from '../story/SmallImg'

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

export function DashboardPage() {
  const { user } = useAuth()
  const { t } = useI18n()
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

  const childFolders = useMemo(
    () =>
      folders
        .filter((f) => (f.parentId ?? null) === (currentFolderId ?? null))
        .sort((a, b) => a.name.localeCompare(b.name, 'de')),
    [folders, currentFolderId],
  )

  const childDialogs = useMemo(
    () =>
      dialogs
        .filter((d) => (d.folderId ?? null) === (currentFolderId ?? null))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [dialogs, currentFolderId],
  )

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
        <div className="library-grid">
          {childFolders.map((folder) => {
            const isClassRoot =
              folder.scope === 'class' &&
              (folder.parentId === null || classRootFolderIds.has(folder.id))
            const showFolderActions = canManageFolder(folder)
            const story = isStoryFolder(folder)
            const storyDialog =
              dialogs.find((d) => d.folderId === folder.id) ?? null
            return (
              <article
                key={folder.id}
                className={`library-card folder-card${isClassRoot ? ' class-folder-card' : ''}${story ? ' story-folder-card' : ''}`}
              >
                <button
                  type="button"
                  className="folder-open"
                  onClick={() => openFolder(folder.id)}
                >
                  <span className="folder-icon" aria-hidden>
                    {isClassRoot ? '🏫' : story ? '🎬' : '📁'}
                  </span>
                  <h3>{folder.name}</h3>
                </button>
                {story && (
                  <p className="dialog-meta">{t('dash.story')}</p>
                )}
                {story && storyDialog && (
                  <div className="library-card-actions">
                    <Link
                      to={`/dialog/${storyDialog.id}`}
                      className="story-icon-link"
                      title={t('chrome.text')}
                      aria-label={t('chrome.text')}
                    >
                      <StoryPictogram name="text" />
                    </Link>
                    <Link
                      to={`/dialog/${storyDialog.id}/board`}
                      className="story-icon-link"
                      title={t('chrome.pictures')}
                      aria-label={t('chrome.pictures')}
                    >
                      <StoryPictogram name="pictures" />
                    </Link>
                    <Link
                      to={`/dialog/${storyDialog.id}/slideshow`}
                      className="story-icon-link"
                      title={t('chrome.play')}
                      aria-label={t('chrome.play')}
                    >
                      <StoryPictogram name="play" />
                    </Link>
                  </div>
                )}
                {story && !storyDialog && (
                  <div className="library-card-actions">
                    <Link
                      to={`/create?folder=${folder.id}`}
                      className="btn btn-primary btn-sm"
                    >
                      {t('dash.continue')}
                    </Link>
                  </div>
                )}
                {showFolderActions && (
                  <div className="library-card-actions">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => renameFolder(folder)}
                    >
                      {t('dashboard.rename')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => openMoveFolder(folder)}
                    >
                      {t('dashboard.move')}
                    </button>
                    {folder.scope !== 'class' && isTeacherOrMaster && (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === folder.id}
                          onClick={() => void shareFolder(folder)}
                          title={t('dash.publicAll')}
                        >
                          {shareBusyId === folder.id
                            ? '…'
                            : shareCopiedId === folder.id
                              ? t('dash.linkCopied')
                              : t('dash.public')}
                        </button>
                        {dialogs.some(
                          (d) => d.folderId === folder.id && !d.classId && d.shareToken,
                        ) && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={shareBusyId === folder.id}
                            onClick={() => void stopShareFolder(folder)}
                          >
                            {t('editor.stopShare')}
                          </button>
                        )}
                      </>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-danger"
                      onClick={() => deleteFolder(folder)}
                    >
                      {t('common.delete')}
                    </button>
                  </div>
                )}
              </article>
            )
          })}

          {childDialogs.map((d) => {
            const editable = canEditDialog(d)
            const isPersonal = !d.classId
            return (
              <article key={d.id} className="library-card dialog-card">
                <span
                  className="dialog-lang-flag"
                  title={languageLabel(d.targetLanguage)}
                  aria-label={languageLabel(d.targetLanguage)}
                >
                  <LanguageFlag code={d.targetLanguage} size="lg" />
                </span>
                <h3>
                  <Link to={`/dialog/${d.id}`} className="library-card-title-link">
                    {d.title?.trim() ? d.title : t('chrome.untitled')}
                  </Link>
                </h3>
                {d.forkedFromTitle ? (
                  <p className="dialog-meta">{t('dash.afterTemplate', { name: d.forkedFromTitle })}</p>
                ) : null}
                {d.filmPublish === 'live' ? (
                  <span className="film-shield">{t('dash.filmPublic')}</span>
                ) : null}
                {d.projectPublish === 'live' ? (
                  <span className="film-shield">{t('dash.projectOpen')}</span>
                ) : null}
                {d.filmPublish === 'pending' || d.projectPublish === 'pending' ? (
                  <span className="film-shield">{t('dash.waiting')}</span>
                ) : null}
                <p className="dialog-meta">
                  {languageLabel(d.targetLanguage)} ·{' '}
                  {d.sections.length === 1
                    ? t('dash.sectionOne', { n: d.sections.length })
                    : t('dash.sectionMany', { n: d.sections.length })}
                  {inStoryFolder ? ` · ${t('dash.inThisStory')}` : ''}
                </p>
                <div className="library-card-actions">
                  {editable ? (
                    <>
                      <Link
                        to={`/dialog/${d.id}`}
                        className="story-icon-link"
                        title={t('chrome.text')}
                        aria-label={t('chrome.text')}
                      >
                        <StoryPictogram name="text" />
                      </Link>
                      <Link
                        to={`/dialog/${d.id}/board`}
                        className="story-icon-link"
                        title={t('chrome.pictures')}
                        aria-label={t('chrome.pictures')}
                      >
                        <StoryPictogram name="pictures" />
                      </Link>
                      <Link
                        to={`/dialog/${d.id}/slideshow`}
                        className="story-icon-link"
                        title={t('chrome.play')}
                        aria-label={t('chrome.play')}
                      >
                        <StoryPictogram name="play" />
                      </Link>
                      {!inStoryFolder && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={wrapBusyId === d.id}
                          onClick={() => void wrapDialog(d)}
                          title={t('dash.asStoryTitle')}
                        >
                          {wrapBusyId === d.id ? '…' : t('dash.asStory')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => renameDialog(d)}
                      >
                        {t('dashboard.rename')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => openMoveDialog(d)}
                      >
                        {t('dashboard.move')}
                      </button>
                      {isPersonal && d.userId === user?.id && d.filmPublish !== 'live' && d.filmPublish !== 'pending' && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === d.id}
                          onClick={() => void publishProject(d, 'film')}
                        >
                          {t('dash.publishFilm')}
                        </button>
                      )}
                      {isPersonal && d.userId === user?.id && d.projectPublish !== 'live' && d.projectPublish !== 'pending' && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === d.id}
                          onClick={() => void publishProject(d, 'project')}
                        >
                          {t('dash.publishProject')}
                        </button>
                      )}
                      {isPersonal && isTeacherOrMaster && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === d.id}
                          onClick={() => void shareDialog(d)}
                          title={t('dash.shareTitle')}
                        >
                          {shareBusyId === d.id
                            ? '…'
                            : shareCopiedId === d.id
                              ? t('dash.linkCopied')
                              : d.shareToken
                                ? t('dash.copyLink')
                                : t('dash.share')}
                        </button>
                      )}
                      {isPersonal && isTeacherOrMaster && d.shareToken && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          disabled={shareBusyId === d.id}
                          onClick={() => void stopSharing(d)}
                        >
                          {t('editor.stopShare')}
                        </button>
                      )}
                      {isPersonal && hasClassFolders && isTeacherOrMaster && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openCopyToClass(d)}
                        >
                          {t('dash.copyTitle')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-danger"
                        onClick={() => deleteDialog(d)}
                      >
                        {t('common.delete')}
                      </button>
                    </>
                  ) : (
                    <>
                      <Link to={`/dialog/${d.id}`} className="btn btn-secondary btn-sm">
                        {t('dash.view')}
                      </Link>
                      <Link
                        to={`/dialog/${d.id}/slideshow`}
                        className="btn btn-secondary btn-sm"
                      >
                        {t('dash.slideshow')}
                      </Link>
                    </>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      )}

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
