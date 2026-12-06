/**
 * Figurenbogen: Raster, Freistellen, Stehen/Sitzen auf die Bühne. Ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-figure-sheet.ts
 */
import { readFileSync } from 'node:fs'
import {
  FIGURE_SHEET_BRIEF,
  FIGURE_SHEET_POSES,
  applySheetToPlacements,
  figureSheetPrompt,
  keyFlatCell,
  sheetGridRects,
} from '../shared/film-figure-sheet.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (FIGURE_SHEET_POSES.map((pose) => pose.id).join(',') !== 'steht,sitzt,zeigt,haelt,froh,staunt,verlegen') {
  fail('die sieben Posen')
}
if (!FIGURE_SHEET_BRIEF.includes('Cell 8 completely empty') || !FIGURE_SHEET_BRIEF.includes('No floor')) {
  fail('grauer Grund, letzte Zelle leer')
}
const prompt = figureSheetPrompt({ name: 'Lena', styleSentence: 'Aquarell mit Tusche' })
if (!prompt.includes('Lena') || !prompt.includes('Aquarell mit Tusche') || /Mama|Ramo/.test(prompt)) {
  fail('nur diese eine Person')
}

const rects = sheetGridRects(960, 540)
if (rects.length !== 8) fail('acht Zellen')
if (rects[0]?.width !== 240 || rects[0].height !== 270) fail('erste Zelle')
if (rects[7]?.left !== 720 || rects[7].top !== 270) fail('letzte Zelle rechts unten')

const width = 20
const height = 20
const rgba = new Uint8Array(width * height * 4)
for (let i = 0; i < width * height; i++) {
  rgba[i * 4] = 217
  rgba[i * 4 + 1] = 217
  rgba[i * 4 + 2] = 217
  rgba[i * 4 + 3] = 255
}
for (let y = 6; y < 14; y++) {
  for (let x = 6; x < 14; x++) {
    const i = (y * width + x) * 4
    rgba[i] = 180
    rgba[i + 1] = 40
    rgba[i + 2] = 40
    rgba[i + 3] = 255
  }
}
const keyed = keyFlatCell(rgba, width, height)
if (keyed.empty) fail('die Figur im Grau muss bleiben')
if (keyed.crop.width < 8 || keyed.crop.height < 8) fail('Zuschnitt um die Figur')
const corner = keyed.rgba[3]
if (corner !== 0) fail('der graue Grund wird durchsichtig')
const hole = (10 * width + 10) * 4
rgba[hole] = 217
rgba[hole + 1] = 217
rgba[hole + 2] = 217
const kept = keyFlatCell(rgba, width, height)
if (kept.rgba[hole + 3] !== 255) fail('Grau in der Figur muss bleiben')
if (kept.rgba[3] !== 0) fail('der Rand bleibt durchsichtig')

const placed = applySheetToPlacements(
  [
    { name: 'Lena', poseId: 'standing-front', poseHint: '', imageUrl: 'alt', libraryAssetId: 'alt' },
    { name: 'Lena', poseId: 'sitting', poseHint: 'sitzt', imageUrl: 'alt', libraryAssetId: 'alt' },
    { name: 'Ramo', poseId: 'standing-front', poseHint: '', imageUrl: 'ramo', libraryAssetId: 'r' },
  ],
  'Lena',
  { imageUrl: 'steht.png', assetId: 's' },
  { imageUrl: 'sitzt.png', assetId: 'z' },
)
if (placed[0]?.imageUrl !== 'steht.png' || placed[1]?.imageUrl !== 'sitzt.png') fail('Stehen und Sitzen landen auf der Bühne')
if (placed[2]?.imageUrl !== 'ramo') fail('eine andere Figur bleibt')

const src = readFileSync(new URL('../lib/film-figure-sheet.ts', import.meta.url), 'utf8')
if (src.includes('judge') || src.includes('from-still')) fail('keine Prüfung, kein Ausschnitt aus einem Gruppenbild')
if (!src.includes('STAGE_BEAUTIFY_STYLE_LINE') || !src.includes('STAGE_BEAUTIFY_LOOK_LINE')) {
  fail('Beispiel nur als Stil, Aussehen nur als Aussehen')
}
const drawAt = src.indexOf('export async function drawFigureSheet')
const drawFn = src.slice(drawAt, src.indexOf('export async function recutFigureSheet'))
if (!drawFn.includes('paintGeminiParts') || drawFn.indexOf('paintGeminiParts') > drawFn.indexOf('commitSheet')) {
  fail('erst zeichnen, dann speichern')
}
const page = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
if (!page.includes('Figurenbogen zeichnen') || !page.includes('Ausschnitte neu schneiden')) fail('Knopf fehlt')
if (!page.includes('gross ansehen')) fail('gross ansehen fehlt')
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const cutAt = api.indexOf("route === 'film-stage-figure-cut'")
const nextRoute = api.indexOf('if (route ===', cutAt + 20)
if (cutAt < 0 || api.slice(cutAt, nextRoute).includes('gateAi')) fail('neu schneiden verbraucht keine KI')
if (!src.includes('export async function recutFigureSheet')) fail('neu schneiden fehlt')

console.log('OK figure-sheet')
