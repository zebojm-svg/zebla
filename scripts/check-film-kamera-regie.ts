/**
 * Kamera-Regie: Normalisieren, Validierung, Regeln 1, 2, 5, Budget.
 * Aufruf: npx tsx scripts/check-film-kamera-regie.ts
 */
import { readFileSync } from 'node:fs'
import {
  CAMERA_SHOT_RULES,
  applyShotRules,
  countShotCuts,
  encodeCameraShot,
  decodeCameraShot,
  handShotOnLine,
  mergeHandShots,
  mimicCostRappen,
  mimicJobsFromPlan,
  normalizeCameraShot,
  normalizeStageShotPlan,
  parseCameraShot,
  fillCameraShotDefaults,
  shotIsPossible,
  shotPlanStats,
  wantsReaction,
  wantsThink,
  type CameraShot,
  type ShotLineInfo,
  type ShotWorld,
} from '../shared/film-kamera-regie.ts'
import { PARK_KITCHEN_DIALOG_ID } from '../shared/film-stage-plan.ts'
import { isFilmStoryboard, normalizeFilmStoryboard } from '../shared/film-storyboard.ts'
import { shotWorldsOf } from '../shared/film-kamera-regie.ts'
import { watchPictureOnLine, watchPictureForLine } from '../shared/film-stage-scene.ts'
import type { Dialog } from '../shared/types.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const world: ShotWorld = {
  sceneKey: '1',
  people: ['Ramo', 'Schöme'],
  things: ['Geschenk', 'Baum'],
  speakers: ['Ramo', 'Schöme'],
}
const lines: ShotLineInfo[] = [
  { id: 'l1', speaker: 'Erzähler', kind: 'narrator', text: 'Im Park steht ein Baum.', sceneKey: '1' },
  { id: 'l2', speaker: 'Ramo', kind: 'speech', text: 'Schau, das Geschenk!', sceneKey: '1' },
  { id: 'l3', speaker: 'Schöme', kind: 'speech', text: 'Für mich?', sceneKey: '1' },
  { id: 'l4', speaker: 'Ramo', kind: 'speech', text: 'Ja.', sceneKey: '1' },
  { id: 'l5', speaker: 'Schöme', kind: 'speech', text: 'Danke.', sceneKey: '1' },
  { id: 'l6', speaker: 'Handlung', kind: 'action', text: 'Ramo gibt das Geschenk.', sceneKey: '1' },
]

const totale = parseCameraShot({ einstellung: 'totale' }, world)
if (totale?.kind !== 'totale') fail('totale wird gelesen')
const nah = parseCameraShot({ einstellung: 'nah', a: 'Ramo' }, world)
if (nah?.kind !== 'nah' || nah.a !== 'Ramo') fail('nah wird gelesen')
const ding = parseCameraShot({ einstellung: 'ding', thing: 'Baum' }, { ...world, things: ['Baum'] })
if (!ding || ding.kind !== 'ding') fail('ding mit Box wird gelesen')
const ghost = parseCameraShot({ einstellung: 'nah', a: 'Mama' }, world)
if (ghost) fail('Person die nicht da ist fällt weg')
const noBox = parseCameraShot({ einstellung: 'ding', thing: 'Rakete' }, world)
if (noBox) fail('Ding ohne Box fällt weg')
const halbBare = parseCameraShot({ einstellung: 'halbnah' }, world)
if (halbBare?.kind !== 'halbnah' || halbBare.a !== 'Ramo' || halbBare.b !== 'Schöme') {
  fail('Halbnah ohne a/b bekommt Standard')
}
const zoomBare = parseCameraShot({ einstellung: 'zoom' }, world)
if (zoomBare?.kind !== 'zoom' || !zoomBare.auf || zoomBare.richtung !== 'rein') {
  fail('Zoom ohne auf/richtung bekommt Standard')
}
const schwenkBare = parseCameraShot({ einstellung: 'schwenk' }, world)
if (schwenkBare?.kind !== 'schwenk' || !schwenkBare.von || !schwenkBare.nach) {
  fail('Schwenk ohne von/nach bekommt Standard')
}
const filled = fillCameraShotDefaults({ kind: 'halbnah' }, world)
if (filled.kind !== 'halbnah' || filled.a !== 'Ramo' || filled.b !== 'Schöme') {
  fail('fillCameraShotDefaults setzt a und b')
}
if (shotIsPossible({ kind: 'schulter' as CameraShot['kind'], a: 'Ramo' }, world)) {
  fail('Schulter ist nicht erlaubt')
}

