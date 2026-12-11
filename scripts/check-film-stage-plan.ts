/**
 * Szenenplan: wer bleibt, welcher Ort gilt. Die Text-KI einmal, keine Bild-KI.
 * Aufruf: npx tsx scripts/check-film-stage-plan.ts
 */
import { readFileSync } from 'node:fs'
import {
  SCENE_PLAN_RULES,
  applyPlanToBoard,
  applyPlanToPanel,
  formatPlanActions,
  normalizeScenePlan,
  parsePlanPeople,
  personFieldAction,
  planLinesFromBoard,
  ruleScenePlan,
  stageWasTouched,
  touchedPlanQuestion,
  type PlanLine,
} from '../shared/film-stage-plan.ts'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const places = [
  { key: 'sec:park', label: 'Im Park' },
  { key: 'sec:kueche', label: 'In der Küche' },
]
const cast = ['Ramo', 'Schöme']
const lines: PlanLine[] = [
  {
    panelId: 'b1',
    sectionId: 'park',
    kind: 'narrator',
    lineText: 'An einem ruhigen Nachmittag im Park treffen sich Ramo und Schöme auf einer Holzbank.',
    actionText: 'Ramo und Schöme sitzen auf einer Parkbank im weichen Sonnenlicht.',
    speaker: '',
  },
  {
    panelId: 'b2',
    sectionId: 'park',
    kind: 'speech',
    lineText: 'Schön hier.',
    actionText: '',
    speaker: 'Ramo',
  },
  {
    panelId: 'b3',
    sectionId: 'kueche',
    kind: 'narrator',
    lineText: 'Später kocht Ramo Tee.',
    actionText: '',
    speaker: '',
  },
]

const plan = ruleScenePlan({ lines, places, cast })
const who = (id: string) =>
  plan
    .find((row) => row.panelId === id)
    ?.people.map((person) => `${person.name} ${person.pose}`)
    .join('|')
if (plan[0]?.placeKey !== 'sec:park' || who('b1') !== 'Ramo sitzt|Schöme sitzt') {
  fail(`Bild 1: beide sitzen im Park, es ist ${plan[0]?.placeKey} ${who('b1')}`)
}
if (plan[1]?.placeKey !== 'sec:park' || who('b2') !== 'Ramo sitzt|Schöme sitzt') {
  fail(`Bild 2 bleibt im Park mit beiden, es ist ${plan[1]?.placeKey} ${who('b2')}`)
}
if (plan[2]?.placeKey !== 'sec:kueche' || who('b3') !== 'Ramo steht') {
  fail(`Bild 3 ist die Küche und nur Ramo, es ist ${plan[2]?.placeKey} ${who('b3')}`)
}

const leaves = ruleScenePlan({
  lines: [
    lines[0],
    {
      panelId: 'b2',
      sectionId: 'park',
      kind: 'narrator',
      lineText: 'Schöme geht nach Hause.',
      actionText: '',
      speaker: '',
    },
  ],
  places,
  cast,
})
const listen = ruleScenePlan({
  lines: [
    lines[0]!,
    {
      panelId: 'b2',
      sectionId: 'park',
      kind: 'speech',
      lineText: 'Ramo hört zu und wendet sich Schöme zu.',
      actionText: '',
      speaker: 'Ramo',
    },
  ],
  places,
  cast,
})
const ramoListen = listen[1]?.people.find((person) => person.name === 'Ramo')?.action ?? ''
const schoemeListen = listen[1]?.people.find((person) => person.name === 'Schöme')?.action ?? ''
if (!ramoListen.includes('hört zu')) fail('der Satz über Ramo bleibt bei Ramo')
if (schoemeListen.includes('hört zu')) fail('Schöme behält nicht Ramos Handlung')
const shownField = personFieldAction(
  [
    { name: 'Ramo', pose: 'sitzt', action: 'hört zu und wendet sich Schöme zu' },
    { name: 'Schöme', pose: 'sitzt', action: 'sitzt. Ramo hört zu und wendet sich Schöme zu' },
  ],
  'Schöme',
  'sitzt. Ramo hört zu und wendet sich Schöme zu',
)
if (shownField.includes('hört')) fail('das Feld zeigt Schöme nicht Ramos Satz')

if (leaves[1]?.people.some((person) => person.name === 'Schöme')) fail('wer geht, ist weg')
if (!leaves[1]?.people.some((person) => person.name === 'Ramo')) fail('wer bleibt, bleibt')

const speech = ruleScenePlan({
  lines: [
    lines[0],
    {
      panelId: 'b2',
      sectionId: 'park',
      kind: 'speech',
      lineText: 'Gehen wir in die Küche?',
      actionText: '',
      speaker: 'Ramo',
    },
  ],
  places,
  cast,
})
if (speech[1]?.placeKey !== 'sec:park') fail('ein gesprochener Satz wechselt den Ort nicht')
if (speech[1]?.people.find((person) => person.name === 'Ramo')?.pose !== 'sitzt') {
  fail('wer nur spricht, bleibt sitzen')
}

