import { usesGeminiTts } from './tts-routing'

export interface VoiceChoice {
  name: string
  gender: 'male' | 'female'
  label: string
}

const GEMINI: VoiceChoice[] = [
  { name: 'Kore', gender: 'female', label: 'Kore (weiblich)' },
  { name: 'Aoede', gender: 'female', label: 'Aoede (weiblich)' },
  { name: 'Leda', gender: 'female', label: 'Leda (weiblich)' },
  { name: 'Charon', gender: 'male', label: 'Charon (tief)' },
  { name: 'Puck', gender: 'male', label: 'Puck (hell)' },
  { name: 'Fenrir', gender: 'male', label: 'Fenrir (kräftig)' },
]

const CLASSIC: Record<string, VoiceChoice[]> = {
  de: [
    { name: 'de-DE-Neural2-F', gender: 'female', label: 'Deutsch F' },
    { name: 'de-DE-Neural2-D', gender: 'male', label: 'Deutsch D' },
  ],
  en: [
    { name: 'en-US-Neural2-F', gender: 'female', label: 'Englisch F' },
    { name: 'en-US-Neural2-D', gender: 'male', label: 'Englisch D' },
  ],
  fr: [
    { name: 'fr-FR-Neural2-A', gender: 'female', label: 'Französisch A' },
    { name: 'fr-FR-Neural2-B', gender: 'male', label: 'Französisch B' },
  ],
  es: [
    { name: 'es-ES-Neural2-A', gender: 'female', label: 'Spanisch A' },
    { name: 'es-ES-Neural2-B', gender: 'male', label: 'Spanisch B' },
  ],
}

export function usesGeminiVoicePicker(languageCode: string): boolean {
  return usesGeminiTts(languageCode)
}

export function voiceChoicesForLanguage(languageCode: string): VoiceChoice[] {
  const key = languageCode.slice(0, 2).toLowerCase()
  if (usesGeminiVoicePicker(languageCode)) return GEMINI
  const classic = CLASSIC[key] ?? []
  const males = GEMINI.filter(
    (voice) => voice.gender === 'male' && !classic.some((item) => item.name === voice.name),
  )
  return [...males, ...classic]
}
