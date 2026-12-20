/**
 * Kamera-Regie: eine Einstellung pro Zeile, ein Text-Aufruf für die Geschichte.
 * Was nicht geht, fällt auf die heutige Regel zurück. Nie ein leeres Bild.
 */

import { sameFigureName } from './film-figure-sheet.js'
import { lineStoryText } from './film-dialog-native.js'
import { type MimicMood, MIMIC_MOODS } from './film-mimic.js'
import { scenePlanRows } from './film-stage-plan.js'
import {
  dialogLinesOnPanel,
  type FilmStoryboard,
  type FilmStoryboardPanel,
} from './film-storyboard.js'
import { inferDialogLineKind, type Dialog, type DialogLine } from './types.js'
import { PRICE_RAPPEN } from './price-table.js'

function canonicalThingName(name: string): string {
  const key = name.trim().toLowerCase()
  if (key === 'kessel' || key === 'teekessel' || key === 'wasserkessel') return 'Kessel'
  return name.trim()
}

export const CAMERA_SHOT_RULES =
  'Pro Zeile genau eine Einstellung: totale; halbnah {a, b}; nah {a}; ding {thing}; mimik {a, mood: spricht|hoert|denkt}; schwenk {von, nach}; zoom {auf, richtung: rein|raus}. Keine Schulter-Bilder, keine neuen Orte, keine Personen die nicht da sind, keine Dinge ohne Box. 1. Jede Szene beginnt mit totale (oder zoom raus aus einer Totale). 2. Höchstens 3 gleiche Einstellungsarten hintereinander. Verstoss: eine andere Art (halbnah der beiden, Reaktion von wer zuhört wenn die Art dann eine andere ist, sonst schwenk oder zoom) — nicht die alte Regel, nie die Zeile leer lassen. 3. Dialog zwischen zwei Personen: Schuss–Gegenschuss. Höchstens etwa die Hälfte der Dialogzeilen mimik spricht. Wer spricht, ist meistens im Bild. Reaktion (mimik hoert oder denkt von wer zuhört, am liebsten von wer angesprochen wird) nur bei Fragen, Pointen, Überraschung, peinlichen Momenten — höchstens jede 3. Dialogzeile und nie zwei hintereinander. Innere Gedanken, heimlich, flüstert: mimik denkt von wer spricht. 4. ding nur, wenn genau dieses Ding in der Zeile vorkommt — nicht irgendeine Box der Szene. 5. Erzähler und Handlung: totale, halbnah, schwenk oder zoom — kein Gesicht. 6. Höchstens zwei gemalte Gesichter pro sprechender Person in der Szene. denkt nur, wo die Geschichte es trägt. Die Liste der nötigen Gesichter steht unter gesichter. 7. Links und rechts bleibt, weil alles aus demselben Grundbild kommt — keine Spiegelungen. Pro Szene mindestens ein schwenk oder zoom, wenn zwei Personen im Grundbild sind. Szenenende gern zoom raus.'

export const MIMIC_FACE_RAPPEN = PRICE_RAPPEN.imageLite1k

export type CameraShotKind = 'totale' | 'halbnah' | 'nah' | 'ding' | 'mimik' | 'schwenk' | 'zoom'

export type CameraShot = {
  kind: CameraShotKind
  a?: string
  b?: string
  thing?: string
  mood?: MimicMood
  von?: string
  nach?: string
  auf?: string
  richtung?: 'rein' | 'raus'
  hand?: boolean
}

export type ShotFace = {
  szene: string
  name: string
  mood: MimicMood
}

export type StageShotPlan = {
  source: 'regie' | 'hand'
  updatedAt: string
  lines: Record<string, CameraShot>
  faces: ShotFace[]
}

export type ShotWorld = {
  sceneKey: string
  people: string[]
  things: string[]
  speakers: string[]
}

export type ShotLineInfo = {
  id: string
  speaker: string
  kind: 'speech' | 'action' | 'narrator' | ''
  text: string
  sceneKey: string
}

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function moodOf(value: unknown): MimicMood | undefined {
  const mood = textOf(value).toLowerCase()
  if (mood === 'spricht' || mood === 'hoert' || mood === 'denkt') return mood
  if (mood === 'hört' || mood === 'hoert zu' || mood === 'hört zu') return 'hoert'
  if (mood === 'denkt nach' || mood === 'think') return 'denkt'
  if (mood === 'speak' || mood === 'talk') return 'spricht'
  return undefined
}

function kindOf(value: unknown): CameraShotKind | undefined {
  const kind = textOf(value).toLowerCase()
  if (kind === 'totale' || kind === 'wide' || kind === 'establishing') return 'totale'
  if (kind === 'halbnah' || kind === 'medium') return 'halbnah'
  if (kind === 'nah' || kind === 'close' || kind === 'closeup') return 'nah'
  if (kind === 'ding' || kind === 'insert' || kind === 'prop') return 'ding'
  if (kind === 'mimik' || kind === 'face' || kind === 'expression') return 'mimik'
  if (kind === 'schwenk' || kind === 'pan') return 'schwenk'
  if (kind === 'zoom') return 'zoom'
  return undefined
}

