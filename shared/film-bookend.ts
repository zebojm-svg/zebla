import type { DialogLine } from './types.js'
import type { FilmStoryboard } from './film-storyboard.js'
import { closeUpsOf } from './film-close-ups.js'
import { figureCardOf, figureTemplateUrl } from './film-figure-card.js'

/** Vorspann und Abspann, derselbe Satz im Abspielen und im MP4. */

export const BOOKEND_EN =
  'You like to learn languages in an easy and fun way? Watch videos on zebotools.ch and find many more useful materials to learn any language you want.'

export const BOOKEND_CREDITS = 'Mehr auf zebotools.ch'

/** Schwarzer Titel mit Zebla-Logo, bevor die Figuren kommen. */
export const BOOKEND_INTRO_SEC = 4
/** So lange bleibt das letzte Bild stehen, bevor es auf Schwarz blendet. */
export const BOOKEND_HOLD_SEC = 1
/** Schwarz mit Zebotools-Logo, die Musik läuft weiter. */
export const BOOKEND_END_SEC = 10
/** Danach werden Bild und Musik in dieser Zeit ausgeblendet. */
export const BOOKEND_FADE_SEC = 2

export function filmShowsBookends(value: boolean | undefined): boolean {
  return value !== false
}

/** Wie lange jede Figur im Vorspann zu sehen ist (Sekunden). Die Karten überlappen sich. */
export const CAST_CARD_SEC = 1.7

/**
 * focus: welcher Teil des Bildes im Hochformat zu sehen ist (CSS object-position).
 * portrait: das Bild ist eine Figurenkarte; zu sehen ist nur das grosse Gesicht links.
 */
export type CastCard = { name: string; url: string; focus?: string; portrait?: boolean; faceShare?: number }

/**
 * Die Figuren für den Vorspann, in der Reihenfolge ihres ersten Auftritts. Bild: das grosse
 * Porträt links auf der Figurenkarte (ganzes Gesicht, gerade). Ohne Karte die erste
 * Nahaufnahme; dort sitzt das Gesicht nicht immer in der Mitte.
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
    const cardUrl = figureCardOf(dialog.stageFigureCards, name)?.cardUrl?.trim()
    if (cardUrl) {
      const faceShare = figureCardOf(dialog.stageFigureCards, name)?.faceShare
      cards.push({ name, url: cardUrl, portrait: true, ...(faceShare ? { faceShare } : {}) })
    } else {
      const url = closeUps.find((c) => c.figur === name)?.url || figureTemplateUrl(dialog, name)
      if (url) cards.push({ name, url })
    }
    if (cards.length >= 8) break
  }
  return cards
}
