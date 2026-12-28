/**
 * Sprachfassungen: Ansicht je Zielsprache und eigener Sprache, Rückweg und veraltete Zeilen (ohne KI, ohne Datenbank).
 * Aufruf: npx tsx scripts/check-film-fassungen.ts
 */
import assert from 'node:assert/strict'
import {
  eigeneFromView,
  fassungFromView,
  fassungLineStamp,
  fassungStand,
  filmSources,
  filmTargets,
  viewFilmIn,
  type DialogEigeneSprache,
  type DialogFassung,
} from '../shared/film-fassungen.js'
import type { Dialog, DialogLine } from '../shared/types.js'
import { lineAudioPath } from '../lib/audio-storage.js'

const lines: DialogLine[] = [
  {
    id: 'l1',
    speaker: 'Leyla',
    kind: 'speech',
    nativeText: 'Ich heisse Leyla.',
    text: "Je m'appelle Leyla.",
    birkenbihl: [{ text: "Je m'appelle", translation: 'ich heisse' }, { text: 'Leyla', translation: 'Leyla' }],
    audioUrl: 'https://x/fr-l1.mp3',
    audioDurationSec: 1.4,
    wordTimes: [0, 0.6],
  },
  { id: 'l2', speaker: '', kind: 'action', text: 'Leyla setzt sich.', nativeText: '' },
  { id: 'l3', speaker: 'Jonas', kind: 'speech', nativeText: 'Hast du Hunger?', text: 'Tu as faim ?', audioUrl: 'https://x/fr-l3.mp3' },
]

const film = {
  id: 'film1',
  userId: 'u',
  title: 'Raum 14',
  sourceLanguage: 'de',
  targetLanguage: 'fr',
  length: 'short',
  sections: [{ id: 's1', title: 'Klasse', lines, imageUrl: 'https://x/bild.png' }],
  fassungen: ['ru'],
  eigeneSprachen: ['es'],
  createdAt: '',
  updatedAt: '',
} as unknown as Dialog

const ru: DialogFassung = {
  dialogId: 'film1',
  target: 'ru',
  lines: {
    l1: {
      stamp: fassungLineStamp(lines[0]),
      text: 'Меня зовут Лейла.',
      audioUrl: 'https://x/ru-l1.mp3',
      wordTimes: [0, 0.5, 1],
      birkenbihl: { de: [{ text: 'Меня', translation: 'mich' }], es: [{ text: 'Меня', translation: 'me' }] },
    },
  },
}
const frExtra: DialogFassung = {
  dialogId: 'film1',
  target: 'fr',
  lines: { l1: { stamp: fassungLineStamp(lines[0]), birkenbihl: { es: [{ text: "Je m'appelle", translation: 'me llamo' }] } } },
}
const es: DialogEigeneSprache = {
  dialogId: 'film1',
  source: 'es',
  title: 'Aula 14',
  lines: { l1: { stamp: fassungLineStamp(lines[0]), text: 'Me llamo Leyla.' } },
}

// Sprachen des Films
assert.deepEqual(filmTargets(film), ['fr', 'ru'])
assert.deepEqual(filmSources(film), ['de', 'es'])

// Hauptfassung: der Film selbst, unverändert
assert.equal(viewFilmIn(film, { target: 'fr', source: 'de' }), film)
assert.equal(viewFilmIn(film, { target: 'FR', source: 'De' }), film)

// Russisch für Deutschsprachige
{
  const v = viewFilmIn(film, { target: 'ru', source: 'de', fassung: ru })
  const [a, b, c] = v.sections[0].lines
  assert.equal(v.targetLanguage, 'ru')
  assert.equal(v.sections[0].imageUrl, 'https://x/bild.png', 'Bilder bleiben')
  assert.equal(a.text, 'Меня зовут Лейла.')
  assert.equal(a.audioUrl, 'https://x/ru-l1.mp3')
  assert.deepEqual(a.wordTimes, [0, 0.5, 1])
  assert.equal(a.audioDurationSec, undefined, 'keine französische Länge im russischen Ton')
  assert.equal(a.birkenbihl?.[0].translation, 'mich')
  assert.equal(a.nativeText, 'Ich heisse Leyla.')
  assert.equal(b.text, 'Leyla setzt sich.', 'stille Handlung bleibt')
  assert.equal(c.text, '', 'ohne Fassung: leer statt Französisch')
  assert.equal(c.audioUrl, undefined, 'ohne Fassung: kein französischer Ton')
  assert.equal(film.sections[0].lines[0].text, "Je m'appelle Leyla.", 'der Film selbst bleibt')
}

