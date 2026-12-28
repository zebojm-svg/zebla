/**
 * Nahaufnahmen: Spricht eine Figur, zeigt der Film sie nah vor dem verschwommenen Raum, mit einem
 * übertriebenen Ausdruck. Gleicher Ausdruck derselben Figur in derselben Szene = dasselbe Bild.
 * Beim Erzähler bleibt die Totale. Gespeichert am Szenen-Grundbild (stageCloseUps).
 */
import type { FilmStoryboard } from './film-storyboard.js'
import type { WatchStill } from './film-stage-scene.js'
import { PRICE_RAPPEN } from './price-table.js'

export type CloseUp = {
  id: string
  figur: string
  /** Kurz auf Deutsch, zum Anzeigen. */
  ausdruck: string
  /** Auftrag an die Bild-KI (Englisch). */
  prompt: string
  /** Die Zeilen, in denen diese Nahaufnahme läuft. */
  lineIds: string[]
  url?: string
  /** Prüfung abgelehnt oder verworfen: Diese Zeilen zeigen die Totale. */
  failed?: boolean
  warum?: string
}

export function closeUpsOf(board: FilmStoryboard | null | undefined): CloseUp[] {
  return (board?.panels ?? []).flatMap((panel) => panel.stageCloseUps ?? [])
}

/**
 * Beim Abspielen: die Nahaufnahme dieser Zeile, falls gemalt.
 * Hat die Regie für genau diese Zeile ein eigenes Bild gemalt (z. B. mit Gedankenblase), zeigt der Film dieses.
 */
export function closeUpForLine(board: FilmStoryboard | null | undefined, lineId: string | undefined): CloseUp | undefined {
  if (!lineId) return undefined
  const ownCopy = (board?.panels ?? []).some((panel) =>
    (panel.stageViewShots ?? []).some((view) => view.copy && view.url && !view.failed && view.lineId === lineId),
  )
  if (ownCopy) return undefined
  return closeUpsOf(board).find((item) => item.url && !item.failed && item.lineIds.includes(lineId))
}

export function closeUpStill(closeUp: CloseUp): WatchStill {
  return { url: closeUp.url!, frame: { kind: 'schulter', name: closeUp.figur, x: 0, y: 0, w: 1, h: 1 } }
}

export const closeUpCostRappen = (): number => PRICE_RAPPEN.imageLite1k + PRICE_RAPPEN.regieVision + PRICE_RAPPEN.paintReview

/** Geschätzte Kosten einer Szene: Plan, falls nötig, und die Bilder (ein Versuch, selten ein zweiter). */
export function closeUpSceneCostRappen(planned: boolean, pictures: number): number {
  return Math.round(((planned ? 0 : PRICE_RAPPEN.textFlash) + pictures * closeUpCostRappen()) * 10) / 10
}

export function openCloseUps(list: CloseUp[] | undefined): CloseUp[] {
  return (list ?? []).filter((item) => !item.url && !item.failed)
}

type SceneLike = {
  sections: Array<{ lines: Array<{ id: string; speaker?: string; kind?: string }> }>
}

const NOT_A_FIGURE = /^(erzähler|erzählerin|narrator|beide|alle|handy|display|telefon)$/i

/** Gesprochene Zeilen von Figuren in einer Szene (Liste der Panels dieser Szene). */
export function figureLinesOf(dialog: SceneLike, board: FilmStoryboard, panelIds: string[]): string[] {
  const ids = new Set(board.panels.filter((panel) => panelIds.includes(panel.id)).flatMap((panel) => panel.lineIds ?? []))
  return dialog.sections
    .flatMap((section) => section.lines)
    .filter((line) => ids.has(line.id) && line.speaker?.trim() && !NOT_A_FIGURE.test(line.speaker.trim()))
    .map((line) => line.id)
}

/** Vor dem Plan geschätzt: etwa ein Bild auf zweieinhalb Zeilen, höchstens zehn. */
export function closeUpGuess(lineCount: number): number {
  return lineCount ? Math.min(10, Math.max(1, Math.ceil(lineCount / 2.5))) : 0
}
