/**
 * Die Vorstellung des Produktionsteams, einmal pro Sprache mit ElevenLabs gesprochen.
 * Jede Figur hat ihre eigene Stimme aus der Stimmentabelle der Sprache. Gilt für alle Lehrpersonen.
 */
import { adminDb } from './firebase-admin.js'
import { uploadTeamVoiceClip } from './audio-storage.js'
import { elevenNativeVoice, elevenSpeakWithTimes } from './eleven-speech.js'
import { teamText, TEAM_VOICE_LANGS, type TeamLang, type TeamTextKey } from '../shared/film-team-texts.js'
import { TEAM_SLIDES, type TeamSlideKey, type TeamVoices } from '../shared/film-team.js'

const DOC = () => adminDb().collection('appConfig').doc('teamVoices')

/** Wer welche Folie spricht: Geschlecht und Stelle in der Stimmentabelle. */
const CAST: Record<TeamSlideKey, { gender: 'male' | 'female'; slot: number }> = {
  daron: { gender: 'male', slot: 0 },
  sara: { gender: 'female', slot: 0 },
  lina: { gender: 'female', slot: 1 },
  kira: { gender: 'female', slot: 2 },
  noah: { gender: 'male', slot: 1 },
  maya: { gender: 'female', slot: 3 },
  leo: { gender: 'male', slot: 2 },
  outro: { gender: 'male', slot: 0 },
}

export async function readTeamVoices(): Promise<TeamVoices> {
  const snap = await DOC().get()
  const data = (snap.data() ?? {}) as { voices?: TeamVoices }
  return data.voices ?? {}
}

export async function recordTeamVoices(lang: TeamLang): Promise<TeamVoices> {
  if (!TEAM_VOICE_LANGS.includes(lang)) throw new Error('Für diese Sprache ist keine Aufnahme vorgesehen.')
  const clips: Partial<Record<TeamSlideKey, string>> = {}
  const used = new Map<string, string>()
  for (const key of TEAM_SLIDES) {
    const cast = CAST[key]
    const voice = await elevenNativeVoice(lang, { ...cast, narrator: false, child: false })
    if (!voice) throw new Error(`Keine Stimme für ${key} (${lang}).`)
    const who = key === 'outro' ? 'daron' : key
    const before = used.get(voice.id)
    if (before && before !== who) console.warn(`team-voice ${lang}: ${who} teilt die Stimme mit ${before}`)
    used.set(voice.id, who)
    const textKey: TeamTextKey = key === 'outro' ? 'intro.outro' : (`intro.${key}` as TeamTextKey)
    const spoken = await elevenSpeakWithTimes(teamText(lang, textKey), '', voice.id, lang, false, {
      stability: 0.45,
      similarity_boost: 0.75,
      style: 0.25,
    })
    clips[key] = await uploadTeamVoiceClip(lang, key, spoken.audioBase64)
  }
  await DOC().set({ voices: { [lang]: clips }, updatedAt: new Date().toISOString() }, { merge: true })
  return readTeamVoices()
}
