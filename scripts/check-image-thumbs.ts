/**
 * Kleine Vorschaubilder und die öffentliche Liste.
 * Aufruf: npx tsx scripts/check-image-thumbs.ts
 */
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { collectImageUrls, thumbStoragePath, thumbUrlFrom } from '../shared/image-thumb.ts'
import { webpThumb } from '../lib/image-thumb.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const full = 'https://storage.googleapis.com/zebla-bucket/film-stills/demo/buehne.png'
const thumb = thumbUrlFrom(full)
if (!thumb.endsWith('/buehne.thumb.webp')) fail('die Vorschau hängt am selben Namen')
if (thumbUrlFrom('https://example.test/bild.png') !== 'https://example.test/bild.png') {
  fail('fremde Bilder bleiben')
}
if (thumbStoragePath('dialog-images/a/bild.jpg?v=1') !== 'dialog-images/a/bild.thumb.webp') {
  fail('der Speicherpfad verliert die Endung')
}

const urls = collectImageUrls({
  still: full,
  sound: 'https://storage.googleapis.com/zebla-bucket/library/music/ruhig.mp3',
  preview: thumb,
  nested: [{ imageUrl: 'https://storage.googleapis.com/zebla-bucket/orte/park.jpg' }],
})
if (urls.length !== 2) fail('nur volle Bilder, keine Töne und keine Vorschau')

const width = 1376
const height = 768
const raw = Buffer.alloc(width * height * 3)
for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 3
    raw[i] = (x * 17 + y) % 255
    raw[i + 1] = (y * 3 + (x % 40)) % 255
    raw[i + 2] = (x + y * 2) % 255
  }
}
const png = await sharp(raw, { raw: { width, height, channels: 3 } }).png().toBuffer()
const webp = await webpThumb(png)
const meta = await sharp(webp).metadata()
if ((meta.width ?? 0) > 320) fail('die Vorschau ist breiter als 320 px')
if (webp.length > 28_000) fail(`die Vorschau ist zu gross: ${webp.length} Bytes`)
console.log(
  `MASS: ein Bild ${width}x${height} als PNG ${png.length} Bytes, Vorschau ${meta.width}x${meta.height} WebP ${webp.length} Bytes`,
)

const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const shared = api.slice(api.indexOf("route === 'public-shared'"), api.indexOf("route === 'public-catalog'"))
if (!shared.includes("filmPublish', '==', 'live'")) fail('Öffentlich nimmt nur veröffentlichte Filme')
if (shared.includes("shareToken', '>'")) fail('ein Teilen-Link allein reicht nicht für die Liste')
if (!api.includes("route === 'image-thumbs'")) fail('der Knopf zum Nachholen fehlt')

const page = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
const details = readFileSync(new URL('../src/story/FilmDetails.tsx', import.meta.url), 'utf8')
const play = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
const explore = readFileSync(new URL('../src/pages/ExplorePage.tsx', import.meta.url), 'utf8')
if (!page.includes('SmallImg') || !page.includes('eager={sceneIndex === 0}')) {
  fail('die Bilder-Seite nimmt die Vorschau, das erste grosse Bild sofort')
}
if (!page.includes('film-more-settings')) fail('Mehr einstellen bleibt')
if (!details.includes('open ? children : null')) fail('zugeklappt wird nicht gezeichnet')
if (play.includes('thumbUrlFrom') || play.includes('SmallImg')) fail('Abspielen bleibt in voller Grösse')
if (explore.includes('bisher freigegebenen')) fail('die alte Teilen-Liste ist weg')

console.log('OK: Vorschaubilder klein, Abspielen gross, Öffentlich nur veröffentlichte Filme')