const still = ruleScenePlan({
  lines: [
    lines[0],
    {
      panelId: 'b2',
      sectionId: 'park',
      kind: 'narrator',
      lineText: 'Ramo lacht.',
      actionText: '',
      speaker: '',
    },
  ],
  places,
  cast,
})
if (still[1]?.people.find((person) => person.name === 'Ramo')?.pose !== 'sitzt') {
  fail('ein Name ohne neue Pose lässt das Sitzen')
}
const shown = formatPlanActions([{ name: 'Ramo', pose: 'sitzt', action: 'schaut zu Schöme' }])
const parsed = parsePlanPeople('Ramo', shown, cast)
if (parsed[0]?.pose !== 'sitzt' || !parsed[0]?.action.includes('schaut zu Schöme')) {
  fail('Pose und Handlung bleiben in der Tabelle')
}

const read = normalizeScenePlan(
  {
    bilder: [
      {
        id: 'b1',
        ort: 'Park',
        personen: [
          { name: 'Ramo', pose: 'sitzt', handlung: 'sitzt auf der Bank, schaut zu Schöme' },
          { name: 'Mama', pose: 'steht', handlung: 'winkt' },
        ],
      },
      { id: 'b2', ort: 'Im Park', personen: [] },
    ],
  },
  plan,
  places,
  cast,
)
const read1 = read.find((row) => row.panelId === 'b1')
if (read1?.people.length !== 1 || read1.people[0]?.name !== 'Ramo' || read1.people[0]?.pose !== 'sitzt') {
  fail('erfundene Personen fallen weg')
}
if (!read1.people[0]?.action.includes('schaut zu Schöme')) fail('die Handlung bleibt')
if (read.find((row) => row.panelId === 'b2')?.people.length !== 0) fail('eine leere Zeile bleibt leer')
if (read.find((row) => row.panelId === 'b3')?.placeKey !== 'sec:kueche') fail('ein fehlendes Bild nimmt die Regel')

function bare(id: string, extra: Partial<FilmStoryboardPanel> = {}): FilmStoryboardPanel {
  return {
    id,
    sceneId: 's',
    sceneIndex: 0,
    panelIndex: 0,
    sectionId: 'park',
    lineIds: [],
    caption: '',
    imageCue: '',
    soundCue: '',
    speechCue: '',
    settingHint: '',
    placements: [],
    background: { hint: '', match: 'missing', matchNoteDe: '' },
    ...extra,
  }
}

const linked = planLinesFromBoard(
  {
    sections: [
      {
        id: 'park',
        title: 'Im Park',
        lines: [
          { id: 'l1', kind: 'narrator' as const, speaker: '', text: lines[0].lineText, nativeText: lines[0].lineText },
          { id: 'l2', kind: 'speech' as const, speaker: 'Ramo', text: 'Schön hier.', nativeText: 'Schön hier.' },
        ],
      },
      {
        id: 'kueche',
        title: 'In der Küche',
        lines: [
          { id: 'l3', kind: 'narrator' as const, speaker: '', text: 'Später kocht Ramo Tee.', nativeText: 'Später kocht Ramo Tee.' },
        ],
      },
    ],
  },
  {
    version: 1,
    panels: [
      bare('b1', { sectionId: 'park', lineIds: ['l1'], imageCue: lines[0].actionText }),
      bare('b2', { sectionId: 'park', lineIds: ['l2'] }),
      bare('b3', { sectionId: 'kueche', lineIds: ['l3'] }),
    ],
  } as FilmStoryboard,
)
const fromBoard = ruleScenePlan({ lines: linked, places, cast })
if (fromBoard[2]?.placeKey !== 'sec:kueche' || fromBoard[2]?.people.map((person) => person.name).join() !== 'Ramo') {
  fail('die Zeile des Bildes gilt auch im neuen Abschnitt')
}

const rooms = [{ key: 'sec:park', label: 'Im Park', imageUrl: 'park.png' }]
const both = {
  panelId: 'b1',
  placeKey: 'sec:park',
  people: [
    { name: 'Ramo', pose: 'sitzt' as const, action: 'sitzt auf der Bank' },
    { name: 'Schöme', pose: 'sitzt' as const, action: 'sitzt auf der Bank' },
  ],
}
const placed = applyPlanToPanel(bare('b1'), both, places, rooms, [])
if (placed.stagePlaceKey !== 'sec:park' || placed.background.imageUrl !== 'park.png') fail('der Ort wechselt den Hintergrund')
if (placed.placements.map((person) => `${person.name} ${person.poseId}`).join('|') !== 'Ramo sitting|Schöme sitting') {
  fail('beide kommen auf die Bühne')
}
const withRamo = applyPlanToPanel(
  bare('b1', {
    placements: [
      {
        name: 'Ramo',
        poseId: 'standing-front',
        poseHint: 'steht',
        depth: 'mid',
        x: 50,
        y: 70,
        scale: 1,
        flip: false,
        imageUrl: 'ramo-steht.png',
        match: 'reuse',
        matchNoteDe: '',
      },
    ],
  }),
  both,
  places,
  rooms,
  [{ name: 'Schöme', sitzt: { imageUrl: 'schoeme-sitzt.png', assetId: 's' } }],
)
const ramo = withRamo.placements.find((person) => person.name === 'Ramo')
const schoeme = withRamo.placements.find((person) => person.name === 'Schöme')
if (ramo?.imageUrl !== 'ramo-steht.png' || ramo.poseId !== 'sitting') fail('Ramo bleibt sichtbar und setzt sich')
if (schoeme?.imageUrl !== 'schoeme-sitzt.png' || schoeme.poseId !== 'sitting') fail('Schöme kommt dazu')

