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
  mergePlanDrafts,
  holdArrivals,
  normalizeScenePlan,
  panelsBeforeArrival,
  personArrives,
  phoneOnlyNames,
  planBilderFromAnswer,
  PARK_KITCHEN_DIALOG_ID,
  parsePlanPeople,
  personFieldAction,
  planLinesFromBoard,
  ruleScenePlan,
  stageWasTouched,
  touchedPlanQuestion,
  withParkKitchen,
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
      kind: 'action',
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
const ramoCalls = personFieldAction(
  [
    { name: 'Ramo', pose: 'steht', action: 'dreht sich zu Schöme und ruft ihm zu' },
    { name: 'Schöme', pose: 'steht', action: 'lehnt in der Tür und hört zu' },
  ],
  'Ramo',
  'steht',
)
if (ramoCalls !== 'dreht sich zu Schöme und ruft ihm zu') fail('die Handlung aus dem Plan kommt auf die Bühne')
const sideBySide = 'Lina und Noah stehen nebeneinander auf dem Schulhof'
const linaField = personFieldAction(
  [
    { name: 'Lina', pose: 'steht', action: sideBySide },
    { name: 'Noah', pose: 'steht', action: sideBySide },
  ],
  'Lina',
  'steht',
)
if (linaField !== sideBySide) fail('ein gemeinsamer Satz aus dem Plan ersetzt steht')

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
for (const written of [
  'Ramo: steht am Herd und holt Tassen hervor',
  'Ramo: steht. Ramo steht am Herd und holt Tassen hervor',
  'steht am Herd und holt Tassen hervor',
  'Ramo: steht\nam Herd und holt Tassen hervor',
]) {
  const people = parsePlanPeople('Ramo', written, cast)
  const again = formatPlanActions(people)
  if (!people[0]?.action.includes('Herd') || !people[0]?.action.includes('Tassen') || people[0]?.pose !== 'steht') {
    fail(`die Handlung bleibt ganz: ${written} → ${people[0]?.action}`)
  }
  if (!again.includes('Herd') || again.trim() === 'Ramo: steht') fail(`die Tabelle zeigt nur steht: ${again}`)
}

const kitchen = ruleScenePlan({
  lines: [
    {
      panelId: 'k1',
      sectionId: 'kueche',
      kind: 'narrator',
      lineText: 'In der Küche.',
      actionText: '',
      speaker: '',
    },
    {
      panelId: 'k2',
      sectionId: 'kueche',
      kind: 'action',
      lineText: 'Ramo steht am Herd und holt Tassen hervor.',
      actionText: '',
      speaker: '',
    },
    {
      panelId: 'k3',
      sectionId: 'kueche',
      kind: 'speech',
      lineText: 'Schöme, setz dich schon ins Wohnzimmer.',
      actionText: '',
      speaker: 'Ramo',
    },
    {
      panelId: 'k4',
      sectionId: 'kueche',
      kind: 'speech',
      lineText: 'Gleich.',
      actionText: '',
      speaker: 'Schöme',
    },
  ],
  places,
  cast,
})
const kitchenWho = (id: string) =>
  kitchen
    .find((row) => row.panelId === id)
    ?.people.map((person) => person.name)
    .join('|')
if (kitchenWho('k1') !== 'Ramo|Schöme' || kitchenWho('k2') !== 'Ramo|Schöme') {
  fail(`beide sind von Anfang an in der Küche, es ist ${kitchenWho('k1')} / ${kitchenWho('k2')}`)
}
const quote = kitchen.flatMap((row) => row.people.map((person) => person.action)).join(' ')
if (/setz dich/i.test(quote) || quote.includes('Gleich')) fail('ein Dialogsatz ist keine Handlung')
const ramoK2 = kitchen.find((row) => row.panelId === 'k2')?.people.find((person) => person.name === 'Ramo')
if (!ramoK2?.action.includes('Herd') || !ramoK2.action.includes('Tassen')) {
  fail(`Ramos Handlung am Herd bleibt, es ist ${ramoK2?.action}`)
}
const spoken = normalizeScenePlan(
  {
    bilder: [
      {
        id: 'b1',
        ort: 'In der Küche',
        personen: [{ name: 'Schöme', pose: 'steht', handlung: 'Setz dich schon ins Wohnzimmer' }],
      },
    ],
  },
  plan,
  places,
  cast,
  ['Setz dich schon ins Wohnzimmer.'],
)
if (/setz dich/i.test(spoken[0]?.people[0]?.action ?? '')) fail('die gelesene Handlung ist kein Dialogsatz')
const keptHerd = normalizeScenePlan(
  {
    bilder: [
      {
        id: 'b1',
        ort: 'Park',
        personen: [{ name: 'Ramo', pose: 'steht', handlung: 'steht am Herd und holt Tassen hervor' }],
      },
    ],
  },
  plan,
  places,
  cast,
)
if (!keptHerd[0]?.people[0]?.action.includes('Tassen')) fail('steht am Anfang frisst die Handlung nicht')

