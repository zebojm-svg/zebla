/** Bewegungs-Regie: Plan prüfen, Stücke pro Zeile, Wiederverwenden. */
import { movePiecesAt, moveCostRappen, parseMovePlan, piecesOverlap, type StageMove } from '../shared/film-moves.js'

let failed = 0
const fail = (what: string) => {
  failed += 1
  console.error(`FAIL: ${what}`)
}
const rows = [
  { n: 25, lineId: 'a', url: 'U1', wide: true, names: ['Leyla', 'Jonas'] },
  { n: 26, lineId: 'b', url: 'U2', wide: true, names: ['Leyla', 'Jonas', 'Herr Brunner'] },
  { n: 27, lineId: 'c', url: 'U3', wide: true, names: ['Leyla', 'Jonas', 'Herr Brunner'] },
  { n: 28, lineId: 'd', url: 'U3', wide: true, names: ['Leyla', 'Jonas', 'Herr Brunner'] },
  { n: 29, lineId: 'e', url: 'M', wide: false, names: ['Jonas'] },
]
let id = 0
const plan = parseMovePlan(
  {
    bewegungen: [
      { zeile: 26, bis: 30, person: 'jonas', was: 'dreht den Kopf zur Tür', auftrag: 'turns head' },
      { zeile: 27, bis: 28, person: 'Mira', was: 'schaut', auftrag: 'looks' },
      { zeile: 27, bis: 28, person: 'Leyla', was: 'schaut zu Brunner', auftrag: 'looks', gleich_wie: 'alt' },
    ],
  },
  rows,
  [{ id: 'alt', lineId: 'c', toLineId: 'c', name: 'Leyla', was: 'x', auftrag: 'x', base: 'U3' }],
  () => `m${(id += 1)}`,
)
if (plan.length !== 2) fail('Mira ist nicht auf dem Bild: nur zwei Bewegungen')
if (plan[0]?.name !== 'Jonas' || plan[0]?.toLineId !== 'b') fail('Jonas nur bis zum Bildwechsel')
if (plan[1]?.sameAs !== 'alt') fail('gleiche Bewegung wird wiederverwendet')
const patch = (x: number) => ({ url: `P${x}`, base: 'U3', from: 'f', x, y: 0.1, w: 0.1, h: 0.1 })
const moves: StageMove[] = [
  { id: 'a1', lineId: 'c', toLineId: 'c', name: 'Leyla', was: '', auftrag: '', base: 'U3', patch: patch(0.1) },
  { id: 'a2', lineId: 'd', toLineId: 'd', name: 'Leyla', was: '', auftrag: '', base: 'U3', sameAs: 'a1' },
  { id: 'a3', lineId: 'c', toLineId: 'd', name: 'Jonas', was: '', auftrag: '', base: 'U3', wide: true },
]
const order = ['a', 'b', 'c', 'd', 'e']
const atD = movePiecesAt(moves, 'U3', 'd', order)
if (atD.length !== 1 || !atD[0]?.show) fail('wiederverwendetes Stück zeigt bei Zeile 28, nur einmal gezeichnet')
if (movePiecesAt(moves, 'U2', 'c', order).length) fail('Stück nur über seinem Bild')
if (moveCostRappen(moves[1]!, moves) !== 0) fail('gleiche Bewegung kostet nichts')
if (moveCostRappen(moves[2]!, moves) <= 0) fail('neue Bewegung im grossen Bild kostet')
if (!piecesOverlap(patch(0.1), patch(0.15)) || piecesOverlap(patch(0.1), patch(0.5))) fail('Überlappen erkennen')
if (failed) process.exit(1)
console.log('ok: Bewegungs-Regie')
