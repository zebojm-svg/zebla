/**
 * Stand auf den vier Knöpfen, ohne Seite.
 * Aufruf: npx tsx scripts/check-film-step-status.ts
 */
import { readFileSync } from 'node:fs'
import { filmStepStatus } from '../shared/film-step-status.ts'
import type { Dialog } from '../shared/types.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const dialog = {
  sections: [
    {
      id: 'a',
      title: 'Park',
      lines: [
        { id: '1', speaker: 'Ramo', text: 'Hallo' },
        { id: '2', speaker: 'Amir', text: 'Ja' },
      ],
    },
  ],
  filmStoryboard: {
    version: 1,
    panels: [
      { stageBeautifyUrl: 'https://example.com/a.png' },
      { stageBeautifyUrl: '' },
      { stillUrl: 'https://example.com/b.png' },
    ],
  },
  speakerVoices: { Ramo: { gender: 'male', voiceName: 'de-DE-Wavenet-B' } },
} as Dialog

const status = filmStepStatus(dialog)
if (status.lines !== '2 Zeilen') fail(`Zeilen: ${status.lines}`)
if (status.pictures !== '1 von 3 verschönert') fail(`Bilder: ${status.pictures}`)
if (status.voices !== '1 von 2 Stimmen') fail(`Ton: ${status.voices}`)
if (status.play !== 'kann abspielen') fail(`Abspielen: ${status.play}`)

const empty = filmStepStatus({ sections: [], speakerVoices: {} } as Dialog)
if (empty.lines !== 'noch keine Zeile' || empty.pictures !== 'noch keine Bilder') {
  fail('leere Geschichte')
}
if (empty.voices !== 'noch keine Stimme' || empty.play !== 'noch nichts zum Abspielen') {
  fail('ohne Stimme und ohne Bild')
}

const nav = readFileSync(new URL('../src/story/FilmProjectNav.tsx', import.meta.url), 'utf8')
for (const label of ['1', 'Text', '2', 'Bilder', '3', 'Ton', '4', 'Abspielen', 'alle Sprachen', 'pro Sprache', 'Katalog']) {
  if (!nav.includes(label)) fail(`Knopf fehlt: ${label}`)
}
if (!nav.includes('board#stimmen')) fail('Ton führt zu den Stimmen')
const voices = readFileSync(new URL('../src/story/FilmCastVoices.tsx', import.meta.url), 'utf8')
if (!voices.includes('id="stimmen"')) fail('die Stimmen haben keinen Anker')

console.log('OK film-step-status')
