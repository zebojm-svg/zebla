/**
 * Drehbuch: Autor lesen, Regie einarbeiten, Hinweis einarbeiten, Vorlagen wählen. Ohne Schlüssel.
 */
import { readFileSync } from 'node:fs'
import {
  applyBriefFix,
  applyRegieToBriefs,
  briefPaintLine,
  briefWantsFigure,
  briefWantsStyle,
  cleanRefs,
  DREHBUCH_RAPPEN,
  parseAutorBriefs,
  viewsFromBriefs,
  type BriefRefOption,
} from '../shared/film-drehbuch.js'
import type { ShotLineInfo, ShotWorld } from '../shared/film-kamera-regie.js'

function fail(msg: string): never {
  console.error('FEHLER:', msg)
  process.exit(1)
}

const lines: ShotLineInfo[] = [
  { id: 'z1', speaker: 'Julien', kind: 'speech', text: 'Schau mal!', sceneKey: '1' },
  { id: 'z2', speaker: 'Tara', kind: 'speech', text: 'Eine Taschenlampe.', sceneKey: '1' },
  { id: 'z3', speaker: 'Papa', kind: 'speech', text: 'Essen!', sceneKey: '2' },
]
const worlds: ShotWorld[] = [
  { sceneKey: '1', people: ['Julien', 'Tara'], things: [], speakers: ['Julien', 'Tara'] },
  { sceneKey: '2', people: ['Papa', 'Julien'], things: [], speakers: ['Papa'] },
]
const options: BriefRefOption[] = [
  { key: 'figur:Julien', about: 'Figurenbogen von Julien, aus dieser Geschichte' },
  { key: 'figur:Tara', about: 'Figurenkarte von Tara, aus einer ANDEREN Geschichte' },
  { key: 'stil', about: 'Stilbild' },
]
const optionsFor = () => options

const autor = {
  bilder: [
    { szene: '1', art: 'grundbild', personen: ['Julien', 'Tara'], sehen: 'Beide schauen ins Heft.', malen: 'Wide shot in the mall, Julien and Tara side by side looking into a brochure.', vorlagen: ['figur:Julien', 'figur:Hund', 'stil'], warum: 'Hier finden sie die Idee.' },
    { szene: '1', art: 'grundbild', personen: ['Julien'], sehen: 'doppelt', malen: 'A second base picture that must be ignored.', vorlagen: [] },
    { szene: '1', art: 'haende', id: 'z2', personen: ['Tara'], sehen: 'Taras Hände mit dem Heft', malen: 'Close-up of Tara’s hands holding the brochure open on the flashlight page.', vorlagen: ['figur:Tara'], warum: 'Das Ding der Geschichte.' },
    { szene: '1', art: 'schulter', id: 'zX', personen: ['Tara'], sehen: 'falsche Zeile', malen: 'Over the shoulder shot on a line that does not exist.' },
    { szene: '9', art: 'grundbild', personen: ['Papa'], sehen: 'falsche Szene', malen: 'Scene nine does not exist at all in this story.' },
    { szene: '2', art: 'grundbild', personen: ['Papa', 'Hund'], sehen: 'Papa am Tisch', malen: 'Papa at the dinner table calling everyone, Julien arrives from the left.', vorlagen: [] },
  ],
}

const briefs = parseAutorBriefs(autor, lines, worlds, ['1', '2'], optionsFor)
if (briefs.length !== 3) fail(`drei Bilder erwartet, ${briefs.length} bekommen`)
const ground1 = briefs.find((brief) => brief.kind === 'grund' && brief.sceneKey === '1')
if (!ground1 || ground1.seeDe !== 'Beide schauen ins Heft.') fail('erstes Grundbild der Szene gilt')
if (ground1.refs.join(',') !== 'figur:Julien,stil') fail('unbekannte Vorlage fällt weg')
const ground2 = briefs.find((brief) => brief.kind === 'grund' && brief.sceneKey === '2')
if (!ground2 || ground2.people.join(',') !== 'Papa') fail('nur Personen der Szene')
const view = briefs.find((brief) => brief.kind === 'blick')
if (!view || view.id !== 'blick-z2' || view.art !== 'haende' || view.lineId !== 'z2') fail('Blickwinkel gelesen')