function pickName(world: ShotWorld, raw: string): string | undefined {
  const name = raw.trim()
  if (!name) return undefined
  const person = world.people.find((item) => sameFigureName(item, name))
  if (person) return person
  const thing = world.things.find(
    (item) => canonicalThingName(item).toLowerCase() === canonicalThingName(name).toLowerCase(),
  )
  return thing
}

function sameSubject(a: string, b: string): boolean {
  if (sameFigureName(a, b)) return true
  return canonicalThingName(a).toLowerCase() === canonicalThingName(b).toLowerCase()
}

export function mentionedThing(text: string, things: string[]): string | undefined {
  const hay = text.trim()
  if (!hay) return undefined
  let best: { name: string; at: number } | undefined
  for (const name of things) {
    const key = canonicalThingName(name)
    if (key.length < 3) continue
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu')
    const match = re.exec(hay)
    if (!match) continue
    if (!best || match.index < best.at || (match.index === best.at && key.length > best.name.length)) {
      best = { name: key, at: match.index }
    }
  }
  return best?.name
}

export function parseCameraShot(raw: unknown, world: ShotWorld): CameraShot | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const row = raw as Record<string, unknown>
  const kind = kindOf(row.einstellung ?? row.kind ?? row.shot)
  if (!kind) return undefined
  const personA = pickName(world, textOf(row.a ?? row.name ?? row.wer ?? row.person))
  const personB = pickName(world, textOf(row.b ?? row.other ?? row.mit))
  const thing = pickName(world, textOf(row.thing ?? row.ding ?? row.aufDing)) ?? personA
  const von = pickName(world, textOf(row.von ?? row.from ?? row.start))
  const nach = pickName(world, textOf(row.nach ?? row.to ?? row.ende))
  const auf = pickName(world, textOf(row.auf ?? row.target ?? row.a))
  const richtung = textOf(row.richtung ?? row.direction).toLowerCase()
  const dir: 'rein' | 'raus' | undefined = richtung === 'raus' || richtung === 'out' ? 'raus' : richtung === 'rein' || richtung === 'in' ? 'rein' : undefined
  if (kind === 'totale') return { kind: 'totale' }
  if (kind === 'halbnah') {
    const a = personA ?? world.people[0]
    const b = personB ?? world.people.find((name) => a && !sameFigureName(name, a))
    if (!a || !b) return undefined
    return { kind: 'halbnah', a, b }
  }
  if (kind === 'nah') {
    if (!personA || !world.people.some((name) => sameFigureName(name, personA))) return undefined
    return { kind: 'nah', a: personA }
  }
  if (kind === 'ding') {
    const named = thing && world.things.some((item) => sameSubject(item, thing)) ? canonicalThingName(thing) : undefined
    if (!named) return undefined
    return { kind: 'ding', thing: named }
  }
  if (kind === 'mimik') {
    const mood = moodOf(row.mood ?? row.mimik) ?? 'spricht'
    if (!personA || !world.people.some((name) => sameFigureName(name, personA))) return undefined
    return { kind: 'mimik', a: personA, mood }
  }
  if (kind === 'schwenk') {
    const from = von ?? world.people[0]
    const to = nach ?? world.people.find((name) => from && !sameFigureName(name, from)) ?? world.things[0]
    if (!from || !to || sameSubject(from, to)) return undefined
    return { kind: 'schwenk', von: from, nach: to }
  }
  if (kind === 'zoom') {
    const target = auf ?? personA ?? world.people[0] ?? world.things[0]
    if (!target) return undefined
    return { kind: 'zoom', auf: target, richtung: dir ?? 'rein' }
  }
  return undefined
}

/** Fehlende a/b, auf/richtung, von/nach — der Code darf das füllen, die Aufsicht-Regie nicht melden. */
export function fillCameraShotDefaults(shot: CameraShot, world: ShotWorld): CameraShot {
  const first = world.people[0]
  const second = world.people.find((name) => first && !sameFigureName(name, first))
  const thing = world.things[0]
  if (shot.kind === 'halbnah') {
    const a = shot.a?.trim() || first
    const b = shot.b?.trim() || second
    return a && b ? { ...shot, a, b } : shot
  }
  if (shot.kind === 'nah' || shot.kind === 'mimik') {
    const a = shot.a?.trim() || first
    return a ? { ...shot, a } : shot
  }
  if (shot.kind === 'ding') {
    const named = shot.thing?.trim() || thing
    return named ? { ...shot, thing: canonicalThingName(named) } : shot
  }
  if (shot.kind === 'schwenk') {
    const von = shot.von?.trim() || first
    const nach = shot.nach?.trim() || second || thing
    return von && nach && !sameSubject(von, nach) ? { ...shot, von, nach } : shot
  }
  if (shot.kind === 'zoom') {
    const auf = shot.auf?.trim() || first || thing
    return auf ? { ...shot, auf, richtung: shot.richtung ?? 'rein' } : shot
  }
  return shot
}

