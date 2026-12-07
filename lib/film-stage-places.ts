/**
 * Orte aus der Geschichte vorschlagen und auf die Bilder legen.
 * Der Vorschlag schreibt nichts. Erst das Übernehmen wechselt den Ort.
 */

import { chatJson } from './ai.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { lineStoryText } from '../shared/film-dialog-native.js'
import {
  clipPlaceLabel,
  newPlaceKey,
  normalizePlaceList,
  normalizeProposal,
  placesFromProposal,
  stageCatalog,
  type PlaceProposal,
  type StagePlaceRef,
} from '../shared/film-stage-places.js'
import { panelWithPlace } from '../shared/film-stage-rooms.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { inferDialogLineKind, type Dialog } from '../shared/types.js'

const PLACE_SYSTEM =
  'Du liest eine Geschichte und nennst ihre Orte. Antworte nur als JSON: {"places":[{"name":"kurzer Ortsname","sectionIds":["id"]}]}. Jeder Abschnitt gehört zu genau einem Ort. Der Name kommt aus der Geschichte, zum Beispiel «Park mit Holzbank» oder «Ramos Küche». Keine feste Liste und keine Typen. Draussen bleibt draussen, drinnen bleibt drinnen. Beschreibe den Ort, nicht die Personen. Keine Erklärung.'

function storyForPlaces(dialog: Dialog): string {
  const sections = dialog.sections
    .map((section) => {
      const lines = section.lines
        .map((line) => {
          const kind = inferDialogLineKind(line)
          const who = kind === 'narrator' ? 'Erzähler' : kind === 'action' ? 'Handlung' : line.speaker
          return `${who}: ${lineStoryText(line)}`
        })
        .join('\n')
      return `Abschnitt ${section.id} — ${section.title}\n${lines}`
    })
    .join('\n\n')
  return `Titel: ${dialog.title}\n\n${sections}`
}

async function loadBoard(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog || !isFilmStoryboard(dialog.filmStoryboard)) throw new Error('Kein Storyboard.')
  return { dialog, board: normalizeFilmStoryboard(dialog.filmStoryboard) }
}

function relabelRooms(dialog: Dialog, places: StagePlaceRef[]): Dialog['stageRooms'] {
  return (dialog.stageRooms ?? []).map((room) => {
    const place = places.find((item) => item.key === room.key)
    return place ? { ...room, label: place.label } : room
  })
}

/** Eine Text-Antwort. Die Bilder bleiben, bis sie übernommen wird. */
export async function suggestStagePlaces(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ proposal: PlaceProposal[] }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  if (!dialog.sections.length) throw new Error('Die Geschichte hat noch keine Abschnitte.')
  try {
    const raw = await chatJson<{ places?: Array<{ name?: string; sectionIds?: string[] }> }>(
      PLACE_SYSTEM,
      storyForPlaces(dialog),
      { temperature: 0.2 },
    )
    return { proposal: normalizeProposal(raw.places, dialog.sections) }
  } catch (err) {
    throw new Error(err instanceof Error ? err.message : 'Die Orte liessen sich nicht lesen.', { cause: err })
  }
}

/** Bestätigte Orte auf die Bilder legen. Der Hintergrund wechselt mit. */
export async function applyStagePlaces(
  dialogId: string,
  userId: string,
  proposal: Array<{ name?: string; sectionIds?: string[] }>,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  const clean = normalizeProposal(proposal, dialog.sections)
  if (!clean.length) throw new Error('Keine Orte zum Übernehmen.')
  const places = placesFromProposal(clean)
  const bySection = new Map<string, StagePlaceRef>()
  clean.forEach((item, index) => {
    const place = places[index]
    if (!place) return
    for (const id of item.sectionIds) bySection.set(id, place)
  })
  const rooms = relabelRooms(dialog, places)
  const panels = board.panels.map((panel) => {
    const place = bySection.get(panel.sectionId)
    return place ? panelWithPlace(panel, place, rooms) : panel
  })
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      stagePlaces: places,
      stageRooms: rooms,
      filmStoryboard: normalizeFilmStoryboard({ ...board, panels, updatedAt: new Date().toISOString() }),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Die Orte konnten nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Liste ändern: umbenennen, zusammenlegen, dazufügen. Bilder nur beim Zusammenlegen. */
export async function saveStagePlaceList(
  dialogId: string,
  userId: string,
  places: StagePlaceRef[],
  profile?: UserProfile | null,
  merge?: { from: string; into: string },
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  const next = normalizePlaceList(places)
  if (!next.length) throw new Error('Mindestens ein Ort.')
  const target = merge ? next.find((place) => place.key === merge.into) : undefined
  if (merge && !target) throw new Error('Diesen Ort gibt es nicht.')
  const rooms = relabelRooms(dialog, next)
  const panels = board.panels.map((panel) => {
    if (merge && target && panel.stagePlaceKey === merge.from) return panelWithPlace(panel, target, rooms)
    const place = next.find((item) => item.key === panel.stagePlaceKey)
    if (!place || place.label === panel.settingHint) return panel
    return {
      ...panel,
      settingHint: place.label,
      background: { ...panel.background, hint: place.label },
    }
  })
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      stagePlaces: next,
      stageRooms: rooms,
      filmStoryboard: normalizeFilmStoryboard({ ...board, panels, updatedAt: new Date().toISOString() }),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Die Orte konnten nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}

/** Ein Bild bekommt einen Ort. Der Hintergrund wechselt mit. */
export async function setStagePanelPlace(
  dialogId: string,
  userId: string,
  panelId: string,
  input: { placeKey?: string; label?: string },
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadBoard(dialogId, userId, profile)
  const panel = board.panels.find((item) => item.id === panelId)
  if (!panel) throw new Error('Dieses Bild gibt es nicht.')
  let places = stageCatalog(dialog)
  const wantedKey = input.placeKey?.trim()
  const wantedLabel = input.label?.trim()
  let place = wantedKey ? places.find((item) => item.key === wantedKey) : undefined
  if (!place && wantedLabel) {
    const label = clipPlaceLabel(wantedLabel)
    place = places.find((item) => item.label.toLowerCase() === label.toLowerCase())
    if (!place) {
      place = { key: newPlaceKey(label, places.map((item) => item.key)), label }
      places = [...places, place]
    }
  }
  if (!place) throw new Error('Diesen Ort gibt es nicht.')
  const rooms = relabelRooms(dialog, places)
  const panels = board.panels.map((item) => (item.id === panelId ? panelWithPlace(item, place, rooms) : item))
  const updated = await updateDialog(
    dialogId,
    userId,
    {
      stagePlaces: normalizePlaceList(places),
      stageRooms: rooms,
      filmStoryboard: normalizeFilmStoryboard({ ...board, panels, updatedAt: new Date().toISOString() }),
    },
    profile,
  )
  if (!updated || !isFilmStoryboard(updated.filmStoryboard)) {
    throw new Error('Der Ort konnte nicht gespeichert werden.')
  }
  return { dialog: updated, board: normalizeFilmStoryboard(updated.filmStoryboard) }
}
