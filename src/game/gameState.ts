/**
 * Spielstand fürs Üben, im Browser gespeichert und für alle Filme gemeinsam:
 * Punkte (XP), Münzen, Tagesziel, Serie (Tage hintereinander), Erfolge und gekaufte Dinge.
 */
export type GameState = {
  xp: number
  coins: number
  todayXp: number
  day: string
  dailyGoal: number
  goalDoneDay: string
  streak: number
  lastRoundDay: string
  bestStreak: number
  rounds: number
  perfectRounds: number
  bestCombo: number
  freezes: number
  achievements: string[]
  owned: string[]
  wearing: string
  muted: boolean
}

const KEY = 'zebla-game:v1'
const EVENT = 'zebla-game-change'

export function todayKey(date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function dayBefore(day: string, n = 1): string {
  const [y, m, d] = day.split('-').map(Number)
  return todayKey(new Date(y!, m! - 1, d! - n))
}

const START: GameState = {
  xp: 0, coins: 0, todayXp: 0, day: '', dailyGoal: 50, goalDoneDay: '', streak: 0, lastRoundDay: '', bestStreak: 0,
  rounds: 0, perfectRounds: 0, bestCombo: 0, freezes: 0, achievements: [], owned: [], wearing: '', muted: false,
}

export function readGame(): GameState {
  let state: GameState = { ...START }
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) state = { ...START, ...(JSON.parse(raw) as Partial<GameState>) }
  } catch {
    /* ohne Speicher spielen */
  }
  const today = todayKey()
  if (state.day !== today) state = { ...state, day: today, todayXp: 0 }
  // Serie verfällt, wenn gestern und heute keine Runde war (ausser ein Serienschutz rettet sie beim nächsten Mal).
  if (state.lastRoundDay && state.lastRoundDay !== today && state.lastRoundDay !== dayBefore(today)) {
    if (!(state.freezes > 0 && state.lastRoundDay === dayBefore(today, 2))) state = { ...state, streak: 0 }
  }
  return state
}

export function writeGame(state: GameState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* egal */
  }
  window.dispatchEvent(new CustomEvent(EVENT))
}

export function onGameChange(fn: () => void): () => void {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}

/** Punkte für eine Antwort; combo = richtige Antworten hintereinander inklusive dieser. */
export function answerPoints(right: boolean, combo: number): { xp: number; coins: number; bonus: number } {
  if (!right) return { xp: 0, coins: 0, bonus: 0 }
  const bonus = combo >= 10 ? 10 : combo >= 5 ? 5 : combo >= 3 ? 2 : 0
  return { xp: 10 + bonus, coins: 1, bonus }
}

export type Achievement = { id: string; icon: string; title: string; text: string; done: (s: GameState) => boolean }

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', icon: '🎬', title: 'Erste Runde', text: 'Eine Runde fertig gespielt.', done: (s) => s.rounds >= 1 },
  { id: 'perfect', icon: '💯', title: 'Alles richtig', text: 'Eine Runde ohne Fehler.', done: (s) => s.perfectRounds >= 1 },
  { id: 'combo5', icon: '⚡', title: 'Fünf am Stück', text: '5 richtige Antworten hintereinander.', done: (s) => s.bestCombo >= 5 },
  { id: 'combo10', icon: '🚀', title: 'Zehn am Stück', text: '10 richtige Antworten hintereinander.', done: (s) => s.bestCombo >= 10 },
  { id: 'goal', icon: '🎯', title: 'Tagesziel', text: 'Das Tagesziel erreicht.', done: (s) => s.goalDoneDay !== '' },
  { id: 'streak3', icon: '🔥', title: 'Drei Tage', text: '3 Tage hintereinander geübt.', done: (s) => s.bestStreak >= 3 },
  { id: 'streak7', icon: '🏆', title: 'Eine Woche', text: '7 Tage hintereinander geübt.', done: (s) => s.bestStreak >= 7 },
  { id: 'xp500', icon: '⭐', title: '500 Punkte', text: '500 Punkte gesammelt.', done: (s) => s.xp >= 500 },
  { id: 'xp2000', icon: '🌟', title: '2000 Punkte', text: '2000 Punkte gesammelt.', done: (s) => s.xp >= 2000 },
  { id: 'rounds10', icon: '📚', title: 'Zehn Runden', text: '10 Runden gespielt.', done: (s) => s.rounds >= 10 },
  { id: 'shop', icon: '🛍️', title: 'Erster Einkauf', text: 'Im Laden etwas gekauft.', done: (s) => s.owned.length >= 1 },
]

