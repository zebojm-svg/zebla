/**
 * Aufsicht-Regie: JSON, Anwenden, Sperren, Kosten. Ohne KI.
 * Aufruf: npx tsx scripts/check-film-regie-aufsicht.ts
 */
import { readFileSync } from 'node:fs'
import {
  REGIE_AUFSICHT_RULES,
  REGIE_ROUND_RAPPEN,
  REGIE_VISION_RAPPEN,
  addRegieCost,
  applyRegieById,
  applyRegieCorrections,
  autorLineIds,
  countRegieSummary,
  emptyRegieReport,
  parseRegieAnswer,
  regieBrief,
  regieSystemPrompt,
  revertRegieById,
  skipReason,
  syntheticFaultsFound,
  syntheticRegieFaultDialog,
} from '../shared/film-regie-aufsicht.ts'
import { CAMERA_SHOT_RULES } from '../shared/film-kamera-regie.ts'
import type { Dialog } from '../shared/types.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (!REGIE_AUFSICHT_RULES.includes(CAMERA_SHOT_RULES.slice(0, 40))) {
  fail('Kamera-Regeln sind Teil der Aufsicht')
}
if (REGIE_ROUND_RAPPEN < 12 || REGIE_ROUND_RAPPEN > 15) fail('Runde steht in der Preistabelle')
if (REGIE_VISION_RAPPEN !== 0.5) fail('Bild-Blick 0,5 Rappen')

const dialog = syntheticRegieFaultDialog()
const parsed = parseRegieAnswer(
  {
    korrekturen: [
      {
        art: 'szene',
        stufe: 'sicher',
        warum: 'Die Eltern sind in dieser Szene nicht da.',
        person: 'Mama',
        op: 'raus',
        szene: '1',
      },
      {
        art: 'szene',
        stufe: 'sicher',
        warum: 'Papa gehört nicht auf den Markt.',
        person: 'Papa',
        op: 'raus',
        szene: '1',
      },
      {
        art: 'szene',
        stufe: 'sicher',
        warum: 'Es ist eine Plüschkatze, kein echtes Tier.',
        requisit: 'Plüschkatze',
        propId: 'katze-1',
      },
      {
        art: 'stimme',
        stufe: 'sicher',
        warum: 'Tara ist ein Mädchen und braucht eine Frauenstimme.',
        person: 'Tara',
        geschlecht: 'female',
      },
      {
        art: 'autor',
        stufe: 'sicher',
        warum: 'Das Finden des Geschenks ist stille Handlung und muss gesprochen werden.',
        zeile: 'l3',
        lineKind: 'narrator',
        text: 'Tara findet das Geschenk hinter dem Stand und atmet auf.',
      },
      {
        art: 'szene',
        stufe: 'sicher',
        warum: 'Es ist draussen ein Weihnachtsmarkt, kein Laden.',
        ort: 'draussen, Weihnachtsmarkt',
        szene: '1',
      },
      {
        art: 'szene',
        stufe: 'sicher',
        warum: 'Zweites Grundbild wäre teuer.',
        zweitesGrundbild: true,
        szene: '1',
      },
    ],
  },
  dialog,
  1,
)
const found = syntheticFaultsFound(parsed)
if (!found.parents || !found.plush || !found.voice || !found.spoken) {
  fail(`die vier Fehler werden gelesen: ${JSON.stringify(found)}`)
}

const applied = applyRegieCorrections(dialog, parsed, 'sicher')
const mamaGone = !applied.dialog.stageScenePlan?.rows[0]?.people.some((person) => person.name === 'Mama')
const papaGone = !applied.dialog.stageScenePlan?.rows[0]?.people.some((person) => person.name === 'Papa')
if (!mamaGone || !papaGone) fail('Eltern gehen raus')
if (applied.dialog.filmInventory?.props.find((prop) => prop.id === 'katze-1')?.nameDe !== 'Plüschkatze') {
  fail('Requisit wird Plüschkatze')
}
if (applied.dialog.speakerVoices?.Tara?.gender !== 'female') fail('Tara bekommt Frauenstimme')
const gift = applied.dialog.sections[0]?.lines.find((line) => line.id === 'l3')
if (gift?.kind !== 'narrator') fail('stille Handlung wird gesprochen')
if (applied.dialog.stagePlaces?.find((place) => place.key === 'markt')?.label !== 'draussen, Weihnachtsmarkt') {
  fail('Ort wird Weihnachtsmarkt')
}
if (applied.corrections.some((item) => item.extraBase && item.applied)) fail('zweites Grundbild nicht automatisch')
if (!autorLineIds(applied.corrections).includes('l3')) fail('Autor-Zeile merken')

const locked: Dialog = {
  ...dialog,
  speakerProfiles: { Tara: { gender: 'male', voiceName: 'Charon' } },
}
const voiceFix = parsed.find((item) => item.kind === 'stimme')
if (!voiceFix || !skipReason(locked, voiceFix)) fail('Benutzer-Stimme bleibt')

