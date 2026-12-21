/**
 * Drehbuch: für jedes Bild ein klarer Auftrag, bevor gemalt wird.
 * Der Autor schreibt die Bildliste (Grundbild und Blickwinkel jeder Szene),
 * die Regie liest sie mit den Vorlagen vor Augen und verbessert sie.
 * Gemalt wird danach nach diesem Auftrag. Ohne Drehbuch malt Zebla wie bisher.
 */

import { sameFigureName } from './film-figure-sheet.js'
import type { ShotLineInfo, ShotWorld } from './film-kamera-regie.js'
import { parseViewPlan, VIEW_ARTS, VIEWS_PER_SCENE, type StageViewShot, type ViewArt } from './film-blickwinkel.js'
import type { FilmStoryboardPanel } from './film-storyboard.js'
import { PRICE_RAPPEN } from './price-table.js'

/** Ein Bild im Drehbuch. Liegt auf dem ersten Bild der Szene, wie die Blickwinkel. */
export type PictureBrief = {
  /** 'grund' oder die id des Blickwinkels (blick-<zeile>). */
  id: string
  kind: 'grund' | 'blick'
  sceneKey: string
  lineId?: string
  art?: ViewArt
  people: string[]
  /** Was man sieht, kurz auf Deutsch, für dich. */
  seeDe: string
  /** Auftrag an den Maler, Englisch. */
  paintEn: string
  /** Vorlagen: 'stil' und 'figur:<Name>'. Ort und Grundbild gehen immer mit. */
  refs: string[]
  whyDe: string
  /** Was die Regie dazu sagt. */
  regieDe?: string
  /** false: die Regie hat Bedenken, die du ansehen solltest. */
  regieOk?: boolean
  /** Dein letzter Hinweis zu diesem Bild. */
  noteDe?: string
}

export type BriefRefOption = {
  key: string
  /** Für die Regie: was das Bild ist und woher es kommt. */
  about: string
}

/** Zwei Text-Aufrufe: Autor und Regie. */
export const DREHBUCH_RAPPEN = PRICE_RAPPEN.textPro * 2
/** Ein Bild nach deinem Hinweis neu schreiben. */
export const BRIEF_FIX_RAPPEN = PRICE_RAPPEN.textPro

export const DREHBUCH_AUTOR_RULES = [
  'Du bist der Drehbuch-Autor einer gemalten Bildergeschichte. Du schreibst für JEDES Bild einen klaren Auftrag, bevor gemalt wird.',
  'Jede Szene hat genau ein Grundbild (art grundbild): die Totale am Ort, alle Personen der Szene im Bild, im wichtigsten Moment der Szene.',
  `Dazu pro Szene 0 bis ${VIEWS_PER_SCENE} Blickwinkel: ein neues Bild derselben Szene im selben Moment aus einer anderen Kameraposition, nur wo es die Geschichte trägt (ein wichtiger Satz, eine Übergabe, ein Ding, über das gesprochen wird, eine Überraschung). Lieber weniger. Ein Blickwinkel gehört zu einer Zeile (id).`,
  'Schon gemalte Blickwinkel stehen bei ihrer Szene. Die bleiben: schreib für jeden einen Auftrag mit derselben Zeilen-id und Art (du darfst ihn schärfen). Sie zählen zu den höchstens ' + VIEWS_PER_SCENE + '.',
  'Arten der Blickwinkel: schulter (über die Schulter von A auf das Gesicht von B), gegenschuss (die andere Seite des Gesprächs), haende (Hände und ein Ding, nah), ding (ein Ding gross, Personen angeschnitten), hinten (von hinten über die Köpfe auf das, was sie sehen), oben (leicht von oben auf Tisch oder Gruppe).',
  'Nur Personen, die laut Szene da sind. Keine neuen Personen, keine neuen Orte.',
  'sehen: 1 bis 2 kurze Sätze Deutsch, ohne Fachwörter: was man auf dem Bild sieht.',
  'malen: Englisch, 2 bis 5 Sätze für den Maler: wo die Kamera steht und wohin sie schaut, wer wo steht oder sitzt, was jede Person tut (Hände, Blick), welche Dinge zu sehen sind und wie gross. Alter und Grösse der Personen genau wie im Aussehen. Kleidung nur, wenn sie für die Handlung wichtig ist.',
  'vorlagen: welche Vorlagen-Bilder mitgehen. Nur Schlüssel aus der Liste der Szene. Ort und Grundbild gehen immer mit, die musst du nicht nennen. Eine Figur-Vorlage nur, wenn sie zum Aussehen der Person in DIESER Geschichte passt (Alter, Haare, Kleidung). Passt sie nicht, lass sie weg und schreib es in warum.',
  'warum: ein Satz Deutsch, warum dieses Bild die Geschichte trägt.',
].join('\n')

