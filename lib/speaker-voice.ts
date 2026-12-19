import { isNarratorName, type CharacterVisual, type Dialog } from '../shared/types.js'
import {
  lookupSpeakerRecord,
  matchSpeakerName,
  uniqueSpeakersInDialog,
} from '../shared/speakers.js'
import { genderFromKnownName, genderFromStageLooks, guessSpeakerGenderFromName } from './speaker-gender.js'
import {
  GEMINI_TTS_VOICE_NAMES,
  isGeminiTtsVoiceName,
  nextDistinctMaleVoice,
  usesGeminiTts,
} from '../shared/tts-routing.js'
import { stableVoicePrompt } from '../shared/voice-stamp.js'

export interface SpeakerVoiceProfile {
  gender: 'male' | 'female'
  voiceName: string
  voicePrompt?: string
}

/** Gemini-TTS-Stimmen – je Geschlecht, feste Reihenfolge pro Sprecher. */
const GEMINI_VOICES = GEMINI_TTS_VOICE_NAMES

const CLASSIC_VOICE_POOL: Record<
  string,
  { locale: string; female: string[]; male: string[] }
> = {
  de: {
    locale: 'de-DE',
    female: ['de-DE-Neural2-F', 'de-DE-Wavenet-F'],
    male: ['de-DE-Neural2-D', 'de-DE-Wavenet-D'],
  },
  en: {
    locale: 'en-US',
    female: ['en-US-Neural2-F', 'en-US-Neural2-C'],
    male: ['en-US-Neural2-D', 'en-US-Neural2-J'],
  },
  fr: {
    locale: 'fr-FR',
    female: ['fr-FR-Neural2-A', 'fr-FR-Wavenet-C'],
    male: ['fr-FR-Neural2-B', 'fr-FR-Wavenet-B'],
  },
  es: {
    locale: 'es-ES',
    female: ['es-ES-Neural2-A', 'es-ES-Wavenet-C'],
    male: ['es-ES-Neural2-B', 'es-ES-Wavenet-B'],
  },
  fa: {
    locale: 'fa-IR',
    female: ['Kore', 'Aoede'],
    male: ['Charon', 'Puck'],
  },
  ar: {
    locale: 'ar-XA',
    female: ['Kore', 'Aoede'],
    male: ['Charon', 'Puck'],
  },
  ko: {
    locale: 'ko-KR',
    female: ['Kore', 'Aoede'],
    male: ['Charon', 'Puck'],
  },
  ja: {
    locale: 'ja-JP',
    female: ['Kore', 'Aoede'],
    male: ['Charon', 'Puck'],
  },
  zh: {
    locale: 'cmn-CN',
    female: ['Kore', 'Aoede'],
    male: ['Charon', 'Puck'],
  },
}

function isAdultSpeakerName(name: string): boolean {
  return /(maman|mama|maman|papa|vater|mutter|mère|père|mother|father|dad|mom|parent)/i.test(
    name,
  )
}

export function ttsDeliveryForSpeaker(
  dialog: Dialog,
  speaker: string,
): { pitch: number; stylePrompt: string } {
  if (isNarratorName(speaker) || /erzähler|erzaehler|narrator/i.test(speaker)) {
    return {
      pitch: -1,
      stylePrompt: 'warm storyteller, clear and calm, not a child, not a newsreader',
    }
  }
  const age = (dialog.visualBrief?.ageEn ?? '').toLowerCase()
  const adult = isAdultSpeakerName(speaker)
  const hasParents = dialog.sections.some((s) =>
    s.lines.some((l) => isAdultSpeakerName(l.speaker)),
  )
  const child = age.includes('child') || age.includes('8')
  const teen =
    !adult && (child || age.includes('teen') || age.includes('13') || age.includes('15') || hasParents)
  if (adult) {
    const dad = /(papa|vater|père|father|dad)/i.test(speaker)
    return {
      pitch: dad ? -1 : 1,
      stylePrompt: dad
        ? 'warm father at the dinner table, natural speech, not a newsreader'
        : 'warm mother, lively everyday French, not flat or formal',
    }
  }
  if (teen || child) {
    return {
      pitch: child ? 5 : 3,
      stylePrompt:
        'lively teenager in a picture story, expressive like chatting with a friend, ' +
        'not a newsreader, questions go up, jokes have energy',
    }
  }
  return {
    pitch: 1,
    stylePrompt: 'natural conversational speech, lively, not a newsreader',
  }
}

