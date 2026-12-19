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
  const story = translate(code, 'chrome.story')
  const mimic = translate(code, 'chrome.mimic')
  const guide = translate(code, 'guide.title')
  const source = translate(code, 'create.sourceLang')
  const plan = translate(code, 'plan.title')
  assert.ok(pictures.length > 1, code)
  assert.ok(story.length > 1, code)
  assert.ok(mimic.length > 1, code)
  assert.ok(guide.length > 1, code)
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
assert.match(playPage, /shownSpeaker/)

const mustDiffer = [
  'nav.stories',
  'nav.public',
  'nav.classes',
  'story.box',
  'story.cast',
  'story.look',
  'editor.speakerSex',
  'editor.askPictures',
  'chrome.narrator',
  'board.again',
  'board.base',
  'board.wrong',
  'board.stylePlaces',
  'board.planFigures',
  'board.sendPaint',
  'board.checkScene',
  'board.playScene',
  'board.sceneMore',
  'board.findPeople',
  'board.collapse',
  'dashboard.rename',
  'dashboard.move',
  'dash.public',
  'common.delete',
  'editor.stopShare',
  'dash.story',
  'chrome.play',
] as const
for (const code of ['en', 'fr', 'fa', 'tr', 'ar', 'uk', 'ti', 'so', 'es'] as UiLanguage[]) {
  for (const key of mustDiffer) {
    assert.notEqual(translate(code, key), translate('de', key), `${code} ${key}`)
  }
}
assert.equal(translate('de', 'chrome.narrator'), 'Erzähler')
assert.equal(translate('en', 'nav.pro'), 'Pro')
assert.notEqual(translate('en', 'chrome.catalog'), 'Katalog')
assert.notEqual(translate('fr', 'chrome.catalog'), 'Katalog')
assert.equal(translate('tr', 'chrome.catalog'), 'Katalog')

function withoutComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\|\| 'Erzähler'/g, '')
}

function hasFixedGerman(src: string, phrase: string): boolean {
  const esc = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (new RegExp(`['"\`]${esc}(?:\\s*[.…!?]*)?['"\`]`).test(src)) return true
  return src.split('\n').some((line) => {
    const text = line.trim()
    return text === phrase || text === `${phrase}.` || text === `${phrase} …`
  })
}

const pageFiles = [
  'src/components/Layout.tsx',
  'src/pages/DashboardPage.tsx',
  'src/pages/DialogEditorPage.tsx',
  'src/pages/SlideshowPage.tsx',
  'src/story/StoryMetaSheet.tsx',
  'src/components/VisualBriefPanel.tsx',
  'src/story/FilmStoryboardPage.tsx',
  'src/story/FilmStoryboardPrintPage.tsx',
  'src/story/FilmEvening.tsx',
  'src/story/FilmSceneBase.tsx',
  'src/story/FilmStageSetup.tsx',
  'src/story/FilmStageBeautify.tsx',
  'src/story/FilmSceneGenerate.tsx',
  'src/story/FilmScenePreview.tsx',
  'src/story/RedoFix.tsx',
  'src/story/FilmKonfigWorkbench.tsx',
]
const fixedGerman = [
  'Geschichten',
  'Diese Geschichte',
  'Noch kein Klick',
  'Geschlecht der Sprecher',
  'Vor den Bildern nachfragen',
  'Alle zuklappen',
  'Szene weiter erzeugen',
  'Szene neu erzeugen',
  'Szene prüfen',
  'Szene abspielen',
  'Grundbild dieser Szene',
  'Personen und Dinge im Grundbild neu finden',
  'Figuren planen',
  'Senden — jetzt malen',
  'Was stimmt nicht',
  'Stil und Orte',
  'Mimik malen',
  'Wer spielt mit',
  'Licht und Blick',
  'Freigabe beenden',
  'Umbenennen',
  'Verschieben',
  'Nochmals',
  'Totale',
  'Abspielen',
  'Katalog',
  'Öffentlich',
  'Klassen',
  'Löschen',
  'Geschichte',
  'Erzähler',
]
for (const file of pageFiles) {
  const src = withoutComments(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'))
  for (const phrase of fixedGerman) {
    assert.equal(hasFixedGerman(src, phrase), false, `${file} ${phrase}`)
  }
}

console.log('Oberflächen-Sprache: zehn Sprachen, Arabisch und Persisch von rechts nach links, Ursprungssprache neben der Zielsprache. Text, Bilder, Abspielen und Übersicht ohne feste deutsche Beschriftung.')
