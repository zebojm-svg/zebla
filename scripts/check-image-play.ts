/**
 * Abspielen nimmt die WebP-Fassung, nicht das grosse PNG.
 * Aufruf: npx tsx scripts/check-image-play.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { playStoragePath, playUrlFrom } from '../shared/image-play.ts'
import { webpPlay } from '../lib/image-play.ts'

const full = 'https://storage.googleapis.com/zebla-bucket/film-stills/demo/mimik.png'
const play = playUrlFrom(full)
assert.equal(play, 'https://storage.googleapis.com/zebla-bucket/film-stills/demo/mimik.play.webp')
assert.equal(playUrlFrom(play), play)
assert.equal(playUrlFrom('https://storage.googleapis.com/zebla-bucket/demo/bild.thumb.webp'), 'https://storage.googleapis.com/zebla-bucket/demo/bild.thumb.webp')
assert.equal(playUrlFrom('blob:http://local/abc'), 'blob:http://local/abc')
assert.equal(playStoragePath('film-stills/demo/mimik.png?v=1'), 'film-stills/demo/mimik.play.webp')

const width = 2400
const height = 1350
const raw = Buffer.alloc(width * height * 3)
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 3
    raw[i] = (x * 3 + (y % 17) * 8) % 255
    raw[i + 1] = (90 + y / 8 + (x % 23)) % 255
    raw[i + 2] = (40 + ((x / 12) ^ (y / 9)) % 80) % 255
  }
}
const png = await sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer()
const webp = await webpPlay(png)
const meta = await sharp(webp).metadata()
assert.equal(meta.width, 1920)
assert.ok(webp.length <= 300_000, `Abspiel-Fassung zu gross: ${webp.length}`)
assert.ok(webp.length >= 80_000, `Abspiel-Fassung zu klein: ${webp.length}`)
console.log(`MASS: PNG ${png.length} Bytes, Abspiel ${meta.width}x${meta.height} WebP ${webp.length} Bytes`)

const page = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
assert.match(page, /playUrlFrom/)
assert.match(page, /decodePlayImage/)
assert.match(page, /warmPlayImages/)
assert.match(page, /scenePictureUrls/)
assert.match(page, /opacity: face === active \? 1 : 0/)
assert.doesNotMatch(page, /src=\{layer\}/)
assert.doesNotMatch(page, /thumbUrlFrom/)
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
assert.match(api, /dialog-play-images/)
assert.match(api, /playUrlFrom\(imageUrl\)/)
const backfill = readFileSync(new URL('../lib/image-thumb-backfill.ts', import.meta.url), 'utf8')
assert.match(backfill, /phase: 'park'/)
assert.match(backfill, /LIVING_DIALOG_ID/)
assert.match(backfill, /ensurePlayForUrl/)

console.log('check-image-play ok')
