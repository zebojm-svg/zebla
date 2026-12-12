/**
 * Abspielen: Lautschrift pro Wort, Zeiten über die mp3-Dauer, Text unter dem Bild.
 * Aufruf: npx tsx scripts/check-word-glow.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { glowIndexAt, playWords, wordWeight, wordWeights } from '../shared/word-glow.ts'

const words = playWords([
  { text: 'یک', romanization: 'yak', translation: 'ein' },
  { text: '', translation: '', romanization: '' },
  { text: 'روز', romanization: 'ruz e khoob', translation: 'schöner Tag' },
  { text: 'بود', romanization: '', translation: 'war' },
])

assert.equal(words.length, 3, 'leere Wörter fallen weg')
assert.equal(wordWeight(words[0]!), 1, 'yak hat eine Silbe')
assert.equal(wordWeight(words[1]!), 3, 'nur die Lautschrift dieses Wortes, nicht der Satz')
assert.equal(wordWeight(words[2]!), 1, 'ohne Lautschrift bleibt ein Anteil')

const weights = wordWeights(words)
assert.deepEqual(weights, [1, 3, 1])
const duration = 5
assert.equal(glowIndexAt(weights, 0, duration), 0)
assert.equal(glowIndexAt(weights, 0.9, duration), 0)
assert.equal(glowIndexAt(weights, 1.1, duration), 1)
assert.equal(glowIndexAt(weights, 3.9, duration), 1)
assert.equal(glowIndexAt(weights, 4.2, duration), 2)
assert.equal(glowIndexAt([], 1, 4), 0)

const page = readFileSync('src/pages/SlideshowPage.tsx', 'utf8')
const css = readFileSync('src/index.css', 'utf8')
const messages = readFileSync('src/i18n/messages.ts', 'utf8')
const hook = readFileSync('src/hooks/useSpeechReader.ts', 'utf8')

assert.match(page, /<PlayWords/)
assert.doesNotMatch(page, /LineLanguageLayers/)
assert.match(page, /slideshow-body/)
assert.match(page, /slideshow-rail/)
assert.match(messages, /'slideshow\.words': 'Wörter mitleuchten'/)
assert.match(hook, /glowIndexAt/)
assert.match(hook, /playWords/)
assert.match(css, /\.slideshow-body \{\s*flex: 1;/)
assert.match(css, /\.slideshow-body \.slideshow-stage \{\s*flex: 1;[\s\S]*flex-direction: column;/)
assert.match(css, /flex-wrap: wrap;/)
assert.match(css, /overflow-x: hidden;/)
assert.match(css, /\.play-word--lit \.play-word-phonetic/)
assert.doesNotMatch(css, /min-aspect-ratio: 13\/10/)

console.log('check-word-glow ok')
