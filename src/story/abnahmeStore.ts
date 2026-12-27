import type { AbnahmeReport } from '../../shared/film-abnahme'

/** Abnahme-Befunde einer Folge, im Browser gespeichert (Seite Abnahme und Daron teilen sie). */
export type AbnahmeStored = { report: AbnahmeReport; done: string[]; at: number }

function storeKey(id: string) {
  return `zebla.abnahme.${id}`
}

export function readAbnahme(id: string): AbnahmeStored | null {
  try {
    const raw = window.localStorage.getItem(storeKey(id))
    return raw ? (JSON.parse(raw) as AbnahmeStored) : null
  } catch {
    return null
  }
}

export function writeAbnahme(id: string, value: AbnahmeStored | null) {
  try {
    if (value) window.localStorage.setItem(storeKey(id), JSON.stringify(value))
    else window.localStorage.removeItem(storeKey(id))
  } catch {
    /* Speicher voll oder gesperrt */
  }
}
