/**
 * Prüft die Erkennung «steht hier noch Deutsch?».
 * Französische Wörter mit Akzent («insère», «accrochées») dürfen nicht als Deutsch gelten.
 * Aufruf: npx tsx scripts/check-deutsch-erkennung.ts
 */
import { spokenLooksLikeSourceLanguage } from '../shared/film-dialog-native.js'

const cases: [text: string, target: string, german: boolean][] = [
  ["La clé est lourde. Leyla l'insère dans la serrure.", 'fr', false],
  ['Regardez ! Il y a des photos accrochées à la corde.', 'fr', false],
  ['Der Schlüssel ist schwer.', 'fr', true],
  ['Ich habe Hunger.', 'fr', true],
  ['Hier liegen viele Mappen und alte Prüfungen.', 'fr', true],
  ['Mira ist da.', 'it', true],
  ['Perché è così difficile?', 'it', false],
  ['Hola, ¿qué tal?', 'es', false],
]

let bad = 0
for (const [text, target, german] of cases) {
  const got = spokenLooksLikeSourceLanguage(text, 'de', target)
  if (got !== german) {
    bad++
    console.error(`FALSCH (${target}): ${text} → ${got ? 'Deutsch' : 'nicht Deutsch'}`)
  }
}
if (bad) process.exit(1)
console.log(`Deutsch-Erkennung: ${cases.length} Fälle ok`)
