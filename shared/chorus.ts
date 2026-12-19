/**
 * Chor: «Alle zusammen» spricht mit allen Stimmen der Szene, nicht mit einer Männerstimme.
 */
import { scenePlanRows } from './film-stage-plan.js'
import {
  dialogSpeakers,
  isFilmStoryboard,
  normalizeFilmStoryboard,
  panelForDialogLine,
} from './film-storyboard.js'
import { matchSpeakerName } from './speakers.js'
import {
  inferDialogLineKind,
  isGroupSpeaker,
  isNarratorName,
  isStageSpeaker,
  type Dialog,
  type DialogLine,
} from './types.js'

export const JUGENDLICHE_DIALOG_ID = 'ZjHRJouvWI33PAGFOfQI'
export const CHORUS_MAX_OFFSET_SEC = 0.12

function isPersonName(name?: string): boolean {
  const t = (name || '').trim()
  if (!t || t === 'Figur') return false
  return !isStageSpeaker(t) && !isNarratorName(t) && !isGroupSpeaker(t)
}

function speechPeople(names: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of names) {
    if (!isPersonName(raw)) continue
    const name = raw.trim()
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

function peopleInSection(dialog: Dialog, lineId: string): string[] {
  const section = dialog.sections.find((item) => item.lines.some((line) => line.id === lineId))
  if (!section) return []
  return speechPeople(
    section.lines
      .filter((line) => inferDialogLineKind(line) === 'speech')
      .map((line) => line.speaker),
  )
}

function peopleOnScenePlan(dialog: Dialog, lineId: string): string[] {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return []
  const board = normalizeFilmStoryboard(dialog.filmStoryboard)
  const panel = panelForDialogLine(board, lineId, dialog)
  if (!panel) return []
  const row = scenePlanRows(dialog, board).rows.find((item) => item.panelId === panel.id)
  return speechPeople((row?.people ?? []).map((person) => person.name))
}

/** Wer den Chor-Satz mitspricht: Szenenplan, sonst die Szene, sonst die Geschichte. Kein Erzähler. */
export function chorusSpeakers(dialog: Dialog, line: Pick<DialogLine, 'id' | 'speaker' | 'kind' | 'text' | 'cueImage'>): string[] {
  if (!isGroupSpeaker(line.speaker) || inferDialogLineKind(line) !== 'speech') return []
  const fromPlan = peopleOnScenePlan(dialog, line.id)
  if (fromPlan.length) return fromPlan
  const fromSection = peopleInSection(dialog, line.id)
  if (fromSection.length) return fromSection
  return dialogSpeakers(dialog)
}

export function chorusVoiceMix(index: number, count: number): { delaySec: number; gain: number } {
  if (count <= 1) return { delaySec: 0, gain: 1 }
  const delaySec = (index / (count - 1)) * CHORUS_MAX_OFFSET_SEC
  const wobble = 1 + ((index % 3) - 1) * 0.08
  return { delaySec, gain: (0.92 / count) * wobble }
}

export function chorusTakesReady(
  line: Pick<DialogLine, 'audioUrl' | 'chorusAudio'>,
  speakers: string[],
): boolean {
  if (speakers.length < 2) return Boolean(line.audioUrl)
  const takes = line.chorusAudio ?? []
  return speakers.every((name, index) => {
    const take = takes.find((item) => matchSpeakerName(item.speaker, name) && item.audioUrl)
    if (take) return true
    return index === 0 && Boolean(line.audioUrl)
  })
}

export function spokenVoiceCount(dialog: Dialog, line: DialogLine): number {
  const members = chorusSpeakers(dialog, line)
  return members.length >= 2 ? members.length : 1
}

export function missingChorusNames(dialog: Dialog, line: DialogLine): string[] {
  const members = chorusSpeakers(dialog, line)
  if (members.length < 2) return []
  const takes = line.chorusAudio ?? []
  return members.filter((name, index) => {
    if (takes.some((item) => matchSpeakerName(item.speaker, name) && item.audioUrl)) return false
    if (index === 0 && line.audioUrl) return false
    return true
  })
}
