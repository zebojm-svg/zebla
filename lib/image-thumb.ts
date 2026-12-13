import sharp from 'sharp'
import { adminStorage } from './firebase-admin.js'
import { thumbStoragePath } from '../shared/image-thumb.js'

/** Etwa 320 px breit, etwa 20 KB. */
export async function webpThumb(buffer: Buffer): Promise<Buffer> {
  const make = (width: number, quality: number) =>
    sharp(buffer)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer()
  let out = await make(320, 62)
  if (out.length > 24_000) out = await make(320, 42)
  if (out.length > 28_000) out = await make(280, 36)
  return out
}

export async function writeImageThumb(
  buffer: Buffer,
  path: string,
  cacheControl = 'public, max-age=86400',
): Promise<void> {
  if (path.endsWith('.thumb.webp')) return
  try {
    const thumb = await webpThumb(buffer)
    const bucket = adminStorage().bucket()
    const file = bucket.file(thumbStoragePath(path))
    await file.save(thumb, {
      metadata: { contentType: 'image/webp', cacheControl },
    })
    await file.makePublic()
  } catch {
    /* Das volle Bild bleibt. Die Vorschau kommt beim Nachholen. */
  }
}

export async function ensureThumbForUrl(url: string): Promise<'made' | 'already' | 'missing'> {
  const bare = url.split('?')[0]
  const marker = 'https://storage.googleapis.com/'
  if (!bare.startsWith(marker) || bare.endsWith('.thumb.webp')) return 'missing'
  const slash = bare.indexOf('/', marker.length)
  if (slash < 0) return 'missing'
  const bucketName = bare.slice(marker.length, slash)
  const path = decodeURIComponent(bare.slice(slash + 1))
  const bucket = adminStorage().bucket()
  if (bucket.name !== bucketName) return 'missing'
  const thumbFile = bucket.file(thumbStoragePath(path))
  const [exists] = await thumbFile.exists()
  if (exists) return 'already'
  const file = bucket.file(path)
  const [there] = await file.exists()
  if (!there) return 'missing'
  const [buffer] = await file.download()
  const thumb = await webpThumb(buffer)
  await thumbFile.save(thumb, {
    metadata: { contentType: 'image/webp', cacheControl: 'public, max-age=86400' },
  })
  await thumbFile.makePublic()
  return 'made'
}
