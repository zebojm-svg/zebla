/**
 * Vorschlag pro Zeile: Ort, Personen, Stehen oder Sitzen. Ohne KI.
 * Aufruf: npx tsx scripts/check-film-stage-suggest.ts
 */
import { readFileSync } from 'node:fs'
import type { FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import {
  applyStageSuggestion,
  panelShouldTakeSuggestion,
  stageSuggestionDe,
  suggestPeopleForLine,
} from '../shared/film-stage-suggest.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const amirSits = suggestPeopleForLine({
  lineText: 'Ich sitze am Tisch.',
  speaker: 'Amir',
  cast: ['Amir', 'Lena'],
})
if (amirSits.length !== 1 || amirSits[0]?.name !== 'Amir' || amirSits[0]?.pose !== 'sitzt') {
  fail('wer spricht und sitzt, kommt allein auf das Bild')
}

const both = suggestPeopleForLine({
  lineText: 'Lena sitzt. Amir steht am Fenster.',
  speaker: 'Amir',
  cast: ['Amir', 'Lena'],
})
if (both.map((person) => `${person.name} ${person.pose}`).join('|') !== 'Amir steht|Lena sitzt') {
  fail('jede Person bekommt die Pose aus ihrem Satz')
}

const narrator = suggestPeopleForLine({
  lineText: 'Amir liest die Zeitung.',
  speaker: 'Erzähler',
  cast: ['Amir', 'Lena'],
})
if (narrator.length !== 1 || narrator[0]?.pose !== 'steht') fail('der Erzähler ist keine Figur')

const park = suggestPeopleForLine({
  lineText: 'An einem ruhigen Nachmittag im Park treffen sich Ramo und Schöme auf einer Holzbank.',
  actionText: 'Ramo und Schöme sitzen auf einer Parkbank im weichen Sonnenlicht.',
  speaker: '',
  cast: ['Ramo', 'Schöme'],
})
if (park.map((person) => `${person.name} ${person.pose}`).join('|') !== 'Ramo sitzt|Schöme sitzt') {
  fail('sitzen in der Handlung setzt beide auf sitzt')
}

const empty = suggestPeopleForLine({
  lineText: 'Die Kanne pfeift.',
  speaker: 'Handlung',
  cast: ['Amir'],
})
if (empty.length !== 0) fail('ohne Person bleibt die Bühne leer')

if (stageSuggestionDe('Küche', amirSits) !== 'Küche · Amir sitzt') fail('der Vorschlag ist lesbar')

const panel = {
  id: 'p1',
  caption: 'Amir sitzt.',
  placements: [
    {
      name: 'Lena',
      poseId: 'standing-front',
      poseHint: 'steht',
      action: 'liest',
      depth: 'mid',
      x: 12,
      y: 80,
      scale: 1,
      flip: false,
      match: 'missing',
      matchNoteDe: '',
    },
  ],
  background: { hint: 'Küche', match: 'missing', matchNoteDe: '' },
  stageBeautifyUrl: 'schon.png',
} as FilmStoryboardPanel

const next = applyStageSuggestion(panel, {
  people: [{ name: 'Amir', pose: 'sitzt' }],
  roomUrl: 'kueche.png',
  cuts: [{ name: 'Amir', sitzt: { imageUrl: 'sitzt.png', assetId: 's' }, steht: { imageUrl: 'steht.png', assetId: 't' } }],
})
if (next.stageBeautifyUrl !== 'schon.png') fail('das schöne Bild bleibt')
if (next.background.imageUrl !== 'kueche.png') fail('der leere Ort wird der Hintergrund')
if (next.placements.length !== 1 || next.placements[0]?.imageUrl !== 'sitzt.png') fail('Sitzen kommt vom Figurenbogen')
if (next.placements[0]?.poseId !== 'sitting') fail('Sitzen ist die Pose')
if (next.placements.some((pl) => pl.name === 'Lena')) fail('wer nicht in der Zeile steht, geht runter')

const locked = { placements: [{ layoutLocked: true }] }
if (panelShouldTakeSuggestion(locked, false)) fail('ein gezogenes Bild bleibt beim Vorschlag für alle')
if (!panelShouldTakeSuggestion(locked, true)) fail('ein einzelnes Bild holt den Vorschlag nochmals')

const src = readFileSync(new URL('../lib/film-stage-suggest.ts', import.meta.url), 'utf8')
if (src.includes('chatJson') || src.includes('paintGeminiParts') || src.includes('gateAi')) {
  fail('der Vorschlag ist keine KI')
}
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const at = api.indexOf("route === 'film-stage-suggest'")
const nextRoute = api.indexOf('if (route ===', at + 20)
if (at < 0 || api.slice(at, nextRoute).includes('gateAi')) fail('der Vorschlag verbraucht keine KI-Punkte')
const page = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
if (!page.includes('Vorschlag für alle Zeilen')) fail('Knopf für alle Zeilen fehlt')
const arrange = readFileSync(new URL('../src/story/FilmStillArrange.tsx', import.meta.url), 'utf8')
if (!arrange.includes('Vorschlag') || !arrange.includes('weg')) fail('Vorschlag und weg fehlen am Bild')

console.log('OK stage-suggest')
