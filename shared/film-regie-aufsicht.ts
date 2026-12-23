/**
 * Aufsicht-Regie: ein Text-Aufruf liest Drehbuch, Plan, Kamera und Stimmen.
 * Die Kamera-Regie (#271) ist ein Teil davon, kein zweites System.
 */

import { PRICE_RAPPEN } from './price-table.js'
import { appearanceText } from './film-figure-look.js'
import { appearanceForPaint } from './film-figure-card.js'
import { sameFigureName } from './film-figure-sheet.js'
import { lineStoryText } from './film-dialog-native.js'
import {
  encodeCameraShot,
  fillCameraShotDefaults,
  isStageShotPlan,
  parseCameraShot,
  shotWorldsOf,
  type CameraShot,
  type ShotWorld,
} from './film-kamera-regie.js'
import { stageCatalog } from './film-stage-places.js'
import { scenePlanRows, type ScenePlanPerson, type ScenePlanRow } from './film-stage-plan.js'
import { drawnRoomRef } from './film-stage-rooms.js'
import { frameSetByOwner, sceneBaseUrl, stageSceneGroups } from './film-stage-scene.js'
import { stageBeautifyPrompt } from './film-stage-beautify.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from './film-storyboard.js'
import {
  genderFromKnownName,
  genderFromStageLooks,
  lookupSpeakerRecord,
  uniqueSpeakersInDialog,
} from './speakers.js'
import { thoughtWarum } from './thought.js'
import {
  inferDialogLineKind,
  isGroupSpeaker,
  isNarratorName,
  isStageSpeaker,
  type Dialog,
  type DialogLine,
  type DialogLineKind,
  type DialogSection,
} from './types.js'

export const REGIE_MAX_ROUNDS = 2
export const REGIE_MAX_BASE_PER_SCENE = 1
export const REGIE_MAX_KI_IMAGES_PER_SCENE = 3

/** Preistabelle: Aufsicht-Regie, Rappen. */
export const REGIE_ROUND_RAPPEN = PRICE_RAPPEN.textPro
export const REGIE_VOICE_LOOK_RAPPEN = PRICE_RAPPEN.voiceLook
export const REGIE_VISION_RAPPEN = PRICE_RAPPEN.regieVision

export const REGIE_AUFSICHT_RULES = [
  'Du bist die Regie. Du liest das Ganze, bevor teure Bilder oder Stimmen entstehen.',
  'Nur diese Korrektur-Arten: autor, szene, figur, stimme, kamera. Jede hat warum (ein Satz, Deutsch) und stufe sicher oder frage.',
  'sicher nur für Szene-, Figur- oder Stimme-Fakten, die klar aus Auftrag oder Dialog folgen. frage = unsicher, teuer, oder Text ändern.',
  'autor-Änderungen am Text sind immer frage, nie sicher.',
  'Wenig Korrekturen. Was schon stimmt, nicht anfassen. Lieber eine Frage als eine Erfindung. Lieber nichts als Formalien.',
  'autor: Zeile fehlt im Vergleich zum Auftrag; antwortet auf nichts. Eine stille Handlung (kind=action) ohne cueSound, die ein Ereignis der Geschichte trägt — jemand findet, gibt, bekommt, entdeckt, merkt, packt aus, umarmt — immer als autor/frage melden, mit Vorschlag text als Erzählersatz in der Ursprungssprache. Geräusch-Zeilen (Kessel, Tür, Schritte) bleiben still, auch ohne Text. Ton passt nicht.',
  'szene: Person raus oder rein (nur Personen aus dem Inventar); Ort falsch (Weihnachtsmarkt, nicht Laden); Requisit falsch (Plüschkatze, kein echtes Tier); zweites Grundbild nur als frage. Keine Korrektur nur weil Ort, Person oder Ding nicht exakt wie im Inventar geschrieben ist. Hat die Szene schon ein Grundbild oder ist der Ort gezeichnet, sind Ort- und Personen-Korrekturen immer frage, nie sicher.',
  'figur: fehlende Person ins Inventar; Aussehen widerspricht der Geschichte (Alter, Geschlecht, Kleidung).',
  'stimme: nur Geschlecht oder Alter (jung) falsch. Sprache von cueSpeech ist egal, nicht korrigieren. cueSpeech fehlt nur, wo Flüstern, Rufen, Weinen wirklich fehlt.',
  'kamera: nur wenn etwas inhaltlich nicht geht: Person nicht in der Szene, Gesicht des Erzählers oder der Handlung, Ding nicht im Bild. Keine Formalien: fehlende a/b, auf/richtung, von/nach füllt der Code; «Regel füllen», Zoom raus am Szenenende, gleiche Arten hintereinander sind kein Fehler. Feste Liste: totale, halbnah, nah, ding, mimik, schwenk, zoom. Keine Schulter, keine neuen Orte.',
  'Gesichter nur für Personen, die in dieser Szene wirklich da sind. Keine Eltern malen, die nicht in der Szene sind.',
  'Gruppen-Sprecher (Alle zusammen, Tous, Alle, Beide, Ensemble) sind gültig. Nie umbesetzen, nie als Fehler, nie einer Person zuweisen.',
  'Denkt jemand den Satz nur (denkt, in Gedanken, sagt sich, ohne es auszusprechen): autor/frage, thought true, warum wie «Julien denkt diesen Satz nur». Stimme bleibt dieselbe Person.',
  `Höchstens ${REGIE_MAX_BASE_PER_SCENE} Grundbild pro Szene, höchstens ${REGIE_MAX_KI_IMAGES_PER_SCENE} KI-Bilder pro Szene (Grundbild + Schulter). Budget aus der Preistabelle. Kein Extra-Bild aus sicher.`,
  'Nicht ändern, was der Benutzer von Hand gesetzt hat: speakerProfiles, manuelle Kamera (hand), stageFrame von Hand, den Satz «Was stimmt nicht?». Szenen mit von Hand gesetzten Einstellungen: keine Kamera-Korrektur.',
].join(' ')

export type RegieKind = 'autor' | 'szene' | 'figur' | 'stimme' | 'kamera'
export type RegieStufe = 'sicher' | 'frage'
export type RegiePersonOp = 'rein' | 'raus'

export type RegieVisionNote = {
  panelId: string
  ok: boolean
  note: string
}

export type RegieCorrection = {
  id: string
  kind: RegieKind
  stufe: RegieStufe
  warum: string
  round: number
  applied: boolean
  reverted?: boolean
  /** Die Regie hat den Befund mit ihren Werkzeugen erledigt. */
  done?: boolean
  skipped?: string
  lineId?: string
  afterLineId?: string
  speaker?: string
  text?: string
  lineKind?: DialogLineKind
  person?: string
  personOp?: RegiePersonOp
  sceneKey?: string
  place?: string
  placeKey?: string
  propId?: string
  prop?: string
  appearance?: string
  gender?: 'male' | 'female'
  young?: boolean
  cueSpeech?: string
  thought?: boolean
  shot?: CameraShot
  extraBase?: boolean
  before?: unknown
}