const ids = Array.from({ length: 14 }, (_, index) => `p${index + 1}`)
const broken = ids.map((id, index) => ({
  panelId: id,
  placeKey: index >= 8 ? 'sec:kueche' : 'sec:park',
  people:
    index === 8
      ? []
      : index >= 9 && index <= 11
        ? [{ name: 'Ramo', pose: 'steht' as const, action: 'steht' }]
        : index === 12
          ? [{ name: 'Schöme', pose: 'steht' as const, action: 'Setz dich schon ins Wohnzimmer' }]
          : index === 13
            ? [{ name: 'Ramo', pose: 'steht' as const, action: 'steht' }]
            : [{ name: 'Ramo', pose: 'sitzt' as const, action: 'sitzt auf der Bank' }],
}))
const fixed = withParkKitchen(PARK_KITCHEN_DIALOG_ID, broken, places, cast, ids)
const picture = (n: number) => fixed.find((row) => row.panelId === `p${n}`)
const nine = picture(9)
if (nine?.placeKey !== 'sec:kueche' || nine.people.map((person) => person.name).join('|') !== 'Ramo|Schöme') {
  fail('Bild 9 ist die Küche mit beiden')
}
if (nine?.people[0]?.action !== 'holt am Herd Tassen und Teedose hervor') fail('Ramo holt auf Bild 9 die Tassen')
if (picture(12)?.people[1]?.action !== 'lehnt in der Küchentür und schaut zu') fail('Schöme bleibt bis Bild 12 in der Tür')
if (picture(13)?.people[1]?.action !== 'lehnt in der Tür und hört zu') fail('Schöme hört auf Bild 13 zu')
if (!picture(14)?.people[1]?.action.includes('Wohnzimmer')) fail('Schöme geht auf Bild 14 Richtung Wohnzimmer')
if (picture(1)?.people[0]?.action !== 'sitzt auf der Bank') fail('der Park bleibt unverändert')
if (withParkKitchen('andere', broken, places, cast, ids) === broken) {
  /* andere Geschichten bleiben */
} else fail('nur die Park-Geschichte bekommt die Küche')
const same = withParkKitchen(PARK_KITCHEN_DIALOG_ID, fixed, places, cast, ids)
if (same !== fixed) fail('eine schon gesetzte Küche wird nicht überschrieben')

