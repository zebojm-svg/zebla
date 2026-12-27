import { regieJsonWithModel } from './ai.js'
import { lineIsThought } from '../shared/thought.js'
import { getDialog } from './firestore.js'
import { seriesContextFor } from './series-bible.js'
import { storyFigureNames } from './film-figure-sheet.js'
import { filmRows, pictureStep, rowLabel, scriptFixes, smallJpeg, text, type Row } from './film-abnahme.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { appearanceForPaint } from '../shared/film-figure-card.js'
import { filmSlides, isOwnStorageUrl, type SlideHintPlan } from '../shared/film-slides.js'
import { isFilmStoryboard } from '../shared/film-storyboard.js'
import { cleanDelivery } from '../shared/speech-delivery.js'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { uploadPng } from './film-stage-beautify.js'

/** Ein eigenes Bild der Person speichern, damit es auch beim Malen als Vorlage mitgehen kann. */
async function saveUpload(dialogId: string, dataUrl: string): Promise<string | null> {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim())
  if (!match) return null
  const raw = Buffer.from(match[2]!, 'base64')
  if (raw.length < 100 || raw.length > 8_000_000) return null
  const png = await sharp(raw).resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).png().toBuffer()
  return uploadPng(png, `film-stills/${dialogId}/vorlage-${randomUUID()}.png`)
}

