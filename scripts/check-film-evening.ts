/**
 * Ein Abend: vorbereiten, anschauen, Grundbilder zählen. Ohne KI.
 * Aufruf: npx tsx scripts/check-film-evening.ts
 */
import { readFileSync } from 'node:fs'
import {
  grundbildMasters,
  hasGrundbild,
  looksToSuggest,
  placesToDraw,
  planAlreadyRead,
  prepareOpen,
  readyToPaint,
  mastersMissingPeople,
  reviewOpen,
  sheetsToDraw,
  sheetsWithoutLook,
  styleSentenceToSave,
} from '../shared/film-evening.ts'
import { PARK_DIALOG_ID } from '../shared/film-figure-look.ts'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import type { Dialog } from '../shared/types.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function panel(id: string, placeKey: string, base?: string): FilmStoryboardPanel {
  return {
    id,
    caption: '',
    placements: [],
    stagePlaceKey: placeKey,
    ...(base ? { stageSceneBaseUrl: base } : {}),
  } as FilmStoryboardPanel
}

function boardOf(panels: FilmStoryboardPanel[]): FilmStoryboard {
  return { panels } as FilmStoryboard
}

const fresh: Dialog = {
  id: 'neu',
  sections: [
    { id: 'hof', title: 'Schulhof', lines: [] },
    { id: 'baecker', title: 'Bäckerei', lines: [] },
  ],
  filmInventory: { people: [{ name: 'Lina' }, { name: 'Noah' }, { name: 'Verkäuferin' }] },
} as Dialog

if (!prepareOpen(fresh, null)) fail('ohne Bilder ist Alles vorbereiten da')
if (readyToPaint(fresh, null)) fail('ohne Bilder gibt es noch keine Grundbilder')
if (styleSentenceToSave(fresh).length < 8) fail('leerer Stilsatz kommt aus dem Zeichenstil')
if (styleSentenceToSave({ ...fresh, stageStyleSentence: 'Aquarell' }).length) fail('ein gesetzter Stilsatz bleibt')

const named = {
  ...fresh,
  stageLooks: [{ name: 'Lina', appearance: 'grüner Pullover, graue Hose' }],
} as Dialog
const names = looksToSuggest(named, null)
if (names.includes('Lina')) fail('gefülltes Aussehen bleibt')
if (!names.includes('Noah') || !names.includes('Verkäuferin')) fail('leere Figuren bekommen einen Vorschlag')
const cleared = {
  ...fresh,
  stageLooks: [{ name: 'Noah', appearance: '' }],
} as Dialog
if (looksToSuggest(cleared, null).includes('Noah')) fail('geleertes Aussehen bleibt leer')
if (
  looksToSuggest(
    { ...fresh, id: PARK_DIALOG_ID, filmInventory: { people: [{ name: 'Ramo' }] } } as Dialog,
    null,
  ).includes('Ramo')
) {
  fail('eingetragener Park-Satz bleibt')
}

const oneRoom = {
  ...fresh,
  stagePlaces: [
    { key: 'sec:hof', label: 'Schulhof' },
    { key: 'sec:baecker', label: 'Bäckerei' },
  ],
  stageRooms: [{ key: 'sec:hof', label: 'Schulhof', imageUrl: 'https://example.com/hof.png' }],
  stageStyleSentence: 'Filmzeichnung',
  stageLooks: [
    { name: 'Lina', appearance: 'rotes Kleid' },
    { name: 'Noah', appearance: 'grüner Pullover' },
    { name: 'Verkäuferin', appearance: 'weisse Schürze' },
  ],
  stageFigures: [
    { name: 'Lina', sheetUrl: 'https://example.com/lina.png', poses: [] },
  ],
  stageScenePlan: { source: 'regel' as const, rows: [] },
}
const openBoard = boardOf([
  panel('p1', 'sec:hof'),
  panel('p2', 'sec:baecker'),
])
if (placesToDraw(oneRoom).map((place) => place.label).join(',') !== 'Bäckerei') {
  fail('ein gezeichneter Ort bleibt, der leere kommt dran')
}
if (sheetsToDraw(oneRoom, openBoard).join(',') !== 'Noah,Verkäuferin') fail('ein Figurenbogen bleibt')
if (sheetsWithoutLook(oneRoom, openBoard).length) fail('mit Aussehen-Satz darf der Bogen gezeichnet werden')
const bareLooks = { ...fresh, stageLooks: [{ name: 'Lina', appearance: '' }] } as Dialog
if (sheetsWithoutLook(bareLooks, openBoard).join(',') !== 'Lina,Noah,Verkäuferin') {
  fail('ohne Aussehen-Satz wird kein Bogen gezeichnet')
}
if (planAlreadyRead(oneRoom)) fail('die Regel ist noch kein Lesen')
if (!prepareOpen(oneRoom, openBoard)) fail('fehlende Schritte lassen den Knopf da')

