/** Geräusch zu einem Bild. Der Name wird erkannt. Der Ton kommt aus der Bibliothek, nicht aus dem Browser. */
import type { LibraryMood } from './sound-library.js'
export type FoleyKind =
  | 'fill'
  | 'whistle'
  | 'pour'
  | 'knock'
  | 'crackle'
  | 'steps'
  | 'doorOpen'
  | 'doorClose'
  | 'birds'
  | 'wind'
  | 'rain'
  | 'water'
  | 'ducks'
  | 'dog'
  | 'cat'
  | 'phone'
  | 'buzz'
  | 'keys'
  | 'shopBell'
  | 'car'
  | 'dishes'
  | 'laugh'
  | 'children'
  | 'thought'

export const FOLEY_NONE = 'kein Geräusch'

const FOLEY_LABEL_DE: Record<FoleyKind, string> = {
  fill: 'Wasser läuft in den Teekessel',
  whistle: 'Der Teekessel pfeift',
  pour: 'Tee plätschert in die Kanne',
  knock: 'Klopfen an der Tür',
  crackle: 'Nuss knackt',
  steps: 'Schritte',
  doorOpen: 'Tür auf',
  doorClose: 'Tür zu',
  birds: 'Vögel',
  wind: 'Wind',
  rain: 'Regen',
  water: 'Wasser',
  ducks: 'Enten',
  dog: 'Hund',
  cat: 'Katze',
  phone: 'Telefon',
  buzz: 'Handy vibriert',
  keys: 'Schlüssel',
  shopBell: 'Ladenglocke',
  car: 'Auto',
  dishes: 'Geschirr',
  laugh: 'Lachen',
  children: 'Kinder',
  thought: 'Gedanken-Schimmer',
}

export function foleyLabel(kind: FoleyKind): string {
  return FOLEY_LABEL_DE[kind]
}

export const FOLEY_KINDS = Object.keys(FOLEY_LABEL_DE) as FoleyKind[]

/** Welche Geräusche zur Ton-Notiz der Szene gehören. */

export function foleyFlagsFromNote(note?: string): { crackle: boolean; city: boolean } {
  const t = (note || '').toLowerCase()
  const wantsMusic = /musik|music|tar|setar|santur|dastgah|persisch/.test(t)
  const asksCity = /stadtrauschen|stadtlärm|stadtlarm|stadtgeräusch|stadtgerausch|verkehrslärm|straßenlärm|strassenlarm/.test(
    t,
  )
  return {
    crackle: /knister|knack|nuss|nüsse|nuts?|cracker/.test(t),
    // Wohnzimmer + Musik: kein Stadtbrummen, auch wenn die KI «Stadtgeräusche» mitgeschrieben hat.
    city: asksCity && !wantsMusic,
  }
}

