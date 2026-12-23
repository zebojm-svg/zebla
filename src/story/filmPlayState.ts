import type { Dialog } from '../../shared/types'
import { isFilmStoryboard, normalizeFilmStoryboard } from '../../shared/film-storyboard'
import { watchPicture } from '../../shared/film-stage-scene'

/** Was beim Abspielen schon da ist: Zeilen, gesprochene Zeilen, Bilder. */
export type FilmPlayState = { lines: number; spoken: number; pictures: number }

export function filmPlayState(dialog: Dialog): FilmPlayState {
  let lines = 0
  let spoken = 0
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (line.kind === 'action') continue
      lines += 1
      if (line.audioUrl) spoken += 1
    }
  }
  const urls = new Set<string>()
  if (isFilmStoryboard(dialog.filmStoryboard)) {
    const board = normalizeFilmStoryboard(dialog.filmStoryboard)
    for (const panel of board.panels) {
      try {
        const url = watchPicture(dialog, board, panel).url
        if (url) urls.add(url)
      } catch {
        /* ein kaputtes Bild zählt nicht */
      }
    }
  }
  return { lines, spoken, pictures: urls.size }
}
