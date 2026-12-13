/**
 * Lebendige Nahaufnahme: zuerst nur Ramo in der Park-Geschichte.
 * Aufruf: npx tsx scripts/check-film-living.ts
 */
import { readFileSync } from 'node:fs'
import {
  isLivingTry,
  livingEditCount,
  livingEyesPrompt,
  livingMouthPrompt,
  writeMimicLiving,
  type StageMimicShot,
} from '../shared/film-mimic.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const park = 'wCV13vbBCiQLjaEHTeki'
if (!isLivingTry(park, 'Ramo')) fail('Ramo in der Park-Geschichte')
if (isLivingTry(park, 'Schöme')) fail('Schöme noch nicht')
if (isLivingTry('andere', 'Ramo')) fail('andere Geschichte noch nicht')

const shots: StageMimicShot[] = [
  { name: 'Ramo', mood: 'spricht', url: 'https://example/spricht.png' },
  { name: 'Ramo', mood: 'hoert', url: 'https://example/hoert.png' },
  { name: 'Schöme', mood: 'spricht', url: 'https://example/schoeme.png' },
]
if (livingEditCount(park, shots) !== 2) fail('zwei KI-Bilder für Ramos spricht')
if (livingEditCount('andere', shots) !== 0) fail('andere Geschichte bleibt bei null')

const mouth = livingMouthPrompt('Ramo').toLowerCase()
const eyes = livingEyesPrompt('Ramo').toLowerCase()
if (!mouth.includes('only the mouth')) fail('Mund-Edit ändert nur den Mund')
if (!eyes.includes('only the eyes')) fail('Augen-Edit ändert nur die Augen')

const saved = writeMimicLiving(shots, { name: 'Ramo', mouthUrl: 'https://example/zu.png' }, (a, b) => a === b)
const ramo = saved.find((shot) => shot.name === 'Ramo' && shot.mood === 'spricht')
if (ramo?.mouthUrl !== 'https://example/zu.png') fail('Mund-zu hängt an spricht')
if (ramo?.url !== 'https://example/spricht.png') fail('die Vorlage bleibt')
if (saved.find((shot) => shot.name === 'Schöme')?.mouthUrl) fail('Schöme bekommt das Edit nicht')

const page = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
const hook = readFileSync(new URL('../src/hooks/useSpeechReader.ts', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const ui = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
const api = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!page.includes('Lebendig') && !page.includes('slideshow.living')) fail('Schalter Lebendig im Abspielen')
if (!page.includes('120')) fail('Blinzeln dauert 120 ms')
if (!hook.includes('AnalyserNode')) fail('Mund folgt der Lautstärke')
if (!hook.includes('100')) fail('Mund wechselt etwa zehnmal pro Sekunde')
if (!css.includes('scale(1.006)')) fail('leichtes Atmen')
if (!css.includes('4s')) fail('Atemzug vier Sekunden')
if (!ui.includes('board.living') || !ui.includes('livingN')) fail('Knopf nennt die Zahl der KI-Bilder')
if (!api.includes('Zuerst nur Ramo in der Park-Geschichte.')) fail('der Versuch bleibt bei Ramo')
if (!api.includes('livingMouthPrompt') || !api.includes('livingEyesPrompt')) fail('Edits nutzen die enge Vorlage')

console.log('OK: Lebendig nur für Ramo')
