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

const LANG_KEY = 'zebla.team.lang'

/**
 * Sprache des Teams: die in der Vorstellung gewählte, solange die Sprache der Oberfläche
 * seither nicht gewechselt hat; sonst die der Oberfläche (oder Deutsch).
 */
export function teamLangFor(uiLang: string): string {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LANG_KEY) ?? 'null') as { lang?: string; ui?: string } | null
    if (saved?.lang && saved.ui === uiLang) return saved.lang
  } catch {
    // nichts gespeichert
  }
  return uiLang || 'de'
}

export function setTeamLang(lang: string, uiLang: string): void {
  try {
    window.localStorage.setItem(LANG_KEY, JSON.stringify({ lang, ui: uiLang }))
  } catch {
    // egal
  }
}
