import sharp from 'sharp'
import { adminStorage } from './firebase-admin.js'
import { playStoragePath } from '../shared/image-play.js'
import { collectImageUrls } from '../shared/image-thumb.js'

const MAX_BYTES = 300_000

/** 1920 px breit. Lieber unter 300 KB als das grosse PNG. */
export async function webpPlay(buffer: Buffer): Promise<Buffer> {
  const make = (quality: number) =>
    sharp(buffer)
      .rotate()
      .resize({ width: 1920, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer()
  let quality = 68
  let out = await make(quality)
  while (out.length > MAX_BYTES && quality > 12) {
    quality -= 8
    out = await make(quality)
  }
  return out
}

export async function writeImagePlay(
  buffer: Buffer,
  path: string,
  cacheControl = 'public, max-age=86400',
): Promise<void> {
  if (path.endsWith('.play.webp') || path.endsWith('.thumb.webp')) return
  try {
    const play = await webpPlay(buffer)
    const bucket = adminStorage().bucket()
    const file = bucket.file(playStoragePath(path))
    await file.save(play, {
      metadata: { contentType: 'image/webp', cacheControl },
    })
    await file.makePublic()
  } catch {
    /* Das volle Bild bleibt. Die Abspiel-Fassung kommt beim Nachholen. */
  }
}

export async function ensurePlayForUrl(url: string): Promise<'made' | 'already' | 'missing'> {
  const bare = url.split('?')[0]
  const marker = 'https://storage.googleapis.com/'
  if (!bare.startsWith(marker) || bare.endsWith('.play.webp') || bare.endsWith('.thumb.webp')) return 'missing'
  const slash = bare.indexOf('/', marker.length)
  if (slash < 0) return 'missing'
  const bucketName = bare.slice(marker.length, slash)
  const path = decodeURIComponent(bare.slice(slash + 1))
  const bucket = adminStorage().bucket()
  if (bucket.name !== bucketName) return 'missing'
  const playFile = bucket.file(playStoragePath(path))
  const [exists] = await playFile.exists()
  if (exists) return 'already'
  const file = bucket.file(path)
  const [there] = await file.exists()
  if (!there) return 'missing'
  const [buffer] = await file.download()
  const play = await webpPlay(buffer)
  await playFile.save(play, {
    metadata: { contentType: 'image/webp', cacheControl: 'public, max-age=86400' },
  })
  await playFile.makePublic()
  return 'made'
}

/** Ein Stück der Abspiel-Fassungen einer Geschichte. Höchstens vier neue Bilder pro Aufruf. */
export async function ensureDialogPlayImages(
  data: unknown,
  start = 0,
): Promise<{ made: number; already: number; missing: number; index: number; done: boolean }> {
  const urls = collectImageUrls(data)
  let index = start > 0 ? start : 0
  let made = 0
  let already = 0
  let missing = 0
  let plays = 0
  let checks = 0
  while (index < urls.length && plays < 4 && checks < 80) {
    checks += 1
    const result = await ensurePlayForUrl(urls[index])
    index += 1
    if (result === 'made') {
      made += 1
      plays += 1
    } else if (result === 'already') already += 1
    else missing += 1
  }
  return { made, already, missing, index, done: index >= urls.length }
}
