/**
 * Vorschlag pro Zeile: Ort, wer vorkommt, Stehen oder Sitzen.
 * Einfache Regeln, keine KI. Wer schon gezogen hat, bleibt, bis er
 * den Vorschlag für dieses eine Bild nochmals holt.
 */

import { sameFigureName } from './film-figure-sheet.js'
import { lineStoryText } from './film-dialog-native.js'
import { uniqueNames } from './film-stage-beautify.js'
import {
  defaultPlacementY,
  lineForFilmPanel,
  type FilmPlacement,
  type FilmStoryboardPanel,
} from './film-storyboard.js'
import { inferDialogLineKind, isNarratorName, isStageSpeaker, type Dialog } from './types.js'

export type SuggestedPerson = {
  name: string
  pose: 'steht' | 'sitzt'
}

const SITTING = /sitz|setzt|setzen/i

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function nameInText(text: string, name: string): boolean {
  const trimmed = name.trim()
  if (trimmed.length < 2) return false
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, 'iu')
  return re.test(text)
}

function poseIn(text: string): 'steht' | 'sitzt' {
  return SITTING.test(text) ? 'sitzt' : 'steht'
}

export function stageLineInput(
  dialog: Pick<Dialog, 'sections'>,
  panels: FilmStoryboardPanel[],
  panel: FilmStoryboardPanel,
): { lineText: string; speaker: string } {
  const peers = panels.filter((item) => item.sceneId === panel.sceneId)
  const line = lineForFilmPanel(panel, dialog, peers)
  if (!line) return { lineText: panel.caption, speaker: '' }
  const kind = inferDialogLineKind(line)
  return {
    lineText: lineStoryText(line),
    speaker: kind === 'speech' ? line.speaker : '',
  }
}

export function stageCastNames(names: string[]): string[] {
  return uniqueNames(names).filter((name) => !isStageSpeaker(name) && !isNarratorName(name))
}

/** Wer auf dieses Bild gehört, und ob die Person sitzt. */
export function suggestPeopleForLine(input: {
  lineText: string
  speaker?: string
  cast: string[]
}): SuggestedPerson[] {
  const cast = stageCastNames(input.cast)
  const lineText = input.lineText ?? ''
  const rawSpeaker = (input.speaker ?? '').trim()
  const speaker =
    rawSpeaker && !isStageSpeaker(rawSpeaker) && !isNarratorName(rawSpeaker)
      ? cast.find((name) => sameFigureName(name, rawSpeaker)) || rawSpeaker
      : ''
  const names: string[] = []
  if (speaker) names.push(speaker)
  for (const name of cast) {
    if (!nameInText(lineText, name)) continue
    if (names.some((have) => sameFigureName(have, name))) continue
    names.push(name)
  }
  const sentences = lineText
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean)
  return names.map((name) => {
    const about = sentences.filter((sentence) => nameInText(sentence, name))
    const blob = about.length ? about.join(' ') : sameFigureName(name, speaker) ? lineText : ''
    return { name, pose: poseIn(blob) }
  })
}

export function stageSuggestionDe(placeLabel: string, people: SuggestedPerson[]): string {
  const who = people.map((person) => `${person.name} ${person.pose}`).join(', ')
  const place = placeLabel.trim() || 'Ort'
  return who ? `${place} · ${who}` : place
}

export function panelShouldTakeSuggestion(
  panel: { placements: Array<{ layoutLocked?: boolean }> },
  onePanel: boolean,
): boolean {
  if (onePanel) return true
  return !panel.placements.some((pl) => pl.layoutLocked)
}

type PoseCut = { imageUrl: string; assetId: string }

/** Personen und das leere Raumbild auf dieses eine Bild legen. Der Rest bleibt. */
export function applyStageSuggestion<T extends FilmStoryboardPanel>(
  panel: T,
  input: {
    people: SuggestedPerson[]
    roomUrl?: string
    cuts?: Array<{ name: string; steht?: PoseCut; sitzt?: PoseCut }>
  },
): T {
  const people = input.people
  const placements: FilmPlacement[] = people.map((person, index) => {
    const cuts = (input.cuts ?? []).find((item) => sameFigureName(item.name, person.name))
    const chosen = person.pose === 'sitzt' ? cuts?.sitzt ?? cuts?.steht : cuts?.steht
    const previous = panel.placements.find((pl) => sameFigureName(pl.name, person.name))
    const count = Math.max(1, people.length)
    const x = count === 1 ? 50 : Math.round(28 + (index / (count - 1)) * 44)
    return {
      name: person.name,
      poseId: person.pose === 'sitzt' ? 'sitting' : 'standing-front',
      poseHint: person.pose,
      depth: 'mid',
      x,
      y: defaultPlacementY('mid'),
      scale: 0.78,
      flip: false,
      libraryAssetId: chosen?.assetId,
      imageUrl: chosen?.imageUrl,
      match: chosen?.imageUrl ? 'reuse' : 'missing',
      matchNoteDe: chosen?.imageUrl ? 'Figurenbogen.' : 'Noch kein Figurenbogen.',
      ...(typeof previous?.action === 'string' ? { action: previous.action } : {}),
    }
  })
  const roomUrl = input.roomUrl?.trim()
  return {
    ...panel,
    placements,
    background: roomUrl
      ? {
          ...panel.background,
          imageUrl: roomUrl,
          match: 'reuse',
          matchNoteDe: 'Leeres Bild dieses Ortes.',
        }
      : panel.background,
  }
}
