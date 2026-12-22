/**
 * Persisch spricht nur mit dem neuen Modell und mit Sprach-Code.
 * Aufruf: npx tsx scripts/check-eleven-speech.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  elevenModelsFor,
  pickLibraryVoices,
  targetSpeechHint,
  voiceFromTable,
} from '../shared/eleven-voices.ts'
import { isRtlLanguage, languageName } from '../shared/types.ts'
import { geminiTtsLocale } from '../shared/tts-routing.ts'

assert.deepEqual(elevenModelsFor('fa'), ['eleven_v3'])
assert.deepEqual(elevenModelsFor('fa-AF'), ['eleven_v3'])
assert.deepEqual(elevenModelsFor('de'), ['eleven_multilingual_v2', 'eleven_v3'])

const table = pickLibraryVoices([
  { voice_id: 'f1', name: 'Sara', gender: 'female', accent: 'Tehran', usage_character_count_1y: 9, free_users_allowed: true },
  { voice_id: 'f2', name: 'Laila', gender: 'female', accent: 'Iran', usage_character_count_1y: 4, free_users_allowed: true },
  { voice_id: 'f3', name: 'Extra', gender: 'female', usage_character_count_1y: 1, free_users_allowed: true },
  { voice_id: 'paid', name: 'Nein', gender: 'female', usage_character_count_1y: 99, free_users_allowed: false },
  { voice_id: 'm1', name: 'Reza', gender: 'male', accent: 'Tehran', usage_character_count_1y: 8, free_users_allowed: true },
  { voice_id: 'm2', name: 'Ali', gender: 'male', accent: 'Dari', usage_character_count_1y: 3, free_users_allowed: true },
])
assert.equal(table.female.length, 2)
assert.equal(table.male.length, 2)
assert.equal(table.female[0]?.id, 'f1')
assert.equal(table.dariAccent, true)
assert.equal(voiceFromTable(table, 'male', 2)?.id, 'm1')
assert.equal(voiceFromTable({ male: [], female: [], dariAccent: false }, 'female', 0), null)

const hint = targetSpeechHint('fa-AF')
assert.match(hint, /Dari/)
assert.match(hint, /tashakor/)
assert.doesNotMatch(hint, /Die Zielsprache ist Persisch aus Iran/)
assert.match(targetSpeechHint('fa'), /Persisch aus Iran/)
assert.equal(isRtlLanguage('fa-AF'), true)
assert.equal(languageName('fa-AF'), 'Dari (Afghanistan)')
assert.equal(languageName('fa'), 'Persisch (Iran)')
assert.equal(geminiTtsLocale('fa-AF'), 'fa-ir')

const speech = readFileSync(new URL('../lib/eleven-speech.ts', import.meta.url), 'utf8')
assert.match(speech, /language_code/)
assert.doesNotMatch(speech, /21m00Tcm4TlvDq8ikWAM/)
assert.doesNotMatch(speech, /elevenVoiceId/)
const audio = readFileSync(new URL('../lib/dialog-audio.ts', import.meta.url), 'utf8')
assert.match(audio, /engine === 'elevenlabs'/)
assert.match(audio, /hearLineBoth/)
assert.doesNotMatch(audio, /eleven_multilingual_v2/)

console.log('check-eleven-speech ok')
