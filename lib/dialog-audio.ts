import { inferDialogLineKind, type Dialog, type DialogLine, type DialogSection } from '../shared/types.js'
import {
  lineBelongsToSpeaker,
  lookupSpeakerRecord,
  matchSpeakerName,
  spokenSpeakerName,
  uniqueSpeakersInDialog,
} from '../shared/speakers.js'
import { linePlaybackSpeech, lineSpeechText } from '../shared/line-speech.js'
import {
  audioEnsureCallCap,
  cleanAudioPassId,
  lineFreshThisPass,
  linesPendingAudio,
  speechLineIds,
  TTS_ENSURE_BATCH,
} from '../shared/tts-batch.js'
import { getDialog, updateDialog } from './firestore.js'
import { uploadLineAudio } from './audio-storage.js'
import { synthesizeSpeech } from './tts.js'
import {
  buildSpeakerVoiceProfiles,
  getSpeakerVoice,
  mergeVoiceProfilesIntoDialog,
  resolveSpeakerGender,
  type SpeakerVoiceProfile,
} from './speaker-voice.js'
import { voicePromptHash } from '../shared/voice-stamp.js'
import { lineSpeechDirection } from '../shared/line-direction.js'
import { elevenSpeakWithTimes, elevenSpeechReady, elevenVoiceId } from './eleven-speech.js'
import { TTS_STORAGE_SPEAKING_RATE } from './tts-storage.js'
import { isGeminiTtsVoiceName, usesGeminiTts } from '../shared/tts-routing.js'
import { mp3DurationSeconds } from '../shared/mp3-duration.js'
import { charsPerSecond, paceMedian, paceSamples, paceTooSlow, speechCharCount } from '../shared/tts-pace.js'

export function findLineInDialog(
  dialog: Dialog,
  lineId: string,
): { section: DialogSection; line: DialogLine; sectionIndex: number; lineIndex: number } | null {
  for (let si = 0; si < dialog.sections.length; si++) {
    const section = dialog.sections[si]
    const li = section.lines.findIndex((l) => l.id === lineId)
    if (li >= 0) return { section, line: section.lines[li], sectionIndex: si, lineIndex: li }
  }
  return null
}

function speakerSlot(dialog: Dialog, speaker: string): number {
  const names = uniqueSpeakersInDialog(dialog)
  const i = names.findIndex((n) => matchSpeakerName(n, speaker))
  return i >= 0 ? i : 0
}

function voiceSpeaker(
  line: Pick<DialogLine, 'kind' | 'speaker' | 'text' | 'cueImage'>,
): string {
  return spokenSpeakerName(line) || line.speaker
}

function lineWithVoice(
  line: DialogLine,
  audioUrl: string,
  voice: SpeakerVoiceProfile,
  pace?: { seconds: number; pace: 'ok' | 'slow' },
  wordTimes?: number[],
  passId?: string,
): DialogLine {
  return {
    ...line,
    audioUrl,
    ...(wordTimes?.length ? { wordTimes } : {}),
    ...(pace
      ? {
          audioDurationSec: Math.round(pace.seconds * 10) / 10,
          audioPace: pace.pace,
        }
      : {}),
    audioVoice: {
      voiceName: voice.voiceName,
      promptHash: voicePromptHash(voice.voicePrompt || ''),
    },
    audioRegenAt: Date.now(),
    ...(passId ? { audioRegenPass: passId } : {}),
  }
}

async function speakLine(
  dialog: Dialog,
  lineId: string,
  speechText: string,
  voice: SpeakerVoiceProfile,
  speakerIdx: number,
): Promise<{ audioBase64: string; seconds: number; pace: 'ok' | 'slow'; wordTimes?: number[] }> {
  const line = dialog.sections.flatMap((section) => section.lines).find((item) => item.id === lineId)
  const direction = line ? lineSpeechDirection(line) : 'natürlich, wie im Alltag'
  const request = {
    text: speechText,
    languageCode: dialog.targetLanguage,
    rate: TTS_STORAGE_SPEAKING_RATE,
    gender: voice.gender,
    speakerIndex: speakerIdx,
    voiceName: voice.voiceName,
    voicePrompt: `${voice.voicePrompt || ''} ${direction}. Natürliches Sprechtempo.`.trim(),
    pitch: 0,
  }
  if (elevenSpeechReady()) {
    const spoken = await elevenSpeakWithTimes(
      speechText,
      direction,
      elevenVoiceId(voice.gender, speakerIdx),
    )
    const seconds = mp3DurationSeconds(Uint8Array.from(Buffer.from(spoken.audioBase64, 'base64')))
    return { audioBase64: spoken.audioBase64, seconds, pace: 'ok', wordTimes: spoken.wordTimes }
  }
  const gemini = usesGeminiTts(dialog.targetLanguage) || isGeminiTtsVoiceName(voice.voiceName)
  const spoken = await synthesizeSpeech(request)
  if (!gemini) return { audioBase64: spoken.audioBase64, seconds: 0, pace: 'ok' }
  const chars = speechCharCount(speechText)
  const median = paceMedian(paceSamples(dialog, lineId))
  const secondsOf = (audioBase64: string) =>
    mp3DurationSeconds(Uint8Array.from(Buffer.from(audioBase64, 'base64')))
  let seconds = secondsOf(spoken.audioBase64)
  if (!paceTooSlow(charsPerSecond(chars, seconds), median)) {
    return { audioBase64: spoken.audioBase64, seconds, pace: 'ok' }
  }
  const again = await synthesizeSpeech(request)
  seconds = secondsOf(again.audioBase64)
  const pace = paceTooSlow(charsPerSecond(chars, seconds), median) ? 'slow' : 'ok'
  return { audioBase64: again.audioBase64, seconds, pace }
}

