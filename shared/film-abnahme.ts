/**
 * Regie-Abnahme: Die Regie schaut den fertigen Film an wie ein Zuschauer mit Drehbuch.
 * Sie liest Text und Übersetzung, schaut jedes Bild mit den Zeilen an, zu denen es läuft,
 * und misst das Tempo. Jeder Befund hat «Erledigen» oder «Passt so».
 */
import { PRICE_RAPPEN } from './price-table.js'
import type { RegieFixStep, RegieFixTarget } from './film-regie-fix.js'

export type AbnahmeKind = 'sprache' | 'bild' | 'drehbuch' | 'ton'

/** Eine Drehbuchzeile neu: Geschichte (Ausgangssprache) und Zielsprache. */
export type AbnahmeLineFix = {
  lineId: string
  n: number
  speaker: string
  beforeStory: string
  beforeTarget: string
  story: string
  target: string
}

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
  /** Nur bei Bildern: was die Regie gleich malen würde. «Erledigen» führt das aus, ohne nochmals zu fragen. */
  step?: RegieFixStep
  /** Der Vorschlag in einem Satz, für die Person. */
  plan?: string
  /** Nur bei Drehbuch: betrifft nur diese Folge oder die ganze Serie. */
  scope?: 'folge' | 'serie'
  /** Nur bei Drehbuch: so würde die Regie die Zeilen ändern. */
  lineFixes?: AbnahmeLineFix[]
  /** Nur bei Drehbuch und «serie»: was in die Serienbibel soll. */
  bibleNote?: string
  /** Nur bei Ton: die Hörprobe hat die Aufnahme nicht erkannt. «Neu sprechen» spricht die Zeile neu. */
  respeak?: boolean
}

/** Antwort der Regie auf eine Rückmeldung zu einem Befund. */
export type AbnahmeReply = {
  antwort: string
  /** Sprache: neuer Vorschlag für den Satz. */
  fix?: string
  /** Die Regie gibt der Person recht: nichts zu tun. */
  passt?: boolean
}

/** Rückmeldung zu Sprache, Drehbuch oder Ton: ein kurzer Durchgang mit dem schnellen Modell. */
export const ABNAHME_REPLY_RAPPEN = PRICE_RAPPEN.textFlash

export type AbnahmeReport = {
  summary: string
  findings: AbnahmeFinding[]
  pictures: number
  lines: number
  /** Gemessenes Tempo: Zeichen pro Sekunde (Median), 0 wenn kein Ton. */
  charsPerSec: number
  costRappen: number
  /** Die Folge liegt in einer Serie: gegen deren Bibel und die anderen Folgen geprüft. */
  series?: { folderId: string; name: string; hasBible: boolean; otherEpisodes: number }
}

/** Zwei Durchgänge mit dem starken Modell (Text, Bilder) plus ein kleiner Betrag pro Bild. */
export function abnahmeRappen(pictures: number): number {
  return PRICE_RAPPEN.textPro * 2 + Math.ceil(Math.max(0, pictures) * PRICE_RAPPEN.regieVision)
}

/** Ab diesem Tempo (Zeichen pro Sekunde, Median) ist es für A1–A2 eher schnell. */
export const ABNAHME_FAST_CPS = 16