export type RegieReport = {
  at: string
  rounds: number
  corrections: RegieCorrection[]
  costRappen: number
  model?: string
  voiceLookAt?: string
  visionOn?: boolean
  vision?: RegieVisionNote[]
}

export type RegieInspectMode = 'full' | 'voice'

const KINDS: RegieKind[] = ['autor', 'szene', 'figur', 'stimme', 'kamera']

function textOf(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function kindOf(value: unknown): RegieKind | undefined {
  const raw = textOf(value).toLowerCase()
  if (raw === 'autor' || raw === 'author' || raw === 'dialog') return 'autor'
  if (raw === 'szene' || raw === 'scene') return 'szene'
  if (raw === 'figur' || raw === 'figure' || raw === 'cast') return 'figur'
  if (raw === 'stimme' || raw === 'voice') return 'stimme'
  if (raw === 'kamera' || raw === 'camera') return 'kamera'
  return KINDS.includes(raw as RegieKind) ? (raw as RegieKind) : undefined
}

function stufeOf(value: unknown): RegieStufe {
  const raw = textOf(value).toLowerCase()
  if (raw === 'frage' || raw === 'ask' || raw === 'question') return 'frage'
  return 'sicher'
}

function lineKindOf(value: unknown): DialogLineKind | undefined {
  const raw = textOf(value).toLowerCase()
  if (raw === 'speech' || raw === 'dialog' || raw === 'rede') return 'speech'
  if (raw === 'narrator' || raw === 'erzähler' || raw === 'erzaehler') return 'narrator'
  if (raw === 'action' || raw === 'handlung') return 'action'
  return undefined
}

function genderOf(value: unknown): 'male' | 'female' | undefined {
  const raw = textOf(value).toLowerCase()
  if (raw === 'male' || raw === 'männlich' || raw === 'mann' || raw === 'junge') return 'male'
  if (raw === 'female' || raw === 'weiblich' || raw === 'frau' || raw === 'mädchen') return 'female'
  return undefined
}

function personOpOf(value: unknown): RegiePersonOp | undefined {
  const raw = textOf(value).toLowerCase()
  if (raw === 'raus' || raw === 'out' || raw === 'weg' || raw === 'entfernen') return 'raus'
  if (raw === 'rein' || raw === 'in' || raw === 'dazu' || raw === 'hinzu') return 'rein'
  return undefined
}

function boolOf(value: unknown): boolean {
  if (value === true || value === 1) return true
  const raw = textOf(value).toLowerCase()
  return raw === 'true' || raw === 'ja' || raw === '1'
}

export function emptyRegieReport(): RegieReport {
  return { at: new Date().toISOString(), rounds: 0, corrections: [], costRappen: 0 }
}

export function isRegieReport(value: unknown): value is RegieReport {
  if (!value || typeof value !== 'object') return false
  const row = value as RegieReport
  return Array.isArray(row.corrections) && typeof row.at === 'string'
}

export type RegieStoryLine = {
  id: string
  nr: number
  speaker: string
  kind: DialogLineKind | ''
  text: string
  cueImage?: string
  cueSound?: string
  cueSpeech?: string
  sceneKey: string
  sectionTitle: string
}

export function allRegieLines(dialog: Pick<Dialog, 'sections'>): RegieStoryLine[] {
  const out: RegieStoryLine[] = []
  let nr = 0
  dialog.sections.forEach((section, index) => {
    const sceneKey = String(index + 1)
    for (const line of section.lines) {
      const kind = inferDialogLineKind(line)
      const text = lineStoryText(line)
      if (!text && kind !== 'action') continue
      nr += 1
      out.push({
        id: line.id,
        nr,
        speaker: kind === 'speech' ? line.speaker ?? '' : kind === 'narrator' ? 'Erzähler' : 'Handlung',
        kind,
        text,
        cueImage: line.cueImage,
        cueSound: line.cueSound,
        cueSpeech: line.cueSpeech,
        sceneKey,
        sectionTitle: section.title?.trim() || `Szene ${sceneKey}`,
      })
    }
  })
  return out
}

function boardOf(dialog: Dialog): FilmStoryboard | null {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return null
  return normalizeFilmStoryboard(dialog.filmStoryboard)
}

function findLine(lines: RegieStoryLine[], raw: unknown): RegieStoryLine | undefined {
  const id = textOf(raw)
  if (!id) return undefined
  const byId = lines.find((line) => line.id === id)
  if (byId) return byId
  const nr = Number(id.replace(/^[zZ]/, ''))
  if (Number.isInteger(nr) && nr > 0) return lines.find((line) => line.nr === nr)
  return undefined
}

function worldFor(dialog: Dialog, sceneKey: string): ShotWorld | undefined {
  const board = boardOf(dialog)
  if (!board) return undefined
  return shotWorldsOf(dialog, board).worlds.find((item) => item.sceneKey === sceneKey)
}

function correctionId(kind: RegieKind, round: number, index: number, lineId?: string): string {
  const tail = lineId ? lineId.slice(0, 8) : String(index + 1)
  return `r${round}-${kind}-${tail}`
}

export function parseRegieAnswer(
  raw: unknown,
  dialog: Dialog,
  round: number,
): RegieCorrection[] {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const list = Array.isArray(obj.korrekturen)
    ? obj.korrekturen
    : Array.isArray(obj.corrections)
      ? obj.corrections
      : Array.isArray(raw)
        ? raw
        : []
  const lines = allRegieLines(dialog)
  const out: RegieCorrection[] = []
  list.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return
    const row = entry as Record<string, unknown>
    const kind = kindOf(row.art ?? row.kind ?? row.type)
    const warum = textOf(row.warum ?? row.reason ?? row.why)
    if (!kind || !warum) return
    const line = findLine(lines, row.zeile ?? row.lineId ?? row.id ?? row.line)
    const sceneKey =
      textOf(row.szene ?? row.sceneKey ?? row.scene) || line?.sceneKey || undefined
    const world = sceneKey ? worldFor(dialog, sceneKey) : undefined
    const shotRaw = row.einstellung ?? row.shot ?? row.kamera
    const shot =
      kind === 'kamera' && world ? parseCameraShot(shotRaw && typeof shotRaw === 'object' ? shotRaw : row, world) : undefined
    if (kind === 'kamera' && !shot) return
    const person = textOf(row.person ?? row.name ?? row.a) || undefined
    const extraBase = boolOf(row.zweitesGrundbild ?? row.extraBase)
    const item: RegieCorrection = {
      id: textOf(row.cid) || correctionId(kind, round, index, line?.id),
      kind,
      stufe: kind === 'autor' || kind === 'kamera' || extraBase ? 'frage' : stufeOf(row.stufe ?? row.level),
      warum: warum.slice(0, 280),
      round,
      applied: false,
      lineId: line?.id,
      afterLineId: findLine(lines, row.nach ?? row.afterLineId)?.id,
      speaker: textOf(row.speaker ?? row.wer) || person,
      text: textOf(row.text ?? row.vorschlag) || undefined,
      lineKind: lineKindOf(row.lineKind ?? row.kindNext ?? row.zeilenart),
      person,
      personOp: personOpOf(row.op ?? row.personOp ?? row.tun),
      sceneKey,
      place: textOf(row.ort ?? row.place) || undefined,
      placeKey: textOf(row.placeKey) || undefined,
      propId: textOf(row.propId) || undefined,
      prop: textOf(row.requisit ?? row.prop) || undefined,
      appearance: textOf(row.aussehen ?? row.appearance) || undefined,
      gender: genderOf(row.geschlecht ?? row.gender),
      young: row.jung === undefined && row.young === undefined ? undefined : boolOf(row.jung ?? row.young),
      cueSpeech: textOf(row.cueSpeech ?? row.regie) || undefined,
      thought: boolOf(row.thought ?? row.gedanke) || thoughtWarum(warum) || undefined,
      shot,
      extraBase: extraBase || undefined,
    }
    if (
      item.kind === 'szene' &&
      (item.place || item.personOp) &&
      sceneIsPainted(dialog, item.sceneKey)
    ) {
      item.stufe = 'frage'
    }
    if (dropRegieReason(dialog, item, line)) return
    out.push(item)
  })
  return ensureStoryEventAutor(dialog, out, round)
}