export function shotIsPossible(shot: CameraShot, world: ShotWorld): boolean {
  const hasPerson = (name?: string) => Boolean(name && world.people.some((item) => sameFigureName(item, name)))
  const hasThing = (name?: string) =>
    Boolean(name && world.things.some((item) => sameSubject(item, name)))
  const hasSubject = (name?: string) => hasPerson(name) || hasThing(name)
  if (shot.kind === 'totale') return true
  if (shot.kind === 'halbnah') return hasPerson(shot.a) && hasPerson(shot.b)
  if (shot.kind === 'nah') return hasPerson(shot.a)
  if (shot.kind === 'ding') return hasThing(shot.thing)
  if (shot.kind === 'mimik') return hasPerson(shot.a) && Boolean(shot.mood)
  if (shot.kind === 'schwenk') return hasSubject(shot.von) && hasSubject(shot.nach)
  if (shot.kind === 'zoom') return hasSubject(shot.auf) && (shot.richtung === 'rein' || shot.richtung === 'raus')
  return false
}

function isFaceShot(shot: CameraShot | undefined): boolean {
  if (!shot) return false
  if (shot.kind === 'mimik') return true
  if (shot.kind === 'nah') return true
  return false
}

function openingOk(shot: CameraShot | undefined): boolean {
  if (!shot) return false
  if (shot.kind === 'totale') return true
  return shot.kind === 'zoom' && shot.richtung === 'raus'
}

function lineAllowsFace(kind: ShotLineInfo['kind']): boolean {
  return kind === 'speech'
}

export function wantsThink(text: string): boolean {
  return /(heimlich|flüstert|flüster|für sich|innerlich|denkt|dachte|zu sich|bitte kein)/i.test(text)
}

export function wantsReaction(text: string): boolean {
  if (/[?？]/.test(text)) return true
  // Ein langer Ausruf allein ist keine Reaktion wert: sonst sieht man ständig wer zuhört.
  return /(peinlich|verlegen|überrascht|unglaublich|was soll)/i.test(text)
}

export function lineMentionsThing(text: string, world: ShotWorld, thing?: string): boolean {
  if (!thing) return false
  const named = mentionedThing(text, world.things)
  return Boolean(named && sameSubject(named, thing))
}

function speakerInWorld(world: ShotWorld, speaker: string): string | undefined {
  return world.people.find((name) => sameFigureName(name, speaker))
}

function listenerInWorld(world: ShotWorld, speaker: string, text = '', before = ''): string | undefined {
  const who = speakerInWorld(world, speaker)
  const others = world.people.filter((name) => !who || !sameFigureName(name, who))
  // Angesprochen: Name im Satz, oder Mama/Papa in der Sprache der Geschichte.
  const said = text.toLowerCase()
  const named = others.find((name) => {
    const n = name.toLowerCase()
    if (n.length >= 3 && said.includes(n)) return true
    if (/^(mama|mutter|mom|maman|mamá|mamma|madre|mère)$/.test(n)) return /\b(mama|maman|mamá|mamma|mom|mum|mutter|mère|madre)\b/.test(said)
    if (/^(papa|vater|dad|papá|padre|père)$/.test(n)) return /\b(papa|papá|dad|vater|père|padre)\b/.test(said)
    return false
  })
  if (named) return named
  const previous = before ? others.find((name) => sameFigureName(name, before)) : undefined
  return previous ?? others[0]
}

export function otherShotFor(
  line: ShotLineInfo,
  world: ShotWorld,
  blocked: CameraShotKind,
): CameraShot | undefined {
  const speaker = speakerInWorld(world, line.speaker)
  const other = listenerInWorld(world, line.speaker)
  const mentioned = mentionedThing(line.text, world.things)
  const pair =
    world.people.length >= 2
      ? { a: world.people[0]!, b: world.people.find((name) => !sameFigureName(name, world.people[0]!)) }
      : undefined
  const tryShot = (shot: CameraShot): CameraShot | undefined =>
    shot.kind !== blocked && shotIsPossible(shot, world) ? shot : undefined
  if (line.kind === 'speech') {
    return (
      (pair?.b && tryShot({ kind: 'halbnah', a: pair.a, b: pair.b })) ||
      (speaker && other && tryShot({ kind: 'schwenk', von: speaker, nach: other })) ||
      (mentioned && tryShot({ kind: 'ding', thing: mentioned })) ||
      (speaker && tryShot({ kind: 'zoom', auf: speaker, richtung: 'rein' })) ||
      (other && tryShot({ kind: 'nah', a: other })) ||
      (other && tryShot({ kind: 'mimik', a: other, mood: 'hoert' })) ||
      tryShot({ kind: 'totale' })
    )
  }
  return (
    (mentioned && tryShot({ kind: 'ding', thing: mentioned })) ||
    (pair?.b && tryShot({ kind: 'schwenk', von: pair.a, nach: pair.b })) ||
    (pair?.b && tryShot({ kind: 'halbnah', a: pair.a, b: pair.b })) ||
    (world.people[0] && tryShot({ kind: 'zoom', auf: world.people[0], richtung: 'raus' })) ||
    tryShot({ kind: 'totale' })
  )
}

