/**
 * «Bild verschönern»: die Bühne ist die Vorlage.
 * Bis zu 6 Bilder. Reihenfolge: Raum, Figuren, Tiere, Stil, Bühne zuletzt.
 * Personen, die nicht auf dieser Bühne stehen, kommen nicht in den Text.
 */

import { characterCardPreface } from './film-figure-card.js'

/** Bilder an Gemini, die Bühne mitgezählt. Darüber wird gekürzt, nicht abgebrochen. */
export const STAGE_BEAUTIFY_MAX_IMAGES = 6

/** Schulter-Blick bleibt bei vier Vorlagen. */
const SHOULDER_MAX_IMAGES = 4

export const STAGE_BEAUTIFY_BRIEF =
  'Redraw this stage mock-up as a finished illustration. Keep EXACTLY: the same room, the same furniture in the same places, the same people, the same objects. Keep EXACTLY each person\'s position, size and facing direction. Arms, hands and posture may follow the action described for that person. Keep each facial expression exactly as on the stage. Do not add or remove any person or object. Make bodies, hands and furniture look natural. No text, no speech bubbles, no lettering or logos on clothes. The small dark name tags above the figures on the mock-up are only labels: do not draw them, no dark bars, boxes or signs where they were.'

export const STAGE_BEAUTIFY_ONE_LOOK_LINE =
  'ONLY the look of this person (face, hair, skin, clothes). Ignore their background completely.'

export const STAGE_BEAUTIFY_ROOM_LINE = 'Use exactly this room.'

export const STAGE_BEAUTIFY_STAMM_LINE =
  'Use exactly this room and its furniture. Do not copy any person from this photo.'

export const STAGE_BEAUTIFY_LOOK_LINE =
  'ONLY the look of these people (faces, hair, skin, clothes). Ignore their background completely.'

/** Der ganze Figurenbogen einer Person. Das Raster auf dem Blatt zählt nicht. */
export function characterSheetPreface(name: string, colorName?: string): string {
  const who = colorName?.trim() ? `the ${colorName.trim()} figure` : 'the figure'
  return `Character reference for ${name.trim()} (${who} on the stage): use ONLY the look of this person (face, hair, skin, clothes). Ignore the layout of this sheet. Ignore the background of the character sheet.`
}

/** Für die Mimik: das Gesicht auf dem Bogen gilt, auch wenn der Ausschnitt jünger wirkt. */
export function characterFacePreface(name: string, colorName?: string): string {
  const who = colorName?.trim() ? `the ${colorName.trim()} figure` : 'this person'
  return `FACE of ${name.trim()} (${who} on the character sheet). This face wins over every other photo: same age, same beard or the same clean chin, same hair, same skin. Do not make the person younger. Do not thin the beard. Ignore the sheet layout and its background.`
}

/** Ortsname aus dem Plan, danach der Gegenstand. Zum Beispiel «Im Park, Holzbank». */
export function placeOrderLine(label: string, things?: string): string {
  const place = label.trim()
  const extra = things?.trim() ?? ''
  if (place && extra) return `${place}, ${extra}`
  return place || extra
}

export const STAGE_BEAUTIFY_STYLE_LINE =
  'Style reference ONLY: match exactly this drawing technique (outlines, washes, colours, level of detail). Do NOT copy its person, its place or its scene.'

export const STAGE_BEAUTIFY_STAGE_LINE = 'Stage mock-up to redraw (composition is fixed):'

export type BeautifyRefKind = 'room' | 'people' | 'style'

export type PlannedBeautifyRef = {
  kind: BeautifyRefKind
  url: string
  preface: string
  /** Tier, das nur als kleines Bild mitgeht, wenn sonst zu viele Vorlagen wären. */
  small?: boolean
}

const PREFACE: Record<BeautifyRefKind, string> = {
  room: STAGE_BEAUTIFY_ROOM_LINE,
  people: STAGE_BEAUTIFY_LOOK_LINE,
  style: STAGE_BEAUTIFY_STYLE_LINE,
}

function cleanUrl(url: string | undefined): string {
  return url?.trim() ?? ''
}

export type BeautifyPersonRef = { url: string; name: string; colorName?: string; animal?: boolean; fromCard?: boolean; clothing?: string }

const ANIMAL_SMALL_LINE =
  'This animal is small, at the people\'s feet. Use only its look. Ignore the sheet layout.'

