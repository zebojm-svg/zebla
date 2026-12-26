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
  /** Mund zu. Ältere Fassung, nur noch als Ersatz fürs Blinzeln. */
  mouthUrl?: string
  /** Augen zu. Ältere Fassung, nur noch als Ersatz fürs Blinzeln. */
  eyesUrl?: string
  /** Augen zu, kurzes Blinzeln. Sonst dieselbe Vorlage. */
  blinkUrl?: string
  /** Blick leicht zur Seite oder nach oben. Sonst dieselbe Vorlage. */
  gazeUrl?: string
  /** Kleine Handgeste. Nur bei «spricht». */
  gestureUrl?: string
  /** Mund rund («o», «u»). Nur bei «spricht». */
  mouthRoundUrl?: string
  /** Ausgeschnittene Stücke der Fassungen: Abspielen legt nur sie über das Bild statt das ganze Bild zu tauschen. */
  patches?: LivingPatches
}

/** Zuerst nur diese Park-Geschichte. */
export const LIVING_DIALOG_ID = 'wCV13vbBCiQLjaEHTeki'

export function isLivingStory(dialogId?: string): boolean {
  return (dialogId || '') === LIVING_DIALOG_ID
}

export type LivingPart = 'blink' | 'gaze' | 'gesture' | 'mouth'

