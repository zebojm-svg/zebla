/**
 * Stil und leere Orte, ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-stage-rooms.ts
 */
import { readFileSync } from 'node:fs'
import {
  emptyRoomPrompt,
  placeTimeLine,
  storyIsNight,
  EMPTY_ROOM_BRIEF,
  panelsWithRoomPlates,
  clearRoomStamm,
  rememberRoomStamm,
  replaceRoomStamm,
  roomStammUrl,
  stagePlaceOf,
  stagePlacesFromPanels,
  upsertRoomPlate,
} from '../shared/film-stage-rooms.ts'
import type { FilmStoryboardPanel } from '../shared/film-storyboard.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (!EMPTY_ROOM_BRIEF.includes('No people')) fail('leerer Raum ohne Personen')
if (!EMPTY_ROOM_BRIEF.includes('outdoor place') || !EMPTY_ROOM_BRIEF.includes('benches')) {
  fail('leerer Ort gilt auch draussen')
}

const kitchenA = stagePlaceOf('Küche mit Herd und Teekessel')
const kitchenB = stagePlaceOf('Küche, Wasser in den Kessel')
if (kitchenA.key === kitchenB.key) fail('zwei Sätze sind nicht automatisch dieselbe Küche')

const living = stagePlaceOf('Wohnzimmer: Kissen am Boden')
if (living.key === kitchenA.key || living.label !== 'Wohnzimmer: Kissen am Boden') {
  fail('der Wortlaut bleibt der Ortsname')
}
const park = stagePlaceOf('Park mit Holzbank')
if (park.key === living.key || park.label !== 'Park mit Holzbank') fail('der Park bleibt der Park')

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
  panel('a', 'Park mit Holzbank'),
  panel('b', 'Ramos Küche'),
  panel('c', 'Park mit Holzbank'),
])
if (groups.length !== 2) fail('gleicher Name ist ein Ort, ein anderer Name bleibt getrennt')
const parkGroup = groups.find((place) => place.label === 'Park mit Holzbank')
if (!parkGroup || parkGroup.panelIds.join(',') !== 'a,c') fail('dieselbe Bank bleibt ein Ort')

const prompt = emptyRoomPrompt({
  styleSentence: 'Aquarell mit Tusche',
  label: 'Küche',
  description: 'Herd und Spüle',
})
if (!prompt.includes('Aquarell mit Tusche') || !prompt.includes('No people') || /Lena|Mama/.test(prompt)) {
  fail('Auftrag: Stil, leerer Raum, keine Personennamen')
}
if (!prompt.includes('daylight') || prompt.includes('Time of day: night')) fail('ohne Angabe ist es Tag')
const garden = emptyRoomPrompt({
  styleSentence: 'warm practical light (a lamp, small string lights)',
  label: 'Garten',
  description: 'Rasen und ein Apfelbaum',
  storyText: 'Leo besucht am Samstag tagsüber seine Grossmutter.',
})
if (!garden.includes('Outdoors: daylight') || garden.includes('Time of day: night')) {
  fail('der Garten am Tag bleibt hell, auch wenn der Stil Lampen nennt')
}
if (garden.indexOf('daylight') < garden.indexOf('string lights')) fail('die Tageszeit steht nach dem Stil')
if (!storyIsNight('Nachts im Garten')) fail('Nacht nur, wenn die Geschichte Nacht sagt')
if (storyIsNight('Garten', 'Leo sucht tagsüber die Katze. Nachts schläft er.')) fail('Tag und Nacht zusammen bleiben Tag')
const night = placeTimeLine('Garten', 'Nachts sucht er die Katze', '')
if (!night.includes('Time of day: night') || night.includes('daylight')) fail('eine Nachtgeschichte bleibt Nacht')

const parkKey = stagePlaceOf('Park mit Holzbank').key
const painted = panelsWithRoomPlates(
  [panel('a', 'Park mit Holzbank'), panel('b', 'Ramos Küche')],
  [{ key: parkKey, label: 'Park mit Holzbank', imageUrl: 'https://example.com/park.png' }],
)
if (painted[0]?.background.imageUrl !== 'https://example.com/park.png') fail('der Park bekommt das leere Bild')
if (painted[1]?.background.imageUrl) fail('die Küche bleibt ohne dieses Bild')
if (painted[0]?.placements.length !== 0) fail('Figuren bleiben unangetastet')

