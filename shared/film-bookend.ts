/** Vorspann und Abspann, derselbe Satz im Abspielen und im MP4. */

export const BOOKEND_EN =
  'You like to learn languages in an easy and fun way? Watch videos on zebotools.ch and find many more useful materials to learn any language you want.'

export const BOOKEND_CREDITS = 'Mehr auf zebotools.ch'

export const BOOKEND_INTRO_SEC = 5
export const BOOKEND_END_SEC = 2.5

export function filmShowsBookends(value: boolean | undefined): boolean {
  return value !== false
}