async function ensureSpeakerVoicesOnDialog(
  dialogId: string,
  userId: string,
  dialog: Dialog,
): Promise<Dialog> {
  const speakers = uniqueSpeakersInDialog(dialog)
  const gemini = usesGeminiTts(dialog.targetLanguage)
  const hasAll =
    dialog.speakerVoices &&
    speakers.every((s) => lookupSpeakerRecord(dialog.speakerVoices, s)?.voiceName)
  const needsGeminiRemap =
    gemini &&
    dialog.speakerVoices &&
    speakers.some((s) => !isGeminiTtsVoiceName(lookupSpeakerRecord(dialog.speakerVoices, s)?.voiceName))
  const needsMaleFix = speakers.some((s) => {
    const stored = lookupSpeakerRecord(dialog.speakerVoices, s)
    return (
      stored &&
      resolveSpeakerGender(s, 0, dialog.characterBible, dialog.speakerProfiles) === 'male' &&
      (stored.gender === 'female' || /kore|aoede|leda/i.test(stored.voiceName || ''))
    )
  })

  if (hasAll && !needsGeminiRemap && !needsMaleFix) {
    return dialog
  }
  const remapped = needsMaleFix
    ? speakers.filter((s) => {
        const stored = lookupSpeakerRecord(dialog.speakerVoices, s)
        return (
          stored &&
          resolveSpeakerGender(s, 0, dialog.characterBible, dialog.speakerProfiles) === 'male' &&
          (stored.gender === 'female' || /kore|aoede|leda/i.test(stored.voiceName || ''))
        )
      })
    : []
  const profiles = buildSpeakerVoiceProfiles(dialog)
  const merged = mergeVoiceProfilesIntoDialog(dialog, profiles)
  const patch =
    remapped.length > 0
      ? {
          ...merged,
          sections: dialog.sections.map((section) => ({
            ...section,
            lines: section.lines.map((line) =>
              remapped.some((s) => matchSpeakerName(s, line.speaker))
                ? { ...line, audioUrl: undefined }
                : line,
            ),
          })),
        }
      : merged
  const updated = await updateDialog(dialogId, userId, patch)
  return updated ?? { ...dialog, ...patch }
}

export async function getOrCreateLineAudio(
  dialogId: string,
  userId: string,
  lineId: string,
  rate: number,
): Promise<{ audioUrl: string; cached: boolean; dialog: Dialog }> {
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)

  const found = findLineInDialog(dialog, lineId)
  if (!found) throw new Error('Zeile nicht gefunden.')
  if (inferDialogLineKind(found.line) === 'action') {
    throw new Error('Handlung bleibt still — kein Sprachton.')
  }

  const readySpeech = lineSpeechText(
    found.line,
    dialog.targetLanguage,
    dialog.sourceLanguage,
  ).trim()
  const speechText = linePlaybackSpeech(
    found.line,
    dialog.targetLanguage,
    dialog.sourceLanguage,
  ).trim()
  if (!speechText) throw new Error('Diese Zeile hat noch keine Zielsprache.')
  if (found.line.audioUrl && readySpeech && !speechTextDiffersFromLineText(found.line)) {
    return { audioUrl: found.line.audioUrl, cached: true, dialog }
  }

  const who = voiceSpeaker(found.line)
  const speakerIdx = speakerSlot(dialog, who)
  const voice = getSpeakerVoice(dialog, who)

  const tts = await speakLine(dialog, lineId, speechText, voice, speakerIdx)

  const audioUrl = await uploadLineAudio(tts.audioBase64, dialogId, lineId)

  const sections = dialog.sections.map((section, si) =>
    si === found.sectionIndex
      ? {
          ...section,
          lines: section.lines.map((line, li) =>
            li === found.lineIndex ? lineWithVoice(line, audioUrl, voice, tts, tts.wordTimes) : line,
          ),
        }
      : section,
  )

  const updated = await updateDialog(dialogId, userId, { sections })
  if (!updated) throw new Error('Dialog konnte nicht gespeichert werden.')

  return { audioUrl, cached: false, dialog: updated }
}

