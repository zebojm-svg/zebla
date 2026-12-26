/** Nahaufnahmen: richtige Zeile, Totale beim Erzähler, Schätzung. */
import { closeUpForLine, closeUpGuess, closeUpStill, figureLinesOf, openCloseUps } from '../shared/film-close-ups.js'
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
      lineIds: ['l1', 'l2', 'l3', 'l4'],
      stageCloseUps: [
        { id: 'a', figur: 'Jonas', ausdruck: 'ängstlich', prompt: '', lineIds: ['l2'], url: 'N1' },
        { id: 'b', figur: 'Mira', ausdruck: 'stolz', prompt: '', lineIds: ['l3'], failed: true },
        { id: 'c', figur: 'Leyla', ausdruck: 'neugierig', prompt: '', lineIds: ['l4'] },
      ],
    },
  ],
} as unknown as FilmStoryboard
const dialog = {
  sections: [
    {
      lines: [
        { id: 'l1', speaker: 'Erzähler' },
        { id: 'l2', speaker: 'Jonas' },
        { id: 'l3', speaker: 'Mira' },
        { id: 'l4', speaker: 'Leyla' },
      ],
    },
  ],
}
if (closeUpForLine(board, 'l2')?.url !== 'N1') fail('Jonas-Zeile zeigt die Nahaufnahme')
if (closeUpForLine(board, 'l1')) fail('Erzähler: Totale')
if (closeUpForLine(board, 'l3')) fail('abgelehnt: Totale')
if (closeUpForLine(board, 'l4')) fail('noch nicht gemalt: Totale')
if (closeUpStill(closeUpForLine(board, 'l2')!).frame.kind === 'mimik') fail('keine Mimik-Stücke auf der Nahaufnahme')
if (figureLinesOf(dialog, board, ['p1']).join(',') !== 'l2,l3,l4') fail('Figurenzeilen ohne Erzähler')
if (openCloseUps(board.panels[0]!.stageCloseUps).length !== 1) fail('eine offene Nahaufnahme')
if (closeUpGuess(19) !== 8 || closeUpGuess(40) !== 10) fail('Schätzung')
if (failed) process.exit(1)
console.log('ok: Nahaufnahmen')