/** «Bild 38», «Zeile 38», «Audio 38», «Nr. 38», «#38»: die genannten Nummern. */
function mentionedNumbers(note: string): number[] {
  const out = new Set<number>()
  for (const m of note.matchAll(/(?:\b(?:bild|bilder|zeile|zeilen|audio|ton|nr\.?|nummer|slide)\s*|#)(\d{1,3})(?:\s*(?:und|,|bis|-|–)\s*(\d{1,3}))?/gi)) {
    const a = Number(m[1])
    const b = m[2] ? Number(m[2]) : a
    const range = /bis|-|–/.test(m[0]) && b > a && b - a <= 8
    if (range) for (let n = a; n <= b; n += 1) out.add(n)
    else {
      out.add(a)
      out.add(b)
    }
  }
  return [...out].slice(0, 8)
}

const SYSTEM = `Du bist die Regie eines kurzen Films für Sprachlernende. Die Person schaut ein Bild des Films an, mit den Zeilen, die dabei laufen, und gibt dir einen Hinweis.
Verstehe, was sie meint, auch wenn sie es knapp oder ungenau sagt. Überlege, woran es liegt: am Text einer Zeile, an der Sprechweise oder am Bild. Plane dann die kleinste Änderung, die das löst. Ändere nichts, was der Hinweis nicht verlangt.
Du hast drei Werkzeuge, nimm nur die nötigen:
- zeilen: eine Zeile neu schreiben, in der Ausgangssprache (geschichte) und der Zielsprache (ziel). Gleicher Sprecher. Die Zielsprache korrekt und für Lernende verständlich.
- Eine Zeile bleibt, was sie ist: Eine Sprechzeile wird nie zu einer Handy-Nachricht. Schreib nie «Display:», «Bildschirm:» oder Ähnliches in eine Sprechzeile, die Figur würde es vorlesen. Liest eine Figur eine Nachricht vor, sagt sie es natürlich («Er schreibt: Ja.»).
- Schreibe für Lernende A1–A2: einfache, kurze Sätze, kein Slang und keine Umgangssprache wie «'ne», «krass», «creepy».
- sprechweise: wie eine Zeile gesprochen wird. wie: kurz und deutsch («murmelt beiläufig»); stability 0.2 lebhaft … 0.9 ruhig; style 0 neutral … 0.8 ausdrucksstark; speed 0.8 langsam … 1.1 schneller; regie: kurzer Erzählsatz in der Zielsprache. Die Zeile wird damit neu gesprochen.
Wichtig zur Stimme: Das Sprachmodell liest Gefühl vor allem aus dem Zusammenhang, nicht aus den Reglern. Gib darum mit regie einen kurzen Erzählsatz in der Zielsprache mit, so wie er in einem Roman direkt nach dem Satz stünde («dit-elle, très surprise», «murmelte er beiläufig»). Er wird nicht ausgesprochen, prägt aber den Ton stark. Klingt eine Zeile als Text nüchtern, obwohl sie Gefühl tragen soll, darf auch die Zeichensetzung in ziel helfen («Tu as une tache jaune ?!»).
- bild: das gezeigte Bild ändern. art "aendern": das alte Bild geht als Vorlage mit, nur das Falsche ändert sich. art "neu": das Bild stimmt als Ganzes nicht. figuren: Personen, deren Figurenkarte mitgehen soll, weil sie anders aussehen müssen. vorlagen: Nummern der Vorlagen (siehe unten), die die Bild-KI zusätzlich sehen soll, z. B. wenn die Person sagt «mach Jonas wie auf diesem Bild». auftrag: an die Bild-KI auf Englisch, konkret: was sich ändert, was sie von welcher Vorlage übernimmt («like REFERENCE 1») und was ausdrücklich gleich bleibt. was: ein Satz auf Deutsch für die Person.
Ein Grundbild oder eine eigene Bildkopie zeigt der Film oft an mehreren Stellen. Eine Änderung am Bild gilt dann überall mit. Steht unten, wo dasselbe Bild sonst noch vorkommt, überlege, ob die Änderung dort auch stimmt (wer ist dort schon da, was ist dort passiert). Stimmt sie nur hier, setze geltung "nur_hier": Dann bekommen nur die Zeilen auf diesem Bild eine eigene, geänderte Kopie, und die anderen Stellen bleiben. Sonst geltung "ueberall". Sag in antwort, wofür du dich entschieden hast.
Soll sich das Bild erst ab einer bestimmten Zeile ändern (z. B. ab Zeile 26 steht jemand in der Tür), gib im bild "zeilen": [von, bis] mit den Nummern an. Dann bekommen nur diese Zeilen eine eigene, geänderte Kopie; die Zeilen davor und danach behalten das bisherige Bild.
- blase: Gedanken zeigt der Film als Text-Blase über dem Bild («Gedanke, mit Text-Blase»). Ist der Gedanke ins Bild gemalt, etwa eine Blase mit Zeichnung, oder malst du ihn jetzt hinein, dann schalte die Text-Blase aus: {"n": 64, "zeigen": false}. zeigen: true schaltet sie wieder ein.
Hast du einen besseren Vorschlag als die Person, plane ihn trotzdem schon ganz (zeilen, sprechweise, bild) und erkläre ihn in antwort. Die Person kann dann mit einem Klick Ja sagen. Nur wenn du wirklich nicht weisst, was gemeint ist, frag zurück und plane nichts.
Die Zeilen sind durchnummeriert wie im Editor der Person: «Bild 38», «Zeile 38» oder «Audio 38» meint Zeile 38. Du kannst alle Zeilen ändern, die du unten siehst.
Du siehst das ganze Drehbuch. Prüfe jeden Hinweis wirklich: Passt er zur Geschichte davor und danach, zu den Figuren und, wenn es eine gibt, zur Serienbibel? Gehört die Folge zu einer Serie, gilt die Serienbibel. Widerspricht der Hinweis ihr oder der Geschichte, sag das in antwort, erkläre kurz warum und schlage vor, was stattdessen passt.
Betrifft eine Änderung andere Stellen (ein Name, ein Gegenstand, eine Uhrzeit, ein Ort kommt später wieder), nenne sie in antwort und ändere sie in zeilen mit, damit alles zusammenpasst.
Ist der Hinweis unklar, frag in antwort nach und plane nichts.
antwort: ein, zwei Sätze auf Deutsch an die Person: was du verstanden hast und was du konkret ändern würdest («Ich würde …»). Noch ist nichts geändert, die Person sagt erst danach ja oder nein.
Antworte nur mit JSON: {"antwort": "", "zeilen": [{"n": 12, "geschichte": "", "ziel": ""}], "sprechweise": [{"n": 12, "wie": "", "stability": 0.6, "style": 0.2, "speed": 0.95, "regie": ""}], "blase": [{"n": 64, "zeigen": false}], "bild": {"art": "aendern", "geltung": "ueberall", "zeilen": [], "figuren": [], "vorlagen": [], "auftrag": "", "was": ""} }
Lass zeilen, sprechweise und blase leer und bild null, wenn du sie nicht brauchst.`

/** Ein Hinweis der Person zu einem Bild des Films: die Regie plant Text, Ton oder Bild. Ausgeführt wird nichts. */
export async function planSlideHint(
  dialogId: string,
  userId: string,
  slideUrl: string,
  note: string,
  firstLineId?: string,
  attach: { refs?: string[]; uploads?: string[] } = {},
): Promise<{ plan: SlideHintPlan }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const hint = note.replace(/\s+/g, ' ').trim().slice(0, 2000)
  if (!hint) throw new Error('Der Hinweis ist leer.')
  const board = isFilmStoryboard(dialog.filmStoryboard) ? dialog.filmStoryboard : null
  const slides = board ? filmSlides(dialog, board).filter((item) => item.url === slideUrl) : []
  const slide = slides.find((item) => firstLineId && item.lineIds[0] === firstLineId) ?? slides[0]
  const rows = filmRows(dialog)
  const onSlide = new Set(slide?.lineIds ?? [])
  // Noch ohne Bild (früh im Ablauf): die Regie arbeitet mit der Zeile allein, nur Text und Ton.
  if (!slide && firstLineId) onSlide.add(firstLineId)
  const hit = rows.filter((row) => onSlide.has(row.line.id))
  if (!hit.length) throw new Error('Zu diesem Bild gibt es keine Zeilen.')
  const near = new Set<number>()
  for (const row of hit) for (let n = row.n - 4; n <= row.n + 4; n += 1) near.add(n)
  const mentioned = mentionedNumbers(hint)
  for (const n of mentioned) near.add(n)
  const context = rows.filter((row) => near.has(row.n) && !onSlide.has(row.line.id))
  // Wo der Film dasselbe Bild sonst noch zeigt: Eine Änderung gälte dort mit.
  const elsewhere = slide && board ? sameUrlElsewhere(filmSlides(dialog, board), slide, rows) : []
  // Vorlagen: angehängte Bilder, eigene Bilder und die Bilder der genannten Nummern.
  const vorlagen: Array<{ label: string; url: string }> = []
  const addVorlage = (label: string, url: string) => {
    if (!url || !isOwnStorageUrl(url) || vorlagen.some((item) => item.url === url) || url === slide?.url) return
    if (vorlagen.length < 4) vorlagen.push({ label, url })
  }
  for (const url of attach.refs ?? []) addVorlage('angehängtes Bild aus der Folge', url)
  for (const data of (attach.uploads ?? []).slice(0, 3)) {
    const url = await saveUpload(dialogId, data).catch(() => null)
    if (url) addVorlage('eigenes Bild der Person', url)
  }
  if (board && mentioned.length) {
    const byLine = new Map<string, string>()
    for (const item of filmSlides(dialog, board)) for (const id of item.lineIds) byLine.set(id, item.url)
    for (const n of mentioned) {
      const row = rows.find((item) => item.n === n)
      const url = row ? byLine.get(row.line.id) : ''
      if (url) addVorlage(`Bild ${n}`, url)
    }
  }
  const label = (row: Row) => {
    const how = row.line.speechDelivery?.how ? ` [spricht: ${row.line.speechDelivery.how}]` : ''
    return rowLabel(row, dialog) + how
  }
  const cast = board ? storyFigureNames(dialog, board) : []
  const figures = cast.map((name) => `- ${name}: ${appearanceForPaint(dialog, name) || 'kein Aussehen notiert'}`).join('\n')
  const series = await seriesContextFor(dialog).catch(() => null)
  const image = slide ? await smallJpeg(slide.url) : null
  const vorlageImages: Array<{ mimeType: string; data: string }> = []
  const vorlageLabels: string[] = []
  for (const item of vorlagen) {
    const data = await smallJpeg(item.url)
    if (!data) continue
    vorlageImages.push({ mimeType: 'image/jpeg', data })
    vorlageLabels.push(`Vorlage ${vorlageImages.length}: ${item.label}`)
  }
  const shownVorlagen = vorlagen.filter((_, index) => index < vorlageImages.length)
  const user = [
    `Titel: ${dialog.title || ''} · Ausgangssprache: ${dialog.sourceLanguage || 'de'} · Zielsprache: ${dialog.targetLanguage || '?'}`,
    figures ? `Figuren:\n${figures}` : '',
    series?.bible ? `Serienbibel:\n${series.bible.slice(0, 16_000)}` : '',
    image
      ? 'Das erste Bild ist das Bild, um das es geht.'
      : 'Zu dieser Stelle gibt es noch kein Bild. Plane nur Text und Sprechweise, kein bild.',
    vorlageLabels.length ? `Danach kommen Vorlagen, in dieser Reihenfolge:\n${vorlageLabels.join('\n')}` : '',
    `Szene: ${slide?.scene || hit[0]!.scene}`,
    `Das ganze Drehbuch:\n${rows.map(label).join('\n')}`,
    `Zeilen auf diesem Bild:\n${hit.map(label).join('\n')}`,
    elsewhere.length ? `Dasselbe Bild zeigt der Film auch bei: Zeile ${ranges(elsewhere)}.` : '',
    context.length ? `Zeilen davor und danach:\n${context.map(label).join('\n')}` : '',
    `Hinweis der Person: ${hint}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const { value } = await regieJsonWithModel<{ antwort?: unknown; zeilen?: unknown; sprechweise?: unknown; blase?: unknown; bild?: unknown }>(
    SYSTEM,
    user,
    [...(image ? [{ mimeType: 'image/jpeg', data: image }] : []), ...vorlageImages],
    { temperature: 0.3, timeoutMs: TEXT_AI_TIMEOUT_MS, timeoutMessage: 'Die Regie hat zu lange überlegt. Bitte noch einmal.' },
  )
  // Ändern darf die Regie jede Zeile: auch spätere Stellen, damit die Geschichte zusammenpasst.
  const allowed = new Map(rows.map((row) => [row.n, row]))
  const zeilen = scriptFixes(value?.zeilen, allowed, dialog).map(({ lineId, speaker, beforeStory, beforeTarget, story, target }) => ({
    lineId,
    speaker,
    beforeStory,
    beforeTarget,
    story,
    target,
  }))
  const sprechweise: SlideHintPlan['sprechweise'] = []
  for (const item of Array.isArray(value?.sprechweise) ? (value.sprechweise as Array<Record<string, unknown>>) : []) {
    const row = allowed.get(Math.floor(Number(item?.n)))
    const delivery = cleanDelivery({ how: item?.wie, stability: item?.stability, style: item?.style, speed: item?.speed, cue: item?.regie })
    if (!row || !delivery || sprechweise.some((entry) => entry.lineId === row.line.id)) continue
    sprechweise.push({ lineId: row.line.id, speaker: row.line.speaker || 'Erzähler', text: rowLabel(row, dialog), delivery })
    if (sprechweise.length >= 8) break
  }
  const blase: NonNullable<SlideHintPlan['blase']> = []
  for (const item of Array.isArray(value?.blase) ? (value.blase as Array<Record<string, unknown>>) : []) {
    const row = allowed.get(Math.floor(Number(item?.n)))
    if (!row || !lineIsThought(row.line) || blase.some((entry) => entry.lineId === row.line.id)) continue
    const zeigen = item?.zeigen !== false
    if (zeigen === !row.line.thoughtBubbleOff) continue
    blase.push({ lineId: row.line.id, n: row.n, zeigen })
  }
  // Nur ein Teil der Zeilen auf diesem Bild (zeilen: [von, bis]): eigene Kopie nur für diese.
  const range = slide && value?.bild && typeof value.bild === 'object' ? (value.bild as { zeilen?: unknown }).zeilen : undefined
  const nums = Array.isArray(range) ? range.map((item) => Math.floor(Number(item))).filter((n) => Number.isFinite(n) && n > 0) : []
  const part =
    slide && nums.length
      ? slide.lineIds.filter((id) => {
          const n = rows.find((row) => row.line.id === id)?.n ?? 0
          return n >= Math.min(...nums) && n <= Math.max(...nums)
        })
      : []
  const bildRaw = part.length ? { ...(value!.bild as object), geltung: 'nur_hier' } : value?.bild
  const bild =
    slide && bildRaw ? pictureStep(bildRaw, slide.target, cast, shownVorlagen.map((item) => item.url), part.length ? part : slide.lineIds) : null
  return {
    plan: {
      antwort: text(value?.antwort, 800) || 'Die Regie hat nichts dazu gesagt.',
      zeilen,
      sprechweise,
      ...(blase.length ? { blase } : {}),
      ...(bild ? { bild } : {}),
      ...(shownVorlagen.length ? { vorlagen: shownVorlagen } : {}),
    },
  }
}

const RANGE_SYSTEM = `Du bist die Regie eines kurzen Films für Sprachlernende. Die Person bittet dich, einen Bereich des Films selbständig zu prüfen, so wie bei einer Abnahme.
Prüfe im Bereich: Passt der Text zur Geschichte davor und danach, zu den Figuren und zur Serienbibel (wenn es eine gibt)? Ist die Zielsprache korrekt, natürlich und für Lernende verständlich? Passt die Sprechweise zur Lage (z. B. ein Gedanke leise, nicht dramatisch)? Zeigen die Bilder, was die Zeilen sagen: die richtigen Personen, ihr Aussehen laut Figuren, Gegenstände, Ort und Tageszeit?
Melde nur echte Fehler, keine Geschmacksfragen. Plane für jeden Fehler die kleinste Änderung.
Werkzeuge:
- zeilen: eine Zeile neu schreiben (geschichte in der Ausgangssprache, ziel in der Zielsprache). Gleicher Sprecher.
- Eine Zeile bleibt, was sie ist: Eine Sprechzeile wird nie zu einer Handy-Nachricht. Schreib nie «Display:», «Bildschirm:» oder Ähnliches in eine Sprechzeile, die Figur würde es vorlesen. Liest eine Figur eine Nachricht vor, sagt sie es natürlich («Er schreibt: Ja.»).
- Schreibe für Lernende A1–A2: einfache, kurze Sätze, kein Slang und keine Umgangssprache wie «'ne», «krass», «creepy».
- sprechweise: wie: kurz und deutsch; stability 0.2 … 0.9; style 0 … 0.8; speed 0.8 … 1.1; regie: kurzer Erzählsatz in der Zielsprache.
Wichtig zur Stimme: Das Sprachmodell liest Gefühl vor allem aus dem Zusammenhang, nicht aus den Reglern. Gib darum mit regie einen kurzen Erzählsatz in der Zielsprache mit, so wie er in einem Roman direkt nach dem Satz stünde («dit-elle, très surprise», «murmelte er beiläufig»). Er wird nicht ausgesprochen, prägt aber den Ton stark. Klingt eine Zeile als Text nüchtern, obwohl sie Gefühl tragen soll, darf auch die Zeichensetzung in ziel helfen («Tu as une tache jaune ?!»).
- bilder: ein Bild ändern. bild: die Nummer des Bildes (siehe Bild-Fenster). art "aendern" (altes Bild als Vorlage) oder "neu". figuren: Personen, deren Figurenkarte mitgehen soll. auftrag: an die Bild-KI auf Englisch, konkret, was sich ändert und was gleich bleibt. was: ein Satz auf Deutsch.
Ein Grundbild oder eine eigene Bildkopie zeigt der Film oft an mehreren Stellen. Eine Änderung am Bild gilt dann überall mit. Steht unten, wo dasselbe Bild sonst noch vorkommt, überlege, ob die Änderung dort auch stimmt (wer ist dort schon da, was ist dort passiert). Stimmt sie nur hier, setze geltung "nur_hier": Dann bekommen nur die Zeilen auf diesem Bild eine eigene, geänderte Kopie, und die anderen Stellen bleiben. Sonst geltung "ueberall". Sag in antwort, wofür du dich entschieden hast.
antwort: kurz auf Deutsch, was du gefunden hast. Ist alles in Ordnung, sag das und plane nichts.
Antworte nur mit JSON: {"antwort": "", "zeilen": [{"n": 12, "geschichte": "", "ziel": ""}], "sprechweise": [{"n": 12, "wie": "", "stability": 0.6, "style": 0.2, "speed": 0.95, "regie": ""}], "bilder": [{"bild": 12, "art": "aendern", "geltung": "ueberall", "figuren": [], "auftrag": "", "was": ""}] }`

/** Einen Bereich selbständig prüfen («Bild 10 bis 25»): Text, Übersetzung, Ton und Bilder. Ausgeführt wird nichts. */
export async function planRangeCheck(
  dialogId: string,
  userId: string,
  from: number,
  to: number,
  note = '',
): Promise<{ plan: SlideHintPlan }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const rows = filmRows(dialog)
  const lo = Math.max(1, Math.min(from, to))
  const hi = Math.min(rows.length, Math.max(from, to), lo + 39)
  const inRange = rows.filter((row) => row.n >= lo && row.n <= hi)
  if (!inRange.length) throw new Error('In diesem Bereich gibt es keine Zeilen.')
  const board = isFilmStoryboard(dialog.filmStoryboard) ? dialog.filmStoryboard : null
  const label = (row: Row) => {
    const how = row.line.speechDelivery?.how ? ` [spricht: ${row.line.speechDelivery.how}]` : ''
    return rowLabel(row, dialog) + how
  }
  // Die Bilder im Bereich, der Reihe nach; jedes mit der Nummer seiner ersten Zeile.
  const ids = new Set(inRange.map((row) => row.line.id))
  const nOf = new Map(rows.map((row) => [row.line.id, row.n]))
  const windows: Array<{ n: number; slide: ReturnType<typeof filmSlides>[number] }> = []
  if (board) {
    for (const slide of filmSlides(dialog, board)) {
      const first = slide.lineIds.map((id) => nOf.get(id)).find((n) => n !== undefined && ids.has(rows[n - 1]!.line.id))
      if (first !== undefined && windows.length < 10) windows.push({ n: first, slide })
    }
  }
  const images: Array<{ mimeType: string; data: string }> = []
  const windowLabels: string[] = []
  const shown: typeof windows = []
  for (const item of windows) {
    const data = await smallJpeg(item.slide.url)
    if (!data) continue
    images.push({ mimeType: 'image/jpeg', data })
    shown.push(item)
    const nums = item.slide.lineIds.map((id) => nOf.get(id)).filter((n): n is number => n !== undefined)
    const other = sameUrlElsewhere(filmSlides(dialog, board!), item.slide, rows)
    windowLabels.push(
      `Bild-Fenster ${images.length} = Bild ${item.n} (Zeilen ${Math.min(...nums)}–${Math.max(...nums)})` +
        (other.length ? `; dasselbe Bild zeigt der Film auch bei Zeile ${ranges(other)}` : ''),
    )
  }
  const cast = board ? storyFigureNames(dialog, board) : []
  const figures = cast.map((name) => `- ${name}: ${appearanceForPaint(dialog, name) || 'kein Aussehen notiert'}`).join('\n')
  const series = await seriesContextFor(dialog).catch(() => null)
  const user = [
    `Titel: ${dialog.title || ''} · Ausgangssprache: ${dialog.sourceLanguage || 'de'} · Zielsprache: ${dialog.targetLanguage || '?'}`,
    figures ? `Figuren:\n${figures}` : '',
    series?.bible ? `Serienbibel:\n${series.bible.slice(0, 16_000)}` : '',
    `Das ganze Drehbuch:\n${rows.map(label).join('\n')}`,
    `Zu prüfen: Bild ${lo} bis ${hi}.`,
    windowLabels.length ? `Die Bilder oben, in dieser Reihenfolge:\n${windowLabels.join('\n')}` : 'Zu diesem Bereich gibt es noch keine Bilder. Prüfe nur Text und Sprechweise.',
    note.trim() ? `Worauf die Person besonders achtet: ${note.trim().slice(0, 800)}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  const { value } = await regieJsonWithModel<{ antwort?: unknown; zeilen?: unknown; sprechweise?: unknown; bilder?: unknown }>(
    RANGE_SYSTEM,
    user,
    images,
    { temperature: 0.2, timeoutMs: TEXT_AI_TIMEOUT_MS, timeoutMessage: 'Die Regie hat zu lange geprüft. Bitte einen kleineren Bereich.' },
  )
  const allowed = new Map(rows.map((row) => [row.n, row]))
  const zeilen = scriptFixes(value?.zeilen, allowed, dialog).map(({ lineId, speaker, beforeStory, beforeTarget, story, target }) => ({
    lineId,
    speaker,
    beforeStory,
    beforeTarget,
    story,
    target,
  }))
  const sprechweise: SlideHintPlan['sprechweise'] = []
  for (const item of Array.isArray(value?.sprechweise) ? (value.sprechweise as Array<Record<string, unknown>>) : []) {
    const row = allowed.get(Math.floor(Number(item?.n)))
    const delivery = cleanDelivery({ how: item?.wie, stability: item?.stability, style: item?.style, speed: item?.speed, cue: item?.regie })
    if (!row || !delivery || sprechweise.some((entry) => entry.lineId === row.line.id)) continue
    sprechweise.push({ lineId: row.line.id, speaker: row.line.speaker || 'Erzähler', text: rowLabel(row, dialog), delivery })
    if (sprechweise.length >= 12) break
  }
  const bilder: NonNullable<SlideHintPlan['bilder']> = []
  for (const item of Array.isArray(value?.bilder) ? (value.bilder as Array<Record<string, unknown>>) : []) {
    const n = Math.floor(Number(item?.bild))
    const lineId = rows.find((row) => row.n === n)?.line.id
    const hitWindow = shown.find((entry) => entry.n === n) ?? shown.find((entry) => lineId && entry.slide.lineIds.includes(lineId))
    if (!hitWindow || bilder.some((entry) => entry.n === hitWindow.n)) continue
    const step = pictureStep(item, hitWindow.slide.target, cast, [], hitWindow.slide.lineIds)
    if (step) bilder.push({ n: hitWindow.n, url: hitWindow.slide.url, ...step })
    if (bilder.length >= 4) break
  }
  return {
    plan: {
      antwort: text(value?.antwort, 1200) || 'Die Regie hat nichts dazu gesagt.',
      zeilen,
      sprechweise,
      ...(bilder.length ? { bilder } : {}),
    },
  }
}

/** Nummern der Zeilen, die dasselbe Bild an anderer Stelle im Film zeigen. */
function sameUrlElsewhere(all: ReturnType<typeof filmSlides>, slide: ReturnType<typeof filmSlides>[number], rows: Row[]): number[] {
  const nOf = new Map(rows.map((row) => [row.line.id, row.n]))
  const mine = new Set(slide.lineIds)
  return all
    .filter((item) => item.url === slide.url)
    .flatMap((item) => item.lineIds)
    .filter((id) => !mine.has(id))
    .map((id) => nOf.get(id))
    .filter((n): n is number => n !== undefined)
    .sort((a, b) => a - b)
}

/** «8–16, 30» statt einer langen Liste. */
function ranges(numbers: number[]): string {
  const out: string[] = []
  let start = numbers[0]
  let prev = numbers[0]
  for (const n of [...numbers.slice(1), Number.NaN]) {
    if (n === prev! + 1) {
      prev = n
      continue
    }
    if (start !== undefined) out.push(start === prev ? String(start) : `${start}–${prev}`)
    start = n
    prev = n
  }
  return out.join(', ')
}
