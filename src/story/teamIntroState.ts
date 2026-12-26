/** Ob die Lehrperson die Team-Vorstellung schon gesehen hat, und ein Weg, sie wieder zu öffnen. */
const KEY = 'zebla.teamIntro.v1'
const OPEN_EVENT = 'zebla:team-intro'

export function teamIntroSeen(): boolean {
  try {
    return window.localStorage.getItem(KEY) === '1'
  } catch {
    return true
  }
}

export function markTeamIntroSeen(): void {
  try {
    window.localStorage.setItem(KEY, '1')
  } catch {
    // ohne Speicher erscheint die Vorstellung halt wieder
  }
}

export function openTeamIntro(): void {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

export function onTeamIntroOpen(fn: () => void): () => void {
  window.addEventListener(OPEN_EVENT, fn)
  return () => window.removeEventListener(OPEN_EVENT, fn)
}
