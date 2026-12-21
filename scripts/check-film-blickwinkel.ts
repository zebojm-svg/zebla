/**
 * Neue Blickwinkel: Regie-Antwort prüfen, Budget pro Szene, Mischen mit gemalten, Abspielen.
 * npx tsx scripts/check-film-blickwinkel.ts
 */
import assert from 'node:assert/strict'
import {
  mergeViewShots,
  openViewShots,
  parseViewPlan,
  viewCheckHolds,
  viewCostRappen,
  viewPaintPrompt,
  viewUrlForLine,
  VIEWS_PER_SCENE,
  type StageViewShot,
} from '../shared/film-blickwinkel.js'
import type { ShotLineInfo, ShotWorld } from '../shared/film-kamera-regie.js'
import { storyWorkflow, viewsOpen } from '../shared/film-workflow.js'

const lines: ShotLineInfo[] = [
  { id: 'l1', speaker: 'Julien', kind: 'speech', text: 'Regarde ce chat !', sceneKey: '1' },
  { id: 'l2', speaker: 'Tara', kind: 'speech', text: 'Il est mignon.', sceneKey: '1' },
  { id: 'l3', speaker: 'Papa', kind: 'speech', text: 'À table !', sceneKey: '2' },
  { id: 'l4', speaker: 'Mama', kind: 'speech', text: 'Merci.', sceneKey: '2' },
  { id: 'l5', speaker: 'Julien', kind: 'speech', text: 'Super.', sceneKey: '2' },
  { id: 'l6', speaker: 'Tara', kind: 'speech', text: 'Oui.', sceneKey: '2' },
  { id: 'l7', speaker: 'Papa', kind: 'speech', text: 'Bon.', sceneKey: '2' },
]
const worlds: ShotWorld[] = [
  { sceneKey: '1', people: ['Julien', 'Tara'], things: ['Plüschkatze'], speakers: ['Julien', 'Tara'] },
  { sceneKey: '2', people: ['Papa', 'Mama', 'Julien', 'Tara'], things: [], speakers: ['Papa', 'Mama', 'Julien', 'Tara'] },
]
const cam = 'Behind Julien and Tara at shoulder height, looking at the stall. Julien points at the plush cat.'

const parsed = parseViewPlan(
  {
    blickwinkel: [
      { szene: '1', id: 'l1', art: 'hinten', personen: ['julien', 'Tara'], label: 'Von hinten auf den Stand', camera: cam },
      // Dieselbe Zeile zweimal: nur einmal.
      { szene: '1', id: 'l1', art: 'haende', personen: ['Julien'], camera: cam },
      // Person, die nicht da ist: fällt weg, ohne Person bleibt nichts.
      { szene: '1', id: 'l2', art: 'schulter', personen: ['Oma'], camera: cam },
      // Unbekannte Art und zu kurze Kamera: fällt weg.
      { szene: '2', id: 'l3', art: 'drohne', personen: ['Papa'], camera: cam },
      { szene: '2', id: 'l4', art: 'schulter', personen: ['Mama'], camera: 'kurz' },
      // Budget: höchstens VIEWS_PER_SCENE pro Szene.
      { szene: '2', id: 'l4', art: 'schulter', personen: ['Mama', 'Tara'], camera: cam },
      { szene: '2', id: 'l5', art: 'gegenschuss', personen: ['Julien'], camera: cam },
      { szene: '2', id: 'l6', art: 'oben', personen: ['Tara', 'Papa'], camera: cam },
      { szene: '2', id: 'l7', art: 'ding', personen: ['Papa'], camera: cam },
      // Zeile, die es nicht gibt.
      { szene: '2', id: 'xx', art: 'ding', personen: ['Papa'], camera: cam },
    ],
  },
  lines,
  worlds,
)
const s1 = parsed.get('1') ?? []
const s2 = parsed.get('2') ?? []
assert.equal(s1.length, 1, 'Szene 1: ein Blickwinkel')
assert.deepEqual(s1[0]!.people, ['Julien', 'Tara'], 'Namen wie in der Szene')
assert.equal(s1[0]!.art, 'hinten')
assert.equal(s1[0]!.label, 'Von hinten auf den Stand')
assert.equal(s2.length, VIEWS_PER_SCENE, 'Szene 2: Budget')
assert.deepEqual(s2.map((v) => v.lineId), ['l4', 'l5', 'l6'])
assert.ok(s2[0]!.label.length > 0, 'Label fehlt nie')

// Gemalte bleiben, wenn ihre Zeile noch da ist. Neue füllen bis zum Budget auf.
const painted: StageViewShot = { ...s2[1]!, url: 'https://x/blick.png' }
const merged = mergeViewShots([painted, { ...s2[0]!, failed: true }], s2, ['l3', 'l4', 'l5', 'l6', 'l7'])
assert.equal(merged.length, 3)
assert.equal(merged[0]!.url, 'https://x/blick.png', 'gemalter Blickwinkel bleibt')
assert.ok(!merged.some((v) => v.failed), 'abgelehnter wird neu geplant')
const gone = mergeViewShots([painted], [], ['l3'])
assert.equal(gone.length, 0, 'Zeile weg: Blickwinkel weg')

// Abspielen: nur fertige Bilder zählen.
const holder = { stageViewShots: [painted, s2[0]!, { ...s2[2]!, failed: true }] }
assert.equal(viewUrlForLine(holder, 'l5'), 'https://x/blick.png')
assert.equal(viewUrlForLine(holder, 'l4'), '', 'nicht gemalt: Kamera wie bisher')
assert.deepEqual(openViewShots(holder).map((v) => v.lineId), ['l4'], 'offen: nicht gemalt und nicht abgelehnt')

// Prüfung: fehlt ein Feld, gilt es als nicht bestanden.
assert.equal(viewCheckHolds({ gleicherOrt: true, personenPassen: true, neuerBlick: true, doppelt: false, text: false, felder: false }), true)
assert.equal(viewCheckHolds({ gleicherOrt: true, personenPassen: true, neuerBlick: false, doppelt: false, text: false, felder: false }), false)
assert.equal(viewCheckHolds({ gleicherOrt: true }), false)
assert.equal(viewCheckHolds(null), false)

// Prompt nennt nur die Personen im Bild und die neue Kamera.
const prompt = viewPaintPrompt(s1[0]!, 'Weihnachtsmarkt', 'Julien zeigt auf die Katze.')
assert.ok(prompt.includes('People in this picture: Julien, Tara. Nobody else.'))
assert.ok(prompt.includes(`NEW CAMERA: ${cam}`))

// Kosten: 2K-Bild plus Blick der Regie.
assert.equal(viewCostRappen(3), 37.5)

// Wegweiser: geplante Blickwinkel werden genannt, blockieren aber nichts.
const board = { panels: [{ stageViewShots: [s2[0]!] }, { stageViewShots: [painted] }] } as never
assert.equal(viewsOpen(board), 1)
assert.equal(typeof storyWorkflow, 'function')

console.log('OK: Blickwinkel planen, Budget, mischen, abspielen, prüfen, Kosten.')