const hand: Dialog = {
  ...dialog,
  stageShotPlan: {
    source: 'hand',
    updatedAt: '',
    lines: { l1: { kind: 'nah', a: 'Tara', hand: true } },
    faces: [],
  },
}
const cam = parseRegieAnswer(
  {
    korrekturen: [
      {
        art: 'kamera',
        stufe: 'sicher',
        warum: 'Totale am Anfang.',
        zeile: 'l1',
        einstellung: 'totale',
      },
    ],
  },
  hand,
  1,
)[0]
if (!cam || !skipReason(hand, cam)) fail('Handwahl der Kamera bleibt')

const withReport: Dialog = {
  ...applied.dialog,
  regieReport: { ...emptyRegieReport(), corrections: applied.corrections },
}
const undone = revertRegieById(withReport, applied.corrections.find((item) => item.kind === 'stimme')?.id ?? '')
if (undone.speakerVoices?.Tara?.gender !== 'male') fail('Stimme lässt sich zurücknehmen')

const question = applied.corrections.find((item) => item.extraBase)
if (!question) fail('zweites Grundbild ist eine Frage')
const asked = applyRegieById(
  { ...applied.dialog, regieReport: { ...emptyRegieReport(), corrections: applied.corrections } },
  question.id,
)
if (asked.regieReport?.corrections.find((item) => item.id === question.id)?.applied) {
  fail('zweites Grundbild bleibt Frage')
}

const brief = regieBrief(dialog)
if (!brief.includes('Weihnachtsmarkt')) fail('Auftrag steht im Brief')
if (!brief.includes('Tara')) fail('Dialog steht im Brief')
if (!regieSystemPrompt().includes('autor')) fail('Prompt nennt autor')

const cost = addRegieCost(emptyRegieReport(), REGIE_ROUND_RAPPEN)
if (cost.costRappen !== REGIE_ROUND_RAPPEN) fail('Kosten werden gezählt')
const summary = countRegieSummary({
  at: '',
  rounds: 1,
  costRappen: 14,
  corrections: applied.corrections,
})
if (summary.applied < 4) fail('Zusammenfassung zählt Korrekturen')

const lib = readFileSync(new URL('../lib/film-regie-aufsicht.ts', import.meta.url), 'utf8')
if (!lib.includes('regieJsonWithModel')) fail('die Regie ruft Pro auf, Flash als Ersatz')
if (!lib.includes('rewriteAutorLines')) fail('der Autor schreibt betroffene Zeilen neu')
if (!lib.includes('REGIE_MAX_ROUNDS')) fail('höchstens zwei Runden')

const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
if (!api.includes("route === 'film-regie'")) fail('API film-regie')
if (!api.includes("route === 'film-regie-revert'")) fail('API zurücknehmen')

const evening = readFileSync(new URL('../src/story/FilmEvening.tsx', import.meta.url), 'utf8')
const prep = evening.slice(evening.indexOf('const prepare'), evening.indexOf('const paint'))
if (!prep.includes('filmRegie')) fail('Alles vorbereiten ruft die Aufsicht-Regie')
if (prep.indexOf('filmRegie') < prep.indexOf('filmStageShot')) fail('Regie nach der Kamera')
if (prep.indexOf('filmStageRoom') < prep.indexOf('filmRegie')) fail('Orte nach der Regie, vor dem teuren Bild')
if (!evening.includes('regieVisionOn')) fail('nach dem Malen optionaler Blick')

const page = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
if (!page.includes('<FilmRegieReport')) fail('Bericht steht auf der Bilder-Seite')

const audio = readFileSync(new URL('../lib/dialog-audio.ts', import.meta.url), 'utf8')
const ensure = audio.slice(audio.indexOf('export async function ensureDialogAudio'))
if (!ensure.includes("runFilmRegie") || !ensure.includes("'voice'")) fail('vor den Stimmen ein kurzer Regie-Blick')

const trySrc = readFileSync(new URL('../scripts/_try-regie.ts', import.meta.url), 'utf8')
if (!trySrc.includes('inspectRegieDialog')) fail('Prüfskript liest nur')
if (trySrc.includes('updateDialog') || trySrc.includes('runFilmRegie(')) fail('Prüfskript speichert nicht')
if (!trySrc.includes('2m18qOrApOPIyrpAIlZX')) fail('Cadeau im Prüfskript')
if (!trySrc.includes('ZjHRJouvWI33PAGFOfQI')) fail('Jugendliche im Prüfskript')
if (!trySrc.includes('wCV13vbBCiQLjaEHTeki')) fail('Park im Prüfskript')
if (!trySrc.includes('syntheticRegieFaultDialog')) fail('künstlicher Fall im Prüfskript')

console.log('OK regie-aufsicht Regeln')
