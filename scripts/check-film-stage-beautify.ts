/**
 * Regeln für «Bild verschönern», ohne Gemini aufzurufen.
 * Aufruf: npx tsx scripts/check-film-stage-beautify.ts
 */
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { compositeStagePng, facesForNewBase } from '../lib/film-stage-beautify.ts'
import {
  STAGE_BEAUTIFY_BRIEF,
  STAGE_BEAUTIFY_ROOM_LINE,
  STAGE_BEAUTIFY_STAMM_LINE,
  STAGE_BEAUTIFY_STAGE_LINE,
  STAGE_BEAUTIFY_STYLE_LINE,
  objectNotesForPicture,
  omitAbsentPeople,
  characterSheetPreface,
  placeOrderLine,
  planBeautifyRefs,
  stageBeautifyParts,
  stageBeautifyPrompt,
  stageLayoutKey,
  thingsMentioned,
} from '../shared/film-stage-beautify.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (
  !STAGE_BEAUTIFY_BRIEF.includes(
    "Keep EXACTLY each person's position, size and facing direction. Arms, hands and posture may follow the action described for that person.",
  ) ||
  !STAGE_BEAUTIFY_BRIEF.includes('Keep each facial expression exactly as on the stage.')
) {
  fail('Grundauftrag: Platz bleibt, Arme dürfen der Handlung folgen, Mimik bleibt')
}

const prompt = stageBeautifyPrompt({
  styleSentence: 'watercolour and ink',
  roomDescription: omitAbsentPeople('Wohnzimmer mit Mama und Lena', ['Mama']),
  objectNotes: omitAbsentPeople('gedruckte Zeitung, Mama liest', ['Mama']),
  peopleNames: ['Lena', 'Ramo', 'Lena'],
})
if (/mama/i.test(prompt)) fail('Personen ausserhalb der Bühne werden genannt')
if (!prompt.includes('People in this picture, and nobody else: Lena, Ramo.')) {
  fail('nur die Leute auf dieser Bühne')
}
if (!prompt.includes('Drawing style: watercolour and ink')) fail('Stilsatz')
if (!prompt.includes('What the objects are: gedruckte Zeitung, liest')) fail('Dinge bleiben')
const withLooks = stageBeautifyPrompt({
  peopleNames: ['Lena', 'Ramo'],
  appearances: [
    { name: 'Lena', appearance: 'blaues Kleid' },
    { name: 'Mama', appearance: 'roter Hut' },
  ],
})
if (!withLooks.includes('Appearance of Lena: blaues Kleid')) fail('Aussehen in der Personenbeschreibung')
if (/mama/i.test(withLooks)) fail('Aussehen nur für Leute auf der Bühne')
const withAct = stageBeautifyPrompt({
  peopleNames: ['Lena'],
  actions: [
    { name: 'Lena', action: 'liest die Zeitung' },
    { name: 'Mama', action: 'kocht' },
  ],
})
if (!withAct.includes('Lena: liest die Zeitung') || /Mama|kocht/.test(withAct)) {
  fail('Handlung nur für Leute auf dieser Bühne')
}