function langKey(languageCode: string): string {
  return languageCode.slice(0, 2).toLowerCase()
}

export function resolveSpeakerGender(
  speaker: string,
  speakerIndex: number,
  characterBible?: CharacterVisual[],
  speakerProfiles?: Record<string, { gender?: 'male' | 'female' }>,
  stageLooks?: { name: string; appearance: string }[] | null,
): 'male' | 'female' {
  const known = genderFromKnownName(speaker)
  const fromProfile = lookupSpeakerRecord(speakerProfiles, speaker)?.gender
  // Bekannte Jungennamen bleiben männlich, auch wenn eine alte Stimme «female» gespeichert hat.
  if (known === 'male') return 'male'
  if (fromProfile === 'male' || fromProfile === 'female') return fromProfile
  const fromBible = characterBible?.find((c) => matchSpeakerName(c.name, speaker))?.gender
  if (fromBible === 'male' || fromBible === 'female') return fromBible
  const fromLook = genderFromStageLooks(stageLooks, speaker)
  if (fromLook) return fromLook
  return guessSpeakerGenderFromName(speaker, speakerIndex)
}

function orderedSpeakers(dialog: Dialog): string[] {
  return uniqueSpeakersInDialog(dialog)
}

function speakerIndexMap(dialog: Dialog): Map<string, number> {
  const map = new Map<string, number>()
  orderedSpeakers(dialog).forEach((name, idx) => map.set(name, idx))
  return map
}

function pickGeminiVoice(
  gender: 'male' | 'female',
  genderSlot: number,
  usedMale: string[] = [],
): string {
  if (gender === 'male' && usedMale.length > 0) return nextDistinctMaleVoice(usedMale)
  const list = GEMINI_VOICES[gender]
  return list[genderSlot % list.length] ?? list[0]
}

function pickClassicVoice(
  languageCode: string,
  gender: 'male' | 'female',
  genderSlot: number,
): string | undefined {
  const pool = CLASSIC_VOICE_POOL[langKey(languageCode)]
  if (!pool) return undefined
  const names = gender === 'male' ? pool.male : pool.female
  return names[genderSlot % names.length]
}

/** Weist jedem Sprecher EINMALIG eine feste Stimme zu (nach Geschlecht, nicht nach Zeilenindex). */
export function buildSpeakerVoiceProfiles(dialog: Dialog): Record<string, SpeakerVoiceProfile> {
  const indices = speakerIndexMap(dialog)
  const bible = dialog.characterBible
  const profiles: Record<string, SpeakerVoiceProfile> = {}
  let femaleSlot = 0
  let maleSlot = 0
  const gemini = usesGeminiTts(dialog.targetLanguage)

  for (const speaker of orderedSpeakers(dialog)) {
    const userProfile = lookupSpeakerRecord(dialog.speakerProfiles, speaker)
    const fromBible = bible?.find((c) => matchSpeakerName(c.name, speaker))
    if (fromBible?.voiceName && fromBible.gender && !userProfile?.voiceName) {
      if (!(genderFromKnownName(speaker) === 'male' && fromBible.gender === 'female')) {
        profiles[speaker] = {
          gender: fromBible.gender,
          voiceName: fromBible.voiceName,
          voicePrompt: userProfile?.voicePrompt,
        }
        continue
      }
    }

    const speakerIdx = indices.get(speaker) ?? 0
    const gender = resolveSpeakerGender(speaker, speakerIdx, bible, dialog.speakerProfiles, dialog.stageLooks)
    const genderSlot = gender === 'male' ? maleSlot++ : femaleSlot++
    const usedMale = Object.values(profiles)
      .filter((profile) => profile.gender === 'male')
      .map((profile) => profile.voiceName)
    let voiceName = userProfile?.voiceName
    if (!voiceName && gender === 'male' && usedMale.length > 0) {
      voiceName = nextDistinctMaleVoice(usedMale)
    } else if (!voiceName) {
      voiceName = gemini
        ? pickGeminiVoice(gender, genderSlot)
        : pickClassicVoice(dialog.targetLanguage, gender, genderSlot) ??
          (gender === 'male' ? 'Charon' : 'Kore')
    }
    if (gemini && !isGeminiTtsVoiceName(voiceName)) {
      voiceName = pickGeminiVoice(gender, genderSlot, usedMale)
    }
    if (gender === 'male' && /kore|aoede|leda/i.test(voiceName)) {
      voiceName = pickGeminiVoice('male', genderSlot, usedMale)
    }

    profiles[speaker] = {
      gender,
      voiceName,
      voicePrompt: stableVoicePrompt(gender, userProfile?.voicePrompt),
    }
  }
  return profiles
}

