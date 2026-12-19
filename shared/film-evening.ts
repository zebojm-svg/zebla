/**
 * Ein Abend: vorbereiten, anschauen, dann die Grundbilder.
 * Was schon da ist, bleibt. Keine Prüfschleife.
 */

import { appearanceText, storedLook } from './film-figure-look.js'
import { sameFigureName } from './film-figure-sheet.js'
import { uniqueNames } from './film-stage-beautify.js'
import { stageCatalog, type StagePlaceRef } from './film-stage-places.js'
import { roomPlateFor } from './film-stage-rooms.js'
import { sceneBaseUrl, stageSceneGroups } from './film-stage-scene.js'
import type { FilmStoryboard } from './film-storyboard.js'
import { getStoryStylePrompt } from './story-art-styles.js'
import { isGroupSpeaker, isNarratorName, isStageSpeaker, type Dialog } from './types.js'

export type EveningDialog = Pick<
  Dialog,
  | 'id'
  | 'sections'
  | 'filmInventory'
  | 'stageLooks'
  | 'stageFigures'
  | 'stagePlaces'
  | 'stageRooms'
  | 'stageScenePlan'
  | 'stageStyleSentence'
  | 'paintStyleId'
>

/** Sprung von «Bitte anschauen» zum Ort, zum Bogen oder zum Plan. */
export function eveningAnchor(kind: 'ort' | 'figur' | 'plan', key = ''): string {
  if (kind === 'plan') return 'zebla-plan'
  const slug = key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `zebla-${kind}-${slug || 'x'}`
}

export function eveningFigureNames(dialog: EveningDialog, board: FilmStoryboard | null): string[] {
  const names: string[] = []
  for (const person of dialog.filmInventory?.people ?? []) names.push(person.name)
  for (const panel of board?.panels ?? []) {
    for (const placed of panel.placements) names.push(placed.name)
  }
  // «Figur» ist der Platzhalter für ein Bild ohne bekannte Person, keine Person mit Aussehen und Bogen.
  return uniqueNames(names).filter(
    (name) => name !== 'Figur' && !isStageSpeaker(name) && !isNarratorName(name) && !isGroupSpeaker(name),
  )
}

/** Kein gespeicherter Satz und kein eingetragener Satz. Ein geleertes Feld bleibt leer. */
export function looksToSuggest(dialog: EveningDialog, board: FilmStoryboard | null): string[] {
  return eveningFigureNames(dialog, board).filter(
    (name) => !storedLook(dialog.stageLooks, name) && !appearanceText(dialog, name).trim(),
  )
}

export function placesToDraw(dialog: EveningDialog): StagePlaceRef[] {
  return stageCatalog(dialog).filter(
    (place) => place.label !== 'Ort' && !roomPlateFor(dialog.stageRooms, place.key),
  )
}

export function sheetsToDraw(dialog: EveningDialog, board: FilmStoryboard | null): string[] {
  return eveningFigureNames(dialog, board).filter((name) => {
    const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
    return !sheet?.sheetUrl?.trim()
  })
}

/** Bögen, für die der Aussehen-Satz noch fehlt. Die werden nicht gezeichnet. */
export function sheetsWithoutLook(dialog: EveningDialog, board: FilmStoryboard | null): string[] {
  return sheetsToDraw(dialog, board).filter((name) => !appearanceText(dialog, name).trim())
}

/** Leer: der Satz des gewählten Zeichenstils. Sonst nichts. */
export function styleSentenceToSave(dialog: EveningDialog): string {
  if (dialog.stageStyleSentence?.trim()) return ''
  return getStoryStylePrompt(dialog.paintStyleId)
}

export function planAlreadyRead(dialog: EveningDialog): boolean {
  return dialog.stageScenePlan?.source === 'gelesen'
}

/** Erstes Bild jeder Szene, das noch kein Grundbild hat. Eines pro Szene. */
export function grundbildMasters(dialog: EveningDialog, board: FilmStoryboard | null): string[] {
  if (!board) return []
  const ids: string[] = []
  for (const group of stageSceneGroups(dialog, board)) {
    const id = group.panelIds[0]
    if (!id || sceneBaseUrl(dialog, board, id)) continue
    ids.push(id)
  }
  return ids
}

export function hasGrundbild(dialog: EveningDialog, board: FilmStoryboard | null): boolean {
  if (!board) return false
  return board.panels.some((panel) => Boolean(sceneBaseUrl(dialog, board, panel.id)))
}

/** Knopf «Alles vorbereiten», solange noch kein Grundbild da ist und ein Schritt fehlt. */
export function prepareOpen(dialog: EveningDialog, board: FilmStoryboard | null): boolean {
  if (hasGrundbild(dialog, board)) return false
  if (!board) return true
  return Boolean(
    styleSentenceToSave(dialog) ||
      looksToSuggest(dialog, board).length ||
      placesToDraw(dialog).length ||
      sheetsToDraw(dialog, board).length ||
      !planAlreadyRead(dialog),
  )
}

/** Danach «Alle Grundbilder malen», eines pro Szene ohne Bild. */
export function readyToPaint(dialog: EveningDialog, board: FilmStoryboard | null): boolean {
  if (!board?.panels.length || prepareOpen(dialog, board)) return false
  return grundbildMasters(dialog, board).length > 0
}

/** «Bitte anschauen» bleibt, auch wenn die Grundbilder schon da sind. */
export function reviewOpen(dialog: EveningDialog, board: FilmStoryboard | null): boolean {
  if (!board?.panels.length || prepareOpen(dialog, board)) return false
  return true
}

/** Grundbilder, an denen Personen und Dinge noch fehlen. */
export function mastersMissingPeople(dialog: EveningDialog, board: FilmStoryboard | null): string[] {
  if (!board) return []
  const ids: string[] = []
  for (const group of stageSceneGroups(dialog, board)) {
    const id = group.panelIds[0]
    if (!id || !sceneBaseUrl(dialog, board, id)) continue
    const panel = board.panels.find((item) => item.id === id)
    if (!panel?.stagePeopleBoxes?.length) ids.push(id)
  }
  return ids
}
