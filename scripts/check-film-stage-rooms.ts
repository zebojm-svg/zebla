/**
 * Stil und leere Orte, ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-stage-rooms.ts
 */
import { readFileSync } from 'node:fs'
import {
  emptyRoomPrompt,
  EMPTY_ROOM_BRIEF,
  panelsWithRoomPlates,
  stagePlaceOf,
  stagePlacesFromPanels,
} from '../shared/film-stage-rooms.ts'
import type { FilmStoryboardPanel } from '../shared/film-storyboard.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (!EMPTY_ROOM_BRIEF.includes('No people')) fail('leerer Raum ohne Personen')

const kitchenA = stagePlaceOf('Küche mit Herd und Teekessel')
const kitchenB = stagePlaceOf('Küche, Wasser in den Kessel')
if (kitchenA.key !== kitchenB.key || kitchenA.label !== 'Küche') fail('dieselbe Küche ist ein Ort')

const living = stagePlaceOf('Wohnzimmer: Kissen am Boden')
if (living.key === kitchenA.key || living.label !== 'Wohnzimmer') fail('Wohnzimmer bleibt ein eigener Ort')

const school = stagePlaceOf('Klassenzimmer mit Tafel')
const yard = stagePlaceOf('Turnhalle mit Sprossenwand')
if (school.key === yard.key) fail('zwei freie Orte dürfen nicht zusammenfallen')

function panel(id: string, hint: string): FilmStoryboardPanel {
  return {
    id,
    sceneId: 's',
    sceneIndex: 0,
    panelIndex: 1,
    sectionId: 's',
    lineIds: [],
    caption: id,
    imageCue: '',
    soundCue: '',
    speechCue: '',
    settingHint: hint,
    placements: [],
    background: { hint, match: 'missing', matchNoteDe: '' },
  }
}

const groups = stagePlacesFromPanels([
  panel('a', 'Küche mit Herd'),
  panel('b', 'Wohnzimmer mit Sofa'),
  panel('c', 'Küche, der Kessel'),
])
if (groups.length !== 2) fail('drei Zeilen, zwei Orte')
const kueche = groups.find((place) => place.label === 'Küche')
if (!kueche || kueche.panelIds.join(',') !== 'a,c') fail('beide Küchen-Bilder gehören zusammen')

const prompt = emptyRoomPrompt({
  styleSentence: 'Aquarell mit Tusche',
  label: 'Küche',
  description: 'Herd und Spüle',
})
if (!prompt.includes('Aquarell mit Tusche') || !prompt.includes('No people') || /Lena|Mama/.test(prompt)) {
  fail('Auftrag: Stil, leerer Raum, keine Personennamen')
}

const painted = panelsWithRoomPlates(
  [panel('a', 'Küche mit Herd'), panel('b', 'Wohnzimmer mit Sofa')],
  [{ key: 'kitchen', label: 'Küche', imageUrl: 'https://example.com/kueche.png' }],
)
if (painted[0]?.background.imageUrl !== 'https://example.com/kueche.png') fail('Küche bekommt das leere Bild')
if (painted[1]?.background.imageUrl) fail('Wohnzimmer bleibt ohne dieses Bild')
if (painted[0]?.placements.length !== 0) fail('Figuren bleiben unangetastet')

const src = readFileSync(new URL('../lib/film-stage-rooms.ts', import.meta.url), 'utf8')
if (src.includes('judge') || src.includes('regieCheck')) fail('der Ort wird nicht geprüft')
if (!src.includes('STAGE_BEAUTIFY_STYLE_LINE')) fail('Beispielbild nur als Zeichenart')
const drawAt = src.indexOf('export async function drawStageRoom')
const saveAt = src.indexOf('updateDialog', drawAt)
const paintAt = src.indexOf('paintGeminiParts', drawAt)
if (paintAt < 0 || saveAt < paintAt) fail('erst zeichnen, dann frisch speichern')

const page = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
for (const label of ['Stilsatz', 'Beispielbild', 'Ort leer zeichnen']) {
  if (!page.includes(label)) fail(`fehlt: ${label}`)
}

const beautify = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!beautify.includes('roomPlateFor') || !beautify.includes('stageStyleImageUrl')) {
  fail('Verschönern nimmt das leere Raumbild und das Beispiel')
}

console.log('OK stage-rooms')