export function getSpeakerVoice(
  dialog: Dialog,
  speaker: string,
): SpeakerVoiceProfile {
  const profiles = dialog.speakerVoices ?? buildSpeakerVoiceProfiles(dialog)
  const base = lookupSpeakerRecord(profiles, speaker)
  const user = lookupSpeakerRecord(dialog.speakerProfiles, speaker)
  const canonical =
    uniqueSpeakersInDialog(dialog).find((n) => matchSpeakerName(n, speaker)) ?? speaker
  const idx = speakerIndexMap(dialog).get(canonical) ?? 0
  const gender = resolveSpeakerGender(
    speaker,
    idx,
    dialog.characterBible,
    dialog.speakerProfiles,
    dialog.stageLooks,
  )
  let voiceName =
    user?.voiceName ??
    base?.voiceName ??
    (usesGeminiTts(dialog.targetLanguage)
      ? pickGeminiVoice(gender, 0)
      : pickClassicVoice(dialog.targetLanguage, gender, 0) ?? 'Kore')
  if (usesGeminiTts(dialog.targetLanguage) && !isGeminiTtsVoiceName(voiceName)) {
    voiceName = pickGeminiVoice(gender, 0)
  }
  if (gender === 'male' && /kore|aoede|leda/i.test(voiceName)) {
    voiceName = pickGeminiVoice('male', 0)
  }
  const stored = base ?? user
  const promptGender = (stored?.gender ?? gender) === 'female' ? 'female' : 'male'
  const voicePrompt = stableVoicePrompt(promptGender, stored?.voicePrompt)
  return { gender, voiceName, voicePrompt }
}

export function mergeVoiceProfilesIntoDialog(
  dialog: Dialog,
  profiles: Record<string, SpeakerVoiceProfile>,
): { speakerVoices: Record<string, SpeakerVoiceProfile>; characterBible?: CharacterVisual[] } {
  const characterBible = dialog.characterBible?.map((c) => {
    const p = lookupSpeakerRecord(profiles, c.name)
    if (!p) return c
    return { ...c, gender: p.gender, voiceName: p.voiceName }
  })
  return { speakerVoices: profiles, characterBible }
}

export function resolveGeminiVoiceName(
  gender: 'male' | 'female',
  genderSlot: number,
): string {
  return pickGeminiVoice(gender, genderSlot)
}

export function resolveClassicVoiceName(
  languageCode: string,
  gender: 'male' | 'female',
  genderSlot: number,
): { languageCode: string; name?: string } {
  const key = langKey(languageCode)
  const pool = CLASSIC_VOICE_POOL[key]
  if (pool) {
    const names = gender === 'male' ? pool.male : pool.female
    return { languageCode: pool.locale, name: names[genderSlot % names.length] }
  }
  const locale = languageCode.includes('-') ? languageCode : `${key}-${key.toUpperCase()}`
  return { languageCode: locale }
}
