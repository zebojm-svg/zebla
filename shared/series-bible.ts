/**
 * Serienbibel: was über alle Folgen einer Serie gleich bleiben muss.
 * Sie liegt beim Serien-Ordner (dem Ordner, in dem die Folgen liegen) und gilt für alle Folgen.
 * Die Abnahme prüft jede Folge gegen sie; nach einer Folge wird sie nachgeführt.
 */
import { PRICE_RAPPEN } from './price-table.js'

export type SeriesEpisode = { dialogId: string; title: string; current?: boolean }

export type SeriesBible = {
  folderId: string
  /** Name des Serien-Ordners. */
  name: string
  text: string
  updatedAt: string
  /** Die Fassung vor dem letzten Speichern, für «Zurück». */
  previousText?: string
  episodes: SeriesEpisode[]
}

/** Vorschlag der Regie, wie die Bibel nach einer Folge aussehen soll. */
export type SeriesBibleProposal = {
  text: string
  /** Was sich ändert, in kurzen Sätzen. */
  changes: string[]
}

export const SERIES_BIBLE_MAX = 40_000

/** Nachführen liest Bibel und Folge mit dem starken Modell. */
export const SERIES_BIBLE_UPDATE_RAPPEN = PRICE_RAPPEN.textPro

/** Ein Satz aus der Abnahme kommt unten in die Bibel, mit Datum. */
export function appendBibleNote(text: string, note: string, episode: string, date = new Date()): string {
  const clean = note.replace(/\s+/g, ' ').trim()
  if (!clean) return text
  const heading = '## Nachträge aus der Abnahme'
  const day = date.toLocaleDateString('de-CH')
  const line = `- ${clean} (${episode ? `${episode}, ` : ''}${day})`
  const body = text.trimEnd()
  if (body.includes(heading)) return `${body}\n${line}\n`
  return `${body}\n\n${heading}\n\n${line}\n`
}
