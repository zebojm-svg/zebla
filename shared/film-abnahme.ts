/**
 * Regie-Abnahme: Die Regie schaut den fertigen Film an wie ein Zuschauer mit Drehbuch.
 * Sie liest Text und Übersetzung, schaut jedes Bild mit den Zeilen an, zu denen es läuft,
 * und misst das Tempo. Jeder Befund hat «Erledigen» oder «Passt so».
 */
import { PRICE_RAPPEN } from './price-table.js'
import type { RegieFixTarget } from './film-regie-fix.js'

export type AbnahmeKind = 'sprache' | 'bild' | 'drehbuch' | 'ton'

export type AbnahmeFinding = {
  id: string
  kind: AbnahmeKind
  /** Wichtig: stört beim Lernen oder Verstehen. Sonst eine Kleinigkeit. */
  important: boolean
  scene: string
  /** Zeilennummern im Film (ab 1) und ihre ids. */
  lineNos: number[]
  lineIds: string[]
  problem: string
  /** Nur bei Sprache: der korrigierte Satz in der Zielsprache, genau eine Zeile. */
  fix?: string
  /** Nur bei Sprache: der Satz, wie er jetzt dasteht. */
  before?: string
  /** Nur bei Bildern: welches Bild, und wo die Regie es ändern kann. */
  pictureUrl?: string
  target?: RegieFixTarget
}

export type AbnahmeReport = {
  summary: string
  findings: AbnahmeFinding[]
  pictures: number
  lines: number
  /** Gemessenes Tempo: Zeichen pro Sekunde (Median), 0 wenn kein Ton. */
  charsPerSec: number
  costRappen: number
}

/** Zwei Durchgänge mit dem starken Modell (Text, Bilder) plus ein kleiner Betrag pro Bild. */
export function abnahmeRappen(pictures: number): number {
  return PRICE_RAPPEN.textPro * 2 + Math.ceil(Math.max(0, pictures) * PRICE_RAPPEN.regieVision)
}

/** Ab diesem Tempo (Zeichen pro Sekunde, Median) ist es für A1–A2 eher schnell. */
export const ABNAHME_FAST_CPS = 16
