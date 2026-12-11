/**
 * Eine Szene, ein Grundbild, Ausschnitte. Ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-stage-scene.ts
 */
import { readFileSync } from 'node:fs'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import {
  fitFrame,
  frameForPanel,
  frameRect,
  frameViewPercents,
  sceneBaseUrl,
  sharedPlacements,
  stageSceneGroups,
  suggestedStageFrame,
} from '../shared/film-stage-scene.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function person(name: string, x: number, action = ''): FilmStoryboardPanel['placements'][number] {
  return {
    name,
    poseId: 'standing',
    poseHint: 'Stehen',
    depth: 'foreground',
    x,
    y: 78,
    scale: 0.45,
    flip: false,
    match: 'reuse',
    matchNoteDe: '',
    ...(action ? { action } : {}),
  }
}

function panel(id: string, place: string, lineId: string, x: number): FilmStoryboardPanel {
  return {
    id,
    sceneId: 's',
    sceneIndex: 0,
    panelIndex: 1,
    sectionId: 'park',
    lineIds: [lineId],
    caption: id,
    imageCue: '',
    soundCue: '',
    speechCue: '',
    settingHint: '',
    stagePlaceKey: place,
    placements: [person('Ramo', x), person('Schöme', x + 50)],
    background: { hint: '', match: 'missing', matchNoteDe: '' },
  }
}

