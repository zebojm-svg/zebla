/**
 * Eine Szene, ein Grundbild, Ausschnitte. Ohne Gemini.
 * Aufruf: npx tsx scripts/check-film-stage-scene.ts
 */
import { readFileSync } from 'node:fs'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import {
  SHOULDER_BASE_PREFACE,
  SHOULDER_ONE_BENCH,
  SHOULDER_REVERSE_PREFACE,
  SHOULDER_SAME_BENCH,
  SHOULDER_SAME_SEAT,
  SHOULDER_SIDE_BY_SIDE_Y,
  leadWithFix,
  planShoulderRefs,
  shoulderHeadsSideBySide,
  shoulderParts,
  shoulderPrompt,
} from '../shared/film-stage-beautify.ts'
import {
  fitFrame,
  frameForPanel,
  boxFromBox2d,
  boxesForMimic,
  boxesForShoulder,
  cropAroundBodies,
  cropAroundHead,
  cropAroundThing,
  frameRect,
  frameViewPercents,
  isAnimalFigure,
  parsePersonBoxes,
  personAnswerNote,
  placeSheetGuests,
  listedThingNames,
  matchAskedThing,
  parseThingBoxes,
  sceneBaseUrl,
  sceneMaster,
  sheetGuestsForScene,
  sharedPlacements,
  shoulderPictureUrl,
  shoulderViews,
  stageSceneGroups,
  watchBase,
  frameForAbsentSpeaker,
  suggestFramesForScene,
  storyThingWords,
  suggestedStageFrame,
  thingsNamedIn,
  watchPicture,
  watchFrame,
  writeShoulderShot,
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
if (moved[1]?.action) fail('eine neue Person übernimmt nicht die Handlung einer anderen')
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

const head = { x: 0.62, y: 0.18, w: 0.08, h: 0.1 }
const nahBox = cropAroundHead(head)
if (nahBox.w !== nahBox.h) fail('Nah hat das Seitenverhältnis des Grundbilds')
if (nahBox.y > head.y) fail('der Kopf wird oben nicht abgeschnitten')
if (head.y + head.h > nahBox.y + nahBox.h / 3 + 0.001) fail('der Kopf liegt im oberen Drittel')
if (nahBox.x > head.x || nahBox.x + nahBox.w < head.x + head.w) fail('der Kopf bleibt ganz im Ausschnitt')
const bodies = cropAroundBodies([
  { x: 0.1, y: 0.2, w: 0.2, h: 0.6 },
  { x: 0.62, y: 0.18, w: 0.18, h: 0.62 },
])
if (bodies.x > 0.1 || bodies.y > 0.18 || bodies.x + bodies.w < 0.8 || bodies.y + bodies.h < 0.8) {
  fail('halbnah zeigt beide Körper mit Rand')
}
const parsed = parsePersonBoxes(
  {
    personen: [
      { name: 'Ramo', kopf: [180, 620, 280, 700], koerper: [180, 560, 800, 760] },
      { name: 'Niemand', kopf: [0, 0, 100, 100], koerper: [0, 0, 400, 400] },
    ],
  },
  ['Ramo', 'Schöme'],
)
if (parsed.length !== 1 || parsed[0]?.name !== 'Ramo') fail('nur genannte Personen, unbekannte fallen weg')
const fromBody = parsePersonBoxes(
  { personen: [{ name: 'Keller', körper: [80, 40, 900, 280] }] },
  ['Frau Keller', 'Sami'],
)
if (fromBody.length !== 1 || fromBody[0]?.name !== 'Frau Keller' || !(fromBody[0]?.head.h > 0)) {
  fail('Körper ohne eigenes Kopf-Feld zählt, Keller meint Frau Keller')
}
const fromBox = parsePersonBoxes(
  { people: [{ name: 'Sami', box_2d: [100, 400, 800, 700] }] },
  ['Sami', 'Frau Keller'],
)
if (fromBox.length !== 1 || fromBox[0]?.name !== 'Sami') fail('eine Box ohne Kopf und Körper zählt')
if (!personAnswerNote({ fehler: 'leer' }).includes('keine Personen')) {
  fail('eine leere Antwort nennt den Grund')
}
const bothBodies = [
  { name: 'Sami', head: { x: 0.2, y: 0.1, w: 0.1, h: 0.1 }, body: { x: 0.15, y: 0.1, w: 0.2, h: 0.7 } },
  { name: 'Frau Keller', head: { x: 0.6, y: 0.1, w: 0.1, h: 0.1 }, body: { x: 0.55, y: 0.1, w: 0.25, h: 0.75 } },
]
const onlySami = frameRect('halbnah', undefined, board.panels[1]!, [], bothBodies, [], ['Sami'])
const bothCrop = frameRect('halbnah', undefined, board.panels[1]!, [], bothBodies)
if (!(onlySami.x + onlySami.w < bothCrop.x + bothCrop.w - 0.05)) {
  fail('halbnah mit nur Sami im Plan schneidet Frau Keller nicht mit')
}
const before = suggestFramesForScene({
  panels: [
    { id: 's1', isFirst: true, beforeArrival: true, lineKind: 'narrator', people: ['Sami'] },
    { id: 's3', isFirst: false, beforeArrival: true, lineKind: 'narrator', people: ['Sami'] },
    { id: 's4', isFirst: false, lineKind: 'narrator', people: ['Sami', 'Frau Keller'] },
  ],
  shoulderFaces: [],
})
if (before.get('s1')?.kind !== 'nah' || before.get('s1')?.name !== 'Sami') fail('vor dem Ankommen ist Bild 1 Nah auf Sami')
if (before.get('s3')?.kind !== 'nah' || before.get('s3')?.name !== 'Sami') fail('vor dem Ankommen bleibt es Nah auf Sami')
if (!boxFromBox2d([0, 0, 1000, 1000])) fail('eine volle Box bleibt')
const fromBoxes = frameRect('nah', 'Ramo', board.panels[1]!, [], parsed)
if (fromBoxes.y > (parsed[0]?.head.y ?? 1)) fail('Nah mit Markierung beginnt nicht unter dem Kopf')
const lowHead = cropAroundHead({ x: 0.4, y: 0.8, w: 0.1, h: 0.08 }, { minSize: 0.36, air: 0 })
if (lowHead.y + 0.001 < 0.8) fail('ohne Markierung geht der Ausschnitt nicht über den Kopf hinaus')
const held = frameForPanel(dialog, board, {
  ...board.panels[1]!,
  stageFrame: { kind: 'nah', name: 'Ramo', x: 0.2, y: 0.2, w: 0.4, h: 0.4, moved: true },
})
if (!held.moved || held.x !== 0.2) fail('ein von Hand verschobener Ausschnitt bleibt')

const view = frameViewPercents({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
if (view.left !== -50 || view.width !== 200) fail('der Ausschnitt wird zum Bildausschnitt')
const fitted = fitFrame(0.5, 0.5, 2)
if (fitted.w !== 1 || fitted.x !== 0) fail('ein Ausschnitt bleibt im Bild')

const beautify = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!beautify.includes("sceneBase ? '4K' : undefined")) fail('das Grundbild nimmt die höchste Auflösung')
if (!beautify.includes("paintGeminiParts(parts, '4K')")) fail('die Schulter-Bilder nehmen dieselbe Auflösung wie das Grundbild')
const finder = readFileSync(new URL('../lib/film-stage-scene.ts', import.meta.url), 'utf8')
if (finder.includes('paintGemini') || !finder.includes('chatJsonWithImages')) {
  fail('Personen finden ist ein Text-Aufruf, kein neues Bild')
}
if (!finder.includes('stagePeopleBoxes') || !finder.includes('stageThingBoxes')) {
  fail('die Markierung von Personen und Dingen liegt am ersten Bild der Szene')
}
if (finder.split('await chatJsonWithImages').length - 1 !== 1) fail('Personen und Dinge sind ein Aufruf')
if (!finder.includes('sceneAskedThings')) fail('Handlung und Erzähler liefern die Dinge, Tiere eingeschlossen')
const findFn = finder.split('export async function findStageScenePeople')[1]?.split('export async function')[0] ?? ''
if ((findFn.match(/await loadBoard\(/g) ?? []).length < 2) {
  fail('speichern liest die Bühne noch einmal, damit ein anderer Klick nicht überschrieben wird')
}
if (!findFn.includes('attempt < 2') || !findFn.includes('console.error') || !findFn.includes('personAnswerNote')) {
  fail('eine leere Personen-Antwort wird geloggt und einmal wiederholt')
}
const route = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const peopleRoute = route.slice(route.indexOf("route === 'film-stage-scene-people'"), route.indexOf("route === 'film-stage-beautify-accept'"))
if (peopleRoute.indexOf('assertScenePeopleReady') < 0 || peopleRoute.indexOf('assertScenePeopleReady') > peopleRoute.indexOf('gateAi')) {
  fail('ohne Grundbild wird kein KI-Punkt verbraucht')
}
const pageSrc = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
const mehrAt = pageSrc.includes('<summary>Mehr</summary>')
  ? pageSrc.indexOf('<summary>Mehr</summary>')
  : pageSrc.indexOf("t('board.more')")
const experimentAt = pageSrc.includes('Experimentell')
  ? pageSrc.indexOf('Experimentell')
  : pageSrc.indexOf('board.experimental')
const mehr = pageSrc.slice(mehrAt, experimentAt)
if (!mehr.includes('FilmScenePeopleButton') || mehr.indexOf('FilmScenePeopleButton') > mehr.indexOf('<FilmStageBeautify')) {
  fail('der Knopf steht unter Mehr')
}
if (!mehr.slice(0, mehr.indexOf('FilmScenePeopleButton')).includes('sceneMaster')) {
  fail('Personen und Dinge gibt es einmal pro Szene')
}
const buttonSrc = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
if (!buttonSrc.includes('peopleFindBusy')) fail('ein laufender Aufruf sperrt die anderen Knöpfe')
const layout = readFileSync(new URL('../lib/film-stage-scene.ts', import.meta.url), 'utf8')
if (!layout.includes('panel.stageLayoutOwn')) fail('ein eigenes Bild wird nicht von der Szene überschrieben')
if (layout.includes('paintGemini') || layout.includes('gateAi')) fail('Lage und Ausschnitt brauchen keine KI')

const arrange = readFileSync(new URL('../src/story/FilmStillArrange.tsx', import.meta.url), 'utf8')
for (const label of ['Ganze Szene', 'Nur dieses Bild']) {
  if (!arrange.includes(label)) fail(`Frage fehlt: ${label}`)
}
const baseUi = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
const messagesDe = readFileSync(new URL('../src/i18n/messages.ts', import.meta.url), 'utf8')
for (const [key, label] of [
  ['board.shotWide', 'Totale'],
  ['board.shotBoth', 'Beide halbnah'],
  ['board.base', 'Grundbild dieser Szene'],
  ['board.shotCloseOf', 'Nah:'],
  ['board.findPeople', 'Personen und Dinge im Grundbild neu finden'],
  ['board.shoulderPaint', 'Blickwinkel über die Schulter malen (2 KI-Bilder)'],
  ['board.shoulderOne', 'malen (1 KI-Bild)'],
  ['board.remove', 'Entfernen'],
  ['board.shotShoulderOf', 'Über die Schulter:'],
  ['board.notYet', 'noch nicht gemalt'],
  ['board.take', 'Übernehmen'],
  ['board.again', 'Nochmals'],
  ['board.drop', 'Verwerfen'],
] as const) {
  if (!baseUi.includes(key)) fail(`Einstellung fehlt: ${label}`)
  if (!messagesDe.includes(label)) fail(`deutscher Text fehlt: ${label}`)
}
if (!baseUi.includes('humans.length === 2') || !baseUi.includes('isAnimalFigure')) {
  fail('der Schulter-Knopf gilt nur bei zwei Personen, eine Katze zählt nicht')
}
if (!baseUi.includes('planPeople.length > 1')) fail('Beide halbnah nur, wenn der Plan beide für dieses Bild nennt')
if (!baseUi.includes('saveFrame(fresh)')) fail('Wechsel der Einstellung verwirft den alten Rahmen')
const page = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
if ((!page.includes('>Mehr<') && !page.includes('board.more')) || !page.includes('FilmStageBeautify')) {
  fail('Bild verschönern bleibt unter Mehr')
}
if (!page.includes('watchPicture(dialog, board, panel)') || !page.includes('frameViewPercents(shot.frame)')) {
  fail('die kleine Reihe zeigt dasselbe Bild wie Abspielen')
}
const play = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const windowCss = css.slice(css.indexOf('.film-shot-window img'), css.indexOf('.film-shot-window img') + 280)
if (!windowCss.includes('object-fit: fill')) fail('der Ausschnitt in der Reihe zeigt den Bildausschnitt, nicht das ganze Bild')
if (!play.includes('SceneZoom') || !play.includes('key={url}') || !play.includes('watchPicture') || !css.includes('transition: left 1.1s ease')) {
  fail('Abspielen zoomt im selben Bild und schneidet, wenn das Bild wechselt')
}
const plan = readFileSync(new URL('../docs/ZEBLA_PLAN.md', import.meta.url), 'utf8')
if (!plan.includes('Pro Szene eine Bühne und ein Grundbild. Bilder sind Ausschnitte daraus. Neue KI-Bilder nur für neue Szenen oder Ausnahmen.')) {
  fail('der Plan nennt die Regel')
}
if (!plan.includes('Nah folgt dem Kopf im Grundbild.')) fail('der Plan nennt die Köpfe')
if (!plan.includes('Pro Szene höchstens 3 KI-Bilder: Grundbild + 2 Schulter-Blicke. Alles andere sind Ausschnitte.')) {
  fail('der Plan nennt die drei Bilder')
}
const shoulderRoute = route.slice(
  route.indexOf("route === 'film-stage-shoulder'"),
  route.indexOf("route === 'film-stage-shoulder-accept'"),
)
if (shoulderRoute.indexOf('assertShoulderReady') < 0 || shoulderRoute.indexOf('assertShoulderReady') > shoulderRoute.indexOf('gateAi')) {
  fail('ohne Grundbild wird für den Schulter-Blick kein KI-Punkt verbraucht')
}

const headBox = (name: string, x: number) => ({
  name,
  head: { x, y: 0.2, w: 0.1, h: 0.12 },
  body: { x, y: 0.2, w: 0.2, h: 0.6 },
})
const pair = shoulderViews([headBox('Schöme', 0.15), headBox('Ramo', 0.62)])
if (pair.length !== 2) fail('zwei Personen ergeben zwei Blickwinkel')
if (pair[0]?.foregroundName !== 'Schöme' || pair[0]?.faceName !== 'Ramo' || !pair[0]?.foregroundOnLeft) {
  fail('hinter der linken Person sieht man das Gesicht der rechten')
}
if (pair[1]?.foregroundName !== 'Ramo' || pair[1]?.faceName !== 'Schöme' || pair[1]?.foregroundOnLeft) {
  fail('der zweite Blickwinkel ist umgekehrt')
}
if (shoulderViews([headBox('Ramo', 0.2)]).length !== 0) fail('eine Person ergibt keinen Schulter-Blick')

const prompt = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Im Park, Holzbank',
  foregroundOnLeft: true,
})
for (const bit of [
  'Over-the-shoulder shot',
  'eye level',
  '180-degree rule',
  SHOULDER_BASE_PREFACE,
  'the same bench',
  'the same park',
  'Im Park, Holzbank',
  'The background is now the side that was behind the camera in the wide picture.',
  'behind Schöme',
  "Ramo's face",
]) {
  if (!prompt.includes(bit)) fail(`Auftrag fehlt: ${bit}`)
}
const seated = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Im Park, Holzbank',
  foregroundOnLeft: true,
  facePose: 'sitzt',
  foregroundPose: 'sitzt',
})
if (seated.includes('ALONG the bench')) fail('ohne gleiche Höhe schaut die Kamera nicht die Bank entlang')
if (!seated.includes('Same bench as in the wide picture. Do not add a second bench.')) {
  fail('ohne gleiche Höhe bleibt es dieselbe Bank')
}
if (!seated.includes('The background is now the side that was behind the camera in the wide picture.')) {
  fail('ohne gleiche Höhe bleibt der Blick von der anderen Seite')
}
const beside = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Im Park, Holzbank',
  foregroundOnLeft: true,
  facePose: 'sitzt',
  foregroundPose: 'sitzt',
  sideBySide: true,
})
const along =
  "In the wide picture both sit side by side on one bench, facing the viewer, turned slightly toward each other. Now the camera stands at the left end of the same bench, just behind Schöme's shoulder, and looks ALONG the bench toward Ramo, who sits on the same bench a little further away, turned toward Schöme. The bench runs diagonally from the foreground to Ramo. The background is what lies to the right of the wide picture, beyond Ramo; keep the same trees, path and light. Same bench: same wood, slats, armrests and colour as in the wide picture."