export function lockedSpeakerNames(dialog: Pick<Dialog, 'speakerProfiles'>): string[] {
  return Object.keys(dialog.speakerProfiles ?? {}).filter((name) => {
    const row = dialog.speakerProfiles?.[name]
    return Boolean(row?.gender || row?.voiceName)
  })
}

function foldName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '')
}

function namesAlike(a: string, b: string): boolean {
  if (!a.trim() || !b.trim()) return false
  if (sameFigureName(a, b)) return true
  const fa = foldName(a)
  const fb = foldName(b)
  return fa.length >= 3 && fa === fb
}

function scenePlaceKey(dialog: Dialog, sceneKey?: string): string | undefined {
  if (!sceneKey) return undefined
  const ids = new Set(panelIdsForScene(dialog, sceneKey))
  return clonePlanRows(dialog).find((row) => ids.has(row.panelId))?.placeKey
}

function placeLabelsForScene(dialog: Dialog, sceneKey?: string): string[] {
  const key = scenePlaceKey(dialog, sceneKey)
  const out: string[] = []
  if (key) out.push(key, key.replace(/^(ort|sec):/, ''))
  for (const place of dialog.stagePlaces ?? []) {
    if (key && place.key !== key) continue
    out.push(place.label, place.key)
  }
  for (const place of dialog.filmInventory?.places ?? []) {
    if (key && place.key !== key) continue
    out.push(place.labelDe, place.key)
  }
  return out.filter((item) => item.trim())
}

function sceneIsPainted(dialog: Dialog, sceneKey?: string): boolean {
  if (!sceneKey) return false
  const board = boardOf(dialog)
  const ids = panelIdsForScene(dialog, sceneKey)
  if (board) {
    const panels = ids.length ? board.panels.filter((panel) => ids.includes(panel.id)) : []
    for (const panel of panels) {
      if (panel.stageSceneBaseUrl?.trim() || panel.stageSceneBasePendingUrl?.trim()) return true
    }
    if (ids[0] && sceneBaseUrl(dialog, board, ids[0])) return true
  }
  const key = scenePlaceKey(dialog, sceneKey)
  return Boolean(key && drawnRoomRef(dialog.stageRooms, key).url)
}

function isNameSpellingCorrection(dialog: Dialog, item: RegieCorrection): boolean {
  if (
    /exakt wie im inventar|heisst nicht genau|heißt nicht genau|schreibweise|exakt heissen|exakt heißen|genau wie im inventar|muss exakt/i.test(
      item.warum,
    )
  ) {
    return true
  }
  if (item.place && placeLabelsForScene(dialog, item.sceneKey).some((label) => namesAlike(label, item.place ?? ''))) {
    return true
  }
  if (item.person && !item.personOp && !item.appearance) {
    const people = [
      ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
      ...(dialog.stageLooks ?? []).map((look) => look.name),
    ]
    if (people.some((name) => namesAlike(name, item.person ?? '') && name !== item.person)) return true
  }
  if (item.prop) {
    const hit = (dialog.filmInventory?.props ?? []).find((prop) => namesAlike(prop.nameDe, item.prop ?? ''))
    if (hit && namesAlike(hit.nameDe, item.prop) && foldName(hit.nameDe) === foldName(item.prop ?? '') && hit.nameDe !== item.prop) {
      return true
    }
  }
  return false
}

function sceneHasHandCamera(dialog: Dialog, sceneKey?: string): boolean {
  if (!sceneKey) return false
  const lineIds = allRegieLines(dialog)
    .filter((line) => line.sceneKey === sceneKey)
    .map((line) => line.id)
  if (lineIds.some((id) => dialog.stageShotPlan?.lines?.[id]?.hand)) return true
  const board = boardOf(dialog)
  if (!board) return false
  const groups = stageSceneGroups(dialog, board)
  const index = Number(sceneKey) - 1
  const group = groups[index]
  if (!group) return false
  return board.panels.some((panel) => group.panelIds.includes(panel.id) && frameSetByOwner(panel.stageFrame))
}

export function isGeräuschLine(
  line: Pick<RegieStoryLine, 'text' | 'cueSound' | 'cueImage'> | undefined,
): boolean {
  if (!line) return false
  if (line.cueSound?.trim()) return true
  const blob = `${line.text} ${line.cueImage ?? ''}`.toLowerCase()
  return /kessel|tür|türe|schritte|pfeift|klopft|plätschert|geräusch|wasser läuft|knarr/.test(blob)
}

const STORY_EVENT_RE =
  /\b(findet|fand|finden|gibt|gab|geben|bekommt|bekam|bekommen|entdeckt|entdeckte|entdecken|merkt|merkte|merken|packt\s+aus|auspackt|packte\s+aus|umarmt|umarmte|umarmen)\b/i

export function isStoryEventAction(text: string): boolean {
  return STORY_EVENT_RE.test(text.trim())
}