// Regie: Nr 2 bekommt keine Tara-Vorlage (andere Geschichte), Nr 3 bleibt.
const regie = {
  bilder: [
    { nr: 2, ok: false, hinweis: 'Taras Vorlage zeigt ein Kind.', vorlagen: [] },
    { nr: 1, ok: true, hinweis: '', malen: '(nur wenn geändert)' },
  ],
  gesamt: 'Gut, bis auf Tara.',
}
const ordered = [ground1, view, ground2]
const checked = applyRegieToBriefs(ordered, regie, optionsFor)
if (checked.overallDe !== 'Gut, bis auf Tara.') fail('Gesamtsatz der Regie')
if (checked.briefs[0].paintEn !== ground1.paintEn) fail('Platzhalter ersetzt den Auftrag nicht')
if (checked.briefs[1].regieOk !== false || checked.briefs[1].refs.length !== 0) fail('Regie streicht die Vorlage')
if (checked.briefs[2].regieOk !== true) fail('ohne Bemerkung ist es ok')
const dropped = applyRegieToBriefs(ordered, { bilder: [{ nr: 2, weg: true }, { nr: 1, weg: true }] }, optionsFor)
if (dropped.briefs.length !== 2 || dropped.briefs.some((brief) => brief.id === 'blick-z2')) fail('nur Blickwinkel lassen sich streichen')

// Vorlagen beim Malen.
if (!briefWantsFigure(undefined, 'Tara')) fail('ohne Drehbuch alle Figuren')
if (!briefWantsFigure(ground1, 'Julien') || briefWantsFigure(ground1, 'Tara')) fail('nur genannte Figuren')
if (!briefWantsFigure(checked.briefs[1], 'Tara')) fail('ohne Figur-Vorlagen im Auftrag: wie bisher')
if (!briefWantsStyle(undefined) || !briefWantsStyle(ground1) || briefWantsStyle({ ...ground1, refs: ['figur:Julien'] })) fail('Stilbild')
if (!briefPaintLine(ground1).includes(ground1.paintEn)) fail('Auftrag geht an den Maler')
if (briefPaintLine(undefined) !== '') fail('ohne Drehbuch kein Zusatz')

// Hinweis einarbeiten.
const fixed = applyBriefFix(
  ground1,
  { sehen: 'Beide beugen sich über das Heft.', malen: 'Julien and Tara lean over the open brochure together, Julien relaxed, pointing at the flashlight.', vorlagen: ['figur:Julien'] },
  'Julien steht komisch da.',
  options,
)
if (!fixed.paintEn.startsWith('Julien and Tara lean') || fixed.noteDe !== 'Julien steht komisch da.') fail('Hinweis neu geschrieben')
if (fixed.refs.join(',') !== 'figur:Julien') fail('Vorlagen nach Hinweis')
const kept = applyBriefFix(ground1, { malen: 'zu kurz' }, 'x', options)
if (kept.paintEn !== ground1.paintEn) fail('zu kurzer Auftrag ersetzt nichts')

if (cleanRefs(['FIGUR:julien', 'figur:Julien', 'nichts'], options).join(',') !== 'figur:Julien') fail('Vorlagen sauber')
const views = viewsFromBriefs(briefs)
if (views.length !== 1 || views[0].camera !== view.paintEn) fail('Blickwinkel aus dem Drehbuch')
if (DREHBUCH_RAPPEN !== 28) fail('Drehbuch 28 Rappen')

const page = readFileSync(new URL('../src/story/FilmStoryboardPage.tsx', import.meta.url), 'utf8')
if (!page.includes('<FilmDrehbuch')) fail('Drehbuch fehlt im Schritt Bilder')
const beautify = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!beautify.includes('briefPaintLine(brief)') || !beautify.includes('briefWantsFigure(brief')) fail('Grundbild malt nach Drehbuch')
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
if (!api.includes('noteIntoGroundBrief(')) fail('Nochmals mit Hinweis geht ans Drehbuch')

console.log('OK: Drehbuch lesen, Regie, Hinweis, Vorlagen, Malen.')