export interface EnsureAudioProgress {
  total: number
  done: number
  generated: number
  skipped: number
}

export async function ensureDialogAudio(
  dialogId: string,
  userId: string,
  rate: number,
  options?: { force?: boolean; lineIds?: string[]; limit?: number; passId?: string; callIndex?: number },
): Promise<{
  dialog: Dialog
  generated: number
  skipped: number
  failedIds: string[]
  freshIds: string[]
  capped: boolean
}> {
  const force = options?.force === true
  const passId = cleanAudioPassId(options?.passId)
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  const speechCount = speechLineIds(dialog).length
  const allowed = audioEnsureCallCap(speechCount)
  const callIndex = options?.callIndex
  if (callIndex != null && allowed > 0 && callIndex > allowed) {
    return { dialog, generated: 0, skipped: 0, failedIds: [], freshIds: [], capped: true }
  }

  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)

  const all = dialog.sections.flatMap((section) => section.lines)
  const scope = options?.lineIds?.filter(Boolean)
  const scopeSet = scope?.length ? new Set(scope) : null
  const now = Date.now()
  const freshIds: string[] = []
  const pool = all.filter((line) => {
    if (scopeSet && !scopeSet.has(line.id)) return false
    if (lineFreshThisPass(line, passId ? { passId } : { now })) {
      freshIds.push(line.id)
      return false
    }
    return true
  })
  const picked = linesPendingAudio(pool, {
    targetLanguage: dialog.targetLanguage,
    sourceLanguage: dialog.sourceLanguage,
    force,
    limit: options?.limit ?? TTS_ENSURE_BATCH,
  })
  let generated = 0
  const failedIds: string[] = []

  for (const line of picked.batch) {
    const speechText = linePlaybackSpeech(line, dialog.targetLanguage, dialog.sourceLanguage).trim()
    if (!speechText) {
      failedIds.push(line.id)
      continue
    }
    try {
      const who = voiceSpeaker(line)
      const speakerIdx = speakerSlot(dialog, who)
      const voice = getSpeakerVoice(dialog, who)
      const tts = await speakLine(dialog, line.id, speechText, voice, speakerIdx)
      const audioUrl = await uploadLineAudio(tts.audioBase64, dialogId, line.id)
      generated++
      const sections = dialog.sections.map((sec) => ({
        ...sec,
        lines: sec.lines.map((l) =>
          l.id === line.id ? lineWithVoice(l, audioUrl, voice, tts, tts.wordTimes, passId) : l,
        ),
      }))
      const updated = await updateDialog(dialogId, userId, { sections })
      if (updated) dialog = updated
    } catch {
      failedIds.push(line.id)
    }
  }

  const reportedFailed = passId ? failedIds : [...new Set([...failedIds, ...freshIds])]
  return { dialog, generated, skipped: picked.skipped, failedIds: reportedFailed, freshIds, capped: false }
}

/** Ersetzt Audio nur für einen Sprecher (z. B. nach Stimm-/Geschlechtsänderung). */
export async function regenerateSpeakerAudio(
  dialogId: string,
  userId: string,
  speaker: string,
): Promise<{ dialog: Dialog; generated: number }> {
  let dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Dialog nicht gefunden.')

  dialog = await ensureSpeakerVoicesOnDialog(dialogId, userId, dialog)
  const speakerIdx = speakerSlot(dialog, speaker)
  const voice = getSpeakerVoice(dialog, speaker)

  let generated = 0
  const now = Date.now()
  for (const section of dialog.sections) {
    for (const line of section.lines) {
      if (!lineBelongsToSpeaker(line, speaker)) continue
      if (inferDialogLineKind(line) === 'action') continue
      const speechText = linePlaybackSpeech(line, dialog.targetLanguage, dialog.sourceLanguage)
      if (!speechText) continue
      if (lineFreshThisPass(line, { now })) continue

      const tts = await speakLine(dialog, line.id, speechText, voice, speakerIdx)
      const audioUrl = await uploadLineAudio(tts.audioBase64, dialogId, line.id)
      generated++

      const sections = dialog.sections.map((sec) => ({
        ...sec,
        lines: sec.lines.map((l) => (l.id === line.id ? lineWithVoice(l, audioUrl, voice, tts, tts.wordTimes) : l)),
      }))
      const updated = await updateDialog(dialogId, userId, { sections })
      if (updated) dialog = updated
    }
  }

  return { dialog, generated }
}
