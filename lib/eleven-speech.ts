import { elevenLabsConfigured } from './sound-library.js'
import { wordStartsFromAlignment } from '../shared/word-glow.js'
import {
  elevenLanguageCode,
  elevenModelsFor,
  pickLibraryVoices,
  voiceFromTable,
  voiceHasDariAccent,
  type ElevenNativeVoice,
  type ElevenVoiceTable,
  type LibraryVoiceRow,
} from '../shared/eleven-voices.js'

export function elevenSpeechReady(): boolean {
  return elevenLabsConfigured()
}

const memory = new Map<string, ElevenVoiceTable>()

async function readStoredTable(language: string): Promise<ElevenVoiceTable | null> {
  try {
    const { adminDb } = await import('./firebase-admin.js')
    const snap = await adminDb().collection('elevenVoiceTables').doc(language).get()
    if (!snap.exists) return null
    const data = snap.data() as ElevenVoiceTable | undefined
    if (!data?.male?.length && !data?.female?.length) return null
    return {
      male: data.male ?? [],
      female: data.female ?? [],
      dariAccent: Boolean(data.dariAccent),
    }
  } catch {
    return null
  }
}

async function writeStoredTable(language: string, table: ElevenVoiceTable): Promise<void> {
  try {
    const { adminDb } = await import('./firebase-admin.js')
    await adminDb().collection('elevenVoiceTables').doc(language).set(table)
  } catch {
    /* Die Tabelle im Speicher reicht für diesen Lauf. */
  }
}

async function searchLibrary(language: string): Promise<LibraryVoiceRow[]> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) return []
  const rows: LibraryVoiceRow[] = []
  for (const gender of ['female', 'male']) {
    const url = new URL('https://api.elevenlabs.io/v1/shared-voices')
    url.searchParams.set('language', language)
    url.searchParams.set('gender', gender)
    url.searchParams.set('page_size', '30')
    url.searchParams.set('sort', 'usage_character_count_1y')
    const res = await fetch(url, { headers: { 'xi-api-key': key } })
    if (!res.ok) continue
    const data = (await res.json()) as { voices?: LibraryVoiceRow[] }
    rows.push(...(data.voices ?? []))
  }
  return rows
}

/** Zwei Frauen und zwei Männer dieser Sprache. Einmal gesucht, dann gespeichert. */
export async function elevenVoiceTable(languageCode: string): Promise<ElevenVoiceTable> {
  const language = elevenLanguageCode(languageCode)
  const cached = memory.get(language)
  if (cached) return cached
  const stored = await readStoredTable(language)
  if (stored && (stored.male.length || stored.female.length)) {
    memory.set(language, stored)
    return stored
  }
  const table = pickLibraryVoices(await searchLibrary(language))
  table.dariAccent = [...table.male, ...table.female].some((voice) => voiceHasDariAccent(voice))
  if (table.male.length || table.female.length) {
    memory.set(language, table)
    await writeStoredTable(language, table)
  }
  return table
}

export async function elevenNativeVoice(
  languageCode: string,
  gender: 'male' | 'female',
  speakerIndex: number,
): Promise<ElevenNativeVoice | null> {
  return voiceFromTable(await elevenVoiceTable(languageCode), gender, speakerIndex)
}

/** Zielsprache mit Zeitstempel. Persisch nur mit eleven_v3, nie mit dem älteren Modell. */
export async function elevenSpeakWithTimes(
  text: string,
  direction: string,
  voiceId: string,
  languageCode: string,
): Promise<{ audioBase64: string; wordTimes: number[]; model: string }> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) throw new Error('Der Schlüssel für die Stimmen fehlt.')
  const models = elevenModelsFor(languageCode)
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
        language_code: elevenLanguageCode(languageCode),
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
      model,
    }
  }
  throw new Error(last)
}
