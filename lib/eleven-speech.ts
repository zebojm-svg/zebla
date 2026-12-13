import { elevenLabsConfigured } from './sound-library.js'
import { wordStartsFromAlignment } from '../shared/word-glow.js'

const FEMALE = ['21m00Tcm4TlvDq8ikWAM', 'EXAVITQu4vr4xnSDxMaL', 'MF3mGyEYCl7XYWbV9V6O']
const MALE = ['pNInz6obpgDQGcFmaJgB', 'ErXwobaYiN019PkySvjV', 'TxGEqnHWrfWFTfGW9XjX']

/** Dieselbe Person behält dieselbe ElevenLabs-Stimme. */
export function elevenVoiceId(gender: 'male' | 'female', speakerIndex: number): string {
  const list = gender === 'male' ? MALE : FEMALE
  const index = ((speakerIndex % list.length) + list.length) % list.length
  return list[index]!
}

export function elevenSpeechReady(): boolean {
  return elevenLabsConfigured()
}

/** Zielsprache mit Zeitstempel pro Zeichen. Zuerst das neuere Modell, sonst das mehrsprachige. */
export async function elevenSpeakWithTimes(
  text: string,
  direction: string,
  voiceId: string,
): Promise<{ audioBase64: string; wordTimes: number[] }> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) throw new Error('Der Schlüssel für die Stimmen fehlt.')
  const models = ['eleven_v3', 'eleven_multilingual_v2']
  let last = 'Die Stimme ist fehlgeschlagen.'
  for (const model of models) {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps`, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        text,
        model_id: model,
        previous_text: direction,
        voice_settings: { stability: 0.4, similarity_boost: 0.75 },
      }),
    })
    const data = (await res.json()) as {
      audio_base64?: string
      alignment?: { characters?: string[]; character_start_times_seconds?: number[] }
      detail?: { message?: string } | string
    }
    if (!res.ok || !data.audio_base64) {
      const detail = typeof data.detail === 'string' ? data.detail : data.detail?.message
      last = detail || `ElevenLabs ${res.status}`
      continue
    }
    const characters = data.alignment?.characters ?? []
    const starts = data.alignment?.character_start_times_seconds ?? []
    return {
      audioBase64: data.audio_base64,
      wordTimes: wordStartsFromAlignment(text, characters, starts),
    }
  }
  throw new Error(last)
}
