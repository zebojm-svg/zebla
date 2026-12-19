/**
 * Titel-Platzhalter und Timeout-Texte (ohne echte KI).
 * Aufruf: npx tsx scripts/check-film-autosave.ts
 */
import { readFileSync } from 'node:fs'
import {
  clientTimeoutMessage,
  FILM_PLAN_TIMEOUT_MS,
  TEXT_AI_TIMEOUT_MS,
  isBoardPlanPath,
  isImageGenPath,
  isStillEditPlanPath,
  isTextAiPath,
} from '../shared/api-timeout.ts'
import {
  displayFilmTitle,
  EMPTY_FILM_TITLE,
  placeholderDraftSection,
  resolvedFilmTitle,
} from '../shared/film-draft.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (FILM_PLAN_TIMEOUT_MS < 100_000 || FILM_PLAN_TIMEOUT_MS > 120_000) {
  fail('Film-Wartezeit muss knapp unter 120 s liegen')
}
if (TEXT_AI_TIMEOUT_MS !== FILM_PLAN_TIMEOUT_MS) fail('Übersetzen wartet genauso lange wie der Filmplan')
if (!isTextAiPath('/translate')) fail('/translate ist Text-KI')
if (!isTextAiPath('/birkenbihl')) fail('/birkenbihl ist Text-KI')
if (isTextAiPath('/image')) fail('/image ist keine Text-KI')
const trAbort = clientTimeoutMessage('/birkenbihl', 'abort')
if (!trAbort.toLowerCase().includes('zwei minuten') && !trAbort.toLowerCase().includes('deutsch')) {
  fail('Birkenbihl-Timeout erklärt das Warten')
}
const zielAbort = clientTimeoutMessage('/translate', 'abort')
if (!zielAbort.includes('Zielsprache machen')) {
  fail('Zielsprache-Timeout muss denselben Knopf nennen, nicht Deutsch unter die Zeilen')
}
if (zielAbort.includes('Deutsch unter die Zeilen')) {
  fail('Zielsprache-Timeout darf nicht auf den alten Knopf zeigen')
}
if (!zielAbort.includes('fertigen Zeilen bleiben')) {
  fail('Zielsprache-Timeout: fertige Zeilen bleiben')
}
if (!zielAbort.includes('fehlenden Zeilen')) {
  fail('Zielsprache-Timeout: nur die fehlenden Zeilen')
}
const clientSrc = readFileSync(new URL('../src/api/client.ts', import.meta.url), 'utf8')
if (!clientSrc.includes('FUNCTION_INVOCATION_FAILED')) {
  fail('FUNCTION_INVOCATION_FAILED muss denselben Zielsprache-Text zeigen')
}

if (!isImageGenPath('/image')) fail('/image ist Bild')
if (!isImageGenPath('/story-generate-character')) fail('Figur-Zeichnen ist Bild')
if (!isImageGenPath('/film-storyboard-still')) fail('Szenen-Standbild ist Bild')
if (isImageGenPath('/film-storyboard-still-plan')) fail('Packzettel-Plan ist kein Bild')
if (!isStillEditPlanPath('/film-storyboard-still-plan')) fail('Packzettel-Plan ist Bild-ändern-Plan')
const packAbort = clientTimeoutMessage('/film-storyboard-still-plan', 'abort')
if (!packAbort.includes('Bild ändern')) fail('Packzettel-Timeout nennt Bild ändern')
if (!packAbort.includes('Zeitlimit')) fail('Packzettel-Timeout nennt Zeitlimit')
if (packAbort.includes('Diese Szene erzeugen')) fail('Packzettel-Timeout nicht Szene erzeugen')
if (isImageGenPath('/film-from-prompt')) fail('Film-Prompt ist kein Bild')
if (!isTextAiPath('/film-regie')) fail('Aufsicht-Regie ist Text-KI')
if (!isTextAiPath('/film-regie-vision')) fail('Bild-Blick der Regie ist Text-KI')
if (isImageGenPath('/film-regie')) fail('Aufsicht-Regie ist kein Bild')
if (isImageGenPath('/film-storyboard')) fail('Storyboard-Plan ist kein Bild')
if (isImageGenPath('/film-storyboard-reset')) fail('Vom-Text-neu ist kein Bild')

const imgAbort = clientTimeoutMessage('/image', 'abort')
if (!imgAbort.includes('Bild')) fail('Bild-Timeout muss Bild erwähnen')
if (imgAbort.includes('auf einmal')) fail('Ein Bild darf nicht so tun, als hätte man mehrere zugleich verlangt')
if (!clientSrc.includes('IMAGE_CLIENT_TIMEOUT_MS')) fail('Bild-Aufrufe warten lang genug')

const filmAbort = clientTimeoutMessage('/film-from-prompt', 'abort')
if (filmAbort.includes('Bild')) fail('Film-Timeout darf nicht so tun, als wäre es ein Bild')
if (!filmAbort.includes('noch einmal')) fail('Film-Timeout: bitte noch einmal versuchen')

if (!isBoardPlanPath('/film-storyboard')) fail('Storyboard-Plan ist Board-Plan')
if (!isBoardPlanPath('/film-storyboard-reset')) fail('Vom-Text-neu ist Board-Plan')
if (isBoardPlanPath('/film-from-prompt')) fail('Film-Prompt ist kein Board-Plan')
const filmServer = clientTimeoutMessage('/film-storyboard', 'server')
if (filmServer.includes('einzelnes Bild') || filmServer.includes('Bild generieren')) {
  fail('Server-Film-Timeout ohne Bild-Text')
}
if (!filmServer.includes('Bilder planen')) fail('Storyboard-Timeout nennt den Knopf Bilder planen')
if (!filmServer.includes('ohne extra KI')) fail('Storyboard-Timeout: extra KI war das Problem')
const clientPlan = readFileSync(new URL('../src/api/client.ts', import.meta.url), 'utf8')
if (!clientPlan.includes('cheapAi = false')) fail('Client schickt Storyboard-Plan ohne extra KI')

if (resolvedFilmTitle('Park', 'langer prompt') !== 'Park') fail('gesetzter Titel bleibt')
if (resolvedFilmTitle('  ', 'Julien im Park\nTara kommt') !== 'Julien im Park') {
  fail('kurzer erster Satz bleibt der Titel')
}
if (
  resolvedFilmTitle(
    '',
    'Ramo und Schöme sitzen auf der Bank und reden über den ganzen Tag.',
  ) !== EMPTY_FILM_TITLE
) {
  fail('langer Auftragssatz wird nicht der Titel')
}
if (resolvedFilmTitle('', '   \n  ') !== EMPTY_FILM_TITLE) fail('gar nichts → Ohne Titel')
if (displayFilmTitle('') !== EMPTY_FILM_TITLE) fail('Anzeige leer → Ohne Titel')
if (displayFilmTitle('Mein Film') !== 'Mein Film') fail('Anzeige mit Titel')

const draft = placeholderDraftSection('s1', 'l1')
if (!draft.lines.length) fail('Entwurf braucht mindestens eine Zeile')
if (draft.title !== 'Entwurf') fail('Platzhalter-Abschnitt heisst Entwurf')

console.log('OK film-autosave')