if (!beside.includes(SHOULDER_SAME_BENCH)) fail('nebeneinander bleiben beide auf derselben Bank')
if (!beside.includes(along)) fail('nebeneinander auf der Bank schaut die Kamera die Bank entlang')
if (beside.includes('The background is now the side that was behind the camera in the wide picture.')) {
  fail('nebeneinander gilt nicht der Blick von der anderen Seite')
}
if (beside.includes('looks towards the other')) fail('nebeneinander schauen sie nicht quer über den Tisch')
const besideRight = shoulderPrompt({
  faceName: 'Schöme',
  foregroundName: 'Ramo',
  placeLabel: 'Im Park, Holzbank',
  foregroundOnLeft: false,
  facePose: 'sitzt',
  foregroundPose: 'sitzt',
  sideBySide: true,
})
if (!besideRight.includes("at the right end of the same bench, just behind Ramo's shoulder")) {
  fail('von rechts schaut die Kamera vom rechten Ende der Bank')
}
if (!besideRight.includes('what lies to the left of the wide picture, beyond Schöme')) {
  fail('der Hintergrund liegt hinter der Person am anderen Ende')
}
const opposite = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Küche',
  sceneText: 'Sie sitzen sich gegenüber',
  foregroundOnLeft: true,
  facePose: 'sitzt',
  foregroundPose: 'sitzt',
  sideBySide: false,
})
if (!opposite.includes('The background is now the side that was behind the camera in the wide picture.')) {
  fail('gegenübersitzen behält den Blick von der anderen Seite')
}
if (opposite.includes('ALONG the bench')) fail('am Tisch schaut die Kamera nicht die Bank entlang')
const headAt = (y: number) => ({ head: { y, h: 0.1 } })
if (!shoulderHeadsSideBySide([headAt(0.2), headAt(0.2 + SHOULDER_SIDE_BY_SIDE_Y)])) {
  fail('Köpfe auf gleicher Höhe sitzen nebeneinander')
}
if (shoulderHeadsSideBySide([headAt(0.15), headAt(0.15 + SHOULDER_SIDE_BY_SIDE_Y + 0.02)])) {
  fail('ein Kopf deutlich höher sitzt gegenüber')
}
const atTable = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Küche',
  foregroundOnLeft: true,
  facePose: 'sitzt',
  foregroundPose: 'sitzt',
  sideBySide: true,
})
if (!atTable.includes(SHOULDER_SAME_SEAT) || !atTable.startsWith(SHOULDER_ONE_BENCH)) {
  fail('ohne Bank-Wort bleibt der Sitz, und die eine Bank steht trotzdem zuerst')
}
const planBench = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Küche',
  sceneText: 'Sie sitzen auf der Bank',
  foregroundOnLeft: true,
  facePose: 'sitzt',
  foregroundPose: 'sitzt',
  sideBySide: true,
})
if (!planBench.includes(SHOULDER_SAME_BENCH)) fail('nennt der Plan eine Bank, bleibt es eine Bank')
if (!planBench.includes('ALONG the bench')) fail('nennt der Plan eine Bank und sie sitzen nebeneinander, geht der Blick die Bank entlang')
if (!seated.includes('Ramo sits (sitzt).') || !seated.includes('Schöme sits (sitzt).')) {
  fail('der Auftrag nennt die Pose beider Personen')
}
const standing = shoulderPrompt({
  faceName: 'Ramo',
  foregroundName: 'Schöme',
  placeLabel: 'Küche',
  foregroundOnLeft: false,
  facePose: 'steht',
  foregroundPose: 'sitzt',
})
if (standing.includes('SAME bench')) fail('eine stehende Person bekommt keine gemeinsame Bank')
if (!standing.includes('Ramo stands (steht).') || !standing.includes('Schöme sits (sitzt).')) {
  fail('gemischte Posen stehen im Auftrag')
}
if (!beautify.includes('foregroundPose')) fail('der Schulter-Auftrag nimmt die Pose aus dem Plan')
const refs = planShoulderRefs({
  baseUrl: 'https://example.com/grund.png',
  faceName: 'Ramo',
  faceUrl: 'https://example.com/ramo.png',
  foregroundName: 'Schöme',
  foregroundUrl: 'https://example.com/schoeme.png',
})
if (refs.length !== 3 || refs.length > 4) fail('höchstens vier Vorlagen, hier drei')
if (
  refs[0]?.role !== 'base' ||
  !refs[0]?.preface.startsWith(SHOULDER_ONE_BENCH) ||
  !refs[0]?.preface.includes(SHOULDER_BASE_PREFACE)
) {
  fail('das Grundbild ist die erste Vorlage und nennt die eine Bank')
}
if (leadWithFix('', 'Rest') !== 'Rest') fail('ohne Satz bleibt der Auftrag')
if (!leadWithFix('Sie sitzen gegenüber.', 'Rest').startsWith('Most important: Sie sitzen gegenüber.')) {
  fail('der Satz des Menschen steht ganz vorne')
}
if (refs[1]?.role !== 'face' || !refs[1]?.preface.includes('ONLY the look of this person')) {
  fail('der Bogen gilt nur für das Aussehen der Person, deren Gesicht man sieht')
}
if (refs[2]?.role !== 'foreground' || !refs[2]?.preface.includes('Ignore the layout of this sheet')) {
  fail('der Bogen im Vordergrund zählt nur als Aussehen')
}
const withReverse = planShoulderRefs({
  baseUrl: 'https://example.com/grund.png',
  faceName: 'Ramo',
  faceUrl: 'https://example.com/ramo.png',
  foregroundName: 'Schöme',
  foregroundUrl: 'https://example.com/schoeme.png',
  reverseUrl: 'https://example.com/andere.png',
})
if (withReverse.length !== 4 || withReverse[3]?.role !== 'reverse' || withReverse[3]?.preface !== SHOULDER_REVERSE_PREFACE) {
  fail('die übernommene andere Seite ist die vierte Vorlage')
}
if (!beautify.includes('reverseUrl') || !beautify.includes('sideBySide')) {
  fail('der Schulter-Auftrag kennt die Lage und die andere Seite')
}
const parts = shoulderParts({
  prompt,
  images: refs.map((ref) => ({ preface: ref.preface, mimeType: 'image/png', data: 'aa' })),
})
if (parts.filter((part) => part.inlineData).length !== 3) fail('der Auftrag schickt die drei Bilder')
let tooMany = false
try {
  shoulderParts({ prompt, images: [1, 2, 3, 4, 5].map(() => ({ preface: 'x', mimeType: 'image/png', data: 'aa' })) })
} catch {
  tooMany = true
}
if (!tooMany) fail('mehr als vier Vorlagen werden abgelehnt')

