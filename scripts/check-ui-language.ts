/**
 * Oberflächen-Sprache auf den Geschichten-Seiten, Ursprungssprache neben der Zielsprache.
 * Kein KI-Aufruf.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isRtlUi, translate } from '../src/i18n/messages.ts'
import { countMissingSourceText, lineMissingSourceText } from '../shared/film-dialog-native.ts'
import { UI_LANGUAGE_OPTIONS, type UiLanguage } from '../src/lib/preferences.ts'
import { LANGUAGES, languageLabel } from '../shared/types.ts'

const codes = UI_LANGUAGE_OPTIONS.map((item) => item.code)
for (const code of ['de', 'en', 'fr', 'fa', 'tr', 'ar', 'uk', 'ti', 'so', 'es'] as UiLanguage[]) {
  assert.ok(codes.includes(code), code)
  const pictures = translate(code, 'chrome.pictures')
  const source = translate(code, 'create.sourceLang')
  const plan = translate(code, 'plan.title')
  assert.ok(pictures.length > 1, code)
  assert.ok(source.length > 1, code)
  assert.ok(plan.length > 1, code)
  if (code !== 'de') {
    assert.notEqual(source, 'Ursprungssprache', code)
    assert.notEqual(plan, 'Szenenplan', code)
    assert.notEqual(translate(code, 'dash.newStory'), 'Geschichte starten', code)
    assert.notEqual(translate(code, 'board.shotWide'), 'Totale', code)
  }
}

assert.equal(isRtlUi('fa'), true)
assert.equal(isRtlUi('ar'), true)
assert.equal(isRtlUi('de'), false)
assert.equal(isRtlUi('tr'), false)
assert.equal(isRtlUi('ti'), false)
assert.equal(isRtlUi('so'), false)
assert.equal(isRtlUi('uk'), false)
assert.equal(isRtlUi('es'), false)

for (const code of ['uk', 'ti', 'so', 'tr', 'ar', 'es']) {
  assert.ok(LANGUAGES.some((item) => item.code === code), code)
  assert.notEqual(languageLabel(code), code)
}

const editor = readFileSync(new URL('../src/pages/DialogEditorPage.tsx', import.meta.url), 'utf8')
assert.match(editor, /create\.sourceLang/)
assert.match(editor, /sourceLanguage/)
assert.match(editor, /aria-label=\{t\('create\.sourceLang'\)\}/)

const create = readFileSync(new URL('../src/pages/CreateDialogPage.tsx', import.meta.url), 'utf8')
assert.match(create, /sourceLanguage: lang/)
assert.doesNotMatch(create, /sourceLanguage: 'de'/)

const play = readFileSync(new URL('../src/components/PlayWords.tsx', import.meta.url), 'utf8')
assert.match(play, /dir="ltr"/)

const frenchOld = {
  id: '1',
  speaker: 'Ramo',
  kind: 'speech' as const,
  text: 'Bonjour Khan.',
  nativeText: '',
}
assert.equal(lineMissingSourceText(frenchOld, 'fr', 'de'), true)
assert.equal(lineMissingSourceText({ ...frenchOld, nativeText: 'Guten Tag, Khan.' }, 'fr', 'de'), false)
assert.equal(
  lineMissingSourceText({ ...frenchOld, text: 'Ramo hat Freunde eingeladen.' }, 'fr', 'de'),
  false,
)
assert.equal(lineMissingSourceText({ ...frenchOld, kind: 'action' }, 'fr', 'de'), false)
assert.equal(
  countMissingSourceText({
    targetLanguage: 'fr',
    sourceLanguage: 'de',
    sections: [{ id: 's', title: 'Szene', lines: [frenchOld, { ...frenchOld, id: '2', nativeText: 'Da.' }] }],
  }),
  1,
)

const aiSrc = readFileSync(new URL('../lib/ai.ts', import.meta.url), 'utf8')
const fillStart = aiSrc.indexOf('export async function fillMissingSourceLanguage')
const fillEnd = aiSrc.indexOf('export async function applyBirkenbihl')
const fillBody = aiSrc.slice(fillStart, fillEnd)
assert.equal(fillBody.split('chatJson').length - 1, 1)
assert.doesNotMatch(fillBody, /for \(/)
assert.match(editor, /editor\.fillSource/)
assert.match(editor, /api\.ai\.fillSource/)
assert.doesNotMatch(editor, /birkenbihlLang/)
assert.match(editor, /dialog\.sourceLanguage \|\| lang/)

const playPage = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
assert.match(playPage, /slideshow\.speaksSource/)

console.log('Oberflächen-Sprache: zehn Sprachen, Arabisch und Persisch von rechts nach links, Ursprungssprache neben der Zielsprache.')
