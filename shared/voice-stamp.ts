import { PARK_DIALOG_ID } from './film-figure-look.js'
import { lineSpeechText } from './line-speech.js'
import { lookupSpeakerRecord, spokenSpeakerName } from './speakers.js'
import { inferDialogLineKind, type Dialog, type DialogLine } from './types.js'

export interface AudioVoiceStamp {
  voiceName: string
  promptHash: string
}

/** Dieselbe Person, derselbe Satz. Keine Stimmung, die den Klang pro Zeile ändert. */
export function stableVoicePrompt(gender: 'male' | 'female', stored?: string): string {
  const text = stored?.trim()
  if (text) return text
  return gender === 'male'
    ? 'same person every line, calm clear male voice'
    : 'same person every line, calm clear female voice'
}

export function voicePromptHash(prompt: string): string {
  let hash = 5381
  const text = prompt.trim()
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash, 33) ^ text.charCodeAt(i)
  return (hash >>> 0).toString(16)
}

export function lineAudioVoice(
  voiceName: string,
  gender: 'male' | 'female',
  storedPrompt?: string,
): AudioVoiceStamp {
  return {
    voiceName,
    promptHash: voicePromptHash(stableVoicePrompt(gender, storedPrompt)),
  }
}

function expectedStamp(dialog: Dialog, line: DialogLine): AudioVoiceStamp | null {
  const who = spokenSpeakerName(line) || line.speaker
  const stored = lookupSpeakerRecord(dialog.speakerVoices, who)
  if (!stored?.voiceName) return null
  const gender = stored.gender === 'female' ? 'female' : 'male'
  return lineAudioVoice(stored.voiceName, gender, stored.voicePrompt)
}

function isParkOpening(dialog: Dialog, line: DialogLine): boolean {
  if (dialog.id !== PARK_DIALOG_ID) return false
  for (const section of dialog.sections ?? []) {
    for (const item of section.lines ?? []) {
      if (inferDialogLineKind(item) === 'action') continue
      return item.id === line.id
    }
  }
  return false
}

/** true, wenn die Zeile gesprochen wird und die gespeicherte Stimme fehlt oder nicht zur Person passt. */
export function lineHasStaleVoice(dialog: Dialog, line: DialogLine): boolean {
  if (inferDialogLineKind(line) === 'action') return false
  const speech = lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()
  if (!speech) return false
  if (line.audioPace === 'slow') return true
  if (isParkOpening(dialog, line) && line.audioUrl && line.audioPace !== 'ok') return true
  const expected = expectedStamp(dialog, line)
  const stamp = line.audioVoice
  if (!expected) return true
  if (!stamp?.voiceName || !stamp.promptHash) return true
  return stamp.voiceName !== expected.voiceName || stamp.promptHash !== expected.promptHash
}

export function staleVoiceLineIds(dialog: Dialog): string[] {
  const ids: string[] = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (lineHasStaleVoice(dialog, line)) ids.push(line.id)
    }
  }
  return ids
}
