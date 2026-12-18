/**
 * Kamera-Regie: ein Text-Aufruf für die ganze Geschichte.
 */

import { regieJson } from './ai.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import {
  CAMERA_SHOT_RULES,
  handShotOnLine,
  isStageShotPlan,
  normalizeStageShotPlan,
  shotWorldsOf,
  storyTextForShots,
  type CameraShot,
  type StageShotPlan,
} from '../shared/film-kamera-regie.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import type { Dialog } from '../shared/types.js'

const SYSTEM = [
  'Du bist die Kamera-Regie einer Bildergeschichte. Antworte nur als JSON:',
  '{"zeilen":[{"id":"...","einstellung":"totale|halbnah|nah|ding|mimik|schwenk|zoom","a":"...","b":"...","thing":"...","mood":"spricht|hoert|denkt","von":"...","nach":"...","auf":"...","richtung":"rein|raus"}],"gesichter":[{"szene":"1","name":"...","mood":"spricht|hoert|denkt"}]}',
  'Eine Zeile je id, dieselbe Reihenfolge. Variiere. Nicht fast nur mimik spricht.',
  CAMERA_SHOT_RULES,
].join('\n')

function boardOf(dialog: Dialog): FilmStoryboard {
  if (!isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return normalizeFilmStoryboard(dialog.filmStoryboard)
}

async function saveShotPlan(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  plan: StageShotPlan,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const updated = await updateDialog(dialogId, userId, { stageShotPlan: plan }, profile)
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Die Kamera-Regie konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Ein Text-Aufruf für die ganze Geschichte. Handwahl bleibt. */
export async function readFilmShotPlan(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Kein Storyboard.')
  const board = boardOf(dialog)
  const { lines, worlds } = shotWorldsOf(dialog, board)
  if (!lines.length) throw new Error('Die Geschichte hat keine Zeilen für die Kamera.')
  const told = storyTextForShots(dialog, board)
  const ask = () =>
    regieJson<{ zeilen?: unknown; gesichter?: unknown }>(SYSTEM, told, [], {
      temperature: 0.2,
      timeoutMs: TEXT_AI_TIMEOUT_MS,
    })
  let raw: { zeilen?: unknown; gesichter?: unknown } | undefined
  let reason = 'Die Antwort hatte keine Zeilen.'
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const answer = await ask()
      const zeilen = Array.isArray(answer?.zeilen)
        ? answer.zeilen
        : answer && typeof answer === 'object' && Array.isArray((answer as { lines?: unknown }).lines)
          ? (answer as { lines: unknown[] }).lines
          : []
      if (zeilen.length) {
        raw = { zeilen, gesichter: answer?.gesichter }
        reason = ''
        break
      }
      const keys =
        answer && typeof answer === 'object' ? Object.keys(answer as object).slice(0, 6).join(', ') : ''
      reason = keys ? `Die Antwort hatte keine Zeilen (${keys}).` : 'Die Antwort hatte keine Zeilen.'
    } catch (err) {
      reason = err instanceof Error && err.message.trim() ? err.message : 'Die Kamera-Regie liess sich nicht lesen.'
    }
  }
  if (!raw?.zeilen || !Array.isArray(raw.zeilen) || !raw.zeilen.length) {
    throw new Error(`Die Kamera-Regie liess sich nicht lesen. ${reason}`)
  }
  const previous = isStageShotPlan(dialog.stageShotPlan) ? dialog.stageShotPlan : undefined
  const plan = normalizeStageShotPlan(raw, lines, worlds, previous)
  return saveShotPlan(dialogId, userId, profile, plan)
}

export async function saveFilmShotLine(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  lineId: string,
  shot: CameraShot,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Kein Storyboard.')
  boardOf(dialog)
  const previous = isStageShotPlan(dialog.stageShotPlan) ? dialog.stageShotPlan : undefined
  return saveShotPlan(dialogId, userId, profile, handShotOnLine(previous, lineId, shot))
}
