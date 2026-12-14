/**
 * Muttersprachliche Stimmen aus der ElevenLabs-Bibliothek.
 * Sprachen, die das ältere Modell nicht kann, bleiben bei eleven_v3.
 */

export type ElevenNativeVoice = {
  id: string
  name: string
  gender: 'male' | 'female'
  accent: string
  /** Besitzer in der Stimmen-Bibliothek. Nötig, um die Stimme ins eigene Konto zu holen. */
  ownerId?: string
  /** true, sobald die Stimme im eigenen ElevenLabs-Konto liegt. */
  inAccount?: boolean
  /** young, middle_aged oder old, wie die Bibliothek es angibt. */
  age?: string
  /** true, wenn die Stimme zum Erzählen gedacht ist. */
  narrator?: boolean
}

export type ElevenVoiceTable = {
  male: ElevenNativeVoice[]
  female: ElevenNativeVoice[]
  /** true, wenn eine Stimme selbst Dari-Akzent hat. */
  dariAccent: boolean
  /** Fassung der Tabelle. Ältere Tabellen werden neu gesucht. */
  version?: number
}

export const VOICE_TABLE_VERSION = 2

/** Wer spricht: daraus folgt eine feste Stimme pro Person. */
export type VoiceCast = {
  gender: 'male' | 'female'
  /** Stelle unter den Sprechern gleichen Geschlechts (ohne Erzähler). */
  slot: number
  narrator: boolean
  child: boolean
}

/** Vom älteren Modell gesprochen. Persisch und Dari stehen nicht darin. */
const V2_LANGS = new Set([
  'en', 'ja', 'zh', 'de', 'hi', 'fr', 'ko', 'pt', 'it', 'es', 'id', 'nl', 'tr', 'fil', 'pl', 'sv',
  'bg', 'ro', 'ar', 'cs', 'el', 'fi', 'hr', 'ms', 'sk', 'da', 'ta', 'uk', 'ru', 'hu', 'no', 'vi',
])

export function elevenLanguageCode(languageCode: string): string {
  return languageCode.slice(0, 2).toLowerCase()
}

export function isDariLanguage(languageCode: string): boolean {
  return languageCode.toLowerCase() === 'fa-af'
}

/** Nur eleven_v3, wenn das ältere Modell die Sprache nicht kann. */
export function elevenModelsFor(languageCode: string): string[] {
  const key = elevenLanguageCode(languageCode)
  if (!V2_LANGS.has(key)) return ['eleven_v3']
  return ['eleven_v3', 'eleven_multilingual_v2']
}

export type LibraryVoiceRow = {
  voice_id?: string
  public_owner_id?: string
  name?: string
  age?: string
  use_case?: string
  descriptive?: string
  description?: string
  gender?: string
  accent?: string
  language?: string | null
  locale?: string | null
  usage_character_count_1y?: number
  free_users_allowed?: boolean
}

const DARI_ACCENT = /dari|afghan|kabul|prs|fa-af/i

export function voiceHasDariAccent(voice: { name?: string; accent?: string; locale?: string | null }): boolean {
  return DARI_ACCENT.test(`${voice.accent || ''} ${voice.name || ''} ${voice.locale || ''}`)
}

const NARRATOR_HINT = /narrat|storytell|audiobook|erzähl/i
const CHILD_HINT = /\b(child|kid|boy|girl|teen)\b|kinder/i

/** Bis zu sechs Frauen und sechs Männer, die am häufigsten genutzt werden. */
export function pickLibraryVoices(rows: LibraryVoiceRow[]): ElevenVoiceTable {
  const usable = rows.filter((row) => row.voice_id?.trim() && row.free_users_allowed !== false)
  const ranked = [...usable].sort(
    (a, b) => (b.usage_character_count_1y ?? 0) - (a.usage_character_count_1y ?? 0),
  )
  const take = (gender: 'male' | 'female'): ElevenNativeVoice[] => {
    const out: ElevenNativeVoice[] = []
    for (const row of ranked) {
      const kind = (row.gender || '').toLowerCase()
      if (kind !== gender) continue
      const id = row.voice_id!.trim()
      if (out.some((item) => item.id === id)) continue
      out.push({
        id,
        name: (row.name || id).trim(),
        gender,
        accent: (row.accent || '').trim(),
        ...(row.public_owner_id?.trim() ? { ownerId: row.public_owner_id.trim() } : {}),
        age: CHILD_HINT.test(`${row.name || ''} ${row.description || ''} ${row.descriptive || ''}`)
          ? 'young'
          : (row.age || '').trim(),
        narrator: NARRATOR_HINT.test(`${row.use_case || ''} ${row.name || ''} ${row.description || ''}`),
      })
      if (out.length === 6) break
    }
    return out
  }
  const male = take('male')
  const female = take('female')
  const dariAccent = [...male, ...female].some((voice) => voiceHasDariAccent(voice))
  return { male, female, dariAccent, version: VOICE_TABLE_VERSION }
}

/**
 * Eine feste Stimme pro Person: Der Erzähler bekommt eine Erzählstimme,
 * Erwachsene nie eine junge Stimme, und zwei Personen teilen sich keine Stimme,
 * solange die Tabelle genug Stimmen hat.
 */
export function voiceForCast(table: ElevenVoiceTable, cast: VoiceCast): ElevenNativeVoice | null {
  const list = cast.gender === 'male' ? table.male : table.female
  if (!list.length) return null
  const young = (voice: ElevenNativeVoice) => voice.age === 'young'
  const fitting = list.filter((voice) => (cast.child ? young(voice) : !young(voice)))
  const pool = fitting.length ? fitting : list
  const narratorVoice = pool.find((voice) => voice.narrator) ?? pool[pool.length - 1]
  if (cast.narrator) return narratorVoice ?? null
  const others = pool.length > 1 ? pool.filter((voice) => voice.id !== narratorVoice?.id) : pool
  const index = ((cast.slot % others.length) + others.length) % others.length
  return others[index] ?? null
}

export function voiceFromTable(
  table: ElevenVoiceTable,
  gender: 'male' | 'female',
  speakerIndex: number,
): ElevenNativeVoice | null {
  const list = gender === 'male' ? table.male : table.female
  if (!list.length) return null
  const index = ((speakerIndex % list.length) + list.length) % list.length
  return list[index] ?? null
}

/** Satz für die Übersetzung und die Lautschrift. */
export function targetSpeechHint(languageCode: string): string {
  const full = languageCode.toLowerCase()
  if (full === 'fa-af') {
    return [
      'Die Zielsprache ist Dari aus Afghanistan, nicht das Persisch aus Iran.',
      'Wortschatz aus Afghanistan: tashakor statt mamnun, makteb für die Schule, puhandun für die Universität.',
      'Die Lautschrift folgt der Aussprache in Kabul, nicht in Teheran: q bleibt q, w wie im Dari.',
    ].join(' ')
  }
  if (full === 'fa' || full.startsWith('fa-ir')) {
    return 'Die Zielsprache ist Persisch aus Iran. Nicht Dari aus Afghanistan.'
  }
  return ''
}
