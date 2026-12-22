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
  /** id in der Bibliothek. Bleibt gleich, auch wenn die Stimme im Konto eine neue id bekommt. */
  libraryId?: string
  /** Hörprobe von ElevenLabs, gratis abspielbar. */
  previewUrl?: string
  /** Kurz, wie sie klingt (z. B. calm, warm). */
  descriptive?: string
}

/** Die id, unter der eine Stimme von Hand gewählt wird. */
export function voiceChoiceId(voice: Pick<ElevenNativeVoice, 'id' | 'libraryId'>): string {
  return voice.libraryId || voice.id
}

export type ElevenVoiceTable = {
  male: ElevenNativeVoice[]
  female: ElevenNativeVoice[]
  /** true, wenn eine Stimme selbst Dari-Akzent hat. */
  dariAccent: boolean
  /**
   * Weitere Stimmen nur zum Auswählen von Hand. Die Automatik nimmt nur male/female,
   * damit schon gesprochene Geschichten ihre Stimmen behalten.
   */
  extraMale?: ElevenNativeVoice[]
  extraFemale?: ElevenNativeVoice[]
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
  /** Von Hand gewählte Stimmen anderer Figuren (Bibliotheks-id). Die Automatik nimmt sie nicht. */
  avoid?: string[]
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

/**
 * Zuerst das ältere Modell: Es lässt den Satz natürlich ausklingen.
 * eleven_v3 hörte im Test (Dezember 2026) bei etwa jedem dritten Satz mitten im letzten Laut auf.
 * eleven_v3 nur, wenn das ältere Modell die Sprache nicht kann, oder als Ersatz.
 */
export function elevenModelsFor(languageCode: string): string[] {
  const key = elevenLanguageCode(languageCode)
  if (!V2_LANGS.has(key)) return ['eleven_v3']
  return ['eleven_multilingual_v2', 'eleven_v3']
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
  /** Hörprobe der Stimme. */
  preview_url?: string
  free_users_allowed?: boolean
}

const DARI_ACCENT = /dari|afghan|kabul|prs|fa-af/i

export function voiceHasDariAccent(voice: { name?: string; accent?: string; locale?: string | null }): boolean {
  return DARI_ACCENT.test(`${voice.accent || ''} ${voice.name || ''} ${voice.locale || ''}`)
}

const NARRATOR_HINT = /narrat|storytell|audiobook|erzähl/i
const CHILD_HINT = /\b(child|kid|boy|girl|teen)\b|kinder/i

function rowToVoice(row: LibraryVoiceRow, gender: 'male' | 'female'): ElevenNativeVoice {
  const id = row.voice_id!.trim()
  return {
    id,
    libraryId: id,
    name: (row.name || id).trim(),
    gender,
    accent: (row.accent || '').trim(),
    ...(row.public_owner_id?.trim() ? { ownerId: row.public_owner_id.trim() } : {}),
    age: CHILD_HINT.test(`${row.name || ''} ${row.description || ''} ${row.descriptive || ''}`)
      ? 'young'
      : (row.age || '').trim(),
    narrator: NARRATOR_HINT.test(`${row.use_case || ''} ${row.name || ''} ${row.description || ''}`),
    ...(row.preview_url?.trim() ? { previewUrl: row.preview_url.trim() } : {}),
    ...(row.descriptive?.trim() ? { descriptive: row.descriptive.trim() } : {}),
  }
}

/** So viele Stimmen je Geschlecht stehen zur Wahl. */
export const VOICE_CHOICES_PER_GENDER = 14

/**
 * Stimmen zum Wählen: die Automatik-Stimmen (mit Hörprobe ergänzt) und weitere aus der Bibliothek.
 * male/female bleiben in derselben Reihenfolge, damit die Automatik niemandem die Stimme wechselt.
 */
export function withVoiceChoices(table: ElevenVoiceTable, rows: LibraryVoiceRow[]): ElevenVoiceTable {
  const usable = rows.filter((row) => row.voice_id?.trim() && row.free_users_allowed !== false)
  const ranked = [...usable].sort(
    (a, b) => (b.usage_character_count_1y ?? 0) - (a.usage_character_count_1y ?? 0),
  )
  const fill = (list: ElevenNativeVoice[]) =>
    list.map((voice) => {
      // Im Konto hat die Stimme oft eine neue id; dann am Namen erkennen.
      const row =
        ranked.find((item) => item.voice_id?.trim() === voiceChoiceId(voice)) ??
        ranked.find((item) => (item.name || '').trim() === voice.name && (item.gender || '').toLowerCase() === voice.gender)
      if (!row) return voice
      const fresh = rowToVoice(row, voice.gender)
      return {
        ...voice,
        libraryId: voice.libraryId || fresh.libraryId,
        previewUrl: voice.previewUrl || fresh.previewUrl,
        descriptive: voice.descriptive || fresh.descriptive,
      }
    })
  const male = fill(table.male)
  const female = fill(table.female)
  const extra = (gender: 'male' | 'female', base: ElevenNativeVoice[]) => {
    const out: ElevenNativeVoice[] = []
    for (const row of ranked) {
      if ((row.gender || '').toLowerCase() !== gender) continue
      const voice = rowToVoice(row, gender)
      const taken = [...base, ...out].some(
        (item) => voiceChoiceId(item) === voice.libraryId || item.name === voice.name,
      )
      if (taken) continue
      out.push(voice)
      if (base.length + out.length >= VOICE_CHOICES_PER_GENDER) break
    }
    return out
  }
  return { ...table, male, female, extraMale: extra('male', male), extraFemale: extra('female', female) }
}

/** Alle wählbaren Stimmen, zuerst die der Automatik. */
export function allVoiceChoices(table: ElevenVoiceTable): ElevenNativeVoice[] {
  return [...table.female, ...(table.extraFemale ?? []), ...table.male, ...(table.extraMale ?? [])]
}

/** Die von Hand gewählte Stimme in der Tabelle. */
export function findVoiceChoice(table: ElevenVoiceTable, choiceId: string): ElevenNativeVoice | null {
  const id = choiceId.trim()
  if (!id) return null
  return allVoiceChoices(table).find((voice) => voiceChoiceId(voice) === id || voice.id === id) ?? null
}

/** Bis zu sechs Frauen und sechs Männer, die am häufigsten genutzt werden. */
export function pickLibraryVoices(rows: LibraryVoiceRow[]): ElevenVoiceTable {
  const usable = rows.filter((row) => row.voice_id?.trim() && row.free_users_allowed !== false)
  const ranked = [...usable].sort(
    (a, b) => (b.usage_character_count_1y ?? 0) - (a.usage_character_count_1y ?? 0),
  )
  const take = (gender: 'male' | 'female'): ElevenNativeVoice[] => {
    const out: ElevenNativeVoice[] = []
    for (const row of ranked) {
      if ((row.gender || '').toLowerCase() !== gender) continue
      const voice = rowToVoice(row, gender)
      if (out.some((item) => item.id === voice.id)) continue
      out.push(voice)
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
  const fit = fitting.length ? fitting : list
  const narratorVoice = fit.find((voice) => voice.narrator) ?? fit[fit.length - 1]
  // Erst die passenden Stimmen, dann die übrigen: lieber eine andere Altersstufe als dieselbe Stimme zweimal.
  const pool = [...fit, ...list.filter((voice) => !fit.includes(voice))]
  const avoid = new Set(cast.avoid ?? [])
  const taken = (voice: ElevenNativeVoice) => avoid.has(voiceChoiceId(voice)) || avoid.has(voice.id)
  /** Ab dieser Stelle die erste Stimme, die keine andere Figur von Hand hat. Sonst die Stelle selbst. */
  const free = (items: ElevenNativeVoice[], start: number): ElevenNativeVoice | null => {
    if (!items.length) return null
    for (let step = 0; step < items.length; step++) {
      const voice = items[(start + step) % items.length]!
      if (!taken(voice)) return voice
    }
    return items[start % items.length] ?? null
  }
  if (cast.narrator) {
    if (narratorVoice && !taken(narratorVoice)) return narratorVoice
    return free(pool, Math.max(0, pool.indexOf(narratorVoice!)))
  }
  const others = pool.length > 1 ? pool.filter((voice) => voice.id !== narratorVoice?.id) : pool
  const index = ((cast.slot % others.length) + others.length) % others.length
  return free(others, index)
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