export const DREHBUCH_AUTOR_JSON =
  '{"bilder":[{"szene":"1","art":"grundbild|schulter|gegenschuss|haende|ding|hinten|oben","id":"<zeilen-id, nur bei Blickwinkeln>","personen":["..."],"sehen":"...","malen":"...","vorlagen":["figur:Name","stil"],"warum":"..."}]}'

export const DREHBUCH_REGIE_RULES = [
  'Du bist die Regie. Der Drehbuch-Autor hat für jedes Bild einen Auftrag geschrieben. Du prüfst ihn, BEVOR gemalt wird.',
  'Du siehst die Grundbilder, die schon gemalt sind, und die Vorlagen-Bilder der Figuren. Schau sie wirklich an.',
  'Prüfe für jedes Bild: Erzählen die Bilder zusammen die Geschichte? Ist der Auftrag klar genug für einen Maler? Stimmen Personen, Ort und Dinge mit der Geschichte? Passen Alter und Aussehen der Vorlagen zu den Personen in DIESER Geschichte (ein Kind als Vorlage für einen Jugendlichen ist falsch)? Wiederholt sich ein Bild? Steht etwas im Auftrag, das man nicht malen kann (Gedanken, Geräusche, Schrift)?',
  'Was gut ist, lässt du so: ok true, hinweis leer. Wenig ändern. Lieber den Auftrag schärfen als ein Bild streichen.',
  'Willst du etwas ändern, gib nur die geänderten Felder zurück: sehen, malen, vorlagen (die ganze neue Liste), weg true (Bild streichen, nur bei Blickwinkeln).',
  'ok false nur, wenn du etwas siehst, das der Mensch selbst entscheiden muss (zum Beispiel: keine passende Vorlage für eine Figur). hinweis: ein Satz Deutsch für den Menschen, ohne Fachwörter.',
].join('\n')

export const DREHBUCH_REGIE_JSON =
  '{"bilder":[{"nr":1,"ok":true,"hinweis":"","sehen":"(nur wenn geändert)","malen":"(nur wenn geändert)","vorlagen":["(nur wenn geändert)"],"weg":false}],"gesamt":"ein Satz Deutsch"}'