const kept = writeShoulderShot(
  [{ faceName: 'Ramo', foregroundName: 'Schöme', url: 'https://example.com/alt.png' }],
  { faceName: 'Ramo', foregroundName: 'Schöme', pendingUrl: 'https://example.com/neu.png' },
  'pending',
)
if (kept[0]?.url !== 'https://example.com/alt.png' || kept[0]?.pendingUrl !== 'https://example.com/neu.png') {
  fail('ein neuer Vorschlag löscht das übernommene Bild nicht')
}
const taken = writeShoulderShot(kept, { faceName: 'Ramo', foregroundName: 'Schöme' }, 'accept')
if (taken[0]?.url !== 'https://example.com/neu.png' || taken[0]?.pendingUrl) fail('Übernehmen macht den Vorschlag zum Bild')
const dropped = writeShoulderShot(
  [{ faceName: 'Ramo', foregroundName: 'Schöme', url: 'https://example.com/alt.png', pendingUrl: 'https://example.com/neu.png' }],
  { faceName: 'Ramo', foregroundName: 'Schöme' },
  'discard',
)
if (dropped[0]?.pendingUrl || dropped[0]?.url !== 'https://example.com/alt.png') fail('Verwerfen lässt das übernommene Bild')
const removed = writeShoulderShot(
  [
    { faceName: 'Ramo', foregroundName: 'Schöme', url: 'https://example.com/alt.png' },
    { faceName: 'Schöme', foregroundName: 'Ramo', url: 'https://example.com/schoeme.png' },
  ],
  { faceName: 'Ramo', foregroundName: 'Schöme' },
  'remove',
)
if (removed.length !== 1 || removed[0]?.faceName !== 'Schöme') fail('Entfernen nimmt nur dieses Schulter-Bild weg')

