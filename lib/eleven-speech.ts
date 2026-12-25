import { elevenLabsConfigured } from './sound-library.js'
import { wordStartsFromAlignment } from '../shared/word-glow.js'
import { elevenLineTags } from '../shared/eleven-tags.js'
import {
  allVoiceChoices,
  elevenLanguageCode,
  elevenModelsFor,
  findVoiceChoice,
  voiceChoiceId,
  withVoiceChoices,
  pickLibraryVoices,
  voiceForCast,
  voiceHasDariAccent,
  VOICE_TABLE_VERSION,
  type VoiceCast,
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
    if (data.version !== VOICE_TABLE_VERSION) return null
    return {
      male: data.male ?? [],
      female: data.female ?? [],
      dariAccent: Boolean(data.dariAccent),
      version: VOICE_TABLE_VERSION,
      ...(data.extraMale ? { extraMale: data.extraMale } : {}),
      ...(data.extraFemale ? { extraFemale: data.extraFemale } : {}),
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

/** Bis zu sechs Frauen und sechs Männer dieser Sprache. Einmal gesucht, dann gespeichert. */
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
  cast: VoiceCast,
): Promise<ElevenNativeVoice | null> {
  const table = await elevenVoiceTable(languageCode)
  const voice = voiceForCast(table, cast)
  if (!voice || voice.inAccount) return voice
  return ensureInAccount(elevenLanguageCode(languageCode), table, voice)
}

/** Alle Stimmen zum Wählen, mit Hörprobe. Die Bibliothek wird einmal gelesen, dann gespeichert. */
export async function elevenVoiceChoices(languageCode: string): Promise<ElevenNativeVoice[]> {
  const language = elevenLanguageCode(languageCode)
  const table = await elevenVoiceTable(languageCode)
  if (table.extraMale || table.extraFemale) return allVoiceChoices(table)
  const rows = await searchLibrary(language)
  if (!rows.length) return allVoiceChoices(table)
  const current = memory.get(language) ?? table
  const next = withVoiceChoices(current, rows)
  memory.set(language, next)
  await writeStoredTable(language, next)
  return allVoiceChoices(next)
}

/** Die von Hand gewählte Stimme, bereit zum Sprechen. null: nicht mehr in der Liste. */
export async function elevenChosenVoice(
  languageCode: string,
  choiceId: string,
): Promise<ElevenNativeVoice | null> {
  await elevenVoiceChoices(languageCode)
  const language = elevenLanguageCode(languageCode)
  const table = memory.get(language) ?? (await elevenVoiceTable(languageCode))
  const voice = findVoiceChoice(table, choiceId)
  if (!voice || voice.inAccount) return voice
  return ensureInAccount(language, table, voice)
}

/**
 * Eine Stimme aus der Bibliothek spricht über die Schnittstelle erst,
 * wenn sie im eigenen Konto liegt. Einmal holen, dann in der Tabelle merken.
 */
async function ensureInAccount(
  language: string,
  table: ElevenVoiceTable,
  voice: ElevenNativeVoice,
): Promise<ElevenNativeVoice> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) return voice
  const remember = async (id: string): Promise<ElevenNativeVoice> => {
    const next: ElevenNativeVoice = { ...voice, id, libraryId: voiceChoiceId(voice), inAccount: true }
    const swap = (list: ElevenNativeVoice[]) => list.map((item) => (item.id === voice.id ? next : item))
    const current = memory.get(language) ?? table
    const updated: ElevenVoiceTable = {
      ...current,
      male: swap(current.male),
      female: swap(current.female),
      ...(current.extraMale ? { extraMale: swap(current.extraMale) } : {}),
      ...(current.extraFemale ? { extraFemale: swap(current.extraFemale) } : {}),
    }
    memory.set(language, updated)
    await writeStoredTable(language, updated)
    return next
  }
  try {
    const own = await fetch(`https://api.elevenlabs.io/v1/voices/${voice.id}`, { headers: { 'xi-api-key': key } })
    if (own.ok) return remember(voice.id)
    let ownerId = voice.ownerId
    if (!ownerId) {
      const row = (await searchLibrary(language)).find((item) => item.voice_id === voice.id)
      ownerId = row?.public_owner_id?.trim()
    }
    if (!ownerId) {
      console.error(`ElevenLabs: Besitzer der Stimme ${voice.name} (${voice.id}) nicht gefunden.`)
      return voice
    }
    const added = await fetch(`https://api.elevenlabs.io/v1/voices/add/${ownerId}/${voice.id}`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ new_name: `Zebla ${voice.name}`.slice(0, 60) }),
    })
    const data = (await added.json().catch(() => ({}))) as { voice_id?: string; detail?: unknown }
    if (added.status === 401 || added.status === 403) {
      // Dem Schlüssel fehlt voices_write. Die Bibliotheksstimme spricht trotzdem direkt; nicht jedes Mal neu fragen.
      console.warn(`ElevenLabs: Stimme ${voice.name} bleibt in der Bibliothek (${added.status}).`)
      return remember(voice.id)
    }
    if (!added.ok || !data.voice_id) {
      console.error(`ElevenLabs: Stimme ${voice.name} liess sich nicht ins Konto holen (${added.status}).`, data.detail ?? '')
      return voice
    }
    return remember(data.voice_id)
  } catch (err) {
    console.error('ElevenLabs: Stimme ins Konto holen fehlgeschlagen.', err)
    return voice
  }
}

