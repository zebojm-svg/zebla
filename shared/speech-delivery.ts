import { PRICE_RAPPEN } from './price-table.js'

/**
 * Wie eine Zeile gesprochen wird. Die Sprech-Regie (KI) legt das im Zusammenhang fest;
 * daraus werden die Stimmeinstellungen von ElevenLabs.
 */
export type SpeechDelivery = {
  /** Kurz und deutsch, so wie man es liest: «murmelt beiläufig». */
  how: string
  /** 0.25 lebhaft … 0.9 ruhig und gleichmässig. */
  stability: number
  /** 0 neutral … 0.6 sehr ausdrucksstark. */
  style: number
  /** 0.8 langsam … 1.1 etwas schneller. */
  speed: number
  /**
   * Kurzer Erzählsatz in der Zielsprache, wie er im Roman nach der Zeile stünde («dit-elle, très surprise»).
   * Geht an ElevenLabs als Zusammenhang danach, wird nicht gesprochen, prägt aber den Ton.
   */
  cue?: string
}

/** So sprach Zebla bisher jede Zeile. */
export const NEUTRAL_DELIVERY: Omit<SpeechDelivery, 'how'> = { stability: 0.4, style: 0, speed: 1 }

/** Gedanken ohne Sprech-Regie: leise vor sich hin, nicht dramatisch. */
export const THOUGHT_DELIVERY: SpeechDelivery = { how: 'leise vor sich hin', stability: 0.7, style: 0, speed: 0.97 }

/** Eine Überlegung der Sprech-Regie für die ganze Folge. */
export const SPEECH_REGIE_RAPPEN = PRICE_RAPPEN.textPro

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(n)) return fallback
  return Math.round(Math.min(max, Math.max(min, n)) * 100) / 100
}

export function cleanDelivery(raw: unknown): SpeechDelivery | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const how = typeof item.how === 'string' ? item.how.trim().slice(0, 80) : ''
  if (!how) return null
  const cue = typeof item.cue === 'string' ? item.cue.trim().replace(/\s+/g, ' ').slice(0, 100) : ''
  return {
    how,
    stability: clamp(item.stability, 0.2, 0.9, NEUTRAL_DELIVERY.stability),
    style: clamp(item.style, 0, 0.8, NEUTRAL_DELIVERY.style),
    speed: clamp(item.speed, 0.8, 1.1, NEUTRAL_DELIVERY.speed),
    ...(cue ? { cue } : {}),
  }
}

export function sameDelivery(a: SpeechDelivery | null | undefined, b: SpeechDelivery | null | undefined): boolean {
  if (!a || !b) return !a && !b
  return (
    Math.abs(a.stability - b.stability) < 0.05 &&
    Math.abs(a.style - b.style) < 0.05 &&
    Math.abs(a.speed - b.speed) < 0.03 &&
    (a.cue ?? '') === (b.cue ?? '')
  )
}

/**
 * Lernende brauchen Zeit: Jede Stimme spricht von Anfang an langsam und deutlich.
 * Anfänger (A1–A2, Kinder oder ohne Niveau) am langsamsten. ElevenLabs erlaubt 0.7 bis 1.2.
 * Solche Aufnahmen tragen audioVoice.slow: Der Film spielt sie dann nicht noch stärker gebremst ab.
 */
export function learnerPace(level?: string | null): number {
  const lv = (level ?? '').trim().toUpperCase()
  if (!lv || lv.startsWith('A') || lv === 'KINDER') return 0.8
  if (lv.startsWith('B1')) return 0.85
  return 0.9
}

/** Einstellungen für ElevenLabs. */
export function deliveryVoiceSettings(line: { speechDelivery?: SpeechDelivery | null; thought?: boolean; pace?: number }): {
  stability: number
  similarity_boost: number
  style: number
  speed: number
  use_speaker_boost: boolean
} {
  const chosen = cleanDelivery(line.speechDelivery) ?? (line.thought ? THOUGHT_DELIVERY : null)
  const base = chosen ?? { ...NEUTRAL_DELIVERY, how: '' }
  return {
    stability: base.stability,
    similarity_boost: 0.75,
    style: base.style,
    speed: Math.round(Math.max(0.7, Math.min(1.2, base.speed * (line.pace ?? 1))) * 100) / 100,
    use_speaker_boost: true,
  }
}

export type SpeechRegieItem = {
  lineId: string
  speaker: string
  text: string
  thought: boolean
  delivery: SpeechDelivery
  /** Klingt anders als die jetzige Aufnahme: wird neu gesprochen. */
  changed: boolean
}

export type SpeechRegiePlan = { summary: string; items: SpeechRegieItem[]; planRappen: number }
