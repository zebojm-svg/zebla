/**
 * Tonhöhe einer Aufnahme: Die Google-Stimme rutscht manchmal in eine andere Lage, dann klingt ein Mann
 * wie eine Frau. Zebla misst die mittlere Grundfrequenz und spricht die Zeile in diesem Fall einmal neu.
 */

/** Höchste Lage, die bei einer Männerstimme noch passt (Hz). Darüber klingt es weiblich. */
export const MALE_MAX_HZ = 185
/** Tiefste Lage, die bei einer Frauenstimme noch passt (Hz). */
export const FEMALE_MIN_HZ = 150

/** Mittlere Grundfrequenz (Median über die stimmhaften Stellen) in Hz, 0 wenn zu wenig Stimme drin ist. */
export function medianPitchHz(samples: Float32Array, sampleRate: number): number {
  const step = Math.max(1, Math.round(sampleRate / 16000))
  const rate = sampleRate / step
  const x = new Float32Array(Math.floor(samples.length / step))
  for (let i = 0; i < x.length; i++) x[i] = samples[i * step]!
  const frame = Math.round(rate * 0.04)
  const hop = Math.round(rate * 0.02)
  const minLag = Math.floor(rate / 400)
  const maxLag = Math.ceil(rate / 70)
  const found: number[] = []
  for (let s = 0; s + frame + maxLag < x.length; s += hop) {
    let energy = 0
    for (let i = 0; i < frame; i++) energy += x[s + i]! * x[s + i]!
    if (energy / frame < 2e-4) continue
    const corr = new Float32Array(maxLag + 2)
    let best = 0
    for (let lag = minLag; lag <= maxLag; lag++) {
      let c = 0
      let a = 0
      let b = 0
      for (let i = 0; i < frame; i++) {
        const p = x[s + i]!
        const q = x[s + i + lag]!
        c += p * q
        a += p * p
        b += q * q
      }
      const r = c / Math.sqrt(a * b + 1e-12)
      corr[lag] = r
      if (r > best) best = r
    }
    // Kleinste Verschiebung mit fast höchster Ähnlichkeit: sonst wird die halbe Tonhöhe gemessen.
    let bestLag = 0
    for (let lag = minLag + 1; lag < maxLag; lag++) {
      if (corr[lag]! >= 0.9 * best && corr[lag]! >= corr[lag - 1]! && corr[lag]! >= corr[lag + 1]!) {
        bestLag = lag
        break
      }
    }
    if (best > 0.6 && bestLag) found.push(rate / bestLag)
  }
  if (found.length < 10) return 0
  found.sort((p, q) => p - q)
  return Math.round(found[found.length >> 1]!)
}

/** Passt die gemessene Lage zum Geschlecht der Figur? Ohne Messung (0) gilt sie als passend. */
export function pitchFitsGender(hz: number, gender: 'male' | 'female' | undefined): boolean {
  if (!hz || !gender) return true
  return gender === 'male' ? hz <= MALE_MAX_HZ : hz >= FEMALE_MIN_HZ
}

/** Wie weit die Lage daneben liegt (0 = passt). Zum Wählen der besseren von zwei Aufnahmen. */
export function pitchMiss(hz: number, gender: 'male' | 'female' | undefined): number {
  if (!hz || !gender) return 0
  return gender === 'male' ? Math.max(0, hz - MALE_MAX_HZ) : Math.max(0, FEMALE_MIN_HZ - hz)
}
