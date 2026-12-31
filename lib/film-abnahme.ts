/**
 * Regie-Abnahme: zwei Durchgänge mit dem starken Modell.
 * 1. Text: Zielsprache und Drehbuch-Logik Zeile für Zeile.
 * 2. Bilder: jedes Bild, das beim Abspielen läuft, mit den Zeilen dazu.
 * Dazu ohne KI: Tempo aus der Tonlänge, fehlender Ton, nicht gemalte Bild-Marken.
 */
import { defaultFilmPlayRate } from '../shared/film-play-rate.js'
import { needsAudioCheck } from '../shared/hoerprobe.js'
import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { applyBirkenbihlDialog, chatJson, chatJsonWithImages } from './ai.js'

/** Die Abnahme liest und schaut mit Flash: Pro kostet ein Vielfaches und war der zweitgrösste Posten der Google-Rechnung. */
async function checkJson<T>(
  system: string,
  user: string,
  images: Array<{ mimeType: string; data: string }>,
  opts: { temperature: number; timeoutMs: number; timeoutMessage: string },
): Promise<{ value: T }> {
  return { value: await chatJsonWithImages<T>(system, user, images, opts) }
}
import { fetchImageBuffer } from './film-image-parts.js'
import { getDialog, updateDialog } from './firestore.js'
import { seriesContextFor } from './series-bible.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { lineStoryText, lineTargetText } from '../shared/film-dialog-native.js'
import { appearanceForPaint } from '../shared/film-figure-card.js'
import { storyFigureNames } from './film-figure-sheet.js'
import { viewShotsOf } from '../shared/film-blickwinkel.js'
import { watchBase, watchPicture, watchPictureOnLine } from '../shared/film-stage-scene.js'
import { panelHasStagePicture } from '../shared/film-still-arrange.js'
import { dialogLinesOnPanel, isFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { lineIsThought } from '../shared/thought.js'
import { restampedBoard } from '../shared/film-workflow.js'
import { filmLineNumbers } from '../shared/film-slides.js'
import {
  ABNAHME_FAST_CPS,
  abnahmeRappen,
  type AbnahmeFinding,
  type AbnahmeKind,
  type AbnahmeLineFix,
  type AbnahmeReply,
  type AbnahmeReport,
} from '../shared/film-abnahme.js'
import type { RegieFixStep, RegieFixTarget } from '../shared/film-regie-fix.js'
import type { Dialog, DialogLine } from '../shared/types.js'

const TEXT_SYSTEM = `Du bist die Regie eines kurzen Films für Sprachlernende (Niveau A1–A2). Bilder mit Untertiteln, die Figuren sprechen die Zielsprache.
Du nimmst den fertigen Film ab, Zeile für Zeile. Prüfe:
1. Zielsprache: Rechtschreibung, Akzente, Grammatik, falsche oder kaputte Sätze, falsches Wort (z. B. ähnlich klingend, aber andere Bedeutung), falsches Geschlecht oder falsche Anrede (wer spricht zu wem, Mädchen/Jungen, du/Sie, Einzahl/Mehrzahl), Übersetzung, die den Sinn verändert. Für A1–A2 zu schwierige oder sehr umgangssprachliche Wörter nur, wenn es wirklich stört.
2. Drehbuch: Widersprüche, Figuren, die etwas wissen oder sagen, was sie nicht wissen können, falsche Namen, Zeitfehler (Uhrzeit, Tag), Dinge, die später nicht mehr stimmen.
Melde nur echte Fehler, keine Geschmacksfragen. Lieber wenige, sichere Befunde.
Gehört die Folge zu einer Serie, bekommst du die Serienbibel und die anderen Folgen. Dann prüfst du beim Drehbuch auch: Widerspricht die Folge der Bibel (Kanon, Regeln, Auflösung, Figuren) oder einer anderen Folge? Was in fertigen Folgen steht, gilt; die Bibel sagt, wohin die Geschichte will.
Zu jedem Drehbuch-Befund planst du die Lösung, so dass die Geschichte spannend bleibt und möglichst wenig neu gemacht werden muss:
- umfang "folge": Es reicht, Zeilen dieser Folge zu ändern. Dann gibst du in zeilen die geänderten Zeilen an (Nummer, neue Zeile in der Ausgangssprache, neue Zeile in der Zielsprache). Ändere so wenige Zeilen wie möglich und lass den Sprecher gleich.
- umfang "serie": Der Widerspruch löst sich besser in der Bibel (z. B. der Plan für spätere Folgen passt sich an). Dann schreibst du in bibel einen Satz, was in der Bibel stehen soll. zeilen nur, wenn zusätzlich eine Zeile dieser Folge geändert werden muss.
Antworte nur mit JSON: {"summary": "ein, zwei Sätze zum Gesamteindruck", "findings": [{"n": [12], "art": "sprache" | "drehbuch", "wichtig": true, "problem": "kurz und deutsch, was falsch ist und warum", "korrektur": "nur bei sprache: die ganze Zeile korrigiert in der Zielsprache", "umfang": "folge" | "serie", "zeilen": [{"n": 12, "geschichte": "", "ziel": ""}], "bibel": ""}]}.
Bei «sprache» genau eine Zeile in n und immer eine korrektur, kein umfang. Bei «drehbuch» keine korrektur.`

const PICTURE_SYSTEM = `Du bist die Regie eines kurzen Films für Sprachlernende. Du nimmst die Bilder ab.
Zu jedem Bild steht, bei welchen Zeilen es läuft. Die Angabe [Kamera: …] sagt nur, wohin die Kamera später fährt (totale, halbnah, nah auf eine Person); den Ausschnitt macht der Film selbst, du siehst immer das ganze Bild. «mimik auf X» heisst: dasselbe Bild, nur das Gesicht von X ist für diese Zeile angepasst.
Beurteile den Bildinhalt, nicht die Wahl des Ausschnitts. Melde nie «sollte eine Nahaufnahme sein» oder «ist halbnah».
Prüfe jedes Bild gegen seine Zeilen und die Figuren:
- Wer zu sehen ist: Ist jemand schon im Bild, bevor der Text ihn ankommen lässt? Fehlt jemand, der laut Text da ist?
- Fährt die Kamera auf eine andere Person als die, die spricht, ohne dass es Sinn ergibt (z. B. ein lächelndes Gesicht, während jemand anderes etwas Ernstes sagt)?
- Gleiche Dinge über die Szenen hinweg: dieselbe Kleidung, derselbe Gegenstand (z. B. ein altes Handy bleibt ein altes Handy).
- Fehlt etwas Wichtiges aus dem Text, das man sehen müsste (ein Hinweis, ein Gegenstand, eine Handlung)?
- Passt das Aussehen zur Figurenbeschreibung (Alter, Kleidung, Haare)? Passt die Mimik zur Stimmung?
- Bildfehler: verdrehte Hände, doppelte Personen, Schrift im Bild, falscher Ort, Tageszeit.
Melde nur klare Probleme, die ein Zuschauer bemerkt. Lieber wenige, sichere Befunde.
Zu jedem Befund planst du gleich die Reparatur, so genau, dass sie ohne weitere Rückfrage ausgeführt werden kann:
- art "aendern": Das Bild ist sonst gut. Das alte Bild geht als Vorlage mit, Anordnung, Kamera und Ort bleiben, nur das Falsche wird geändert.
- art "neu": Das Bild stimmt als Ganzes nicht (falsche Personen, falscher Moment) und wird neu gemalt.
- figuren: Personen, deren Figurenkarte mitgehen soll, weil sie im Bild anders aussehen müssen (Kleidung, Alter, Haare). Sonst leer.
- auftrag: Auftrag an die Bild-KI auf Englisch, konkret und kurz: was sich ändert und was ausdrücklich gleich bleibt.
- was: ein Satz auf Deutsch für die Person: was du am Bild änderst.
Liegt die Ursache nicht im Bild selbst (z. B. eine Figurenbeschreibung ist falsch), lass loesung weg.
Antworte nur mit JSON: {"findings": [{"bild": "B3", "n": [14, 15], "wichtig": true, "problem": "kurz und deutsch: was nicht stimmt, und was das Bild zeigen sollte", "loesung": {"art": "aendern", "figuren": ["Jonas"], "auftrag": "", "was": ""}}]}.`

export type Row = { n: number; line: DialogLine; scene: string }

export function filmRows(dialog: Dialog): Row[] {
  // Dieselben Nummern wie im Editor: «Bild 38» ist Zeile 38.
  return filmLineNumbers(dialog)
}

export function rowLabel(row: Row, dialog: Dialog): string {
  const line = row.line
  const thought = lineIsThought(line) ? (line.thoughtBubbleOff ? 'Gedanke, ohne Text-Blase' : 'Gedanke, mit Text-Blase') : ''
  const flags = [thought, line.onScreen ? 'Text auf dem Handy' : ''].filter(Boolean)
  const target = lineTargetText(line, dialog.targetLanguage, dialog.sourceLanguage)
  const story = lineStoryText(line)
  return (
    `${row.n}. ${line.speaker || 'Erzähler'}${flags.length ? ` (${flags.join(', ')})` : ''}: ${story}` +
    (target && target !== story ? ` | ${target}` : '')
  )
}

type Picture = {
  key: string
  url: string
  target: RegieFixTarget
  scene: string
  uses: Array<{ n: number; frame: string }>
}

function filmPictures(dialog: Dialog, board: FilmStoryboard, rows: Row[]): Picture[] {
  const byId = new Map(rows.map((row) => [row.line.id, row]))
  const pics = board.panels.filter((panel) => watchPicture(dialog, board, panel).url || panelHasStagePicture(panel))
  const out = new Map<string, Picture>()
  for (const panel of pics) {
    const scene = board.scenes.find((item) => item.id === panel.sceneId)
    const peers = board.panels.filter((item) => item.sceneId === panel.sceneId)
    const lines = dialogLinesOnPanel(panel, dialog, peers, scene?.title)
    const ids = lines.map((line) => line.id)
    const holder = watchBase(dialog, board, panel.id)?.holder
    for (const line of lines) {
      const row = byId.get(line.id)
      if (!row) continue
      const shot = watchPictureOnLine(dialog, board, panel, ids, line.id)
      if (!shot.url) continue
      let pic = out.get(shot.url)
      if (!pic) {
        const view = viewShotsOf(holder).find((item) => item.url === shot.url)
        const target: RegieFixTarget = view
          ? { kind: 'blickwinkel', panelId: holder?.id ?? panel.id, viewId: view.id }
          : { kind: 'grundbild', panelId: holder?.id ?? panel.id }
        pic = { key: `B${out.size + 1}`, url: shot.url, target, scene: scene?.title || row.scene, uses: [] }
        out.set(shot.url, pic)
      }
      const frame = shot.frame ? `${shot.frame.kind}${shot.frame.name ? ` auf ${shot.frame.name}` : ''}` : 'totale'
      pic.uses.push({ n: row.n, frame })
    }
  }
  return [...out.values()]
}

export async function smallJpeg(url: string): Promise<string | null> {
  const got = await fetchImageBuffer(url, 15_000)
  if (!got) return null
  try {
    const small = await sharp(got.buffer).resize({ width: 768, withoutEnlargement: true }).jpeg({ quality: 72 }).toBuffer()
    return small.toString('base64')
  } catch {
    return null
  }
}

function numbers(value: unknown, max: number): number[] {
  const list = Array.isArray(value) ? value : [value]
  return [...new Set(list.map((item) => Math.floor(Number(item))).filter((n) => n >= 1 && n <= max))].slice(0, 12)
}

export function text(value: unknown, max = 500): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

/** Geänderte Drehbuchzeilen aus der Antwort: nur bekannte Zeilen, nur wenn sich etwas ändert. */
export function scriptFixes(raw: unknown, rowByN: Map<number, Row>, dialog: Dialog): AbnahmeLineFix[] {
  const out: AbnahmeLineFix[] = []
  for (const item of Array.isArray(raw) ? (raw as Array<Record<string, unknown>>) : []) {
    const row = rowByN.get(Math.floor(Number(item?.n)))
    if (!row || out.some((fix) => fix.lineId === row.line.id)) continue
    const beforeStory = lineStoryText(row.line)
    const beforeTarget = lineTargetText(row.line, dialog.targetLanguage, dialog.sourceLanguage)
    const story = text(item?.geschichte, 400) || beforeStory
    const target = text(item?.ziel, 400) || beforeTarget
    if (story === beforeStory && target === beforeTarget) continue
    out.push({ lineId: row.line.id, n: row.n, speaker: row.line.speaker || 'Erzähler', beforeStory, beforeTarget, story, target })
    if (out.length >= 8) break
  }
  return out
}

/** Die Reparatur aus der Abnahme als fertiger Regie-Schritt: nur bekannte Figuren, nur das gezeigte Bild. */
export function pictureStep(
  raw: unknown,
  target: RegieFixTarget,
  cast: string[],
  vorlagenUrls: string[] = [],
  /** Die Zeilen auf diesem Bild: bei geltung «nur_hier» bekommen nur sie eine eigene Kopie. */
  onlyLines: string[] = [],
): { step: RegieFixStep; plan: string } | null {
  if (!raw || typeof raw !== 'object') return null
  if (target.kind !== 'grundbild' && target.kind !== 'blickwinkel') return null
  const row = raw as Record<string, unknown>
  const auftrag = text(row.auftrag, 700)
  if (!auftrag) return null
  const plan = text(row.was, 300)
  const viewId = target.kind === 'blickwinkel' ? target.viewId : undefined
  const where = { panelId: target.panelId, ...(viewId ? { viewId } : {}) }
  const vorlagen = (Array.isArray(row.vorlagen) ? row.vorlagen : [])
    .map((item) => vorlagenUrls[Math.floor(Number(item)) - 1] ?? '')
    .filter((url, index, all) => url && all.indexOf(url) === index)
    .slice(0, 3)
  // Nur hier: eine eigene Kopie des Grundbilds für diese Zeilen, geändert (nicht neu gemalt).
  // Bei einer eigenen Kopie, die über viele Zeilen gilt, wird sie an diesen Zeilen geteilt.
  const onlyHere =
    (target.kind === 'grundbild' || target.kind === 'blickwinkel') && row.geltung === 'nur_hier' && onlyLines.length > 0
  // Mit Vorlage wird geändert, nicht neu gemalt: nur «ändern» nimmt Vorlagen mit.
  const fresh = row.art === 'neu'
  if (fresh && !vorlagen.length && !onlyHere) return { step: { tool: 'bild_neu', ...where, auftrag, warum: plan }, plan }
  const figuren = (Array.isArray(row.figuren) ? row.figuren : [])
    .map((name) => cast.find((known) => known.toLowerCase() === text(name, 60).toLowerCase()) ?? '')
    .filter(Boolean)
    .slice(0, 3)
  return {
    step: {
      tool: 'bild_aendern',
      ...where,
      figuren,
      auftrag,
      warum: plan,
      ...(vorlagen.length ? { vorlagen } : {}),
      ...(onlyHere ? { nurZeilen: onlyLines.slice(0, 60) } : {}),
      // «Neu» bleibt neu, auch als eigene Kopie: sonst kommt das alte Bild kaum verändert zurück.
      ...(fresh ? { ohneVorlage: true } : {}),
    },
    plan: onlyHere ? `${plan} (nur hier, eigene Kopie)`.trim() : plan,
  }
}

function median(values: number[]): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]!
}

