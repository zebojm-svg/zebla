import { isNarratorName } from '../../shared/types'

/** What the page shows. The stored name stays «Erzähler» so the story still knows the narrator. */
export function shownSpeaker(name: string | undefined, narrator: string): string {
  const trimmed = (name || '').trim()
  if (!trimmed) return ''
  if (isNarratorName(trimmed)) return narrator
  return trimmed
}
