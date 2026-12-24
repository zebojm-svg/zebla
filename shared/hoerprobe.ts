/**
 * Hörprobe: Eine KI hört jede Aufnahme an, schreibt auf, was sie hört, und erkennt die Sprache.
 * So fällt falsche Aussprache auch in Sprachen auf, die die Lehrperson selbst nicht kann.
 */

export type AudioCheck = {
  /** Zeitpunkt der Prüfung, in Millisekunden. */
  at: number
  /** Klingt wie die Zeile, in der richtigen Sprache. */
  ok: boolean
  /** Was die KI gehört hat. */
  heard: string
  /** Erkannte Sprache (ISO-Code, z. B. «fr»). */
  lang: string
  /** Was nicht stimmt, auf Deutsch. */
  problem?: string
  /** Die Zeile wurde nach einer ersten schlechten Probe schon einmal neu gesprochen. */
  retried?: boolean
}

/** Eine Hörprobe kostet weniger als einen Rappen (Gemini Flash mit kurzem Ton). */
export const HOERPROBE_RAPPEN = 0.2

/** Wie viele Zeilen ein Aufruf der Hörprobe für bestehende Aufnahmen prüft. */
export const HOERPROBE_BATCH = 6

const ALIASES: Record<string, string> = { prs: 'fa', per: 'fa', fas: 'fa', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', eng: 'en', rus: 'ru', kor: 'ko', ara: 'ar', tur: 'tr', ukr: 'uk', spa: 'es', ita: 'it', por: 'pt' }

/** Grundsprache aus einem Code: «fr-FR» → «fr», «fa-AF» → «fa». */
export function baseLang(code: string | undefined): string {
  const raw = (code ?? '').trim().toLowerCase().split(/[-_]/)[0] ?? ''
  return ALIASES[raw] ?? raw
}

export function langMatches(heard: string | undefined, target: string | undefined): boolean {
  const a = baseLang(heard)
  const b = baseLang(target)
  if (!a || !b) return true
  return a === b
}

/** Die Zeile braucht eine Hörprobe: Ton da, aber noch nie oder vor der letzten Aufnahme geprüft. */
export function needsAudioCheck(line: { audioUrl?: string; audioRegenAt?: number; audioCheck?: AudioCheck }): boolean {
  if (!line.audioUrl) return false
  const check = line.audioCheck
  if (!check) return true
  return Boolean(line.audioRegenAt && check.at < line.audioRegenAt)
}