function rewriteSpeechShot(line: ShotLineInfo, world: ShotWorld, shot: CameraShot, before = ''): CameraShot {
  if (shot.hand || shot.kind !== 'mimik' || !shot.a) return shot
  if (wantsThink(line.text) && sameFigureName(shot.a, line.speaker)) {
    return { kind: 'mimik', a: shot.a, mood: 'denkt' }
  }
  if (!wantsReaction(line.text)) return shot
  const listener = listenerInWorld(world, line.speaker, line.text, before)
  if (!listener) return shot
  return { kind: 'mimik', a: listener, mood: wantsThink(line.text) ? 'denkt' : 'hoert' }
}

/** Gesicht von jemandem, der in dieser Zeile nicht spricht. */
function isReaction(line: ShotLineInfo, shot: CameraShot | undefined): boolean {
  return Boolean(
    shot && !shot.hand && shot.kind === 'mimik' && shot.a && !sameFigureName(shot.a, line.speaker),
  )
}

/**
 * Wer spricht, ist meistens im Bild. Reaktionen nur bei Fragen und Überraschung,
 * nie zwei hintereinander und höchstens jede dritte Dialogzeile einer Szene.
 */
function limitReactions(
  lines: ShotLineInfo[],
  worldOf: (sceneKey: string) => ShotWorld | undefined,
  next: Record<string, CameraShot>,
): void {
  let scene = ''
  let speech = 0
  let reactions = 0
  let lastWasReaction = false
  for (const line of lines) {
    if (line.sceneKey !== scene) {
      scene = line.sceneKey
      speech = 0
      reactions = 0
      lastWasReaction = false
    }
    if (line.kind !== 'speech') continue
    speech += 1
    const shot = next[line.id]
    if (!isReaction(line, shot)) {
      lastWasReaction = false
      continue
    }
    const allowed = wantsReaction(line.text) && !lastWasReaction && (reactions + 1) * 3 <= speech + 1
    if (allowed) {
      reactions += 1
      lastWasReaction = true
      continue
    }
    const world = worldOf(line.sceneKey)
    const speaker = world ? speakerInWorld(world, line.speaker) : undefined
    if (speaker) next[line.id] = { kind: 'mimik', a: speaker, mood: wantsThink(line.text) ? 'denkt' : 'spricht' }
    else delete next[line.id]
    lastWasReaction = false
  }
}

function ensureSceneMotion(
  lines: ShotLineInfo[],
  worlds: ShotWorld[],
  next: Record<string, CameraShot>,
): void {
  for (const world of worlds) {
    if (world.people.length < 2) continue
    const scene = lines.filter((line) => line.sceneKey === world.sceneKey)
    if (!scene.length) continue
    const hasMotion = scene.some((line) => {
      const shot = next[line.id]
      return shot?.kind === 'schwenk' || shot?.kind === 'zoom'
    })
    if (hasMotion) continue
    const firstId = scene[0]?.id
    const lastId = scene[scene.length - 1]?.id
    const free = (line: ShotLineInfo) => {
      const shot = next[line.id]
      if (!shot || shot.hand || line.id === firstId) return false
      if (shot.kind === 'ding' || shot.kind === 'schwenk' || shot.kind === 'zoom') return false
      if (shot.kind === 'mimik' && shot.mood !== 'spricht') return false
      return true
    }
    const lastOk =
      lastId && lastId !== firstId && next[lastId] && !next[lastId]?.hand && free(scene[scene.length - 1]!)
        ? scene[scene.length - 1]
        : undefined
    const pick = lastOk ?? [...scene].reverse().find(free)
    if (!pick) continue
    const from = world.people[0]!
    const to = world.people.find((name) => !sameFigureName(name, from))
    next[pick.id] =
      pick.id === lastId
        ? { kind: 'zoom', auf: from, richtung: 'raus' }
        : to
          ? { kind: 'schwenk', von: from, nach: to }
          : { kind: 'zoom', auf: from, richtung: 'raus' }
  }
}

export function faceBudgetFor(speakers: number, perSpeaker = 2): number {
  return Math.max(0, Math.max(0, speakers) * perSpeaker)
}

function sceneSpeakerCount(worlds: ShotWorld[], sceneKey: string): number {
  return worlds.find((item) => item.sceneKey === sceneKey)?.speakers.length ?? 0
}

function dropExtraFaces(faces: ShotFace[], worlds: ShotWorld[], perSpeaker = 2): ShotFace[] {
  const kept: ShotFace[] = []
  const used = new Map<string, number>()
  const order: MimicMood[] = ['hoert', 'denkt', 'spricht']
  const sorted = [...faces].sort((a, b) => order.indexOf(a.mood) - order.indexOf(b.mood))
  for (const face of sorted) {
    const key = face.szene
    const cap = faceBudgetFor(sceneSpeakerCount(worlds, key), perSpeaker)
    const have = used.get(key) ?? 0
    if (have >= cap) continue
    if (kept.some((item) => item.szene === face.szene && sameFigureName(item.name, face.name) && item.mood === face.mood)) {
      continue
    }
    kept.push(face)
    used.set(key, have + 1)
  }
  return kept
}