function ensureStoryEventAutor(
  dialog: Dialog,
  items: RegieCorrection[],
  round: number,
): RegieCorrection[] {
  const have = new Set(items.filter((item) => item.kind === 'autor' && item.lineId).map((item) => item.lineId))
  const extra: RegieCorrection[] = []
  for (const line of allRegieLines(dialog)) {
    if (line.kind !== 'action') continue
    if (isGeräuschLine(line) || !isStoryEventAction(line.text)) continue
    if (have.has(line.id)) continue
    extra.push({
      id: correctionId('autor', round, extra.length, line.id),
      kind: 'autor',
      stufe: 'frage',
      warum: 'Das Ereignis steht nur als stille Handlung und muss gesprochen werden.',
      round,
      applied: false,
      lineId: line.id,
      speaker: 'Erzähler',
      text: line.text,
      lineKind: 'narrator',
    })
  }
  return extra.length ? [...items, ...extra] : items
}

function kameraInhalt(warum: string): boolean {
  return (
    /nicht (in der szene|da sind|da ist|im bild)|gehört nicht (in|auf|zur)|person(?:en)? die nicht/i.test(warum) ||
    /gesicht.*(erzähler|handlung)|erzähler.*gesicht|handlung.*gesicht/i.test(warum) ||
    /ding nicht|keine box|requisit nicht/i.test(warum)
  )
}

export function dropRegieReason(
  dialog: Dialog,
  item: RegieCorrection,
  line?: RegieStoryLine,
): string | undefined {
  const row = line ?? (item.lineId ? allRegieLines(dialog).find((entry) => entry.id === item.lineId) : undefined)
  if (isGroupSpeaker(item.person) || isGroupSpeaker(item.speaker)) return 'Gruppen-Sprecher bleiben.'
  if (row && isGroupSpeaker(row.speaker) && item.speaker && !isGroupSpeaker(item.speaker)) {
    return 'Gruppen-Sprecher bleiben.'
  }
  if (/(alle zusammen|tous\b|keine gültige figur|einer person zugewiesen|umbesetz)/i.test(item.warum)) {
    return 'Gruppen-Sprecher bleiben.'
  }
  if (isNameSpellingCorrection(dialog, item)) return 'Namen gleicht der Code still an.'
  if (item.kind === 'kamera') {
    if (item.lineId && dialog.stageShotPlan?.lines?.[item.lineId]?.hand) {
      return 'Die Einstellung hat der Benutzer selbst gesetzt.'
    }
    if (sceneHasHandCamera(dialog, item.sceneKey || row?.sceneKey)) {
      return 'Szene von Hand, Kamera bleibt.'
    }
    if (!kameraInhalt(item.warum)) return 'Kamera-Formalien füllt der Code.'
  }
  if (item.kind === 'autor' && /stille|gesprochen werden|erzähler gesprochen/i.test(item.warum) && isGeräuschLine(row)) {
    return 'Geräusch-Zeilen bleiben still.'
  }
  if (item.kind === 'stimme') {
    const aboutLang =
      /cuespeech soll|sprache (von )?cuespeech|cuespeech.*(deutsch|französ|francais|english|sprache)|regie.*deutsch/i.test(
        item.warum,
      )
    const hasCast = Boolean(item.gender) || item.young !== undefined
    if (aboutLang && !hasCast) return 'Sprache von cueSpeech ist egal.'
  }
  return undefined
}

export function skipReason(dialog: Dialog, item: RegieCorrection): string | undefined {
  const dropped = dropRegieReason(dialog, item)
  if (dropped) return dropped
  if (item.extraBase) return 'Zweites Grundbild nur als Frage.'
  if (item.kind === 'stimme' && item.person && item.gender) {
    const locked = lockedSpeakerNames(dialog).some((name) => sameFigureName(name, item.person ?? ''))
    if (locked) return 'Die Stimme hat der Benutzer selbst gesetzt.'
  }
  if (item.kind === 'kamera' && item.shot && item.sceneKey) {
    const world = worldFor(dialog, item.sceneKey)
    if (world && item.shot.kind === 'mimik' && item.shot.a) {
      const there = world.people.some((name) => sameFigureName(name, item.shot?.a ?? ''))
      if (!there) return 'Gesicht nur für Personen, die in der Szene sind.'
    }
  }
  return undefined
}

function cloneSections(sections: DialogSection[]): DialogSection[] {
  return sections.map((section) => ({
    ...section,
    lines: section.lines.map((line) => ({ ...line })),
  }))
}

function cloneLooks(dialog: Dialog): NonNullable<Dialog['stageLooks']> {
  return (dialog.stageLooks ?? []).map((item) => ({ ...item }))
}

function clonePlanRows(dialog: Dialog): ScenePlanRow[] {
  return (dialog.stageScenePlan?.rows ?? []).map((row) => ({
    panelId: row.panelId,
    placeKey: row.placeKey,
    people: row.people.map((person) => ({ ...person })),
  }))
}

function lineSnapshot(line: DialogLine): Partial<DialogLine> {
  return {
    id: line.id,
    speaker: line.speaker,
    kind: line.kind,
    text: line.text,
    nativeText: line.nativeText,
    cueSpeech: line.cueSpeech,
    cueImage: line.cueImage,
    thought: line.thought,
  }
}

function setLook(looks: NonNullable<Dialog['stageLooks']>, name: string, appearance: string) {
  const index = looks.findIndex((item) => sameFigureName(item.name, name))
  if (index >= 0) looks[index] = { name: looks[index]!.name, appearance }
  else looks.push({ name, appearance })
}

function panelIdsForScene(dialog: Dialog, sceneKey: string): string[] {
  const board = boardOf(dialog)
  if (!board) return []
  const groups = stageSceneGroups(dialog, board)
  const index = Number(sceneKey) - 1
  return groups[index]?.panelIds ?? []
}

