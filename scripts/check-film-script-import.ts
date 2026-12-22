/**
 * Drehbuch einfügen: Folge 1 von «Raum 14» wird wörtlich zerlegt. Ohne Schlüssel.
 * Aufruf: npx tsx scripts/check-film-script-import.ts
 */
import { parseScript, scriptToDialogParts } from '../shared/film-script-import.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function expect(cond: unknown, msg: string) {
  if (!cond) fail(msg)
}

let n = 0
const id = () => `id-${++n}`

const markdown = `# Raum 14 – Folge 1: «Das alte Handy»

**Thema:** sich vorstellen, Schule

## Gerüst

1. Leyla ist am ersten Schultag nervös.
2. Herr Brunner sagt etwas Seltsames.

---

## Szene 1 – Bushaltestelle, Morgen

**[Bild 1]** *Leyla allein an der Haltestelle, grüner Schal*
1. **Erzähler:** Montag, sieben Uhr fünfundvierzig.
2. **Leyla** *(Gedanke)*: Neue Schule, neue Klasse … hoffentlich sind sie nett.

**[Bild 2]** *Jonas springt aus dem Bus, Ketchupfleck*
3. **Jonas:** Oh, sorry! Bin ich zu spät?
4. **Leyla:** Nein. Es ist sieben Uhr fünfundvierzig.

## Szene 3 – Schulhof, Pause

**[Bild 8]** *Die drei auf der Bank*
1. **Jonas:** Hat jemand was zu essen?
2. **Mira und Leyla:** Nein!
3. **Herr Brunner:** Nicht wichtig.

## Szene 4 – Küche bei Leyla, Abend

**[Bild 11]** *Nahaufnahme: Display leuchtet*
1. **Erzähler:** Plötzlich vibriert das Handy.
2. **Display:** Hilfe. Bitte. Raum 14. Freitag.
3. **Leyla** *(flüstert)*: Raum vierzehn?
4. **Leyla** *(schreibt)*: Wer bist du?
*Lange Stille.*
Das ist eine Notiz ohne Sprecher

---

**Was neu ist:** Jonas' Fleck.
`

const md = parseScript(markdown, id)
expect(md.title === 'Raum 14 – Folge 1: «Das alte Handy»', `Titel: ${md.title}`)
expect(md.stats.scenes === 3, `Szenen: ${md.stats.scenes}`)
expect(md.sections[0].title === 'Bushaltestelle, Morgen', `Szenentitel: ${md.sections[0].title}`)
expect(md.stats.pictures === 4, `Bilder: ${md.stats.pictures}`)
expect(md.stats.lines === 12, `Zeilen: ${md.stats.lines}`)
expect(md.stats.figures.join(',') === 'Leyla,Jonas,Herr Brunner', `Figuren: ${md.stats.figures.join(',')}`)
expect(md.ignored >= 4, `Gerüst und Notizen nicht übernommen: ${md.ignored}`)

const [s1, s3, s4] = md.sections
expect(s1.lines[0].kind === 'narrator' && s1.lines[0].speaker === 'Erzähler', 'Erzähler')
expect(s1.lines[0].newPicture && /Leyla allein/.test(s1.lines[0].cueImage || ''), 'Bild 1 auf erster Zeile')
expect(s1.lines[1].thought === true && !s1.lines[1].newPicture, 'Gedanke, kein neues Bild')
expect(s1.lines[1].text.startsWith('Neue Schule'), `Text wörtlich: ${s1.lines[1].text}`)
expect(s1.lines[2].newPicture && s1.lines[2].speaker === 'Jonas', 'Bild 2 auf Jonas')
expect(s3.lines[1].speaker === 'Beide', `Gruppe: ${s3.lines[1].speaker}`)
const screen = s4.lines[1]
expect(screen.kind === 'narrator' && screen.onScreen === true, 'Display wird Erzähler auf dem Handy')
expect(s4.lines[2].cueSpeech === 'flüstert', 'Sprech-Regie')
expect(s4.lines[4].kind === 'action' && s4.lines[4].text === 'Lange Stille.', 'Kursiv = Handlung')
expect(
  md.issues.some((i) => i.text === 'Das ist eine Notiz ohne Sprecher'),
  'Unbekannte Zeile wird gemeldet',
)
expect(!md.issues.some((i) => /Was neu ist/.test(i.text)), 'Nach --- ist die Szene zu')

