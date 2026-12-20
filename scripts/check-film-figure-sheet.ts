/**
 * Figurenbogen: Raster, Freistellen, Stehen/Sitzen auf die Bühne. Ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-figure-sheet.ts
 */
import { readFileSync } from 'node:fs'
import { appearanceFromLookFields, appearanceText, mainWearColor, PARK_DIALOG_ID, STORY_LOOK_SEEDS } from '../shared/film-figure-look.ts'
import {
  FIGURE_SHEET_BRIEF,
  applySheetToPlacements,
  cutIsWholeSheet,
  detectFigureRects,
  detectSheetGrid,
  rectsForPoseCount,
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
if (prompt.includes('completely empty') || /Mama|Ramo/.test(prompt)) fail('nur diese eine Person, keine leeren Felder')
if (!prompt.includes('exactly 4 cells') || !prompt.includes('fills the cell') || !prompt.includes('A child stays a child')) {
  fail('so viele Felder wie Posen, plus das Gesicht, die Figur füllt das Feld')
}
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
if (rectsForPoseCount(grey, greyW, greyH, 6).length !== 6) fail('der helle Bogen bleibt bei sechs Ausschnitten')

const paintPoses = (width: number, height: number, paper: number, cols: number, count: number) => {
  const data = new Uint8Array(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    data[i * 4] = paper
    data[i * 4 + 1] = paper
    data[i * 4 + 2] = Math.min(255, paper + 6)
    data[i * 4 + 3] = 255
  }
  const cellW = Math.floor(width / cols)
  const cellH = Math.floor(height / 2)
  for (let n = 0; n < count; n++) {
    const col = n % cols
    const row = Math.floor(n / cols)
    const x0 = col * cellW + Math.floor(cellW * 0.22)
    const y0 = row * cellH + Math.floor(cellH * 0.16)
    const fw = Math.floor(cellW * 0.5)
    const fh = Math.floor(cellH * 0.68)
    for (let y = y0; y < y0 + fh; y++) {
      for (let x = x0; x < x0 + fw; x++) {
        const i = (y * width + x) * 4
        data[i] = 36 + n * 18
        data[i + 1] = 28
        data[i + 2] = 48
      }
    }
  }
  return data
}
const darkW = 240
const darkH = 120
const dark = paintPoses(darkW, darkH, 120, 4, 6)
if (detectFigureRects(dark, darkW, darkH).length === 6) fail('der dunkle Grund zählt nicht von selbst sechs Posen')
const darkCuts = rectsForPoseCount(dark, darkW, darkH, 6)
if (darkCuts.length !== 6) fail(`dunkler Grund: sechs Posen, es sind ${darkCuts.length}`)
if (darkCuts.some((rect) => cutIsWholeSheet(rect, darkW, darkH))) fail('dunkler Grund: kein Ausschnitt ist das Blatt')
const posePixel = (rect: { left: number; top: number; width: number; height: number } | undefined, x: number, y: number) =>
  Boolean(rect && x >= rect.left && x < rect.left + rect.width && y >= rect.top && y < rect.top + rect.height)
if (!posePixel(darkCuts[0], 28, 30) || posePixel(darkCuts[0], 90, 30)) fail('die erste Pose bleibt allein')
if (!posePixel(darkCuts[5], 88, 90) || posePixel(darkCuts[5], 28, 30)) fail('die sechste Pose bleibt allein')
const first = darkCuts[0]
if (first) {
  const crop = new Uint8Array(first.width * first.height * 4)
  for (let y = 0; y < first.height; y++) {
    const src = ((first.top + y) * darkW + first.left) * 4
    crop.set(dark.subarray(src, src + first.width * 4), y * first.width * 4)
  }
  if (keyFlatCell(crop, first.width, first.height).empty) fail('die Pose bleibt nach dem Freistellen')
}
const three = paintPoses(180, 120, 120, 3, 6)
const threeCuts = rectsForPoseCount(three, 180, 120, 6)
if (threeCuts.length !== 6) fail(`drei Spalten: sechs Posen, es sind ${threeCuts.length}`)
if (!posePixel(threeCuts[0], 28, 30) || posePixel(threeCuts[0], 88, 30)) fail('drei Spalten schneiden nicht durch die Figur')
if (!posePixel(threeCuts[1], 88, 30)) fail('die zweite Spalte behält ihre Pose')
const shaded = paintPoses(darkW, darkH, 120, 4, 6)
for (let n = 0; n < 6; n++) {
  const col = n % 4
  const row = Math.floor(n / 4)
  const x0 = col * 60 + 13
  const y0 = row * 60 + 49
  for (let y = y0; y < y0 + 16 && y < darkH; y++) {
    for (let x = x0; x < x0 + 30 && x < darkW; x++) {
      const i = (y * darkW + x) * 4
      shaded[i] = 70
      shaded[i + 1] = 70
      shaded[i + 2] = 76
    }
  }
}
const shadedCuts = rectsForPoseCount(shaded, darkW, darkH, 6)
if (shadedCuts.length !== 6) fail(`Schatten unter den Füssen: sechs Posen, es sind ${shadedCuts.length}`)
if (!posePixel(shadedCuts[0], 28, 30) || posePixel(shadedCuts[0], 90, 30)) fail('der Schatten klebt die Posen nicht zusammen')
const closeW = 240
const closeH = 120
const close = new Uint8Array(closeW * closeH * 4)
for (let y = 0; y < closeH; y++) {
  for (let x = 0; x < closeW; x++) {
    const edge = x < 2 || y < 2 || x >= closeW - 2 || y >= closeH - 2
    const i = (y * closeW + x) * 4
    const tone = edge ? 255 : 210
    close[i] = tone
    close[i + 1] = tone
    close[i + 2] = tone
    close[i + 3] = 255
  }
}
for (let n = 0; n < 6; n++) {
  const col = n % 4
  const row = n < 4 ? 0 : 1
  for (let y = row * 60 + 6; y < row * 60 + 54; y++) {
    for (let x = col * 60 + 2; x < col * 60 + 59; x++) {
      const i = (y * closeW + x) * 4
      close[i] = 40 + n * 25
      close[i + 1] = 32
      close[i + 2] = 48
    }
  }
}
if (detectFigureRects(close, closeW, closeH).length === 6) fail('aneinander stehende Posen zählen nicht von selbst sechs')
const closeCuts = rectsForPoseCount(close, closeW, closeH, 6)
if (closeCuts.length !== 6) fail(`enge Posen: sechs Ausschnitte, es sind ${closeCuts.length}`)
if (!posePixel(closeCuts[0], 30, 30) || posePixel(closeCuts[0], 90, 30)) fail('enge Posen bleiben jede für sich')
if (closeCuts.some((rect) => cutIsWholeSheet(rect, closeW, closeH))) fail('enge Posen: keiner ist das ganze Blatt')
if (!figureImageIsSheet(960, 540)) fail('ein breites Blatt ist keine Figur')
if (figureImageIsSheet(280, 520)) fail('eine stehende Figur bleibt')
if (figureImageIsSheet(420, 260)) fail('eine sitzende Figur bleibt')

const src = readFileSync(new URL('../lib/film-figure-sheet.ts', import.meta.url), 'utf8')
const cardSrc = readFileSync(new URL('../lib/film-figure-card.ts', import.meta.url), 'utf8')
if (src.includes('judge') || src.includes('from-still')) fail('keine Prüfung, kein Ausschnitt aus einem Gruppenbild')
if (!src.includes('STAGE_BEAUTIFY_STYLE_LINE')) fail('Beispiel nur als Stil')
if (!cardSrc.includes('STAGE_BEAUTIFY_STYLE_LINE')) fail('Karte: Beispiel nur als Stil')
const drawAt = src.indexOf('export async function drawFigureSheet')
const drawFn = src.slice(drawAt, src.indexOf('export async function recutFigureSheet'))
if (!drawFn.includes('drawFigureCard')) fail('Figurenbogen malt die Karte')
if (drawFn.includes('sliceSheet')) fail('zeichnen schneidet den Bogen nicht')
if (!cardSrc.includes('paintGeminiParts')) fail('die Karte wird gemalt')
if (!cardSrc.includes('if (!appearance)')) fail('gefülltes Aussehen nimmt kein altes Bühnenbild')
const page = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
if (!page.includes('board.cardPaint') || !page.includes('Ausschnitte neu schneiden')) fail('Knopf fehlt')
if (!page.includes('board.cardUpload') || !page.includes('board.download')) fail('Hochladen und Herunterladen fehlen')
if (!page.includes('figureQueue') || !page.includes('Wartet …')) fail('Klicks auf die Figurenkarte warten in der Reihe')
if (!page.includes('Aussehen von')) fail('Feld Aussehen fehlt')
if (!page.includes('Posen aus der Geschichte') || !page.includes('Pose dazu')) fail('Posen-Knopf fehlt')
if (!page.includes('gross ansehen')) fail('gross ansehen fehlt')
const arrange = readFileSync(new URL('../src/story/FilmStillArrange.tsx', import.meta.url), 'utf8')
if (!arrange.includes('Was tut die Figur?')) fail('Handlung auf der Bühne fehlt')
if (!arrange.includes('Dinge auf diesem Bild')) fail('Dinge auf diesem Bild fehlen')
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const cutAt = api.indexOf("route === 'film-stage-figure-cut'")
const nextRoute = api.indexOf('if (route ===', cutAt + 20)
if (cutAt < 0 || api.slice(cutAt, nextRoute).includes('gateAi')) fail('neu schneiden verbraucht keine KI')
const lookAt = api.indexOf("route === 'film-stage-look-save'")
const lookNext = api.indexOf('if (route ===', lookAt + 20)
if (lookAt < 0 || api.slice(lookAt, lookNext).includes('gateAi')) fail('Aussehen speichern verbraucht keine KI')
if (!src.includes('export async function recutFigureSheet')) fail('neu schneiden fehlt')
if (!src.includes('rectsForPoseCount')) fail('der Schnitt folgt der Figur')
if (!src.includes('STAGE_BEAUTIFY_ONE_LOOK_LINE')) fail('eine Pose nur als Aussehen')
const suggestAt = src.indexOf('export async function suggestFigurePoses')
const suggestFn = src.slice(suggestAt, src.indexOf('async function cutWhole'))
if (suggestFn.includes('paintGeminiParts') || suggestFn.split('chatJson').length !== 2) {
  fail('Posen vorschlagen ist eine Text-Antwort, keine Prüfung')
}

const withLook = figureSheetPrompt({
  name: 'Lena',
  appearance: 'kurze schwarze Haare, blaues Kleid',
  poses: ['steht'],
})
if (!withLook.includes('Appearance of Lena: kurze schwarze Haare, blaues Kleid')) fail('Aussehen im Bogen-Auftrag')
if (/Mama|Ramo/.test(withLook)) fail('der Auftrag nennt nur diese Person')
const oneLook = onePosePrompt({ name: 'Lena', action: 'winkt', appearance: 'blaues Kleid' })
if (!oneLook.includes('Appearance of Lena: blaues Kleid')) fail('Aussehen auch bei einer Pose')

const ramo = STORY_LOOK_SEEDS[PARK_DIALOG_ID]?.find((item) => item.name === 'Ramo')?.appearance ?? ''
const schoeme = STORY_LOOK_SEEDS[PARK_DIALOG_ID]?.find((item) => item.name === 'Schöme')?.appearance ?? ''
if (!ramo.includes('olivgrüner Kapuzenpulli') || !schoeme.includes('hellblaues Hemd')) fail('Park-Sätze fehlen')
if (mainWearColor(ramo) !== '#6a8f3a') fail('Ramo ist olivgrün, nicht die Haarfarbe')
if (mainWearColor(schoeme) !== '#7eb6d6') fail('Schöme ist hellblau, nicht dunkelblau')
if (mainWearColor('grüner Pullover, graue Hose') !== '#3d8c40') fail('der Pullover gibt die Farbe, nicht die Hose')
if (mainWearColor('graue Hose, grüner Pullover') !== '#3d8c40') fail('der Pullover zählt auch hinten im Satz')
const leo = appearanceFromLookFields({
  age: 'Kind, etwa 8 Jahre',
  sex: 'Junge',
  hair: 'kurze braune Haare',
  skin: 'helle Haut',
  mark: 'Sommersprossen',
  top: 'blauer Pullover',
  bottom: 'braune Hose',
  shoes: 'graue Turnschuhe',
})
if (!leo.includes('Kind, etwa 8 Jahre') || !leo.includes('kurze braune Haare') || !leo.includes('blauer Pullover')) {
  fail('der Vorschlag nennt Alter, Haare und Oberteil')
}
const cat = appearanceFromLookFields({ animal: 'Katze', fur: 'oranges Fell', size: 'klein', top: 'blauer Pullover' })
if (cat !== 'Katze, oranges Fell, klein') fail('eine Katze bekommt Tierart, Fell und Grösse')
const lookSrc = readFileSync(new URL('../lib/film-figure-sheet.ts', import.meta.url), 'utf8')
const lookFn = lookSrc.split('export async function suggestEmptyLooks')[1] ?? ''
if (!lookFn.includes('Grossmutter') || !lookFn.includes('Tierart') || !lookFn.includes('appearanceFromLookFields')) {
  fail('das Aussehen leitet das Alter ab und baut den Satz aus den Feldern')
}
if (appearanceText({ id: PARK_DIALOG_ID, stageLooks: null }, 'Ramo') !== ramo) fail('Park-Text für Ramo')
if (appearanceText({ id: PARK_DIALOG_ID, stageLooks: [{ name: 'Ramo', appearance: '' }] }, 'Ramo') !== '') {
  fail('geleertes Aussehen bleibt leer')
}
if (appearanceText({ id: 'andere', stageLooks: null }, 'Ramo') !== '') fail('andere Geschichte ohne Text')
const drawCardFn = cardSrc.slice(
  cardSrc.indexOf('export async function drawFigureCard'),
  cardSrc.indexOf('export async function uploadFigureCard'),
)
if (!drawCardFn.includes('suggestOneLook') || drawCardFn.indexOf('suggestOneLook') > drawCardFn.indexOf('paintGeminiParts')) {
  fail('fehlendes Aussehen wird zuerst vorgeschlagen, dann gezeichnet')
}
const oneLookFn = src.slice(src.indexOf('export async function suggestOneLook'), src.indexOf('export async function drawFigureSheet'))
if (!oneLookFn.includes('Hinweis der Person') || oneLookFn.split('chatJson').length !== 2) {
  fail('ein Text-Aufruf, der Hinweis der Person gilt zuerst')
}
const redo = readFileSync(new URL('../src/story/RedoFix.tsx', import.meta.url), 'utf8')
if (
  (!redo.includes("phase === 'wait' ? 'wartet'") && !redo.includes('board.waits')) ||
  !redo.includes('redo-fix-error') ||
  !redo.includes("setNote('')")
) {
  fail('wartet, die Meldung unter dem Knopf, das Feld wird leer')
}
const { createRedoQueue } = await import('../src/story/redo-queue.ts')
const redoQueue = createRedoQueue()
const redoOrder: string[] = []
let releaseRedo: () => void = () => {}
const redoGate = new Promise<void>((resolve) => {
  releaseRedo = resolve
})
const redoA = redoQueue.push({
  start: () => redoOrder.push('a-start'),
  run: async () => {
    redoOrder.push('a-run')
    await redoGate
  },
})
const redoB = redoQueue.push({
  start: () => redoOrder.push('b-start'),
  run: async () => {
    redoOrder.push('b-run')
  },
})
await Promise.resolve()
if (redoOrder.join(',') !== 'a-start,a-run') fail('der zweite wartet, bis der erste läuft')
releaseRedo()
await redoA
await redoB
if (redoOrder.join(',') !== 'a-start,a-run,b-start,b-run') fail('danach kommt der zweite dran')

console.log('OK figure-sheet')
