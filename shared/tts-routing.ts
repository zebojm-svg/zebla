/** Sprachen, für die Gemini-TTS (statt Neural2/Wavenet) genutzt wird. */
export const GEMINI_TTS_LANGS = new Set([
  'fa', // Persisch / Dari – keine klassischen Stimmen
  'ko', // Koreanisch – Gemini klingt deutlich natürlicher
  'ja',
  'zh',
  'ar',
])

export function langKey(languageCode: string): string {
  return languageCode.slice(0, 2).toLowerCase()
}

export function usesGeminiTts(languageCode: string): boolean {
  return GEMINI_TTS_LANGS.has(langKey(languageCode))
}

/** Locale-Codes für Gemini-TTS (kleingeschrieben). */
export function geminiTtsLocale(languageCode: string): string {
  const full = languageCode.toLowerCase()
  if (full === 'fa-af') return 'fa-ir'
  const key = langKey(languageCode)
  const map: Record<string, string> = {
    fa: 'fa-ir',
    ko: 'ko-kr',
    ja: 'ja-jp',
    zh: 'cmn-cn',
    ar: 'ar-eg',
    de: 'de-de',
    en: 'en-us',
    fr: 'fr-fr',
    es: 'es-es',
    it: 'it-it',
    pt: 'pt-br',
    ru: 'ru-ru',
  }
  if (map[key]) return map[key]
  if (languageCode.includes('-')) return languageCode.toLowerCase()
  return `${key}-${key}`
}

export const GEMINI_TTS_VOICE_NAMES = {
  female: ['Kore', 'Aoede', 'Leda'] as const,
  male: ['Charon', 'Puck', 'Fenrir'] as const,
}

/** Zwei Männer sollen nicht gleich klingen: tief gegen hell. */
export const GEMINI_MALE_TIMBRE: Record<string, 'tief' | 'hell'> = {
  Charon: 'tief',
  Fenrir: 'tief',
  Puck: 'hell',
}

/** Nächste Männerstimme mit anderem Klang als die schon vergebenen. */
export function nextDistinctMaleVoice(used: string[]): string {
  const names = GEMINI_TTS_VOICE_NAMES.male
  const usedTimbres = new Set(
    used.map((name) => GEMINI_MALE_TIMBRE[name]).filter((timbre): timbre is 'tief' | 'hell' => Boolean(timbre)),
  )
  const opposite = names.find((name) => {
    const timbre = GEMINI_MALE_TIMBRE[name]
    return timbre && !used.includes(name) && !usedTimbres.has(timbre)
  })
  if (opposite) return opposite
  return names.find((name) => !used.includes(name)) ?? names[0]
}

export function isGeminiTtsVoiceName(name: string | undefined): boolean {
  if (!name) return false
  const short = name.includes('/') ? name.split('/').pop()! : name
  return (
    (GEMINI_TTS_VOICE_NAMES.female as readonly string[]).includes(short) ||
    (GEMINI_TTS_VOICE_NAMES.male as readonly string[]).includes(short)
  )
}