export function foleyEventsFromText(...parts: Array<string | undefined>): FoleyKind[] {
  const t = parts.filter(Boolean).join(' ').toLowerCase()
  if (!t.trim() || t.trim() === FOLEY_NONE) return []
  const out: FoleyKind[] = []
  const add = (kind: FoleyKind) => {
    if (!out.includes(kind)) out.push(kind)
  }
  // Klingeln nur, wenn der Text es sagt. Vibrieren ist ein eigenes, leises Summen.
  if (/vibrier|summt|brummt/.test(t) && /telefon|handy|portable|phone/.test(t)) add('buzz')
  else if (/telefon|handy/.test(t) && phoneRings(t)) add('phone')
  else if (/^telefon$/.test(t.trim())) add('phone')
  if (/ladenglocke|türglocke|klingel/.test(t) && !/telefon|handy/.test(t)) add('shopBell')
  if (/tür zu|tuer zu|schliesst die tür|schließt die tür|macht die tür zu/.test(t)) add('doorClose')
  if (/tür auf|tuer auf|tür geht auf|tuer geht auf|öffnet die tür|offnet die tür|geht die tür/.test(t)) add('doorOpen')
  if (/klopf|knock/.test(t)) add('knock')
  if (/pfeif|whistle|dampf steigt|kessel beginnt|kessel pfeift/.test(t)) add('whistle')
  if (storyPoursTea(t)) add('pour')
  if (
    /auffüll|füllt wasser|wasser in den|wasser in ein|füllt.*kessel|kessel.*füll|wasser läuft|läuft.*wasser|bereitet tee|tee vorbereit/.test(
      t,
    )
  ) {
    add('fill')
  }
  if (/knister|knack|nuss|nüsse/.test(t)) add('crackle')
  if (/schritt|geht zum|läuft zum|laeuft zum|spazier/.test(t)) add('steps')
  if (/vögel|vogel|vogelsang|zwitscher/.test(t)) add('birds')
  if (/wind|brise|sturm/.test(t)) add('wind')
  if (/regen|niesel/.test(t)) add('rain')
  if (/see|teich|bach|welle/.test(t)) add('water')
  if (/ente|enten|quak/.test(t)) add('ducks')
  if (/hund|bellt|kläff|klaeff/.test(t)) add('dog')
  if (/katze|miaut|miau/.test(t)) add('cat')
  if (/schlüssel|schluessel|klimper/.test(t)) add('keys')
  if (/auto|wagen fährt|wagen faehrt|motor/.test(t)) add('car')
  if (/geschirr|teller|tasse klirr/.test(t)) add('dishes')
  if (/lacht|lachen|kichert/.test(t)) add('laugh')
  if (/kinder|kinderstimmen|spielplatz/.test(t)) add('children')
  if (roomKindFromPlace(t) === 'park') add('birds')
  if (roomKindFromPlace(t) === 'street') add('car')
  return out
}

/** Handlung oder Erzähler giesst wirklich Tee ein. Plätschern am See zählt nicht. */
export function storyPoursTea(text: string): boolean {
  return /eingieß|eingiess|gießt den tee|giesst den tee|gießt tee|giesst tee|tee in die kanne|in die teekanne|schenkt tee|schenkt den tee|plätschert in die kanne|tee plätschert/.test(
    text.toLowerCase(),
  )
}

function storyFillsKettle(text: string): boolean {
  return /auffüll|füllt wasser|wasser in den|wasser in ein|füllt.*kessel|kessel.*füll|bereitet tee|tee vorbereit|wasser läuft/.test(
    text.toLowerCase(),
  )
}

function storyKettleWhistles(text: string): boolean {
  return /pfeif|whistle|dampf steigt|kessel beginnt|kessel pfeift/.test(text.toLowerCase())
}

function phoneRings(t: string): boolean {
  return /klingel|läutet|laeutet|ruft .{0,30}an|anruf|ringt|ring\b/.test(t.toLowerCase())
}

const TEA_FITS: Partial<Record<FoleyKind, (story: string) => boolean>> = {
  // Ein gespeichertes «Telefon» klingelt nur, wenn der Satz ein Klingeln nennt.
  phone: (story) => phoneRings(story) || !/handy|telefon|portable|phone/i.test(story),
  pour: storyPoursTea,
  fill: storyFillsKettle,
  whistle: storyKettleWhistles,
}

/**
 * Gespeicherter Tee-Ton gilt nur, wenn Handlung oder Erzähler den Tee wirklich machen.
 * Sonst das Geräusch aus Ort und Satz, zum Beispiel Wasser oder Enten am See.
 */
export function foleyForPicture(cue: string | undefined, story: string): FoleyKind[] {
  const text = (cue || '').trim()
  if (text.toLowerCase() === FOLEY_NONE.toLowerCase()) return []
  const fromCue = text ? foleyEventsFromText(text) : []
  const exact = fromCue.length === 1 && foleyLabel(fromCue[0]!) === text
  if (exact) {
    const kind = fromCue[0]!
    const fits = TEA_FITS[kind]
    if (fits && !fits(story)) return foleyEventsFromText(story)
    return [kind]
  }
  if (text) {
    const picked = foleyEventsFromText(text).filter((kind) => {
      const fits = TEA_FITS[kind]
      return !fits || fits(story) || fits(text)
    })
    if (picked.length) return picked
  }
  return foleyEventsFromText(story)
}

