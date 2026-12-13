import { generateLyriaClip, lyriaPrompt } from './scene-bed.js'
import { downloadLibraryClip, libraryClipExists, uploadLibraryClip } from './audio-storage.js'
import { FOLEY_KINDS, type FoleyKind } from '../shared/film-scene-foley.js'
import {
  FOLEY_CLIPS,
  MUSIC_PIECES,
  ROOM_PIECES,
  isLibrarySlot,
  musicPiece,
  roomPiece,
  type LibrarySlot,
} from '../shared/sound-library.js'

const KEY_MISSING = 'Der Schlüssel für die Geräusche fehlt.'

export function elevenLabsConfigured(): boolean {
  return Boolean(process.env.ELEVENLABS_API_KEY?.trim())
}

function elevenKey(): string {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) throw new Error(KEY_MISSING)
  return key
}

export async function libraryStatus(): Promise<{
  elevenLabs: boolean
  music: Record<string, boolean>
  foley: Record<string, boolean>
  room: Record<string, boolean>
}> {
  const music: Record<string, boolean> = {}
  const foley: Record<string, boolean> = {}
  const room: Record<string, boolean> = {}
  await Promise.all([
    ...MUSIC_PIECES.map(async (item) => {
      music[item.id] = await libraryClipExists('music', item.id)
    }),
    ...FOLEY_KINDS.map(async (kind) => {
      foley[kind] = await libraryClipExists('foley', kind)
    }),
    ...ROOM_PIECES.map(async (item) => {
      room[item.id] = await libraryClipExists('room', item.id)
    }),
  ])
  return { elevenLabs: elevenLabsConfigured(), music, foley, room }
}

export async function readLibraryClip(
  slot: string,
  id: string,
): Promise<{ buffer: Buffer; mime: string } | null> {
  if (!isLibrarySlot(slot) || !knownId(slot, id)) return null
  return downloadLibraryClip(slot, id)
}

function knownId(slot: LibrarySlot, id: string): boolean {
  if (slot === 'music') return Boolean(musicPiece(id))
  if (slot === 'room') return Boolean(roomPiece(id))
  return FOLEY_KINDS.includes(id as FoleyKind)
}

export async function generateLibraryClip(slot: string, id: string): Promise<{ slot: LibrarySlot; id: string }> {
  if (!isLibrarySlot(slot) || !knownId(slot, id)) throw new Error('Dieses Stück gibt es nicht.')
  if (slot === 'music') {
    const piece = musicPiece(id)
    if (!piece) throw new Error('Dieses Stück gibt es nicht.')
    const clip = await generateLyriaClip(lyriaPrompt(piece.prompt))
    await uploadLibraryClip('music', id, clip.base64, clip.mimeType || 'audio/mpeg')
    return { slot, id }
  }
  const spec =
    slot === 'room'
      ? roomPiece(id)
      : FOLEY_CLIPS[id as FoleyKind]
  if (!spec) throw new Error('Dieses Stück gibt es nicht.')
  const audio = await elevenSound(spec.prompt, spec.seconds)
  await uploadLibraryClip(slot, id, audio.toString('base64'), 'audio/mpeg')
  return { slot, id }
}

async function elevenSound(prompt: string, seconds: number): Promise<Buffer> {
  const key = elevenKey()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 60_000)
  let res: Response
  try {
    res = await fetch('https://api.elevenlabs.io/v1/sound-generation', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'xi-api-key': key,
      },
      body: JSON.stringify({
        text: prompt,
        duration_seconds: seconds,
        prompt_influence: 0.4,
      }),
      signal: controller.signal,
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Die Geräusch-KI hat zu lange gebraucht.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
  const type = res.headers.get('content-type') || ''
  if (!res.ok || type.includes('json')) {
    const text = await res.text()
    let message = KEY_MISSING
    try {
      const data = JSON.parse(text) as { detail?: { message?: string } | string }
      message = typeof data.detail === 'string' ? data.detail : data.detail?.message || message
    } catch {
      message = text.slice(0, 180) || `Geräusch-KI Fehler (${res.status})`
    }
    if (res.status === 401) throw new Error(KEY_MISSING)
    throw new Error(message)
  }
  const buffer = Buffer.from(await res.arrayBuffer())
  if (buffer.length < 32) throw new Error('Die Geräusch-KI hat keine Datei geliefert.')
  return buffer
}