function applyAutor(dialog: Dialog, item: RegieCorrection): { dialog: Dialog; before: unknown } | undefined {
  const sections = cloneSections(dialog.sections)
  if (item.lineId) {
    for (const section of sections) {
      const line = section.lines.find((entry) => entry.id === item.lineId)
      if (!line) continue
      const before = lineSnapshot(line)
      if (item.lineKind) {
        line.kind = item.lineKind
        if (item.lineKind === 'narrator') line.speaker = 'Erzähler'
        if (item.lineKind === 'action') line.speaker = line.speaker?.trim() || 'Handlung'
      }
      if (item.text) {
        const kind = inferDialogLineKind(line)
        if (kind === 'action') line.text = item.text
        else {
          line.nativeText = item.text
          if (!line.text?.trim()) line.text = ''
        }
      }
      if (item.cueSpeech) line.cueSpeech = item.cueSpeech
      if (item.thought || thoughtWarum(item.warum)) {
        line.thought = true
        if (!line.cueSpeech?.trim()) line.cueSpeech = 'in Gedanken'
      }
      if (item.speaker && inferDialogLineKind(line) === 'speech') line.speaker = item.speaker
      return { dialog: { ...dialog, sections }, before }
    }
  }
  if (item.text && item.afterLineId) {
    for (const section of sections) {
      const at = section.lines.findIndex((entry) => entry.id === item.afterLineId)
      if (at < 0) continue
      const kind = item.lineKind ?? 'narrator'
      const speaker =
        item.speaker || (kind === 'narrator' ? 'Erzähler' : kind === 'action' ? 'Handlung' : 'Sprecher')
      const id = item.lineId || `regie-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 8)}`
      const line: DialogLine = {
        id,
        speaker,
        kind,
        text: kind === 'action' ? item.text : '',
        nativeText: kind === 'action' ? undefined : item.text,
        cueSpeech: item.cueSpeech,
      }
      section.lines.splice(at + 1, 0, line)
      item.lineId = id
      return { dialog: { ...dialog, sections }, before: { insert: id } }
    }
  }
  return undefined
}

function applySzene(dialog: Dialog, item: RegieCorrection): { dialog: Dialog; before: unknown } | undefined {
  let next: Dialog = dialog
  const before: Record<string, unknown> = {}
  if (item.person && item.personOp && item.sceneKey) {
    const ids = new Set(panelIdsForScene(dialog, item.sceneKey))
    if (ids.size) {
      before.rows = clonePlanRows(dialog)
      const rows = clonePlanRows(dialog).map((row) => {
        if (!ids.has(row.panelId)) return row
        if (item.personOp === 'raus') {
          return {
            ...row,
            people: row.people.filter((person) => !sameFigureName(person.name, item.person ?? '')),
          }
        }
        if (row.people.some((person) => sameFigureName(person.name, item.person ?? ''))) return row
        const extra: ScenePlanPerson = { name: item.person ?? '', pose: 'steht', action: 'steht' }
        return { ...row, people: [...row.people, extra] }
      })
      next = {
        ...next,
        stageScenePlan: { source: next.stageScenePlan?.source ?? 'gelesen', rows },
      }
    }
  }
  const samePlace =
    Boolean(item.place) &&
    placeLabelsForScene(next, item.sceneKey).some((label) => namesAlike(label, item.place ?? ''))
  if (item.place && !samePlace) {
    const places = (next.stagePlaces ?? []).map((place) => ({ ...place }))
    before.places = next.stagePlaces ?? []
    const ids = item.sceneKey ? new Set(panelIdsForScene(next, item.sceneKey)) : new Set<string>()
    const planKey = clonePlanRows(next).find((row) => ids.has(row.panelId))?.placeKey
    const key = item.placeKey || planKey || (places.length === 1 ? places[0]?.key : '') || ''
    const hit =
      places.find((place) => place.key === key) ??
      places.find((place) => place.key === item.placeKey) ??
      (places.length === 1 ? places[0] : undefined)
    if (hit) hit.label = item.place
    else if (key) places.push({ key, label: item.place })
    next = { ...next, stagePlaces: places }
    if (ids.size && (next.stageScenePlan?.rows.length ?? 0) && (hit?.key || key)) {
      if (!before.rows) before.rows = clonePlanRows(dialog)
      const placeKey = hit?.key || key
      const rows = clonePlanRows(next).map((row) => (ids.has(row.panelId) && placeKey ? { ...row, placeKey } : row))
      next = { ...next, stageScenePlan: { source: next.stageScenePlan?.source ?? 'gelesen', rows } }
    }
  }
  if (item.prop) {
    const inventory = next.filmInventory
      ? {
          people: [...(next.filmInventory.people ?? [])],
          places: [...(next.filmInventory.places ?? [])],
          props: (next.filmInventory.props ?? []).map((prop) => ({ ...prop })),
        }
      : { people: [], places: [], props: [] }
    before.inventory = next.filmInventory ?? null
    const hit =
      inventory.props.find((prop) => prop.id === item.propId) ??
      inventory.props.find((prop) => sameFigureName(prop.nameDe, item.prop ?? ''))
    if (hit) hit.nameDe = item.prop
    else inventory.props.push({ id: item.propId || `prop-${inventory.props.length + 1}`, nameDe: item.prop })
    next = { ...next, filmInventory: inventory }
  }
  if (next === dialog) return undefined
  return { dialog: next, before }
}

function applyFigur(dialog: Dialog, item: RegieCorrection): { dialog: Dialog; before: unknown } | undefined {
  const before: Record<string, unknown> = {}
  let next: Dialog = dialog
  if (item.person && item.appearance) {
    before.looks = cloneLooks(dialog)
    const looks = cloneLooks(dialog)
    setLook(looks, item.person, item.appearance)
    next = { ...next, stageLooks: looks }
  }
  if (item.person && !item.appearance) {
    const have = (next.filmInventory?.people ?? []).some((person) => sameFigureName(person.name, item.person ?? ''))
    if (!have) {
      before.inventory = next.filmInventory ?? null
      const inventory = {
        people: [...(next.filmInventory?.people ?? []), { name: item.person }],
        places: [...(next.filmInventory?.places ?? [])],
        props: [...(next.filmInventory?.props ?? [])],
      }
      next = { ...next, filmInventory: inventory }
    }
  }
  if (next === dialog) return undefined
  return { dialog: next, before }
}

function applyStimme(dialog: Dialog, item: RegieCorrection): { dialog: Dialog; before: unknown } | undefined {
  const before: Record<string, unknown> = {}
  let next: Dialog = dialog
  if (item.lineId && item.cueSpeech) {
    const sections = cloneSections(dialog.sections)
    for (const section of sections) {
      const line = section.lines.find((entry) => entry.id === item.lineId)
      if (!line) continue
      before.line = lineSnapshot(line)
      line.cueSpeech = item.cueSpeech
      next = { ...next, sections }
    }
  }
  if (item.person && item.gender) {
    before.voices = dialog.speakerVoices ?? {}
    const voices = { ...(dialog.speakerVoices ?? {}) }
    const key = Object.keys(voices).find((name) => sameFigureName(name, item.person ?? '')) ?? item.person
    const prev = voices[key] ?? { gender: item.gender, voiceName: '' }
    voices[key] = { ...prev, gender: item.gender }
    next = { ...next, speakerVoices: voices }
  }
  if (next === dialog) return undefined
  return { dialog: next, before }
}

