/**
 * Farbabgleich nach einer KI-Änderung: Die Bild-KI kippt bei jedem «ändern» etwas ins Violett-Rosa.
 * Über mehrere Änderungen summiert sich das. Hier wird das neue Bild in Helligkeit und Farbton
 * pro Kanal an die Vorlage angeglichen (Mittelwert und Streuung), mit Grenzen, damit Neues im Bild
 * (z. B. eine zusätzliche Person) nichts verfälscht.
 */
import sharp from 'sharp'

type Stats = { mean: number[]; std: number[] }

async function channelStats(image: Buffer): Promise<Stats> {
  const small = await sharp(image).removeAlpha().resize({ width: 320, withoutEnlargement: true }).toBuffer()
  const stats = await sharp(small).stats()
  const rgb = stats.channels.slice(0, 3)
  return { mean: rgb.map((c) => c.mean), std: rgb.map((c) => c.stdev) }
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value))

/** Das geänderte Bild an die Farben der Vorlage angleichen. Bei einem Fehler bleibt das Bild, wie es ist. */
export async function matchColorsTo(edited: Buffer, source: Buffer): Promise<Buffer> {
  try {
    const [want, got] = await Promise.all([channelStats(source), channelStats(edited)])
    const a = [0, 1, 2].map((i) => clamp(got.std[i]! > 1 ? want.std[i]! / got.std[i]! : 1, 0.85, 1.18))
    const b = [0, 1, 2].map((i) => clamp(want.mean[i]! - a[i]! * got.mean[i]!, -45, 45))
    return await sharp(edited).removeAlpha().linear(a, b).png().toBuffer()
  } catch {
    return edited
  }
}

/**
 * Nur den Farbstich angleichen (Rot und Blau gegenüber Grün), Helligkeit und Kontrast bleiben.
 * Für Bilder mit anderem Inhalt als die Vorlage, z. B. Szene mit Personen gegenüber dem leeren Raum.
 */
export async function matchTintTo(image: Buffer, reference: Buffer, strength = 1): Promise<Buffer> {
  try {
    const [want, got] = await Promise.all([channelStats(reference), channelStats(image)])
    const tint = (s: Stats) => [s.mean[0]! - s.mean[1]!, s.mean[2]! - s.mean[1]!]
    const [wr, wb] = tint(want)
    const [gr, gb] = tint(got)
    const dr = clamp((wr! - gr!) * strength, -45, 45)
    const db = clamp((wb! - gb!) * strength, -45, 45)
    // Rot und Blau verschieben, alle Kanäle so ausgleichen, dass die Helligkeit gleich bleibt.
    const keep = -(dr + db) / 3
    return await sharp(image).removeAlpha().linear([1, 1, 1], [dr + keep, keep, db + keep]).png().toBuffer()
  } catch {
    return image
  }
}
