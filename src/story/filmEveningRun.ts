/**
 * Die zwei grossen Bild-Schritte ohne Knopf und ohne Kostenfrage: Vorbereiten (Plan, Aussehen,
 * Stil, Orte, Figurenkarten, Bühnen) und Grundbilder malen. FilmEvening und Daron nutzen sie.
 * Ein Fehler kommt als Error mit dem Namen des Teilschritts davor.
 */
import { api } from '../api/client'
import {
  grundbildMasters,
  looksToSuggest,
  mastersMissingPeople,
  placesToDraw,
  planAlreadyRead,
  sheetsToDraw,
  sheetsWithoutLook,
  styleSentenceToSave,
} from '../../shared/film-evening'
import { scenePlanRows } from '../../shared/film-stage-plan'
import { getStoryStylePrompt } from '../../shared/story-art-styles'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'

type OnUpdated = (dialog: Dialog, board: FilmStoryboard) => void

function withLabel(err: unknown, label: string, fallback: string): Error {
  const msg = err instanceof Error ? err.message : fallback
  return new Error(!label || msg.includes(label) ? msg : `${label}: ${msg}`)
}

export async function applyStagePlan(dialogId: string, nextDialog: Dialog, nextBoard: FilmStoryboard) {
  const rows = scenePlanRows(nextDialog, nextBoard).rows.map((row) => ({
    panelId: row.panelId,
    placeKey: row.placeKey,
    people: row.people.map((person) => ({
      name: person.name,
      pose: person.pose,
      action: person.action,
    })),
  }))
  return api.ai.filmStagePlanApply(dialogId, rows, true)
}

export async function runPrepare(opts: {
  dialog: Dialog
  board: FilmStoryboard | null
  styleId: string
  onUpdated: OnUpdated
  onStep: (text: string) => void
}): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, styleId, onUpdated, onStep } = opts
  let currentDialog = dialog
  let currentBoard = opts.board
  let label = 'Bilder planen'
  const ensureLooks = async () => {
    if (!sheetsWithoutLook(currentDialog, currentBoard).length) return
    label = 'Aussehen'
    if (looksToSuggest(currentDialog, currentBoard).length) {
      onStep('Aussehen …')
      const looks = await api.ai.filmStageLooks(dialog.id)
      currentDialog = looks.dialog
      onUpdated(currentDialog, currentBoard!)
    }
    const still = sheetsWithoutLook(currentDialog, currentBoard)
    if (still.length) {
      throw new Error(`Aussehen von ${still.join(' und ')} fehlt. Die Karte wurde nicht gemalt.`)
    }
  }
  try {
    if (!currentBoard) {
      onStep('Bilder planen …')
      const planned = await api.ai.filmStoryboard(dialog.id, false)
      currentDialog = planned.dialog
      currentBoard = planned.board
      onUpdated(currentDialog, currentBoard)
    }
    await ensureLooks()
    const styleSentence = styleSentenceToSave(currentDialog) ? getStoryStylePrompt(styleId) : ''
    const keepStyle = async (next: Dialog): Promise<Dialog> => {
      if (!styleSentence || next.stageStyleSentence?.trim()) return next
      const again = await api.ai.filmStageStyle(dialog.id, { sentence: styleSentence })
      return again.dialog.stageStyleSentence?.trim() ? again.dialog : { ...again.dialog, stageStyleSentence: styleSentence }
    }
    if (styleSentence) {
      label = 'Stil'
      onStep('Stil …')
      const styled = await api.ai.filmStageStyle(dialog.id, { sentence: styleSentence })
      currentDialog = await keepStyle(styled.dialog)
      onUpdated(currentDialog, currentBoard!)
    }
    if (!planAlreadyRead(currentDialog)) {
      label = 'Geschichte lesen'
      onStep('Geschichte lesen …')
      const read = await api.ai.filmStagePlanRead(dialog.id)
      currentDialog = read.dialog
      currentBoard = read.board
      onUpdated(currentDialog, currentBoard)
    }
    label = 'Kamera'
    onStep('Kamera …')
    const shots = await api.ai.filmStageShot(dialog.id)
    currentDialog = shots.dialog
    currentBoard = shots.board
    onUpdated(currentDialog, currentBoard)
    label = 'Regie'
    onStep('Regie …')
    const directed = await api.ai.filmRegie(dialog.id)
    currentDialog = directed.dialog
    currentBoard = directed.board ?? currentBoard
    onUpdated(currentDialog, currentBoard!)
    const places = placesToDraw(currentDialog)
    for (let i = 0; i < places.length; i++) {
      label = `Ort ${places[i]!.label}`
      onStep(`Ort ${i + 1} von ${places.length} …`)
      const drawn = await api.ai.filmStageRoom(dialog.id, places[i]!.key)
      currentDialog = await keepStyle(drawn.dialog)
      currentBoard = drawn.board
      onUpdated(currentDialog, currentBoard)
    }
    label = 'Figurenkarte'
    await ensureLooks()
    const names = sheetsToDraw(currentDialog, currentBoard)
    for (let i = 0; i < names.length; i++) {
      label = `Figurenkarte ${names[i]}`
      onStep(`Figurenkarte ${i + 1} von ${names.length} …`)
      const drawn = await api.ai.filmStageFigure(dialog.id, names[i]!)
      currentDialog = await keepStyle(drawn.dialog)
      currentBoard = drawn.board
      onUpdated(currentDialog, currentBoard)
    }
    label = 'Auf die Bühnen'
    onStep('Auf die Bühnen …')
    const applied = await applyStagePlan(dialog.id, currentDialog, currentBoard!)
    onUpdated(applied.dialog, applied.board)
    return { dialog: applied.dialog, board: applied.board }
  } catch (err) {
    throw withLabel(err, label, 'Das Vorbereiten ist stehen geblieben.')
  }
}