const open = { placeKey: 'sec:kueche', who: 'Ramo', actions: 'Ramo: steht am Herd und holt Tassen hervor' }
const savedDraft = { placeKey: 'sec:kueche', who: 'Ramo', actions: 'Ramo: steht' }
const merged = mergePlanDrafts({ a: savedDraft, b: savedDraft }, { a: open, b: savedDraft }, { a: savedDraft, b: savedDraft }, 'b')
if (merged.a?.actions !== open.actions) fail('eine ungespeicherte Zeile bleibt')
if (merged.b?.actions !== savedDraft.actions) fail('eine unveränderte Zeile lädt neu')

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
const master = applyPlanToBoard(
  [bare('g1'), bare('g2')],
  [
    { panelId: 'g1', placeKey: 'sec:kueche', people: [] },
    {
      panelId: 'g2',
      placeKey: 'sec:kueche',
      people: [
        { name: 'Ramo', pose: 'steht', action: 'füllt den Kessel an der Spüle' },
        { name: 'Schöme', pose: 'steht', action: 'lehnt in der Küchentür und schaut zu' },
      ],
    },
  ],
  places,
  rooms,
  (name) => ({ name }),
  { includeTouched: true },
)
if (master[0]?.placements.map((person) => person.name).join('|') !== 'Ramo|Schöme') {
  fail('das Grundbild bekommt alle Personen der Szene')
}
const onlyLater = applyPlanToBoard(
  [bare('g1'), bare('g2')],
  [
    { panelId: 'g1', placeKey: 'sec:kueche', people: [{ name: 'Ramo', pose: 'steht', action: 'steht' }] },
    { panelId: 'g2', placeKey: 'sec:kueche', people: [{ name: 'Schöme', pose: 'steht', action: 'steht' }] },
  ],
  places,
  rooms,
  (name) => ({ name }),
  { includeTouched: true, onlyPanelIds: ['g2'] },
)
if (onlyLater[0]?.placements.length !== 0 || onlyLater[1]?.placements[0]?.name !== 'Schöme') {
  fail('nur die genannten Bilder wechseln')
}

if (
  !SCENE_PLAN_RULES.includes('bleibt da') ||
  !SCENE_PLAN_RULES.includes('Ort gilt') ||
  !SCENE_PLAN_RULES.includes('nie eine Handlung') ||
  !SCENE_PLAN_RULES.includes('ersten Bild') ||
  !SCENE_PLAN_RULES.includes('Telefon') ||
  !SCENE_PLAN_RULES.includes('kommt die Treppe hoch') ||
  !SCENE_PLAN_RULES.includes('betritt')
) {
  fail('die Regel steht im Auftrag')
}
const phoneLines: PlanLine[] = [
  {
    panelId: 't1',
    sectionId: 'treppe',
    kind: 'narrator',
    lineText: 'Sami telefoniert im Treppenhaus mit seiner Mutter.',
    actionText: '',
    speaker: '',
  },
  {
    panelId: 't2',
    sectionId: 'treppe',
    kind: 'speech',
    lineText: 'Ich bin schon unterwegs.',
    actionText: '',
    speaker: 'Mutter',
  },
  {
    panelId: 'w1',
    sectionId: 'wohnung',
    kind: 'narrator',
    lineText: 'Frau Keller öffnet die Tür.',
    actionText: '',
    speaker: '',
  },
]
const phonePlan = ruleScenePlan({
  lines: phoneLines,
  places: [
    { key: 'sec:treppe', label: 'Treppenhaus' },
    { key: 'sec:wohnung', label: 'Wohnung Frau Keller' },
  ],
  cast: ['Sami', 'Mutter', 'Frau Keller'],
})
const onPicture = (id: string) => phonePlan.find((row) => row.panelId === id)?.people.map((person) => person.name) ?? []
if (phoneOnlyNames(phoneLines, ['Sami', 'Mutter', 'Frau Keller']).join(',') !== 'Mutter') {
  fail('die Mutter ist nur am Telefon')
}
if (onPicture('t1').includes('Mutter') || onPicture('t2').includes('Mutter')) {
  fail('die Mutter steht nicht auf dem Bild')
}
if (!onPicture('t1').includes('Sami')) fail('Sami bleibt im Treppenhaus')
if (!onPicture('w1').includes('Frau Keller')) fail('Frau Keller ist in der Wohnung')
const stairLines: PlanLine[] = [
  {
    panelId: 's1',
    sectionId: 'treppe',
    kind: 'narrator',
    lineText: 'Sami steht im Treppenhaus.',
    actionText: '',
    speaker: '',
  },
  {
    panelId: 's2',
    sectionId: 'treppe',
    kind: 'speech',
    lineText: 'Wo ist der Schlüssel?',
    actionText: '',
    speaker: 'Sami',
  },
  {
    panelId: 's3',
    sectionId: 'treppe',
    kind: 'narrator',
    lineText: 'Er sucht in den Taschen.',
    actionText: '',
    speaker: '',
  },
  {
    panelId: 's4',
    sectionId: 'treppe',
    kind: 'narrator',
    lineText: 'Da kommt Frau Keller die Treppe hoch.',
    actionText: '',
    speaker: '',
  },
]
const stairCast = ['Sami', 'Frau Keller']
const stair = ruleScenePlan({
  lines: stairLines,
  places: [{ key: 'sec:treppe', label: 'Treppenhaus' }],
  cast: stairCast,
})
const stairWho = (id: string) =>
  stair.find((row) => row.panelId === id)?.people.map((person) => person.name) ?? []
