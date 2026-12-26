/**
 * Lebendig 2: Augen, Blick, Hand. Zuerst nur die Park-Geschichte. Tiere nicht.
 * Aufruf: npx tsx scripts/check-film-living.ts
 */
import { readFileSync } from 'node:fs'
import {
  isLivingStory,
  LIVING_DIALOG_ID,
  livingBlinkPrompt,
  livingEditCount,
  livingGazePrompt,
  livingGesturePrompt,
  livingJobs,
  livingMouthPrompt,
  livingParts,
  livingSameExcept,
  writeBenchMouth,
  writeMimicLiving,
  type StageMimicShot,
} from '../shared/film-mimic.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (!isLivingStory(LIVING_DIALOG_ID)) fail('die Park-Geschichte ist der Versuch')
if (isLivingStory('andere')) fail('andere Geschichten bleiben aussen vor')
if (livingParts('spricht').join(',') !== 'blink,gaze,gesture') fail('sprechen hat höchstens drei Fassungen')
if (livingParts('hoert').includes('gesture')) fail('die Hand nur beim Sprechen')
if (livingParts('denkt').length !== 2) fail('Zuhören und Nachdenken ohne Hand')

const shots: StageMimicShot[] = [
  { name: 'Ramo', mood: 'spricht', url: 'https://example/spricht.png' },
  { name: 'Ramo', mood: 'hoert', url: 'https://example/hoert.png' },
  { name: 'Schöme', mood: 'spricht', url: 'https://example/schoeme.png' },
  { name: 'Minka', mood: 'spricht', url: 'https://example/katze.png' },
]
if (livingJobs(shots).length !== 11) fail('jede Mimik-Nahaufnahme, Hand nur bei spricht')
if (livingEditCount(shots, (name) => name !== 'Minka') !== 8) fail('eine Katze bekommt keine Fassungen')
if (!livingJobs(shots).some((job) => job.name === 'Ramo' && job.mood === 'hoert' && job.part === 'blink')) {
  fail('auch Zuhören bekommt Augen zu')
}

const blink = livingBlinkPrompt('Ramo').toLowerCase()
const gaze = livingGazePrompt('Ramo').toLowerCase()
const hand = livingGesturePrompt('Ramo').toLowerCase()
if (!blink.includes('only the eyes')) fail('Blinzeln ändert nur die Augen')
if (!gaze.includes('only the direction of the eyes')) fail('Blick ändert nur die Augen')
if (!hand.includes('only that hand')) fail('Geste ändert nur die Hand')
if (!livingSameExcept({ gleich: true })) fail('gleiche Fassung bleibt')
if (livingSameExcept({ gleich: false })) fail('abweichende Fassung fällt weg')

const saved = writeMimicLiving(
  shots,
  { name: 'Schöme', mood: 'spricht', blinkUrl: 'https://example/zu.png' },
  (a, b) => a === b,
)
const schoeme = saved.find((shot) => shot.name === 'Schöme' && shot.mood === 'spricht')
if (schoeme?.blinkUrl !== 'https://example/zu.png') fail('Blinzeln hängt an dieser Mimik')
if (schoeme?.url !== 'https://example/schoeme.png') fail('die Vorlage bleibt')
if (saved.find((shot) => shot.name === 'Ramo' && shot.mood === 'spricht')?.blinkUrl) {
  fail('eine andere Person bekommt die Fassung nicht')
}
if (saved.find((shot) => shot.name === 'Schöme' && shot.mood === 'hoert')) fail('Zuhören von Schöme gibt es nicht')

const page = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const ui = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
const api = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
const mouth = livingMouthPrompt('Ramo', ['Schöme']).toLowerCase()
if (!mouth.includes('only ramo')) fail('im Weiten öffnet sich nur der Mund des Sprechers')
if (!mouth.includes('schöme') && !mouth.includes('schoeme')) fail('die andere Person bleibt')
const mouths = writeBenchMouth(undefined, { name: 'Ramo', url: 'https://example/mund.png' }, (a, b) => a === b)
if (mouths[0]?.url !== 'https://example/mund.png') fail('der Mund hängt an dieser Person')
if (!page.includes("kind === 'halbnah'")) fail('Lebendig gilt auch für Beide halbnah')
if (!page.includes('sameFigureName(shot.name, spokenLine.speaker)')) fail('Abspielen nimmt den Mund nur beim Sprecher')
if (!page.includes('mouthRoundAt(')) fail('runder Mund bei o und u')
if (!page.includes('handActive && handUp')) fail('Hand bewegt sich nur beim Sprechen')
if (!page.includes('mouthOpen')) fail('der Mund geht nur während des Wortes auf')
if (!page.includes('mouthClosed:')) fail('Mund zu kommt vom Mimik-Bild')
if (!page.includes('patchFor')) fail('Lebendig legt nur kleine Stücke über das Bild')
if (page.includes('living-breath')) fail('das Bild atmet nicht mehr, das störte die Kamerafahrten')
if (!page.includes('first ? 800')) fail('das erste Blinzeln kommt in der Zeile')
const reader = readFileSync(new URL('../src/hooks/useSpeechReader.ts', import.meta.url), 'utf8')
if (reader.includes('createMediaElementSource')) fail('die Stimme läuft nicht durch die Ton-Messung')
if (!page.includes('slideshow.living')) fail('Schalter Lebendig im Abspielen')
if (!page.includes('isAnimalFigure')) fail('Tiere bekommen im Abspielen keine Animation')
if (!page.includes('150')) fail('Blinzeln dauert etwa 150 ms')
if (page.includes('gestureUrl')) fail('die Hand tauscht nicht mehr das ganze Bild (folgt mit Stücken)')
if (!page.includes('gazePatch')) fail('Blick ab und zu')
if (!css.includes('80ms')) fail('Überblendung 80 ms')
if (!css.includes('slideshow-living-piece')) fail('Stücke liegen genau über dem Bild')
if (!ui.includes('board.living') || !ui.includes('livingN')) fail('Knopf nennt die Zahl der KI-Bilder')
if (!ui.includes('isLivingStory')) fail('der Knopf gilt zuerst nur für die Park-Geschichte')
if (!ui.includes('livingJobs')) fail('ein Knopf für alle Mimik-Nahaufnahmen der Szene')
if (!api.includes('Tiere bekommen keine Mund-Animation.')) fail('der Server malt keine Tier-Münder')
if (!api.includes('livingOnlyThePart')) fail('nach dem Malen wird mit der Vorlage verglichen')
if (!api.includes('Ist ausser')) fail('die Frage heisst: ist ausser Augen oder Hand alles gleich')
if (!api.includes('isLivingStory')) fail('der Server malt Lebendig zuerst nur für die Park-Geschichte')

console.log('OK: Lebendig 2 für die Park-Geschichte, nicht für Tiere')

// Ausschnitte: runder Mund und Kosten
import('../shared/film-mimic.js').then(({ mouthRoundAt, livingGesturePrompt, livingRoundPrompt }) => {
  if (!mouthRoundAt('Bonjour Mira', 0)) fail('«Bonjour» hat ein o: runder Mund')
  if (mouthRoundAt('Salle sept', 1)) fail('«sept» ohne o und u: offener Mund')
  if (!livingGesturePrompt('Leyla').includes('thumb')) fail('Hand mit Handy: der Daumen bewegt sich')
  if (!livingRoundPrompt('Leyla').includes('round')) fail('runder Mund wird gemalt')
})
