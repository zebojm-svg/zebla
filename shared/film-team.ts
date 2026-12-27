/**
 * Das Produktionsteam: sieben Figuren, je eine für einen Teil des Films.
 * Daron hält alles zusammen und bleibt als Chat erreichbar.
 * Die Bilder liegen fest unter /team/<id>.webp und gelten für alle.
 */
import { TEAM_TEXT_DE, teamText, type TeamTextKey } from './film-team-texts.js'

export type TeamMemberId = 'daron' | 'sara' | 'lina' | 'kira' | 'noah' | 'maya' | 'leo'

export type TeamMember = {
  id: TeamMemberId
  name: string
  role: string
  avatar: string
  /** Wie sich die Figur in der Vorstellung meldet. */
  intro: string
}

const IDS: TeamMemberId[] = ['daron', 'sara', 'lina', 'kira', 'noah', 'maya', 'leo']

/** Rolle und Vorstellung auf Deutsch; in anderen Sprachen über teamRole und teamIntro. */
export const TEAM: TeamMember[] = IDS.map((id) => ({
  id,
  name: id[0].toUpperCase() + id.slice(1),
  role: TEAM_TEXT_DE[`role.${id}`],
  avatar: `/team/${id}.webp`,
  intro: TEAM_TEXT_DE[`intro.${id}`],
}))

export const TEAM_OUTRO = TEAM_TEXT_DE['intro.outro']

export function teamRole(id: TeamMemberId, lang: string): string {
  return teamText(lang, `role.${id}`)
}

export function teamIntro(id: TeamMemberId, lang: string): string {
  return teamText(lang, `intro.${id}`)
}

export function teamMember(id: TeamMemberId): TeamMember {
  return TEAM.find((m) => m.id === id) ?? TEAM[0]
}

/** Die Tabs im Seitenmenü eines Films. */
export type FilmTab = 'story' | 'dialog' | 'cast' | 'pictures' | 'mimic' | 'translate' | 'audio' | 'review' | 'practice'

export const TAB_MEMBER: Record<FilmTab, TeamMemberId> = {
  story: 'lina',
  dialog: 'lina',
  cast: 'kira',
  pictures: 'kira',
  mimic: 'kira',
  translate: 'maya',
  audio: 'noah',
  review: 'leo',
  practice: 'leo',
}

export type TabState = 'done' | 'open' | 'running' | 'stale' | 'error' | undefined

const HINT_KEYS: Record<FilmTab, [TeamTextKey, TeamTextKey]> = {
  story: ['hint.storyDone', 'hint.storyOpen'],
  dialog: ['hint.dialogDone', 'hint.dialogOpen'],
  cast: ['hint.cast', 'hint.cast'],
  pictures: ['hint.picturesDone', 'hint.picturesOpen'],
  mimic: ['hint.mimicDone', 'hint.mimicOpen'],
  translate: ['hint.translateDone', 'hint.translateOpen'],
  audio: ['hint.audioDone', 'hint.audioOpen'],
  review: ['hint.review', 'hint.review'],
  practice: ['hint.practice', 'hint.practice'],
}

/** Ein Satz der zuständigen Figur: was in diesem Tab zu tun ist. */
export function tabHint(tab: FilmTab, state: TabState, lang = 'de'): string {
  if (state === 'stale') return teamText(lang, 'hint.stale')
  if (state === 'error') return teamText(lang, 'hint.error')
  if (state === 'running') return teamText(lang, 'hint.running')
  const [done, open] = HINT_KEYS[tab]
  return teamText(lang, state === 'done' ? done : open)
}

/** Die Seiten, die Daron im Chat öffnen kann. */
export const DARON_TABS: FilmTab[] = ['story', 'dialog', 'cast', 'pictures', 'mimic', 'translate', 'audio', 'review', 'practice']

export function filmTabPath(dialogId: string, tab: FilmTab): string {
  if (tab === 'story') return `/dialog/${dialogId}`
  if (tab === 'dialog') return `/dialog/${dialogId}/dialog`
  if (tab === 'cast') return `/dialog/${dialogId}/figuren`
  if (tab === 'pictures') return `/dialog/${dialogId}/board`
  if (tab === 'mimic') return `/dialog/${dialogId}/mimik`
  if (tab === 'translate') return `/dialog/${dialogId}/translate`
  if (tab === 'review') return `/dialog/${dialogId}/abnahme`
  if (tab === 'practice') return `/dialog/${dialogId}/ueben`
  return `/dialog/${dialogId}/audio`
}

export type DaronMessage = { from: 'me' | 'daron'; text: string }

/**
 * Ein Auftrag, den Daron dem Team gibt. Ausgeführt wird er erst nach dem Klick der Lehrperson,
 * und was Geld kostet, fragt Zebla vorher wie sonst auch.
 * - hinweis: geht an die Regie beim Bild n (wie «Was stimmt nicht?»); sie sagt, was sie ändern würde.
 * - pruefen: die Regie prüft Bild von bis.
 * - nahaufnahmen: Kira malt die offenen Nahaufnahmen aller Szenen.
 * - lebendig: Lebendig ein- oder ausschalten.
 * - text: Lina schreibt Zeilen neu (was gesagt wird, auch die Übersetzung); Vorher/Nachher im Chat, erst nach «Übernehmen».
 * - blickwinkel: Kira malt die Blickwinkel (neue Ansichten einer Szene) aus den Bild-Marken.
 */
