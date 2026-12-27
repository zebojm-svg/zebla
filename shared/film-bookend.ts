import type { DialogLine } from './types.js'
import type { FilmStoryboard } from './film-storyboard.js'
import { closeUpsOf } from './film-close-ups.js'
import { figureTemplateUrl } from './film-figure-card.js'

/** Vorspann und Abspann, derselbe Satz im Abspielen und im MP4. */

export const BOOKEND_EN =
  'You like to learn languages in an easy and fun way? Watch videos on zebotools.ch and find many more useful materials to learn any language you want.'

export const BOOKEND_CREDITS = 'Mehr auf zebotools.ch'

export const BOOKEND_INTRO_SEC = 5
export const BOOKEND_END_SEC = 2.5

export function filmShowsBookends(value: boolean | undefined): boolean {
  return value !== false
}

/** Wie lange jede Figur im Vorspann zu sehen ist (Sekunden). Die Karten überlappen sich. */
export const CAST_CARD_SEC = 1.7

export type CastCard = { name: string; url: string }

/**
 * Die Figuren für den Vorspann, in der Reihenfolge ihres ersten Auftritts. Bild: die erste
 * gemalte Nahaufnahme der Figur (Porträt vor weichem Hintergrund), sonst die Figurenkarte.
 * Wer kein Bild hat (Erzähler, Display), kommt nicht vor.
 */
export function castRollOf(
  dialog: { sections: Array<{ lines: DialogLine[] }> } & Parameters<typeof figureTemplateUrl>[0],
  board: FilmStoryboard | null,
): CastCard[] {
  const seen = new Set<string>()
  const cards: CastCard[] = []
  const closeUps = board ? closeUpsOf(board).filter((c) => c.url && !c.failed) : []
  for (const line of dialog.sections.flatMap((section) => section.lines)) {
    const name = (line.speaker ?? '').trim()
    if (!name || seen.has(name) || line.kind === 'narrator') continue
    seen.add(name)
    const url = closeUps.find((c) => c.figur === name)?.url || figureTemplateUrl(dialog, name)
    if (url) cards.push({ name, url })
    if (cards.length >= 8) break
  }
  return cards
}
