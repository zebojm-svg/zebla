/**
 * Alte Stimme: Name und Prompt-Hash pro Zeile, zweite Männerstimme klingt anders.
 * Aufruf: npx tsx scripts/check-voice-stamp.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { Dialog } from '../shared/types.ts'
import { nextDistinctMaleVoice } from '../shared/tts-routing.ts'
import { PARK_DIALOG_ID } from '../shared/film-figure-look.ts'
import { mp3DurationSeconds } from '../shared/mp3-duration.ts'
import { paceHint, paceMedian, paceTooSlow, slowPaceHints } from '../shared/tts-pace.ts'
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

const slow = {
  ...dialog,
  sections: [
    {
      id: 's',
      title: 'Park',
      lines: [
        {
          id: 'lang',
          speaker: 'Ramo',
          text: 'Bonjour.',
          audioUrl: 'https://example.com/a.mp3',
          audioVoice: stamp,
          audioPace: 'slow' as const,
        },
      ],
    },
  ],
} as Dialog
assert.deepEqual(staleVoiceLineIds(slow), ['lang'])
assert.deepEqual(slowPaceHints(slow), ['Zeile 1 klingt zu lang'])
assert.equal(paceHint(1), 'Zeile 1 klingt zu lang')
assert.equal(paceTooSlow(3.8, 8.5), true)
assert.equal(paceTooSlow(4.2, null), true)
assert.equal(paceTooSlow(8, 8.5), false)
assert.equal(paceMedian([8, 9, 8.5]), 8.5)
assert.equal(paceMedian([8]), null)

const park = {
  id: PARK_DIALOG_ID,
  targetLanguage: 'fa',
  sourceLanguage: 'de',
  sections: [
    {
      id: 's',
      title: 'Park',
      lines: [
        {
          id: 'erste',
          speaker: 'Erzähler',
          text: 'سلام',
          audioUrl: 'https://example.com/alt.mp3',
          audioVoice: stamp,
        },
        {
          id: 'zweite',
          speaker: 'Ramo',
          text: 'سلام',
          audioUrl: 'https://example.com/ok.mp3',
          audioVoice: stamp,
          audioPace: 'ok' as const,
        },
      ],
    },
  ],
  speakerVoices: {
    Erzähler: { gender: 'male' as const, voiceName: 'Fenrir' },
    Ramo: { gender: 'male' as const, voiceName: 'Fenrir' },
  },
} as Dialog
assert.deepEqual(staleVoiceLineIds(park), ['erste'])

function mpegFrame(): Uint8Array {
  const bitrate = 128000
  const sampleRate = 44100
  const size = Math.floor((144 * bitrate) / sampleRate)
  const frame = new Uint8Array(size)
  frame[0] = 0xff
  frame[1] = 0xfb
  frame[2] = 0x90
  return frame
}
const one = mpegFrame()
const ten = new Uint8Array(one.length * 10)
for (let i = 0; i < 10; i++) ten.set(one, i * one.length)
const heard = mp3DurationSeconds(ten)
assert.ok(Math.abs(heard - (10 * 1152) / 44100) < 0.001, `dauer ${heard}`)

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
assert.match(button, /runAudioEnsurePass/)
assert.doesNotMatch(button, /step < 40/)
const voices = readFileSync(new URL('../src/story/FilmCastVoices.tsx', import.meta.url), 'utf8')
assert.match(voices, /Probe hören/)
const tts = readFileSync(new URL('../lib/tts.ts', import.meta.url), 'utf8')
assert.match(tts, /isGeminiTtsVoiceName\(req\.voiceName\)/)

console.log('check-voice-stamp ok')
