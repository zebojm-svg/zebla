/**
 * Sprachfassungen eines Films: dieselben Bilder, mehrere Sprachen.
 *
 * Zwei Achsen:
 * - Zielsprache (die Sprache, die man lernt): Text, Ton und Hörprobe je Zeile.
 * - Eigene Sprache (die Sprache, die man kann): Untertitel je Zeile.
 * Birkenbihl hängt am Paar: Zielsprache Wort für Wort in der eigenen Sprache.
 *
 * Die Hauptfassung bleibt im Film selbst (targetLanguage, sourceLanguage, die Felder der Zeile).
 * Weitere Fassungen liegen in eigenen Einträgen neben dem Film, damit der Film klein bleibt.
 * Der deutsche Text (nativeText) bleibt die Vorlage: Jede Fassung merkt sich, zu welchem Text sie gemacht wurde.
 */
import { lineStoryText } from './film-dialog-native.js'
import { storyTextHash } from './film-story-stamp.js'
import { inferDialogLineKind, type BirkenbihlWord, type Dialog, type DialogLine } from './types.js'

/** Zeilenfelder, die zum Ton einer Zielsprache gehören. */
export const FASSUNG_AUDIO_FIELDS = [
  'audioUrl',
  'audioVoice',
  'audioDurationSec',
  'audioPace',
  'wordTimes',
  'chorusAudio',
  'audioCheck',
  'audioRegenPass',
  'audioRegenAt',
] as const

type AudioField = (typeof FASSUNG_AUDIO_FIELDS)[number]

export type FassungLine = Partial<Pick<DialogLine, AudioField>> & {
  /** Stempel der Vorlage (deutscher Text), zu der diese Zeile gemacht wurde. */
  stamp: string
  /** Text in der Zielsprache. Fehlt er, gilt die Hauptfassung (nur Birkenbihl für eine weitere eigene Sprache). */
  text?: string
  /** Birkenbihl je eigene Sprache. */
  birkenbihl?: Record<string, BirkenbihlWord[]>
}

/** Eine Zielsprache eines Films. Für die Hauptsprache selbst nur Birkenbihl in weiteren eigenen Sprachen. */
export type DialogFassung = {
  dialogId: string
  target: string
  lines: Record<string, FassungLine>
  updatedAt?: number
}

export type EigeneLine = { stamp: string; text: string }

/** Eine weitere eigene Sprache eines Films: Untertitel und Titel. */
export type DialogEigeneSprache = {
  dialogId: string
  source: string
  title?: string
  lines: Record<string, EigeneLine>
  updatedAt?: number
}

