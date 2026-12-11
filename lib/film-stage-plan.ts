/**
 * Szenenplan lesen (ein Text-Aufruf) und auf die Bühnen legen.
 * Keine Bild-KI, keine Prüfschleife.
 */

import { chatJson } from './ai.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { lineStoryText } from '../shared/film-dialog-native.js'
import { inferDialogLineKind } from '../shared/types.js'
import { cutsFor } from './film-stage-suggest.js'
import {
  SCENE_PLAN_RULES,
  applyPlanToBoard,
  normalizeScenePlan,
  planLinesFromBoard,
  ruleScenePlan,
  stageStoryCast,
  storyTextForPlan,
  type ScenePlan,
  type ScenePlanRow,
} from '../shared/film-stage-plan.js'
import { stageCatalog } from '../shared/film-stage-places.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import type { Dialog } from '../shared/types.js'

const SYSTEM = [
  'Du planst eine Bildergeschichte. Antworte nur als JSON:',
  '{"bilder":[{"id":"...","ort":"...","personen":[{"name":"...","pose":"sitzt","handlung":"..."}]}]}',
  'Ein Eintrag je Bild, dieselbe Reihenfolge, dieselbe id.',
  'pose ist nur sitzt oder steht. handlung ist ein kurzer deutscher Satz, was die Person auf diesem Bild tut.',
  SCENE_PLAN_RULES,
].join('\n')

function speechTexts(dialog: Pick<Dialog, 'sections'>): string[] {
  const out: string[] = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (inferDialogLineKind(line) !== 'speech') continue
      const text = lineStoryText(line).trim()
      if (text) out.push(text)
    }
  }
  return out
}

function boardOf(dialog: Dialog): FilmStoryboard {
  if (!isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return normalizeFilmStoryboard(dialog.filmStoryboard)
}

function ruleOf(dialog: Dialog, board: FilmStoryboard) {
  const places = stageCatalog(dialog)
  const cast = stageStoryCast(dialog, board)
  return {
    places,
    cast,
    rows: ruleScenePlan({ lines: planLinesFromBoard(dialog, board), places, cast }),
  }
}

async function savePlan(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  plan: ScenePlan,
  board?: FilmStoryboard,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      stageScenePlan: plan,
      ...(board
        ? { filmStoryboard: normalizeFilmStoryboard({ ...board, updatedAt: new Date().toISOString() }) }
        : {}),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Der Szenenplan konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Ein Text-Aufruf für die ganze Geschichte. */
export async function readFilmScenePlan(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Kein Storyboard.')
  const board = boardOf(dialog)
  const { places, cast, rows } = ruleOf(dialog, board)
  let raw: { bilder?: unknown }
  try {
    raw = await chatJson<{ bilder?: unknown }>(SYSTEM, storyTextForPlan(dialog, board, places, cast), {
      temperature: 0.2,
    })
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Die Geschichte liess sich nicht lesen.')
  }
  if (!Array.isArray(raw.bilder) || !raw.bilder.length) {
    throw new Error('Die Geschichte liess sich nicht lesen.')
  }
  const plan: ScenePlan = {
    source: 'gelesen',
    rows: normalizeScenePlan(raw, rows, places, cast, speechTexts(dialog)),
  }
  return savePlan(dialogId, userId, profile, plan)
}

export async function saveFilmScenePlan(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  source: ScenePlan['source'],
  rows: ScenePlanRow[],
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Kein Storyboard.')
  const board = boardOf(dialog)
  const { places, cast, rows: rule } = ruleOf(dialog, board)
  const plan: ScenePlan = {
    source: source === 'gelesen' ? 'gelesen' : 'regel',
    rows: normalizeScenePlan({ bilder: rows.map((row) => ({ id: row.panelId, ort: row.placeKey, personen: row.people.map((person) => ({ name: person.name, pose: person.pose, handlung: person.action })) })) }, rule, places, cast, speechTexts(dialog)),
  }
  return savePlan(dialogId, userId, profile, plan)
}

/** Den Plan auf die Bühnen legen. Kein neuer KI-Aufruf. */
export async function applyFilmScenePlan(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  rows: ScenePlanRow[],
  includeTouched: boolean,
  onlyPanelIds?: string[],
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Kein Storyboard.')
  const board = boardOf(dialog)
  const { places, cast, rows: rule } = ruleOf(dialog, board)
  const planRows = normalizeScenePlan(
    {
      bilder: rows.map((row) => ({
        id: row.panelId,
        ort: row.placeKey,
        personen: row.people.map((person) => ({ name: person.name, pose: person.pose, handlung: person.action })),
      })),
    },
    rule,
    places,
    cast,
    speechTexts(dialog),
  )
  const source = dialog.stageScenePlan?.source === 'gelesen' ? 'gelesen' : 'regel'
  const panels = applyPlanToBoard(board.panels, planRows, places, dialog.stageRooms, (name) => cutsFor(dialog, name), {
    includeTouched,
    ...(onlyPanelIds?.length ? { onlyPanelIds } : {}),
  })
  return savePlan(dialogId, userId, profile, { source, rows: planRows }, { ...board, panels })
}