if (stairWho('s1').includes('Frau Keller') || stairWho('s3').includes('Frau Keller')) {
  fail('Frau Keller ist vor dem Ankommen nicht im Treppenhaus')
}
if (!stairWho('s1').includes('Sami') || !stairWho('s4').includes('Frau Keller') || !stairWho('s4').includes('Sami')) {
  fail('Sami bleibt, Frau Keller kommt ab der Zeile dazu')
}
if (!personArrives(stairLines[3]!, 'Frau Keller') || personArrives(stairLines[3]!, 'Sami')) {
  fail('nur Frau Keller kommt die Treppe hoch')
}
const earlySaved = holdArrivals(
  stair.map((row) => ({
    ...row,
    people: [
      { name: 'Sami', pose: 'steht' as const, action: 'steht' },
      { name: 'Frau Keller', pose: 'steht' as const, action: 'steht' },
    ],
  })),
  stairLines,
  stairCast,
)
if (earlySaved.find((row) => row.panelId === 's2')?.people.some((person) => person.name === 'Frau Keller')) {
  fail('ein gelesener Plan nimmt Frau Keller vor dem Ankommen wieder weg')
}
if (panelsBeforeArrival(stairLines, stair).join(',') !== 's1,s2,s3') {
  fail('die Bilder vor dem Ankommen sind Nah auf Sami')
}
const asList = planBilderFromAnswer([{ id: 't1' }])
const asBilder = planBilderFromAnswer({ bilder: [{ id: 't1' }, { id: 't2' }] })
const asNested = planBilderFromAnswer({ plan: { bilder: [{ id: 'w1' }] } })
const asEmpty = planBilderFromAnswer({ fehler: 'keine' })
if (asList.length !== 1 || asBilder.length !== 2 || asNested.length !== 1 || asEmpty.length !== 0) {
  fail('die Bilderliste kommt auch ohne den Schlüssel bilder')
}
const lib = readFileSync(new URL('../lib/film-stage-plan.ts', import.meta.url), 'utf8')
const readFn = lib.slice(lib.indexOf('export async function readFilmScenePlan'), lib.indexOf('export async function saveFilmScenePlan'))
if (!readFn.includes('chatJson') || lib.includes('paintGeminiParts')) fail('ein Text-Aufruf, keine Bild-KI')
if (readFn.split('chatJson').length !== 2) fail('die Geschichte wird einmal gelesen')
if (!readFn.includes('attempt < 2') || !readFn.includes('Die Antwort hatte keine Bilder')) {
  fail('eine leere Antwort wird einmal wiederholt und der Grund genannt')
}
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
if (
  (!page.includes('Auf alle Bühnen anwenden') && !page.includes('plan.applyAll')) ||
  (!page.includes('Geschichte einmal lesen') && !page.includes('plan.readOnce'))
) {
  fail('die Knöpfe fehlen')
}
if (!page.includes('mergePlanDrafts') || !page.includes('onFocus') || !page.includes('onBlur')) {
  fail('Entwürfe bleiben, gespeichert wird beim Verlassen')
}
if (!page.includes('parkKitchenPending')) fail('die Küche wird auf die Bühnen gelegt')
if (
  (!page.includes('Auch diese ändern') && !page.includes('plan.changeThese')) ||
  (!page.includes('Diese behalten') && !page.includes('plan.keepThese'))
) {
  fail('die Rückfrage fehlt')
}
const planDoc = readFileSync(new URL('../docs/ZEBLA_PLAN.md', import.meta.url), 'utf8')
if (!planDoc.includes('Szenenplan') || !planDoc.includes('Prüfschleife')) fail('der Plan nennt den Szenenplan')

console.log('OK scene-plan')