// Französisch für Spanischsprachige
{
  const v = viewFilmIn(film, { target: 'fr', source: 'es', fassung: frExtra, eigene: es })
  const [a, , c] = v.sections[0].lines
  assert.equal(v.title, 'Aula 14')
  assert.equal(a.text, "Je m'appelle Leyla.")
  assert.equal(a.audioUrl, 'https://x/fr-l1.mp3', 'Ton der Hauptfassung')
  assert.equal(a.birkenbihl?.[0].translation, 'me llamo')
  assert.equal(a.nativeText, 'Me llamo Leyla.')
  assert.equal(c.birkenbihl, undefined, 'kein deutsches Birkenbihl für Spanisch')
  assert.equal(c.nativeText, '', 'kein deutscher Untertitel für Spanisch')
}

// Russisch für Spanischsprachige: Birkenbihl am Paar
{
  const v = viewFilmIn(film, { target: 'ru', source: 'es', fassung: ru, eigene: es })
  assert.equal(v.sections[0].lines[0].birkenbihl?.[0].translation, 'me')
}

// Rückweg: in der russischen Ansicht Zeile 3 übersetzt und gesprochen
{
  const v = viewFilmIn(film, { target: 'ru', source: 'de', fassung: ru })
  v.sections[0].lines[2] = { ...v.sections[0].lines[2], text: 'Ты голоден?', audioUrl: 'https://x/ru-l3.mp3', birkenbihl: [{ text: 'Ты', translation: 'du' }] }
  const next = fassungFromView(film, v, ru, 'ru', 'de', new Set(['l3']))
  assert.equal(next.lines.l3.text, 'Ты голоден?')
  assert.equal(next.lines.l3.audioUrl, 'https://x/ru-l3.mp3')
  assert.equal(next.lines.l3.stamp, fassungLineStamp(lines[2]))
  assert.equal(next.lines.l1.birkenbihl?.es?.[0].translation, 'me', 'Birkenbihl anderer Sprachen bleibt')
  assert.equal(next.lines.l2, undefined, 'stille Handlung hat keine Fassung')
  const again = viewFilmIn(film, { target: 'ru', source: 'de', fassung: next })
  assert.equal(again.sections[0].lines[2].text, 'Ты голоден?')
  assert.equal(again.sections[0].lines[0].text, 'Меня зовут Лейла.')
}

// Rückweg Hauptsprache + Spanisch: nur Birkenbihl, Text und Ton bleiben im Film
{
  const v = viewFilmIn(film, { target: 'fr', source: 'es', fassung: frExtra, eigene: es })
  v.sections[0].lines[2] = { ...v.sections[0].lines[2], birkenbihl: [{ text: 'Tu', translation: 'tú' }], nativeText: '¿Tienes hambre?' }
  const next = fassungFromView(film, v, frExtra, 'fr', 'es', new Set(['l3']))
  assert.equal(next.lines.l3.text, undefined)
  assert.equal(next.lines.l3.audioUrl, undefined)
  assert.equal(next.lines.l3.birkenbihl?.es?.[0].translation, 'tú')
  const sub = eigeneFromView(film, v, es, 'es', new Set(['l3']))
  assert.equal(sub.lines.l3.text, '¿Tienes hambre?')
  assert.equal(sub.lines.l1.text, 'Me llamo Leyla.')
  assert.equal(sub.title, 'Aula 14')
}

// Stand und veraltete Zeilen
{
  const stand = fassungStand(film, { target: 'ru', source: 'de', fassung: ru })
  assert.equal(stand.lines, 2)
  assert.equal(stand.text, 1)
  assert.equal(stand.audio, 1)
  assert.deepEqual(stand.veraltet, [])
  const changed = structuredClone(film)
  changed.sections[0].lines[0].nativeText = 'Ich bin Leyla.'
  assert.deepEqual(fassungStand(changed, { target: 'ru', source: 'de', fassung: ru }).veraltet, ['l1'])
  assert.deepEqual(fassungStand(changed, { target: 'fr', source: 'es', fassung: frExtra, eigene: es }).veraltet, ['l1'])
  // Nicht neu gemacht: alter Stempel bleibt, Zeile bleibt veraltet. Neu gemacht: frisch.
  const v = viewFilmIn(changed, { target: 'ru', source: 'de', fassung: ru })
  assert.equal(fassungFromView(changed, v, ru, 'ru', 'de', new Set()).lines.l1.stamp, ru.lines.l1.stamp)
  assert.equal(fassungFromView(changed, v, ru, 'ru', 'de', new Set(['l1'])).lines.l1.stamp, fassungLineStamp(changed.sections[0].lines[0]))
}

// Ton je Sprache in einem eigenen Ordner: Russisch überschreibt die französische Datei nicht
assert.equal(lineAudioPath('film1', 'l1'), 'dialog-audio/film1/l1.mp3')
assert.equal(lineAudioPath('film1/ru', 'l1'), 'dialog-audio/film1/ru/l1.mp3')
assert.notEqual(lineAudioPath('film1/ru', 'l1', 'Jonas'), lineAudioPath('film1', 'l1', 'Jonas'))

console.log('check-film-fassungen: ok')