function parseFace(raw: unknown, worlds: ShotWorld[]): ShotFace | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const row = raw as Record<string, unknown>
  const name = textOf(row.name ?? row.a ?? row.person)
  const mood = moodOf(row.mood ?? row.mimik)
  const szene = textOf(row.szene ?? row.scene ?? row.sceneKey)
  if (!name || !mood) return undefined
  const world =
    worlds.find((item) => item.sceneKey === szene) ??
    worlds.find((item) => item.people.some((person) => sameFigureName(person, name)))
  if (!world || !world.people.some((person) => sameFigureName(person, name))) return undefined
  return { szene: world.sceneKey, name: world.people.find((person) => sameFigureName(person, name)) ?? name, mood }
}

export function normalizeCameraShot(shot: CameraShot): CameraShot {
  if (shot.kind === 'totale') return shot.hand ? { kind: 'totale', hand: true } : { kind: 'totale' }
  const hand = shot.hand ? { hand: true as const } : {}
  if (shot.kind === 'halbnah') return { kind: 'halbnah', a: shot.a ?? '', b: shot.b ?? '', ...hand }
  if (shot.kind === 'nah') return { kind: 'nah', a: shot.a ?? '', ...hand }
  if (shot.kind === 'ding') return { kind: 'ding', thing: canonicalThingName(shot.thing ?? ''), ...hand }
  if (shot.kind === 'mimik') return { kind: 'mimik', a: shot.a ?? '', mood: shot.mood ?? 'spricht', ...hand }
  if (shot.kind === 'schwenk') return { kind: 'schwenk', von: shot.von ?? '', nach: shot.nach ?? '', ...hand }
  return { kind: 'zoom', auf: shot.auf ?? '', richtung: shot.richtung ?? 'rein', ...hand }
}

export function encodeCameraShot(shot: CameraShot): string {
  if (shot.kind === 'totale') return 'totale'
  if (shot.kind === 'halbnah') return `halbnah:${shot.a ?? ''}|${shot.b ?? ''}`
  if (shot.kind === 'nah') return `nah:${shot.a ?? ''}`
  if (shot.kind === 'ding') return `ding:${shot.thing ?? ''}`
  if (shot.kind === 'mimik') return `mimik:${shot.a ?? ''}:${shot.mood ?? 'spricht'}`
  if (shot.kind === 'schwenk') return `schwenk:${shot.von ?? ''}|${shot.nach ?? ''}`
  return `zoom:${shot.richtung ?? 'rein'}:${shot.auf ?? ''}`
}

export function decodeCameraShot(value: string, world: ShotWorld): CameraShot | undefined {
  const raw = value.trim()
  if (raw === 'totale') return parseCameraShot({ einstellung: 'totale' }, world)
  if (raw.startsWith('halbnah:')) {
    const [a, b] = raw.slice('halbnah:'.length).split('|')
    return parseCameraShot({ einstellung: 'halbnah', a, b }, world)
  }
  if (raw.startsWith('nah:')) return parseCameraShot({ einstellung: 'nah', a: raw.slice(4) }, world)
  if (raw.startsWith('ding:')) return parseCameraShot({ einstellung: 'ding', thing: raw.slice(5) }, world)
  if (raw.startsWith('mimik:')) {
    const [, a, mood] = raw.split(':')
    return parseCameraShot({ einstellung: 'mimik', a, mood }, world)
  }
  if (raw.startsWith('schwenk:')) {
    const [von, nach] = raw.slice('schwenk:'.length).split('|')
    return parseCameraShot({ einstellung: 'schwenk', von, nach }, world)
  }
  if (raw.startsWith('zoom:')) {
    const [, richtung, auf] = raw.split(':')
    return parseCameraShot({ einstellung: 'zoom', auf, richtung }, world)
  }
  return parseCameraShot({ einstellung: raw }, world)
}

export type CameraChoice = { value: string; shot: CameraShot }

export function cameraChoicesFor(world: ShotWorld): CameraChoice[] {
  const out: CameraChoice[] = [{ value: 'totale', shot: { kind: 'totale' } }]
  const people = world.people
  const things = world.things
  if (people.length >= 2) {
    for (let i = 0; i < people.length; i += 1) {
      for (let j = i + 1; j < people.length; j += 1) {
        const shot: CameraShot = { kind: 'halbnah', a: people[i], b: people[j] }
        out.push({ value: encodeCameraShot(shot), shot })
      }
    }
  }
  for (const name of people) {
    const nah: CameraShot = { kind: 'nah', a: name }
    out.push({ value: encodeCameraShot(nah), shot: nah })
    for (const mood of MIMIC_MOODS) {
      const mimik: CameraShot = { kind: 'mimik', a: name, mood }
      out.push({ value: encodeCameraShot(mimik), shot: mimik })
    }
  }
  for (const thing of things) {
    const ding: CameraShot = { kind: 'ding', thing }
    out.push({ value: encodeCameraShot(ding), shot: ding })
  }
  const subjects = [...people, ...things]
  for (let i = 0; i < subjects.length; i += 1) {
    for (let j = 0; j < subjects.length; j += 1) {
      if (i === j) continue
      const shot: CameraShot = { kind: 'schwenk', von: subjects[i], nach: subjects[j] }
      out.push({ value: encodeCameraShot(shot), shot })
    }
  }
  for (const name of subjects) {
    const rein: CameraShot = { kind: 'zoom', auf: name, richtung: 'rein' }
    const raus: CameraShot = { kind: 'zoom', auf: name, richtung: 'raus' }
    out.push({ value: encodeCameraShot(rein), shot: rein })
    out.push({ value: encodeCameraShot(raus), shot: raus })
  }
  return out
}

