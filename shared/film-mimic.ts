/**
 * Nahaufnahmen mit Mimik, statt Schulter-Bilder auf einer Bank.
 * Drei Bilder pro Person: spricht, hört zu, denkt nach.
 */

export type MimicMood = 'spricht' | 'hoert' | 'denkt'

export const MIMIC_MOODS: MimicMood[] = ['spricht', 'hoert', 'denkt']

export type StageMimicShot = {
  name: string
  mood: MimicMood
  url?: string
  pendingUrl?: string
  /** Mund zu. Nur der Mund unterscheidet sich vom Bild «spricht». */
  mouthUrl?: string
  /** Augen zu. Nur die Augen unterscheiden sich vom Bild «spricht». */
  eyesUrl?: string
}

/** Erster Versuch: nur Ramo in der Park-Geschichte. */
export const LIVING_DIALOG_ID = 'wCV13vbBCiQLjaEHTeki'
export const LIVING_PERSON = 'Ramo'

export function isLivingTry(dialogId?: string, name?: string): boolean {
  const person = (name || '').trim().toLowerCase().split(/\s+/)[0] ?? ''
  return (dialogId || '') === LIVING_DIALOG_ID && person === LIVING_PERSON.toLowerCase()
}

/** Personen mit einem fertigen Bild «spricht». Zwei KI-Bilder je Person: Mund zu und Augen zu. */
export function livingShotNames(shots: StageMimicShot[] | undefined): string[] {
  const names: string[] = []
  for (const shot of shots ?? []) {
    const name = shot.name.trim()
    if (shot.mood !== 'spricht' || !shot.url?.trim() || !name) continue
    if (names.some((have) => have.toLowerCase() === name.toLowerCase())) continue
    names.push(name)
  }
  return names
}

export function livingEditCount(
  shots: StageMimicShot[] | undefined,
  allow: (name: string) => boolean = () => true,
): number {
  return livingShotNames(shots).filter((name) => allow(name)).length * 2
}

export function livingMouthPrompt(name: string): string {
  return `Edit this close-up of ${name}. Close the mouth: lips together, no teeth. Change only the mouth. Every other pixel stays the same: eyes, face, hair, clothes, light, background, crop.`
}

export function livingEyesPrompt(name: string): string {
  return `Edit this close-up of ${name}. Close both eyes fully, a short blink. Change only the eyes. Every other pixel stays the same: mouth, face, hair, clothes, light, background, crop.`
}

export type FractionBox = { x: number; y: number; w: number; h: number }

export function mimicMoodLabel(mood: MimicMood | undefined): string {
  if (mood === 'spricht') return 'spricht'
  if (mood === 'hoert') return 'hört zu'
  if (mood === 'denkt') return 'denkt nach'
  return ''
}

export function isMimicMood(value: unknown): value is MimicMood {
  return value === 'spricht' || value === 'hoert' || value === 'denkt'
}

export function sceneMentionsBench(text: string): boolean {
  return text.toLowerCase().includes('bank')
}

/**
 * Schulter nur, wenn sie sich gegenüber sind.
 * Nebeneinander auf einer Bank zählt nicht: dort knickt die Bank ab.
 */
export function peopleFaceEachOther(input: { sceneText: string; sideBySide: boolean | null }): boolean {
  const lower = input.sceneText.toLowerCase()
  const bench = lower.includes('bank')
  const across = lower.includes('gegenüber') || lower.includes('gegenueber')
  if (bench && input.sideBySide !== false) return false
  if (across) return true
  return input.sideBySide === false
}

/** Mimik, sobald mindestens eine Person in der Szene spricht. Tiere zählen nicht. */
export function sceneWantsMimic(speakerCount: number): boolean {
  return speakerCount >= 1
}

/** Frage oder Überlegung: dann «denkt nach», sonst «spricht». */
export function lineIsReflection(text: string): boolean {
  const value = text.toLowerCase()
  if (value.includes('?') || value.includes('؟')) return true
  return /\b(warum|wieso|weshalb|vielleicht|überleg|ueberleg)\b/.test(value) || value.includes('denkt nach')
}

export type MimicHint = { kind: 'mimik'; name: string; mood: MimicMood }

function sameShot(
  hint: MimicHint,
  previous: { name?: string; mood?: MimicMood } | undefined,
  sameName: (a: string, b: string) => boolean,
): boolean {
  if (!previous?.name || !previous.mood) return false
  return sameName(hint.name, previous.name) && hint.mood === previous.mood
}

/**
 * Jemand spricht, der nicht auf dem Bild ist. Dann die Mimik des Zuhörers, der da ist.
 * Nicht «spricht»: das würde so tun, als sage der Zuhörer den Satz.
 */
export function listenerMimic(input: {
  people: string[]
  previous?: { name?: string; mood?: MimicMood }
  sameName: (a: string, b: string) => boolean
}): MimicHint {
  const people = input.people.filter((name) => name.trim())
  const previousName = input.previous?.name
  const other =
    previousName && input.previous?.mood === 'hoert'
      ? people.find((person) => !input.sameName(person, previousName))
      : undefined
  return { kind: 'mimik', name: other ?? people[0]!, mood: 'hoert' }
}

