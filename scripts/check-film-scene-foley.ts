/**
 * Szenen-Geräusche aus der Ton-Notiz.
 * Aufruf: npx tsx scripts/check-film-scene-foley.ts
 */
import { readFileSync } from 'node:fs'
import {
  ACTION_HOLD_MIN_MS,
  actionHoldMs,
  foleyDurationMs,
  foleyEventsFromText,
  foleyForPicture,
  foleyFlagsFromNote,
  inferSoundCueDe,
  musicMoodFromText,
  musicSentence,
  orderTeaBeats,
  teaBeatLockEn,
  teaBeatStep,
  SCENE_FOLEY_GAIN,
  SCENE_PAD_GAIN,
  SCENE_VOICE_GAIN,
} from '../shared/film-scene-foley.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const nuts = foleyFlagsFromNote(
  'Leises Knistern von Nüssen, gedämpfte Stadtgeräusche, sanfte persische Instrumentalmusik.',
)
if (!nuts.crackle) fail('Nuss-Knistern aus der Notiz')
if (nuts.city) fail('Mit persischer Musik kein Stadtbrummen, auch wenn die KI Stadtgeräusche mitgeschrieben hat')

const street = foleyFlagsFromNote('Stadtrauschen, kein Dialog')
if (!street.city) fail('Nur Stadtrauschen → Stadtgeräusch')

const music = foleyFlagsFromNote('leise persische Musik, ab und zu eine Nuss knacken')
if (music.city) fail('Persische Musik ist kein Stadtlärm')
if (!music.crackle) fail('Nuss in der Musik-Notiz')

const quiet = foleyFlagsFromNote('nur Stimmen')
if (quiet.crackle || quiet.city) fail('Ohne Hinweis keine Extra-Geräusche')

if (SCENE_PAD_GAIN < 0.06) fail('Musik muss hörbar sein, nicht nur ein Brummen')
if (SCENE_VOICE_GAIN <= SCENE_PAD_GAIN * 6) {
  fail('Dialogstimme muss über der Hintergrundmusik liegen')
}
if (SCENE_VOICE_GAIN <= SCENE_FOLEY_GAIN) fail('Dialog über dem Nuss-Knacken')

if (!foleyEventsFromText('Sie macht ein paar Schritte zum See').includes('steps')) fail('Schritte')
if (!foleyEventsFromText('Sie macht ein paar Schritte zum See').includes('water')) fail('See')
if (!foleyEventsFromText('Die Tür geht auf').includes('doorOpen')) fail('Tür auf')
if (!foleyEventsFromText('Er macht die Tür zu').includes('doorClose')) fail('Tür zu')
if (foleyEventsFromText('Das Telefon klingelt').includes('knock')) fail('Telefon ist kein Klopfen')
if (!foleyEventsFromText('Das Telefon klingelt').includes('phone')) fail('Telefon')
if (!foleyEventsFromText('Die Katze miaut').includes('cat')) fail('Katze')
if (!foleyEventsFromText('Kinder lachen im Park', 'Park').includes('children')) fail('Kinder')
if (musicSentence(musicMoodFromText('Sie lacht im Park'), 'fr').includes('Fröhliche') === false) {
  fail('fröhliche Stimmung')
}
if (!musicSentence('ruhig', 'es').includes('spanische')) fail('Musikstil folgt der Zielsprache')