/** Zielsprache mit Zeitstempel. Persisch nur mit eleven_v3, nie mit dem älteren Modell. */
/** «NON.» liest das Modell sonst wie eine Abkürzung oder eine andere Sprache. Die Länge bleibt gleich. */
export function speakableCase(text: string): string {
  return text.replace(/\p{Lu}{2,}/gu, (word) => word[0] + word.slice(1).toLowerCase())
}

export async function elevenSpeakWithTimes(
  text: string,
  direction: string,
  voiceId: string,
  languageCode: string,
  thought = false,
  voiceSettings: { stability: number; similarity_boost: number; style?: number; speed?: number; use_speaker_boost?: boolean } = {
    stability: 0.4,
    similarity_boost: 0.75,
  },
  /** Satz davor in derselben Sprache: hilft bei sehr kurzen Zeilen («Quatorze.»), die Sprache zu erkennen. */
  previousText?: string,
  /** Erzählsatz danach («dit-elle, très surprise»): wird nicht gesprochen, gibt aber den Ton. */
  nextText?: string,
): Promise<{ audioBase64: string; wordTimes: number[]; model: string }> {
  const key = process.env.ELEVENLABS_API_KEY?.trim()
  if (!key) throw new Error('Der Schlüssel für die Stimmen fehlt.')
  const models = elevenModelsFor(languageCode)
  let last = 'Die Stimme ist fehlgeschlagen.'
  for (const model of models) {
    // v3 bekommt die Regie als Zeichen vorne ([whispers] …); das ältere Modell als previous_text.
    const tags = model === 'eleven_v3' ? elevenLineTags(direction, thought) : ''
    const spoken = speakableCase(text)
    const sent = tags ? `${tags} ${spoken}` : spoken
    const before = model !== 'eleven_v3' && previousText?.trim() ? previousText.trim().slice(-300) : ''
    const after = model !== 'eleven_v3' && nextText?.trim() ? nextText.trim().slice(0, 200) : ''
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}/with-timestamps`, {
      method: 'POST',
      headers: {
        'xi-api-key': key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        text: sent,
        model_id: model,
        language_code: elevenLanguageCode(languageCode),
        // Nur der Satz davor in der Zielsprache, keine (deutsche) Regie.
        ...(before ? { previous_text: before } : {}),
        ...(after ? { next_text: after } : {}),
        // Kein previous_text: Die Regie ist deutsch und gehört nicht in den Satzfluss.
        // So getestet: Das ältere Modell klingt ohne sie sauber aus.
        // Sprechweise aus der Sprech-Regie (Ruhe, Ausdruck, Tempo).
        voice_settings: voiceSettings,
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
    let characters = data.alignment?.characters ?? []
    let starts = data.alignment?.character_start_times_seconds ?? []
    // Wortzeiten nur für den Text selbst, nicht für die Zeichen davor.
    if (tags && characters.join('').startsWith(tags)) {
      characters = characters.slice(tags.length)
      starts = starts.slice(tags.length)
    }
    return {
      audioBase64: data.audio_base64,
      wordTimes: wordStartsFromAlignment(spoken, characters, starts),
      model,
    }
  }
  throw new Error(last)
}