export async function runAbnahme(dialogId: string, userId: string): Promise<{ report: AbnahmeReport }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const rows = filmRows(dialog)
  if (!rows.length) throw new Error('Es gibt noch keine Zeilen zum Abnehmen.')
  const board = isFilmStoryboard(dialog.filmStoryboard) ? dialog.filmStoryboard : null
  const findings: AbnahmeFinding[] = []
  const rowByN = new Map(rows.map((row) => [row.n, row]))
  const add = (kind: AbnahmeKind, important: boolean, ns: number[], problem: string, extra: Partial<AbnahmeFinding> = {}) => {
    const hit = ns.map((n) => rowByN.get(n)).filter((row): row is Row => Boolean(row))
    findings.push({
      id: randomUUID(),
      kind,
      important,
      scene: hit[0]?.scene ?? extra.scene ?? '',
      lineNos: hit.map((row) => row.n),
      lineIds: hit.map((row) => row.line.id),
      problem,
      ...extra,
    })
  }

  // Drehbuch als Text, nach Szenen.
  let scene = '\u0000'
  const script: string[] = []
  for (const row of rows) {
    if (row.scene !== scene) {
      scene = row.scene
      script.push(`## ${scene || 'Szene'}`)
    }
    script.push(rowLabel(row, dialog))
  }
  const cast = storyFigureNames(dialog, board ?? ({ scenes: [], panels: [] } as unknown as FilmStoryboard))
  const figures = cast
    .map((name) => `- ${name}: ${appearanceForPaint(dialog, name) || 'kein Aussehen notiert'}`)
    .join('\n')
  const header = [
    `Titel: ${dialog.title || ''}`,
    `Ausgangssprache: ${dialog.sourceLanguage || 'de'} · Zielsprache: ${dialog.targetLanguage || '?'}`,
    figures ? `Figuren:\n${figures}` : '',
  ]
    .filter(Boolean)
    .join('\n')

  const series = await seriesContextFor(dialog).catch(() => null)
  const seriesBlock = series
    ? [
        `Diese Folge gehört zur Serie «${series.name}».`,
        series.bible ? `Serienbibel:\n${series.bible.slice(0, 24_000)}` : 'Die Serie hat noch keine Bibel.',
        series.others ? `Die anderen Folgen (nur die Geschichte):\n${series.others}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    : ''
  const textPass = checkJson<{ summary?: unknown; findings?: unknown }>(
    TEXT_SYSTEM,
    `${header}\n\n${seriesBlock ? `${seriesBlock}\n\n# Diese Folge, Zeile für Zeile\n` : ''}${script.join('\n').slice(0, 30_000)}`,
    [],
    { temperature: 0.2, timeoutMs: TEXT_AI_TIMEOUT_MS, timeoutMessage: 'Die Abnahme hat zu lange gelesen. Bitte noch einmal.' },
  )

  const pictures = board ? filmPictures(dialog, board, rows).slice(0, 24) : []
  const picturePass = (async () => {
    if (!pictures.length) return null
    const images: Array<{ mimeType: string; data: string }> = []
    const listed: string[] = []
    for (const pic of pictures) {
      const data = await smallJpeg(pic.url)
      if (!data) continue
      images.push({ mimeType: 'image/jpeg', data })
      const uses = pic.uses
        .map((use) => {
          const row = rowByN.get(use.n)
          return row ? `  ${rowLabel(row, dialog)} [Kamera: ${use.frame}]` : ''
        })
        .filter(Boolean)
        .join('\n')
      listed.push(`${pic.key} (Bild Nr. ${images.length} oben, Szene «${pic.scene}»):\n${uses}`)
    }
    if (!images.length) return null
    return checkJson<{ findings?: unknown }>(
      PICTURE_SYSTEM,
      `${header}\n\nDie Bilder kommen in dieser Reihenfolge mit:\n\n${listed.join('\n\n').slice(0, 30_000)}`,
      images,
      { temperature: 0.2, timeoutMs: TEXT_AI_TIMEOUT_MS, timeoutMessage: 'Die Abnahme hat zu lange geschaut. Bitte noch einmal.' },
    )
  })()

  const [textResult, pictureResult] = await Promise.allSettled([textPass, picturePass])
  let summary: string
  if (textResult.status === 'fulfilled') {
    const value = textResult.value.value
    summary = text(value?.summary, 600)
    for (const item of Array.isArray(value?.findings) ? (value.findings as Array<Record<string, unknown>>) : []) {
      const art = item?.art === 'sprache' ? 'sprache' : 'drehbuch'
      const ns = numbers(item?.n, rows.length)
      const problem = text(item?.problem)
      if (!problem || !ns.length) continue
      const fix = art === 'sprache' ? text(item?.korrektur, 400) : ''
      const row = rowByN.get(ns[0]!)
      if (art === 'sprache' && (!fix || !row)) continue
      const before = row ? lineTargetText(row.line, dialog.targetLanguage, dialog.sourceLanguage) : ''
      if (art === 'sprache' && fix === before) continue
      if (art === 'sprache') {
        add(art, item?.wichtig !== false, ns.slice(0, 1), problem, { fix, before })
        continue
      }
      const scope = item?.umfang === 'serie' ? 'serie' : 'folge'
      const lineFixes = scriptFixes(item?.zeilen, rowByN, dialog)
      const bibleNote = scope === 'serie' ? text(item?.bibel, 500) : ''
      add(art, item?.wichtig !== false, ns, problem, {
        ...(series ? { scope } : {}),
        ...(lineFixes.length ? { lineFixes } : {}),
        ...(bibleNote ? { bibleNote } : {}),
      })
    }
  } else {
    summary = 'Den Text konnte die Regie diesmal nicht lesen.'
  }
  if (pictureResult.status === 'fulfilled' && pictureResult.value) {
    const value = pictureResult.value.value
    for (const item of Array.isArray(value?.findings) ? (value.findings as Array<Record<string, unknown>>) : []) {
      const key = text(item?.bild, 8).toUpperCase()
      const pic = pictures.find((p) => p.key === key)
      const problem = text(item?.problem)
      if (!pic || !problem) continue
      const ns = numbers(item?.n, rows.length)
      const solved = pictureStep(item?.loesung, pic.target, cast)
      add('bild', item?.wichtig !== false, ns.length ? ns : pic.uses.slice(0, 1).map((use) => use.n), problem, {
        pictureUrl: pic.url,
        target: pic.target,
        scene: pic.scene,
        ...(solved ? { step: solved.step, plan: solved.plan } : {}),
      })
    }
  } else if (pictures.length) {
    summary = `${summary} Die Bilder konnte die Regie diesmal nicht anschauen.`.trim()
  }

  // Ohne KI: Bild-Marken aus dem Drehbuch, die noch kein eigenes Bild haben.
  if (board && pictures.length) {
    const shownUrl = new Map<number, string>()
    for (const pic of pictures) for (const use of pic.uses) shownUrl.set(use.n, pic.url)
    const missing = rows.filter((row, index) => {
      if (!row.line.newPicture || index === 0 || rows[index - 1]!.scene !== row.scene) return false
      const now = shownUrl.get(row.n)
      const before = shownUrl.get(rows[index - 1]!.n)
      return Boolean(now) && now === before
    })
    if (missing.length) {
      add(
        'drehbuch',
        true,
        missing.map((row) => row.n),
        `${missing.length} Bild-Marken aus dem Drehbuch haben noch kein eigenes Bild (Blickwinkel nicht gemalt). Zum Beispiel: ${missing
          .slice(0, 3)
          .map((row) => `«${(row.line.cueImage || lineStoryText(row.line)).slice(0, 80)}»`)
          .join(', ')}. Im Tab «Bilder»: Blickwinkel planen und malen.`,
      )
    }
  }

  // Ohne KI: Ton fehlt, Tempo.
  const unspoken = rows.filter((row) => !row.line.audioUrl && lineTargetText(row.line, dialog.targetLanguage, dialog.sourceLanguage))
  if (unspoken.length) {
    add('ton', true, unspoken.map((row) => row.n), `${unspoken.length} Zeilen haben noch keinen Ton. Im Tab «Audio»: fehlende Zeilen sprechen.`)
  }
  // Hörprobe: Aussprache, die eine KI beim Anhören nicht als die Zeile erkannt hat.
  for (const row of rows) {
    const check = row.line.audioCheck
    if (!row.line.audioUrl || !check || check.ok || (row.line.audioRegenAt && check.at < row.line.audioRegenAt)) continue
    add(
      'ton',
      true,
      [row.n],
      `Aussprache prüfen: «${(row.line.text ?? '').slice(0, 80)}». Gehört: «${check.heard.slice(0, 80)}»${check.lang ? ` (${check.lang})` : ''}. ${check.problem ?? ''}`.trim(),
      { respeak: true },
    )
  }
  const unchecked = rows.filter((row) => needsAudioCheck(row.line)).length
  if (unchecked) {
    add('ton', false, [], `${unchecked} Aufnahmen hatten noch keine Hörprobe. Im Tab «Audio»: «Hörprobe für alle Zeilen».`)
  }
  const speeds: number[] = []
  for (const row of rows) {
    const sec = Number(row.line.audioDurationSec)
    const chars = lineTargetText(row.line, dialog.targetLanguage, dialog.sourceLanguage).length
    if (sec > 0.6 && chars >= 8) speeds.push(chars / Math.max(0.4, sec - 0.35))
  }
  // So schnell, wie der Film es abspielt: Google-Aufnahmen laufen dort mit 0,85.
  const playRate = defaultFilmPlayRate(rows.map((row) => row.line))
  const cps = Math.round(median(speeds) * playRate * 10) / 10
  if (cps > ABNAHME_FAST_CPS) {
    add(
      'ton',
      false,
      [],
      `Gesprochen wird mit etwa ${cps} Zeichen pro Sekunde. Für A1–A2 sind 12 bis 14 angenehmer. Im Tab «Audio»: Sprech-Regie fragen mit «Bitte langsamer und deutlicher für Lernende».`,
    )
  }

  const order: Record<AbnahmeKind, number> = { sprache: 0, bild: 1, drehbuch: 2, ton: 3 }
  findings.sort((a, b) => Number(b.important) - Number(a.important) || order[a.kind] - order[b.kind] || (a.lineNos[0] ?? 0) - (b.lineNos[0] ?? 0))
  return {
    report: {
      summary,
      findings,
      pictures: pictures.length,
      lines: rows.length,
      charsPerSec: cps,
      costRappen: abnahmeRappen(pictures.length),
      ...(series
        ? { series: { folderId: series.folderId, name: series.name, hasBible: Boolean(series.bible), otherEpisodes: series.otherEpisodes } }
        : {}),
    },
  }
}

/** Drehbuch erledigen: Geschichte und Zielsprache der Zeilen ersetzen, Wort für Wort neu, Ton weg. */
export async function applyAbnahmeScript(
  dialogId: string,
  userId: string,
  fixes: Array<{ lineId: string; story: string; target: string }>,
): Promise<{ dialog: Dialog; respeakIds: string[] }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const wanted = new Map(
    fixes
      .slice(0, 12)
      .map((fix) => [fix.lineId, { story: text(fix.story, 400), target: text(fix.target, 400) }] as const)
      .filter(([, fix]) => fix.story || fix.target),
  )
  if (!wanted.size) throw new Error('Keine Zeilen zum Ändern.')
  const changed: DialogLine[] = []
  let sections = dialog.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      const fix = wanted.get(line.id)
      if (!fix) return line
      const next: DialogLine = {
        ...line,
        ...(fix.target ? { text: fix.target } : {}),
        ...(fix.story ? { nativeText: fix.story } : {}),
        birkenbihl: undefined,
        audioUrl: undefined,
        audioDurationSec: undefined,
        wordTimes: undefined,
        chorusAudio: undefined,
      }
      changed.push(next)
      return next
    }),
  }))
  if (!changed.length) throw new Error('Die Zeilen wurden nicht gefunden.')
  try {
    const withWords = await applyBirkenbihlDialog(changed, dialog.sourceLanguage || 'de', dialog.targetLanguage, true)
    const byId = new Map(withWords.map((line) => [line.id, line]))
    sections = sections.map((section) => ({
      ...section,
      lines: section.lines.map((line) => byId.get(line.id) ?? line),
    }))
  } catch {
    /* Wort für Wort lässt sich später im Tab «Übersetzung» nachholen. */
  }
  // Nur der Text ändert sich, das Bild bleibt absichtlich: Es passt damit zum neuen Text.
  const ids = changed.map((line) => line.id)
  const board = isFilmStoryboard(dialog.filmStoryboard) ? restampedBoard({ ...dialog, sections }, dialog.filmStoryboard, ids) : undefined
  const updated = await updateDialog(dialogId, userId, { sections, ...(board ? { filmStoryboard: board } : {}) })
  return { dialog: updated ?? { ...dialog, sections }, respeakIds: ids }
}

/** «Bild passt noch»: Die Person sagt, die Bilder dieser Zeilen stimmen trotz geändertem Text. */
export async function markPicturesFit(dialogId: string, userId: string, lineIds: string[]): Promise<{ dialog: Dialog }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  if (!isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Diese Folge hat noch keine Bilder.')
  const board = restampedBoard(dialog, dialog.filmStoryboard, lineIds.slice(0, 200))
  const updated = await updateDialog(dialogId, userId, { filmStoryboard: board })
  return { dialog: updated ?? { ...dialog, filmStoryboard: board } }
}

/** Sprachfehler erledigen: Satz ersetzen, Wort für Wort neu, Ton weg (wird danach neu gesprochen). */
export async function applyAbnahmeText(
  dialogId: string,
  userId: string,
  lineId: string,
  fix: string,
): Promise<{ dialog: Dialog; respeakIds: string[] }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const clean = fix.replace(/\s+/g, ' ').trim().slice(0, 400)
  if (!clean) throw new Error('Die Korrektur ist leer.')
  let changed: DialogLine | null = null
  const sections = dialog.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      if (line.id !== lineId) return line
      changed = {
        ...line,
        text: clean,
        birkenbihl: undefined,
        audioUrl: undefined,
        audioDurationSec: undefined,
        wordTimes: undefined,
        chorusAudio: undefined,
      }
      return changed
    }),
  }))
  if (!changed) throw new Error('Die Zeile wurde nicht gefunden.')
  let finalSections = sections
  try {
    const [withWords] = await applyBirkenbihlDialog([changed], dialog.sourceLanguage || 'de', dialog.targetLanguage, true)
    if (withWords) {
      finalSections = sections.map((section) => ({
        ...section,
        lines: section.lines.map((line) => (line.id === lineId ? withWords : line)),
      }))
    }
  } catch {
    /* Wort für Wort lässt sich später im Tab «Übersetzung» nachholen. */
  }
  const updated = await updateDialog(dialogId, userId, { sections: finalSections })
  return { dialog: updated ?? { ...dialog, sections: finalSections }, respeakIds: [lineId] }
}

const REPLY_SYSTEM = `Du bist die Regie eines kurzen Films für Sprachlernende (Niveau A1–A2). Bei der Abnahme hast du einen Befund gemeldet. Die Person antwortet dir darauf.
Nimm die Rückmeldung ernst: Vielleicht hat sie recht und es ist kein Fehler, vielleicht will sie es anders, vielleicht hat sie eine Frage.
Antworte kurz auf Deutsch, in ein bis drei Sätzen, freundlich und ohne Ausreden.
Bei einem Sprachbefund gibst du, wenn nötig, einen neuen Vorschlag für die ganze Zeile in der Zielsprache.
Gibt die Person dir recht, dass nichts zu tun ist, oder siehst du es nach ihrer Erklärung auch so, setzt du passt auf true.
Antworte nur mit JSON: {"antwort": "", "korrektur": "", "passt": false}.`

/** Die Person antwortet auf einen Befund: die Regie denkt nochmals nach. */
export async function replyAbnahme(
  dialogId: string,
  userId: string,
  finding: Pick<AbnahmeFinding, 'kind' | 'problem' | 'lineIds' | 'fix' | 'before'>,
  comment: string,
): Promise<{ reply: AbnahmeReply }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const note = comment.replace(/\s+/g, ' ').trim().slice(0, 800)
  if (!note) throw new Error('Die Rückmeldung ist leer.')
  const rows = filmRows(dialog)
  const ids = new Set((Array.isArray(finding.lineIds) ? finding.lineIds : []).slice(0, 12))
  const hit = rows.filter((row) => ids.has(row.line.id))
  // Etwas Umgebung, damit die Regie sieht, wer mit wem spricht.
  const near = new Set<number>()
  for (const row of hit) for (let n = row.n - 3; n <= row.n + 3; n += 1) near.add(n)
  const context = rows.filter((row) => near.has(row.n)).map((row) => rowLabel(row, dialog))
  const series = finding.kind === 'drehbuch' ? await seriesContextFor(dialog).catch(() => null) : null
  const user = [
    `Ausgangssprache: ${dialog.sourceLanguage || 'de'} · Zielsprache: ${dialog.targetLanguage || '?'}`,
    `Art des Befunds: ${text(finding.kind, 20)}`,
    `Dein Befund: ${text(finding.problem, 800)}`,
    finding.before ? `Die Zeile jetzt: ${text(finding.before, 400)}` : '',
    finding.fix ? `Dein Vorschlag: ${text(finding.fix, 400)}` : '',
    context.length ? `Zeilen dazu:\n${context.join('\n')}` : '',
    series?.bible ? `Serienbibel (gilt für alle Folgen):\n${series.bible.slice(0, 16_000)}` : '',
    `Rückmeldung der Person: ${note}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const value = await chatJson<{ antwort?: unknown; korrektur?: unknown; passt?: unknown }>(REPLY_SYSTEM, user, {
    temperature: 0.3,
    timeoutMs: TEXT_AI_TIMEOUT_MS,
    timeoutMessage: 'Die Regie hat zu lange überlegt. Bitte noch einmal.',
  })
  const antwort = text(value?.antwort, 800) || 'Die Regie hat nichts dazu gesagt.'
  const fix = finding.kind === 'sprache' ? text(value?.korrektur, 400) : ''
  return {
    reply: {
      antwort,
      ...(fix && fix !== finding.before ? { fix } : {}),
      ...(value?.passt === true ? { passt: true } : {}),
    },
  }
}