const pretty = bare('b2', {
  stageBeautifyUrl: 'schon.png',
  background: { hint: 'Küche', imageUrl: 'kueche.png', match: 'reuse', matchNoteDe: '' },
})
const hand = bare('b3', {
  placements: [
    {
      name: 'Ramo',
      poseId: 'standing-front',
      poseHint: 'steht',
      depth: 'mid',
      x: 12,
      y: 80,
      scale: 1,
      flip: false,
      match: 'missing',
      matchNoteDe: '',
      layoutLocked: true,
    },
  ],
})
if (stageWasTouched(pretty) !== 'verschönert' || stageWasTouched(hand) !== 'von Hand') fail('verschönert und von Hand')
const board = { panels: [pretty, hand] } as FilmStoryboard
const question = touchedPlanQuestion(board, [
  { ...both, panelId: 'b2' },
  { ...both, panelId: 'b3' },
])
if (!question.includes('Bild 1') || !question.includes('verschönert') || !question.includes('von Hand')) {
  fail(`die Rückfrage nennt die Bilder, es ist: ${question}`)
}
const kept = applyPlanToBoard(
  [pretty],
  [{ ...both, panelId: 'b2' }],
  places,
  rooms,
  () => ({ name: 'Ramo' }),
  { includeTouched: false },
)
if (kept[0]?.background.imageUrl !== 'kueche.png' || kept[0]?.stageBeautifyUrl !== 'schon.png') {
  fail('ein verschönertes Bild bleibt, bis man es ändern will')
}
const changed = applyPlanToBoard(
  [pretty],
  [{ ...both, panelId: 'b2' }],
  places,
  rooms,
  () => ({ name: 'Ramo' }),
  { includeTouched: true },
)
if (changed[0]?.stagePlaceKey !== 'sec:park' || changed[0]?.stageBeautifyUrl !== 'schon.png') {
  fail('nach der Rückfrage wechselt die Bühne, das schöne Bild bleibt')
}

if (!SCENE_PLAN_RULES.includes('bleibt da') || !SCENE_PLAN_RULES.includes('Ort gilt')) {
  fail('die Regel steht im Auftrag')
}
const lib = readFileSync(new URL('../lib/film-stage-plan.ts', import.meta.url), 'utf8')
const readFn = lib.slice(lib.indexOf('export async function readFilmScenePlan'), lib.indexOf('export async function saveFilmScenePlan'))
if (!readFn.includes('chatJson') || lib.includes('paintGeminiParts')) fail('ein Text-Aufruf, keine Bild-KI')
if (readFn.split('chatJson').length !== 2) fail('die Geschichte wird einmal gelesen')
const suggest = readFileSync(new URL('../lib/film-stage-suggest.ts', import.meta.url), 'utf8')
if (suggest.includes('chatJson') || suggest.includes('paintGeminiParts') || !suggest.includes('ruleScenePlan')) {
  fail('der Vorschlag pro Zeile bleibt ohne KI und merkt sich, wer da ist')
}
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const readAt = api.indexOf("route === 'film-stage-plan'")
const saveAt = api.indexOf("route === 'film-stage-plan-save'")
const applyAt = api.indexOf("route === 'film-stage-plan-apply'")
if (readAt < 0 || saveAt < 0 || applyAt < 0) fail('die Wege fehlen')
if (!api.slice(readAt, saveAt).includes('gateAi')) fail('Lesen verbraucht einen Text-Aufruf')
const afterApply = api.indexOf('if (route ===', applyAt + 20)
if (api.slice(saveAt, applyAt).includes('gateAi') || api.slice(applyAt, afterApply).includes('gateAi')) {
  fail('Speichern und Anwenden verbrauchen keine KI-Punkte')
}
const page = readFileSync(new URL('../src/story/FilmScenePlan.tsx', import.meta.url), 'utf8')
if (!page.includes('Auf alle Bühnen anwenden') || !page.includes('Geschichte einmal lesen')) fail('die Knöpfe fehlen')
if (!page.includes('Auch diese ändern') || !page.includes('Diese behalten')) fail('die Rückfrage fehlt')
const planDoc = readFileSync(new URL('../docs/ZEBLA_PLAN.md', import.meta.url), 'utf8')
if (!planDoc.includes('Szenenplan') || !planDoc.includes('Prüfschleife')) fail('der Plan nennt den Szenenplan')

console.log('OK scene-plan')
