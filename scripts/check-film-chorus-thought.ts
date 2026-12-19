/**
 * Chor-Besetzung, Gedanken-Erkennung, Gedankenblase. Ohne Schlüssel.
 * Aufruf: npx tsx scripts/check-film-chorus-thought.ts
 */
import { readFileSync } from 'node:fs'
import { chorusSpeakers, chorusVoiceMix, JUGENDLICHE_DIALOG_ID } from '../shared/chorus.ts'
import { PARK_KITCHEN_DIALOG_ID } from '../shared/film-stage-plan.ts'
import {
  promptMarksThought,
  thoughtBubbleLayout,
  thoughtBubbleOnFace,
  thoughtBubbleText,
} from '../shared/thought.ts'
import type { Dialog } from '../shared/types.ts'
import type { FilmPlacement, FilmStoryboardPanel } from '../shared/film-storyboard.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function line(id: string, speaker: string, text: string) {
  return { id, speaker, kind: 'speech' as const, text, nativeText: text }
}

function person(name: string, x: number): FilmPlacement {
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

function panel(id: string, sceneId: string, sectionId: string, lineId: string, names: string[]): FilmStoryboardPanel {
  return {
    id,
    sceneId,
    sceneIndex: 1,
    panelIndex: 1,
    sectionId,
    lineIds: [lineId],
    caption: '',
    imageCue: '',
    soundCue: '',
    speechCue: '',
    settingHint: '',
    stagePlaceKey: `sec:${sectionId}`,
    placements: names.map((name, index) => person(name, 12 + index * 20)),
    background: { hint: '', match: 'missing', matchNoteDe: '' },
  }
}

const names = ['Julien', 'Tara', 'Mama', 'Papa']
const chorusLine = line('end', 'Alle zusammen', 'Merci beaucoup !')
const jugendliche = {
  id: JUGENDLICHE_DIALOG_ID,
  userId: 'check',
  title: 'Le Cadeau Malentendu (Jugendliche)',
  sourceLanguage: 'de',
  targetLanguage: 'fr',
  length: 'medium' as const,
  createdAt: '',
  updatedAt: '',
  sections: [
    {
      id: 's1',
      title: 'Anfang',
      lines: [line('j', 'Julien', 'Salut'), line('t', 'Tara', 'Salut')],
    },
    {
      id: 's2',
      title: 'Schluss',
      lines: [chorusLine],
    },
  ],
  filmStoryboard: {
    version: 1 as const,
    source: 'rules' as const,
    scenes: [{ id: 'sc2', title: 'Schluss', noteDe: '' }],
    updatedAt: '',
    panels: [panel('p-end', 'sc2', 's2', 'end', names)],
  },
  stageScenePlan: {
    source: 'regel' as const,
    rows: [
      {
        panelId: 'p-end',
        placeKey: 'sec:s2',
        people: names.map((name) => ({ name, pose: 'steht' as const, action: '' })),
      },
    ],
  },
} as Dialog

const choir = chorusSpeakers(jugendliche, chorusLine)
if (choir.join(',') !== names.join(',')) {
  fail(`Schluss-Chor Jugendliche: ${choir.join(', ') || 'leer'} (erwartet ${names.join(', ')})`)
}

const park = {
  id: PARK_KITCHEN_DIALOG_ID,
  userId: 'check',
  title: 'Tee im Park',
  sourceLanguage: 'de',
  targetLanguage: 'fr',
  length: 'short' as const,
  createdAt: '',
  updatedAt: '',
  sections: [
    {
      id: 'park',
      title: 'Im Park',
      lines: [line('a', 'Ramo', 'Tee?'), line('b', 'Schöme', 'Gern.')],
    },
  ],
} as Dialog
if (chorusSpeakers(park, park.sections[0]!.lines[0]!).length) fail('Tee im Park hat keinen Chor')
if (chorusSpeakers(park, park.sections[0]!.lines[1]!).length) fail('Tee im Park hat keinen Chor (Schöme)')

const prompt = 'Julien denkt: Das darf niemand hören.'
if (!promptMarksThought(prompt, 'Julien', 'Das darf niemand hören.')) {
  fail('Gedanken-Erkennung aus «Julien denkt: …»')
}
if (promptMarksThought(prompt, 'Tara', 'Das darf niemand hören.')) {
  fail('Gedanke gilt nur für die denkende Person')
}

const head = { x: 0.42, y: 0.28, w: 0.12, h: 0.16 }
const bubble = thoughtBubbleLayout(head, 'Merci')
if (bubble.y + bubble.h > 1 || bubble.x < 0 || bubble.x + bubble.w > 1 || bubble.y < 0) {
  fail('Blase ragt aus dem Bild')
}
if (bubble.y >= head.y) fail('Blase sitzt nicht über dem Kopf')
const topHead = thoughtBubbleLayout({ x: 0.4, y: 0.01, w: 0.14, h: 0.12 }, 'Hallo')
if (topHead.y < 0.02) fail('Blase oben aus dem Bild')
if (topHead.y + topHead.h > 1) fail('Blase oben rutscht aus dem Bild')
const shortThought = 'On a vraiment encore besoin d\'un cadeau pour maman et papa !'
if (thoughtBubbleText(shortThought) !== shortThought) fail('Gedanke bis 90 Zeichen steht ganz in der Blase')
const longThought = thoughtBubbleText('Ein sehr langer Satz, der nicht in die Blase passt und immer weiter und weiter geht, bis niemand mehr mitliest')
if (!longThought.endsWith(' …') || longThought.length > 90) fail('langer Satz wird am Wortende gekürzt')
if (thoughtBubbleText('') !== '…') fail('leerer Gedanke wird zu …')
const face = thoughtBubbleOnFace('Ja')
if (face.y < 0.02 || face.y + face.h > 1) fail('Nah-Blase im Bild')

const mix = [0, 1, 2, 3].map((index) => chorusVoiceMix(index, 4))
const sum = mix.reduce((n, item) => n + item.gain, 0)
if (sum > 1) fail(`Chor-Summe ${sum} ist lauter als eine Stimme`)
if (mix.some((item) => item.delaySec < 0 || item.delaySec > 0.12)) fail('Versatz 0–120 ms')

const audio = readFileSync(new URL('../lib/dialog-audio.ts', import.meta.url), 'utf8')
if (!audio.includes('chorusAudio') || !audio.includes('chorusSpeakers')) fail('Audio erzeugt Chor-Fassungen')
if (!audio.includes('thoughtSpeechDirection')) fail('Gedanke spricht mit weicher Regie')

const reader = readFileSync(new URL('../src/hooks/useSpeechReader.ts', import.meta.url), 'utf8')
if (!reader.includes('scheduleSpokenMix')) fail('Abspielen mischt Chor und Gedanken')
if (!reader.includes('foley') || !reader.includes('thought')) fail('Gedanken-Pad aus der Bibliothek')
if (reader.includes('createOscillator')) fail('Abspielen erfindet keinen Ton')

const mixSrc = readFileSync(new URL('../src/utils/mixSpokenLine.ts', import.meta.url), 'utf8')
if (!mixSrc.includes('createConvolver')) fail('Gedanke braucht Hall')
if (!mixSrc.includes('lowpass')) fail('Gedanke braucht Tiefpass')
if (mixSrc.includes('createOscillator')) fail('kein synthetisierter Ton im Mix')

const media = readFileSync(new URL('../src/utils/exportDialogMedia.ts', import.meta.url), 'utf8')
if (!media.includes('renderSpokenLine')) fail('Export mischt Chor')
if (!media.includes('drawThoughtBubble') && !media.includes('slide.bubble')) fail('Export zeichnet die Blase')
if (!media.includes("audio('foley', 'thought')")) fail('Export nimmt den Bibliotheks-Schimmer')

const play = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
if (!play.includes('thoughtBubbleForWatch') || !play.includes('thought-cloud')) {
  fail('Abspielen zeigt die Gedankenblase')
}

const editor = readFileSync(new URL('../src/pages/DialogEditorPage.tsx', import.meta.url), 'utf8')
if (!editor.includes('editor.thought') || !editor.includes('saveLineThought')) {
  fail('Text-Seite hat den Schalter Gedanke')
}

const chip = readFileSync(new URL('../src/story/FoleyChip.tsx', import.meta.url), 'utf8')
if (!chip.includes("kind !== 'thought'")) fail('Gedanken-Schimmer steht nicht bei den Bild-Geräuschen')

const cost = readFileSync(new URL('../src/lib/costEstimates.ts', import.meta.url), 'utf8')
if (!cost.includes('spokenVoiceCount') && !cost.includes('spokenTakes')) fail('Kosten zählen Chor-Stimmen')

const scene = readFileSync(new URL('../shared/film-stage-scene.ts', import.meta.url), 'utf8')
if (!scene.includes("'denkt'") || !scene.includes('lineIsThought')) fail('Kamera bei Gedanken: Mimik denkt')

console.log('OK: Chor-Besetzung, Gedanken, Blase')