export function sameLang(a: string | undefined, b: string | undefined): boolean {
  return (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase()
}

export function fassungDocId(dialogId: string, target: string): string {
  return `${dialogId}__z_${target.trim().toLowerCase()}`
}

export function eigeneDocId(dialogId: string, source: string): string {
  return `${dialogId}__e_${source.trim().toLowerCase()}`
}

/** Stempel der Vorlage einer Zeile. Ändert sich der deutsche Text, ist die Fassung veraltet. */
export function fassungLineStamp(line: Pick<DialogLine, 'text' | 'nativeText' | 'kind' | 'speaker' | 'cueImage'>): string {
  return storyTextHash(`${line.speaker ?? ''}|${lineStoryText(line)}`)
}

/** Stumme Handlung: hat weder Text noch Ton in einer Zielsprache. */
function isAction(line: DialogLine): boolean {
  return inferDialogLineKind(line) === 'action'
}

/** Alle Zielsprachen des Films, Hauptfassung zuerst. */
export function filmTargets(dialog: Pick<Dialog, 'targetLanguage' | 'fassungen'>): string[] {
  const out = [dialog.targetLanguage]
  for (const code of dialog.fassungen ?? []) if (!out.some((x) => sameLang(x, code))) out.push(code)
  return out.filter(Boolean)
}

/** Alle eigenen Sprachen des Films, Hauptsprache zuerst. */
export function filmSources(dialog: Pick<Dialog, 'sourceLanguage' | 'eigeneSprachen'>): string[] {
  const out = [dialog.sourceLanguage]
  for (const code of dialog.eigeneSprachen ?? []) if (!out.some((x) => sameLang(x, code))) out.push(code)
  return out.filter(Boolean)
}

export type FilmView = {
  target: string
  source: string
  /** Fassung der Zielsprache (bei der Hauptsprache: nur für Birkenbihl in einer weiteren eigenen Sprache). */
  fassung?: DialogFassung | null
  /** Untertitel der eigenen Sprache, wenn sie nicht die Hauptsprache ist. */
  eigene?: DialogEigeneSprache | null
}

/**
 * Der Film, wie er in einer Sprache aussieht: eine Kopie, in der Text, Ton, Birkenbihl
 * und Untertitel aus der gewählten Fassung stehen. Bilder und alles andere bleiben.
 * Was in der Fassung fehlt, ist leer (nicht die Hauptfassung), damit nichts in der falschen Sprache läuft.
 */
export function viewFilmIn<T extends Dialog>(dialog: T, view: FilmView): T {
  const mainTarget = sameLang(view.target, dialog.targetLanguage)
  const mainSource = sameLang(view.source, dialog.sourceLanguage)
  const fassung = view.fassung && sameLang(view.fassung.target, view.target) ? view.fassung : null
  const eigene = view.eigene && sameLang(view.eigene.source, view.source) ? view.eigene : null
  if (mainTarget && mainSource) return dialog

  const sections = dialog.sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => {
      const next: DialogLine = { ...line }
      const layer = fassung?.lines[line.id]
      if (!mainTarget && !isAction(line)) {
        next.text = layer?.text ?? ''
        for (const field of FASSUNG_AUDIO_FIELDS) {
          const value = layer?.[field]
          if (value === undefined) delete next[field]
          else (next as unknown as Record<string, unknown>)[field] = value
        }
      }
      const words = layer?.birkenbihl?.[view.source]
      if (words?.length) next.birkenbihl = words
      else delete next.birkenbihl
      if (!mainSource) next.nativeText = eigene?.lines[line.id]?.text ?? ''
      return next
    }),
  }))

  return {
    ...dialog,
    title: !mainSource && eigene?.title ? eigene.title : dialog.title,
    targetLanguage: view.target,
    sourceLanguage: view.source,
    sections,
  }
}

/**
 * Was in einer Sprachansicht gemacht wurde (Übersetzung, Ton, Birkenbihl), zurück in die Fassung.
 * master = der Film selbst, für den Stempel. Bei der Hauptsprache werden nur Birkenbihl-Wörter
 * einer weiteren eigenen Sprache gespeichert, Text und Ton bleiben im Film.
 */
export function fassungFromView(
  master: Pick<Dialog, 'id' | 'sections' | 'targetLanguage' | 'sourceLanguage'>,
  view: Pick<Dialog, 'sections'>,
  prev: DialogFassung | null | undefined,
  target: string,
  source: string,
  /** Zeilen, die in diesem Lauf neu gemacht wurden: Sie bekommen den Stempel des heutigen Textes. */
  touched?: ReadonlySet<string>,
): DialogFassung {
  const mainTarget = sameLang(target, master.targetLanguage)
  const mainSource = sameLang(source, master.sourceLanguage)
  const viewLines = new Map<string, DialogLine>()
  for (const section of view.sections) for (const line of section.lines) viewLines.set(line.id, line)

  const lines: Record<string, FassungLine> = {}
  for (const section of master.sections) {
    for (const line of section.lines) {
      const seen = viewLines.get(line.id)
      const old = prev?.lines[line.id]
      const fresh = !old?.stamp || !touched || touched.has(line.id)
      const entry: FassungLine = { stamp: fresh ? fassungLineStamp(line) : old.stamp }
      if (!mainTarget && !isAction(line)) {
        const text = (seen?.text ?? old?.text ?? '').trim()
        if (text) entry.text = text
        for (const field of FASSUNG_AUDIO_FIELDS) {
          const value = seen ? seen[field] : old?.[field]
          if (value !== undefined) (entry as unknown as Record<string, unknown>)[field] = value
        }
      }
      const birk = { ...(old?.birkenbihl ?? {}) }
      if (!(mainTarget && mainSource) && seen?.birkenbihl?.length) birk[source] = seen.birkenbihl
      if (Object.keys(birk).length) entry.birkenbihl = birk
      if (entry.text || entry.birkenbihl || FASSUNG_AUDIO_FIELDS.some((f) => entry[f] !== undefined)) lines[line.id] = entry
    }
  }
  return { dialogId: master.id, target, lines, updatedAt: Date.now() }
}