if (!foleyEventsFromText('Ramo füllt Wasser in einen Teekessel').includes('fill')) {
  fail('Auffüllen des Kessels')
}
if (!foleyEventsFromText('Der Teekessel beginnt leise zu pfeifen, Dampf steigt auf').includes('whistle')) {
  fail('Pfeifen des Kessels')
}
if (!foleyEventsFromText('Ramo gießt den Tee in eine Kanne').includes('pour')) {
  fail('Plätschern beim Eingießen')
}
if (foleyEventsFromText('Wasser plätschert am See').includes('pour')) {
  fail('Plätschern am See ist kein Tee')
}
if (!foleyEventsFromText('Wasser plätschert am See').includes('water')) fail('See bleibt Wasser')
const lakeCue = foleyForPicture('Tee plätschert in die Kanne', 'Mia und Opa sitzen am See. Enten schwimmen.')
if (lakeCue.includes('pour')) fail('gesetzter Tee-Ton am See wird nicht gespielt')
if (!lakeCue.includes('water') && !lakeCue.includes('ducks')) fail('am See Wasser oder Enten')
if (!foleyForPicture('Tee plätschert in die Kanne', 'Opa gießt den Tee in die Kanne.').includes('pour')) {
  fail('echtes Eingießen bleibt Tee')
}
if (!foleyEventsFromText('Da klopft es an der Tür').includes('knock')) {
  fail('Klopfen an der Tür')
}
if (!foleyEventsFromText('Ramo bereitet Tee vor für seine Gäste').includes('fill')) {
  fail('Tee vorbereiten klingt nach Wasser in den Kessel')
}
if (!inferSoundCueDe('Ramo gießt den Tee in eine Kanne').toLowerCase().includes('plätscher')) {
  fail('Ton-Regie fürs Eingießen')
}
if (inferSoundCueDe('egal', 'Kessel pfeift') !== 'Kessel pfeift') {
  fail('geschriebene Ton-Regie bleibt stehen')
}
if (teaBeatStep('Ramo stellt den Kessel auf den Herd') !== 2) fail('Kessel auf den Herd ist Schritt 2')
if (teaBeatStep('Wasser läuft in den Kessel') !== 1) fail('Auffüllen ist Schritt 1')
const teaOrder = orderTeaBeats(
  ['Kessel auf den Herd', 'Wasser läuft in den Kessel', 'Kessel pfeift'],
  (t) => t,
)
if (teaOrder[0] !== 'Wasser läuft in den Kessel') fail('Wasser vor dem Herd')
if (teaOrder[1] !== 'Kessel auf den Herd') fail('Herd vor dem Pfeifen')
if (!teaBeatLockEn('Wasser läuft in den Kessel').toLowerCase().includes('sink')) {
  fail('Auffüll-Bild sagt: an der Spüle, nicht auf dem Herd')
}
const kettle = foleyEventsFromText('Der Teekessel beginnt zu pfeifen')
if (!kettle.includes('whistle')) fail('Park-Handlung «Der Teekessel beginnt zu pfeifen» pfeift')
if (actionHoldMs(kettle) < ACTION_HOLD_MIN_MS) fail('Handlung bleibt mindestens 3 Sekunden')
if (actionHoldMs([]) !== ACTION_HOLD_MIN_MS) fail('Ohne Geräusch bleibt das Bild 3 Sekunden mit Raum')
if (foleyDurationMs(['whistle']) < 2000) fail('Pfeifen braucht Zeit im Bild')
if (foleyDurationMs(['fill', 'pour']) < 2100) fail('Wasser braucht Zeit')

const previewSrc = readFileSync(new URL('../src/story/FilmScenePreview.tsx', import.meta.url), 'utf8')
if (!previewSrc.includes('playVoice')) fail('Szene abspielen muss die Stimme über Web Audio spielen')
if (!previewSrc.includes('playBlob')) fail('Szene abspielen muss die Stimme als lokale Datei abspielen')
if (!previewSrc.includes('decodeVoice')) fail('Szene abspielen muss die KI-Stimme decodieren')
if (!previewSrc.includes('lineAudio')) {
  fail('Szene abspielen holt die Stimme same-origin, nicht als fremdes HTML-Audio')
}

