/**
 * ElevenLabs-Stimmen von Hand wählen: Automatik bleibt gleich, mehr Auswahl, Wahl bleibt nach Konto-Übernahme.
 * Aufruf: npx tsx scripts/check-eleven-voice-choices.ts
 */
import {
  allVoiceChoices,
  findVoiceChoice,
  pickLibraryVoices,
  voiceChoiceId,
  voiceForCast,
  withVoiceChoices,
  type LibraryVoiceRow,
} from '../shared/eleven-voices.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const rows: LibraryVoiceRow[] = []
for (let i = 0; i < 20; i++) {
  for (const gender of ['female', 'male']) {
    rows.push({
      voice_id: `${gender}-${i}`,
      public_owner_id: `owner-${i}`,
      name: `${gender === 'female' ? 'Claire' : 'Paul'} ${i} - warm`,
      gender,
      age: i % 3 === 0 ? 'young' : 'middle_aged',
      descriptive: 'warm',
      usage_character_count_1y: 1000 - i,
      preview_url: `https://example.test/${gender}-${i}.mp3`,
    })
  }
}

// Alte Tabelle ohne Hörprobe, eine Stimme schon im Konto (neue id).
const old = pickLibraryVoices(rows)
old.female = old.female.map((v, i) => {
  const { previewUrl: _drop, libraryId: _lib, ...rest } = v
  void _drop
  void _lib
  return i === 1 ? { ...rest, id: 'account-xyz', inAccount: true } : rest
})
const autoBefore = [0, 1, 2].map((slot) => voiceForCast(old, { gender: 'female', slot, narrator: false, child: false })?.id)

const next = withVoiceChoices(old, rows)
const autoAfter = [0, 1, 2].map((slot) => voiceForCast(next, { gender: 'female', slot, narrator: false, child: false })?.id)
if (autoBefore.join() !== autoAfter.join()) fail(`Automatik geändert: ${autoBefore} → ${autoAfter}`)
if (next.female.length !== 6) fail('Automatik-Liste bleibt bei 6')
const females = allVoiceChoices(next).filter((v) => v.gender === 'female')
if (females.length !== 14) fail(`14 Frauenstimmen zur Wahl, nicht ${females.length}`)
if (new Set(females.map(voiceChoiceId)).size !== 14) fail('Keine Stimme doppelt')
if (!next.female[0].previewUrl) fail('Alte Stimmen bekommen eine Hörprobe')
if (next.female[1].previewUrl !== 'https://example.test/female-1.mp3' || next.female[1].id !== 'account-xyz') fail('Stimme im Konto: Probe am Namen, id bleibt')
if (voiceChoiceId(next.female[1]) !== 'female-1') fail('Stimme im Konto: Wahl über Bibliotheks-id')

const extra = next.extraFemale![0]
if (findVoiceChoice(next, voiceChoiceId(extra))?.id !== extra.id) fail('Zusatzstimme wird gefunden')
// Nach dem Holen ins Konto: neue id, die Wahl (Bibliotheks-id) findet sie trotzdem.
const moved = { ...next, extraFemale: next.extraFemale!.map((v, i) => (i === 0 ? { ...v, id: 'konto-1', libraryId: voiceChoiceId(v), inAccount: true } : v)) }
if (findVoiceChoice(moved, voiceChoiceId(extra))?.id !== 'konto-1') fail('Wahl bleibt nach Konto-Übernahme')
if (findVoiceChoice(moved, 'gibt-es-nicht') !== null) fail('Unbekannte Wahl: null, dann Automatik')

console.log('OK check-eleven-voice-choices')

// Automatik: ohne Wahl wie bisher; eine von Hand gewählte Stimme wird übersprungen.
{
  const cast = { gender: 'female' as const, narrator: false, child: false }
  const plain = [0, 1, 2].map((slot) => voiceForCast(next, { ...cast, slot })?.id)
  const avoidId = voiceChoiceId(voiceForCast(next, { ...cast, slot: 1 })!)
  const withAvoid = [0, 1, 2].map((slot) => voiceForCast(next, { ...cast, slot, avoid: [avoidId] })?.id)
  if (withAvoid[0] !== plain[0] || withAvoid[2] !== plain[2]) fail('Andere Plätze bleiben gleich')
  if (withAvoid[1] === plain[1]) fail('Gewählte Stimme wird nicht doppelt vergeben')
  const narr = voiceForCast(next, { ...cast, slot: 0, narrator: true })!
  const narr2 = voiceForCast(next, { ...cast, slot: 0, narrator: true, avoid: [voiceChoiceId(narr)] })!
  if (narr2.id === narr.id) fail('Erzähler weicht aus, wenn seine Stimme gewählt ist')
  console.log('OK Automatik weicht gewählten Stimmen aus')
}

// Nur zwei erwachsene Frauen, eine davon fürs Erzählen: zwei Mädchen bekommen trotzdem verschiedene Stimmen.
{
  const v = (id: string, age: string, narrator = false) => ({ id, name: id, gender: 'female' as const, age, narrator })
  const few = { ...next, female: [v('a', 'young'), v('b', 'middle_aged'), v('c', 'middle_aged'), v('d', 'young', true)] }
  const cast = { gender: 'female' as const, narrator: false, child: false }
  const picks = [0, 1, 2].map((slot) => voiceForCast(few as never, { ...cast, slot })?.id)
  if (new Set(picks).size !== 3) fail(`Drei Frauen, drei Stimmen: ${picks.join(',')}`)
  if (picks[0] !== 'b') fail('Erste Figur behält die passende Stimme')
  console.log('OK Wenige passende Stimmen: keine doppelt')
}