const dialog = {
  sections: [
    {
      id: 'park',
      title: 'Im Park',
      lines: [
        { id: 'l1', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Sie sitzen.', nativeText: 'Sie sitzen.' },
        { id: 'l2', speaker: 'Ramo', kind: 'speech' as const, text: 'Schön hier.', nativeText: 'Schön hier.' },
        { id: 'l3', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Der Wind geht.', nativeText: 'Der Wind geht.' },
        { id: 'l4', speaker: 'Schöme', kind: 'speech' as const, text: 'In der Küche.', nativeText: 'In der Küche.' },
      ],
    },
  ],
  stagePlaces: [
    { key: 'sec:park', label: 'Im Park' },
    { key: 'sec:kueche', label: 'Küche' },
  ],
}

const board: FilmStoryboard = {
  version: 1,
  source: 'rules',
  scenes: [],
  updatedAt: '',
  panels: [
    panel('a', 'sec:park', 'l1', 18),
    panel('b', 'sec:park', 'l2', 22),
    panel('c', 'sec:park', 'l3', 22),
    panel('d', 'sec:kueche', 'l4', 30),
  ],
}

const groups = stageSceneGroups(dialog, board)
if (groups.length !== 2) fail('gleicher Ort hintereinander ist eine Szene')
if (groups[0]?.panelIds.join(',') !== 'a,b,c') fail('der Park bleibt zusammen')
if (groups[1]?.panelIds.join(',') !== 'd') fail('die Küche ist die nächste Szene')

if (suggestedStageFrame({ isFirst: true, lineKind: 'speech', speaker: 'Ramo', people: ['Ramo'] }).kind !== 'totale') {
  fail('die erste Zeile der Szene ist die Totale')
}
if (suggestedStageFrame({ isFirst: false, lineKind: 'narrator', speaker: 'Erzähler', people: ['Ramo'] }).kind !== 'totale') {
  fail('der Erzähler bleibt Totale')
}
const nahHint = suggestedStageFrame({ isFirst: false, lineKind: 'speech', speaker: 'Ramo', people: ['Ramo', 'Schöme'] })
if (nahHint.kind !== 'nah' || nahHint.name !== 'Ramo') fail('sonst Nah auf den Sprecher')

const poses = [
  { name: 'Ramo', pose: 'sitzt' as const },
  { name: 'Schöme', pose: 'sitzt' as const },
]
const nah = frameRect('nah', 'Ramo', board.panels[1]!, poses)
if (!(nah.w < 0.5 && nah.w === nah.h)) fail('Nah ist ein kleiner Ausschnitt im Bildformat')
if (!(nah.x < 0.22 && nah.x + nah.w > 0.22)) fail('Nah sitzt auf der Person')
const halb = frameRect('halbnah', undefined, board.panels[1]!, poses)
if (!(halb.w > nah.w && halb.x < 0.22 && halb.x + halb.w > 0.7)) fail('halbnah zeigt beide')
if (frameRect('totale', undefined, board.panels[1]!).w !== 1) fail('Totale ist das ganze Bild')

const first = frameForPanel(dialog, board, board.panels[0]!)
if (first.kind !== 'totale') fail('Bild 1 schlägt Totale vor')
const speech = frameForPanel(dialog, board, board.panels[1]!)
if (speech.kind !== 'nah' || speech.name !== 'Ramo') fail('die Sprechzeile schlägt Nah vor')
const narrator = frameForPanel(dialog, board, board.panels[2]!)
if (narrator.kind !== 'totale') fail('der Erzähler in der Szene bleibt Totale')
const kitchen = frameForPanel(dialog, board, board.panels[3]!)
if (kitchen.kind !== 'totale') fail('das erste Bild eines neuen Orts ist Totale')

const moved = sharedPlacements(
  [{ ...person('Ramo', 10), action: 'sitzt neu' }, person('Schöme', 70)],
  [{ ...person('Ramo', 40), action: 'schaut zu Schöme' }],
)
if (moved.length !== 2) fail('die Szene hat die Leute der Quelle')
if (moved[0]?.x !== 10 || moved[0]?.action !== 'schaut zu Schöme') fail('Lage kommt von der Quelle, die Handlung bleibt')
if (!moved[0]?.layoutLocked) fail('eine übernommene Lage gilt als von Hand gestellt')

const own = {
  ...board,
  panels: board.panels.map((item) =>
    item.id === 'b'
      ? { ...item, stageLayoutOwn: true, placements: [person('Ramo', 80), person('Schöme', 90)] }
      : item,
  ),
}
const ownFrame = frameForPanel(dialog, own, own.panels[1]!)
if (!(ownFrame.kind === 'nah' && ownFrame.x > 0.4)) fail('nur dieses Bild behält seine eigene Lage')

board.panels[0]!.stageSceneBaseUrl = 'https://example.com/grund.png'
if (sceneBaseUrl(dialog, board, 'b') !== 'https://example.com/grund.png') fail('das Grundbild liegt auf dem ersten Bild der Szene')
if (sceneBaseUrl(dialog, board, 'd') !== '') fail('die nächste Szene hat ihr eigenes Grundbild')

const view = frameViewPercents({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
if (view.left !== -50 || view.width !== 200) fail('der Ausschnitt wird zum Bildausschnitt')
const fitted = fitFrame(0.5, 0.5, 2)
if (fitted.w !== 1 || fitted.x !== 0) fail('ein Ausschnitt bleibt im Bild')

const beautify = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!beautify.includes("sceneBase ? '4K' : undefined")) fail('nur das Grundbild nimmt die höchste Auflösung')
const layout = readFileSync(new URL('../lib/film-stage-scene.ts', import.meta.url), 'utf8')
if (!layout.includes('panel.stageLayoutOwn')) fail('ein eigenes Bild wird nicht von der Szene überschrieben')
if (layout.includes('paintGemini') || layout.includes('gateAi')) fail('Lage und Ausschnitt brauchen keine KI')

const arrange = readFileSync(new URL('../src/story/FilmStillArrange.tsx', import.meta.url), 'utf8')
for (const label of ['Ganze Szene', 'Nur dieses Bild']) {
  if (!arrange.includes(label)) fail(`Frage fehlt: ${label}`)
}
const baseUi = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
for (const label of ['Totale', 'Beide halbnah', 'Grundbild dieser Szene', 'Nah:']) {
  if (!baseUi.includes(label)) fail(`Einstellung fehlt: ${label}`)
}
const page = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
if (!page.includes('>Mehr<') || !page.includes('FilmStageBeautify')) fail('Bild verschönern bleibt unter Mehr')
const play = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
if (!play.includes('SceneZoom') || !css.includes('transition: left 1.1s ease')) {
  fail('Abspielen zoomt zwischen Totale und Ausschnitt')
}
const plan = readFileSync(new URL('../docs/ZEBLA_PLAN.md', import.meta.url), 'utf8')
if (!plan.includes('Pro Szene eine Bühne und ein Grundbild. Bilder sind Ausschnitte daraus. Neue KI-Bilder nur für neue Szenen oder Ausnahmen.')) {
  fail('der Plan nennt die Regel')
}

console.log('OK stage-scene')