function personPreface(person: BeautifyPersonRef): string {
  return person.fromCard
    ? characterCardPreface(person.name, person.colorName, person.clothing)
    : characterSheetPreface(person.name, person.colorName)
}

function personRef(person: BeautifyPersonRef, small = false): PlannedBeautifyRef {
  return {
    kind: 'people',
    url: person.url,
    preface: small ? `${ANIMAL_SMALL_LINE} ${personPreface(person)}` : personPreface(person),
    ...(small ? { small: true } : {}),
  }
}

/**
 * Raum, Personen, Tiere, Stil. Die Bühne kommt danach und zählt mit, zusammen höchstens 6.
 * Wird es mehr, fällt zuerst der Stil weg. Dann werden Tiere ein kleines Bild.
 * Danach bleiben sie nur die kleine Puppe auf der Bühne. Es wird nie abgebrochen.
 */
export function planBeautifyRefs(input: {
  roomUrl?: string
  /** Das erste schöne Bild dieses Orts. Personen darauf nicht mitkopieren. */
  roomIsStamm?: boolean
  people?: BeautifyPersonRef[]
  styleUrl?: string
}): PlannedBeautifyRef[] {
  const roomUrl = cleanUrl(input.roomUrl)
  const people: BeautifyPersonRef[] = []
  const seen = new Set<string>()
  for (const person of input.people ?? []) {
    const url = cleanUrl(person.url)
    const name = person.name.trim()
    if (!url || !name || seen.has(url)) continue
    seen.add(url)
    people.push({ url, name, colorName: person.colorName, ...(person.animal ? { animal: true } : {}) })
  }
  const humans = people.filter((person) => !person.animal)
  const animals = people.filter((person) => person.animal)
  const styleUrl = cleanUrl(input.styleUrl)
  const maxRefs = STAGE_BEAUTIFY_MAX_IMAGES - 1
  const room: PlannedBeautifyRef[] = roomUrl
    ? [{ kind: 'room', url: roomUrl, preface: input.roomIsStamm ? STAGE_BEAUTIFY_STAMM_LINE : PREFACE.room }]
    : []
  const humanRefs = humans.map((person) => personRef(person))
  const style: PlannedBeautifyRef[] = styleUrl ? [{ kind: 'style', url: styleUrl, preface: PREFACE.style }] : []

  const pack = (animalRefs: PlannedBeautifyRef[], withStyle: boolean) => [
    ...room,
    ...humanRefs,
    ...animalRefs,
    ...(withStyle ? style : []),
  ]
  const fullAnimals = animals.map((person) => personRef(person))
  if (pack(fullAnimals, true).length <= maxRefs) return pack(fullAnimals, true)
  if (pack(fullAnimals, false).length <= maxRefs) return pack(fullAnimals, false)
  const smallAnimal = animals[0] ? [personRef(animals[0], true)] : []
  if (pack(smallAnimal, false).length <= maxRefs) return pack(smallAnimal, false)
  if (pack([], false).length <= maxRefs) return pack([], false)
  return pack([], false).slice(0, maxRefs)
}

/** Lage der Bühne, damit man sieht, ob sie nach dem Übernehmen noch dieselbe ist. */
export function stageLayoutKey(input: {
  backgroundUrl?: string
  placements: Array<{
    name: string
    poseId: string
    x: number
    y?: number
    scale: number
    flip?: boolean
    imageUrl?: string
    action?: string
  }>
  /** Nur wenn Jean-Marie die Dinge auf diesem Bild selbst eingetragen hat. */
  things?: string
  /** Kante in Prozent von oben. 0 ändert die alte Lage nicht. */
  splitY?: number
}): string {
  const anyAction = input.placements.some((pl) => (pl.action ?? '').trim())
  const figures = input.placements.map((pl) => {
    const parts = [
      pl.name.trim(),
      pl.poseId,
      Math.round(pl.x * 10) / 10,
      Math.round((pl.y ?? 0) * 10) / 10,
      Math.round(pl.scale * 100) / 100,
      pl.flip ? 1 : 0,
      pl.imageUrl?.trim() ?? '',
    ]
    if (anyAction) parts.push((pl.action ?? '').trim())
    return parts.join(':')
  })
  const things = input.things?.trim() ?? ''
  const split = input.splitY
  const edge = typeof split === 'number' && split > 8 && split < 92 ? `kante:${Math.round(split)}` : ''
  return [input.backgroundUrl?.trim() ?? '', ...figures, ...(things ? [`things:${things}`] : []), ...(edge ? [edge] : [])].join('|')
}