const tooMany = planBeautifyRefs({
  roomUrl: 'https://example.com/room.png',
  people: [
    { url: 'https://example.com/a.png', name: 'Ramo' },
    { url: 'https://example.com/b.png', name: 'Schöme' },
    { url: 'https://example.com/c.png', name: 'Lena' },
  ],
  styleUrl: 'https://example.com/style.png',
})
if (tooMany.map((ref) => ref.kind).join(',') !== 'room,people,people,people,style') {
  fail('Raum, drei Bögen und der Stil passen in sechs Bilder')
}
const withCat = planBeautifyRefs({
  roomUrl: 'https://example.com/room.png',
  people: [
    { url: 'https://example.com/a.png', name: 'Leo' },
    { url: 'https://example.com/b.png', name: 'Oma' },
    { url: 'https://example.com/c.png', name: 'Minka', animal: true },
  ],
})
if (withCat.map((ref) => ref.url).join(',') !== 'https://example.com/room.png,https://example.com/a.png,https://example.com/b.png,https://example.com/c.png') {
  fail('der Bogen der Katze geht mit, auch wenn schon zwei Personen da sind')
}
const garden = planBeautifyRefs({
  roomUrl: 'https://example.com/room.png',
  people: [
    { url: 'https://example.com/a.png', name: 'Leo' },
    { url: 'https://example.com/b.png', name: 'Oma' },
    { url: 'https://example.com/c.png', name: 'Minka', animal: true },
  ],
  styleUrl: 'https://example.com/style.png',
})
if (garden.map((ref) => ref.kind).join(',') !== 'room,people,people,people,style') {
  fail('Garten: Ort, Leo, Oma, Minka und der Stil gehen mit')
}
if (garden.length + 1 > 6) fail('Garten bleibt bei sechs Bildern')
const crowded = planBeautifyRefs({
  roomUrl: 'https://example.com/room.png',
  people: [
    { url: 'https://example.com/h1.png', name: 'A' },
    { url: 'https://example.com/h2.png', name: 'B' },
    { url: 'https://example.com/h3.png', name: 'C' },
    { url: 'https://example.com/cat.png', name: 'Minka', animal: true },
    { url: 'https://example.com/bird.png', name: 'Piep', animal: true },
  ],
  styleUrl: 'https://example.com/style.png',
})
if (crowded.some((ref) => ref.kind === 'style')) fail('bei zu vielen Vorlagen fällt der Stil zuerst weg')
if (!crowded.some((ref) => ref.small)) fail('Tiere werden dann ein kleineres Bild')
if (crowded.length + 1 > 6) fail('auch viele Figuren bleiben bei sechs Bildern')
if (tooMany.length + 1 > 6) fail('mehr als 6 Vorlagen')

const two = planBeautifyRefs({
  roomUrl: 'https://example.com/room.png',
  people: [
    { url: 'https://example.com/a.png', name: 'Ramo', colorName: 'olive-green' },
    { url: 'https://example.com/b.png', name: 'Schöme', colorName: 'light-blue' },
  ],
  styleUrl: 'https://example.com/style.png',
})
if (two.map((ref) => ref.kind).join(',') !== 'room,people,people,style') fail('zwei Figuren und der Stil passen vor die Bühne')
if (two[0]?.preface !== STAGE_BEAUTIFY_ROOM_LINE) fail('Raum-Satz')
if (two[1]?.preface !== characterSheetPreface('Ramo', 'olive-green')) fail('der ganze Bogen ist die Vorlage')
if (!two[1]?.preface.includes('Ignore the layout of this sheet.')) fail('das Raster des Bogens zählt nicht')
if (!two[1]?.preface.includes('Ignore the background of the character sheet.')) {
  fail('der Bogen gilt nur für das Aussehen')
}
if (placeOrderLine('Im Park', 'Holzbank') !== 'Im Park, Holzbank') fail('der Auftrag nennt Ort und Gegenstand')

const withStyle = planBeautifyRefs({
  roomUrl: 'https://example.com/room.png',
  people: [{ url: 'https://example.com/a.png', name: 'Ramo' }],
  styleUrl: 'https://example.com/style.png',
})
if (withStyle.map((ref) => ref.kind).join(',') !== 'room,people,style') fail('eine Person lässt Platz für den Stil')

const stammRef = planBeautifyRefs({
  roomUrl: 'https://example.com/schoen.png',
  roomIsStamm: true,
  people: [],
})
if (stammRef[0]?.preface !== STAGE_BEAUTIFY_STAMM_LINE || stammRef[0]?.url !== 'https://example.com/schoen.png') {
  fail('das Stammbild gibt den Raum vor und kopiert keine Person')
}
if (stammRef[0]?.preface === STAGE_BEAUTIFY_ROOM_LINE) fail('das Stammbild ist nicht das leere Zimmer')

