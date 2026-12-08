/**
 * Orte aus der Geschichte, ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-stage-places.ts
 */
import { readFileSync } from 'node:fs'
import { isStockPlaceHint, settingHintForPlace } from '../shared/film-place.ts'
import {
  normalizeProposal,
  placeNameFromSection,
  placesFromSections,
  resolveStagePlace,
  stageCatalog,
  stagePlaceOf,
} from '../shared/film-stage-places.ts'
import { emptyRoomPrompt, panelWithPlace } from '../shared/film-stage-rooms.ts'
import type { DialogSection } from '../shared/types.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const sections = [
  {
    id: 'park',
    title: 'Im Park',
    lines: [
      {
        id: 'l1',
        speaker: 'Erzähler',
        kind: 'narrator' as const,
        text: '',
        nativeText: 'Sie sitzen auf der Holzbank.',
      },
    ],
  },
  {
    id: 'kueche',
    title: 'Szene 2',
    lines: [
      {
        id: 'l2',
        speaker: 'Erzähler',
        kind: 'narrator' as const,
        text: '',
        nativeText: 'Ramo kocht in der Küche.',
      },
    ],
  },
] satisfies DialogSection[]

if (placeNameFromSection(sections[0]!) !== 'Im Park') fail('der Titel ist der Ort')
if (placeNameFromSection(sections[1]!) !== 'Ramo kocht in der Küche') {
  fail('bei «Szene 2» gilt der Erzählersatz')
}
const fromSections = placesFromSections(sections)
if (fromSections.map((place) => place.key).join(',') !== 'sec:park,sec:kueche') {
  fail('jeder Abschnitt ist ein eigener Ort')
}
if (stageCatalog({ stagePlaces: null, sections }).length !== 2) fail('ohne Liste gelten die Abschnitte')
const saved = stageCatalog({
  stagePlaces: [{ key: 'sec:park', label: 'Park mit Holzbank' }],
  sections,
})
if (saved.length !== 1 || saved[0]?.label !== 'Park mit Holzbank') fail('eine gespeicherte Liste gilt')

const proposal = normalizeProposal(
  [{ name: 'Park mit Holzbank', sectionIds: ['park', 'fehlt'] }],
  sections,
)
if (proposal.length !== 2) fail('fehlende Abschnitte bleiben im Vorschlag')
if (proposal[0]?.sectionIds.join(',') !== 'park') fail('eine unbekannte Id fällt weg')
if (!proposal.some((item) => item.sectionIds.includes('kueche'))) fail('die Küche bleibt ein Abschnitt')

const cleared = panelWithPlace(
  {
    id: 'a',
    settingHint: 'Wohnzimmer',
    background: { hint: 'Wohnzimmer', imageUrl: 'https://example.com/wohn.png', match: 'reuse' as const, matchNoteDe: '' },
  },
  { key: 'sec:park', label: 'Im Park' },
  [],
)
if (cleared.background.imageUrl) fail('ohne leeres Bild bleibt der alte Hintergrund nicht stehen')
if (cleared.stagePlaceKey !== 'sec:park' || cleared.settingHint !== 'Im Park') fail('das Bild bekommt den neuen Ort')
const parked = panelWithPlace(cleared, { key: 'sec:park', label: 'Im Park' }, [
  { key: 'sec:park', label: 'Im Park', imageUrl: 'https://example.com/park.png' },
])
if (parked.background.imageUrl !== 'https://example.com/park.png') fail('der Hintergrund wechselt zum leeren Ort')

if (stagePlaceOf('Salam, Khan.').key === 'living' || stagePlaceOf('Salam, Khan.').label === 'Wohnzimmer') {
  fail('Salam ist auf der Bühne kein Wohnzimmer')
}

