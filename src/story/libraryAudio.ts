import { api } from '../api/client'
import type { LibrarySlot } from '../../shared/sound-library'
import type { SceneBedMusic } from './sceneBedMusic'
import { moodForScene } from '../../shared/film-scene-foley'

const cache = new Map<string, AudioBuffer | null>()

/** Ein Stück aus der Bibliothek. Fehlt es, bleibt es still. */
export async function loadLibraryClip(
  bed: SceneBedMusic,
  slot: LibrarySlot,
  id: string,
): Promise<AudioBuffer | null> {
  const key = `${slot}:${id}`
  if (cache.has(key)) return cache.get(key) ?? null
  try {
    const blob = await api.soundLibrary.audio(slot, id)
    const buffer = await bed.decode(await blob.arrayBuffer())
    cache.set(key, buffer)
    return buffer
  } catch {
    cache.set(key, null)
    return null
  }
}

export async function loadLibraryClips(
  bed: SceneBedMusic,
  slot: LibrarySlot,
  ids: string[],
): Promise<AudioBuffer[]> {
  const out: AudioBuffer[] = []
  for (const id of ids) {
    const buffer = await loadLibraryClip(bed, slot, id)
    if (buffer) out.push(buffer)
  }
  return out
}

type MusicScene = {
  id: string
  title?: string
  noteDe?: string
  musicLine?: string
  musicMood?: string
  musicOwnAt?: string
}

/** Musik einer Szene: das eigene Stück, sonst die Stimmung aus der Bibliothek. */
export async function sceneMusicBlob(dialogId: string, scene?: MusicScene): Promise<Blob | null> {
  if (scene?.musicOwnAt) {
    try {
      return await api.ai.sceneMusicFile(dialogId, scene.id)
    } catch {
      /* Bibliothek */
    }
  }
  try {
    return await api.soundLibrary.audio('music', moodForScene(scene))
  } catch {
    return null
  }
}

/** Wie sceneMusicBlob, fertig für den Lautsprecher und zwischengespeichert. */
export async function loadSceneMusic(
  bed: SceneBedMusic,
  dialogId: string,
  scene?: MusicScene,
): Promise<AudioBuffer | null> {
  if (!scene?.musicOwnAt) return loadLibraryClip(bed, 'music', moodForScene(scene))
  const key = `own:${dialogId}:${scene.id}:${scene.musicOwnAt}`
  if (cache.has(key)) return cache.get(key) ?? null
  try {
    const blob = await api.ai.sceneMusicFile(dialogId, scene.id)
    const buffer = await bed.decode(await blob.arrayBuffer())
    cache.set(key, buffer)
    return buffer
  } catch {
    return loadLibraryClip(bed, 'music', moodForScene(scene))
  }
}