const ready = {
  ...oneRoom,
  stageRooms: [
    { key: 'sec:hof', label: 'Schulhof', imageUrl: 'https://example.com/hof.png' },
    { key: 'sec:baecker', label: 'Bäckerei', imageUrl: 'https://example.com/baecker.png' },
  ],
  stageFigures: [
    { name: 'Lina', sheetUrl: 'https://example.com/lina.png', poses: [] },
    { name: 'Noah', sheetUrl: 'https://example.com/noah.png', poses: [] },
    { name: 'Verkäuferin', sheetUrl: 'https://example.com/verkauf.png', poses: [] },
  ],
  stageScenePlan: { source: 'gelesen' as const, rows: [] },
}
const half = boardOf([
  panel('p1', 'sec:hof', 'https://example.com/grund-hof.png'),
  panel('p2', 'sec:baecker'),
])
if (prepareOpen(ready, half)) fail('ist ein Grundbild da, verschwindet Alles vorbereiten')
if (!hasGrundbild(ready, half)) fail('das vorhandene Grundbild zählt')
if (grundbildMasters(ready, half).join(',') !== 'p2') fail('nur die Szene ohne Grundbild')
if (!readyToPaint(ready, half)) fail('danach Alle Grundbilder malen')
if (grundbildMasters(ready, half).length !== 1) fail('die Kosten sind ein KI-Bild')
const done = boardOf([
  panel('p1', 'sec:hof', 'https://example.com/grund-hof.png'),
  panel('p2', 'sec:baecker', 'https://example.com/grund-baecker.png'),
])
if (readyToPaint(ready, done) || prepareOpen(ready, done)) fail('fertige Grundbilder brauchen keinen Knopf')
if (!reviewOpen(ready, done)) fail('nach dem Malen bleibt Bitte anschauen')
if (mastersMissingPeople(ready, done).join(',') !== 'p1,p2') fail('Grundbilder ohne Markierung werden noch gesucht')

const page = readFileSync(new URL('../src/story/FilmEvening.tsx', import.meta.url), 'utf8')
if (!page.includes('Alles vorbereiten') || !page.includes('Alle Grundbilder malen')) fail('die beiden Knöpfe fehlen')
if (!page.includes('Bitte anschauen') || !page.includes('board.again')) fail('die Liste zum Anschauen fehlt')
if (!page.includes('scrollIntoView') || !page.includes('SmallImg')) fail('die Liste zeigt Bilder und springt hin')
if (!page.includes('Ort ${i + 1} von ${places.length}')) fail('der Fortschritt nennt Ort 1 von 2')
if (!page.includes('filmStageSceneBeautifyAccept')) fail('das Grundbild wird übernommen, ohne Prüfschleife')
if (page.includes('judge') || page.includes('filmStageSceneBeautifyDiscard')) fail('keine Prüfschleife, kein Wegwerfen')
const paintAt = page.indexOf('const paint = async')
const paintFn = page.slice(paintAt, page.indexOf('const redoPlace'))
if (paintFn.split('filmStageSceneBeautify(').length !== 2) fail('jede Szene wird einmal gemalt')
if (!paintFn.includes('Personen und Dinge, Grundbild')) fail('Personen und Dinge läuft für jedes Grundbild, auch das letzte')
if (!page.includes('keepStyle')) fail('ein leerer Stilsatz wird noch einmal geschrieben')
if (!page.includes('filmStageShot')) fail('Alles vorbereiten ruft die Kamera-Regie nach dem Szenenplan')
if (!page.includes('filmRegie')) fail('Alles vorbereiten ruft die Aufsicht-Regie nach der Kamera')
const prepFn = page.slice(page.indexOf('const prepare'), page.indexOf('const paint'))
if (prepFn.indexOf('filmRegie') < prepFn.indexOf('filmStageShot')) fail('Regie nach der Kamera')
if (prepFn.indexOf('filmStageRoom') < prepFn.indexOf('filmRegie')) fail('Orte nach der Regie')
if (!page.includes('sheetsWithoutLook')) fail('der Bogen wartet auf den gespeicherten Aussehen-Satz')
if (!page.includes('Der Bogen wurde nicht gezeichnet')) fail('leeres Aussehen hält den Lauf an')

const lookSrc = readFileSync(new URL('../lib/film-figure-sheet.ts', import.meta.url), 'utf8')
const lookFn = lookSrc.split('export async function suggestEmptyLooks')[1]?.split('export async function')[0] ?? ''
if (!lookFn.includes('Kleidung mit Farben')) fail('das Aussehen nennt Kleidung mit Farben')
if (lookFn.split('chatJson').length !== 2) fail('das Aussehen ist ein Text-Aufruf')
if (!lookFn.includes('!storedLook')) fail('gefülltes Aussehen wird nicht überschrieben')

const boardPage = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
const setup = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
if (!setup.includes('if (disabled) return')) fail('ein gesperrtes Feld speichert keinen leeren Stilsatz')
if (!boardPage.includes('<FilmEvening')) fail('der Knopf steht oben auf Bilder')
if (boardPage.includes('Zielsprache machen')) fail('Zielsprache machen bleibt unter Text')
if (boardPage.includes('Teile fehlen')) fail('der Hinweis Teile fehlen ist weg')

console.log('OK evening')