const encoded = encodeCameraShot({ kind: 'schwenk', von: 'Ramo', nach: 'Baum' })
const decoded = decodeCameraShot(encoded, world)
if (decoded?.kind !== 'schwenk' || decoded.von !== 'Ramo') fail('Schwenk bleibt beim Speichern')

const applied = applyShotRules({
  lines,
  worlds: [world],
  shots: {
    l1: { kind: 'mimik', a: 'Ramo', mood: 'spricht' },
    l2: { kind: 'mimik', a: 'Ramo', mood: 'spricht' },
    l3: { kind: 'mimik', a: 'Schöme', mood: 'spricht' },
    l4: { kind: 'mimik', a: 'Ramo', mood: 'spricht' },
    l5: { kind: 'mimik', a: 'Schöme', mood: 'spricht' },
    l6: { kind: 'mimik', a: 'Ramo', mood: 'spricht' },
  },
  faces: [
    { szene: '1', name: 'Ramo', mood: 'spricht' },
    { szene: '1', name: 'Schöme', mood: 'spricht' },
    { szene: '1', name: 'Ramo', mood: 'hoert' },
    { szene: '1', name: 'Schöme', mood: 'hoert' },
    { szene: '1', name: 'Ramo', mood: 'denkt' },
  ],
})
if (applied.lines.l1?.kind !== 'totale') fail('Regel 1: Szene beginnt mit Totale')
if (applied.lines.l6?.kind === 'mimik') fail('Regel 5: Handlung bekommt kein Gesicht')
if (applied.faces.length > 4) fail(`Budget: höchstens 2 Gesichter je Sprecher, da sind ${applied.faces.length}`)
if (applied.faces.some((face) => face.mood === 'denkt') && applied.faces.length > 4) {
  fail('denkt zählt ins Budget')
}

const sameKind = applyShotRules({
  lines,
  worlds: [world],
  shots: {
    l1: { kind: 'totale' },
    l2: { kind: 'nah', a: 'Ramo' },
    l3: { kind: 'nah', a: 'Schöme' },
    l4: { kind: 'nah', a: 'Ramo' },
    l5: { kind: 'nah', a: 'Schöme' },
    l6: { kind: 'totale' },
  },
})
if (sameKind.lines.l5?.kind === 'nah') fail('Regel 2: höchstens 3 gleiche Arten hintereinander')
if (!sameKind.lines.l5) fail('Regel 2 wählt eine andere Art, nicht die alte Regel')
if (sameKind.lines.l5.kind === 'mimik' && sameKind.lines.l5.mood === 'spricht') {
  fail('Regel 2 darf nicht wieder mimik spricht setzen')
}

const handKept = mergeHandShots(
  { source: 'hand', updatedAt: '', lines: { l2: { kind: 'ding', thing: 'Geschenk', hand: true } }, faces: [] },
  { l2: { kind: 'nah', a: 'Ramo' } },
)
if (handKept.l2?.kind !== 'ding' || !handKept.l2.hand) fail('Handwahl bleibt')

const afterHand = normalizeStageShotPlan(
  {
    zeilen: [
      { id: 'l1', einstellung: 'totale' },
      { id: 'l2', einstellung: 'nah', a: 'Ramo' },
    ],
    gesichter: [{ szene: '1', name: 'Ramo', mood: 'spricht' }],
  },
  lines,
  [world],
  {
    source: 'regie',
    updatedAt: '',
    lines: { l2: { kind: 'ding', thing: 'Geschenk', hand: true } },
    faces: [],
  },
)
if (afterHand.lines.l2?.kind !== 'ding') fail('eine neue Regie überschreibt die Handwahl nicht')

