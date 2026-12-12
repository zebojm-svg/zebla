/**
 * Dinge pro Szene: was der Blick schickt, und welche Boxen zurückkamen.
 * Aufruf: npx tsx scripts/check-film-scene-things.ts
 * Ohne Firebase: «Live-Daten nicht geladen». Kein Gemini.
 */
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import { isFilmStoryboard } from '../shared/film-storyboard.ts'
import {
  frameForPanel,
  sceneAskedThings,
  stageSceneGroups,
} from '../shared/film-stage-scene.ts'

const MIA_DIALOG_ID = 'DPtgb7Fa3DoBxPT9mwJa'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function person(name: string, x: number): FilmStoryboardPanel['placements'][number] {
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
  }
}

const lines = [
  { id: 'l1', speaker: 'Mia', kind: 'speech' as const, text: 'Buenos días.', nativeText: 'Guten Morgen.' },
  { id: 'l2', speaker: 'Opa', kind: 'speech' as const, text: 'El cesto.', nativeText: 'Wir packen.' },
  {
    id: 'l3',
    speaker: 'Erzähler',
    kind: 'action' as const,
    text: 'Los sándwiches están en la nevera.',
    nativeText: 'Die Sandwiches liegen im Kühlschrank.',
  },
  { id: 'l4', speaker: 'Mia', kind: 'speech' as const, text: 'Vale.', nativeText: 'Gut.' },
  { id: 'l5', speaker: 'Opa', kind: 'speech' as const, text: 'Listo.', nativeText: 'Fertig.' },
  { id: 'l6', speaker: 'Mia', kind: 'speech' as const, text: 'Vamos.', nativeText: 'Los.' },
  {
    id: 'l7',
    speaker: 'Erzähler',
    kind: 'narrator' as const,
    text: 'Están en el lago.',
    nativeText: 'Mia und Opa sitzen am See.',
  },
  { id: 'l8', speaker: 'Mia', kind: 'speech' as const, text: 'Qué bonito.', nativeText: 'Schön hier.' },
  { id: 'l9', speaker: 'Opa', kind: 'speech' as const, text: 'Sí.', nativeText: 'Ja.' },
  { id: 'l10', speaker: 'Mia', kind: 'speech' as const, text: 'Mira.', nativeText: 'Schau.' },
  { id: 'l11', speaker: 'Opa', kind: 'speech' as const, text: 'La manta.', nativeText: 'Die liegt da.' },
  {
    id: 'l12',
    speaker: 'Erzähler',
    kind: 'narrator' as const,
    text: 'Un pato toma un sándwich.',
    nativeText: 'Eine Ente schnappt sich ein ganzes Sandwich.',
  },
  { id: 'l13', speaker: 'Mia', kind: 'speech' as const, text: 'Oye.', nativeText: 'Hey.' },
  { id: 'l14', speaker: 'Opa', kind: 'speech' as const, text: 'Vaya.', nativeText: 'Na so was.' },
]

function panel(index: number): FilmStoryboardPanel {
  const lake = index >= 6
  const things =
    index === 1
      ? 'Picknickkorb'
      : index === 2 || index === 4 || index === 5
        ? 'Sandwiches'
        : index === 7 || index === 10
          ? 'rote Decke'
          : ''
  return {
    id: `p${index + 1}`,
    sceneId: lake ? 'see' : 'kueche',
    sceneIndex: lake ? 1 : 0,
    panelIndex: index + 1,
    sectionId: lake ? 'see' : 'kueche',
    lineIds: index === 11 ? [] : [lines[index]!.id],
    caption: lake ? 'Am See' : 'In der Küche',
    imageCue: lake ? 'auf der Wiese' : '',
    soundCue: '',
    speechCue: '',
    settingHint: '',
    stagePlaceKey: lake ? 'see' : 'kueche',
    ...(things ? { stageThings: things } : {}),
    placements: [person('Mia', 30), person('Opa', 60)],
    background: { hint: '', match: 'missing', matchNoteDe: '' },
  }
}

const dialog = {
  id: MIA_DIALOG_ID,
  sections: [{ id: 'geschichte', title: 'Am See', lines }],
  stagePlaces: [
    { key: 'kueche', label: 'Küche' },
    { key: 'see', label: 'See' },
  ],
}

const board: FilmStoryboard = {
  version: 1,
  source: 'rules',
  scenes: [],
  updatedAt: '',
  panels: lines.map((_, index) => panel(index)),
}

function has(names: string[], word: string): boolean {
  return names.some((name) => name.toLowerCase() === word.toLowerCase())
}