/** Neue Erfolge eintragen; gibt die neu erreichten zurück. */
export function checkAchievements(state: GameState): { state: GameState; fresh: Achievement[] } {
  const fresh = ACHIEVEMENTS.filter((a) => !state.achievements.includes(a.id) && a.done(state))
  if (!fresh.length) return { state, fresh }
  return { state: { ...state, achievements: [...state.achievements, ...fresh.map((a) => a.id)], coins: state.coins + fresh.length * 10 }, fresh }
}

export function addAnswer(state: GameState, right: boolean, combo: number): { state: GameState; xp: number; coins: number; bonus: number; goalReached: boolean } {
  const pts = answerPoints(right, combo)
  let next: GameState = { ...state, xp: state.xp + pts.xp, coins: state.coins + pts.coins, todayXp: state.todayXp + pts.xp, bestCombo: Math.max(state.bestCombo, combo) }
  let goalReached = false
  if (next.todayXp >= next.dailyGoal && next.goalDoneDay !== next.day) {
    next = { ...next, goalDoneDay: next.day, coins: next.coins + 15 }
    goalReached = true
  }
  return { state: next, ...pts, goalReached }
}

export function finishRound(state: GameState, right: number, total: number): { state: GameState; coins: number; streakUp: boolean; usedFreeze: boolean } {
  const today = todayKey()
  const perfect = total > 0 && right === total
  const coins = 5 + (perfect ? 10 : 0)
  let streak = state.streak
  let freezes = state.freezes
  let streakUp = false
  let usedFreeze = false
  if (state.lastRoundDay !== today) {
    if (state.lastRoundDay === dayBefore(today)) streak += 1
    else if (freezes > 0 && state.lastRoundDay === dayBefore(today, 2)) {
      streak += 1
      freezes -= 1
      usedFreeze = true
    } else streak = 1
    streakUp = true
  }
  const next: GameState = {
    ...state, coins: state.coins + coins, rounds: state.rounds + 1, perfectRounds: state.perfectRounds + (perfect ? 1 : 0),
    streak, freezes, lastRoundDay: today, bestStreak: Math.max(state.bestStreak, streak),
  }
  return { state: next, coins, streakUp, usedFreeze }
}

export type ShopItem = { id: string; icon: string; title: string; price: number; kind: 'wear' | 'freeze' }

export const SHOP: ShopItem[] = [
  { id: 'freeze', icon: '🧊', title: 'Serienschutz (rettet einen verpassten Tag)', price: 60, kind: 'freeze' },
  { id: 'glasses', icon: '🕶️', title: 'Sonnenbrille für Zebi', price: 40, kind: 'wear' },
  { id: 'party', icon: '🥳', title: 'Partyhut für Zebi', price: 30, kind: 'wear' },
  { id: 'headphones', icon: '🎧', title: 'Kopfhörer für Zebi', price: 80, kind: 'wear' },
  { id: 'crown', icon: '👑', title: 'Krone für Zebi', price: 250, kind: 'wear' },
]

export function buy(state: GameState, item: ShopItem): GameState | null {
  if (state.coins < item.price) return null
  if (item.kind === 'freeze') return { ...state, coins: state.coins - item.price, freezes: state.freezes + 1 }
  if (state.owned.includes(item.id)) return null
  return { ...state, coins: state.coins - item.price, owned: [...state.owned, item.id], wearing: item.id }
}
