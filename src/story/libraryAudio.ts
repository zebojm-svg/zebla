import { api } from '../api/client'
import type { LibrarySlot } from '../../shared/sound-library'
import type { SceneBedMusic } from './sceneBedMusic'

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