function report(title: string, story: typeof dialog, shown: FilmStoryboard) {
  console.log(title)
  const groups = stageSceneGroups(story, shown)
  groups.forEach((group, index) => {
    const first = shown.panels.findIndex((item) => item.id === group.panelIds[0])
    const last = shown.panels.findIndex((item) => item.id === group.panelIds[group.panelIds.length - 1])
    const asked = sceneAskedThings(story, shown, group.panelIds[0] ?? '')
    const master = shown.panels.find((item) => item.id === group.panelIds[0])
    const boxes = (master?.stageThingBoxes ?? []).map((item) => item.name)
    const missing = asked.filter((name) => !boxes.some((box) => box.toLowerCase() === name.toLowerCase()))
    const stale = boxes.filter((name) => !asked.some((item) => item.toLowerCase() === name.toLowerCase()))
    console.log(`Szene ${index + 1}, Bilder ${first + 1}–${last + 1}`)
    console.log(`geschickt: ${asked.join(', ') || '(keine)'}`)
    console.log(`Boxen: ${boxes.join(', ') || '(keine)'}`)
    if (boxes.length && missing.length) console.log(`ohne Box: ${missing.join(', ')}`)
    if (stale.length) console.log(`nicht mehr geschickt: ${stale.join(', ')}`)
  })
}

function example() {
  const groups = stageSceneGroups(dialog, board)
  if (groups.length !== 2) fail('Küche und See sind zwei Szenen')
  if (groups[0]?.panelIds.length !== 6 || groups[1]?.panelIds.length !== 8) {
    fail('Bilder 1–6 Küche, 7–14 See')
  }
  const kitchen = sceneAskedThings(dialog, board, 'p1')
  const lake = sceneAskedThings(dialog, board, 'p7')
  for (const name of ['Picknickkorb', 'Sandwiches', 'Kühlschrank']) {
    if (!has(kitchen, name)) fail(`die Küche schickt ${name}`)
  }
  for (const name of ['Küche', 'Morgen', 'See', 'Wiese']) {
    if (has(kitchen, name)) fail(`die Küche schickt ${name} nicht`)
  }
  for (const name of ['Ente', 'Sandwich', 'rote Decke']) {
    if (!has(lake, name)) fail(`der See schickt ${name}`)
  }
  for (const name of ['See', 'Wiese', 'Küche']) {
    if (has(lake, name)) fail(`der See schickt ${name} nicht`)
  }
  const box = { x: 0.2, y: 0.3, w: 0.25, h: 0.25 }
  const withBoxes: FilmStoryboard = {
    ...board,
    panels: board.panels.map((item) => {
      if (item.id === 'p1') {
        return {
          ...item,
          stageThingBoxes: ['Picknickkorb', 'Sandwiches', 'Kühlschrank'].map((name) => ({ name, box })),
        }
      }
      if (item.id === 'p7') {
        return {
          ...item,
          stageThingBoxes: ['Ente', 'Sandwich', 'rote Decke'].map((name) => ({ name, box })),
        }
      }
      return item
    }),
  }
  const frame = (id: string) => frameForPanel(dialog, withBoxes, withBoxes.panels.find((item) => item.id === id)!)
  const second = frame('p2')
  const third = frame('p3')
  const eighth = frame('p8')
  const twelfth = frame('p12')
  if (second.kind !== 'nah' || second.name !== 'Picknickkorb') fail('Bild 2 wird Nah auf den Picknickkorb')
  if (third.kind !== 'nah' || (third.name !== 'Sandwiches' && third.name !== 'Kühlschrank')) {
    fail('Bild 3 wird Nah auf die Sandwiches oder den Kühlschrank')
  }
  if (eighth.kind !== 'nah' || eighth.name !== 'rote Decke') fail('Bild 8 bleibt Nah auf die rote Decke')
  if (twelfth.kind !== 'nah' || twelfth.name !== 'Ente') fail('Bild 12 wird Nah auf die Ente')
  report('Beispiel, deutsche Zeile, ohne See und Wiese', dialog, board)
}

async function live() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    console.log('Live-Daten nicht geladen')
    return
  }
  const { adminDb } = await import('../lib/firebase-admin.ts')
  const snap = await adminDb().collection('dialogs').doc(MIA_DIALOG_ID).get()
  if (!snap.exists) fail('die Geschichte ist nicht in der Datenbank')
  const data = snap.data() ?? {}
  if (!isFilmStoryboard(data.filmStoryboard)) fail('die Geschichte hat kein Bilder-Brett')
  const story = {
    id: MIA_DIALOG_ID,
    sections: Array.isArray(data.sections) ? data.sections : [],
    stagePlaces: data.stagePlaces ?? null,
    stageScenePlan: data.stageScenePlan ?? null,
    stageRooms: data.stageRooms ?? null,
    stageFigures: data.stageFigures ?? null,
    filmInventory: data.filmInventory ?? null,
  }
  report(`Geschichte ${MIA_DIALOG_ID}`, story, data.filmStoryboard)
}

example()
live().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unbekannter Fehler'
  fail(message)
})