const zoomOpen = applyShotRules({
  lines: lines.slice(0, 2),
  worlds: [world],
  shots: { l1: { kind: 'zoom', auf: 'Ramo', richtung: 'raus' }, l2: { kind: 'nah', a: 'Ramo' } },
})
if (zoomOpen.lines.l1?.kind !== 'zoom' || zoomOpen.lines.l1.richtung !== 'raus') {
  fail('Regel 1: Zoom raus aus einer Totale gilt als Anfang')
}

const dingWrong = applyShotRules({
  lines,
  worlds: [world],
  shots: {
    l1: { kind: 'totale' },
    l2: { kind: 'ding', thing: 'Baum' },
    l3: { kind: 'nah', a: 'Schöme' },
  },
})
if (dingWrong.lines.l2?.kind === 'ding') fail('Ding nur, wenn das Ding in der Zeile steht')
if (!dingWrong.lines.l2) fail('falsches Ding bekommt eine andere Art, nicht die alte Regel')
const dingRight = applyShotRules({
  lines,
  worlds: [world],
  shots: { l1: { kind: 'totale' }, l2: { kind: 'ding', thing: 'Geschenk' } },
})
if (dingRight.lines.l2?.kind !== 'ding' || dingRight.lines.l2.thing !== 'Geschenk') {
  fail('Ding bleibt, wenn es in der Zeile steht')
}

const thinkLine: ShotLineInfo = {
  id: 'l2',
  speaker: 'Ramo',
  kind: 'speech',
  text: 'Bitte kein Kuscheltier mehr, dachte sie heimlich.',
  sceneKey: '1',
}
const thinkShot = applyShotRules({
  lines: [lines[0]!, thinkLine],
  worlds: [world],
  shots: {
    l1: { kind: 'totale' },
    l2: { kind: 'mimik', a: 'Ramo', mood: 'spricht' },
  },
})
if (thinkShot.lines.l2?.kind !== 'mimik' || thinkShot.lines.l2.mood !== 'denkt') {
  fail('innere Gedanken werden mimik denkt')
}

const askShot = applyShotRules({
  lines,
  worlds: [world],
  shots: {
    l1: { kind: 'totale' },
    l2: { kind: 'nah', a: 'Ramo' },
    l3: { kind: 'mimik', a: 'Schöme', mood: 'spricht' },
  },
})
if (askShot.lines.l3?.kind !== 'mimik' || askShot.lines.l3.a !== 'Ramo' || askShot.lines.l3.mood !== 'hoert') {
  fail('eine Frage zeigt die Reaktion von wer zuhört')
}

if (!wantsThink('Bitte kein Kuscheltier mehr, heimlich') || !wantsReaction('Für mich?')) {
  fail('heimlich und Frage werden erkannt')
}

if (mimicCostRappen(2) !== 6.8) fail('Kosten: 3,4 Rappen je Gesicht')
if (!CAMERA_SHOT_RULES.includes('Schuss–Gegenschuss') || !CAMERA_SHOT_RULES.includes('keine Spiegelungen')) {
  fail('die Regeln stehen im Prompt')
}
if (!CAMERA_SHOT_RULES.includes('jede 3. Dialogzeile') || !CAMERA_SHOT_RULES.includes('genau dieses Ding')) {
  fail('Anteile und Ding-in-der-Zeile stehen im Prompt')
}

const jobs = mimicJobsFromPlan(afterHand, '1', ['Ramo', 'Schöme'])
if (!jobs.some((job) => job.name === 'Ramo' && job.mood === 'spricht')) fail('Mimik malen nimmt die Gesichter aus der Regie')

const normalized = normalizeCameraShot({ kind: 'mimik', a: 'Ramo', mood: 'hoert', hand: true })
if (!normalized.hand || normalized.mood !== 'hoert') fail('Hand bleibt am Shot')

const lib = readFileSync(new URL('../lib/film-kamera-regie.ts', import.meta.url), 'utf8')
const readFn = lib.slice(lib.indexOf('export async function readFilmShotPlan'), lib.indexOf('export async function saveFilmShotLine'))
if (!readFn.includes('regieJson') || readFn.includes('chatJson') || lib.includes('paintGeminiParts')) {
  fail('ein Text-Aufruf über Pro (regieJson), keine Bild-KI')
}
if (readFn.split('regieJson').length !== 2) fail('die Geschichte wird einmal gelesen')