/** Der alte Beispieltext im Feld. Er ist kein Gegenstand der Geschichte. */
const THINGS_EXAMPLE = 'zeitung, gitarre'

/** Gegenstände aus der Geschichte, deren Name in dieser Zeile steht. */
export function thingsMentioned(propNames: string[], lineText: string): string {
  const found: string[] = []
  const seen = new Set<string>()
  for (const raw of propNames) {
    const name = raw.trim()
    const key = name.toLowerCase()
    if (name.length < 2 || seen.has(key)) continue
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(name)}(?![\\p{L}\\p{N}])`, 'iu')
    if (!re.test(lineText)) continue
    seen.add(key)
    found.push(name)
  }
  return found.join(', ')
}

/**
 * Was auf diesem Bild liegt. Ein eingetragener Text gilt so.
 * Sonst nur die genannten Gegenstände, nicht die ganze Handlung.
 */
export function objectNotesForPicture(input: {
  typed?: string
  propNames: string[]
  lineText: string
}): string {
  if (typeof input.typed === 'string' && input.typed.trim().toLowerCase() !== THINGS_EXAMPLE) {
    return input.typed.trim()
  }
  return thingsMentioned(input.propNames, input.lineText)
}

export function uniqueNames(names: string[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const raw of names) {
    const name = raw.trim()
    const key = name.toLowerCase()
    if (name.length < 2 || seen.has(key)) continue
    seen.add(key)
    out.push(name)
  }
  return out
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Namen, die nicht auf dieser Bühne stehen, aus dem Text nehmen. */
export function omitAbsentPeople(text: string, absent: string[]): string {
  let out = text
  const names = uniqueNames(absent).sort((a, b) => b.length - a.length)
  for (const name of names) {
    const re = new RegExp(`(?<![\\p{L}])${escapeRegExp(name)}(?![\\p{L}])`, 'giu')
    out = out.replace(re, '')
  }
  return out
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/([,.;:])\s*([,.;:])/g, '$1')
    .trim()
}

export function stageBeautifyPrompt(input: {
  styleSentence?: string
  roomDescription?: string
  objectNotes?: string
  peopleNames: string[]
  actions?: Array<{ name: string; action: string }>
  appearances?: Array<{ name: string; appearance: string }>
}): string {
  const lines = [STAGE_BEAUTIFY_BRIEF]
  const style = input.styleSentence?.trim() ?? ''
  if (style) lines.push('', `Drawing style: ${style}`)
  const room = input.roomDescription?.trim() ?? ''
  if (room) lines.push('', `Room: ${room}`)
  const objects = input.objectNotes?.trim() ?? ''
  if (objects) lines.push('', `What the objects are: ${objects}`)
  const people = uniqueNames(input.peopleNames)
  if (people.length) {
    lines.push('', `People in this picture, and nobody else: ${people.join(', ')}.`)
  } else {
    lines.push('', 'There are no people in this picture. Do not add any person.')
  }
  const allowed = new Set(people.map((name) => name.toLowerCase()))
  const actions = (input.actions ?? []).filter(
    (item) => item.action.trim() && allowed.has(item.name.trim().toLowerCase()),
  )
  if (actions.length) {
    lines.push('', 'What each person does:')
    for (const item of actions) lines.push(`${item.name.trim()}: ${item.action.trim()}`)
  }
  const appearances = (input.appearances ?? []).filter(
    (item) => item.appearance.trim() && allowed.has(item.name.trim().toLowerCase()),
  )
  if (appearances.length) {
    lines.push('', 'How each person looks:')
    for (const item of appearances) {
      lines.push(`Appearance of ${item.name.trim()}: ${item.appearance.trim()}`)
    }
  }
  return lines.join('\n')
}

export type BeautifyImagePart = {
  text?: string
  inlineData?: { mimeType: string; data: string }
}

/** Zweck-Satz, dann das Bild. Die Bühne ist das letzte Bild. */
export function stageBeautifyParts(input: {
  prompt: string
  refs: Array<{ preface: string; mimeType: string; data: string }>
  stage: { mimeType: string; data: string }
}): BeautifyImagePart[] {
  const maxRefs = STAGE_BEAUTIFY_MAX_IMAGES - 1
  const refs = input.refs.length > maxRefs ? input.refs.slice(0, maxRefs) : input.refs
  const parts: BeautifyImagePart[] = [{ text: input.prompt }]
  for (const ref of refs) {
    parts.push({ text: ref.preface })
    parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.data } })
  }
  parts.push({ text: STAGE_BEAUTIFY_STAGE_LINE })
  parts.push({ inlineData: { mimeType: input.stage.mimeType, data: input.stage.data } })
  return parts
}

export const SHOULDER_BASE_PREFACE =
  'Same place, same people, same clothes, same light. Only the camera moves.'

/** Immer bei Über-die-Schulter, als erste Vorlage und als erster Satz. */
export const SHOULDER_ONE_BENCH =
  'same bench, same place, the two people sit side by side on ONE bench, not facing each other'

/** Der Satz des Menschen steht vor allem anderen. Leer lässt den Auftrag unverändert. */
export function leadWithFix(note: string | undefined, prompt: string): string {
  const line = (note ?? '').trim().replace(/\s+/g, ' ').slice(0, 400)
  if (!line) return prompt
  return `Most important: ${line} ${prompt}`
}

/** Beide sitzen nebeneinander auf derselben Bank. Nur wenn der Ort eine Bank nennt und die Köpfe auf einer Höhe liegen. */
export const SHOULDER_SAME_BENCH =
  'Both sit side by side on the SAME bench, facing the viewer, turned slightly toward each other. Same bench: same wood, slats, armrests and colour as in the wide picture. Do not separate them, do not add a second bench, do not seat them opposite each other.'

/** Die andere Seite ist schon übernommen. Dieselbe Bank, nicht derselbe Blickwinkel. */
export const SHOULDER_REVERSE_PREFACE =
  'Reverse angle of the same moment. Match the bench, clothes and light exactly. Do NOT copy its camera angle.'

/** Köpfe gelten als nebeneinander, wenn ihre Mitte höchstens so weit auseinanderliegt. */
export const SHOULDER_SIDE_BY_SIDE_Y = 0.15

const SHOULDER_BEHIND_CAMERA =
  'The background is now the side that was behind the camera in the wide picture.'

/** true, wenn die beiden Köpfe im Grundbild etwa auf gleicher Höhe liegen. */
export function shoulderHeadsSideBySide(
  boxes: Array<{ head: { y: number; h: number } }>,
): boolean {
  if (boxes.length !== 2) return false
  const mid = (box: { head: { y: number; h: number } }) => box.head.y + box.head.h / 2
  return Math.abs(mid(boxes[0]!) - mid(boxes[1]!)) <= SHOULDER_SIDE_BY_SIDE_Y
}

/** Beide sitzen wie im Grundbild, ohne das Wort Bank. */
export const SHOULDER_SAME_SEAT =
  'Both sit as in the master shot, at the same table or seat, turned toward each other. The foreground person is seated too, seen from behind at seated eye level, close to the camera; the seat continues from the foreground to the person facing us. Do not separate them, do not add a second seat.'

function mentionsBench(text: string): boolean {
  return text.toLowerCase().includes('bank')
}

function poseWord(pose: 'sitzt' | 'steht' | undefined): string {
  if (pose === 'sitzt') return 'sits (sitzt)'
  if (pose === 'steht') return 'stands (steht)'
  return ''
}

/** Auftrag für einen Blick über die Schulter. Kein zweites Bild, keine Prüfung. */
export function shoulderPrompt(input: {
  faceName: string
  foregroundName: string
  placeLabel: string
  /** Ort und Szenenplan. «Bank» darin schaltet den Bank-Satz ein. */
  sceneText?: string
  foregroundOnLeft: boolean
  facePose?: 'sitzt' | 'steht'
  foregroundPose?: 'sitzt' | 'steht'
  /** Köpfe im Grundbild etwa auf gleicher Höhe. Dann schaut die Kamera die Bank entlang. */
  sideBySide?: boolean
}): string {
  const face = input.faceName.trim()
  const front = input.foregroundName.trim()
  const side = input.foregroundOnLeft ? 'left' : 'right'
  const place = input.placeLabel.trim()
  const lower = place.toLowerCase()
  const bench = mentionsBench(`${place}\n${input.sceneText ?? ''}`)
  const keep = [
    bench ? 'the same bench' : '',
    lower.includes('park') ? 'the same park' : '',
  ].filter(Boolean)
  const placeLine = keep.length
    ? `${keep.join(', ')}.`
    : place && place !== 'Ort'
      ? `the same place (${place}).`
      : 'the same place.'
  const bothSit = input.facePose === 'sitzt' && input.foregroundPose === 'sitzt'
  const alongBench = bothSit && bench && input.sideBySide === true
  const facePose = poseWord(input.facePose)
  const frontPose = poseWord(input.foregroundPose)
  const cameraEnd = input.foregroundOnLeft ? 'left' : 'right'
  const beyond = input.foregroundOnLeft ? 'right' : 'left'
  const alongLine = alongBench
    ? `In the wide picture both sit side by side on one bench, facing the viewer, turned slightly toward each other. Now the camera stands at the ${cameraEnd} end of the same bench, just behind ${front}'s shoulder, and looks ALONG the bench toward ${face}, who sits on the same bench a little further away, turned toward ${front}. The bench runs diagonally from the foreground to ${face}. The background is what lies to the ${beyond} of the wide picture, beyond ${face}; keep the same trees, path and light. Same bench: same wood, slats, armrests and colour as in the wide picture.`
    : ''
  return [
    SHOULDER_ONE_BENCH,
    bothSit ? 'Over-the-shoulder shot, seated eye level.' : 'Over-the-shoulder shot, eye level.',
    alongBench
      ? "Keep the 180-degree rule: the camera stays on the viewer's side of the bench and does not jump to the far side."
      : 'Keep the 180-degree rule: the camera stays on the same side of the line between the two people, so each still looks towards the other.',
    SHOULDER_BASE_PREFACE,
    `The camera is behind ${front}, who is on the ${side} in the wide picture, looking over their shoulder at ${face}.`,
    `We see ${face}'s face. Of ${front} we see only the back of the head and one shoulder, soft and out of focus in the foreground.`,
    facePose ? `${face} ${facePose}.` : '',
    frontPose ? `${front} ${frontPose}.` : '',
    alongBench ? SHOULDER_SAME_BENCH : bothSit && !bench ? SHOULDER_SAME_SEAT : '',
    bothSit && bench && !alongBench ? 'Same bench as in the wide picture. Do not add a second bench.' : '',
    place && place !== 'Ort' ? `Place: ${place}.` : '',
    alongLine ? `${placeLine} ${alongLine}` : `${placeLine} ${SHOULDER_BEHIND_CAMERA}`,
    'Whole picture, no crop. No text, no speech bubbles.',
  ]
    .filter(Boolean)
    .join(' ')
}

