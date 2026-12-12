/**
 * Alte Stimme: Name und Prompt-Hash pro Zeile, zweite Männerstimme klingt anders.
 * Aufruf: npx tsx scripts/check-voice-stamp.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Dialog } from '../shared/types.ts'
import { nextDistinctMaleVoice } from '../shared/tts-routing.ts'
import { lineAudioVoice, staleVoiceLineIds, voicePromptHash } from '../shared/voice-stamp.ts'
import { buildSpeakerVoiceProfiles } from '../lib/speaker-voice.ts'

assert.equal(voicePromptHash('gleich'), voicePromptHash('gleich'))
assert.notEqual(voicePromptHash('tief'), voicePromptHash('hell'))
assert.equal(nextDistinctMaleVoice(['Charon']), 'Puck')
assert.equal(nextDistinctMaleVoice(['Puck']), 'Charon')
assert.equal(nextDistinctMaleVoice(['Fenrir']), 'Puck')

const stamp = lineAudioVoice('Fenrir', 'male', '')
const dialog = {
  id: 'd',
  targetLanguage: 'fr',
  sourceLanguage: 'de',
  sections: [
    {
      id: 's',
      title: 'Park',
      lines: [
        { id: 'alt', speaker: 'Ramo', text: 'Bonjour.' },
        { id: 'neu', speaker: 'Ramo', text: 'Salut.', audioVoice: stamp },
        { id: 'fremd', speaker: 'Ramo', text: 'Oui.', audioVoice: { voiceName: 'Puck', promptHash: stamp.promptHash } },
        { id: 'still', speaker: 'Handlung', kind: 'action' as const, text: 'Er winkt.' },
      ],
    },
  ],
  speakerVoices: { Ramo: { gender: 'male' as const, voiceName: 'Fenrir' } },
} as Dialog

assert.deepEqual(staleVoiceLineIds(dialog), ['alt', 'fremd'])

const french = {
  targetLanguage: 'fr',
  sections: [
    {
      id: 's',
      title: 'x',
      lines: [
        { id: 'a', speaker: 'Ramo', text: 'Bonjour.' },
        { id: 'b', speaker: 'Schöme', text: 'Salut.' },
      ],
    },
  ],
} as Dialog
const men = buildSpeakerVoiceProfiles(french)
assert.notEqual(men.Ramo?.voiceName, men.Schöme?.voiceName)
assert.equal(men.Schöme?.voicePrompt, men.Ramo?.voicePrompt)

const audio = readFileSync(new URL('../lib/dialog-audio.ts', import.meta.url), 'utf8')
assert.equal(audio.includes('audioVoice'), true)
assert.equal(audio.includes('delivery.stylePrompt'), false)
assert.equal(audio.includes('pitch: 0'), true)

const reader = readFileSync(new URL('../src/hooks/useSpeechReader.ts', import.meta.url), 'utf8')
const hintAt = reader.indexOf('Diese Zeile hat noch keine Stimme.')
const speakAt = reader.indexOf('speechSynthesis.speak(utterance)')
assert.ok(hintAt > 0 && speakAt > hintAt)
assert.match(reader.slice(hintAt, speakAt), /return/)

const button = readFileSync(new URL('../src/story/VoiceAlignButton.tsx', import.meta.url), 'utf8')
assert.match(button, /Stimmen angleichen/)
const voices = readFileSync(new URL('../src/story/FilmCastVoices.tsx', import.meta.url), 'utf8')
assert.match(voices, /Probe hören/)
const tts = readFileSync(new URL('../lib/tts.ts', import.meta.url), 'utf8')
assert.match(tts, /isGeminiTtsVoiceName\(req\.voiceName\)/)

console.log('check-voice-stamp ok')
