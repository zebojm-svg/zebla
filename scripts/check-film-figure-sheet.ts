/**
 * Figurenbogen: Raster, Freistellen, Stehen/Sitzen auf die Bühne. Ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-figure-sheet.ts
 */
import { readFileSync } from 'node:fs'
import {
  FIGURE_SHEET_BRIEF,
  applySheetToPlacements,
  cutIsWholeSheet,
  detectFigureRects,
  detectSheetGrid,
  figureImageIsSheet,
  poseImageIsWholeSheet,
  figureSheetPrompt,
  keyFlatCell,
  linesAboutPerson,
  normalizePoseLines,
  onePosePrompt,
  sheetGridRects,
  shownPlacementAction,
} from '../shared/film-figure-sheet.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const planned = normalizePoseLines(['sitzt', 'steht', 'sitzt am Tisch, liest Zeitung', 'rennt zur Tür', 'winkt', 'ruft', 'noch eine'])
if (planned.map((pose) => pose.text).join('|') !== 'steht|sitzt|sitzt am Tisch, liest Zeitung|rennt zur Tür|winkt|ruft') {
  fail('stehen und sitzen bleiben, höchstens sechs')
}
if (!FIGURE_SHEET_BRIEF.includes('No floor') || !FIGURE_SHEET_BRIEF.includes('Do not add any other person')) {
  fail('grauer Grund, nur eine Person')
}
const prompt = figureSheetPrompt({
  name: 'Lena',
  styleSentence: 'Aquarell mit Tusche',
  poses: ['liest die Zeitung'],
})
if (!prompt.includes('Lena') || !prompt.includes('Aquarell mit Tusche') || !prompt.includes('liest die Zeitung')) {
  fail('die Pose aus der Geschichte')
}
if (!prompt.includes('Cell 8 completely empty grey.') || /Mama|Ramo/.test(prompt)) fail('nur diese eine Person')
const one = onePosePrompt({ name: 'Papa', action: 'rennt zur Tür' })
if (!one.includes('rennt zur Tür') || !one.includes('Papa') || /Mama/.test(one)) fail('nur diese eine Pose')
const heard = linesAboutPerson('Papa', [
  { speaker: 'Papa', text: 'Ich lese die Zeitung.' },
  { speaker: 'Lena', text: 'Papa, komm.' },
  { speaker: 'Lena', text: 'Wo ist das Heft?' },
])
if (heard.length !== 2 || !heard[0]?.includes('Zeitung')) fail('nur Zeilen dieser Figur')
if (
  shownPlacementAction({
    poseId: 'sitting',
    poseTexts: ['steht', 'sitzt', 'sitzt am Tisch, liest Zeitung'],
    lineText: 'Papa liest die Zeitung',
  }) !== 'sitzt am Tisch, liest Zeitung'
) {
  fail('die Handlung kommt aus der passenden Pose')
}

const rects = sheetGridRects(960, 540)
if (rects.length !== 8) fail('acht Zellen')
if (rects[0]?.width !== 240 || rects[0].height !== 270) fail('erste Zelle')
if (rects[7]?.left !== 720 || rects[7].top !== 270) fail('letzte Zelle rechts unten')

const sheetW = 160
const sheetH = 80
const sheet = new Uint8Array(sheetW * sheetH * 4)
for (let i = 0; i < sheetW * sheetH; i++) {
  sheet[i * 4] = 217
  sheet[i * 4 + 1] = 217
  sheet[i * 4 + 2] = 217
  sheet[i * 4 + 3] = 255
}
const blob = (x0: number, x1: number, y0: number, y1: number, color: number) => {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * sheetW + x) * 4
      sheet[i] = color
      sheet[i + 1] = 40
      sheet[i + 2] = 40
      sheet[i + 3] = 255
    }
  }
}
for (const [x0, x1, color] of [
  [12, 44, 220],
  [54, 74, 40],
  [84, 104, 80],
  [114, 147, 140],
] as const) {
  blob(x0, x1, 6, 36, color)
  blob(x0, x1, 42, 74, color - 20)
}
const snapped = detectSheetGrid(sheet, sheetW, sheetH)
const covers = (index: number, x: number) => {
  const rect = snapped[index]
  return Boolean(rect && x >= rect.left && x < rect.left + rect.width)
}
const quarters = sheetGridRects(sheetW, sheetH)
const quarterHasBoth =
  quarters[1] &&
  40 >= quarters[1].left &&
  40 < quarters[1].left + quarters[1].width &&
  68 >= quarters[1].left &&
  68 < quarters[1].left + quarters[1].width
if (!quarterHasBoth) fail('das Beispiel muss am starren Raster scheitern')
if (!covers(0, 35) || covers(0, 68)) fail('die erste Zelle darf die Nachbarfigur nicht enthalten')
if (!covers(1, 68) || covers(1, 35)) fail('die zweite Figur bleibt in ihrer Zelle')
if (snapped[0] && snapped[0].top + snapped[0].height > 40) fail('die obere Figur bleibt in der oberen Reihe')

