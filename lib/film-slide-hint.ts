import { regieJsonWithModel } from './ai.js'
import { getDialog } from './firestore.js'
import { seriesContextFor } from './series-bible.js'
import { storyFigureNames } from './film-figure-sheet.js'
import { filmRows, pictureStep, rowLabel, scriptFixes, smallJpeg, text, type Row } from './film-abnahme.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { appearanceForPaint } from '../shared/film-figure-card.js'
import { filmSlides, type SlideHintPlan } from '../shared/film-slides.js'
import { isFilmStoryboard } from '../shared/film-storyboard.js'
import { cleanDelivery } from '../shared/speech-delivery.js'

const SYSTEM = `Du bist die Regie eines kurzen Films für Sprachlernende. Die Person schaut ein Bild des Films an, mit den Zeilen, die dabei laufen, und gibt dir einen Hinweis.
Verstehe, was sie meint, auch wenn sie es knapp oder ungenau sagt. Überlege, woran es liegt: am Text einer Zeile, an der Sprechweise oder am Bild. Plane dann die kleinste Änderung, die das löst. Ändere nichts, was der Hinweis nicht verlangt.
Du hast drei Werkzeuge, nimm nur die nötigen:
- zeilen: eine Zeile neu schreiben, in der Ausgangssprache (geschichte) und der Zielsprache (ziel). Gleicher Sprecher. Die Zielsprache korrekt und für Lernende verständlich.
- sprechweise: wie eine Zeile gesprochen wird. wie: kurz und deutsch («murmelt beiläufig»); stability 0.25 lebhaft … 0.9 ruhig; style 0 neutral … 0.6 ausdrucksstark; speed 0.8 langsam … 1.1 schneller. Die Zeile wird damit neu gesprochen.
- bild: das gezeigte Bild ändern. art "aendern": das alte Bild geht als Vorlage mit, nur das Falsche ändert sich. art "neu": das Bild stimmt als Ganzes nicht. figuren: Personen, deren Figurenkarte mitgehen soll, weil sie anders aussehen müssen. auftrag: an die Bild-KI auf Englisch, konkret: was sich ändert und was ausdrücklich gleich bleibt. was: ein Satz auf Deutsch für die Person.
Gehört die Folge zu einer Serie, gilt die Serienbibel. Widerspricht der Hinweis ihr oder der Geschichte, sag das in antwort und schlage vor, was stattdessen passt.
Ist der Hinweis unklar, frag in antwort nach und plane nichts.
antwort: ein, zwei Sätze auf Deutsch an die Person: was du verstanden hast und was du konkret ändern würdest («Ich würde …»). Noch ist nichts geändert, die Person sagt erst danach ja oder nein.
Antworte nur mit JSON: {"antwort": "", "zeilen": [{"n": 12, "geschichte": "", "ziel": ""}], "sprechweise": [{"n": 12, "wie": "", "stability": 0.6, "style": 0.2, "speed": 0.95}], "bild": {"art": "aendern", "figuren": [], "auftrag": "", "was": ""} }
Lass zeilen und sprechweise leer und bild null, wenn du sie nicht brauchst.`

/** Ein Hinweis der Person zu einem Bild des Films: die Regie plant Text, Ton oder Bild. Ausgeführt wird nichts. */
export async function planSlideHint(
  dialogId: string,
  userId: string,
  slideUrl: string,
  note: string,
  firstLineId?: string,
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
  const hit = rows.filter((row) => onSlide.has(row.line.id))
  if (!hit.length) throw new Error('Zu diesem Bild gibt es keine Zeilen.')
  const near = new Set<number>()
  for (const row of hit) for (let n = row.n - 4; n <= row.n + 4; n += 1) near.add(n)
  const context = rows.filter((row) => near.has(row.n) && !onSlide.has(row.line.id))
  const label = (row: Row) => {
    const how = row.line.speechDelivery?.how ? ` [spricht: ${row.line.speechDelivery.how}]` : ''
    return rowLabel(row, dialog) + how
  }
  const cast = board ? storyFigureNames(dialog, board) : []
  const figures = cast.map((name) => `- ${name}: ${appearanceForPaint(dialog, name) || 'kein Aussehen notiert'}`).join('\n')
  const series = await seriesContextFor(dialog).catch(() => null)
  const image = slide ? await smallJpeg(slide.url) : null
  const user = [
    `Titel: ${dialog.title || ''} · Ausgangssprache: ${dialog.sourceLanguage || 'de'} · Zielsprache: ${dialog.targetLanguage || '?'}`,
    figures ? `Figuren:\n${figures}` : '',
    series?.bible ? `Serienbibel:\n${series.bible.slice(0, 16_000)}` : '',
    image ? 'Das Bild oben ist das Bild, um das es geht.' : 'Zu diesem Bild gibt es kein Bild zum Anschauen.',
    `Szene: ${slide?.scene || hit[0]!.scene}`,
    `Zeilen auf diesem Bild:\n${hit.map(label).join('\n')}`,
    context.length ? `Zeilen davor und danach:\n${context.map(label).join('\n')}` : '',
    `Hinweis der Person: ${hint}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const { value } = await regieJsonWithModel<{ antwort?: unknown; zeilen?: unknown; sprechweise?: unknown; bild?: unknown }>(
    SYSTEM,
    user,
    image ? [{ mimeType: 'image/jpeg', data: image }] : [],
    { temperature: 0.3, timeoutMs: TEXT_AI_TIMEOUT_MS, timeoutMessage: 'Die Regie hat zu lange überlegt. Bitte noch einmal.' },
  )
  const allowed = new Map([...hit, ...context].map((row) => [row.n, row]))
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
    const delivery = cleanDelivery({ how: item?.wie, stability: item?.stability, style: item?.style, speed: item?.speed })
    if (!row || !delivery || sprechweise.some((entry) => entry.lineId === row.line.id)) continue
    sprechweise.push({ lineId: row.line.id, speaker: row.line.speaker || 'Erzähler', text: rowLabel(row, dialog), delivery })
    if (sprechweise.length >= 8) break
  }
  const bild = slide && value?.bild ? pictureStep(value.bild, slide.target, cast) : null
  return {
    plan: {
      antwort: text(value?.antwort, 800) || 'Die Regie hat nichts dazu gesagt.',
      zeilen,
      sprechweise,
      ...(bild ? { bild } : {}),
    },
  }
}