const styleOnly = planBeautifyRefs({ people: [], styleUrl: 'https://example.com/style.png' })
if (styleOnly[0]?.preface !== STAGE_BEAUTIFY_STYLE_LINE) fail('Stil-Satz')

const parts = stageBeautifyParts({
  prompt,
  refs: two.map((ref) => ({ preface: ref.preface, mimeType: 'image/png', data: 'aa' })),
  stage: { mimeType: 'image/png', data: 'bb' },
})
if (parts.filter((part) => part.inlineData).length !== 5) fail('Raum, zwei Figuren, der Stil und die Bühne sind 5 Bilder')
const many = stageBeautifyParts({
  prompt,
  refs: Array.from({ length: 8 }, (_, index) => ({ preface: `r${index}`, mimeType: 'image/png', data: 'aa' })),
  stage: { mimeType: 'image/png', data: 'bb' },
})
if (many.filter((part) => part.inlineData).length !== 6) fail('mehr als sechs Bilder werden gekürzt, nicht abgebrochen')
const stageText = parts[parts.length - 2]?.text
const stageImage = parts[parts.length - 1]?.inlineData?.data
if (stageText !== STAGE_BEAUTIFY_STAGE_LINE || stageImage !== 'bb') fail('die Bühne ist das letzte Bild')
if (parts[0]?.text !== prompt) fail('der Auftrag steht vor den Vorlagen')

const same = { name: 'Lena', poseId: 'sit', x: 40, y: 80, scale: 1, flip: false, imageUrl: 'https://example.com/a.png' }
const keyA = stageLayoutKey({ backgroundUrl: 'https://example.com/room.png', placements: [same] })
const keyB = stageLayoutKey({
  backgroundUrl: 'https://example.com/room.png',
  placements: [{ ...same, x: 55 }],
})
if (keyA === keyB) fail('verschobene Figur muss als andere Bühne gelten')
if (stageLayoutKey({ backgroundUrl: 'https://example.com/room.png', placements: [same] }) !== keyA) {
  fail('dieselbe Lage bleibt dieselbe')
}
if (stageLayoutKey({ backgroundUrl: 'https://example.com/room.png', placements: [same], things: '  ' }) !== keyA) {
  fail('leere Dinge ändern die Lage nicht')
}
if (stageLayoutKey({ backgroundUrl: 'https://example.com/room.png', placements: [same], things: 'Zeitung' }) === keyA) {
  fail('eingetragene Dinge ändern die Lage')
}
if (stageLayoutKey({ backgroundUrl: 'https://example.com/room.png', placements: [same], splitY: 0 }) !== keyA) {
  fail('ohne Kante bleibt die alte Lage')
}
if (stageLayoutKey({ backgroundUrl: 'https://example.com/room.png', placements: [same], splitY: 62 }) === keyA) {
  fail('eine gesetzte Kante ändert die Lage')
}
if (thingsMentioned(['Zeitung', 'Kanne'], 'Papa liest die Zeitung.') !== 'Zeitung') {
  fail('nur der Gegenstand, der in der Zeile steht')
}
if (objectNotesForPicture({ typed: 'Gitarre', propNames: ['Zeitung'], lineText: 'Zeitung' }) !== 'Gitarre') {
  fail('ein eingetragener Text gilt')
}
if (objectNotesForPicture({ propNames: ['Zeitung', 'Kanne'], lineText: 'die Zeitung' }) !== 'Zeitung') {
  fail('ohne Eintrag gelten die genannten Gegenstände')
}
const parkLine = 'An einem ruhigen Nachmittag im Park treffen sich Ramo und Schöme auf einer Holzbank.'
if (objectNotesForPicture({ propNames: ['Zeitung', 'Gitarre'], lineText: parkLine }) !== '') {
  fail('die Parkzeile hat keine Zeitung und keine Gitarre')
}
if (
  objectNotesForPicture({ typed: 'Zeitung, Gitarre', propNames: ['Zeitung', 'Gitarre'], lineText: parkLine }) !==
  ''
) {
  fail('der Beispieltext ist kein Gegenstand')
}