export function applyShotRules(input: {
  lines: ShotLineInfo[]
  worlds: ShotWorld[]
  shots: Record<string, CameraShot>
  faces?: ShotFace[]
  perSpeaker?: number
}): { lines: Record<string, CameraShot>; faces: ShotFace[] } {
  const perSpeaker = input.perSpeaker ?? 2
  const worldOf = (sceneKey: string) => input.worlds.find((item) => item.sceneKey === sceneKey)
  const next: Record<string, CameraShot> = {}
  const firstOfScene = new Map<string, string>()
  for (const line of input.lines) {
    if (!firstOfScene.has(line.sceneKey)) firstOfScene.set(line.sceneKey, line.id)
  }

  const speakerBefore = new Map<string, string>()
  {
    const last = new Map<string, string>()
    for (const line of input.lines) {
      if (line.kind !== 'speech') continue
      speakerBefore.set(line.id, last.get(line.sceneKey) ?? '')
      last.set(line.sceneKey, line.speaker)
    }
  }
  for (const line of input.lines) {
    const world = worldOf(line.sceneKey)
    const stored = input.shots[line.id]
    if (!world || !stored) continue
    let shot = stored.hand ? stored : parseCameraShot(stored, world)
    if (shot && !stored.hand && !shotIsPossible(shot, world)) shot = undefined
    if (shot && !stored.hand && shot.kind === 'ding' && !lineMentionsThing(line.text, world, shot.thing)) {
      shot = undefined
    }
    if (shot && !stored.hand && !lineAllowsFace(line.kind) && isFaceShot(shot)) shot = undefined
    if (shot && !stored.hand && line.kind === 'speech') {
      shot = rewriteSpeechShot(line, world, shot, speakerBefore.get(line.id) ?? '')
    }
    if (!shot && !stored.hand) shot = otherShotFor(line, world, stored.kind ?? 'mimik')
    if (!shot || (!stored.hand && !shotIsPossible(shot, world))) continue
    next[line.id] = normalizeCameraShot(shot)
  }

  limitReactions(input.lines, worldOf, next)

  for (const line of input.lines) {
    if (firstOfScene.get(line.sceneKey) !== line.id) continue
    const have = next[line.id]
    if (have?.hand) continue
    const world = worldOf(line.sceneKey)
    if (!world) continue
    if (openingOk(have)) continue
    next[line.id] = { kind: 'totale' }
  }

  const run: CameraShotKind[] = []
  let runScene = ''
  for (const line of input.lines) {
    const shot = next[line.id]
    const world = worldOf(line.sceneKey)
    if (!shot) {
      run.length = 0
      runScene = line.sceneKey
      continue
    }
    if (shot.hand) {
      run.length = 0
      runScene = line.sceneKey
      continue
    }
    if (runScene !== line.sceneKey) {
      run.length = 0
      runScene = line.sceneKey
    }
    if (run.length >= 3 && run.every((kind) => kind === shot.kind)) {
      const other = world ? otherShotFor(line, world, shot.kind) : undefined
      if (other) {
        next[line.id] = normalizeCameraShot(other)
        run.length = 0
        run.push(other.kind)
      } else {
        delete next[line.id]
        run.length = 0
      }
      continue
    }
    if (run[0] === shot.kind) run.push(shot.kind)
    else {
      run.length = 0
      run.push(shot.kind)
    }
  }

  ensureSceneMotion(input.lines, input.worlds, next)

  const fromShots: ShotFace[] = []
  for (const line of input.lines) {
    const shot = next[line.id]
    if (shot?.kind !== 'mimik' || !shot.a || !shot.mood) continue
    fromShots.push({ szene: line.sceneKey, name: shot.a, mood: shot.mood })
  }
  const asked = (input.faces ?? []).flatMap((face) => {
    const parsed = parseFace(face, input.worlds)
    return parsed ? [parsed] : []
  })
  const faces = dropExtraFaces([...fromShots, ...asked], input.worlds, perSpeaker)
  const allowed = new Set(faces.map((face) => `${face.szene}:${face.name.toLowerCase()}:${face.mood}`))
  for (const line of input.lines) {
    const shot = next[line.id]
    if (shot?.kind !== 'mimik' || shot.hand || !shot.a || !shot.mood) continue
    const key = `${line.sceneKey}:${shot.a.toLowerCase()}:${shot.mood}`
    if (allowed.has(key)) continue
    next[line.id] = { kind: 'nah', a: shot.a }
  }
  return { lines: next, faces }
}

