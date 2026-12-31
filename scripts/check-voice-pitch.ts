/** Prüft die Tonhöhen-Messung mit künstlichen Tönen. */
import assert from 'node:assert/strict'
import { medianPitchHz, pitchFitsGender, pitchMiss } from '../shared/voice-pitch.js'

function tone(hz: number, seconds = 1, rate = 24000): Float32Array {
  const out = new Float32Array(Math.round(seconds * rate))
  for (let i = 0; i < out.length; i++) {
    const t = i / rate
    out[i] = 0.4 * Math.sin(2 * Math.PI * hz * t) + 0.2 * Math.sin(2 * Math.PI * 2 * hz * t) + 0.1 * Math.sin(2 * Math.PI * 3 * hz * t)
  }
  return out
}

for (const hz of [110, 140, 180, 220, 250]) {
  const got = medianPitchHz(tone(hz), 24000)
  assert.ok(Math.abs(got - hz) / hz < 0.05, `${hz} Hz gemessen als ${got}`)
}
assert.equal(medianPitchHz(new Float32Array(24000), 24000), 0, 'Stille hat keine Tonhöhe')
assert.equal(pitchFitsGender(140, 'male'), true)
assert.equal(pitchFitsGender(230, 'male'), false)
assert.equal(pitchFitsGender(210, 'female'), true)
assert.equal(pitchFitsGender(120, 'female'), false)
assert.equal(pitchFitsGender(0, 'male'), true)
assert.ok(pitchMiss(230, 'male') > pitchMiss(195, 'male'))
console.log('check-voice-pitch: ok')
