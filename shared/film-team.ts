/**
 * Das Produktionsteam: sieben Figuren, je eine für einen Teil des Films.
 * Daron hält alles zusammen und bleibt als Chat erreichbar.
 * Die Bilder liegen fest unter /team/<id>.webp und gelten für alle.
 */

export type TeamMemberId = 'daron' | 'sara' | 'lina' | 'kira' | 'noah' | 'maya' | 'leo'

export type TeamMember = {
  id: TeamMemberId
  name: string
  role: string
  avatar: string
  /** Wie sich die Figur in der Vorstellung meldet. */
  intro: string
}

export const TEAM: TeamMember[] = [
  {
    id: 'daron',
    name: 'Daron',
    role: 'Produktion',
    avatar: '/team/daron.webp',
    intro:
      'Hallo, ich bin Daron, dein Produktionsassistent. Zusammen mit meinem Team helfe ich dir, einen Film zu machen, mit dem deine Klasse eine Sprache lernt. Darf ich dir das Team vorstellen?',
  },
  {
    id: 'sara',
    name: 'Sara',
    role: 'Serienbibel',
    avatar: '/team/sara.webp',
    intro:
      'Hallo, ich bin Sara. Mit dir schreibe ich die Serienbibel: wer die Figuren sind, wo die Geschichte spielt und welches Geheimnis dahintersteckt. So passt jede Folge zur vorherigen.',
  },
  {
    id: 'lina',
    name: 'Lina',
    role: 'Drehbuch',
    avatar: '/team/lina.webp',
    intro:
      'Ich bin Lina. Ich schreibe mit dir das Drehbuch: Szenen, Erzähler und Dialog. Du kannst mir eine Idee geben oder ein fertiges Drehbuch einfügen.',
  },
  {
    id: 'kira',
    name: 'Kira',
    role: 'Bild',
    avatar: '/team/kira.webp',
    intro:
      'Ich bin Kira. Ich zeichne die Figuren und Räume, dann die Szenenbilder und die Nahaufnahmen mit Gesichtsausdruck. Bevor etwas Geld kostet, frage ich dich.',
  },
  {
    id: 'noah',
    name: 'Noah',
    role: 'Ton',
    avatar: '/team/noah.webp',
    intro:
      'Ich bin Noah. Ich gebe jeder Figur eine eigene Stimme, lasse alles sprechen und höre nach, ob jedes Wort richtig klingt.',
  },
  {
    id: 'maya',
    name: 'Maya',
    role: 'Sprachen',
    avatar: '/team/maya.webp',
    intro:
      'Ich bin Maya. Ich übersetze den Film in die Sprache, die deine Klasse lernt, und mache die Wort-für-Wort-Untertitel, damit man jedes Wort versteht.',
  },
  {
    id: 'leo',
    name: 'Leo',
    role: 'Abnahme und Üben',
    avatar: '/team/leo.webp',
    intro:
      'Ich bin Leo. Am Schluss schaue ich den ganzen Film an und sage dir, was noch nicht stimmt. Und ich mache aus dem Film Übungen für deine Klasse.',
  },
]

export const TEAM_OUTRO =
  'Wir arbeiten alle zusammen. Meine Aufgabe ist es, das Team in deinem Sinn zu führen, damit alles zusammenpasst. Unten rechts findest du mich jederzeit, wenn du eine Frage hast. Womit möchtest du anfangen?'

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

/** Ein Satz der zuständigen Figur: was in diesem Tab zu tun ist. */
export function tabHint(tab: FilmTab, state: TabState): string {
  if (state === 'stale') {
    return 'Davor hat sich etwas geändert. Was hier mit ↻ markiert ist, sollte neu gemacht werden.'
  }
  if (state === 'error') return 'Hier ist etwas schiefgelaufen. Versuch es noch einmal oder frag Daron unten rechts.'
  if (state === 'running') return 'Ich bin gerade daran. Du kannst solange weiterarbeiten.'
  const done = state === 'done'
  switch (tab) {
    case 'story':
      return done
        ? 'Die Geschichte steht. Änderst du hier etwas, passe ich Dialog und Bilder danach an.'
        : 'Erzähl mir deine Idee in ein paar Sätzen, oder füge ein fertiges Drehbuch ein.'
    case 'dialog':
      return done
        ? 'Hier kannst du jede Zeile lesen und ändern. Ein Klick auf ▶ liest sie dir vor.'
        : 'Hier erscheint der Dialog, sobald die Geschichte steht.'
    case 'cast':
      return 'Hier stehen Figuren und Räume. Sie sind die Vorlage für alle Bilder, also lohnt es sich, sie zuerst gut zu machen.'
    case 'pictures':
      return done
        ? 'Die Szenenbilder sind fertig. Gefällt dir eines nicht, sag mir im Chat, was anders sein soll.'
        : 'Ich zeichne pro Szene ein Grundbild aus Figuren und Raum. Vorher siehst du, was es kostet.'
    case 'mimic':
      return done
        ? 'Die Nahaufnahmen sind fertig. Gefällt dir ein Gesicht nicht, verwirf es oder lass die Szene neu planen.'
        : 'Spricht eine Figur, zeige ich sie nah, mit einem deutlichen Gesichtsausdruck. Pro Szene siehst du vorher die Kosten.'
    case 'translate':
      return done
        ? 'Die Übersetzung ist fertig. Klick auf eine Zeile, wenn ein Wort nicht passt.'
        : 'Ich übersetze alle Zeilen in die Lernsprache und mache die Wort-für-Wort-Untertitel.'
    case 'audio':
      return done
        ? 'Alle Zeilen sind gesprochen. Die Hörprobe prüft, ob jedes Wort richtig klingt.'
        : 'Wähle für jede Figur eine Stimme. Dann lasse ich alle Zeilen sprechen.'
    case 'review':
      return 'Ich schaue den ganzen Film an und sage dir, was noch nicht stimmt. Du entscheidest bei jedem Punkt.'
    case 'practice':
      return 'Aus dem Film mache ich Übungen für deine Klasse: Wörter, Sätze und Hören.'
  }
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

export type DaronAnswer = {
  antwort: string
  /** Ein Tab, den Daron zum Öffnen vorschlägt. */
  oeffnen?: FilmTab
}

/** Etwa so viel kostet eine Frage an Daron (ein Text-Aufruf). */
export const DARON_COST_RAPPEN = 2

/** Film und Tab aus dem Pfad, z. B. /dialog/abc/mimik → { dialogId: 'abc', tab: 'mimic' }. */
export function filmTabFromPath(path: string): { dialogId?: string; tab?: FilmTab } {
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