export function shotPlanStats(
  lines: ShotLineInfo[],
  shots: Record<string, CameraShot | undefined>,
): {
  lines: number
  speech: number
  mimicSpeak: number
  reactions: number
  schwenkZoom: number
  fallback: number
  kinds: Record<string, number>
} {
  const kinds: Record<string, number> = {}
  let speech = 0
  let mimicSpeak = 0
  let reactions = 0
  let schwenkZoom = 0
  let fallback = 0
  for (const line of lines) {
    if (line.kind === 'speech') speech += 1
    const shot = shots[line.id]
    if (!shot) {
      fallback += 1
      continue
    }
    kinds[shot.kind] = (kinds[shot.kind] ?? 0) + 1
    if (shot.kind === 'mimik' && shot.mood === 'spricht') mimicSpeak += 1
    if (shot.kind === 'mimik' && (shot.mood === 'hoert' || shot.mood === 'denkt')) reactions += 1
    if (shot.kind === 'schwenk' || shot.kind === 'zoom') schwenkZoom += 1
  }
  return { lines: lines.length, speech, mimicSpeak, reactions, schwenkZoom, fallback, kinds }
}

export function mergeHandShots(
  previous: StageShotPlan | null | undefined,
  nextLines: Record<string, CameraShot>,
): Record<string, CameraShot> {
  const out = { ...nextLines }
  for (const [id, shot] of Object.entries(previous?.lines ?? {})) {
    if (!shot?.hand) continue
    out[id] = normalizeCameraShot({ ...shot, hand: true })
  }
  return out
}

export function normalizeStageShotPlan(
  raw: unknown,
  lines: ShotLineInfo[],
  worlds: ShotWorld[],
  previous?: StageShotPlan | null,
  perSpeaker = 2,
): StageShotPlan {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const zeilen = Array.isArray(obj.zeilen) ? obj.zeilen : Array.isArray(obj.lines) ? obj.lines : []
  const parsed: Record<string, CameraShot> = {}
  for (const item of zeilen) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const id = textOf(row.id ?? row.lineId)
    const line = lines.find((entry) => entry.id === id)
    const world = worlds.find((entry) => entry.sceneKey === line?.sceneKey)
    if (!id || !line || !world) continue
    const shot = parseCameraShot(row, world)
    if (shot) parsed[id] = shot
  }
  for (const [id, shot] of Object.entries(obj.lines && typeof obj.lines === 'object' && !Array.isArray(obj.lines) ? (obj.lines as Record<string, unknown>) : {})) {
    const line = lines.find((entry) => entry.id === id)
    const world = worlds.find((entry) => entry.sceneKey === line?.sceneKey)
    if (!line || !world) continue
    const next = parseCameraShot(shot, world)
    if (next) parsed[id] = next
  }
  const merged = mergeHandShots(previous, parsed)
  const facesRaw = Array.isArray(obj.gesichter) ? obj.gesichter : Array.isArray(obj.faces) ? obj.faces : previous?.faces
  const applied = applyShotRules({
    lines,
    worlds,
    shots: merged,
    faces: Array.isArray(facesRaw) ? (facesRaw as ShotFace[]) : [],
    perSpeaker,
  })
  const source: StageShotPlan['source'] =
    previous?.source === 'hand' && Object.values(applied.lines).every((shot) => shot.hand)
      ? 'hand'
      : obj.source === 'hand' && !zeilen.length
        ? 'hand'
        : 'regie'
  return {
    source,
    updatedAt: new Date().toISOString(),
    lines: applied.lines,
    faces: applied.faces,
  }
}

export function emptyShotPlan(): StageShotPlan {
  return { source: 'regie', updatedAt: new Date().toISOString(), lines: {}, faces: [] }
}

export function isStageShotPlan(value: unknown): value is StageShotPlan {
  if (!value || typeof value !== 'object') return false
  const row = value as StageShotPlan
  return (row.source === 'regie' || row.source === 'hand') && Boolean(row.lines) && typeof row.lines === 'object'
}

type ShotDialog = Pick<
  Dialog,
  'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan' | 'stageRooms' | 'stageLooks' | 'stageShotPlan'
> & { id?: string }

export function lineIdOnPanel(dialog: Pick<Dialog, 'sections'>, panel: FilmStoryboardPanel): string | undefined {
  return dialogLinesOnPanel(panel, dialog).map((line) => line.id)[0]
}

function sceneGroupsOf(dialog: ShotDialog, board: FilmStoryboard): Array<{ panelIds: string[] }> {
  const plan = scenePlanRows(dialog, board)
  const groups: Array<{ panelIds: string[] }> = []
  for (const panel of board.panels) {
    const key = plan.rows.find((row) => row.panelId === panel.id)?.placeKey || 'ort:leer'
    const last = groups[groups.length - 1]
    const lastKey = last
      ? plan.rows.find((row) => row.panelId === last.panelIds[0])?.placeKey || 'ort:leer'
      : ''
    if (last && lastKey === key) last.panelIds.push(panel.id)
    else groups.push({ panelIds: [panel.id] })
  }
  return groups
}