const bedSrc = readFileSync(new URL('../src/story/sceneBedMusic.ts', import.meta.url), 'utf8')
if (!bedSrc.includes('foleyBus')) fail('Knistern braucht einen eigenen Bus, nicht das leise Pad')
if (!bedSrc.includes('SCENE_FOLEY_GAIN')) fail('Foley-Lautstärke aus der gemeinsamen Konstante')
if (!bedSrc.includes('SCENE_VOICE_GAIN')) fail('Dialog-Lautstärke aus der gemeinsamen Konstante')
if (!bedSrc.includes('PHRASE')) fail('Persische Figur bleibt der Fallback, nicht nur eine Drohne')
if (!bedSrc.includes('loadBed')) fail('KI-Musik-Schleife laden')
if (!bedSrc.includes('loop')) fail('KI-Musik muss loopen, nicht einmalig piepsen')
if (bedSrc.includes('130.81')) fail('Alte C-Dur-Drohne darf nicht die Musik sein')
if (!previewSrc.includes('filmSceneMusic')) fail('Szene abspielen holt die KI-Musik')
if (!previewSrc.includes('loadBed')) fail('Szene abspielen legt die KI-Musik auf den Bus')
if (!previewSrc.includes('playFoley')) fail('Zwischenbilder spielen Geräusche, nicht nur Pause')
if (previewSrc.includes('Zwischenbilder still')) fail('Zwischenbilder sind nicht mehr still')
if (!previewSrc.includes('Erzähler spricht')) fail('Spieler sagt: Erzähler spricht')
if (!bedSrc.includes('playFoley')) fail('Musik-Bus spielt Foley auf Zuruf')
if (!bedSrc.includes("'whistle'")) fail('Kessel-Pfeifen im Audio')
if (!bedSrc.includes("'pour'")) fail('Plätschern im Audio')
if (!bedSrc.includes("'fill'")) fail('Auffüllen im Audio')
if (!bedSrc.includes("'knock'")) fail('Klopfen im Audio')
if (!bedSrc.includes('playRoom')) fail('Ohne passendes Geräusch eine leise Raum-Atmo')
if (!bedSrc.includes("'steps'")) fail('Schritte im Audio')
if (!bedSrc.includes('roomKindFromPlace')) fail('Teppich hängt am Ort')
if (!bedSrc.includes('duck')) fail('Musik wird unter der Sprache leiser')

const playSrc = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
if (!playSrc.includes('slideshow.music')) fail('Abspielen hat den Schalter Musik')
if (!playSrc.includes('FoleyChip')) fail('Pro Bild ein Geräusch-Schild')
const railAt = playSrc.indexOf('slideshow-rail')
const chipAt = playSrc.indexOf('<FoleyChip')
if (railAt < 0 || chipAt < railAt) fail('Geräusch-Schild in der rechten Leiste')
const imageWrap = playSrc.slice(playSrc.indexOf('slideshow-image-wrap'), railAt)
if (imageWrap.includes('FoleyChip')) fail('Geräusch-Schild nicht über dem Bild')
if (!playSrc.includes('!isPublic || (!playingPictures && !speaking)')) {
  fail('Zuschauer sehen das Schild nur in der Pause')
}
const chipSrc = readFileSync(new URL('../src/story/FoleyChip.tsx', import.meta.url), 'utf8')
if (!chipSrc.includes('shownFoleyName')) fail('Geräuschnamen folgen der Oberflächen-Sprache')
if (!chipSrc.includes('foleyLabel(next')) fail('Gespeichert bleibt der deutsche Satz')
if (!playSrc.includes('play-action')) fail('Handlungssatz klein und kursiv')
if (!playSrc.includes('foleyForPicture')) fail('Abspielen nimmt die Handlungs-Geräusche')
if (!playSrc.includes('playRoom')) fail('Abspielen spielt die Raum-Atmo')
const actionBranch = playSrc.slice(playSrc.indexOf("=== 'action'"))
if (!actionBranch.startsWith("=== 'action'") || actionBranch.indexOf('play-action') > actionBranch.indexOf('<PlayWords')) {
  fail('Handlung zeigt den kleinen Satz, nicht die Wortspalten')
}

const lyriaSrc = readFileSync(new URL('../lib/scene-bed.ts', import.meta.url), 'utf8')
if (!lyriaSrc.includes('lyria-3-clip-preview')) fail('Szenenmusik kommt von Lyria, nicht vom Oszillator')
if (!lyriaSrc.includes('No vocals')) fail('Szenenmusik ohne Gesang')
if (!lyriaSrc.includes('Not 8-bit')) fail('Szenenmusik darf nicht nach Game Boy klingen')

console.log('OK: Szenen-Geräusche aus der Ton-Notiz')