export type ShoulderRefPlan = {
  role: 'base' | 'face' | 'foreground' | 'reverse'
  preface: string
  url: string
}

/** Grundbild, dann der Bogen des Gesichts, dann der Bogen im Vordergrund. Höchstens 4. */
export function planShoulderRefs(input: {
  baseUrl: string
  faceName: string
  faceUrl?: string
  faceColor?: string
  foregroundName: string
  foregroundUrl?: string
  foregroundColor?: string
  /** Übernommene andere Seite. Kommt als letzte Vorlage, höchstens die vierte. */
  reverseUrl?: string
}): ShoulderRefPlan[] {
  const out: ShoulderRefPlan[] = []
  const push = (role: ShoulderRefPlan['role'], preface: string, url: string | undefined) => {
    const clean = url?.trim() ?? ''
    if (!clean || out.length >= SHOULDER_MAX_IMAGES) return
    if (out.some((item) => item.url === clean)) return
    out.push({ role, preface, url: clean })
  }
  push('base', `${SHOULDER_ONE_BENCH}. ${SHOULDER_BASE_PREFACE}`, input.baseUrl)
  push('face', characterSheetPreface(input.faceName, input.faceColor), input.faceUrl)
  push('foreground', characterSheetPreface(input.foregroundName, input.foregroundColor), input.foregroundUrl)
  push('reverse', SHOULDER_REVERSE_PREFACE, input.reverseUrl)
  return out
}

/** Zweck-Satz, dann die Vorlagen. Keine Bühne, kein Stil. */
export function shoulderParts(input: {
  prompt: string
  images: Array<{ preface: string; mimeType: string; data: string }>
}): BeautifyImagePart[] {
  if (input.images.length > SHOULDER_MAX_IMAGES) throw new Error('Höchstens 4 Vorlagen.')
  const parts: BeautifyImagePart[] = [{ text: input.prompt }]
  for (const image of input.images) {
    parts.push({ text: image.preface })
    parts.push({ inlineData: { mimeType: image.mimeType, data: image.data } })
  }
  return parts
}