/** Ort bestimmt den leisen Teppich: Park, Küche, Strasse. */
export function roomKindFromPlace(place?: string): 'park' | 'kitchen' | 'street' | 'room' {
  const t = (place || '').toLowerCase()
  if (/park|garten|wald|wiese|see|teich/.test(t)) return 'park'
  if (/küche|kueche|herd|spüle|spuele/.test(t)) return 'kitchen'
  if (/strasse|straße|verkehr|gehweg|auto/.test(t)) return 'street'
  return 'room'
}

export type MusicMood = LibraryMood

/** Stimmung aus Ort und Handlung. Eine von zwölf, für die gemeinsame Bibliothek. */
export function musicMoodFromText(text?: string): MusicMood {
  const t = (text || '').toLowerCase()
  if (/abschied|verabschied/.test(t)) return 'abschied'
  if (/rennt|gefahr|angst|schreit|verfolgt|eilig|polizei/.test(t)) return 'spannend'
  if (/weint|traurig|allein|vermisst/.test(t)) return 'traurig'
  if (/geburtstag|feier|tanzt|\bfest\b/.test(t)) return 'fest'
  if (/lacht|freude|fröhlich|frohlich|spielt/.test(t)) return 'froehlich'
  if (/schulhof|pausenhof|schule|lehrer/.test(t)) return 'schule'
  if (/abend|nacht|dunkel|laterne/.test(t)) return 'abend'
  if (/see|teich|wald|wiese|garten|park|natur|vögel|voegel/.test(t)) return 'natur'
  if (/küche|kueche|zuhause|wohnzimmer|wohnung/.test(t)) return 'kueche'
  if (/stadt|strasse|straße|verkehr/.test(t)) return 'stadt'
  if (/denkt|nachdenk|warum|still/.test(t)) return 'nachdenklich'
  return 'ruhig'
}

/** Dieselbe Wahl wie beim Abspielen, aus Titel, Notiz und Ort. */
export function sceneMusicMood(...parts: Array<string | undefined>): MusicMood {
  return musicMoodFromText(parts.filter((part) => part?.trim()).join(' '))
}

const MOOD_IDS = new Set<string>([
  'ruhig',
  'froehlich',
  'nachdenklich',
  'traurig',
  'spannend',
  'abend',
  'natur',
  'stadt',
  'kueche',
  'fest',
  'schule',
  'abschied',
])

/** Eine Stimmung pro Szene. Gespeicherte Wahl, sonst Titel und Notiz. */
export function moodForScene(scene?: {
  title?: string
  noteDe?: string
  musicLine?: string
  musicMood?: string
}): MusicMood {
  if (scene?.musicMood && MOOD_IDS.has(scene.musicMood)) return scene.musicMood as MusicMood
  return sceneMusicMood(scene?.title, scene?.noteDe, scene?.musicLine)
}

const MOOD_WORD: Record<MusicMood, string> = {
  ruhig: 'Ruhige',
  froehlich: 'Fröhliche',
  nachdenklich: 'Nachdenkliche',
  traurig: 'Traurige',
  spannend: 'Spannende',
  abend: 'Abendliche',
  natur: 'Natur-',
  stadt: 'Städtische',
  kueche: 'Häusliche',
  fest: 'Festliche',
  schule: 'Schul-',
  abschied: 'Abschieds-',
}

const MUSIC_STYLE: Record<string, string> = {
  de: 'deutsche',
  en: 'englische',
  fr: 'französische',
  es: 'spanische',
  it: 'italienische',
  pt: 'portugiesische',
  tr: 'türkische',
  ar: 'arabische',
  fa: 'persische',
  uk: 'ukrainische',
  ti: 'tigrinische',
  so: 'somalische',
  ru: 'russische',
}

/** Ein Satz für die Musik. Die Zielsprache bestimmt den Stil. */
export function musicSentence(mood: MusicMood, targetLanguage?: string): string {
  const style = MUSIC_STYLE[(targetLanguage || '').slice(0, 2).toLowerCase()] || 'leise'
  return `${MOOD_WORD[mood]} ${style} Instrumentalmusik, warm und unter der Sprache.`
}

