/**
 * Welches Gemini-Bildmodell wir nehmen.
 * Die Gemini-App nutzt oft schon «Nano Banana 2» (gemini-3.1-flash-image) —
 * das hält Personen über Posen gleich und kann transparent freistellen.
 * Älteres gemini-2.5-flash-image bleibt Notnagel, falls 3.1 am Key fehlt.
 */

const LEGACY_DEFAULTS = new Set([
  'gemini-2.5-flash-image',
  'gemini-2.5-flash-preview-image',
  'gemini-2.5-flash-image-preview',
])

export const GEMINI_IMAGE_PREFERRED = 'gemini-3.1-flash-image'
export const GEMINI_IMAGE_FALLBACK = 'gemini-2.5-flash-image'

function cleanModelId(raw: string): string {
  return raw
    .replace(/^models\//, '')
    .replace('gemini-2.5-flash-preview-image', 'gemini-2.5-flash-image')
    .trim()
}

export function geminiImageModelCandidates(): string[] {
  const env = process.env.GEMINI_IMAGE_MODEL
    ? cleanModelId(process.env.GEMINI_IMAGE_MODEL)
    : ''
  const out: string[] = []
  if (env && !LEGACY_DEFAULTS.has(env)) out.push(env)
  out.push(GEMINI_IMAGE_PREFERRED, GEMINI_IMAGE_FALLBACK)
  return [...new Set(out.filter(Boolean))]
}

export function isGeminiImageUnavailable(message: string): boolean {
  if (/\b402\b|payment required|billing/i.test(message)) return false
  if (/\b429\b|quota|resource_exhausted|resource exhausted/i.test(message)) return false
  return /not found|NOT_FOUND|UNKNOWN_MODEL|is not found for/i.test(message)
}

/**
 * «Nano Banana 2 Lite»: etwa ein Viertel des Preises von Nano Banana 2 in 4K, nur 1K.
 * Für Mimik und Lebendig: sie entstehen aus einem fertigen Bild, das gute Modell malt nur Ort und Grundbild.
 */
export const GEMINI_IMAGE_LITE = 'gemini-3.1-flash-lite-image'

export function geminiLiteImageModelCandidates(): string[] {
  const env = process.env.GEMINI_IMAGE_MODEL_LITE ? cleanModelId(process.env.GEMINI_IMAGE_MODEL_LITE) : ''
  return [...new Set([env || GEMINI_IMAGE_LITE, ...geminiImageModelCandidates()].filter(Boolean))]
}
