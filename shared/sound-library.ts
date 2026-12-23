/** Gemeinsame Bibliothek: zwölf Musikstücke, Geräusche, sechs Orts-Teppiche. Kein Ton wird im Browser erfunden. */
import type { FoleyKind } from './film-scene-foley.js'

export const MUSIC_PIECES = [
  { id: 'ruhig', label: 'ruhig', prompt: 'Quiet warm instrumental music, slow and gentle, acoustic, seamless loop.' },
  { id: 'froehlich', label: 'fröhlich', prompt: 'Cheerful light instrumental music, acoustic and playful, seamless loop.' },
  { id: 'nachdenklich', label: 'nachdenklich', prompt: 'Thoughtful instrumental music, soft piano and strings, unhurried, seamless loop.' },
  { id: 'traurig', label: 'traurig', prompt: 'Sad gentle instrumental music, minor key, slow, seamless loop.' },
  { id: 'spannend', label: 'spannend', prompt: 'Quiet tense instrumental music, low pulse, not a trailer, seamless loop.' },
  { id: 'abend', label: 'Abend', prompt: 'Evening instrumental music, warm and calm, like lamps in a room, seamless loop.' },
  { id: 'natur', label: 'Natur', prompt: 'Open-air instrumental music, soft and wide, no bird recordings, seamless loop.' },
  { id: 'stadt', label: 'Stadt', prompt: 'Gentle city instrumental music, walking pace, no traffic recordings, seamless loop.' },
  { id: 'kueche', label: 'Küche/Zuhause', prompt: 'Cozy home instrumental music, warm kitchen feeling, seamless loop.' },
  { id: 'fest', label: 'Fest', prompt: 'Light celebration instrumental music, joyful, no choir, seamless loop.' },
  { id: 'schule', label: 'Schule', prompt: 'Friendly daytime instrumental music, school-day mood, seamless loop.' },
  { id: 'abschied', label: 'Abschied', prompt: 'Tender farewell instrumental music, slow and soft, seamless loop.' },
] as const

export type LibraryMood = (typeof MUSIC_PIECES)[number]['id']

export const ROOM_PIECES = [
  { id: 'park', label: 'Park mit Vögeln', prompt: 'Quiet park ambience with a few distant birds, no music, no voices, seamless background loop.', seconds: 12 },
  { id: 'kueche', label: 'Küche', prompt: 'Quiet home kitchen room tone, soft fridge hum, no music, no voices, seamless background loop.', seconds: 12 },
  { id: 'stadt', label: 'Stadt', prompt: 'Quiet distant city ambience, traffic far away, no music, no voices, seamless background loop.', seconds: 12 },
  { id: 'wohnung', label: 'Wohnung', prompt: 'Very quiet apartment room tone, no music, no voices, seamless background loop.', seconds: 12 },
  { id: 'schulhof', label: 'Schulhof', prompt: 'Quiet schoolyard ambience, children very far away, no music, seamless background loop.', seconds: 12 },
  { id: 'see', label: 'See', prompt: 'Quiet lake ambience, soft water and distant ducks, no music, no voices, seamless background loop.', seconds: 12 },
] as const

export type LibraryRoom = (typeof ROOM_PIECES)[number]['id']

export const FOLEY_CLIPS: Record<FoleyKind, { prompt: string; seconds: number }> = {
  fill: { prompt: 'Water running into a metal kettle, short, realistic, no music, no voices.', seconds: 4 },
  whistle: { prompt: 'A kettle whistling on a stove, realistic, no music, no voices.', seconds: 4 },
  pour: { prompt: 'Tea pouring into a pot, realistic splash, no music, no voices.', seconds: 4 },
  knock: { prompt: 'Three knocks on a wooden door, realistic, no music, no voices.', seconds: 2 },
  crackle: { prompt: 'A nut cracking, one short crack, realistic, no music.', seconds: 2 },
  steps: { prompt: 'A few footsteps on a floor, realistic, no music, no voices.', seconds: 3 },
  doorOpen: { prompt: 'A door opening, realistic, no music, no voices.', seconds: 2 },
  doorClose: { prompt: 'A door closing, realistic, no music, no voices.', seconds: 2 },
  birds: { prompt: 'A few birds nearby, realistic, no music, no voices.', seconds: 4 },
  wind: { prompt: 'Soft wind, realistic, no music, no voices.', seconds: 4 },
  rain: { prompt: 'Light rain, realistic, no music, no voices.', seconds: 4 },
  water: { prompt: 'Gentle water, a lake or stream, realistic, no music, no voices.', seconds: 4 },
  ducks: { prompt: 'A few ducks, realistic, no music, no voices.', seconds: 3 },
  dog: { prompt: 'A dog bark, one or two, realistic, no music, no voices.', seconds: 2 },
  cat: { prompt: 'A cat meow, realistic, no music, no voices.', seconds: 2 },
  phone: { prompt: 'A phone ringing, realistic, no music, no voices.', seconds: 3 },
  buzz: { prompt: 'A mobile phone vibrating on a table, two short buzzes, realistic, no ringtone, no music, no voices.', seconds: 2 },
  keys: { prompt: 'Keys jingling, realistic, no music, no voices.', seconds: 2 },
  shopBell: { prompt: 'A small shop door bell, realistic, no music, no voices.', seconds: 2 },
  car: { prompt: 'A car passing at a distance, realistic, no music, no voices.', seconds: 4 },
  dishes: { prompt: 'Dishes clinking, realistic, no music, no voices.', seconds: 2 },
  laugh: { prompt: 'A short human laugh, realistic, no music.', seconds: 2 },
  children: { prompt: 'Children playing at a distance, realistic, no music.', seconds: 4 },
  thought: {
    prompt: 'soft dreamy shimmer pad, gentle, loopable, quiet ambient glow, no melody, no voices, no music, seamless loop.',
    seconds: 8,
  },
}

export type LibrarySlot = 'music' | 'foley' | 'room'

export function musicPiece(id: string) {
  return MUSIC_PIECES.find((item) => item.id === id)
}

export function musicMoodLabel(id: string): string {
  return musicPiece(id)?.label ?? id
}

export function roomPiece(id: string) {
  return ROOM_PIECES.find((item) => item.id === id)
}

export function isLibrarySlot(value: string): value is LibrarySlot {
  return value === 'music' || value === 'foley' || value === 'room'
}

/** Leiser Orts-Teppich. See und Schulhof sind eigene Stücke. */
export function placeBedFromText(text?: string): LibraryRoom {
  const t = (text || '').toLowerCase()
  if (/see|teich|ufer/.test(t)) return 'see'
  if (/schulhof|pausenhof|schule/.test(t)) return 'schulhof'
  if (/küche|kueche|herd|spüle|spuele/.test(t)) return 'kueche'
  if (/park|garten|wald|wiese/.test(t)) return 'park'
  if (/strasse|straße|stadt|verkehr|gehweg/.test(t)) return 'stadt'
  return 'wohnung'
}