const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const readAt = api.indexOf("route === 'film-stage-shot'")
const saveAt = api.indexOf("route === 'film-stage-shot-save'")
if (readAt < 0 || saveAt < 0) fail('die Wege fehlen')
if (!api.slice(readAt, saveAt).includes('gateAi')) fail('Lesen verbraucht einen Text-Aufruf')
if (api.slice(saveAt, api.indexOf('if (route ===', saveAt + 20)).includes('gateAi')) {
  fail('Speichern verbraucht keine KI-Punkte')
}

const page = readFileSync(new URL('../src/story/FilmScenePlan.tsx', import.meta.url), 'utf8')
if (!page.includes('plan.direct') || !page.includes('plan.camera')) fail('Spalte Kamera und Knopf Regie planen fehlen')
if (!page.includes('dialogLinesOnPanel') || !page.includes('filmStageShotSave')) {
  fail('Kamera pro Zeile, Handwahl speichert die Zeile')
}

const evening = readFileSync(new URL('../src/story/FilmEvening.tsx', import.meta.url), 'utf8')
const prepareAt = evening.indexOf('const prepare = async')
const prepareFn = evening.slice(prepareAt, evening.indexOf('const paint = async'))
if (!prepareFn.includes('filmStageShot') || prepareFn.indexOf('filmStagePlanRead') > prepareFn.indexOf('filmStageShot')) {
  fail('Alles vorbereiten ruft die Regie nach dem Szenenplan auf')
}

const play = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
if (!play.includes('shownPicture.motion') || !play.includes('shotDurationMs')) {
  fail('Abspielen fährt Schwenk und Zoom über die Zeile')
}
const media = readFileSync(new URL('../src/utils/exportDialogMedia.ts', import.meta.url), 'utf8')
if (!media.includes('lerpWatchCrop') || !media.includes('slide.motion')) fail('Export fährt dieselbe Bewegung')

const mimicPage = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
if (!mimicPage.includes('mimicJobsFromPlan') || !mimicPage.includes('mimicCostRappen')) {
  fail('Mimik malen nimmt die Gesichter und zeigt die Kosten')
}

const firestore = readFileSync(new URL('../lib/firestore.ts', import.meta.url), 'utf8')
if (!firestore.includes('stageShotPlan')) fail('Firestore liest und schreibt stageShotPlan')

if (countShotCuts([{ url: 'a', frame: { x: 0, y: 0, w: 1, h: 1 } }, { url: 'a', frame: { x: 0, y: 0, w: 1, h: 1 } }]) !== 0) {
  fail('derselbe Ausschnitt ist kein Wechsel')
}
if (countShotCuts([{ url: 'a', frame: { x: 0, y: 0, w: 1, h: 1 } }, { url: 'b', frame: { x: 0, y: 0, w: 1, h: 1 } }]) !== 1) {
  fail('anderes Bild ist ein Wechsel')
}

const hand = handShotOnLine(undefined, 'l2', { kind: 'nah', a: 'Ramo' })
if (hand.source !== 'hand' || !hand.lines.l2?.hand) fail('eine Wahl von Hand setzt source hand')