export function shotWorldsOf(
  dialog: ShotDialog,
  board: FilmStoryboard,
): { lines: ShotLineInfo[]; worlds: ShotWorld[] } {
  const groups = sceneGroupsOf(dialog, board)
  const plan = scenePlanRows(dialog, board)
  const worlds: ShotWorld[] = []
  const lines: ShotLineInfo[] = []
  groups.forEach((group, index) => {
    const master = board.panels.find((panel) => panel.id === group.panelIds[0])
    const people: string[] = []
    for (const panelId of group.panelIds) {
      for (const person of plan.rows.find((row) => row.panelId === panelId)?.people ?? []) {
        const name = person.name.trim()
        if (!name) continue
        if (people.some((have) => sameFigureName(have, name))) continue
        people.push(name)
      }
    }
    const things = [...new Set((master?.stageThingBoxes ?? []).map((item) => canonicalThingName(item.name)))].filter(Boolean)
    const speakers: string[] = []
    const sceneKey = String(index + 1)
    for (const panelId of group.panelIds) {
      const panel = board.panels.find((item) => item.id === panelId)
      if (!panel) continue
      for (const line of dialogLinesOnPanel(panel, dialog)) {
        const kind = inferDialogLineKind(line)
        const text = lineStoryText(line)
        if (!text && kind !== 'action') continue
        lines.push({
          id: line.id,
          speaker: kind === 'speech' ? line.speaker ?? '' : kind === 'narrator' ? 'Erzähler' : 'Handlung',
          kind,
          text,
          sceneKey,
        })
        if (kind === 'speech' && people.some((name) => sameFigureName(name, line.speaker ?? ''))) {
          const speaker = people.find((name) => sameFigureName(name, line.speaker ?? '')) ?? ''
          if (speaker && !speakers.some((have) => sameFigureName(have, speaker))) speakers.push(speaker)
        }
      }
    }
    worlds.push({ sceneKey, people, things, speakers })
  })
  return { lines, worlds }
}

export function storyTextForShots(dialog: ShotDialog, board: FilmStoryboard): string {
  const { lines, worlds } = shotWorldsOf(dialog, board)
  const chunks: string[] = ['Szenen:']
  worlds.forEach((world) => {
    chunks.push(
      `Szene ${world.sceneKey}: Personen ${world.people.join(', ') || 'keine'}. Dinge mit Box: ${world.things.join(', ') || 'keine'}. Sprechend: ${world.speakers.join(', ') || 'keine'}.`,
    )
  })
  chunks.push('', 'Zeilen:')
  for (const line of lines) {
    const who = line.kind === 'speech' ? line.speaker : line.kind === 'narrator' ? 'Erzähler' : 'Handlung'
    chunks.push(`- id=${line.id} szene=${line.sceneKey} art=${line.kind || 'rede'} ${who}: ${line.text}`)
  }
  return chunks.join('\n')
}

export function facesForScene(plan: StageShotPlan | null | undefined, sceneKey: string): ShotFace[] {
  return (plan?.faces ?? []).filter((face) => face.szene === sceneKey)
}

export function mimicJobsFromPlan(
  plan: StageShotPlan | null | undefined,
  sceneKey: string,
  speakers: string[],
): Array<{ name: string; mood: MimicMood }> {
  const listed = facesForScene(plan, sceneKey)
  if (plan && (plan.faces.length || Object.keys(plan.lines).length)) {
    return listed.map((face) => ({ name: face.name, mood: face.mood }))
  }
  const jobs: Array<{ name: string; mood: MimicMood }> = []
  for (const name of speakers) {
    for (const mood of MIMIC_MOODS) jobs.push({ name, mood })
  }
  return jobs
}

export function mimicCostRappen(count: number): number {
  return Math.round(count * MIMIC_FACE_RAPPEN * 10) / 10
}

export function shotDurationMs(line: Pick<DialogLine, 'text' | 'nativeText' | 'audioDurationSec' | 'kind'>): number {
  if (line.audioDurationSec && line.audioDurationSec > 0) return Math.round(line.audioDurationSec * 1000)
  const shown = (line.nativeText || line.text || '').trim()
  const chars = shown.replace(/\s/g, '').length
  if (!chars) return 2500
  return Math.min(12000, Math.max(2500, Math.round((chars / 9) * 1000)))
}

export function countShotCuts(shots: Array<{ url: string; frame: { x: number; y: number; w: number; h: number } }>): number {
  let cuts = 0
  for (let i = 1; i < shots.length; i += 1) {
    const prev = shots[i - 1]!
    const next = shots[i]!
    const sameUrl = prev.url === next.url
    const sameBox =
      Math.abs(prev.frame.x - next.frame.x) < 0.02 &&
      Math.abs(prev.frame.y - next.frame.y) < 0.02 &&
      Math.abs(prev.frame.w - next.frame.w) < 0.02 &&
      Math.abs(prev.frame.h - next.frame.h) < 0.02
    if (!sameUrl || !sameBox) cuts += 1
  }
  return cuts
}

export function handShotOnLine(
  previous: StageShotPlan | null | undefined,
  lineId: string,
  shot: CameraShot,
): StageShotPlan {
  const lines = { ...(previous?.lines ?? {}) }
  lines[lineId] = normalizeCameraShot({ ...shot, hand: true })
  return {
    source: previous?.source === 'regie' ? 'regie' : 'hand',
    updatedAt: new Date().toISOString(),
    lines,
    faces: previous?.faces ?? [],
  }
}