/** Untertitel einer weiteren eigenen Sprache aus einer Sprachansicht zurück in den eigenen Eintrag. */
export function eigeneFromView(
  master: Pick<Dialog, 'id' | 'sections'>,
  view: Pick<Dialog, 'sections' | 'title'>,
  prev: DialogEigeneSprache | null | undefined,
  source: string,
  touched?: ReadonlySet<string>,
): DialogEigeneSprache {
  const viewLines = new Map<string, DialogLine>()
  for (const section of view.sections) for (const line of section.lines) viewLines.set(line.id, line)
  const lines: Record<string, EigeneLine> = {}
  for (const section of master.sections) {
    for (const line of section.lines) {
      const text = (viewLines.get(line.id)?.nativeText ?? prev?.lines[line.id]?.text ?? '').trim()
      if (!text) continue
      const old = prev?.lines[line.id]
      const fresh = !old?.stamp || !touched || touched.has(line.id)
      lines[line.id] = { text, stamp: fresh ? fassungLineStamp(line) : old.stamp }
    }
  }
  const title = (view.title ?? '').trim() || prev?.title
  return { dialogId: master.id, source, ...(title ? { title } : {}), lines, updatedAt: Date.now() }
}

export type FassungStand = {
  target: string
  source: string
  /** Zeilen, die in der Zielsprache gesprochen werden. */
  lines: number
  /** davon mit Text in der Zielsprache */
  text: number
  /** davon mit Ton */
  audio: number
  /** davon mit Birkenbihl in der eigenen Sprache */
  birkenbihl: number
  /** davon mit Untertitel in der eigenen Sprache */
  untertitel: number
  /** Zeilen, deren deutscher Text sich seit der Fassung geändert hat */
  veraltet: string[]
}

/** Wie weit eine Sprachfassung ist. Für die Hauptfassung zählt der Film selbst. */
export function fassungStand(dialog: Dialog, view: FilmView): FassungStand {
  const shown = viewFilmIn(dialog, view)
  const mainTarget = sameLang(view.target, dialog.targetLanguage)
  const mainSource = sameLang(view.source, dialog.sourceLanguage)
  const stand: FassungStand = { target: view.target, source: view.source, lines: 0, text: 0, audio: 0, birkenbihl: 0, untertitel: 0, veraltet: [] }
  const masterById = new Map<string, DialogLine>()
  for (const section of dialog.sections) for (const line of section.lines) masterById.set(line.id, line)
  for (const section of shown.sections) {
    for (const line of section.lines) {
      if (isAction(line)) continue
      stand.lines += 1
      if (line.text?.trim()) stand.text += 1
      if (line.audioUrl) stand.audio += 1
      if (line.birkenbihl?.length) stand.birkenbihl += 1
      if (line.nativeText?.trim()) stand.untertitel += 1
      const master = masterById.get(line.id)
      if (!master) continue
      const stamp = fassungLineStamp(master)
      const layer = view.fassung?.lines[line.id]
      const sub = view.eigene?.lines[line.id]
      const old = (!mainTarget && layer?.text && layer.stamp !== stamp) || (!mainSource && sub && sub.stamp !== stamp)
      if (old) stand.veraltet.push(line.id)
    }
  }
  return stand
}

/** Sprachprüfung (Abnahme einer weiteren Zielsprache): ein Befund je Zeile. */
export type SprachBefund = {
  lineId: string
  /** Nummer der Zeile wie im Film (nur gesprochene Zeilen gezählt) */
  nr: number
  speaker: string
  native: string
  text: string
  art: 'uebersetzung' | 'ton'
  problem: string
  /** Bessere Zeile in der Zielsprache, wenn die KI eine weiss */
  vorschlag?: string
}

export type SprachPruefung = {
  target: string
  at: number
  /** So viele Zeilen hat die KI gelesen */
  geprueft: number
  befunde: SprachBefund[]
}