// So sieht es aus, wenn man den Chat kopiert: keine Sternchen, keine Rauten.
const copied = `Raum 14 – Folge 1: «Das alte Handy»
Szene 1 – Bushaltestelle, Morgen
[Bild 1] Leyla allein an der Haltestelle
Erzähler: Montag, sieben Uhr fünfundvierzig.
Leyla (Gedanke): Neue Schule, neue Klasse …
Szene 2 – Klassenzimmer
[Bild 4] Mira winkt
Mira: Hallo! Bist du die Neue?
Mira (flüstert): Das ist Herr Brunner. Der Hauswart.
`
const cp = parseScript(copied, id)
expect(cp.stats.scenes === 2, `Kopiert, Szenen: ${cp.stats.scenes}`)
expect(cp.stats.lines === 4, `Kopiert, Zeilen: ${cp.stats.lines}`)
expect(cp.issues.length === 0, `Kopiert, Fehler: ${JSON.stringify(cp.issues)}`)
expect(cp.ignored === 1, `Kopiert, Titelzeile ignoriert: ${cp.ignored}`)

// Danach wie nach dem KI-Entwurf: Muttersprache zuerst, Zielsprache leer.
const parts = scriptToDialogParts(md.sections)
const first = parts.sections[0].lines[1]
expect(first.nativeText?.startsWith('Neue Schule') && first.text === '', 'Muttersprache zuerst')
expect(first.thought === true, 'Gedanke bleibt')
const shown = parts.sections[2].lines[1]
expect(shown.onScreen === true && shown.nativeText === 'Hilfe. Bitte. Raum 14. Freitag.', 'Display bleibt')
expect(parts.sections[0].lines[0].newPicture === true, 'Bild-Marke bleibt')
expect(parts.filmInventory.people.some((p) => p.name === 'Leyla'), 'Inventar kennt Leyla')

console.log('OK check-film-script-import')

// «K.» auf dem Display: übersetzt sieht es gleich aus und ist trotzdem fertig.
import {
  isLanguageNeutralText,
  lineNeedsTargetTranslation,
  mergeTranslatedTargetLines,
  pickTargetTranslateChunk,
  prepareLinesForTargetTranslation,
} from '../shared/film-dialog-native.ts'
expect(isLanguageNeutralText('K.') && isLanguageNeutralText('14') && isLanguageNeutralText('…'), 'K., 14, … sind neutral')
expect(!isLanguageNeutralText('Ja!') && !isLanguageNeutralText('Oh.'), 'Ja! und Oh. sind Sprache')
for (const lang of ['fr', 'fa']) {
  const k = { id: 'k', kind: 'narrator' as const, speaker: 'Erzähler', nativeText: 'K.', text: '' }
  const next = { id: 'n', kind: 'narrator' as const, speaker: 'Erzähler', nativeText: 'Zehn Uhr.', text: '' }
  const sections = [
    { id: 's4', title: 'Küche', lines: [k] },
    { id: 's5', title: 'Nacht', lines: [next] },
  ]
  expect(pickTargetTranslateChunk(sections, lang, 'de')[0]?.id === 'k', `${lang}: zuerst K.`)
  const prepared = prepareLinesForTargetTranslation([k, next], lang, 'de')
  const merged = mergeTranslatedTargetLines(prepared, [{ text: 'K.' }], lang, 'de')
  expect(merged[0].text === 'K.', `${lang}: K. wird gespeichert`)
  expect(!lineNeedsTargetTranslation(merged[0], lang, 'de'), `${lang}: K. ist danach fertig`)
  const again = prepareLinesForTargetTranslation(merged, lang, 'de')
  expect(again[0].text === 'K.', `${lang}: K. wird nicht wieder geleert`)
  const after = [
    { id: 's4', title: 'Küche', lines: [again[0]] },
    { id: 's5', title: 'Nacht', lines: [again[1]] },
  ]
  expect(pickTargetTranslateChunk(after, lang, 'de')[0]?.id === 'n', `${lang}: danach kommt Szene 5`)
}
expect(lineNeedsTargetTranslation({ id: 'h', speaker: 'Erzähler', kind: 'narrator', nativeText: 'Hilfe.', text: 'Hilfe.' }, 'fr', 'de'), 'Deutsch bleibt offen')
console.log('OK K. auf dem Display')