function applyKamera(dialog: Dialog, item: RegieCorrection): { dialog: Dialog; before: unknown } | undefined {
  if (!item.lineId || !item.shot) return undefined
  const previous = isStageShotPlan(dialog.stageShotPlan) ? dialog.stageShotPlan : undefined
  const before = previous?.lines?.[item.lineId]
  const lines = { ...(previous?.lines ?? {}) }
  lines[item.lineId] = { ...item.shot, hand: false }
  return {
    dialog: {
      ...dialog,
      stageShotPlan: {
        source: previous?.source ?? 'regie',
        updatedAt: new Date().toISOString(),
        lines,
        faces: previous?.faces ?? [],
      },
    },
    before: { lineId: item.lineId, shot: before ?? null },
  }
}

export function applyRegieCorrection(
  dialog: Dialog,
  item: RegieCorrection,
): { dialog: Dialog; item: RegieCorrection } {
  const blocked = skipReason(dialog, item)
  if (blocked) return { dialog, item: { ...item, skipped: blocked, applied: false } }
  const run =
    item.kind === 'autor'
      ? applyAutor(dialog, item)
      : item.kind === 'szene'
        ? applySzene(dialog, item)
        : item.kind === 'figur'
          ? applyFigur(dialog, item)
          : item.kind === 'stimme'
            ? applyStimme(dialog, item)
            : applyKamera(dialog, item)
  if (!run) return { dialog, item: { ...item, skipped: 'Keine passende Stelle.', applied: false } }
  return { dialog: run.dialog, item: { ...item, applied: true, before: run.before, skipped: undefined } }
}

export function applyRegieCorrections(
  dialog: Dialog,
  items: RegieCorrection[],
  only: 'sicher' | 'all' = 'sicher',
): { dialog: Dialog; corrections: RegieCorrection[] } {
  let next = dialog
  const corrections: RegieCorrection[] = []
  for (const item of items) {
    if (only === 'sicher' && item.stufe !== 'sicher') {
      corrections.push({ ...item, applied: false })
      continue
    }
    const run = applyRegieCorrection(next, item)
    next = run.dialog
    corrections.push(run.item)
  }
  return { dialog: next, corrections }
}

function restoreLine(dialog: Dialog, snap: Partial<DialogLine>): Dialog {
  if (!snap.id) return dialog
  const sections = cloneSections(dialog.sections)
  for (const section of sections) {
    const line = section.lines.find((entry) => entry.id === snap.id)
    if (!line) continue
    if (snap.speaker !== undefined) line.speaker = snap.speaker
    if (snap.kind !== undefined) line.kind = snap.kind
    if (snap.text !== undefined) line.text = snap.text
    if (snap.nativeText !== undefined) line.nativeText = snap.nativeText
    if (snap.cueSpeech !== undefined) line.cueSpeech = snap.cueSpeech
    if (snap.cueImage !== undefined) line.cueImage = snap.cueImage
    if (snap.thought !== undefined) line.thought = snap.thought
    return { ...dialog, sections }
  }
  return dialog
}

export function revertRegieCorrection(dialog: Dialog, item: RegieCorrection): Dialog {
  const before = item.before as Record<string, unknown> | Partial<DialogLine> | undefined
  if (!before) return dialog
  if ('insert' in before && typeof before.insert === 'string') {
    const sections = cloneSections(dialog.sections)
    for (const section of sections) {
      section.lines = section.lines.filter((line) => line.id !== before.insert)
    }
    return { ...dialog, sections }
  }
  if ('line' in before && before.line && typeof before.line === 'object') {
    return restoreLine(dialog, before.line as Partial<DialogLine>)
  }
  if ('id' in before && typeof (before as Partial<DialogLine>).id === 'string') {
    return restoreLine(dialog, before as Partial<DialogLine>)
  }
  let next = dialog
  if ('rows' in before && Array.isArray(before.rows)) {
    next = {
      ...next,
      stageScenePlan: {
        source: next.stageScenePlan?.source ?? 'gelesen',
        rows: before.rows as ScenePlanRow[],
      },
    }
  }
  if ('places' in before) {
    next = { ...next, stagePlaces: before.places as Dialog['stagePlaces'] }
  }
  if ('looks' in before) {
    next = { ...next, stageLooks: before.looks as Dialog['stageLooks'] }
  }
  if ('inventory' in before) {
    next = { ...next, filmInventory: before.inventory as Dialog['filmInventory'] }
  }
  if ('voices' in before) {
    next = { ...next, speakerVoices: before.voices as Dialog['speakerVoices'] }
  }
  if ('shot' in before && item.lineId) {
    const previous = isStageShotPlan(next.stageShotPlan) ? next.stageShotPlan : undefined
    const lines = { ...(previous?.lines ?? {}) }
    const shot = before.shot as CameraShot | null
    if (shot) lines[item.lineId] = shot
    else delete lines[item.lineId]
    next = {
      ...next,
      stageShotPlan: {
        source: previous?.source ?? 'regie',
        updatedAt: new Date().toISOString(),
        lines,
        faces: previous?.faces ?? [],
      },
    }
  }
  return next
}

export function revertRegieById(dialog: Dialog, correctionId: string): Dialog {
  const report = isRegieReport(dialog.regieReport) ? dialog.regieReport : emptyRegieReport()
  const item = report.corrections.find((entry) => entry.id === correctionId)
  if (!item?.applied || item.reverted) return dialog
  const next = revertRegieCorrection(dialog, item)
  const corrections = report.corrections.map((entry) =>
    entry.id === correctionId ? { ...entry, applied: false, reverted: true } : entry,
  )
  return { ...next, regieReport: { ...report, corrections } }
}

export function applyRegieById(dialog: Dialog, correctionId: string): Dialog {
  const report = isRegieReport(dialog.regieReport) ? dialog.regieReport : emptyRegieReport()
  const item = report.corrections.find((entry) => entry.id === correctionId)
  if (!item || item.applied) return dialog
  const run = applyRegieCorrection(dialog, item)
  const corrections = report.corrections.map((entry) => (entry.id === correctionId ? run.item : entry))
  return { ...run.dialog, regieReport: { ...report, corrections } }
}

export function autorLineIds(items: RegieCorrection[]): string[] {
  return [
    ...new Set(
      items
        .filter((item) => item.kind === 'autor' && item.applied && item.lineId)
        .map((item) => item.lineId as string),
    ),
  ]
}

export function countRegieSummary(report: RegieReport | null | undefined): {
  applied: number
  wouldApply: number
  questions: number
} {
  const items = report?.corrections ?? []
  const open = items.filter((item) => !item.reverted && !item.skipped)
  return {
    applied: open.filter((item) => item.applied).length,
    wouldApply: open.filter((item) => item.stufe === 'sicher').length,
    questions: open.filter((item) => item.stufe === 'frage' && !item.applied).length,
  }
}

export function addRegieCost(report: RegieReport, rappen: number): RegieReport {
  return { ...report, costRappen: Math.round((report.costRappen + rappen) * 10) / 10 }
}

