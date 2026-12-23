import { randomUUID } from 'crypto'
import { adminDb } from './firebase-admin.js'
import { createFolder, deleteFolder, getFolder, listFolders, updateFolder } from './folders.js'
import {
  createDialog,
  deleteDialog,
  getDialog,
  updateDialog,
  type UserProfile,
} from './firestore.js'
import { placeholderDraftSection, resolvedFilmTitle } from '../shared/film-draft.js'
import { isStoryFolder, seriesNameOf, storyProjectName } from '../shared/story-project.js'
import { roomBaseName } from '../shared/film-stage-rooms.js'
import type { Dialog, DialogFolder } from '../shared/types.js'

function newId(): string {
  return randomUUID()
}

async function listDialogsInFolder(folderId: string) {
  const snap = await adminDb().collection('dialogs').where('folderId', '==', folderId).get()
  return snap.docs
}

export async function syncStoryFolderName(
  folderId: string | null | undefined,
  title: string,
): Promise<void> {
  if (!folderId) return
  const folder = await getFolder(folderId)
  if (!isStoryFolder(folder)) return
  const name = storyProjectName(title)
  if (folder.name === name) return
  await updateFolder(folder.id, { name })
}

export async function createStoryProject(
  userId: string,
  input: {
    title: string
    filmPrompt: string
    targetLanguage: string
    parentId?: string | null
  },
): Promise<{ folder: DialogFolder; dialog: Dialog }> {
  const title = resolvedFilmTitle(input.title, input.filmPrompt)
  const parentId = input.parentId ?? null
  const parent = parentId ? await getFolder(parentId) : null
  const folder =
    parent && isStoryFolder(parent)
      ? parent
      : await createFolder(userId, storyProjectName(title), parentId, { kind: 'story' })

  const prompt = input.filmPrompt
  const dialog = await createDialog(userId, {
    title,
    sourceLanguage: 'de',
    targetLanguage: input.targetLanguage,
    length: 'long',
    sections: [placeholderDraftSection(newId(), newId())],
    folderId: folder.id,
    creationMode: 'topic',
    creationPrompt: prompt.trim() || undefined,
    filmPrompt: prompt,
  })
  return { folder, dialog }
}

export async function wrapDialogAsStory(
  userId: string,
  dialogId: string,
  profile?: UserProfile | null,
): Promise<{ folder: DialogFolder; dialog: Dialog }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  if (dialog.folderId) {
    const current = await getFolder(dialog.folderId)
    if (isStoryFolder(current)) return { folder: current, dialog }
  }

  const parentId = dialog.folderId ?? null
  const folder = await createFolder(dialog.userId, storyProjectName(dialog.title), parentId, {
    kind: 'story',
  })
  const updated = await updateDialog(dialogId, userId, { folderId: folder.id }, profile)
  if (!updated) throw new Error('Konnte die Geschichte nicht in den Ordner legen.')
  return { folder, dialog: updated }
}

export async function deleteEmptyStoryFolder(folderId: string | null | undefined): Promise<void> {
  if (!folderId) return
  const folder = await getFolder(folderId)
  if (!isStoryFolder(folder)) return
  const remaining = await listDialogsInFolder(folderId)
  if (remaining.length > 0) return
  await deleteFolder(folderId)
}

export async function deleteStoryProject(
  userId: string,
  folderId: string,
  profile?: UserProfile | null,
): Promise<boolean> {
  const folder = await getFolder(folderId)
  if (!folder) return false
  if (!isStoryFolder(folder)) {
    throw new Error('Das ist kein Geschichten-Ordner.')
  }
  const docs = await listDialogsInFolder(folderId)
  for (const doc of docs) {
    await deleteDialog(doc.id, userId, profile)
  }
  return deleteFolder(folderId)
}

/** Räume einer Serie: je Ort einer, der neuere gewinnt, ein Stammbild geht vor. */
export function episodeRooms(rooms: Dialog['stageRooms']): Dialog['stageRooms'] {
  const byName = new Map<string, NonNullable<Dialog['stageRooms']>[number]>()
  for (const room of rooms ?? []) {
    if (!room?.imageUrl?.trim()) continue
    const name = roomBaseName(room.label || '')
    if (!name) continue
    const have = byName.get(name)
    if (have?.stammUrl?.trim() && !room.stammUrl?.trim()) continue
    byName.set(name, room)
  }
  return [...byName.values()].map((room) => ({ ...room }))
}

/**
 * Neue Folge: eine neue Geschichte neben der alten, mit denselben Figuren (Karten, Aussehen,
 * Stimmen), demselben Zeichenstil und allen gezeichneten Räumen. Dialog und Bilder sind leer.
 */
export async function createEpisodeFrom(
  userId: string,
  sourceId: string,
  profile?: UserProfile | null,
): Promise<{ folder: DialogFolder; dialog: Dialog }> {
  const source = await getDialog(sourceId, userId, profile)
  if (!source) throw new Error('Geschichte nicht gefunden.')
  if (source.userId !== userId) throw new Error('Eine neue Folge geht nur aus deiner eigenen Geschichte.')
  const home = source.folderId ? await getFolder(source.folderId) : null
  const series = seriesNameOf(source.title)
  let parentId = isStoryFolder(home) ? (home?.parentId ?? null) : (source.folderId ?? null)
  let episodes = 1
  if (isStoryFolder(home) && home) {
    // Serien-Ordner: Alle Folgen derselben Serie liegen zusammen in einem Ordner mit ihrem Namen.
    const parent = parentId ? await getFolder(parentId) : null
    const all = await listFolders(userId)
    if (!parent || isStoryFolder(parent) || parent.name !== series) {
      const siblings = all.filter(
        (folder) => isStoryFolder(folder) && (folder.parentId ?? null) === parentId && seriesNameOf(folder.name) === series,
      )
      const made = await createFolder(userId, series, parentId)
      for (const folder of siblings) await updateFolder(folder.id, { parentId: made.id })
      parentId = made.id
      episodes = Math.max(1, siblings.length)
    } else {
      episodes = Math.max(1, all.filter((folder) => isStoryFolder(folder) && folder.parentId === parent.id).length)
    }
  }
  const created = await createStoryProject(userId, {
    title: `${series} – Folge ${episodes + 1}`,
    filmPrompt: '',
    targetLanguage: source.targetLanguage,
    parentId,
  })
  const copy = <T>(value: T): T => (value == null ? value : (JSON.parse(JSON.stringify(value)) as T))
  const dialog = await updateDialog(
    created.dialog.id,
    userId,
    {
      sourceLanguage: source.sourceLanguage,
      speechEngine: source.speechEngine,
      filmBookends: source.filmBookends,
      speakerProfiles: copy(source.speakerProfiles),
      speakerVoices: copy(source.speakerVoices),
      characterBible: copy(source.characterBible) ?? undefined,
      storyMeta: copy(source.storyMeta),
      catalogCast: copy(source.catalogCast),
      paintStyleId: source.paintStyleId,
      stageStyleSentence: source.stageStyleSentence,
      stageStyleImageUrl: source.stageStyleImageUrl,
      stageRooms: episodeRooms(source.stageRooms),
      stageFigures: copy(source.stageFigures),
      stageFigureCards: copy(source.stageFigureCards),
      stageFigurePoses: copy(source.stageFigurePoses),
      stageLooks: copy(source.stageLooks),
    },
    profile,
  )
  if (!dialog) throw new Error('Die neue Folge konnte nicht angelegt werden.')
  return { folder: created.folder, dialog }
}