/** Sprecher spricht oder denkt. Sonst ein Zuhörer. Nie dasselbe Bild wie die Zeile davor. */
export function nextMimic(input: {
  people: string[]
  speaker?: string
  text?: string
  previous?: { name?: string; mood?: MimicMood }
  sameName: (a: string, b: string) => boolean
}): MimicHint {
  const people = input.people.filter((name) => name.trim())
  const speaker = people.find((name) => input.speaker && input.sameName(name, input.speaker))
  const other = (name: string) => people.find((person) => !input.sameName(person, name)) ?? people[0]!
  const previousName = input.previous?.name
  const listener =
    previousName && people.some((person) => input.sameName(person, previousName))
      ? other(previousName)
      : people[0]!
  const desired: MimicHint = speaker
    ? { kind: 'mimik', name: speaker, mood: lineIsReflection(input.text ?? '') ? 'denkt' : 'spricht' }
    : { kind: 'mimik', name: listener, mood: 'hoert' }
  if (!sameShot(desired, input.previous, input.sameName)) return desired
  const flipped: MimicHint =
    desired.mood === 'spricht'
      ? { kind: 'mimik', name: desired.name, mood: 'denkt' }
      : { kind: 'mimik', name: other(desired.name), mood: desired.mood === 'denkt' ? 'hoert' : 'spricht' }
  if (!sameShot(flipped, input.previous, input.sameName)) return flipped
  return { kind: 'mimik', name: other(desired.name), mood: 'spricht' }
}

export function mimicPrompt(input: {
  name: string
  mood: MimicMood
  placeLabel?: string
  /** Das vorige Bild zeigte kein grosses Gesicht. Einmal neu, strenger. */
  again?: boolean
}): string {
  const face =
    input.mood === 'spricht'
      ? 'The mouth is clearly open, as if speaking one word. One hand is raised in a small gesture.'
      : input.mood === 'hoert'
        ? 'A slight smile and a small nod, listening and agreeing. The mouth stays closed.'
        : 'The gaze goes slightly upward, thinking. The mouth stays closed. No big hand gesture.'
  return [
    `Close-up of ${input.name.trim()}.`,
    'Head and shoulders fill the picture. The face is large and looks straight at the camera. Both eyes are visible.',
    'Not a wide view of the room. The person is not small in the distance. Not seen from behind. Not the back of the head.',
    input.again
      ? 'The previous picture was wrong: the person was small or turned away. Paint the close-up again.'
      : '',
    'If a character sheet is attached, that face wins: same age, same beard or the same clean chin, same hair, same skin. Do not make the person younger. Do not thin the beard.',
    'The crop of the wide picture only gives the clothes, the light and the place. Do not copy the age, the beard, the distance or the back view from the crop.',
    'Do not invent a new outfit or a new place. Do not show a second person.',
    face,
    input.placeLabel?.trim() ? `Place: ${input.placeLabel.trim()}.` : '',
    'Whole picture, no text, no speech bubbles.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** true, wenn die Prüfung ein grosses Gesicht zur Kamera gesehen hat. */
export function mimicFaceIsClose(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false
  return (raw as { nah?: unknown }).nah === true
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n))
}

/** Ausschnitt um Kopf und Schultern, mit etwas Hintergrund. Anteile von 0 bis 1. */
export function mimicCropFractions(person: { head: FractionBox; body?: FractionBox }): FractionBox {
  const head = person.head
  const body = person.body
  const cx = head.x + head.w / 2
  const top = clamp01(head.y - head.h * 0.35)
  const bottom = clamp01(
    body ? Math.max(head.y + head.h, body.y + Math.min(body.h * 0.55, head.h * 2.4)) : head.y + head.h * 2.4,
  )
  const half = Math.max(head.w * 1.6, (bottom - top) * 0.62)
  const x = clamp01(cx - half)
  const right = clamp01(cx + half)
  const y = top
  const low = Math.max(bottom, y + 0.08)
  return {
    x: Math.round(x * 10000) / 10000,
    y: Math.round(y * 10000) / 10000,
    w: Math.round(Math.max(0.08, right - x) * 10000) / 10000,
    h: Math.round(Math.max(0.08, Math.min(1, low) - y) * 10000) / 10000,
  }
}

export function acceptedMimicUrl(
  shots: StageMimicShot[] | undefined,
  name: string | undefined,
  mood: MimicMood | undefined,
  sameName: (a: string, b: string) => boolean,
): string {
  if (!name?.trim() || !mood) return ''
  const shot = (shots ?? []).find((item) => sameName(item.name, name) && item.mood === mood)
  return shot?.url?.trim() || ''
}

export function writeMimicShot(
  shots: StageMimicShot[] | undefined,
  input: { name: string; mood: MimicMood; url?: string },
  mode: 'save' | 'remove',
  sameName: (a: string, b: string) => boolean,
): StageMimicShot[] {
  const name = input.name.trim()
  const rest = (shots ?? []).filter((item) => !(sameName(item.name, name) && item.mood === input.mood))
  if (mode === 'remove') return rest
  const url = input.url?.trim() || ''
  if (!url) return shots ?? []
  return [...rest, { name, mood: input.mood, url }]
}

export function writeMimicLiving(
  shots: StageMimicShot[] | undefined,
  input: { name: string; mouthUrl?: string; eyesUrl?: string },
  sameName: (a: string, b: string) => boolean,
): StageMimicShot[] {
  const name = input.name.trim()
  return (shots ?? []).map((shot) => {
    if (shot.mood !== 'spricht' || !sameName(shot.name, name)) return shot
    return {
      ...shot,
      ...(input.mouthUrl?.trim() ? { mouthUrl: input.mouthUrl.trim() } : {}),
      ...(input.eyesUrl?.trim() ? { eyesUrl: input.eyesUrl.trim() } : {}),
    }
  })
}