export const BRIEF_FIX_RULES = [
  'Du bist die Regie einer gemalten Bildergeschichte. Der Mensch hat zu einem Bild einen Hinweis gegeben.',
  'Schreib den Auftrag für dieses eine Bild neu, so dass der Hinweis genau umgesetzt wird und der Rest der Szene stimmt. Der Hinweis des Menschen geht vor.',
  'Denk mit: was muss dafür im Bild anders sein (Haltung, Hände, Blick, Dinge, Kamera)? Schreib das konkret in malen. Alter und Aussehen der Personen bleiben wie in der Geschichte.',
  'Antworte nur als JSON: {"sehen":"Deutsch","malen":"English","vorlagen":["figur:Name","stil"],"warum":"Deutsch"}',
].join('\n')

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function listOf(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function briefsOf(panel: Pick<FilmStoryboardPanel, 'stageBriefs'> | null | undefined): PictureBrief[] {
  return Array.isArray(panel?.stageBriefs) ? panel.stageBriefs.filter(isPictureBrief) : []
}

export function isPictureBrief(value: unknown): value is PictureBrief {
  if (!value || typeof value !== 'object') return false
  const row = value as Record<string, unknown>
  return (
    typeof row.id === 'string' &&
    (row.kind === 'grund' || row.kind === 'blick') &&
    typeof row.paintEn === 'string' &&
    Array.isArray(row.people)
  )
}

export function groundBriefOf(panel: Pick<FilmStoryboardPanel, 'stageBriefs'> | null | undefined): PictureBrief | undefined {
  return briefsOf(panel).find((brief) => brief.kind === 'grund')
}

export function viewBriefOf(
  panel: Pick<FilmStoryboardPanel, 'stageBriefs'> | null | undefined,
  viewId: string,
): PictureBrief | undefined {
  return briefsOf(panel).find((brief) => brief.kind === 'blick' && brief.id === viewId)
}

/** Nur Schlüssel aus der Liste, keine doppelten. */
export function cleanRefs(raw: unknown, options: BriefRefOption[]): string[] {
  const out: string[] = []
  for (const value of listOf(raw)) {
    const key = textOf(value)
    const hit = options.find((option) => option.key.toLowerCase() === key.toLowerCase())
    if (hit && !out.includes(hit.key)) out.push(hit.key)
  }
  return out
}

export function figureRefKey(name: string): string {
  return `figur:${name.trim()}`
}

/**
 * Geht die Vorlage dieser Figur mit? Ohne Drehbuch oder ohne Figur-Vorlagen im Auftrag: ja, wie bisher.
 * Nennt der Auftrag Figur-Vorlagen, gehen nur diese mit.
 */
export function briefWantsFigure(brief: PictureBrief | undefined, name: string): boolean {
  const figures = (brief?.refs ?? []).filter((key) => key.startsWith('figur:'))
  if (!figures.length) return true
  return figures.some((key) => sameFigureName(key.slice(6), name))
}

export function briefWantsStyle(brief: PictureBrief | undefined): boolean {
  if (!brief?.refs.length) return true
  return brief.refs.includes('stil')
}

/** Der Auftrag als Satz für den Maler. */
export function briefPaintLine(brief: PictureBrief | undefined): string {
  const text = brief?.paintEn?.trim()
  return text ? `Picture brief from the director (follow it exactly): ${text}` : ''
}

/**
 * Antwort des Autors lesen. Pro Szene ein Grundbild, Blickwinkel wie bei parseViewPlan.
 * sceneKeys: Szenen mit einem ersten Bild.
 */
export function parseAutorBriefs(
  raw: unknown,
  lines: ShotLineInfo[],
  worlds: ShotWorld[],
  sceneKeys: string[],
  optionsFor: (sceneKey: string) => BriefRefOption[],
): PictureBrief[] {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const rows = listOf(obj.bilder ?? obj.pictures).filter(
    (item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object',
  )
  const out: PictureBrief[] = []
  for (const row of rows) {
    if (textOf(row.art).toLowerCase() !== 'grundbild') continue
    const sceneKey = textOf(row.szene ?? row.scene)
    if (!sceneKeys.includes(sceneKey) || out.some((brief) => brief.sceneKey === sceneKey)) continue
    const world = worlds.find((item) => item.sceneKey === sceneKey)
    const paintEn = textOf(row.malen ?? row.paint)
    if (!world || paintEn.length < 20) continue
    out.push({
      id: 'grund',
      kind: 'grund',
      sceneKey,
      people: peopleIn(row.personen ?? row.people, world.people),
      seeDe: textOf(row.sehen).slice(0, 300),
      paintEn: paintEn.slice(0, 1200),
      refs: cleanRefs(row.vorlagen ?? row.refs, optionsFor(sceneKey)),
      whyDe: textOf(row.warum).slice(0, 300),
    })
  }
  const viewRows = rows
    .filter((row) => VIEW_ARTS.includes(textOf(row.art).toLowerCase() as ViewArt) || textOf(row.art).toLowerCase() === 'hände')
    .map((row): Record<string, unknown> => ({ ...row, label: row.sehen, camera: row.malen }))
  const views = parseViewPlan({ blickwinkel: viewRows }, lines, worlds)
  for (const [sceneKey, list] of views) {
    if (!sceneKeys.includes(sceneKey)) continue
    for (const view of list) {
      const row = viewRows.find((item) => textOf(item.id) === view.lineId) ?? {}
      out.push({
        id: view.id,
        kind: 'blick',
        sceneKey,
        lineId: view.lineId,
        art: view.art,
        people: view.people,
        seeDe: view.label,
        paintEn: view.camera,
        refs: cleanRefs((row as Record<string, unknown>).vorlagen, optionsFor(sceneKey)),
        whyDe: textOf((row as Record<string, unknown>).warum).slice(0, 300),
      })
    }
  }
  return out
}

function peopleIn(raw: unknown, allowed: string[]): string[] {
  const out: string[] = []
  for (const value of listOf(raw)) {
    const hit = allowed.find((name) => sameFigureName(name, textOf(value)))
    if (hit && !out.includes(hit)) out.push(hit)
  }
  return out.length ? out : [...allowed]
}

/** Nummern für die Regie: 1, 2, 3 … in der Reihenfolge der Liste. */
export function briefListForRegie(briefs: PictureBrief[]): string {
  return briefs
    .map((brief, index) => {
      const what = brief.kind === 'grund' ? 'Grundbild' : `Blickwinkel ${brief.art} bei Zeile ${brief.lineId}`
      return [
        `Nr ${index + 1} · Szene ${brief.sceneKey} · ${what} · Personen ${brief.people.join(', ')}`,
        `  sehen: ${brief.seeDe}`,
        `  malen: ${brief.paintEn}`,
        `  vorlagen: ${brief.refs.join(', ') || 'keine'}`,
        `  warum: ${brief.whyDe}`,
      ].join('\n')
    })
    .join('\n')
}

/** Korrekturen der Regie einarbeiten. Gestrichene Blickwinkel fallen weg. */
export function applyRegieToBriefs(
  briefs: PictureBrief[],
  raw: unknown,
  optionsFor: (sceneKey: string) => BriefRefOption[],
): { briefs: PictureBrief[]; overallDe: string } {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const notes = new Map<number, Record<string, unknown>>()
  for (const item of listOf(obj.bilder ?? obj.pictures)) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const nr = Number(row.nr ?? row.number)
    if (Number.isInteger(nr) && nr >= 1 && nr <= briefs.length) notes.set(nr, row)
  }
  const out: PictureBrief[] = []
  briefs.forEach((brief, index) => {
    const row = notes.get(index + 1)
    if (!row) {
      out.push({ ...brief, regieOk: true, regieDe: '' })
      return
    }
    if (row.weg === true && brief.kind === 'blick') return
    const paintEn = textOf(row.malen)
    const seeDe = textOf(row.sehen)
    const refsGiven = Array.isArray(row.vorlagen)
    out.push({
      ...brief,
      ...(paintEn.length >= 20 && !paintEn.startsWith('(') ? { paintEn: paintEn.slice(0, 1200) } : {}),
      ...(seeDe && !seeDe.startsWith('(') ? { seeDe: seeDe.slice(0, 300) } : {}),
      ...(refsGiven ? { refs: cleanRefs(row.vorlagen, optionsFor(brief.sceneKey)) } : {}),
      regieOk: row.ok !== false,
      regieDe: textOf(row.hinweis).slice(0, 300),
    })
  })
  return { briefs: out, overallDe: textOf(obj.gesamt).slice(0, 300) }
}

/** Ein Bild nach deinem Hinweis neu geschrieben. Was fehlt, bleibt wie vorher. */
export function applyBriefFix(
  brief: PictureBrief,
  raw: unknown,
  note: string,
  options: BriefRefOption[],
): PictureBrief {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const paintEn = textOf(obj.malen)
  const seeDe = textOf(obj.sehen)
  const whyDe = textOf(obj.warum)
  return {
    ...brief,
    ...(paintEn.length >= 20 ? { paintEn: paintEn.slice(0, 1200) } : {}),
    ...(seeDe ? { seeDe: seeDe.slice(0, 300) } : {}),
    ...(whyDe ? { whyDe: whyDe.slice(0, 300) } : {}),
    ...(Array.isArray(obj.vorlagen) ? { refs: cleanRefs(obj.vorlagen, options) } : {}),
    noteDe: note.trim().slice(0, 400),
    regieOk: true,
    regieDe: '',
  }
}

export function briefFixQuestion(brief: PictureBrief, note: string, context: string): string {
  return [
    context,
    '',
    'Dieses Bild:',
    briefListForRegie([brief]).replace(/^Nr 1 · /, ''),
    '',
    `Hinweis des Menschen: ${note.trim()}`,
  ].join('\n')
}

/** Blickwinkel aus dem Drehbuch. Gemalte bleiben, wenn ihre Zeile noch dabei ist. */
export function viewsFromBriefs(briefs: PictureBrief[]): StageViewShot[] {
  return briefs
    .filter((brief) => brief.kind === 'blick' && brief.lineId && brief.art)
    .map((brief) => ({
      id: brief.id,
      lineId: brief.lineId as string,
      art: brief.art as ViewArt,
      people: brief.people,
      label: brief.seeDe.slice(0, 80) || brief.id,
      camera: brief.paintEn,
    }))
}

/** Ein Blickwinkel nach neuem Auftrag: Bild bleibt, bis du es neu malst. */
export function viewWithBrief(view: StageViewShot, brief: PictureBrief): StageViewShot {
  return { ...view, people: brief.people, label: brief.seeDe.slice(0, 80) || view.label, camera: brief.paintEn }
}

export function briefsNeedLook(briefs: PictureBrief[]): number {
  return briefs.filter((brief) => brief.regieOk === false).length
}