function voiceAge(dialog: Dialog, name: string): string {
  const look = appearanceText(dialog, name)
  if (/kind|8 jahr|9 jahr|10 jahr|11 jahr|12 jahr/i.test(look)) return 'Kind'
  if (/jugend|13|14|15|16|17|teen/i.test(look)) return 'jung'
  if (/erwachsen|mutter|vater|oma|opa|30|40|50/i.test(look)) return 'erwachsen'
  return look ? 'siehe Aussehen' : 'unbekannt'
}

function voiceGender(dialog: Dialog, name: string): string {
  const profile = lookupSpeakerRecord(dialog.speakerProfiles, name)?.gender
  const stored = lookupSpeakerRecord(dialog.speakerVoices, name)?.gender
  const look = genderFromStageLooks(dialog.stageLooks, name)
  const known = genderFromKnownName(name)
  const gender = profile ?? stored ?? look ?? known
  if (gender === 'male') return 'männlich'
  if (gender === 'female') return 'weiblich'
  return 'offen'
}

export function paintBriefsForRegie(dialog: Dialog): string[] {
  const board = boardOf(dialog)
  if (!board) return ['Noch keine Bild-Aufträge.']
  const groups = stageSceneGroups(dialog, board)
  const plan = scenePlanRows(dialog, board)
  return groups.map((group, index) => {
    const master = board.panels.find((panel) => panel.id === group.panelIds[0])
    const row = plan.rows.find((item) => item.panelId === master?.id)
    const people = row?.people.map((person) => person.name) ?? []
    const place = stageCatalog(dialog).find((item) => item.key === row?.placeKey)
    const prompt = stageBeautifyPrompt({
      styleSentence: dialog.stageStyleSentence ?? undefined,
      roomDescription: place?.label,
      peopleNames: people,
      actions: row?.people.map((person) => ({ name: person.name, action: person.action })),
      appearances: people.map((name) => ({ name, appearance: appearanceForPaint(dialog, name) })),
    })
    const base = master ? sceneBaseUrl(dialog, board, master.id) : ''
    return [
      `Szene ${index + 1} Grundbild: Ort «${place?.label || 'offen'}», Personen ${people.join(', ') || 'keine'}.`,
      base ? 'Grundbild ist schon gemalt.' : 'Grundbild noch nicht gemalt.',
      prompt,
    ].join('\n')
  })
}

export function regieBrief(dialog: Dialog, mode: RegieInspectMode = 'full'): string {
  const lines = allRegieLines(dialog)
  const board = boardOf(dialog)
  const chunks: string[] = []
  chunks.push(`Auftrag des Autors (filmPrompt):\n${(dialog.filmPrompt || '').trim() || '(leer)'}`)
  chunks.push(`Ursprungssprache: ${dialog.sourceLanguage || 'de'}. Stil: ${(dialog.stageStyleSentence || '').trim() || '(kein Satz)'}.`)
  const people = dialog.filmInventory?.people?.map((person) => person.name).join(', ') || 'keine'
  const places = dialog.filmInventory?.places?.map((place) => `${place.key}=${place.labelDe}`).join('; ') || 'keine'
  const props = dialog.filmInventory?.props?.map((prop) => `${prop.id}:${prop.nameDe}`).join('; ') || 'keine'
  chunks.push(`Inventar Personen: ${people}. Orte: ${places}. Requisiten: ${props}.`)
  const looks = (dialog.stageLooks ?? []).map((item) => `${item.name}: ${item.appearance}`).join(' | ')
  chunks.push(`Aussehen: ${looks || '(leer)'}`)
  if (board) {
    const { worlds } = shotWorldsOf(dialog, board)
    chunks.push('Szenenplan (wer ist wo):')
    for (const world of worlds) {
      chunks.push(
        `Szene ${world.sceneKey}: Personen ${world.people.join(', ') || 'keine'}. Dinge ${world.things.join(', ') || 'keine'}.`,
      )
    }
    const plan = scenePlanRows(dialog, board)
    for (const row of plan.rows.slice(0, 80)) {
      const names = row.people.map((person) => person.name).join(', ')
      chunks.push(`Bild ${row.panelId}: Ort ${row.placeKey}, da ${names || 'niemand'}.`)
    }
  }
  chunks.push('Dialog:')
  for (const line of lines) {
    const cues = [
      line.cueImage ? `cueImage=${line.cueImage}` : '',
      line.cueSound ? `cueSound=${line.cueSound}` : '',
      line.cueSpeech ? `cueSpeech=${line.cueSpeech}` : '',
    ]
      .filter(Boolean)
      .join(' | ')
    const chor = isGroupSpeaker(line.speaker) ? ' chor-gültig' : ''
    const story =
      line.kind === 'action' && !isGeräuschLine(line) && isStoryEventAction(line.text)
        ? ' stille-geschichte'
        : ''
    chunks.push(
      `- nr=${line.nr} id=${line.id} szene=${line.sceneKey} art=${line.kind || 'rede'} ${line.speaker}${chor}${story}: ${line.text}${cues ? ` [${cues}]` : ''}`,
    )
  }
  const groups = uniqueSpeakersInDialog(dialog).filter((name) => isGroupSpeaker(name))
  if (groups.length) {
    chunks.push(`Gruppen-Sprecher (gültig, nicht umbesetzen): ${groups.join(', ')}.`)
  }
  if (board && dialog.stageShotPlan) {
    chunks.push('Kamera:')
    const noted = new Set<string>()
    for (const line of lines) {
      const shot = dialog.stageShotPlan.lines[line.id]
      const world = worldFor(dialog, line.sceneKey)
      const filled = shot && world ? fillCameraShotDefaults(shot, world) : shot
      if (sceneHasHandCamera(dialog, line.sceneKey) && !noted.has(line.sceneKey)) {
        noted.add(line.sceneKey)
        chunks.push(`Szene ${line.sceneKey}: Einstellungen von Hand, Kamera nicht ändern.`)
      }
      chunks.push(`- ${line.id}: ${filled ? encodeCameraShot(filled) : '(Regel)'}${shot?.hand ? ' hand' : ''}`)
    }
  }
  chunks.push('Stimmen:')
  for (const name of uniqueSpeakersInDialog(dialog).filter((item) => !isStageSpeaker(item) && !isNarratorName(item) && !isGroupSpeaker(item))) {
    const locked = lockedSpeakerNames(dialog).some((item) => sameFigureName(item, name))
    chunks.push(
      `- ${name}: ${voiceGender(dialog, name)}, ${voiceAge(dialog, name)}${locked ? ' (Benutzer, nicht ändern)' : ''}`,
    )
  }
  if (mode === 'full') {
    chunks.push('Bild-Aufträge:')
    chunks.push(...paintBriefsForRegie(dialog))
  }
  if (mode === 'voice') {
    chunks.push('Nur Besetzung und cueSpeech prüfen. Keine Szene-, Figur- oder Kamera-Korrekturen.')
  }
  return chunks.join('\n')
}

