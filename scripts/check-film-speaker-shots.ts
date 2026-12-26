/** Sprecherbild: Bild beim Abspielen finden, Auftrag ohne Beschreibungen. */
import { speakerOverlays, speakerPictureUrl, speakerPrompt } from '../shared/film-speaker-shots.js'
import type { FilmStoryboard } from '../shared/film-storyboard.js'

let failed = 0
const fail = (what: string) => {
  failed += 1
  console.error(`FAIL: ${what}`)
}
const board = {
  panels: [
    {
      id: 'p1',
      stageSpeakerShots: [
        { base: 'U1', speaker: 'Leyla', url: 'S1' },
        { base: 'U1', speaker: 'Jonas', skip: true },
        { base: 'U1', speaker: 'Mira', url: 'S3', failed: true },
        { base: 'U2', speaker: 'Leyla', url: 'S4' },
      ],
    },
  ],
} as unknown as FilmStoryboard
const on = speakerOverlays(board, 'U1?v=1', 'leyla')
if (on.length !== 1 || on[0]?.url !== 'S1' || !on[0]?.show) fail('Leylas Sprecherbild auf U1, sichtbar')
if (speakerOverlays(board, 'U1', 'Erzähler').some((item) => item.show)) fail('Erzähler: Grundbild')
if (speakerPictureUrl(board, 'U1', 'Jonas') !== 'U1') fail('Gesicht nicht zu sehen: Grundbild')
if (speakerPictureUrl(board, 'U1', 'Mira') !== 'U1') fail('verworfen: Grundbild')
const prompt = speakerPrompt('Leyla speaks.', { name: 'Leyla', place: 'on the left' })
if (!/on the left/.test(prompt) || !/Do not add or remove any person/.test(prompt)) fail('Auftrag mit Ort, ohne Personen dazu')
if (failed) process.exit(1)
console.log('ok: Sprecherbild')