const beautifySrc = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
const beautifyFn = beautifySrc.slice(beautifySrc.indexOf('export async function beautifyFilmStage'))
if (beautifyFn.indexOf('paintGeminiParts') < 0 || beautifyFn.indexOf('savePanelPatch') < beautifyFn.indexOf('paintGeminiParts')) {
  fail('nach dem Malen das Board frisch laden')
}
if (!beautifyFn.includes('stageBeautifyPendingUrl: previewUrl')) fail('gespeichert wird der Vorschlag dieses Bildes')
if (!beautifyFn.includes('STAGE_PLACE_MISSING') || beautifyFn.indexOf('STAGE_PLACE_MISSING') > beautifyFn.indexOf('paintGeminiParts')) {
  fail('ohne gezeichneten Ort wird nicht gemalt')
}
const placeSrc = readFileSync(new URL('../shared/film-stage-places.ts', import.meta.url), 'utf8')
if (!placeSrc.includes('Für dieses Bild ist kein Ort gezeichnet.')) fail('die Meldung fehlt')
if (!beautifySrc.includes('placeOrderLine') || !beautifyFn.includes('place.label')) {
  fail('der Ortsname aus dem Plan geht in den Auftrag')
}
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const beautifyRoute = api.slice(
  api.indexOf("route === 'film-stage-beautify'"),
  api.indexOf("route === 'film-stage-beautify-accept'"),
)
if (beautifyRoute.indexOf('assertStagePlaceDrawn') < 0 || beautifyRoute.indexOf('assertStagePlaceDrawn') > beautifyRoute.indexOf('gateAi')) {
  fail('ohne Ort wird kein KI-Punkt verbraucht')
}
if (!beautifySrc.includes('stageBeautifyLayout: stageLayoutKey')) fail('Übernehmen merkt sich die Lage')
if (!beautifySrc.includes('objectNotesForPicture')) fail('Dinge kommen aus diesem Bild')

const page = readFileSync(new URL('../src/story/FilmStageBeautify.tsx', import.meta.url), 'utf8')
for (const [label, key] of [
  ['Bild verschönern', 'board.beautify'],
  ['Übernehmen', 'board.take'],
  ['Nochmals', 'board.again'],
  ['Bühne behalten', 'board.beautifyKeep'],
  ['Bühne geändert – nochmals verschönern?', 'board.beautifyMoved'],
] as const) {
  if (!page.includes(label) && !page.includes(key)) fail(`Knopf fehlt: ${label}`)
}
if (page.includes('filmJudge') || page.includes('reviewScene')) fail('keine Prüfung des Ergebnisses')

const lib = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (lib.includes('judgeFilm') || lib.includes('regieCheck')) fail('der Server prüft das Bild nicht')

const dot = await sharp({
  create: { width: 8, height: 8, channels: 3, background: { r: 200, g: 40, b: 40 } },
}).png().toBuffer()
const out = await compositeStagePng([
  { buffer: dot, x: -4, y: 12, width: 40, height: 80, z: 2, flip: true },
  { buffer: dot, x: 0, y: 0, width: 960, height: 540, z: 0 },
])
const meta = await sharp(out).metadata()
if (meta.width !== 960 || meta.height !== 540) fail('Bühne ist 960 mal 540')

{
  const fresh = facesForNewBase({ stageSceneBaseUrl: 'alt.png' }, 'neu.png')
  if (fresh.stageMimicShots?.length !== 0 || fresh.stageBenchMouths?.length !== 0) fail('Neues Grundbild löscht alte Mimik')
  if (Object.keys(facesForNewBase({ stageSceneBaseUrl: 'neu.png' }, 'neu.png')).length) fail('Gleiches Grundbild behält Mimik')
}

console.log('OK stage-beautify')