const stockKeys = ['kitchen', 'living', 'door', 'street', 'other'] as const
for (const key of stockKeys) {
  const hint = settingHintForPlace(key)
  if (!isStockPlaceHint(hint) || !isStockPlaceHint(hint.slice(0, 80))) {
    fail(`der Platzhalter ${key} muss als kein Ort gelten`)
  }
  if (stagePlaceOf(hint).label !== 'Ort' || stagePlaceOf(hint).key !== 'ort:leer') {
    fail(`der Platzhalter ${key} darf kein Ortsname sein`)
  }
}
if (isStockPlaceHint('Park mit Holzbank') || isStockPlaceHint('Küche mit Herd und Teekessel')) {
  fail('ein kurzer echter Ort bleibt ein Ort')
}
const parkPlaces = placesFromSections(sections)
const onPark = resolveStagePlace(
  { settingHint: settingHintForPlace('other'), sectionId: 'park' },
  parkPlaces,
)
if (onPark.key !== 'sec:park' || onPark.label !== 'Im Park') {
  fail('Bild 1 mit dem alten Satz nimmt den Park des Abschnitts')
}
const painted = emptyRoomPrompt({
  label: onPark.label,
  description: settingHintForPlace('other'),
})
if (/derselbe Ort|Wohnzimmer|Küche/.test(painted)) fail('der Platzhalter geht nicht an die Bild-KI')
if (!painted.includes('Im Park')) fail('der Park bleibt im Auftrag')
const replaced = normalizeProposal([{ name: settingHintForPlace('other'), sectionIds: ['park'] }], sections)
if (replaced.some((item) => isStockPlaceHint(item.name))) fail('der Vorschlag behält den Platzhalter nicht')
if (replaced.find((item) => item.sectionIds.includes('park'))?.name !== 'Im Park') {
  fail('ein abgelehnter Platzhalter wird der Ort des Abschnitts')
}

const oldPlace = readFileSync(new URL('../shared/film-place.ts', import.meta.url), 'utf8')
if (!oldPlace.includes('salam')) fail('der alte Weg behält die Wortliste')
const oldPlan = readFileSync(new URL('../lib/film-storyboard.ts', import.meta.url), 'utf8')
if (!oldPlan.includes('Küche ODER Wohnzimmer ODER Tür')) fail('der alte Plan behält Küche oder Wohnzimmer')
const stageRooms = readFileSync(new URL('../shared/film-stage-rooms.ts', import.meta.url), 'utf8')
if (stageRooms.includes('inferFilmPlaceKey')) fail('die Bühne rät den Ort nicht mehr aus der Wortliste')
if (!stageRooms.includes('outdoor place')) fail('der leere Ort gilt draussen')

const logic = readFileSync(new URL('../lib/film-stage-places.ts', import.meta.url), 'utf8')
const suggestFn = logic.slice(
  logic.indexOf('export async function suggestStagePlaces'),
  logic.indexOf('export async function applyStagePlaces'),
)
if (suggestFn.includes('updateDialog')) fail('der Vorschlag schreibt nichts')
if (!logic.includes('Park mit Holzbank')) fail('der Auftrag nennt ein freies Beispiel')

const page = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
if (!page.includes('Orte neu aus der Geschichte vorschlagen') || !page.includes('bis du übernimmst')) {
  fail('der Knopf wartet auf die Bestätigung')
}
const card = readFileSync(new URL('../src/story/FilmStillArrange.tsx', import.meta.url), 'utf8')
if (!card.includes('neuer Ort…') || !card.includes('aria-label="Ort"')) fail('auf dem Bild fehlt die Auswahl Ort')
if (!card.includes('local.stagePlaceKey') || !card.includes('Ort wählen')) {
  fail('der Ort wechselt erst, wenn er wirklich gewählt ist')
}
if (card.includes('Zeitung, Gitarre')) fail('Zeitung und Gitarre sind kein Inhalt')
if (!card.includes('Figur sitzt dahinter') || !card.includes('onContextMenu')) {
  fail('Vorschlag und Kante liegen im Rechtsklick')
}
if (/className="btn[^"]*"[\s\S]{0,120}>\s*Vorschlag/.test(card)) fail('Vorschlag ist kein Knopf mehr')
if (/className="btn[^"]*"[\s\S]{0,120}>\s*Kante/.test(card)) fail('Kante ist kein Knopf mehr')

const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const suggestRoute = api.slice(
  api.indexOf("route === 'film-stage-places-suggest'"),
  api.indexOf("route === 'film-stage-places-apply'"),
)
const applyRoute = api.slice(
  api.indexOf("route === 'film-stage-places-apply'"),
  api.indexOf("route === 'film-stage-places-save'"),
)
if (!suggestRoute.includes('gateAi')) fail('der Vorschlag verbraucht einen KI-Punkt')
if (applyRoute.includes('gateAi')) fail('Übernehmen verbraucht keinen KI-Punkt')

console.log('OK stage-places')
