/** Prüft Abspieltempo und Apostroph-Text für die Stimme. */
import assert from 'node:assert/strict'
import { defaultFilmPlayRate, joinElisions } from '../shared/film-play-rate.js'
assert.equal(joinElisions("Il voit l' examen. Quelqu' un"), "Il voit l'examen. Quelqu'un")
assert.equal(joinElisions('Personne n’ étudie ici'), 'Personne n’étudie ici')
assert.equal(joinElisions("C'est « l' » ici"), "C'est « l' » ici")
assert.equal(defaultFilmPlayRate([{ audioUrl: 'a', audioVoice: { engine: 'google' } }]), 0.85)
assert.equal(defaultFilmPlayRate([{ audioUrl: 'a', audioVoice: { engine: 'elevenlabs' } }]), 0.7)
assert.equal(defaultFilmPlayRate([{ audioUrl: 'a', audioVoice: { engine: 'elevenlabs', slow: true } }]), 0.85)
console.log('check-film-play-rate: ok')
