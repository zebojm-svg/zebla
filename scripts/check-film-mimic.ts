/**
 * Bank: Mimik statt Schulter. Gegenüber bleibt Schulter.
 * Aufruf: npx tsx scripts/check-film-mimic.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { sameFigureName } from '../shared/film-figure-sheet.ts'
import {
  lineIsReflection,
  listenerMimic,
  livingPictureSrc,
  mimicCropFractions,
  cropToOutputFrame,
  mimicEditHolds,
  mimicFaceIsClose,
  mimicFacePreface,
  mimicPrompt,
  mimicSeatCrop,
  nextMimic,
  peopleFaceEachOther,
  sceneWantsMimic,
} from '../shared/film-mimic.ts'
import {
  absentMimicFrames,
  conversationBenchFrames,
  frameSetByHand,
  sceneCastMode,
  suggestFramesForScene,
  thingFramesInsteadOfMimic,
} from '../shared/film-stage-scene.ts'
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
assert.equal(hints.get('4')?.kind, 'totale')
assert.notEqual(`${hints.get('5')?.name}:${hints.get('5')?.mood}`, `${hints.get('6')?.name}:${hints.get('6')?.mood}`)
assert.equal(hints.get('2')?.kind === 'schulter', false)

const bothNear = suggestFramesForScene({
  panels: [
    { id: 'a', isFirst: true, lineKind: 'narrator', people, lineText: 'Sie sitzen auf der Bank.' },
    { id: 'b', isFirst: false, lineKind: 'speech', speaker: 'Ramo', people, lineText: 'Hallo.' },
    { id: 'c', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people, lineText: 'Ja.' },
    { id: 'd', isFirst: false, lineKind: 'speech', speaker: 'Ramo', people, lineText: 'Wirklich?' },
    { id: 'e', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people, lineText: 'Klar.' },
  ],
  shoulderFaces: [],
  mimicPeople: people,
})
assert.equal(bothNear.get('b')?.kind, 'mimik')
assert.equal(bothNear.get('c')?.kind, 'mimik')
assert.equal(bothNear.get('d')?.kind, 'halbnah')
assert.equal(bothNear.get('e')?.kind, 'mimik')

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
assert.match(mimicFacePreface('Ramo'), /Face template only/)
assert.match(mimicFacePreface('Ramo'), /Do not copy the pose/)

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

const phoneDialog = {
  id: 'treppe',
  sections: [
    {
      id: 'treppe',
      title: 'Im Treppenhaus',
      lines: [
        { id: 'n', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Sami telefoniert im Treppenhaus mit Frau Keller.' },
        { id: 'k', speaker: 'Frau Keller', kind: 'speech' as const, text: 'Ich bin schon unterwegs.' },
        { id: 's', speaker: 'Sami', kind: 'speech' as const, text: 'Ich warte hier.' },
      ],
    },
  ],
}
const phoneFrame = { kind: 'mimik' as const, name: 'Frau Keller', mood: 'spricht' as const, x: 0, y: 0, w: 1, h: 1, plan: true }
const phoneBoard = {
  panels: [
    {
      id: 'p1',
      sectionId: 'treppe',
      lineIds: ['n'],
      placements: [
        { name: 'Sami', x: 0.3, y: 0.5, scale: 1 },
        { name: 'Frau Keller', x: 0.7, y: 0.5, scale: 1 },
      ],
      stageFrame: phoneFrame,
    },
    {
      id: 'p2',
      sectionId: 'treppe',
      lineIds: ['k'],
      placements: [
        { name: 'Sami', x: 0.3, y: 0.5, scale: 1 },
        { name: 'Frau Keller', x: 0.7, y: 0.5, scale: 1 },
      ],
      stageFrame: { ...phoneFrame, mood: 'hoert' as const },
    },
    {
      id: 'p3',
      sectionId: 'treppe',
      lineIds: ['s'],
      placements: [
        { name: 'Sami', x: 0.3, y: 0.5, scale: 1 },
        { name: 'Frau Keller', x: 0.7, y: 0.5, scale: 1 },
      ],
      stageFrame: { ...phoneFrame, hand: true, plan: false },
    },
  ],
} as FilmStoryboard
const phoneCast = sceneCastMode(phoneDialog, phoneBoard, 'p1')
assert.equal(phoneCast.speakers.includes('Frau Keller'), false)
assert.equal(phoneCast.speakers.includes('Sami'), true)
const phoneHints = suggestFramesForScene({
  panels: [
    { id: 'p1', isFirst: true, lineKind: 'narrator', people: ['Sami'], lineText: 'Sami telefoniert.' },
    { id: 'p2', isFirst: false, lineKind: 'speech', speaker: 'Frau Keller', people: ['Sami'], lineText: 'Ich bin unterwegs.' },
  ],
  shoulderFaces: [],
  mimicPeople: ['Sami', 'Frau Keller'],
})
assert.equal(phoneHints.get('p2')?.kind, 'mimik')
assert.equal(phoneHints.get('p2')?.name, 'Sami')
assert.equal(phoneHints.get('p2')?.mood, 'hoert')
const listener = listenerMimic({ people: ['Sami'], sameName: (a, b) => a === b })
assert.equal(listener.name, 'Sami')
assert.equal(listener.mood, 'hoert')
const moved = absentMimicFrames(phoneDialog, phoneBoard)
assert.equal(moved.some((item) => item.id === 'p1'), false)
assert.equal(moved.find((item) => item.id === 'p2')?.frame.name, 'Sami')
const phoneBack = thingFramesInsteadOfMimic(phoneDialog, phoneBoard)
assert.equal(phoneBack.find((item) => item.id === 'p1')?.frame.kind, 'totale')
assert.equal(phoneBack.some((item) => item.id === 'p2'), false)
assert.equal(moved.some((item) => item.id === 'p3'), false)

const garden = suggestFramesForScene({
  panels: [
    { id: '1', isFirst: true, lineKind: 'narrator', people: ['Leo'], lineText: 'Leo sitzt im Garten.' },
    {
      id: '2',
      isFirst: false,
      lineKind: 'narrator',
      people: ['Leo'],
      lineText: 'Die Katze schläft.',
      lineSentence: 'Die Katze schläft in der Sonne.',
    },
    {
      id: '3',
      isFirst: false,
      lineKind: 'action',
      people: ['Leo'],
      lineText: 'Der Apfelkuchen dampft.',
      lineSentence: 'Leo stellt den Apfelkuchen auf den Tisch.',
      stageThings: 'Apfelkuchen',
    },
    { id: '4', isFirst: false, lineKind: 'speech', speaker: 'Leo', people: ['Leo'], lineText: 'Lecker.' },
  ],
  shoulderFaces: [],
  foundThings: ['Apfelkuchen'],
  mimicPeople: ['Leo'],
})
assert.equal(garden.get('2')?.kind, 'nah')
assert.equal(garden.get('2')?.name, 'Katze')
assert.equal(garden.get('3')?.kind, 'nah')
assert.equal(garden.get('3')?.name, 'Apfelkuchen')
assert.equal(garden.get('4')?.kind, 'mimik')
assert.equal(garden.get('4')?.name, 'Leo')

const gardenDialog = {
  id: 'garten',
  sections: [
    {
      id: 'garten',
      title: 'Im Garten',
      lines: [
        { id: 'a', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Leo sitzt im Garten.' },
        { id: 'b', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Die Katze schläft in der Sonne.' },
        { id: 'c', speaker: 'Handlung', kind: 'action' as const, text: 'Leo stellt den Apfelkuchen auf den Tisch.' },
        { id: 'd', speaker: 'Leo', kind: 'speech' as const, text: 'Lecker.' },
      ],
    },
  ],
}
const gardenMimic = { kind: 'mimik' as const, name: 'Leo', mood: 'denkt' as const, x: 0, y: 0, w: 1, h: 1, plan: true }
const gardenBoard = {
  panels: [
    {
      id: 'g1',
      sectionId: 'garten',
      lineIds: ['a'],
      placements: [{ name: 'Leo', x: 0.4, y: 0.5, scale: 1 }],
      stageFrame: gardenMimic,
      stageThingBoxes: [
        { name: 'Katze', box: { x: 0.15, y: 0.62, w: 0.18, h: 0.16 } },
        { name: 'Apfelkuchen', box: { x: 0.55, y: 0.6, w: 0.2, h: 0.15 } },
      ],
    },
    {
      id: 'g2',
      sectionId: 'garten',
      lineIds: ['b'],
      placements: [{ name: 'Leo', x: 0.4, y: 0.5, scale: 1 }],
      stageFrame: gardenMimic,
    },
    {
      id: 'g3',
      sectionId: 'garten',
      lineIds: ['c'],
      placements: [{ name: 'Leo', x: 0.4, y: 0.5, scale: 1 }],
      stageFrame: gardenMimic,
      stageThings: 'Apfelkuchen',
    },
    {
      id: 'g4',
      sectionId: 'garten',
      lineIds: ['d'],
      placements: [{ name: 'Leo', x: 0.4, y: 0.5, scale: 1 }],
      stageFrame: gardenMimic,
    },
  ],
} as FilmStoryboard
const gardenBack = thingFramesInsteadOfMimic(gardenDialog, gardenBoard)
assert.equal(gardenBack.find((item) => item.id === 'g2')?.frame.kind, 'nah')
assert.equal(gardenBack.find((item) => item.id === 'g2')?.frame.name, 'Katze')
assert.equal(gardenBack.find((item) => item.id === 'g3')?.frame.kind, 'nah')
assert.equal(gardenBack.find((item) => item.id === 'g3')?.frame.name, 'Apfelkuchen')
assert.equal(gardenBack.some((item) => item.id === 'g4'), false)

const crop = mimicCropFractions({
  head: { x: 0.2, y: 0.2, w: 0.12, h: 0.14 },
  body: { x: 0.15, y: 0.3, w: 0.22, h: 0.5 },
})
assert.ok(crop.x >= 0 && crop.y >= 0 && crop.x + crop.w <= 1.001 && crop.y + crop.h <= 1.001)
const spricht = mimicPrompt({ name: 'Schöme', mood: 'spricht', placeLabel: 'Im Park, Holzbank' })
assert.match(spricht, /The frame is 16:9/)
assert.match(spricht, /a single image of one scene, not a collage, not two panels, the person appears only once/)
assert.match(spricht, /Keep everything exactly as in this image/)
assert.match(spricht, /chest height/)
assert.match(spricht, /never near the face or ear/)
assert.match(spricht, /neighbour at the edge/)
assert.doesNotMatch(spricht, /second person/)
assert.doesNotMatch(spricht, /face is large/)
const hoert = mimicPrompt({ name: 'Mia', mood: 'hoert' })
assert.match(hoert, /mouth stays closed/)
assert.doesNotMatch(hoert, /hand gesture/)
assert.match(mimicPrompt({ name: 'Mia', mood: 'hoert', again: true }), /previous edit was wrong/)
assert.equal(mimicFaceIsClose({ nah: true }), true)
assert.equal(mimicFaceIsClose({ nah: false }), false)
assert.match(mimicPrompt({ name: 'Ramo', mood: 'denkt' }), /slightly upward/)
assert.equal(mimicEditHolds({ sitzt: true, bank: true, handWeg: true, doppelt: false, felder: false }), true)
assert.equal(mimicEditHolds({ sitzt: true, bank: true, handWeg: true }), false)
assert.equal(mimicEditHolds({ sitzt: true, bank: true, handWeg: true, doppelt: true, felder: false }), false)
assert.equal(mimicEditHolds({ sitzt: true, bank: true, handWeg: true, doppelt: false, felder: true }), false)
assert.equal(mimicEditHolds({ sitzt: true, bank: true, handWeg: false, doppelt: false, felder: false }), false)
assert.equal(mimicEditHolds({ sitzt: false, bank: true, handWeg: true, doppelt: false, felder: false }), false)
const seat = mimicSeatCrop(
  {
    head: { x: 0.18, y: 0.22, w: 0.12, h: 0.14 },
    body: { x: 0.14, y: 0.34, w: 0.22, h: 0.48 },
  },
  [
    {
      head: { x: 0.62, y: 0.22, w: 0.12, h: 0.14 },
      body: { x: 0.55, y: 0.34, w: 0.22, h: 0.48 },
    },
  ],
)
assert.ok(seat.y < 0.22)
assert.ok(seat.y + seat.h > 0.34 + 0.48 * 0.5)
assert.ok(seat.x + seat.w > 0.55)
assert.ok(seat.x + seat.w < 0.55 + 0.22)
assert.ok(seat.x < 0.18)
assert.ok(seat.x >= 0 && seat.y >= 0 && seat.x + seat.w <= 1.001 && seat.y + seat.h <= 1.001)
const wide = cropToOutputFrame({ x: 0.42, y: 0.08, w: 0.12, h: 0.72 }, 1600, 900)
const pixelRatio = (wide.w * 1600) / (wide.h * 900)
assert.ok(Math.abs(pixelRatio - 16 / 9) < 0.03)
assert.ok(wide.x <= 0.42 && wide.x + wide.w >= 0.54)
assert.ok(wide.y <= 0.08 && wide.y + wide.h + 0.001 >= 0.8)
assert.ok(wide.w > 0.12)
assert.equal(
  livingPictureSrc({
    alive: true,
    url: 'open.png',
    pose: 'base',
    mouthOpen: false,
    mouthClosedUrl: 'zu.png',
  }),
  'zu.png',
)
assert.equal(
  livingPictureSrc({
    alive: true,
    url: 'open.png',
    pose: 'base',
    mouthOpen: true,
    mouthClosedUrl: 'zu.png',
  }),
  'open.png',
)
assert.equal(
  livingPictureSrc({
    alive: true,
    url: 'open.png',
    pose: 'blink',
    blinkUrl: 'eyes.png',
    mouthOpen: true,
    mouthClosedUrl: 'zu.png',
  }),
  'eyes.png',
)
assert.equal(
  livingPictureSrc({
    alive: true,
    url: 'weit.png',
    pose: 'base',
    mouthOpen: true,
    mouthUrl: 'mund.png',
  }),
  'mund.png',
)
const paintFile = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
assert.match(paintFile, /mimicSeatCrop/)
assert.match(paintFile, /cropToOutputFrame/)
assert.match(paintFile, /Kommt eine Person doppelt vor/)
assert.match(paintFile, /Sitzt die Person noch/)
assert.match(paintFile, /mimicFacePreface\(name\)/)
assert.match(paintFile, /livingClosedPrompt/)
assert.doesNotMatch(paintFile, /Do not copy the age/)

const parkLines = [
  { id: 'l0', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Sie sitzen auf der Bank.' },
  ...Array.from({ length: 7 }, (_, i) => ({
    id: `l${i + 1}`,
    speaker: i % 2 === 0 ? 'Ramo' : 'Schöme',
    kind: 'speech' as const,
    text: 'Hallo.',
  })),
]
const parkDialog = { sections: [{ id: 'park', title: 'Park', lines: parkLines }] }
const parkNah = (name: string, moved = false) => ({
  kind: 'nah' as const,
  name,
  x: 0.2,
  y: 0.1,
  w: 0.3,
  h: 0.4,
  ...(moved ? { moved: true } : {}),
})
const parkBoard = {
  panels: parkLines.map((line, index) => ({
    id: `p${index}`,
    sectionId: 'park',
    lineIds: [line.id],
    placements: [
      { name: 'Ramo', x: 0.3, y: 0.5, scale: 1 },
      { name: 'Schöme', x: 0.7, y: 0.5, scale: 1 },
    ],
    stageFrame:
      index === 0 ? { kind: 'totale' as const, x: 0, y: 0, w: 1, h: 1 } : parkNah(line.speaker, index === 5),
  })),
} as FilmStoryboard
const parkFix = conversationBenchFrames(parkDialog, parkBoard)
assert.equal(parkFix.find((item) => item.id === 'p3')?.frame.kind, 'halbnah')
assert.equal(parkFix.find((item) => item.id === 'p6')?.frame.kind, 'halbnah')
assert.equal(parkFix.some((item) => item.id === 'p1' || item.id === 'p2' || item.id === 'p5'), false)
const parked = {
  ...parkBoard,
  panels: parkBoard.panels.map((panel) => {
    const hit = parkFix.find((item) => item.id === panel.id)
    return hit ? { ...panel, stageFrame: hit.frame } : panel
  }),
}
assert.equal(conversationBenchFrames(parkDialog, parked).length, 0)
assert.match(readFileSync('lib/film-stage-scene.ts', 'utf8'), /conversationBenchFrames/)

const ui = readFileSync('src/story/FilmSceneBase.tsx', 'utf8')
assert.match(ui, /board\.mimic/)
assert.match(ui, /cast\.speakers\.length \* 3/)
assert.match(ui, /mimicNames\.flatMap/)
assert.match(ui, /board\.mimicLay/)
assert.match(ui, /cast\.facing && humans\.length === 2/)
assert.match(ui, /filmStageScenePeople/)
const api = readFileSync('api/[...slug].ts', 'utf8')
assert.match(api, /film-stage-mimic/)
const painter = readFileSync('lib/film-stage-beautify.ts', 'utf8')
assert.match(painter, /mimicSeatCrop/)
assert.match(painter, /mimicFacePreface/)
assert.match(painter, /mimicKeepsSeat/)
assert.match(painter, /paintOnce\(true\)/)
assert.match(painter, /boxesForMimic/)
assert.match(painter, /livingClosedPrompt/)
assert.doesNotMatch(painter, /Do not copy the age/)

console.log('check-film-mimic ok')
