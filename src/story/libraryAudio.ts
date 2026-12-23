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
    // Vibrieren fehlt noch in der Bibliothek: im Browser ein kurzes Summen bauen.
    const made = slot === 'foley' && id === 'buzz' ? await buzzBuffer(bed) : null
    cache.set(key, made)
    return made
  }
}

/** Zwei kurze, leise Summstösse wie ein Handy auf dem Tisch. */
async function buzzBuffer(bed: SceneBedMusic): Promise<AudioBuffer | null> {
  try {
    const rate = 22050
    const seconds = 1.1
    const data = new Float32Array(Math.round(rate * seconds))
    for (let i = 0; i < data.length; i++) {
      const t = i / rate
      const inBurst = (t > 0.02 && t < 0.42) || (t > 0.6 && t < 1.0)
      if (!inBurst) continue
      const local = t < 0.5 ? t - 0.02 : t - 0.6
      const env = Math.min(1, local / 0.03, (0.4 - local) / 0.05)
      const wobble = 1 + 0.35 * Math.sin(2 * Math.PI * 23 * t)
      data[i] = 0.35 * env * wobble * (Math.sin(2 * Math.PI * 165 * t) + 0.4 * Math.sin(2 * Math.PI * 330 * t))
    }
    const wav = new ArrayBuffer(44 + data.length * 2)
    const v = new DataView(wav)
    const str = (o: number, s: string) => [...s].forEach((c, k) => v.setUint8(o + k, c.charCodeAt(0)))
    str(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ')
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true)
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data')
    v.setUint32(40, data.length * 2, true)
    data.forEach((x, k) => v.setInt16(44 + k * 2, Math.max(-1, Math.min(1, x)) * 32767, true))
    return await bed.decode(wav)
  } catch {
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
