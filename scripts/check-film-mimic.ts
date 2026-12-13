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
  mimicPrompt,
  nextMimic,
  peopleFaceEachOther,
  sceneWantsMimic,
} from '../shared/film-mimic.ts'
import { frameSetByHand, sceneCastMode, suggestFramesForScene } from '../shared/film-stage-scene.ts'
import type { FilmStoryboard } from '../shared/film-storyboard.ts'

const bench = 'Im Park, Holzbank. Ramo und Schöme sitzen nebeneinander.'
assert.equal(peopleFaceEachOther({ sceneText: bench, sideBySide: true }), false)
assert.equal(sceneWantsMimic(1), true)
assert.equal(sceneWantsMimic(0), false)
assert.equal(peopleFaceEachOther({ sceneText: 'Sie sitzen sich gegenüber.', sideBySide: true }), true)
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

const solo = suggestFramesForScene({
  panels: [
    { id: '1', isFirst: true, lineKind: 'narrator', speaker: 'Erzähler', people: ['Ramo'], lineText: 'Ramo sitzt.' },
    { id: '2', isFirst: false, lineKind: 'speech', speaker: 'Ramo', people: ['Ramo'], lineText: 'Hallo.' },
  ],
  shoulderFaces: [],
  mimicPeople: ['Ramo'],
})
assert.equal(solo.get('2')?.kind, 'mimik')
assert.equal(solo.get('2')?.name, 'Ramo')
assert.equal(solo.get('2')?.mood, 'spricht')

const kept = suggestFramesForScene({
  panels: [
    {
      id: '1',
      isFirst: false,
      lineKind: 'speech',
      speaker: 'Ramo',
      people,
      lineText: 'Hallo.',
      chosen: { kind: 'nah', name: 'Ramo' },
    },
  ],
  shoulderFaces: [],
  mimicPeople: people,
})
assert.equal(kept.get('1')?.kind, 'nah')
assert.match(mimicPrompt({ name: 'Ramo', mood: 'hoert' }), /character sheet/)
assert.match(mimicPrompt({ name: 'Ramo', mood: 'hoert' }), /Do not thin the beard/)

assert.equal(frameSetByHand(undefined), false)
assert.equal(frameSetByHand({ kind: 'nah', name: 'Ramo', x: 0, y: 0, w: 1, h: 1, hand: true }), true)
assert.equal(
  frameSetByHand({ kind: 'mimik', name: 'Ramo', mood: 'spricht', x: 0, y: 0, w: 1, h: 1, plan: true }),
  false,
)
assert.equal(frameSetByHand({ kind: 'nah', name: 'Ramo', x: 0, y: 0, w: 1, h: 1 }), true)

const castDialog = {
  id: 'probe',
  stageLooks: [
    { name: 'Minka', appearance: 'Katze, grau' },
    { name: 'Sami', appearance: 'Junge, 8 Jahre, blaues Hemd' },
  ],
  sections: [
    {
      id: 's',
      title: 'Park',
      lines: [
        { id: 'a', speaker: 'Sami', kind: 'speech' as const, text: 'Hallo' },
        { id: 'b', speaker: 'Minka', kind: 'speech' as const, text: 'Miau' },
      ],
    },
  ],
}
const castBoard = {
  panels: [
    {
      id: 'p1',
      lineIds: ['a'],
      placements: [
        { name: 'Sami', x: 0.2, y: 0.5, scale: 1 },
        { name: 'Minka', x: 0.7, y: 0.8, scale: 0.4 },
      ],
    },
    {
      id: 'p2',
      lineIds: ['b'],
      placements: [
        { name: 'Sami', x: 0.2, y: 0.5, scale: 1 },
        { name: 'Minka', x: 0.7, y: 0.8, scale: 0.4 },
      ],
    },
  ],
} as FilmStoryboard
const cast = sceneCastMode(castDialog, castBoard, 'p1')
assert.deepEqual(cast.speakers, ['Sami'])
assert.equal(cast.mimic, true)
assert.equal(cast.humans.includes('Minka'), false)

const crop = mimicCropFractions({
  head: { x: 0.2, y: 0.2, w: 0.12, h: 0.14 },
  body: { x: 0.15, y: 0.3, w: 0.22, h: 0.5 },
})
assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= 1.001 && crop.y + crop.h <= 1.001)
assert.match(mimicPrompt({ name: 'Schöme', mood: 'spricht', placeLabel: 'Im Park, Holzbank' }), /mouth is clearly open/)
assert.match(mimicPrompt({ name: 'Ramo', mood: 'denkt' }), /slightly upward/)

const ui = readFileSync('src/story/FilmSceneBase.tsx', 'utf8')
assert.match(ui, /board\.mimic/)
assert.match(ui, /cast\.speakers\.length \* 3/)
assert.match(ui, /board\.mimicLay/)
assert.match(ui, /cast\.facing && humans\.length === 2/)
const api = readFileSync('api/[...slug].ts', 'utf8')
assert.match(api, /film-stage-mimic/)
const painter = readFileSync('lib/film-stage-beautify.ts', 'utf8')
assert.match(painter, /mimicCropFractions/)
assert.match(painter, /characterFacePreface/)

console.log('check-film-mimic ok')