const manyMimik: Record<string, CameraShot> = { l1: { kind: 'totale' } }
const talk: ShotLineInfo[] = []
for (let i = 2; i <= 9; i += 1) {
  const id = `t${i}`
  talk.push({
    id,
    speaker: i % 2 ? 'Schöme' : 'Ramo',
    kind: 'speech',
    text: i % 4 === 0 ? 'Für mich?' : 'Ja, das Geschenk.',
    sceneKey: '1',
  })
  manyMimik[id] = { kind: 'mimik', a: i % 2 ? 'Schöme' : 'Ramo', mood: 'spricht' }
}
const varied = applyShotRules({
  lines: [lines[0]!, ...talk],
  worlds: [world],
  shots: manyMimik,
})
const stats = shotPlanStats([lines[0]!, ...talk], varied.lines)
if (stats.fallback) fail(`Regel-Zeilen sollen 0 sein, da sind ${stats.fallback}`)
if (stats.mimicSpeak > 4) fail(`mimik spricht zu oft: ${stats.mimicSpeak}`)
if (stats.reactions < 2) fail(`zu wenig Reaktionen: ${stats.reactions}`)
if (!stats.schwenkZoom) fail('schwenk oder zoom fehlt in der Szene')
console.log(
  `Kennzahl: mimik spricht ${stats.mimicSpeak}/${stats.speech}, Reaktionen ${stats.reactions}, schwenk/zoom ${stats.schwenkZoom}, Regel ${stats.fallback}`,
)

console.log('OK kamera-regie Regeln')

function report(title: string, dialog: Dialog) {
  if (!isFilmStoryboard(dialog.filmStoryboard)) {
    console.log(`${title}: kein Brett`)
    return
  }
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const { lines: storyLines, worlds } = shotWorldsOf(dialog, board)
  const sample = storyLines.slice(0, 8).map((line) => {
    const panel = board.panels.find((item) => (item.lineIds ?? []).includes(line.id)) ?? board.panels[0]
    const shot = panel
      ? watchPictureOnLine(dialog, board, panel, storyLines.filter((item) => item.sceneKey === line.sceneKey).map((item) => item.id), line.id)
      : null
    const planned = dialog.stageShotPlan?.lines?.[line.id]
    return {
      id: line.id,
      kind: line.kind,
      speaker: line.speaker,
      einstellung: planned?.kind ?? '(Regel)',
      url: Boolean(shot?.url),
    }
  })
  const stills = storyLines.map((line) => {
    const shot = watchPictureForLine(dialog, line.id)
    return shot ?? { url: '', frame: { x: 0, y: 0, w: 1, h: 1 } }
  })
  const faces = dialog.stageShotPlan?.faces?.length ?? 0
  const speakers = worlds.reduce((n, world) => n + world.speakers.length, 0)
  const stats = shotPlanStats(storyLines, dialog.stageShotPlan?.lines ?? {})
  console.log(
    `${title}: ${storyLines.length} Zeilen, ${worlds.length} Szenen, ${speakers} sprechende Personen, ${countShotCuts(stills)} Bildwechsel, ${faces} Gesichter in der Regie.`,
  )
  console.log(
    `Kennzahl: mimik spricht ${stats.mimicSpeak}/${stats.speech}, Reaktionen ${stats.reactions}, schwenk/zoom ${stats.schwenkZoom}, Regel ${stats.fallback}. Ziel Cadeau: Regel 0–2, Reaktionen höchstens jede 3. Dialogzeile, schwenk/zoom ≥ 4.`,
  )
  console.log(JSON.stringify(sample, null, 2))
}

async function live() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    console.log('Live-Daten nicht geladen (keine Firebase-Zugangsdaten).')
    return
  }
  const { adminDb } = await import('../lib/firebase-admin.ts')
  for (const [id, label] of [
    ['2m18qOrApOPIyrpAIlZX', 'Le Cadeau Malentendu'],
    [PARK_KITCHEN_DIALOG_ID, 'Tee im Park'],
  ] as const) {
    const snap = await adminDb().collection('dialogs').doc(id).get()
    if (!snap.exists) {
      console.log(`${label} (${id}): nicht in der Datenbank`)
      continue
    }
    const data = snap.data() ?? {}
    const dialog = {
      id,
      sections: Array.isArray(data.sections) ? data.sections : [],
      filmInventory: data.filmInventory ?? null,
      stageFigures: data.stageFigures ?? null,
      stagePlaces: data.stagePlaces ?? null,
      stageScenePlan: data.stageScenePlan ?? null,
      stageRooms: data.stageRooms ?? null,
      stageLooks: data.stageLooks ?? null,
      stageShotPlan: data.stageShotPlan ?? null,
      filmStoryboard: data.filmStoryboard ?? null,
    } as Dialog
    report(label, dialog)
  }
}

await live()