const torn = new Uint8Array(sheetW * sheetH * 4)
for (let i = 0; i < sheetW * sheetH; i++) {
  torn[i * 4] = 217
  torn[i * 4 + 1] = 217
  torn[i * 4 + 2] = 217
  torn[i * 4 + 3] = 255
}
const paint = (buf: Uint8Array, x0: number, x1: number, y0: number, y1: number) => {
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * sheetW + x) * 4
      buf[i] = 200
      buf[i + 1] = 30
      buf[i + 2] = 30
      buf[i + 3] = 255
    }
  }
}
paint(torn, 20, 40, 8, 70)
paint(torn, 43, 60, 8, 70)
paint(torn, 90, 120, 8, 70)
const tornGrid = detectSheetGrid(torn, sheetW, sheetH)
const tornCovers = (index: number, x: number) => {
  const rect = tornGrid[index]
  return Boolean(rect && x >= rect.left && x < rect.left + rect.width)
}
if (!tornCovers(0, 25) || !tornCovers(0, 50) || tornCovers(0, 100)) {
  fail('eine Figur mit grauer Lücke bleibt ein Ausschnitt')
}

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
const sheetKept = applySheetToPlacements(
  [{ name: 'Lena', poseId: 'standing-front', poseHint: '', imageUrl: 'alt', libraryAssetId: 'alt' }],
  'Lena',
  { imageUrl: 'https://example.com/bogen.png', assetId: 'blatt' },
  undefined,
  'https://example.com/bogen.png',
)
if (sheetKept[0]?.imageUrl !== 'alt') fail('das ganze Blatt ersetzt die Figur nicht')
if (!cutIsWholeSheet({ width: 900, height: 500 }, 1000, 600)) fail('das ganze Blatt ist keine Pose')
if (cutIsWholeSheet({ width: 220, height: 280 }, 1000, 600)) fail('eine Zelle bleibt eine Pose')
if (!poseImageIsWholeSheet(800, 400, 800, 400)) fail('ein gespeicherter Bogen ist keine Pose')
if (poseImageIsWholeSheet(140, 220, 800, 400)) fail('eine einzelne Pose bleibt')

const greyW = 240
const greyH = 120
const grey = new Uint8Array(greyW * greyH * 4)
for (let y = 0; y < greyH; y++) {
  for (let x = 0; x < greyW; x++) {
    const edge = x < 2 || y < 2 || x >= greyW - 2 || y >= greyH - 2
    const i = (y * greyW + x) * 4
    const tone = edge ? 255 : 210
    grey[i] = tone
    grey[i + 1] = tone
    grey[i + 2] = tone
    grey[i + 3] = 255
  }
}
const figureAt = (col: number, row: number, color: number) => {
  const x0 = col * 60 + 10
  const y0 = row * 60 + 8
  for (let y = y0; y < y0 + 44; y++) {
    for (let x = x0; x < x0 + 36; x++) {
      const i = (y * greyW + x) * 4
      grey[i] = color
      grey[i + 1] = 30
      grey[i + 2] = 40
    }
  }
}
for (let n = 0; n < 6; n++) figureAt(n % 4, n < 4 ? 0 : 1, 40 + n * 30)
const six = detectFigureRects(grey, greyW, greyH)
if (six.length !== 6) fail(`sechs Posen brauchen sechs Ausschnitte, es sind ${six.length}`)
const owns = (index: number, x: number, y: number) => {
  const rect = six[index]
  return Boolean(rect && x >= rect.left && x < rect.left + rect.width && y >= rect.top && y < rect.top + rect.height)
}
if (!owns(0, 28, 30) || owns(0, 90, 30)) fail('der erste Ausschnitt ist nur die erste Pose')
if (!owns(5, 88, 90) || owns(5, 28, 30)) fail('die sechste Pose bleibt ihr eigener Ausschnitt')
if (six.some((rect) => cutIsWholeSheet(rect, greyW, greyH))) fail('kein Ausschnitt darf mehrere Posen enthalten')
if (!figureImageIsSheet(960, 540)) fail('ein breites Blatt ist keine Figur')
if (figureImageIsSheet(280, 520)) fail('eine stehende Figur bleibt')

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
if (!page.includes('Posen aus der Geschichte') || !page.includes('Pose dazu')) fail('Posen-Knopf fehlt')
if (!page.includes('gross ansehen')) fail('gross ansehen fehlt')
const arrange = readFileSync(new URL('../src/story/FilmStillArrange.tsx', import.meta.url), 'utf8')
if (!arrange.includes('Was tut die Figur?')) fail('Handlung auf der Bühne fehlt')
if (!arrange.includes('Dinge auf diesem Bild')) fail('Dinge auf diesem Bild fehlen')
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const cutAt = api.indexOf("route === 'film-stage-figure-cut'")
const nextRoute = api.indexOf('if (route ===', cutAt + 20)
if (cutAt < 0 || api.slice(cutAt, nextRoute).includes('gateAi')) fail('neu schneiden verbraucht keine KI')
if (!src.includes('export async function recutFigureSheet')) fail('neu schneiden fehlt')
if (!src.includes('detectFigureRects')) fail('der Schnitt folgt der Figur')
if (!src.includes('STAGE_BEAUTIFY_ONE_LOOK_LINE')) fail('eine Pose nur als Aussehen')
const suggestAt = src.indexOf('export async function suggestFigurePoses')
const suggestFn = src.slice(suggestAt, src.indexOf('async function cutWhole'))
if (suggestFn.includes('paintGeminiParts') || suggestFn.split('chatJson').length !== 2) {
  fail('Posen vorschlagen ist eine Text-Antwort, keine Prüfung')
}

console.log('OK figure-sheet')
