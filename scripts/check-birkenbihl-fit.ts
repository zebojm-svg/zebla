/** Prüft, ob Wort für Wort zur Zeile in der Zielsprache passt. */
import assert from 'node:assert/strict'
import { birkenbihlFitsLine } from '../shared/birkenbihl-fit.js'
const fr = "Lundi, sept heures quarante-cinq. L'arrêt de bus devant l'école."
assert.equal(birkenbihlFitsLine([{ text: 'Lundi,', translation: 'Monday' }, { text: 'sept', translation: 'seven' }, { text: 'heures', translation: 'hours' }], fr), true)
assert.equal(birkenbihlFitsLine([{ text: 'Monday,', translation: 'Montag' }, { text: 'seven', translation: 'sieben' }, { text: 'hours', translation: 'Uhr' }], fr), false)
assert.equal(birkenbihlFitsLine([{ text: 'سلام', translation: 'Hallo' }], 'سلام شومه!'), true)
assert.equal(birkenbihlFitsLine([], fr), false)
console.log('check-birkenbihl-fit: ok')
