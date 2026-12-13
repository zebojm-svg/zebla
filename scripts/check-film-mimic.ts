/**
 * Bank: Mimik statt Schulter. Gegenüber bleibt Schulter.
 * Aufruf: npx tsx scripts/check-film-mimic.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sameFigureName } from '../shared/film-figure-sheet.ts'
import {
  lineIsReflection,
  mimicCropFractions,
  mimicForBench,
  mimicPrompt,
  nextMimic,
  peopleFaceEachOther,
} from '../shared/film-mimic.ts'
import { suggestFramesForScene } from '../shared/film-stage-scene.ts'

const bench = 'Im Park, Holzbank. Ramo und Schöme sitzen nebeneinander.'
assert.equal(peopleFaceEachOther({ sceneText: bench, sideBySide: true }), false)
assert.equal(mimicForBench({ sceneText: bench, people: 2, sideBySide: true }), true)
assert.equal(peopleFaceEachOther({ sceneText: 'Sie sitzen sich gegenüber.', sideBySide: true }), true)
assert.equal(mimicForBench({ sceneText: 'Sie sitzen sich gegenüber.', people: 2, sideBySide: true }), false)
assert.equal(peopleFaceEachOther({ sceneText: 'Am Tisch', sideBySide: false }), true)
assert.equal(lineIsReflection('Warum sitzt du hier?'), true)
assert.equal(lineIsReflection('Hallo.'), false)

const people = ['Schöme', 'Ramo']
const same = sameFigureName
const first = nextMimic({ people, speaker: 'Schöme', text: 'Hallo.', sameName: same })
assert.equal(first.mood, 'spricht')
assert.equal(first.name, 'Schöme')
const question = nextMimic({ people, speaker: 'Ramo', text: 'Warum?', previous: first, sameName: same })
assert.equal(question.name, 'Ramo')
assert.equal(question.mood, 'denkt')
const listen = nextMimic({ people, text: 'Der Wind.', previous: question, sameName: same })
assert.equal(listen.mood, 'hoert')
assert.equal(listen.name, 'Schöme')
const again = nextMimic({ people, speaker: 'Schöme', text: 'Weiter.', previous: { name: 'Schöme', mood: 'spricht' }, sameName: same })
assert.notEqual(`${again.name}:${again.mood}`, 'Schöme:spricht')

const hints = suggestFramesForScene({
  panels: [
    { id: '1', isFirst: true, lineKind: 'narrator', speaker: 'Erzähler', people, lineText: 'Sie sitzen auf der Bank.' },
    { id: '2', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people, lineText: 'Hallo.' },
    { id: '3', isFirst: false, lineKind: 'speech', speaker: 'Ramo', people, lineText: 'Warum?' },
    { id: '4', isFirst: false, lineKind: 'narrator', speaker: 'Erzähler', people, lineText: 'Der Wind.' },
    { id: '5', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people, lineText: 'Weiter.' },
    { id: '6', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people, lineText: 'Noch einmal.' },
  ],
  shoulderFaces: ['Schöme', 'Ramo'],
  mimicPeople: people,
})
assert.equal(hints.get('1')?.kind, 'totale')
assert.equal(hints.get('2')?.kind, 'mimik')
assert.equal(hints.get('2')?.mood, 'spricht')
assert.equal(hints.get('3')?.mood, 'denkt')
assert.equal(hints.get('4')?.mood, 'hoert')
assert.notEqual(`${hints.get('5')?.name}:${hints.get('5')?.mood}`, `${hints.get('6')?.name}:${hints.get('6')?.mood}`)
assert.equal(hints.get('2')?.kind === 'schulter', false)

const crop = mimicCropFractions({
  head: { x: 0.2, y: 0.2, w: 0.12, h: 0.14 },
  body: { x: 0.15, y: 0.3, w: 0.22, h: 0.5 },
})
assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= 1.001 && crop.y + crop.h <= 1.001)
assert.match(mimicPrompt({ name: 'Schöme', mood: 'spricht', placeLabel: 'Im Park, Holzbank' }), /mouth is clearly open/)
assert.match(mimicPrompt({ name: 'Ramo', mood: 'denkt' }), /slightly upward/)

const ui = readFileSync('src/story/FilmSceneBase.tsx', 'utf8')
assert.match(ui, /board\.mimic/)
assert.match(ui, /cast\.humans\.length \* 3/)
assert.match(ui, /cast\.facing && humans\.length === 2/)
const api = readFileSync('api/[...slug].ts', 'utf8')
assert.match(api, /film-stage-mimic/)
const painter = readFileSync('lib/film-stage-beautify.ts', 'utf8')
assert.match(painter, /mimicCropFractions/)
assert.match(painter, /characterSheetPreface/)

console.log('check-film-mimic ok')
