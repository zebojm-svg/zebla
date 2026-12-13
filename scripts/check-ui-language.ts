/**
 * Oberflächen-Sprache auf den Geschichten-Seiten, Ursprungssprache neben der Zielsprache.
 * Kein KI-Aufruf.
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { isRtlUi, translate } from '../src/i18n/messages.ts'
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

console.log('Oberflächen-Sprache: zehn Sprachen, Arabisch und Persisch von rechts nach links, Ursprungssprache neben der Zielsprache.')
