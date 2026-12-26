/** Lebendig auf ganzen Bildern: Stücke beim Abspielen finden, Auftrag an die Bild-KI. */
import { widePiecesAt, widePrompt } from '../shared/film-wide-living.js'
import type { FilmStoryboard } from '../shared/film-storyboard.js'

let failed = 0
const fail = (what: string) => {
  failed += 1
  console.error(`FAIL: ${what}`)
}
const patch = (url: string, base: string) => ({ url, base, from: 'f', x: 0.1, y: 0.1, w: 0.05, h: 0.05 })
const board = {
  panels: [
    {
      id: 'p1',
      stageWideLiving: [
        { base: 'U1', part: 'blink', pieces: [{ name: 'Leyla', patch: patch('B1', 'U1') }, { name: 'Jonas', patch: patch('B2', 'U1') }] },
        { base: 'U1', part: 'mouth', pieces: [{ name: 'Jonas', patch: patch('M2', 'U1') }] },
        { base: 'U2', part: 'blink', pieces: [{ name: 'Mira', patch: patch('B3', 'U2') }] },
      ],
    },
  ],
} as unknown as FilmStoryboard
const at = widePiecesAt(board, 'U1?v=2', 'jonas')
if (at.blinks.length !== 2) fail('zwei Blinzel-Stücke auf diesem Bild')
if (at.mouth?.url !== 'M2') fail('Mund der Person, die spricht')
if (widePiecesAt(board, 'U1', 'Leyla').mouth) fail('kein Mund, wenn diese Person keinen hat')
if (widePiecesAt(board, 'U1', undefined).mouth) fail('Erzähler: kein Mund')
if (widePiecesAt(board, 'U3', 'Jonas').blinks.length) fail('nur Stücke dieses Bildes')
if (!/close their eyes/.test(widePrompt('blink', [{ name: 'Leyla', place: 'on the left' }]))) fail('Auftrag Blinzeln')
if (!/open their mouths/.test(widePrompt('mouth', [{ name: 'Jonas' }]))) fail('Auftrag Mund')
if (failed) process.exit(1)
console.log('ok: Lebendig auf ganzen Bildern')
