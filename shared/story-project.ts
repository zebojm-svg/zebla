import { EMPTY_FILM_TITLE } from './film-draft.js'
import type { DialogFolder, FolderKind, StoryMeta } from './types.js'

export const STORY_FOLDER_KIND: FolderKind = 'story'

export function isStoryFolder(
  folder: Pick<DialogFolder, 'kind'> | null | undefined,
): boolean {
  return folder?.kind === STORY_FOLDER_KIND
}

export function storyProjectName(title: string | undefined | null): string {
  const trimmed = title?.trim() ?? ''
  if (!trimmed || trimmed === EMPTY_FILM_TITLE) return 'Neue Geschichte'
  return trimmed.slice(0, 80)
}

/** Endung, die eine neue Folge im Titel trägt, bis das Drehbuch einen eigenen Titel bringt. */
export const EPISODE_TITLE_END = /\s[–-]\s*(neue Folge|Folge \d+)$/

/**
 * Name der Serie aus dem Titel einer Folge: «Raum 14 - Das alte Handy» → «Raum 14».
 * Ohne Trennstrich ist der ganze Titel der Serienname.
 */
export function seriesNameOf(title: string | undefined | null): string {
  const clean = (title ?? '').trim().replace(EPISODE_TITLE_END, '').trim()
  const head = clean.split(/\s[–-]\s/)[0]?.trim() ?? ''
  return (head || clean || 'Serie').slice(0, 80)
}

/** Schilder auf den Kacheln, wie bei Bookbox nach Niveau. */
export const STORY_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'Kinder'] as const

export function normalizeStoryMeta(meta: StoryMeta | null | undefined): StoryMeta {
  const level = meta?.level?.trim() ?? ''
  return {
    ...(level ? { level } : {}),
    castNote: meta?.castNote?.trim() ?? '',
    roomsNote: meta?.roomsNote?.trim() ?? '',
    voicesNote: meta?.voicesNote?.trim() ?? '',
    lookNote: meta?.lookNote?.trim() ?? '',
  }
}

export function storyMetaFromNotes(input: {
  castNote?: string
  roomsNote?: string
  voicesNote?: string
  lookNote?: string
}): StoryMeta {
  return normalizeStoryMeta(input)
}

export const LIBRARY_SHELVES = [
  {
    id: 'character',
    title: 'Figuren',
    hint: 'Gesichter und Posen — für alle Geschichten',
  },
  {
    id: 'environment',
    title: 'Räume',
    hint: 'Orte und Hintergründe',
  },
  {
    id: 'prop',
    title: 'Möbel',
    hint: 'Stühle, Tische, Deko',
  },
  {
    id: 'sketch',
    title: 'Skizzen',
    hint: 'Günstige Board-Skizzen',
  },
] as const

export type LibraryShelfId = (typeof LIBRARY_SHELVES)[number]['id']

export function isLibraryShelf(value: string | null | undefined): value is LibraryShelfId {
  return LIBRARY_SHELVES.some((shelf) => shelf.id === value)
}
