/** Hintergrundmusik pro Szene: Stimmung aus der Bibliothek oder ein eigenes Stück (Lyria, etwa 4 Cent). */
import type { UserProfile } from './firestore.js'
import { isFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { moodForScene, musicSentence, type MusicMood } from '../shared/film-scene-foley.js'
import { MUSIC_PIECES } from '../shared/sound-library.js'
import { deleteSceneMusic, uploadSceneMusic } from './audio-storage.js'
import { getDialog, updateDialog } from './firestore.js'
import { normalizeFilmStoryboard } from '../shared/film-storyboard.js'
import { generateLyriaClip, lyriaPrompt } from './scene-bed.js'

type Dialog = NonNullable<Awaited<ReturnType<typeof getDialog>>>

const MOODS = new Set<string>(MUSIC_PIECES.map((item) => item.id))

async function boardOf(dialogId: string, userId: string, profile?: UserProfile | null) {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return { dialog, board: dialog.filmStoryboard as FilmStoryboard }
}

async function saveScene(
  dialogId: string,
  userId: string,
  board: FilmStoryboard,
  sceneId: string,
  patch: (scene: FilmStoryboard['scenes'][number]) => FilmStoryboard['scenes'][number],
  profile?: UserProfile | null,
): Promise<Dialog> {
  if (!board.scenes.some((scene) => scene.id === sceneId)) throw new Error('Szene nicht gefunden.')
  const next: FilmStoryboard = {
    ...board,
    scenes: board.scenes.map((scene) => (scene.id === sceneId ? patch(scene) : scene)),
    updatedAt: new Date().toISOString(),
  }
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: normalizeFilmStoryboard(next) }, profile)
  if (!updated) throw new Error('Dialog nicht gefunden.')
  return updated
}

/** Stimmung von Hand. Leer = wieder automatisch aus Titel und Notiz. */
export async function pickSceneMusicMood(
  dialogId: string,
  userId: string,
  sceneId: string,
  mood: string,
  profile?: UserProfile | null,
): Promise<Dialog> {
  const { board } = await boardOf(dialogId, userId, profile)
  const chosen = MOODS.has(mood) ? (mood as MusicMood) : undefined
  return saveScene(
    dialogId,
    userId,
    board,
    sceneId,
    (scene) => {
      const { musicPicked: _picked, ...rest } = scene
      void _picked
      if (!chosen) return { ...rest, musicMood: moodForScene({ ...rest, musicMood: undefined }) }
      return { ...rest, musicMood: chosen, musicPicked: true }
    },
    profile,
  )
}

/** Englischer Auftrag an die Musik-KI aus Geschichte, Szene, Stimmung und Wunsch. */
export function sceneMusicPrompt(
  dialog: Pick<Dialog, 'title' | 'soundDirection' | 'targetLanguage' | 'sections'>,
  scene: FilmStoryboard['scenes'][number],
  wish: string,
): string {
  const section =
    dialog.sections.find((item) => item.id === scene.id) ??
    dialog.sections.find((item) => item.title === scene.title)
  const excerpt = (section?.lines ?? [])
    .map((line) => (line.nativeText || line.text || '').trim())
    .filter(Boolean)
    .join(' ')
    .slice(0, 400)
  const parts = [
    'Instrumental background music for one scene of a short animated film for language learners.',
    `Film: ${dialog.title || ''}.`,
    excerpt ? `What happens (dialogue excerpt): ${excerpt}` : '',
    `Scene (German): ${scene.title}. ${scene.noteDe || ''}`,
    dialog.soundDirection ? `Overall sound (German): ${dialog.soundDirection}` : '',
    scene.musicLine ? `Music idea (German): ${scene.musicLine}` : '',
    `Mood: ${musicSentence(moodForScene(scene), dialog.targetLanguage)}`,
    wish.trim() ? `Wish of the author (German, most important): ${wish.trim().slice(0, 300)}` : '',
  ]
  return lyriaPrompt(parts.filter(Boolean).join(' '))
}

/** Malt ein eigenes Stück für eine Szene und speichert es. */
export async function makeSceneMusic(
  dialogId: string,
  userId: string,
  sceneId: string,
  wish: string,
  profile?: UserProfile | null,
): Promise<Dialog> {
  const { dialog, board } = await boardOf(dialogId, userId, profile)
  const scene = board.scenes.find((item) => item.id === sceneId)
  if (!scene) throw new Error('Szene nicht gefunden.')
  const clip = await generateLyriaClip(sceneMusicPrompt(dialog, scene, wish))
  await uploadSceneMusic(clip.base64, dialogId, sceneId)
  const at = new Date().toISOString()
  const cleanWish = wish.trim().slice(0, 300)
  return saveScene(
    dialogId,
    userId,
    board,
    sceneId,
    (old) => {
      const { musicOwnWish: _w, ...rest } = old
      void _w
      return { ...rest, musicOwnAt: at, ...(cleanWish ? { musicOwnWish: cleanWish } : {}) }
    },
    profile,
  )
}

/** Eigene Musik weg, die Szene nimmt wieder die Bibliothek. */
export async function dropSceneMusic(
  dialogId: string,
  userId: string,
  sceneId: string,
  profile?: UserProfile | null,
): Promise<Dialog> {
  const { board } = await boardOf(dialogId, userId, profile)
  await deleteSceneMusic(dialogId, sceneId)
  return saveScene(
    dialogId,
    userId,
    board,
    sceneId,
    (old) => {
      const { musicOwnAt: _a, musicOwnWish: _w, ...rest } = old
      void _a
      void _w
      return rest
    },
    profile,
  )
}