export function inferSoundCueDe(text: string, cueSound?: string): string {
  const given = (cueSound || '').trim()
  if (given) return given
  return foleyEventsFromText(text)
    .map((k) => FOLEY_LABEL_DE[k])
    .join(', ')
}

/** 1 füllen → 2 auf den Herd → 3 pfeifen → 4 eingießen. */
export function teaBeatStep(text?: string, cueImage?: string, cueSound?: string): number | undefined {
  const t = [text, cueImage, cueSound].filter(Boolean).join(' ').toLowerCase()
  if (!t.trim()) return undefined
  if (/pfeif|whistle|dampf steigt/.test(t)) return 3
  if (storyPoursTea(t)) return 4
  if (/auf den herd|auf den ofen|stellt den kessel|setzt den kessel|kessel auf den/.test(t)) {
    return 2
  }
  if (/auffüll|füllt wasser|wasser in den|wasser läuft|an der spüle|kessel.*füll/.test(t)) {
    return 1
  }
  return undefined
}

export function teaBeatLockEn(text?: string, cueImage?: string, cueSound?: string): string {
  const step = teaBeatStep(text, cueImage, cueSound)
  if (step === 1) {
    return 'TEA BEAT: filling water at the sink. The SAME kettle is in hand or under the tap. FORBIDDEN: kettle already sitting on the stove.'
  }
  if (step === 2) {
    return 'TEA BEAT: the SAME filled kettle is placed on the SAME stove. Water is already inside. FORBIDDEN: empty kettle, a new stove type.'
  }
  if (step === 3) {
    return 'TEA BEAT: the SAME kettle on the SAME stove, steam, whistling. Already filled earlier.'
  }
  if (step === 4) {
    return 'TEA BEAT: pouring from the SAME kettle.'
  }
  return ''
}

export function orderTeaBeats<T>(items: T[], textOf: (item: T) => string): T[] {
  const steps = items.map((item) => teaBeatStep(textOf(item)))
  const teaIdx = steps.map((step, i) => (step ? i : -1)).filter((i) => i >= 0)
  if (teaIdx.length < 2) return items
  const sorted = [...teaIdx].sort((a, b) => (steps[a]! - steps[b]!) || (a - b))
  const orderedTea = sorted.map((i) => items[i]!)
  const next = items.slice()
  teaIdx.forEach((orig, k) => {
    next[orig] = orderedTea[k]!
  })
  return next
}

/** Musik hörbar, aber unter dem Dialog. Nuss nur ein Knack. */
export const SCENE_PAD_GAIN = 0.11
export const SCENE_FOLEY_GAIN = 0.14
export const SCENE_VOICE_GAIN = 0.92
export const SCENE_ESTABLISHING_MS = 2200

/** Eine Handlungszeile bleibt mindestens so lange stehen. */
export const ACTION_HOLD_MIN_MS = 3000

/** Pfeifen, Wasser, Klopfen: so lange das Geräusch, mindestens 3 Sekunden. Sonst 3 Sekunden Raum. */
export function actionHoldMs(events: FoleyKind[]): number {
  if (!events.length) return ACTION_HOLD_MIN_MS
  return Math.max(ACTION_HOLD_MIN_MS, foleyDurationMs(events))
}

export function foleyDurationMs(events: FoleyKind[]): number {
  if (events.length === 0) return SCENE_ESTABLISHING_MS
  let ms = 0
  for (const e of events) {
    if (e === 'whistle') ms += 2000
    else if (e === 'pour' || e === 'fill' || e === 'water' || e === 'rain' || e === 'wind') ms += 2100
    else if (e === 'knock' || e === 'phone' || e === 'steps' || e === 'buzz') ms += 1200
    else if (e === 'birds' || e === 'children' || e === 'car') ms += 1800
    else ms += 700
  }
  return Math.max(SCENE_ESTABLISHING_MS, Math.min(ms, 5200))
}
