/**
 * Stand auf den vier grossen Knöpfen. Nur zählen, nichts ändern.
 */

import { isFilmStoryboard } from './film-storyboard.js'
import { lookupSpeakerRecord, uniqueSpeakersInDialog } from './speakers.js'
import type { Dialog } from './types.js'

export function lineStatusDe(count: number): string {
  if (count <= 0) return 'noch keine Zeile'
  if (count === 1) return '1 Zeile'
  return `${count} Zeilen`
}

export function pictureStatusDe(beautified: number, total: number): string {
  if (total <= 0) return 'noch keine Bilder'
  return `${beautified} von ${total} verschönert`
}

export function voiceStatusDe(chosen: number, total: number): string {
  if (total <= 0) return 'noch keine Stimme'
  if (chosen >= total) return 'Stimmen gewählt'
  if (chosen <= 0) return 'Stimmen fehlen'
  return `${chosen} von ${total} Stimmen`
}

export function playStatusDe(canPlay: boolean): string {
  return canPlay ? 'kann abspielen' : 'noch nichts zum Abspielen'
}

export function filmStepStatus(dialog: Dialog): {
  lines: string
  pictures: string
  voices: string
  play: string
} {
  const lineCount = dialog.sections.reduce((sum, section) => sum + section.lines.length, 0)
  const panels = isFilmStoryboard(dialog.filmStoryboard) ? dialog.filmStoryboard.panels : []
  const beautified = panels.filter((panel) => Boolean(panel.stageBeautifyUrl?.trim())).length
  const canPlay = panels.some((panel) => Boolean(panel.stageBeautifyUrl?.trim() || panel.stillUrl?.trim()))
  const speakers = uniqueSpeakersInDialog(dialog)
  const chosen = speakers.filter((name) => {
    const voice = lookupSpeakerRecord(dialog.speakerVoices, name)
    const profile = lookupSpeakerRecord(dialog.speakerProfiles, name)
    return Boolean(voice?.voiceName?.trim() || profile?.voiceName?.trim())
  }).length
  return {
    lines: lineStatusDe(lineCount),
    pictures: pictureStatusDe(beautified, panels.length),
    voices: voiceStatusDe(chosen, speakers.length),
    play: playStatusDe(canPlay),
  }
}
