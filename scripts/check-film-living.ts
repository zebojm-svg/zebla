/**
 * Lebendige Nahaufnahme für jede Person mit Bild «spricht». Tiere nicht.
 * Aufruf: npx tsx scripts/check-film-living.ts
 */
import { readFileSync } from 'node:fs'
import {
  livingEditCount,
  livingEyesPrompt,
  livingMouthPrompt,
  livingShotNames,
  writeMimicLiving,
  type StageMimicShot,
} from '../shared/film-mimic.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const shots: StageMimicShot[] = [
  { name: 'Ramo', mood: 'spricht', url: 'https://example/spricht.png' },
  { name: 'Ramo', mood: 'hoert', url: 'https://example/hoert.png' },
  { name: 'Schöme', mood: 'spricht', url: 'https://example/schoeme.png' },
  { name: 'Minka', mood: 'spricht', url: 'https://example/katze.png' },
]
if (livingShotNames(shots).length !== 3) fail('jede Person mit spricht zählt')
if (livingEditCount(shots) !== 6) fail('zwei KI-Bilder pro Person')
if (livingEditCount(shots, (name) => name !== 'Minka') !== 4) fail('eine Katze bekommt keine Mund-Animation')

const mouth = livingMouthPrompt('Ramo').toLowerCase()
const eyes = livingEyesPrompt('Ramo').toLowerCase()
if (!mouth.includes('only the mouth')) fail('Mund-Edit ändert nur den Mund')
if (!eyes.includes('only the eyes')) fail('Augen-Edit ändert nur die Augen')

const saved = writeMimicLiving(shots, { name: 'Schöme', mouthUrl: 'https://example/zu.png' }, (a, b) => a === b)
const schoeme = saved.find((shot) => shot.name === 'Schöme' && shot.mood === 'spricht')
if (schoeme?.mouthUrl !== 'https://example/zu.png') fail('Mund-zu hängt an spricht')
if (schoeme?.url !== 'https://example/schoeme.png') fail('die Vorlage bleibt')
if (saved.find((shot) => shot.name === 'Ramo')?.mouthUrl) fail('eine andere Person bekommt das Edit nicht')

const page = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
const hook = readFileSync(new URL('../src/hooks/useSpeechReader.ts', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
const ui = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
const api = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!page.includes('Lebendig') && !page.includes('slideshow.living')) fail('Schalter Lebendig im Abspielen')
if (!page.includes('isAnimalFigure')) fail('Tiere bekommen im Abspielen keine Mund-Animation')
if (!page.includes('120')) fail('Blinzeln dauert 120 ms')
if (!hook.includes('AnalyserNode')) fail('Mund folgt der Lautstärke')
if (!hook.includes('100')) fail('Mund wechselt etwa zehnmal pro Sekunde')
if (!css.includes('scale(1.006)')) fail('leichtes Atmen')
if (!css.includes('4s')) fail('Atemzug vier Sekunden')
if (!ui.includes('board.living') || !ui.includes('livingN')) fail('Knopf nennt die Zahl der KI-Bilder')
if (!ui.includes('livingNames')) fail('ein Knopf für alle Personen der Szene')
if (!api.includes('Tiere bekommen keine Mund-Animation.')) fail('der Server malt keine Tier-Münder')
if (!api.includes('livingMouthPrompt') || !api.includes('livingEyesPrompt')) fail('Edits nutzen die enge Vorlage')

console.log('OK: Lebendig für jede sprechende Person, nicht für Tiere')