const talkDialog = {
  sections: [
    {
      id: 'park',
      title: 'Im Park',
      lines: [
        { id: 'n1', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Sie sitzen sich gegenüber.', nativeText: 'Sie sitzen sich gegenüber.' },
        { id: 's1', speaker: 'Schöme', kind: 'speech' as const, text: 'Hallo.', nativeText: 'Hallo.' },
        { id: 's2', speaker: 'Ramo', kind: 'speech' as const, text: 'Hallo.', nativeText: 'Hallo.' },
        { id: 'n2', speaker: 'Erzähler', kind: 'narrator' as const, text: 'Der Wind.', nativeText: 'Der Wind.' },
        { id: 's3', speaker: 'Schöme', kind: 'speech' as const, text: 'Noch.', nativeText: 'Noch.' },
        { id: 's4', speaker: 'Schöme', kind: 'speech' as const, text: 'Weiter.', nativeText: 'Weiter.' },
      ],
    },
  ],
  stagePlaces: [{ key: 'sec:park', label: 'Im Park' }],
}
const talkBoard: FilmStoryboard = {
  version: 1,
  source: 'rules',
  scenes: [],
  updatedAt: '',
  panels: ['n1', 's1', 's2', 'n2', 's3', 's4'].map((lineId, index) =>
    panel(`t${index + 1}`, 'sec:park', lineId, 18),
  ),
}
const hints = suggestFramesForScene({
  panels: [
    { id: '1', isFirst: true, lineKind: 'narrator', speaker: 'Erzähler', people: ['Ramo', 'Schöme'] },
    { id: '2', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people: ['Ramo', 'Schöme'] },
    { id: '3', isFirst: false, lineKind: 'speech', speaker: 'Ramo', people: ['Ramo', 'Schöme'] },
    { id: '4', isFirst: false, lineKind: 'narrator', speaker: 'Erzähler', people: ['Ramo', 'Schöme'] },
    { id: '5', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people: ['Ramo', 'Schöme'] },
    { id: '6', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people: ['Ramo', 'Schöme'] },
    { id: '7', isFirst: false, lineKind: 'action', speaker: '', people: ['Ramo', 'Schöme'] },
  ],
  shoulderFaces: ['Schöme', 'Ramo'],
})
if (hints.get('1')?.kind !== 'totale' || hints.get('4')?.kind !== 'totale') {
  fail('erste Zeile und Erzähler bleiben Totale')
}
if (hints.get('7')?.kind !== 'halbnah') fail('eine Handlung ohne Ding und ohne Person wird halbnah')
if (hints.get('2')?.kind !== 'schulter' || hints.get('2')?.name !== 'Schöme') fail('Schöme spricht zuerst über die Schulter')
if (hints.get('3')?.kind !== 'schulter' || hints.get('3')?.name !== 'Ramo') fail('Ramo spricht zuerst auch über die Schulter')
if (hints.get('5')?.kind !== 'nah' || hints.get('5')?.name !== 'Schöme') fail('Schöme ist beim nächsten Mal Nah')
if (hints.get('6')?.kind !== 'schulter' || hints.get('6')?.name !== 'Schöme') fail('Schöme ist beim übernächsten Mal wieder Schulter')
const without = suggestFramesForScene({
  panels: [{ id: '2', isFirst: false, lineKind: 'speech', speaker: 'Schöme', people: ['Schöme'] }],
  shoulderFaces: [],
})
if (without.get('2')?.kind !== 'nah') fail('ohne Schulter-Bild bleibt die Sprechzeile Nah')

talkBoard.panels[0]!.stageSceneBaseUrl = 'https://example.com/grund.png'
talkBoard.panels[0]!.stagePeopleBoxes = [headBox('Schöme', 0.15), headBox('Ramo', 0.62)]
talkBoard.panels[0]!.stageShoulderShots = [
  { faceName: 'Schöme', foregroundName: 'Ramo', url: 'https://example.com/schoeme-schulter.png' },
  { faceName: 'Ramo', foregroundName: 'Schöme', url: 'https://example.com/ramo-schulter.png' },
]
const firstTalk = frameForPanel(talkDialog, talkBoard, talkBoard.panels[0]!)
if (firstTalk.kind !== 'totale') fail('mit Schulter-Bildern bleibt die erste Zeile Totale')
const schoemeTalk = frameForPanel(talkDialog, talkBoard, talkBoard.panels[1]!)
if (schoemeTalk.kind !== 'schulter' || schoemeTalk.name !== 'Schöme' || schoemeTalk.w !== 1) {
  fail('der Vorschlag zeigt Schöme ganz, ohne Ausschnitt')
}
const staleFull = frameForPanel(talkDialog, talkBoard, {
  ...talkBoard.panels[1]!,
  stageFrame: { kind: 'nah', name: 'Schöme', x: 0, y: 0, w: 1, h: 1, moved: true },
})
if (staleFull.w >= 0.99 || staleFull.h >= 0.99 || staleFull.name !== 'Schöme') {
  fail('ein voller Nah-Rahmen gilt nicht, die Box aus dem Grundbild gilt')
}
if (shoulderPictureUrl(talkDialog, talkBoard, talkBoard.panels[1]!) !== 'https://example.com/schoeme-schulter.png') {
  fail('Abspielen nimmt das Schulter-Bild')
}
const cut = watchFrame(talkDialog, talkBoard, talkBoard.panels[1]!, 'https://example.com/schoeme-schulter.png')
if (cut.w !== 1 || cut.h !== 1) fail('das Schulter-Bild ist das ganze Bild')
const ramoTalk = frameForPanel(talkDialog, talkBoard, talkBoard.panels[2]!)
if (ramoTalk.kind !== 'schulter' || ramoTalk.name !== 'Ramo') fail('Ramo ist beim ersten Sprechen über die Schulter')
const heldTotale = frameForPanel(talkDialog, talkBoard, {
  ...talkBoard.panels[1]!,
  stageFrame: { kind: 'totale', x: 0, y: 0, w: 1, h: 1 },
})
if (heldTotale.kind !== 'totale') fail('eine von Hand gewählte Totale bleibt')
const missingBoard: FilmStoryboard = {
  ...talkBoard,
  panels: talkBoard.panels.map((item, index) =>
    index === 0
      ? { ...item, stageShoulderShots: [{ faceName: 'Ramo', foregroundName: 'Schöme', url: 'https://example.com/ramo-schulter.png' }] }
      : item,
  ),
}
const missing = frameForPanel(missingBoard ? talkDialog : talkDialog, missingBoard, {
  ...missingBoard.panels[1]!,
  stageFrame: { kind: 'schulter', name: 'Schöme', x: 0, y: 0, w: 1, h: 1 },
})
if (missing.kind !== 'schulter') fail('die Wahl Über die Schulter bleibt, auch wenn das Bild fehlt')
const fallback = watchFrame(talkDialog, missingBoard, missingBoard.panels[1]!, 'https://example.com/grund.png', missing)
if (!(fallback.kind === 'nah' && fallback.name === 'Schöme' && fallback.w < 1)) {
  fail('ohne gemaltes Bild wird Nah gezeigt')
}
if (frameRect('schulter', 'Schöme', talkBoard.panels[1]!).w !== 1) fail('Schulter ist kein Ausschnitt')

const kettle = suggestFramesForScene({
  panels: [
    { id: '9', isFirst: true, lineKind: 'action', people: ['Ramo', 'Schöme'], lineText: 'Ramo holt am Herd Tassen' },
    { id: '10', isFirst: false, lineKind: 'action', people: ['Ramo', 'Schöme'], lineText: 'füllt den Kessel an der Spüle' },
    { id: '11', isFirst: false, lineKind: 'action', people: ['Ramo', 'Schöme'], lineText: 'stellt den Kessel auf den Herd' },
    { id: '12', isFirst: false, lineKind: 'action', people: ['Ramo', 'Schöme'], lineText: 'Kessel pfeift' },
  ],
  shoulderFaces: [],
  foundThings: ['Kessel', 'Herd', 'Spüle', 'Tassen'],
})
if (kettle.get('9')?.kind !== 'totale') fail('die erste Zeile der Küche bleibt Totale')
if (kettle.get('10')?.kind !== 'nah' || kettle.get('10')?.name !== 'Kessel') fail('der Kessel an der Spüle wird Nah')
if (kettle.get('11')?.kind !== 'nah' || kettle.get('11')?.name !== 'Herd') fail('dieselbe Einstellung kommt nicht zweimal hintereinander')
if (kettle.get('12')?.kind !== 'nah' || kettle.get('12')?.name !== 'Kessel') fail('der pfeifende Kessel wird wieder Nah')
const money = suggestFramesForScene({
  panels: [
    { id: '7', isFirst: true, lineKind: 'action', people: ['Noah'], lineText: 'Noah steht an der Theke' },
    {
      id: '8',
      isFirst: false,
      lineKind: 'action',
      people: ['Noah', 'Lina'],
      lineText: 'Auf der Theke liegt ein Croissant. Noah zählt sein Geld.',
      actionText: 'Noah zählt sein Geld',
    },
  ],
  shoulderFaces: [],
  foundThings: ['Croissant'],
})
if (money.get('8')?.kind !== 'nah' || money.get('8')?.name !== 'Noah') {
  fail('fehlt das Geld im Grundbild, ist Nah auf Noah, nicht auf das Croissant')
}
const duckWords = storyThingWords('Eine Ente schnappt sich ein ganzes Sandwich.', ['Mia', 'Opa'])
if (!duckWords.includes('Ente') || !duckWords.includes('Sandwich')) {
  fail('Ente und Sandwich kommen aus der Erzählerzeile')
}
if (duckWords.some((name) => name === 'Mia' || name === 'Opa')) fail('Personen sind keine Dinge')
const duck = suggestFramesForScene({
  panels: [
    { id: '1', isFirst: true, lineKind: 'narrator', people: ['Mia', 'Opa'], lineText: 'Mia und Opa sitzen am See.' },
    {
      id: '12',
      isFirst: false,
      lineKind: 'narrator',
      speaker: 'Erzähler',
      people: ['Mia', 'Opa'],
      lineText: 'Eine Ente schnappt sich ein ganzes Sandwich.',
      actionText: 'Eine Ente schnappt sich ein ganzes Sandwich.',
    },
  ],
  shoulderFaces: [],
  foundThings: ['Ente', 'Sandwich'],
})
if (duck.get('12')?.kind !== 'nah' || duck.get('12')?.name !== 'Ente') {
  fail('die Ente im Grundbild wird Nah, nicht Mia')
}
const asked = listedThingNames({
  stageThings: ['rote Decke', 'Picknickkorb', 'Sandwiches'],
  storyTexts: ['Eine Ente schnappt sich ein ganzes Sandwich.'],
  people: ['Mia', 'Opa'],
})
for (const name of ['rote Decke', 'Picknickkorb', 'Sandwiches', 'Ente']) {
  if (!asked.includes(name)) fail(`die Liste schickt ${name}`)
}
if (matchAskedThing('Decke', ['rote Decke']) !== 'rote Decke') fail('Decke bleibt die rote Decke')
if (matchAskedThing('Enten', ['Ente']) !== 'Ente') fail('Enten bleibt die Ente')
if (matchAskedThing('Sandwich', ['Sandwiches']) !== 'Sandwiches') fail('Sandwich bleibt Sandwiches')
if (matchAskedThing('Teekanne', ['Kessel']) !== '') fail('die Teekanne wird nicht zum Kessel')
if (matchAskedThing('fünf Enten', ['Ente', 'Sandwich']) !== 'Ente') fail('fünf Enten bleiben die Ente')
if (matchAskedThing('großer Picknickkorb', ['Picknickkorb']) !== 'Picknickkorb') {
  fail('ein grosser Picknickkorb bleibt der Picknickkorb')
}
if (matchAskedThing('Korb', ['Picknickkorb', 'Sandwiches']) !== 'Picknickkorb') fail('Korb bleibt der Picknickkorb')
const ducks = parseThingBoxes(
  { dinge: [{ name: 'fünf Enten', box_2d: [400, 20, 700, 400] }] },
  ['Ente', 'rote Decke'],
)
if (ducks.length !== 1 || ducks[0]?.name !== 'Ente') fail('fünf Enten werden als Ente gespeichert')
const places = storyThingWords('Mia und Opa sitzen am See auf der Wiese.', ['Mia', 'Opa'])
if (places.some((name) => name === 'See' || name === 'Wiese')) fail('See und Wiese sind keine Dinge')
const duckSpeech = suggestFramesForScene({
  panels: [
    { id: '7', isFirst: true, lineKind: 'narrator', people: ['Mia', 'Opa'], lineText: 'Mia und Opa sitzen am See.' },
    {
      id: '12',
      isFirst: false,
      lineKind: 'speech',
      speaker: 'Mia',
      people: ['Mia', 'Opa'],
      lineText: 'Mia schaut.',
      lineSentence: 'Eine Ente schnappt sich ein ganzes Sandwich.',
      actionText: 'Mia sitzt',
    },
  ],
  shoulderFaces: [],
  foundThings: ['Ente', 'Sandwich', 'See'],
})
if (duckSpeech.get('12')?.kind !== 'nah' || duckSpeech.get('12')?.name !== 'Ente') {
  fail('Bild 12 wird Nah auf die Ente, auch wenn Mia spricht')
}
const phone = suggestFramesForScene({
  panels: [
    { id: '14', isFirst: true, lineKind: 'narrator', people: ['Sami'], lineText: 'Sami telefoniert.' },
    {
      id: '15',
      isFirst: false,
      lineKind: 'speech',
      speaker: 'Frau Keller',
      people: ['Sami'],
      lineSentence: 'Der Tisch ist gedeckt.',
      stageThings: 'Tisch',
    },
  ],
  shoulderFaces: [],
  foundThings: ['Tisch'],
})
if (phone.get('15')?.name === 'Tisch') fail('Frau Keller ist nicht im Bild, nicht Nah auf den Tisch')
if (phone.get('15')?.kind !== 'nah' || phone.get('15')?.name !== 'Sami') {
  fail('spricht jemand ausserhalb, ist Nah auf den Zuhörer')
}
const absent = frameForAbsentSpeaker({
  speaker: 'Frau Keller',
  people: ['Sami'],
  lineKind: 'speech',
  frame: { kind: 'nah', name: 'Tisch' },
})
if (absent?.kind !== 'nah' || absent?.name !== 'Sami') fail('eine gespeicherte Nah auf den Tisch wird Nah auf Sami')
const present = frameForAbsentSpeaker({
  speaker: 'Mia',
  people: ['Mia', 'Opa'],
  lineKind: 'speech',
  frame: { kind: 'nah', name: 'Ente' },
})
if (present) fail('steht der Sprecher im Bild, bleibt Nah auf das Ding')
const basket = suggestFramesForScene({
  panels: [
    { id: '1', isFirst: true, lineKind: 'speech', speaker: 'Mia', people: ['Mia', 'Opa'], lineText: 'Guten Morgen.' },
    {
      id: '2',
      isFirst: false,
      lineKind: 'speech',
      speaker: 'Opa',
      people: ['Mia', 'Opa'],
      lineSentence: 'Wir packen.',
      stageThings: 'Picknickkorb',
      actionText: 'Opa steht',
    },
    {
      id: '3',
      isFirst: false,
      lineKind: 'action',
      people: ['Mia', 'Opa'],
      lineSentence: 'Die Sandwiches liegen im Kühlschrank.',
      stageThings: 'Sandwiches',
    },
  ],
  shoulderFaces: [],
  foundThings: ['Picknickkorb', 'Sandwiches', 'Kühlschrank'],
})
if (basket.get('2')?.kind !== 'nah' || basket.get('2')?.name !== 'Picknickkorb') {
  fail('Bild 2 wird Nah auf den Picknickkorb')
}
if (basket.get('3')?.kind !== 'nah' || (basket.get('3')?.name !== 'Sandwiches' && basket.get('3')?.name !== 'Kühlschrank')) {
  fail('Bild 3 wird Nah auf die Sandwiches oder den Kühlschrank')
}
const blanket = parseThingBoxes({ dinge: [{ name: 'Decke', kasten: [100, 100, 400, 500] }] }, ['rote Decke'])
if (blanket.length !== 1 || blanket[0]?.name !== 'rote Decke') fail('die Antwort Decke wird als rote Decke gespeichert')
if (thingsNamedIn('Die Decke liegt auf dem Gras.', ['rote Decke'])[0] !== 'rote Decke') {
  fail('Nah rote Decke, auch wenn die Zeile nur Decke sagt')
}
const sceneSrc = readFileSync(new URL('../shared/film-stage-scene.ts', import.meta.url), 'utf8')
if (!sceneSrc.includes('actionText')) fail('die Einstellung liest die Handlung, nicht ein Ding aus dem restlichen Text')
const heldKettle = suggestFramesForScene({
  panels: [
    { id: 'a', isFirst: true, lineKind: 'action', people: ['Ramo'], lineText: '' },
    {
      id: 'b',
      isFirst: false,
      lineKind: 'action',
      people: ['Ramo'],
      lineText: 'Kessel',
      chosen: { kind: 'nah', name: 'Kessel' },
    },
    { id: 'c', isFirst: false, lineKind: 'action', people: ['Ramo'], lineText: 'Kessel pfeift' },
  ],
  shoulderFaces: [],
  foundThings: ['Kessel'],
})
if (heldKettle.get('b')?.kind !== 'nah' || heldKettle.get('b')?.name !== 'Kessel') {
  fail('eine von Hand gewählte Einstellung bleibt, auch wenn sie gleich ist')
}
if (heldKettle.get('c')?.name === 'Kessel') fail('die nächste Zeile weicht von der Handwahl ab')
const marked = parseThingBoxes({ dinge: [{ name: 'kessel', kasten: [400, 300, 620, 520] }] }, ['Kessel'])
if (marked.length !== 1 || marked[0]?.name !== 'Kessel') fail('ein gefundenes Ding behält den Namen aus der Liste')
const thingCrop = cropAroundThing(marked[0]!.box)
if (!(thingCrop.w < 1 && thingCrop.h < 1 && thingCrop.w >= marked[0]!.box.w)) {
  fail('Nah auf ein Ding ist ein Ausschnitt, das Ding bleibt drin')
}
if (!beautify.includes('personFieldAction')) fail('die Handlung aus dem Plan kommt ins gemalte Bild')
const teaNames = thingsNamedIn('Der Teekessel pfeift', ['Kessel', 'Teekessel', 'Herd'])
if (teaNames[0] !== 'Kessel' || teaNames.includes('Teekessel')) fail('Teekessel und Kessel sind dasselbe Ding')
if (thingsNamedIn('Die Teekanne steht am Fenster', ['Kessel', 'Teekanne']).includes('Kessel')) {
  fail('die Teekanne ist nicht der Kessel')
}
const bothKettles = parseThingBoxes(
  {
    dinge: [
      { name: 'Teekessel', kasten: [80, 80, 180, 180] },
      { name: 'Kessel', kasten: [400, 400, 700, 700] },
    ],
  },
  ['Kessel'],
)
if (bothKettles.length !== 1 || bothKettles[0]?.name !== 'Kessel') fail('ein Teekessel-Kasten wird zum Kessel')
const kettleCrop = frameRect('nah', 'Kessel', talkBoard.panels[0]!, [], [], [
  { name: 'Teekessel', box: { x: 0.02, y: 0.02, w: 0.12, h: 0.12 } },
  { name: 'Kessel', box: { x: 0.55, y: 0.5, w: 0.2, h: 0.2 } },
])
if (kettleCrop.x < 0.3) fail('Nah Kessel nimmt den Kessel auf dem Herd')
const oldStill = {
  ...talkBoard.panels[1]!,
  stageBeautifyOwn: true,
  stageBeautifyUrl: 'https://example.com/buehne-alt.png',
  stageFrame: { kind: 'nah' as const, name: 'Schöme', x: 0, y: 0, w: 1, h: 1 },
}
const withMaster = watchPicture(talkDialog, talkBoard, oldStill)
if (withMaster.url !== 'https://example.com/grund.png' || !(withMaster.frame.w < 1)) {
  fail('mit Grundbild zeigt Abspielen den Ausschnitt, nicht das alte Einzelbild')
}
const pendingBoard: FilmStoryboard = {
  ...talkBoard,
  panels: talkBoard.panels.map((item, index) =>
    index === 0
      ? { ...item, stageSceneBaseUrl: undefined, stageSceneBasePendingUrl: 'https://example.com/grund-vorschlag.png' }
      : {
          ...item,
          stageBeautifyUrl: 'https://example.com/buehne-p-da788c84.png',
          stageBeautifyOwn: true,
        },
  ),
}
const pendingShot = watchPicture(talkDialog, pendingBoard, {
  ...pendingBoard.panels[1]!,
  stageFrame: { kind: 'nah', name: 'Schöme', x: 0, y: 0, w: 1, h: 1 },
})
if (pendingShot.url !== 'https://example.com/grund-vorschlag.png' || !(pendingShot.frame.w < 1)) {
  fail('auch der Vorschlag des Grundbilds schlägt das alte Einzelbild')
}
if (sceneMaster(talkDialog, pendingBoard, pendingBoard.panels[1]!.id)?.id !== pendingBoard.panels[0]!.id) {
  fail('Bild 2 gehört zum Grundbild von Bild 1')
}
const splitBoard: FilmStoryboard = {
  ...talkBoard,
  panels: talkBoard.panels.map((item, index) => {
    if (index === 0) {
      return {
        ...item,
        stagePlaceKey: 'sec:park',
        stageSceneBaseUrl: 'https://example.com/park-grund.png',
        stageSceneBasePendingUrl: undefined,
      }
    }
    if (index === 1) return { ...item, stagePlaceKey: 'sec:wohnung' }
    return {
      ...item,
      stagePlaceKey: 'sec:park',
      stageBeautifyUrl: 'https://example.com/buehne-p-da788c84.png',
      stageSceneBaseUrl: undefined,
    }
  }),
}
const splitDialog = {
  ...talkDialog,
  stagePlaces: [
    { key: 'sec:park', label: 'Im Park' },
    { key: 'sec:wohnung', label: 'Wohnung' },
  ],
}
const splitGroups = stageSceneGroups(splitDialog, splitBoard)
const later = splitBoard.panels[2]!
if (sceneMaster(splitDialog, splitBoard, later.id)?.id === splitBoard.panels[0]!.id) {
  fail('eine andere Szene dazwischen trennt die Gruppe')
}
const joined = watchBase(splitDialog, splitBoard, later.id)
if (joined?.url !== 'https://example.com/park-grund.png') {
  fail('derselbe Ort nimmt das Grundbild, auch wenn die Gruppe nicht bei Bild 1 beginnt')
}
const splitShot = watchPicture(splitDialog, splitBoard, {
  ...later,
  stageFrame: { kind: 'nah', name: 'Schöme', x: 0, y: 0, w: 1, h: 1 },
})
if (splitShot.url.includes('buehne-') || !(splitShot.frame.w < 1)) {
  fail('Abspielen zeigt den Ausschnitt des Grundbilds, nicht das alte Einzelbild')
}
if (splitGroups.length < 2) fail('die getrennten Orte bleiben sichtbar')
const shoulderShot = watchPicture(talkDialog, talkBoard, talkBoard.panels[1]!)
if (shoulderShot.url !== 'https://example.com/schoeme-schulter.png' || shoulderShot.frame.w !== 1) {
  fail('das Schulter-Bild bleibt das ganze Bild')
}
const noMaster: FilmStoryboard = {
  ...talkBoard,
  panels: talkBoard.panels.map((item) => ({ ...item, stageSceneBaseUrl: undefined })),
}
const alone = watchPicture(talkDialog, noMaster, {
  ...noMaster.panels[1]!,
  stageBeautifyUrl: 'https://example.com/buehne-alt.png',
  stageBeautifyOwn: true,
})
if (alone.url !== 'https://example.com/buehne-alt.png' || alone.frame.w !== 1) {
  fail('ohne Grundbild bleibt das übernommene Einzelbild')
}
const preview = readFileSync(new URL('../src/story/FilmScenePreview.tsx', import.meta.url), 'utf8')
const comic = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
const media = readFileSync(new URL('../src/utils/exportDialogMedia.ts', import.meta.url), 'utf8')
if (!preview.includes('FilmWatchStill') || !comic.includes('FilmWatchStill') || !media.includes('watchPictureForLine')) {
  fail('Vorschau, Comic-Zeile und Export nehmen dieselbe Bildwahl')
}
if (!comic.includes('variant="card"') || !comic.includes('hideMasterTools')) {
  fail('Nochmals steht unter dem grossen Grundbild')
}
const sceneBase = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
if (!sceneBase.includes('board.shoulderPaint') && !sceneBase.includes('board.shoulderShort')) {
  fail('der Schulter-Knopf fehlt in der Szenen-Karte')
}
const minkaDialog = {
  id: 'leo',
  stageLooks: [{ name: 'Minka', appearance: 'Katze, rot getigert' }],
  stageFigures: [
    { name: 'Leo', sheetUrl: 'https://example.com/leo.png' },
    { name: 'Oma', sheetUrl: 'https://example.com/oma.png' },
    { name: 'Minka', sheetUrl: 'https://example.com/minka.png' },
    { name: 'Niemand', sheetUrl: 'https://example.com/nein.png' },
  ],
  sections: [{ lines: [{ id: 'z1', speaker: 'Leo', nativeText: 'Minka schläft bei Oma auf der Decke.', text: '' }] }],
}
const minkaPanel = {
  ...panel('bild1', 'sec:wohn', 'z1', 30),
  placements: [person('Leo', 30), person('Oma', 70)],
}
const guests = sheetGuestsForScene(minkaDialog, [minkaPanel], [minkaPanel.id])
if (guests.map((item) => item.name).join(',') !== 'Leo,Oma,Minka') fail('nur Figuren mit Bogen aus den Zeilen')
if (!guests.find((item) => item.name === 'Minka')?.animal) fail('Minka ist ein Tier')
if (isAnimalFigure(minkaDialog, 'Leo')) fail('Leo bleibt eine Person')
const withCat = placeSheetGuests(minkaPanel, guests)
const cat = withCat.placements.find((item) => item.name === 'Minka')
if (!cat || cat.scale >= 0.5 || (cat.y ?? 0) < 88) fail('die Katze ist klein und am Boden')
if (withCat.placements.filter((item) => item.name === 'Leo').length !== 1) fail('wer schon steht, bleibt')
const foundBoxes = [
  { name: 'Leo', head: { x: 0.2, y: 0.2, w: 0.1, h: 0.1 }, body: { x: 0.2, y: 0.4, w: 0.2, h: 0.4 } },
  { name: 'Minka', head: { x: 0.5, y: 0.7, w: 0.1, h: 0.1 }, body: { x: 0.5, y: 0.8, w: 0.1, h: 0.1 } },
  { name: 'Oma', head: { x: 0.7, y: 0.2, w: 0.1, h: 0.1 }, body: { x: 0.7, y: 0.4, w: 0.2, h: 0.4 } },
]
const shoulderPair = boxesForShoulder(foundBoxes, ['Leo', 'Oma'])
if (shoulderPair.map((item) => item.name).join(',') !== 'Leo,Oma') fail('die Katze ist kein Schulter-Blick')
const three = boxesForMimic(foundBoxes, ['Leo', 'Oma', 'Minka'])
if (three.map((item) => item.name).join(',') !== 'Leo,Oma,Minka') fail('Mimik findet auch drei Personen')
if (boxesForShoulder(foundBoxes, ['Leo', 'Oma', 'Minka']).length !== 0) fail('Schulter bleibt bei genau zwei')

console.log('OK stage-scene')
