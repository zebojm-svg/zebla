/**
 * Fünf Schritte: Status und Kosten. Ohne KI.
 * Aufruf: npx tsx scripts/check-film-workflow.ts
 * Mit Firebase: dieselben drei Geschichten wie die Aufsicht-Regie.
 */
import {
  formatRappenDe,
  PRICE_RAPPEN,
  timesPrice,
} from '../shared/price-table.ts'
import {
  livingCostFromJobs,
  missingVoiceTakes,
  scenePictureStatus,
  storyWorkflow,
} from '../shared/film-workflow.ts'
import { MIMIC_FACE_RAPPEN } from '../shared/film-kamera-regie.ts'
import { REGIE_ROUND_RAPPEN, REGIE_VISION_RAPPEN } from '../shared/film-regie-aufsicht.ts'
import {
  classifyGoogleAiError,
  GOOGLE_BUSY_DE,
  GOOGLE_CREDIT_DE,
  GOOGLE_MONTH_CAP_DE,
  googleCreditMessageDe,
} from '../shared/google-credit.ts'
import { boardFollowsDialog, type FilmStoryboard, type FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import type { Dialog } from '../shared/types.ts'
import { livingJobs } from '../shared/film-mimic.ts'
import { storyTextHash } from '../shared/film-story-stamp.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (PRICE_RAPPEN.imageLite1k !== MIMIC_FACE_RAPPEN) fail('Lite-Preis ist Mimik')
if (PRICE_RAPPEN.textPro !== REGIE_ROUND_RAPPEN) fail('Pro-Preis ist Aufsicht-Regie')
if (PRICE_RAPPEN.regieVision !== REGIE_VISION_RAPPEN) fail('Bild-Blick steht in der Preistabelle')
if (PRICE_RAPPEN.imageGood4k !== 15) fail('4K-Bild 15 Rappen')
if (PRICE_RAPPEN.peopleLook !== 1) fail('Personensuche 1 Rappen')
if (PRICE_RAPPEN.upload !== 0) fail('Upload kostet nichts')
if (PRICE_RAPPEN.mouth4k !== 15) fail('Mund 4K 15 Rappen')
if (formatRappenDe(75) !== 'ca. 75 Rp.') fail('Rappen-Text')
if (formatRappenDe(120) !== 'ca. 1,20 Fr.') fail('Franken-Text')
if (timesPrice(5, 'imageGood4k') !== 75) fail('5 Grundbilder 75 Rappen')

if (classifyGoogleAiError('402 Payment Required') !== 'empty') fail('402 ist Guthaben leer')
if (googleCreditMessageDe('402') !== GOOGLE_CREDIT_DE) fail('402-Meldung')
if (classifyGoogleAiError('429 Too Many Requests') !== 'busy') fail('429 Rate ist überlastet')
if (googleCreditMessageDe('429 Too Many Requests') !== GOOGLE_BUSY_DE) fail('429-Meldung überlastet')
if (classifyGoogleAiError('429 resource_exhausted spending cap') !== 'monthCap') fail('429 spending ist Monatslimit')
if (googleCreditMessageDe('429 resource_exhausted') !== GOOGLE_MONTH_CAP_DE) fail('429 quota ist Monatslimit')

const empty: Dialog = {
  id: 'neu',
  title: '',
  targetLanguage: 'fr',
  sourceLanguage: 'de',
  sections: [{ id: 's1', title: 'Szene', lines: [] }],
} as Dialog

const emptyGuide = storyWorkflow(empty, null)
if (emptyGuide.steps.find((s) => s.id === 'story')?.state !== 'open') fail('leere Geschichte: Text offen')
if (emptyGuide.next?.action !== 'write') fail('leere Geschichte: als Nächstes Dialog')
if (emptyGuide.next?.rappen !== 0) fail('Dialog daraus machen kostet nichts')
if (emptyGuide.prepareTotal.rappen < PRICE_RAPPEN.textPro) fail('Alles vorbereiten hat Text-Preis')

const told: Dialog = {
  ...empty,
  id: 'text',
  sections: [
    {
      id: 's1',
      title: 'Park',
      lines: [
        { id: 'l1', speaker: 'Anna', text: '', nativeText: 'Hallo.', kind: 'speech' },
        { id: 'l2', speaker: 'Ben', text: '', nativeText: 'Hallo du.', kind: 'speech' },
      ],
    },
  ],
} as Dialog
const toldGuide = storyWorkflow(told, null)
if (toldGuide.steps.find((s) => s.id === 'story')?.state !== 'done') fail('mit Text: Geschichte fertig')
if (toldGuide.next?.action !== 'prepare') fail('mit Text: als Nächstes vorbereiten')
if (!toldGuide.next?.labelDe.includes('ca.')) fail('nächster Knopf nennt ca.')

const panel = (id: string, extra?: Partial<FilmStoryboardPanel>): FilmStoryboardPanel =>
  ({
    id,
    sceneId: 's1',
    sceneIndex: 0,
    panelIndex: 0,
    sectionId: 's1',
    lineIds: ['l1'],
    caption: 'Hallo.',
    imageCue: '',
    soundCue: '',
    speechCue: '',
    settingHint: '',
    placements: [],
    background: { hint: '', match: 'missing', matchNoteDe: '' },
    ...extra,
  }) as FilmStoryboardPanel

const paintedBoard: FilmStoryboard = {
  version: 1,
  source: 'rules',
  scenes: [{ id: 's1', title: 'Park', panelIds: ['p1'] }],
  panels: [
    panel('p1', {
      stageSceneBaseUrl: 'https://example.com/base.png',
      stagePeopleBoxes: [
        { name: 'Anna', head: { x: 0.2, y: 0.1, w: 0.1, h: 0.1 }, body: { x: 0.15, y: 0.1, w: 0.2, h: 0.6 } },
      ],
    }),
  ],
} as FilmStoryboard

const painted: Dialog = {
  ...told,
  filmStoryboard: paintedBoard,
  stageScenePlan: { source: 'gelesen', rows: [] },
  stagePlaces: [{ key: 'park', label: 'Park' }],
  stageRooms: [{ key: 'park', imageUrl: 'https://example.com/park.png' }],
  stageLooks: [
    { name: 'Anna', appearance: 'Kind, braune Haare' },
    { name: 'Ben', appearance: 'Kind, blonde Haare' },
  ],
  stageFigures: [
    { name: 'Anna', sheetUrl: 'https://example.com/anna.png', poses: [] },
    { name: 'Ben', sheetUrl: 'https://example.com/ben.png', poses: [] },
  ],
} as Dialog

const paintedGuide = storyWorkflow(painted, paintedBoard)
if (paintedGuide.steps.find((s) => s.id === 'pictures')?.state !== 'done') {
  fail(`Bilder sollten fertig sein: ${paintedGuide.steps.find((s) => s.id === 'pictures')?.reason}`)
}
const scene = scenePictureStatus(painted, paintedBoard, 's1')
if (scene.action !== 'done') fail(`Szene sollte fertig sein: ${scene.reason}`)

const captionBoard: FilmStoryboard = {
  ...paintedBoard,
  panels: paintedBoard.panels.map((item) =>
    item.id === 'p1'
      ? { ...item, caption: 'Julien und Tara schlendern durch den Weihnachtsmarkt.' }
      : item,
  ),
}
const captionGuide = storyWorkflow(painted, captionBoard)
if (captionGuide.steps.find((s) => s.id === 'pictures')?.state === 'stale') {
  fail('Caption ohne Stempel ist nicht veraltet')
}

const changedNoStamp: Dialog = {
  ...painted,
  sections: [
    {
      id: 's1',
      title: 'Park',
      lines: [
        { id: 'l1', speaker: 'Anna', text: '', nativeText: 'Ganz anderer Satz.', kind: 'speech' },
        { id: 'l2', speaker: 'Ben', text: '', nativeText: 'Hallo du.', kind: 'speech' },
      ],
    },
  ],
} as Dialog
const noStampGuide = storyWorkflow(changedNoStamp, paintedBoard)
if (noStampGuide.steps.find((s) => s.id === 'pictures')?.state === 'stale') {
  fail('ohne Stempel nicht veraltet')
}
if (noStampGuide.steps.find((s) => s.id === 'mimic')?.state === 'stale') {
  fail('Mimik ohne Stempel nicht veraltet')
}
if (noStampGuide.steps.find((s) => s.id === 'translate')?.state === 'stale') {
  fail('Übersetzung ohne Stempel nicht veraltet')
}

const otherSceneBoard: FilmStoryboard = {
  ...paintedBoard,
  panels: paintedBoard.panels.map((item) => ({ ...item, sceneId: 'andere', sectionId: 'andere', lineIds: ['x'] })),
}
if (boardFollowsDialog(otherSceneBoard, painted)) fail('Board folgt dem Dialog hier nicht')
const followGuide = storyWorkflow(painted, otherSceneBoard)
if (followGuide.steps.find((s) => s.id === 'pictures')?.state === 'stale') {
  fail('boardFollowsDialog=false ist nicht alles veraltet')
}

const stampedBoard: FilmStoryboard = {
  ...paintedBoard,
  panels: paintedBoard.panels.map((item) =>
    item.id === 'p1' ? { ...item, storyStamp: { l1: storyTextHash('Hallo.') } } : item,
  ),
}
const matchGuide = storyWorkflow(painted, stampedBoard)
if (matchGuide.steps.find((s) => s.id === 'pictures')?.state === 'stale') {
  fail('passender Stempel ist nicht veraltet')
}

const staleDialog: Dialog = {
  ...painted,
  sections: [
    {
      id: 's1',
      title: 'Park',
      lines: [
        { id: 'l1', speaker: 'Anna', text: '', nativeText: 'Ganz anderer Satz.', kind: 'speech' },
        { id: 'l2', speaker: 'Ben', text: '', nativeText: 'Hallo du.', kind: 'speech' },
      ],
    },
  ],
} as Dialog
const staleGuide = storyWorkflow(staleDialog, stampedBoard)
const picStep = staleGuide.steps.find((s) => s.id === 'pictures')
if (picStep?.state !== 'stale') fail('geänderter Text mit Stempel macht Bilder veraltet')
if (!picStep?.stale?.lines.includes('l1')) fail('veraltet nennt die Zeile')
if (picStep.stale?.lines.includes('l2')) fail('unberührte Zeile bleibt')
if (staleGuide.steps.find((s) => s.id === 'mimic')?.state !== 'stale') fail('Mimik folgt dem Text-Stempel')

const living = livingJobs([
  { name: 'Anna', mood: 'spricht', url: 'https://example.com/a.png' },
  { name: 'Anna', mood: 'hoert', url: 'https://example.com/b.png' },
])
const livingCost = livingCostFromJobs([
  ...living,
  { name: 'Anna', mood: 'spricht', part: 'mouth' },
])
if (livingCost.mouths !== 1) fail('ein Mund in der Summe')
if (livingCost.rappen < PRICE_RAPPEN.mouth4k) fail('Mund 4K steht in der Summe')

if (missingVoiceTakes(told) !== 0) fail('ohne Zielsprache keine Stimmen-Kosten')
const translated: Dialog = {
  ...told,
  sections: [
    {
      id: 's1',
      title: 'Park',
      lines: [
        { id: 'l1', speaker: 'Anna', text: 'Bonjour.', nativeText: 'Hallo.', kind: 'speech' },
        { id: 'l2', speaker: 'Ben', text: 'Salut.', nativeText: 'Hallo du.', kind: 'speech' },
      ],
    },
  ],
} as Dialog
if (missingVoiceTakes(translated) !== 2) fail('zwei Sprachzeilen ohne Stimme')

const LIVE: Array<[string, string]> = [
  ['2m18qOrApOPIyrpAIlZX', 'Le Cadeau Malentendu'],
  ['ZjHRJouvWI33PAGFOfQI', 'Le Cadeau Malentendu (Jugendliche)'],
  ['wCV13vbBCiQLjaEHTeki', 'Tee im Park'],
]

function dialogFromSnap(id: string, data: Record<string, unknown>): Dialog {
  return {
    id,
    sections: Array.isArray(data.sections) ? data.sections : [],
    filmPrompt: typeof data.filmPrompt === 'string' ? data.filmPrompt : '',
    filmInventory: data.filmInventory ?? null,
    stageLooks: data.stageLooks ?? null,
    stagePlaces: data.stagePlaces ?? null,
    stageRooms: data.stageRooms ?? null,
    stageFigures: data.stageFigures ?? null,
    stageScenePlan: data.stageScenePlan ?? null,
    stageShotPlan: data.stageShotPlan ?? null,
    stageStyleSentence: data.stageStyleSentence ?? null,
    speakerVoices: data.speakerVoices ?? undefined,
    speakerProfiles: data.speakerProfiles ?? undefined,
    filmStoryboard: data.filmStoryboard ?? null,
    regieReport: data.regieReport ?? null,
    sourceLanguage: typeof data.sourceLanguage === 'string' ? data.sourceLanguage : 'de',
    targetLanguage: typeof data.targetLanguage === 'string' ? data.targetLanguage : 'fr',
    title: typeof data.title === 'string' ? data.title : id,
  } as Dialog
}

async function live() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    console.log('Live-Daten nicht geladen (keine Firebase-Zugangsdaten).')
    return
  }
  const { adminDb } = await import('../lib/firebase-admin.ts')
  for (const [id, label] of LIVE) {
    const snap = await adminDb().collection('dialogs').doc(id).get()
    if (!snap.exists) {
      console.log(`${label} (${id}): nicht in der Datenbank`)
      continue
    }
    const dialog = dialogFromSnap(id, (snap.data() ?? {}) as Record<string, unknown>)
    const guide = storyWorkflow(dialog)
    const line = guide.steps.map((s) => `${s.id}:${s.state}`).join(' · ')
    const next = guide.next ? `${guide.next.labelDe} (${guide.next.rappen} Rp.)` : '—'
    console.log(`\n${label}: ${line}`)
    console.log(`nächster: ${next}`)
    for (const step of guide.steps) {
      if (step.state === 'stale' && step.stale) {
        console.log(
          `  veraltet ${step.id}: Zeilen ${step.stale.lines.length}, Bilder ${step.stale.pictures.length}, Stimmen ${step.stale.voices.length}`,
        )
      }
    }
    if (guide.regieQuestions) console.log(`  Regie: ${guide.regieQuestions} Fragen`)
    const by = Object.fromEntries(guide.steps.map((s) => [s.id, s.state]))
    if (id === 'ZjHRJouvWI33PAGFOfQI') {
      if (by.pictures !== 'done') fail(`Jugendliche pictures=${by.pictures}`)
      if (by.mimic !== 'open') fail(`Jugendliche mimic=${by.mimic}`)
      if (by.translate !== 'done') fail(`Jugendliche translate=${by.translate}`)
      if (by.audio !== 'done') fail(`Jugendliche audio=${by.audio}`)
    }
    if (id === 'wCV13vbBCiQLjaEHTeki') {
      if (by.pictures !== 'done') fail(`Park pictures=${by.pictures}`)
      if (by.mimic !== 'open') fail(`Park mimic=${by.mimic}`)
      if (by.translate !== 'done') fail(`Park translate=${by.translate}`)
      if (by.audio !== 'done') fail(`Park audio=${by.audio}`)
    }
    if (id === '2m18qOrApOPIyrpAIlZX') {
      const stale = guide.steps.filter((s) => s.state === 'stale').map((s) => s.id)
      if (stale.length) fail(`Le Cadeau veraltet: ${stale.join(', ')}`)
    }
  }
}

console.log(
  'OK: Preistabelle, leere Geschichte, Stempel für veraltet, Mund 4K, Google-Fehler getrennt.',
)
void live().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