const withStamm = rememberRoomStamm(
  [{ key: 'kitchen', label: 'Küche', imageUrl: 'https://example.com/leer.png' }],
  { key: 'kitchen', label: 'Küche' },
  'https://example.com/schoen.png',
)
if (roomStammUrl(withStamm, 'kitchen') !== 'https://example.com/schoen.png') fail('das erste schöne Bild ist das Stammbild')
if (withStamm.find((room) => room.key === 'kitchen')?.imageUrl !== 'https://example.com/leer.png') {
  fail('der leere Raum bleibt der Hintergrund')
}
const kept = rememberRoomStamm(withStamm, { key: 'kitchen', label: 'Küche' }, 'https://example.com/spaeter.png')
if (roomStammUrl(kept, 'kitchen') !== 'https://example.com/schoen.png') fail('ein späteres Bild ersetzt das Stammbild nicht')
const replaced = replaceRoomStamm(kept, { key: 'kitchen', label: 'Küche' }, 'https://example.com/spaeter.png')
if (roomStammUrl(replaced, 'kitchen') !== 'https://example.com/spaeter.png') fail('Als Stammbild nehmen ersetzt das Stammbild')
if (replaced.find((room) => room.key === 'kitchen')?.imageUrl !== 'https://example.com/leer.png') {
  fail('ersetzen lässt den leeren Raum stehen')
}
const cleared = clearRoomStamm(replaced, 'kitchen')
if (roomStammUrl(cleared, 'kitchen')) fail('Stammbild entfernen nimmt es weg')
if (cleared.find((room) => room.key === 'kitchen')?.imageUrl !== 'https://example.com/leer.png') {
  fail('entfernen lässt den leeren Raum stehen')
}
const livingStamm = rememberRoomStamm(kept, { key: 'living', label: 'Wohnzimmer' }, 'https://example.com/wohn.png')
if (roomStammUrl(livingStamm, 'living') !== 'https://example.com/wohn.png') fail('jeder Ort hat sein eigenes Stammbild')
const redrawn = upsertRoomPlate(withStamm, { key: 'kitchen', label: 'Küche', imageUrl: 'https://example.com/neu.png' })
if (roomStammUrl(redrawn, 'kitchen') !== 'https://example.com/schoen.png') fail('neu zeichnen lässt das Stammbild stehen')
const stage = panelsWithRoomPlates([{ ...panel('a', 'Küche mit Herd'), stagePlaceKey: 'kitchen' }], redrawn)
if (stage[0]?.background.imageUrl !== 'https://example.com/neu.png') fail('die Bühne nimmt das leere Bild, nicht das Stammbild')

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
if (!beautify.includes('drawnRoomRef') || !beautify.includes('stageStyleImageUrl')) {
  fail('Verschönern nimmt das leere Raumbild und das Beispiel')
}
if (!beautify.includes('rememberRoomStamm')) {
  fail('Übernehmen merkt das Stammbild, Verschönern nimmt es mit')
}
if (!page.includes('Stammbild')) fail('das Stammbild ist zu sehen')
if (!page.includes('Stammbild entfernen')) fail('Stammbild entfernen fehlt')
const picture = readFileSync(new URL('../src/story/FilmStageBeautify.tsx', import.meta.url), 'utf8')
if (!picture.includes('Als Stammbild nehmen')) fail('Als Stammbild nehmen fehlt')
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const stammRoute = api.slice(api.indexOf("route === 'film-stage-stamm'"), api.indexOf("route === 'film-stage-style'"))
if (!stammRoute.includes('takeFilmStageStamm') || !stammRoute.includes('clearFilmStageStamm')) {
  fail('Stammbild nehmen und entfernen fehlen')
}
if (stammRoute.includes('gateAi')) fail('Stammbild nehmen verbraucht keine KI-Punkte')

console.log('OK stage-rooms')
