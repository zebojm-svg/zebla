/**
 * Abspielen: Lautschrift pro Wort, Zeiten über die mp3-Dauer, Text unter dem Bild.
 * Aufruf: npx tsx scripts/check-word-glow.ts
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  applyPhoneticRows,
  columnPhonetics,
  glowIndexAt,
  isPhoneticScript,
  lineNeedsWordPhonetic,
  phoneticListFromRow,
  playWords,
  toneStillPlaying,
  mouthOpenAt,
  wordStartsFromAlignment,
  wordWeight,
  wordWeights,
} from '../shared/word-glow.ts'
import { lineSpeechDirection } from '../shared/line-direction.ts'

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
assert.equal(wordWeight({ romanization: 'yak', text: 'yak,' }), 2, 'Komma hält kurz an')
assert.equal(wordWeight({ romanization: 'yak', text: 'yak.' }), 3, 'Punkt hält an')
assert.deepEqual(wordStartsFromAlignment('ya kh', ['y', 'a', ' ', 'k', 'h'], [0, 0.1, 0.2, 0.4, 0.5]), [0, 0.4])
assert.equal(lineSpeechDirection({ text: 'Wirklich?', nativeText: 'Wirklich?' }), 'fragend')
assert.equal(lineSpeechDirection({ cueSpeech: 'erstaunt, leise lachend' }), 'erstaunt, leise lachend')
const ttsSrc = readFileSync(new URL('../lib/tts.ts', import.meta.url), 'utf8')
assert.match(ttsSrc, /gemini-2.5-pro-tts/)
assert.doesNotMatch(ttsSrc, /gemini-2.5-flash-tts/)
const feo = wordWeights([
  { romanization: 'Feō' },
  { romanization: 'dāram' },
  { romanization: 'mī-ravam' },
  { romanization: 'bāzār' },
])
assert.notEqual(glowIndexAt(feo, 5.41, 10.7), 0)
assert.equal(glowIndexAt(feo, 0, 10.7), 0)
assert.equal(
  toneStillPlaying({ started: true, ended: false, paused: false, currentTime: 5.41, duration: 10.7 }),
  true,
)
assert.equal(
  toneStillPlaying({ started: false, ended: true, paused: true, currentTime: 0, duration: 10.7 }),
  true,
)
assert.equal(
  toneStillPlaying({ started: true, ended: true, paused: true, currentTime: 10.7, duration: 10.7 }),
  false,
)

const perWord = columnPhonetics([
  { text: 'سلام', romanization: 'salām', translation: 'hallo' },
  { text: 'دوست', romanization: 'dūst', translation: 'Freund' },
])
assert.deepEqual(perWord, ['salām', 'dūst'])
assert.equal(lineNeedsWordPhonetic([
  { text: 'سلام', romanization: 'salām', translation: 'hallo' },
]), false)

const wholeLine = [
  { text: 'سلام', romanization: 'salām dūst man', translation: 'hallo' },
  { text: 'دوست', romanization: '', translation: 'Freund' },
  { text: 'من', romanization: '', translation: 'ich' },
]
assert.deepEqual(columnPhonetics(wholeLine), ['salām', 'dūst', 'man'])
assert.equal(lineNeedsWordPhonetic(wholeLine), false)

const dariAsRoman = [
  { text: 'سلام', romanization: 'سلام', translation: 'hallo' },
  { text: 'دوست', romanization: 'دوست', translation: 'Freund' },
]
assert.deepEqual(columnPhonetics(dariAsRoman), ['', ''])
assert.equal(isPhoneticScript('سلام'), false)
assert.equal(lineNeedsWordPhonetic(dariAsRoman), true)
assert.ok(columnPhonetics(dariAsRoman).every((item) => item !== 'سلام'))

const mismatch = [
  { text: 'سلام', romanization: 'salām dūst', translation: 'hallo' },
  { text: 'دوست', translation: 'Freund' },
  { text: 'من', translation: 'ich' },
]
assert.equal(lineNeedsWordPhonetic(mismatch), true)
assert.deepEqual(phoneticListFromRow({ romanization: ['salām', 'dūst'] }, 2), ['salām', 'dūst'])
assert.deepEqual(
  phoneticListFromRow({ words: [{ romanization: 'salām dūst' }] }, 2),
  ['salām', 'dūst'],
)
assert.equal(phoneticListFromRow({ romanization: ['سلام', 'dūst'] }, 2), null)
const applied = applyPhoneticRows(
  [{ id: 'a', birkenbihl: [{ text: 'سلام', translation: 'hallo' }, { text: 'دوست', translation: 'Freund' }] }],
  [{ id: 'a', romanization: ['salām', 'dūst'] }],
)
assert.equal(applied.filled, 1)
assert.equal(applied.lines[0]?.birkenbihl?.[0]?.romanization, 'salām')
assert.equal(applyPhoneticRows(
  [{ id: 'a', birkenbihl: [{ text: 'سلام', translation: 'hallo' }] }],
  [{ id: 'a', romanization: ['سلام'] }],
).filled, 0)

const page = readFileSync('src/pages/SlideshowPage.tsx', 'utf8')
const css = readFileSync('src/index.css', 'utf8')
const messages = readFileSync('src/i18n/messages.ts', 'utf8')
const hook = readFileSync('src/hooks/useSpeechReader.ts', 'utf8')

assert.match(page, /<PlayWords/)
assert.doesNotMatch(page, /LineLanguageLayers/)
assert.match(page, /slideshow-body/)
assert.match(page, /slideshow-rail/)
assert.match(messages, /'slideshow\.words': 'Wörter mitleuchten'/)
const hello = [
  { text: 'Hallo,', romanization: 'ha lo' },
  { text: 'ja.', romanization: 'ja' },
]
assert.equal(mouthOpenAt(0.4, 2, hello, [0, 1]), true)
assert.equal(mouthOpenAt(0.95, 2, hello, [0, 1]), false)
assert.equal(mouthOpenAt(1.2, 2, hello, [0, 1]), true)
assert.equal(mouthOpenAt(1.9, 2, hello, [0, 1]), false)
assert.equal(mouthOpenAt(0.05, 2, hello, [0.4, 1.2]), false)
assert.equal(mouthOpenAt(2, 4, [{ text: 'Hallo', romanization: 'ha lo' }]), true)
assert.equal(mouthOpenAt(3.95, 4, [{ text: 'Hallo', romanization: 'ha lo' }]), false)
assert.match(hook, /mouthOpenAt/)
assert.doesNotMatch(hook, /createMediaElementSource/)
assert.match(readFileSync('src/utils/exportDialogMedia.ts', 'utf8'), /mouthOpenAt/)
assert.match(hook, /glowIndexAt/)
assert.match(hook, /audio\.currentTime/)
assert.match(hook, /requestAnimationFrame/)
assert.match(hook, /toneStillPlaying/)
assert.match(hook, /line\.glowWords \?\? line\.birkenbihl/)
assert.match(page, /glowWords: line\.birkenbihl/)
assert.match(page, /pictureIndexForLine/)
assert.match(page, /playingPictures && spokenLine/)
assert.doesNotMatch(hook, /ontimeupdate/)
assert.match(hook, /playbackRate/)
assert.match(hook, /playWords/)
assert.match(css, /\.slideshow-body \{\s*flex: 1;/)
assert.match(css, /\.slideshow-body \.slideshow-stage \{[\s\S]*flex-direction: column;/)
assert.match(css, /\.slideshow-page:has\(\.slideshow-body\) \{[\s\S]*height: 100dvh;/)
assert.match(css, /\.slideshow-body \.slideshow-image-wrap \{[\s\S]*flex: 1 1 0;[\s\S]*min-height: 40dvh;/)
assert.match(css, /\.slideshow-body \.slideshow-frame \.slideshow-watch-picture \{[\s\S]*object-fit: fill;/)
assert.match(css, /\.slideshow-body \.slideshow-preview[\s\S]*flex: 0 0 auto;/)
const wordsUi = readFileSync('src/components/PlayWords.tsx', 'utf8')
assert.match(wordsUi, /className="play-words" dir="ltr"/)
assert.match(wordsUi, /needsRomanization/)
assert.match(wordsUi, /word\.text\?\.trim\(\)/)
assert.doesNotMatch(wordsUi, /play-words--rtl/)
assert.doesNotMatch(page, /slideshow\.phoneticBtn/)
assert.doesNotMatch(page, /play-phonetic-btn/)
assert.match(page, /useQuietStoryOpen/)
assert.doesNotMatch(wordsUi, /'·'/)
assert.match(css, /\.slideshow-body \.slideshow-controls\.slideshow-controls--dock \{[\s\S]*position: absolute;/)
assert.match(css, /flex-wrap: wrap;/)
assert.match(css, /\.play-word--lit \.play-word-phonetic/)
assert.doesNotMatch(css, /min-aspect-ratio: 13\/10/)

console.log('check-word-glow ok')