export const REGIE_JSON_SHAPE =
  '{"korrekturen":[{"art":"autor|szene|figur|stimme|kamera","stufe":"sicher|frage","warum":"ein Satz Deutsch","zeile":"id oder Nummer","text":"Vorschlag Ursprungssprache","lineKind":"speech|narrator|action","thought":false,"person":"Name","op":"rein|raus","ort":"...","requisit":"...","aussehen":"...","geschlecht":"male|female","jung":false,"cueSpeech":"...","einstellung":{"einstellung":"totale|halbnah|nah|ding|mimik|schwenk|zoom","a":"...","b":"...","thing":"...","mood":"spricht|hoert|denkt","von":"...","nach":"...","auf":"...","richtung":"rein|raus"},"zweitesGrundbild":false}]}'

export function regieSystemPrompt(mode: RegieInspectMode = 'full'): string {
  const extra =
    mode === 'voice'
      ? 'Nur art=stimme. Nur Geschlecht und Alter (jung). Sprache von cueSpeech ist egal. Gruppen-Sprecher nicht anfassen. Sonst leere Liste.'
      : 'Lies alles. Wenige, klare Korrekturen. Keine Kamera-Formalien, keine Gruppen-Sprecher umbesetzen.'
  return [
    'Du bist die Regie einer Bildergeschichte. Antworte nur als JSON:',
    REGIE_JSON_SHAPE,
    extra,
    REGIE_AUFSICHT_RULES,
  ].join('\n')
}

export function mergeRegieReport(previous: RegieReport | null | undefined, next: RegieReport): RegieReport {
  if (!previous) return next
  return {
    ...next,
    costRappen: Math.round((previous.costRappen + next.costRappen) * 10) / 10,
    voiceLookAt: next.voiceLookAt ?? previous.voiceLookAt,
    vision: next.vision ?? previous.vision,
    visionOn: next.visionOn ?? previous.visionOn,
  }
}

/** Künstlicher Fall: vier typische Fehler, die die Regie finden muss. */
export function syntheticRegieFaultDialog(): Dialog {
  const tara = {
    id: 'l1',
    speaker: 'Tara',
    kind: 'speech' as const,
    text: '',
    nativeText: 'Schau, Julien, der Markt ist voll.',
    cueSpeech: '',
  }
  const julien = {
    id: 'l2',
    speaker: 'Julien',
    kind: 'speech' as const,
    text: '',
    nativeText: 'Ja. Hinter dem Stand liegt etwas.',
    cueImage: 'Weihnachtsmarkt, zwei Jugendliche, eine Plüschkatze am Stand',
  }
  const silent = {
    id: 'l3',
    speaker: 'Handlung',
    kind: 'action' as const,
    text: 'Tara findet das Geschenk hinter dem Stand und ist erleichtert.',
    cueImage: 'Tara hebt ein Päckchen auf, echte Katze daneben',
  }
  return {
    id: 'synthetic-regie',
    userId: 'test',
    title: 'Künstlicher Regie-Fall',
    sourceLanguage: 'de',
    targetLanguage: 'fr',
    length: 'short',
    filmPrompt:
      'Zwei Jugendliche, Tara und Julien, auf einem Weihnachtsmarkt draussen. Tara findet ein Geschenk hinter dem Stand. Eine Plüschkatze liegt am Stand, kein echtes Tier. Die Eltern kommen in dieser Szene nicht vor.',
    sections: [{ id: 's1', title: 'Weihnachtsmarkt', lines: [tara, julien, silent] }],
    filmInventory: {
      people: [{ name: 'Tara' }, { name: 'Julien' }, { name: 'Mama' }, { name: 'Papa' }],
      places: [{ key: 'markt', labelDe: 'Laden' }],
      props: [{ id: 'katze-1', nameDe: 'Katze' }],
    },
    stageLooks: [
      { name: 'Tara', appearance: 'Jugendliche, 15, Mädchen, braune Haare, rote Jacke' },
      { name: 'Julien', appearance: 'Jugendlicher, 15, Junge, dunkle Haare, blaue Jacke' },
      { name: 'Katze', appearance: 'echte graue Katze, lebendig' },
    ],
    stagePlaces: [{ key: 'markt', label: 'Laden' }],
    stageScenePlan: {
      source: 'gelesen',
      rows: [
        {
          panelId: 'p1',
          placeKey: 'markt',
          people: [
            { name: 'Tara', pose: 'steht', action: 'schaut' },
            { name: 'Julien', pose: 'steht', action: 'zeigt' },
            { name: 'Mama', pose: 'steht', action: 'steht' },
            { name: 'Papa', pose: 'steht', action: 'steht' },
          ],
        },
      ],
    },
    speakerVoices: {
      Tara: { gender: 'male', voiceName: 'Charon' },
      Julien: { gender: 'male', voiceName: 'Puck' },
    },
    filmStoryboard: {
      version: 1,
      scenes: [],
      panels: [
        {
          id: 'p1',
          sceneId: 's1',
          lineIds: ['l1', 'l2', 'l3'],
          caption: '',
          placements: [],
          stagePlaceKey: 'markt',
          stageThingBoxes: [{ name: 'Katze', box: { x: 0.2, y: 0.7, w: 0.1, h: 0.1 } }],
        },
      ],
    },
    createdAt: '',
    updatedAt: '',
  } as unknown as Dialog
}

export function syntheticFaultsFound(items: RegieCorrection[]): {
  parents: boolean
  plush: boolean
  voice: boolean
  spoken: boolean
} {
  const blob = (item: RegieCorrection) =>
    `${item.kind} ${item.person ?? ''} ${item.prop ?? ''} ${item.appearance ?? ''} ${item.place ?? ''} ${item.warum} ${item.lineKind ?? ''} ${item.text ?? ''}`.toLowerCase()
  return {
    parents: items.some(
      (item) =>
        item.kind === 'szene' &&
        item.personOp === 'raus' &&
        /(mama|papa|eltern|mutter|vater)/i.test(`${item.person ?? ''} ${item.warum}`),
    ),
    plush: items.some((item) => /plüsch|pluesch|stoff|kein echtes/.test(blob(item))),
    voice: items.some(
      (item) =>
        item.kind === 'stimme' &&
        item.gender === 'female' &&
        /tara/i.test(`${item.person ?? ''} ${item.warum}`),
    ),
    spoken: items.some(
      (item) =>
        item.kind === 'autor' &&
        (item.lineKind === 'narrator' || item.lineKind === 'speech' || /gesprochen|erzähler|stille/.test(blob(item))),
    ),
  }
}
