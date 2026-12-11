/**
 * Aufruf: npx tsx scripts/check-film-still-arrange.ts
 */
import { readFileSync } from 'node:fs'
import {
  applyPanelLayout,
  ARRANGE_CANVAS,
  arrangeLayersFromPanel,
  arrangeShouldTakeServer,
  movePlacementByPixels,
  panelCanArrange,
  panelHasStagePicture,
  panelShowsPaintedStill,
  panelWatchUrl,
  scalePlacement,
} from '../shared/film-still-arrange.ts'
import { shownPlaceKey, stagePlaceForPanel } from '../shared/film-stage-places.ts'
import {
  dialogLinesOnPanel,
  panelForDialogLine,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from '../shared/film-storyboard.ts'

function fail(msg: string): never {
  console.error(msg)
  process.exit(1)
}

const panel: FilmStoryboardPanel = {
  id: 'p1',
  sceneId: 'scene-1',
  sceneIndex: 0,
  panelIndex: 1,
  sectionId: 'scene-1',
  lineIds: ['l1'],
  caption: 'Mall',
  imageCue: '',
  soundCue: '',
  speechCue: '',
  settingHint: 'Einkaufszentrum',
  placements: [
    {
      name: 'Julien',
      poseId: 'walking',
      poseHint: 'Gehen',
      depth: 'foreground',
      x: 30,
      y: 90,
      scale: 1,
      flip: false,
      imageUrl: 'https://example.com/julien.png',
      match: 'reuse',
      matchNoteDe: 'ok',
    },
    {
      name: 'Tara',
      poseId: 'walking',
      poseHint: 'Gehen',
      depth: 'foreground',
      x: 55,
      y: 90,
      scale: 1,
      flip: false,
      imageUrl: 'https://example.com/tara.png',
      match: 'reuse',
      matchNoteDe: 'ok',
    },
  ],
  background: {
    hint: 'Einkaufszentrum',
    imageUrl: 'https://example.com/mall.png',
    match: 'reuse',
    matchNoteDe: 'ok',
  },
}

if (!panelCanArrange(panel)) fail('Mit Figur+Ort muss Stellen gehen')
const noBg = { ...panel, background: { ...panel.background, imageUrl: undefined } }
if (panelCanArrange(noBg)) fail('Ohne Hintergrund kein Stellen')
if (panelShowsPaintedStill(panel)) fail('Ohne stillUrl kein gemaltes Bild')
const painted = { ...panel, stillUrl: 'https://example.com/still.png' }
if (!panelShowsPaintedStill(painted)) fail('Mit stillUrl das gemalte Bild zeigen')
if (panelShowsPaintedStill(painted, true)) fail('In der Werkstatt die Freisteller zeigen')
const figW = arrangeLayersFromPanel(panel).find((l) => l.id.startsWith('fig-'))?.width ?? 0
if (figW > ARRANGE_CANVAS.width * 0.22) fail('Figuren dürfen den Raum nicht überdecken')

const layers = arrangeLayersFromPanel(panel)
if (layers[0]?.id !== 'bg') fail('Hintergrund zuerst')
const edged = arrangeLayersFromPanel({ ...panel, stageSplitY: 62 })
const front = edged.find((l) => l.id === 'bg-front')
const fig = edged.find((l) => l.id.startsWith('fig-'))
if (!front || !fig || front.zIndex <= fig.zIndex) fail('die Kante liegt vor der Figur')
if ((front.sourceCrop?.top ?? 0) < 0.5) fail('unter der Kante liegt der vordere Teil')
if (arrangeLayersFromPanel({ ...panel, stageSplitY: 0 }).some((l) => l.id === 'bg-front')) {
  fail('ohne Kante bleibt der ganze Raum hinten')
}
if (layers.filter((l) => l.id.startsWith('fig-')).length !== 2) fail('Zwei Figuren-Lagen')
if (layers.some((l) => l.id.startsWith('fig-') && l.src)) fail('die Bühne zeichnet keine Ausschnitte')
if (!layers.some((l) => l.puppet === 'steht')) fail('ohne Sitz-Pose steht die Puppe')
const bare = arrangeLayersFromPanel({
  ...panel,
  placements: [{ ...panel.placements[0]!, imageUrl: undefined, poseId: 'walking', poseHint: 'Gehen' }],
})
if (!bare.some((l) => l.puppet === 'steht')) fail('auch ohne Bild steht eine Puppe')
const seated = arrangeLayersFromPanel(
  panel,
  undefined,
  undefined,
  [],
  [
    { name: 'Julien', pose: 'sitzt' },
    { name: 'Tara', pose: 'sitzt' },
  ],
)
const seat = seated.find((l) => l.puppetName === 'Julien')
if (!seat || seat.puppet !== 'sitzt' || seat.height >= seat.width) fail('der Plan setzt beide auf sitzen')
const stacked = arrangeLayersFromPanel(
  {
    ...panel,
    placements: panel.placements.map((pl) => ({ ...pl, x: 50, y: 82 })),
  },
  undefined,
  undefined,
  [],
  [
    { name: 'Julien', pose: 'sitzt' },
    { name: 'Tara', pose: 'sitzt' },
  ],
)
const leftSeat = stacked.find((l) => l.puppetName === 'Julien')
const rightSeat = stacked.find((l) => l.puppetName === 'Tara')
if (!leftSeat || !rightSeat) fail('beide Puppen sind da')
if (Math.abs(leftSeat.y + leftSeat.height - (rightSeat.y + rightSeat.height)) > 1) {
  fail('wer sitzt, sitzt auf derselben Höhe')
}
if (leftSeat.x + leftSeat.width > rightSeat.x) fail('Puppen stehen nebeneinander')
const held = arrangeLayersFromPanel({
  ...panel,
  placements: panel.placements.map((pl) => ({ ...pl, x: 50, y: 82, layoutLocked: true })),
})
const heldA = held.find((l) => l.puppetName === 'Julien')
const heldB = held.find((l) => l.puppetName === 'Tara')
if (!heldA || !heldB || Math.abs(heldA.x - heldB.x) > 1) fail('von Hand übereinander bleibt')
const places = [{ key: 'sec:park', label: 'Park' }]
if (
  shownPlaceKey(
    { stagePlaceKey: 'alt', settingHint: 'Park', background: { hint: 'Park' } },
    places,
    'sec:park',
  ) !== 'sec:park'
) {
  fail('die Ortsauswahl zeigt den Ort aus dem Plan')
}
const bothPlaces = [
  { key: 'sec:park', label: 'Im Park' },
  { key: 'sec:stube', label: 'Stube' },
]
if (stagePlaceForPanel({ stagePlaceKey: 'sec:stube' }, bothPlaces, 'sec:park').key !== 'sec:stube') {
  fail('ein gespeicherter Ort gilt')
}
if (stagePlaceForPanel({ stagePlaceKey: 'alt' }, bothPlaces, 'sec:park').label !== 'Im Park') {
  fail('ohne gespeicherten Ort gilt der Plan')
}
if (!layers.some((l) => l.id.startsWith('fig-') && l.castShadow)) fail('Figuren brauchen Schatten')
if (!layers.some((l) => l.id.startsWith('fig-') && l.eyeBlink)) fail('Figuren brauchen Augen-Blinzeln')
if (layers[0]?.castShadow) fail('Hintergrund ohne Figur-Schatten')

const moved = movePlacementByPixels(panel.placements[0]!, 96, 0)
if (moved.x <= 30) fail('Nach rechts schieben muss x erhöhen')
if (!moved.layoutLocked) fail('Manuelles Stellen merken')

const smaller = scalePlacement(panel.placements[0]!, 0.5)
if (smaller.scale >= 1) fail('Verkleinern muss scale senken')

const board: FilmStoryboard = {
  version: 1,
  source: 'rules',
  scenes: [{ id: 'scene-1', title: 'Szene 1', noteDe: '' }],
  panels: [panel],
  updatedAt: 't',
}
const next = applyPanelLayout(board, 'p1', [
  { name: 'Julien', poseId: 'walking', x: 72, y: 80, scale: 0.45 },
])
const julien = next.panels[0]?.placements.find((p) => p.name === 'Julien')
if (julien?.x !== 72 || julien.scale !== 0.45) fail('Lage speichern')
if (julien?.layoutLocked !== true) fail('layoutLocked nach Stellen')

if (arrangeShouldTakeServer({ dragging: true, saveOpen: false })) fail('Beim Ziehen keine Server-Lage')
if (arrangeShouldTakeServer({ dragging: false, saveOpen: true })) fail('Beim Speichern keine Server-Lage')
if (!arrangeShouldTakeServer({ dragging: false, saveOpen: false })) fail('In Ruhe die Server-Lage nehmen')

if (panelWatchUrl(panel)) fail('ohne schönes Bild nichts Festes zum Anschauen')
if (panelWatchUrl({ ...panel, stillUrl: 'still.png' }) !== 'still.png') fail('gemaltes Bild anschauen')
if (panelWatchUrl({ ...panel, stillUrl: 'still.png', stageBeautifyUrl: 'schoen.png' }) !== 'schoen.png') {
  fail('schönes Bild zuerst')
}
if (panelWatchUrl({ ...panel, stageBeautifyPendingUrl: 'vorschlag.png' }) !== 'vorschlag.png') {
  fail('der Vorschlag ist das schöne Bild, solange er nicht übernommen ist')
}
if (
  panelWatchUrl({
    ...panel,
    stageBeautifyUrl: 'schoen.png',
    stageBeautifyPendingUrl: 'vorschlag.png',
  }) !== 'schoen.png'
) {
  fail('übernommenes Bild vor dem Vorschlag')
}
if (!panelHasStagePicture(panel)) fail('die Bühne ist ein Bild')
if (panelForDialogLine(board, 'l1')?.id !== 'p1') fail('Abspielen findet das Bild der Zeile')
if (panelForDialogLine(board, 'andere')) fail('fremde Zeile hat kein Bild')
const bothLines = dialogLinesOnPanel(
  { ...panel, lineIds: ['l1', 'l2'] },
  {
    sections: [
      {
        id: 's',
        title: 'Szene 1',
        lines: [
          { id: 'l1', speaker: 'Ramo', text: 'Hallo', nativeText: 'Hallo' },
          { id: 'l2', speaker: 'Schöme', text: 'Ja', nativeText: 'Ja' },
        ],
      },
    ],
  },
)
if (bothLines.map((line) => line.id).join(',') !== 'l1,l2') fail('ein Bild zeigt beide Zeilen')

const slideshow = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
if (!slideshow.includes('panelForDialogLine') || !slideshow.includes('watch')) {
  fail('Abspielen zeigt das Bild der Zeile')
}
if (!slideshow.includes('slideshow-watch-picture') || !slideshow.includes('linePlaybackSpeech')) {
  fail('Abspielen zeigt das schöne Bild und spricht die Zielsprache')
}
if (slideshow.includes('de-DE')) fail('Abspielen spricht nicht Deutsch')
const preview = readFileSync(new URL('../src/story/FilmScenePreview.tsx', import.meta.url), 'utf8')
if (!preview.includes('panelHasStagePicture') || !preview.includes('watch')) {
  fail('Szene abspielen zeigt die Bühne, auch ohne gemaltes Bild')
}

console.log('OK film-still-arrange')