export async function runPaint(opts: {
  dialog: Dialog
  board: FilmStoryboard
  onUpdated: OnUpdated
  onStep: (text: string) => void
}): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, onUpdated, onStep } = opts
  const ids = grundbildMasters(dialog, opts.board)
  let picture = dialog
  let shown = opts.board
  let label = 'Grundbild'
  const markPeople = async (panelId: string, index: number, total: number) => {
    label = `Personen und Dinge, Grundbild ${index}`
    onStep(`Personen und Dinge, Grundbild ${index} von ${total} …`)
    try {
      const found = await api.ai.filmStageScenePeople(dialog.id, panelId)
      picture = found.dialog
      shown = found.board
    } catch (err) {
      const msg = err instanceof Error ? err.message : ''
      if (!msg.includes('niemand')) throw err
    }
  }
  try {
    for (let i = 0; i < ids.length; i++) {
      const panelId = ids[i]!
      label = `Grundbild ${i + 1}`
      onStep(`Grundbild ${i + 1} von ${ids.length} …`)
      const painted = await api.ai.filmStageSceneBeautify(dialog.id, panelId)
      picture = painted.dialog
      shown = painted.board
      const accepted = await api.ai.filmStageSceneBeautifyAccept(dialog.id, panelId)
      picture = accepted.dialog
      shown = accepted.board
      await markPeople(panelId, i + 1, ids.length)
      onUpdated(picture, shown)
    }
    const again = mastersMissingPeople(picture, shown).filter((id) => ids.includes(id))
    for (const panelId of again) {
      await markPeople(panelId, ids.indexOf(panelId) + 1, ids.length)
      onUpdated(picture, shown)
    }
    if (picture.regieVisionOn) {
      label = 'Regie'
      onStep('Regie schaut die Bilder an …')
      const seen = await api.ai.filmRegieVision(dialog.id)
      picture = seen.dialog
      shown = seen.board ?? shown
      onUpdated(picture, shown)
    }
    return { dialog: picture, board: shown }
  } catch (err) {
    throw withLabel(err, label, 'Das Grundbild ist stehen geblieben.')
  }
}