/** Höchstens drei Fassungen. Die Hand nur, wenn die Person spricht. */
export function livingParts(mood: MimicMood): LivingPart[] {
  return mood === 'spricht' ? ['blink', 'gaze', 'gesture'] : ['blink', 'gaze']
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

export type LivingJob = { name: string; mood: MimicMood; part: LivingPart }

/** Eine Fassung pro Mimik-Nahaufnahme und Teil. Tiere lässt der Aufrufer weg. */
export function livingJobs(
  shots: StageMimicShot[] | undefined,
  allow: (name: string) => boolean = () => true,
): LivingJob[] {
  const out: LivingJob[] = []
  for (const shot of shots ?? []) {
    const name = shot.name.trim()
    if (!shot.url?.trim() || !name || !allow(name)) continue
    for (const part of livingParts(shot.mood)) out.push({ name, mood: shot.mood, part })
  }
  return out
}

/** Ist dieses Lebendig-Bild schon gemalt? Mund: zu-Fassung an «spricht» und Mund im Bild beider. */
export function livingJobDone(
  job: LivingJob,
  shots: StageMimicShot[] | undefined,
  benchMouths: Array<{ name: string; url?: string; patch?: LivingPatch }> | undefined,
  sameName: (a: string, b: string) => boolean,
): boolean {
  // Fertig heisst: Es gibt ein Stück über dem heutigen Bild. Eine alte ganze Fassung ohne Stück zählt nicht.
  if (job.part === 'mouth') {
    const speaking = (shots ?? []).find((shot) => shot.mood === 'spricht' && sameName(shot.name, job.name))
    const closed =
      !speaking?.url?.trim() ||
      (Boolean(patchFor(speaking.patches?.mouthClosed, speaking.url)) &&
        Boolean(patchFor(speaking.patches?.mouthRound, speaking.url)))
    const bench = (benchMouths ?? []).some((item) => sameName(item.name, job.name) && Boolean(item.patch?.url))
    return closed && bench
  }
  const shot = (shots ?? []).find((item) => item.mood === job.mood && sameName(item.name, job.name))
  if (!shot) return false
  const key = job.part === 'blink' ? 'blink' : job.part === 'gaze' ? 'gaze' : 'hand'
  return Boolean(patchFor(shot.patches?.[key], shot.url))
}

export function livingEditCount(
  shots: StageMimicShot[] | undefined,
  allow: (name: string) => boolean = () => true,
): number {
  return livingJobs(shots, allow).length
}

export function livingBlinkPrompt(name: string): string {
  return `Edit this close-up of ${name}. Close both eyes fully, a short blink. Change only the eyes. Every other pixel stays the same: mouth, face, hair, hands, clothes, light, background, crop.`
}

export function livingGazePrompt(name: string): string {
  return `Edit this close-up of ${name}. Move only the gaze a little to the side or slightly upward. The head does not turn. Change only the direction of the eyes. Every other pixel stays the same: mouth, face, hair, hands, clothes, light, background, crop.`
}

export function livingGesturePrompt(name: string): string {
  return `Edit this picture of ${name}. Move one hand only a little, as in a small gesture while talking. If the hand holds a phone or an object, keep it in the hand exactly as it is; only the thumb or the fingers move slightly. Never near the face or the ear. Change only that hand. Every other pixel stays the same: eyes, mouth, face, hair, clothes, the phone, the bench, the neighbour, light, background, crop.`
}

/** Mund rund wie bei «o» oder «u», vom Mimik-Bild aus. */
export function livingRoundPrompt(name: string): string {
  return `Edit this picture of ${name.trim()}. Shape only the mouth into a small round «o», as when saying «o» or «u». Change only the mouth. Every other pixel stays the same: eyes, face, hair, hands, clothes, the neighbour, light, background, crop.`
}

/** Mund zu, vom Mimik-Bild aus. Alles andere bleibt. */
export function livingClosedPrompt(name: string): string {
  return `Edit this picture of ${name.trim()}. Close the mouth. Keep everything exactly as in this image: pose, seat, bench, background, clothes, the neighbour at the edge, the eyes, the hands. Do not put a hand near the face or the ear.`
}

export function livingMouthPrompt(name: string, others: string[]): string {
  const rest = others.map((item) => item.trim()).filter((item) => item && item.toLowerCase() !== name.trim().toLowerCase())
  const still = rest.length
    ? `${rest.join(' and ')} keep a closed mouth and do not move.`
    : 'Nobody else moves.'
  return `Edit this wide picture. Open only ${name.trim()}'s mouth a little, as if saying one word. ${still} Change only that mouth. Every other pixel stays the same: the other faces, eyes, hands, clothes, the bench, the place, the crop.`
}

export function writeBenchMouth(
  shots: Array<{ name: string; url?: string }> | undefined,
  patch: { name: string; url: string },
  sameName: (a: string, b: string) => boolean,
): Array<{ name: string; url?: string }> {
  const list = shots ?? []
  const index = list.findIndex((item) => sameName(item.name, patch.name))
  if (index < 0) return [...list, { name: patch.name, url: patch.url }]
  return list.map((item, at) => (at === index ? { name: item.name, url: patch.url } : item))
}

export function livingPrompt(name: string, part: LivingPart): string {
  if (part === 'gaze') return livingGazePrompt(name)
  if (part === 'gesture') return livingGesturePrompt(name)
  if (part === 'mouth') return livingMouthPrompt(name, [])
  return livingBlinkPrompt(name)
}

/** true, wenn die Prüfung sagt: ausser Augen oder Hand ist alles gleich. */
export function livingSameExcept(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false
  return (raw as { gleich?: unknown }).gleich === true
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

/** Figurenkarte oder Bogen nur als Gesicht. Pose und Ort kommen aus dem Ausschnitt. */
export function mimicFacePreface(name: string): string {
  return `Face template only for ${name.trim()}. Same age, same beard or the same clean chin, same hair, same skin. Do not copy the pose, the seat or the background from this reference.`
}

/** Der Ausdruck. Beim Sprechen dazu der offene Mund und die Hand auf Brusthöhe. */
export function mimicPrompt(input: {
  name: string
  mood: MimicMood
  placeLabel?: string
  /** Die vorige Bearbeitung hat Sitz, Bank oder die Hand verfehlt. Einmal neu. */
  again?: boolean
}): string {
  const expression =
    input.mood === 'spricht'
      ? 'speaking'
      : input.mood === 'hoert'
        ? 'listening with a slight smile'
        : 'thinking, with the gaze slightly upward'
  const hands =
    input.mood === 'spricht'
      ? 'and, for speaking, the mouth open and one small hand gesture at chest height (never near the face or ear).'
      : 'The mouth stays closed. Do not move either hand. Never put a hand near the face or the ear.'
  return [
    input.again
      ? 'The previous edit was wrong: the person moved, the bench disappeared, a hand went to the face or the ear, or the same person appeared twice.'
      : '',
    'The frame is 16:9.',
    'a single image of one scene, not a collage, not two panels, the person appears only once.',
    'Keep everything exactly as in this image: pose, seat, bench, background, clothes, the neighbour at the edge.',
    `Only change the face expression to ${expression}`,
    hands,
    'No text, no speech bubbles.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** true, wenn Sitz, Bank und die Hand weg vom Gesicht geblieben sind und niemand doppelt vorkommt. */
export function mimicEditHolds(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false
  const row = raw as { sitzt?: unknown; bank?: unknown; handWeg?: unknown; doppelt?: unknown; felder?: unknown }
  return row.sitzt === true && row.bank === true && row.handWeg === true && row.doppelt === false && row.felder === false
}

/** true, wenn die Prüfung ein grosses Gesicht zur Kamera gesehen hat. */
export function mimicFaceIsClose(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object') return false
  return (raw as { nah?: unknown }).nah === true
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n))
}

function boxSpan(part: FractionBox | undefined, fallback: FractionBox): { left: number; right: number } {
  const box = part ?? fallback
  return { left: box.x, right: box.x + box.w }
}

/**
 * Ausschnitt zum Bearbeiten: Kopf bis Hüfte, sitzend, ein Stück Bank,
 * und am Rand die Schulter oder der Arm des Nachbarn. Anteile von 0 bis 1.
 */
export function mimicSeatCrop(
  person: { head: FractionBox; body?: FractionBox },
  neighbours: Array<{ head: FractionBox; body?: FractionBox }> = [],
): FractionBox {
  const head = person.head
  const body = person.body
  const top = clamp01(head.y - head.h * 0.2)
  const hip = body ? body.y + body.h * 0.72 : head.y + head.h * 3.2
  const bottom = clamp01(Math.max(hip + head.h * 0.35, top + 0.2))
  const torso = boxSpan(body, head)
  const headSpan = boxSpan(head, head)
  const personLeft = Math.min(torso.left, headSpan.left)
  const personRight = Math.max(torso.right, headSpan.right)
  let left = personLeft - head.w * 0.45
  let right = personRight + head.w * 0.45
  const personCx = head.x + head.w / 2
  let nearest: { ocx: number; left: number; right: number; dist: number } | null = null
  for (const other of neighbours) {
    const ocx = other.head.x + other.head.w / 2
    if (Math.abs(ocx - personCx) < head.w * 0.4) continue
    const span = boxSpan(other.body, other.head)
    const otherLeft = Math.min(span.left, other.head.x)
    const otherRight = Math.max(span.right, other.head.x + other.head.w)
    const dist = Math.abs(ocx - personCx)
    if (!nearest || dist < nearest.dist) nearest = { ocx, left: otherLeft, right: otherRight, dist }
  }
  if (nearest) {
    const slice = Math.max(head.w * 0.55, (nearest.right - nearest.left) * 0.22)
    if (nearest.ocx > personCx) right = Math.max(right, nearest.left + slice)
    else left = Math.min(left, nearest.right - slice)
  }
  const x = clamp01(left)
  const far = clamp01(Math.max(x + 0.08, right))
  const y = top
  const low = Math.max(bottom, y + 0.08)
  return roundBox({
    x,
    y,
    w: Math.max(0.08, far - x),
    h: Math.max(0.08, Math.min(1, low) - y),
  })
}

const OUTPUT_W_OVER_H = 16 / 9

function roundBox(box: FractionBox): FractionBox {
  return {
    x: Math.round(box.x * 10000) / 10000,
    y: Math.round(box.y * 10000) / 10000,
    w: Math.round(box.w * 10000) / 10000,
    h: Math.round(box.h * 10000) / 10000,
  }
}

/**
 * Der Ausschnitt bekommt das Seitenverhältnis des Ausgabebilds (16:9).
 * Lieber mehr Umgebung als ein schmales Hochformat, das die Bild-KI zur Seite kopiert.
 */
export function cropToOutputFrame(
  box: FractionBox,
  sourceWidth: number,
  sourceHeight: number,
): FractionBox {
  if (sourceWidth < 8 || sourceHeight < 8 || box.w < 0.01 || box.h < 0.01) return box
  const target = OUTPUT_W_OVER_H / (sourceWidth / sourceHeight)
  const ratio = box.w / box.h
  if (Math.abs(ratio - target) <= 0.02) return box
  if (ratio < target) {
    const need = Math.min(1, box.h * target)
    const cx = box.x + box.w / 2
    let x = cx - need / 2
    if (x < 0) x = 0
    if (x + need > 1) x = Math.max(0, 1 - need)
    let y = box.y
    let h = box.h
    if (need < box.h * target - 0.001) {
      h = need / target
      const cy = box.y + box.h / 2
      y = cy - h / 2
      if (y < 0) y = 0
      if (y + h > 1) y = Math.max(0, 1 - h)
    }
    return roundBox({ x, y, w: need, h })
  }
  const need = Math.min(1, box.w / target)
  const cy = box.y + box.h / 2
  let y = cy - need / 2
  if (y < 0) y = 0
  if (y + need > 1) y = Math.max(0, 1 - need)
  let x = box.x
  let w = box.w
  if (need < box.w / target - 0.001) {
    w = need * target
    const cx = box.x + box.w / 2
    x = cx - w / 2
    if (x < 0) x = 0
    if (x + w > 1) x = Math.max(0, 1 - w)
  }
  return roundBox({ x, y, w, h: need })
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
  input: {
    name: string
    mood: MimicMood
    blinkUrl?: string
    gazeUrl?: string
    gestureUrl?: string
    mouthUrl?: string
    mouthRoundUrl?: string
  },
  sameName: (a: string, b: string) => boolean,
): StageMimicShot[] {
  const name = input.name.trim()
  return (shots ?? []).map((shot) => {
    if (shot.mood !== input.mood || !sameName(shot.name, name)) return shot
    const patches = { ...(shot.patches ?? {}) }
    if (input.blinkUrl?.trim()) delete patches.blink
    if (input.gazeUrl?.trim()) delete patches.gaze
    if (input.mouthUrl?.trim()) delete patches.mouthClosed
    if (input.gestureUrl?.trim()) delete patches.hand
    if (input.mouthRoundUrl?.trim()) delete patches.mouthRound
    return {
      ...shot,
      patches,
      ...(input.blinkUrl?.trim() ? { blinkUrl: input.blinkUrl.trim() } : {}),
      ...(input.gazeUrl?.trim() ? { gazeUrl: input.gazeUrl.trim() } : {}),
      ...(input.gestureUrl?.trim() ? { gestureUrl: input.gestureUrl.trim() } : {}),
      ...(input.mouthUrl?.trim() ? { mouthUrl: input.mouthUrl.trim() } : {}),
      ...(input.mouthRoundUrl?.trim() ? { mouthRoundUrl: input.mouthRoundUrl.trim() } : {}),
    }
  })
}

/** Welches Bild gerade sichtbar ist. Ohne Ton-Messung: Mund aus den Wortzeiten, sonst Augen, Blick, Hand. */
export function livingPictureSrc(input: {
  alive: boolean
  url: string
  pose: 'base' | 'blink' | 'gaze' | 'gesture'
  blinkUrl?: string
  gazeUrl?: string
  gestureUrl?: string
  /** Mund offen, zum Beispiel beide halbnah. */
  mouthUrl?: string
  /** Mund zu, vom Mimik-Bild «spricht». */
  mouthClosedUrl?: string
  mouthOpen: boolean
}): string {
  if (!input.alive) return input.url
  if (input.pose === 'blink' && input.blinkUrl) return input.blinkUrl
  if (input.pose === 'gaze' && input.gazeUrl) return input.gazeUrl
  if (input.pose === 'gesture' && input.gestureUrl) return input.gestureUrl
  if (input.mouthOpen && input.mouthUrl) return input.mouthUrl
  if (!input.mouthOpen && input.mouthClosedUrl) return input.mouthClosedUrl
  return input.url
}

/** Ausgeschnittenes Stück einer Lebendig-Fassung: liegt mit weichem Rand über dem Grundbild. */
export type LivingPatch = {
  url: string
  /** Das Grundbild, aus dem das Stück stammt. Nur über genau diesem Bild zeigen. */
  base: string
  /** Die gemalte Fassung, aus der es geschnitten ist. Ändert sie sich, wird neu geschnitten. */
  from: string
  /** Lage im Grundbild, Anteile 0–1. */
  x: number
  y: number
  w: number
  h: number
}

/** Welche Stücke es gibt: Augen zu, Blick, Mund zu (vom Mimik-Bild «spricht»). Die Hand folgt später. */
/** mouthRound: Mund rund wie bei «o» oder «u». hand: kleine Handbewegung, zum Beispiel der Daumen auf dem Handy. */
export type LivingPatches = Partial<Record<'blink' | 'gaze' | 'mouthClosed' | 'mouthRound' | 'hand', LivingPatch>>

/** Mund rund beim gerade gesprochenen Wort? Ein o oder u im Wort. Andere Schriften: jedes dritte Wort. */
export function mouthRoundAt(text: string | undefined, wordIndex: number | null | undefined): boolean {
  if (wordIndex == null || wordIndex < 0 || !text) return false
  const word = text.split(/\s+/).filter(Boolean)[wordIndex] ?? ''
  if (!word) return false
  if (/[a-zà-ÿ]/i.test(word)) return /[oòóôöuùúûü]/i.test(word)
  return wordIndex % 3 === 1
}


/** Ein Stück nur über genau dem Bild, aus dem es geschnitten ist. */
export function patchFor(patch: LivingPatch | undefined, shownUrl: string | undefined): LivingPatch | undefined {
  if (!patch?.url || !shownUrl) return undefined
  const plain = (value: string) => value.trim().split('?')[0]
  return plain(patch.base) === plain(shownUrl) ? patch : undefined
}
