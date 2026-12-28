/**
 * Eine Preistabelle für alle Knöpfe und (i).
 * Anzahl × Preis, immer «ca.», in Rappen oder Franken.
 */

export const PRICE_RAPPEN = {
  /** Gutes Bildmodell, 4K — Grundbild, Ort, Figurenkarte, Mund im weiten Bild. */
  imageGood4k: 15,
  /** Gutes Bildmodell, 2K — neuer Blickwinkel. */
  imageGood2k: 12,
  /** Gutes Bildmodell, 1K. */
  imageGood1k: 4,
  /** Lite 1K — Mimik und Lebendig-Gesichter. */
  imageLite1k: 3.4,
  /** Mund im Bild beider, 4K. */
  mouth4k: 15,
  /** Ein Text-Aufruf Flash. */
  textFlash: 2,
  /** Ein Text-Aufruf Pro (Kamera, Aufsicht-Regie). */
  textPro: 14,
  /** Stimme Google, eine Zeile bzw. eine Chor-Stimme. */
  voiceGoogle: 0.2,
  /** Stimme ElevenLabs, eine Zeile bzw. eine Chor-Stimme. */
  voiceEleven: 2,
  /** Eigene Musik für eine Szene (Lyria, 30 s, etwa 4 Cent). */
  musicOwn: 3.5,
  /** Musik aus der Bibliothek — der Film kostet nichts extra. */
  music: 0,
  /** Kurzer Blick der Regie auf ein fertiges Bild. */
  regieVision: 0.5,
  /** Leo prüft einen Malauftrag mit seinen Vorlagen, bevor gemalt wird. */
  paintReview: 1,
  /** Nur Stimmen anschauen, ohne volle Regie. */
  voiceLook: 5,
  /** Personen und Dinge im Grundbild finden. */
  peopleLook: 1,
  /** Eigenes Bild hochladen. */
  upload: 0,
} as const

export type PriceKey = keyof typeof PRICE_RAPPEN

export function timesPrice(count: number, key: PriceKey): number {
  const n = Math.max(0, Number(count) || 0)
  return Math.round(n * PRICE_RAPPEN[key] * 10) / 10
}

export function addRappen(...parts: number[]): number {
  return Math.round(parts.reduce((n, x) => n + (Number(x) || 0), 0) * 10) / 10
}

/** Deutsch für Prüfskript und Fallback. Die Oberfläche nimmt i18n. */
export function formatRappenDe(rappen: number): string {
  const n = Math.round((Number(rappen) || 0) * 10) / 10
  if (n >= 100) {
    const fr = (Math.round(n) / 100).toFixed(2).replace('.', ',')
    return `ca. ${fr} Fr.`
  }
  const shown = Number.isInteger(n) ? String(n) : String(n).replace('.', ',')
  return `ca. ${shown} Rp.`
}