export type DaronAuftrag =
  | { art: 'hinweis'; an: 'kira' | 'noah' | 'lina' | 'maya'; bild: number; text: string }
  | { art: 'pruefen'; von: number; bis: number; text?: string }
  | { art: 'nahaufnahmen' }
  | { art: 'lebendig'; an: boolean }
  | { art: 'produktion' }
  | { art: 'text'; zeilen: number[]; text: string }
  | { art: 'blickwinkel'; text?: string }

export type DaronAnswer = {
  antwort: string
  /** Ein Tab, den Daron zum Öffnen vorschlägt. */
  oeffnen?: FilmTab
  auftrag?: DaronAuftrag
  /** Eine Stelle auf der Seite, auf die Daron zeigt (siehe shared/daron-spots). */
  zeige?: string
}

/** Liest einen Auftrag aus der Antwort der KI; Unbrauchbares fällt weg. */
export function cleanAuftrag(raw: unknown, slideCount: number): DaronAuftrag | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const a = raw as Record<string, unknown>
  const num = (v: unknown) => (typeof v === 'number' ? Math.round(v) : Number.parseInt(String(v ?? ''), 10))
  const text = typeof a.text === 'string' ? a.text.trim().slice(0, 600) : ''
  if (a.art === 'hinweis') {
    const bild = num(a.bild)
    const an = ['kira', 'noah', 'lina', 'maya'].includes(String(a.an)) ? (a.an as 'kira' | 'noah' | 'lina' | 'maya') : 'kira'
    if (!text || !(bild >= 1 && bild <= slideCount)) return undefined
    // Was gesagt wird oder die Übersetzung: direkt an Lina, mit Vorher/Nachher im Chat.
    if (an === 'lina' || an === 'maya') return { art: 'text', zeilen: [bild], text }
    return { art: 'hinweis', an, bild, text }
  }
  if (a.art === 'pruefen') {
    const von = num(a.von)
    const bis = num(a.bis)
    if (!(von >= 1 && bis >= von && bis <= slideCount)) return undefined
    return text ? { art: 'pruefen', von, bis, text } : { art: 'pruefen', von, bis }
  }
  if (a.art === 'nahaufnahmen') return { art: 'nahaufnahmen' }
  if (a.art === 'lebendig' && typeof a.an === 'boolean') return { art: 'lebendig', an: a.an }
  if (a.art === 'produktion') return { art: 'produktion' }
  if (a.art === 'text') {
    const list = (Array.isArray(a.zeilen) ? a.zeilen : [a.zeilen]).map(num).filter((n) => n >= 1 && n <= slideCount)
    const zeilen = [...new Set(list)].sort((x, y) => x - y).slice(0, 8)
    if (!text || !zeilen.length) return undefined
    return { art: 'text', zeilen, text }
  }
  if (a.art === 'blickwinkel') return text ? { art: 'blickwinkel', text } : { art: 'blickwinkel' }
  return undefined
}

/** Etwa so viel kostet eine Frage an Daron (ein Text-Aufruf). */
export const DARON_COST_RAPPEN = 2

/** Film und Tab aus dem Pfad, z. B. /dialog/abc/mimik → { dialogId: 'abc', tab: 'mimic' }. */
export function filmTabFromPath(path: string, search = ''): { dialogId?: string; tab?: FilmTab } {
  // Neue Folge oder neuer Film: /create?id=… ist schon ein Film (Tab Geschichte).
  if (/^\/create\b/.test(path)) {
    const id = new URLSearchParams(search).get('id')
    return id ? { dialogId: id, tab: 'story' } : {}
  }
  const m = /^\/dialog\/([^/]+)(?:\/([^/]+))?/.exec(path)
  if (!m) return {}
  const sub = m[2] ?? ''
  const tab: FilmTab | undefined =
    sub === ''
      ? 'story'
      : sub === 'dialog'
        ? 'dialog'
        : sub === 'figuren'
          ? 'cast'
          : sub === 'board'
            ? 'pictures'
            : sub === 'mimik'
              ? 'mimic'
              : sub === 'translate'
                ? 'translate'
                : sub === 'audio'
                  ? 'audio'
                  : sub === 'abnahme'
                    ? 'review'
                    : sub === 'ueben'
                      ? 'practice'
                      : undefined
  return { dialogId: m[1], tab }
}

/** Die Folien der Vorstellung: jede Figur, dann Daron zum Schluss. */
export const TEAM_SLIDES = ['daron', 'sara', 'lina', 'kira', 'noah', 'maya', 'leo', 'outro'] as const
export type TeamSlideKey = (typeof TEAM_SLIDES)[number]

/** Aufnahmen der Vorstellung: Sprache → Folie → Adresse der mp3. */
export type TeamVoices = Partial<Record<string, Partial<Record<TeamSlideKey, string>>>>
