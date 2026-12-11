/**
 * Szenenplan: wer auf welchem Bild da ist, und welcher Ort gilt.
 * Die einfache Regel braucht keine KI. Die Text-KI darf die Geschichte
 * einmal als Ganzes lesen. Keine Bild-KI, keine Prüfschleife.
 */

import { sameFigureName } from './film-figure-sheet.js'
import { lineStoryText } from './film-dialog-native.js'
import { isStockPlaceHint } from './film-place.js'
import { applyStageSuggestion, panelShouldTakeSuggestion, stageCastNames, stageLineInput } from './film-stage-suggest.js'
import { stageCatalog, type StagePlaceRef } from './film-stage-places.js'
import { panelWithPlace, type StageRoomPlate } from './film-stage-rooms.js'
import { lineForFilmPanel, type FilmStoryboard, type FilmStoryboardPanel } from './film-storyboard.js'
import { inferDialogLineKind, isNarratorName, isStageSpeaker, type Dialog } from './types.js'

export const SCENE_PLAN_RULES =
  'Wer in einer Szene da ist, bleibt da, bis der Text sagt, dass er geht, oder der Ort wechselt. Auch wer gerade nicht spricht, ist auf dem Bild. Der Ort gilt für den ganzen Abschnitt, bis ein Erzählersatz oder ein neuer Abschnitt einen anderen Ort nennt. Nur Figuren der Geschichte, keine erfundenen.'

export type ScenePlanPerson = {
  name: string
  pose: 'steht' | 'sitzt'
  action: string
}

export type ScenePlanRow = {
  panelId: string
  placeKey: string
  people: ScenePlanPerson[]
}

export type ScenePlan = {
  source: 'regel' | 'gelesen'
  rows: ScenePlanRow[]
}

export type PlanLine = {
  panelId: string
  sectionId: string
  lineText: string
  actionText: string
  speaker: string
  kind: 'speech' | 'action' | 'narrator' | ''
}

const SITTING = /sitz|setzt|setzen/i
const LEAVES = /geht|gehen|verlässt|verlaesst|verlassen|hinaus|nach hause|weggegangen/i

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function nameInText(text: string, name: string): boolean {
  const trimmed = name.trim()
  if (trimmed.length < 2) return false
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, 'iu')
  return re.test(text)
}

function wordIn(text: string, word: string): boolean {
  if (word.length < 3) return false
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(word)}(?![\\p{L}\\p{N}])`, 'iu')
  return re.test(text)
}

function sentencesOf(lineText: string, actionText: string): string[] {
  return [lineText, actionText]
    .filter((part) => part.trim())
    .join('. ')
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean)
}

function personLeaves(line: PlanLine, name: string): boolean {
  return sentencesOf(line.lineText, line.actionText).some(
    (sentence) => nameInText(sentence, name) && LEAVES.test(sentence),
  )
}

function mentioned(line: PlanLine, cast: string[]): string[] {
  const names: string[] = []
  const speaker = line.speaker.trim()
  if (speaker && cast.some((name) => sameFigureName(name, speaker))) {
    const found = cast.find((name) => sameFigureName(name, speaker))
    if (found) names.push(found)
  }
  for (const name of cast) {
    if (!nameInText(line.lineText, name) && !nameInText(line.actionText, name)) continue
    if (names.some((have) => sameFigureName(have, name))) continue
    names.push(name)
  }
  return names
}

function poseFromText(name: string, line: PlanLine, cast: string[]): 'steht' | 'sitzt' | null {
  const sentences = sentencesOf(line.lineText, line.actionText)
  const about = sentences.filter((sentence) => nameInText(sentence, name))
  if (about.some((sentence) => SITTING.test(sentence))) return 'sitzt'
  if (about.some((sentence) => /steh/i.test(sentence))) return 'steht'
  const unnamed = sentences.filter(
    (sentence) => SITTING.test(sentence) && !cast.some((person) => nameInText(sentence, person)),
  )
  if (!about.length && unnamed.length) return 'sitzt'
  return null
}

function splitSentences(text: string): string[] {
  return text
    .split(/[.!?]+/)
    .map((part) => part.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

function nameIndex(text: string, name: string): number {
  const trimmed = name.trim()
  if (trimmed.length < 2) return -1
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, 'iu')
  const match = re.exec(text)
  return match ? match.index : -1
}

/** Wer der Satz ist. «Ramo und Schöme sitzen» gilt für beide. «Ramo wendet sich Schöme zu» nur für Ramo. */
export function sentenceSubjects(sentence: string, cast: string[]): string[] {
  const named = cast
    .map((name) => ({ name, index: nameIndex(sentence, name) }))
    .filter((item) => item.index >= 0)
    .sort((a, b) => a.index - b.index || b.name.length - a.name.length)
  if (!named.length) return []
  const first = named[0]!
  const after = sentence.slice(first.index + first.name.length).trim()
  if (/^und\b/iu.test(after)) {
    const second = named.find((item) => item.index > first.index)
    if (second) {
      const between = sentence.slice(first.index, second.index + second.name.length).replace(/\s+/g, ' ')
      if (between.toLowerCase() === `${first.name} und ${second.name}`.toLowerCase()) return [first.name, second.name]
    }
  }
  return [first.name]
}

function actionFromText(name: string, line: PlanLine, cast: string[]): string {
  const mine = sentencesOf(line.lineText, line.actionText).filter((sentence) =>
    sentenceSubjects(sentence, cast).some((owner) => sameFigureName(owner, name)),
  )
  return mine.join('. ').replace(/\s+/g, ' ').trim().slice(0, 120)
}

function textIsAboutSomeoneElse(text: string, name: string, cast: string[]): boolean {
  const owners = splitSentences(text).flatMap((sentence) => sentenceSubjects(sentence, cast))
  if (!owners.length) return false
  const mine = owners.some((owner) => sameFigureName(owner, name))
  const other = owners.some((owner) => !sameFigureName(owner, name))
  return other && !mine
}

function ownedText(text: string, name: string, cast: string[]): string {
  const sentences = splitSentences(text)
  const mine = sentences.filter((sentence) =>
    sentenceSubjects(sentence, cast).some((owner) => sameFigureName(owner, name)),
  )
  if (mine.length) return mine.join('. ')
  if (sentences.some((sentence) => sentenceSubjects(sentence, cast).length > 0)) return ''
  return text.replace(/\s+/g, ' ').trim()
}

/** Die Handlung dieser Person. Ein Satz über jemand anderen bleibt nicht an ihr hängen. */
export function personFieldAction(people: ScenePlanPerson[], name: string, stored?: string): string {
  const cast = people.map((person) => person.name)
  const storedText = (stored ?? '').replace(/\s+/g, ' ').trim()
  const mine = people.find((person) => sameFigureName(person.name, name))
  const otherHasIt = people.some(
    (person) => !sameFigureName(person.name, name) && person.action.replace(/\s+/g, ' ').trim() === storedText && storedText,
  )
  if (storedText && !otherHasIt && !textIsAboutSomeoneElse(storedText, name, cast)) return storedText
  if (!mine) return storedText
  return ownedText(mine.action, name, cast) || mine.pose
}

function significantWord(label: string): string {
  const stop = new Set(['im', 'in', 'der', 'die', 'das', 'dem', 'den', 'am', 'an', 'auf', 'bei', 'von', 'zum', 'zur'])
  const words = label
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 4 && !stop.has(word))
  return words.length === 1 ? words[0] : ''
}

/** Ein Erzählersatz nennt einen Ort aus der Liste. */
export function placeNamedIn(text: string, places: StagePlaceRef[]): StagePlaceRef | undefined {
  const hay = text.toLowerCase()
  let best: StagePlaceRef | undefined
  let bestLen = 0
  for (const place of places) {
    const label = place.label.trim()
    if (!label || label === 'Ort' || isStockPlaceHint(label)) continue
    const phrase = label.toLowerCase()
    if (phrase.length >= 3 && hay.includes(phrase) && phrase.length > bestLen) {
      best = place
      bestLen = phrase.length
      continue
    }
    const word = significantWord(label)
    if (word && wordIn(text, word) && word.length > bestLen) {
      best = place
      bestLen = word.length
    }
  }
  return best
}

function sectionPlace(sectionId: string, places: StagePlaceRef[]): StagePlaceRef | undefined {
  const found = places.find((place) => place.key === `sec:${sectionId}`)
  if (!found || isStockPlaceHint(found.label) || found.label === 'Ort') return undefined
  return found
}

/** Figuren der Geschichte: Inventar, Bögen, wer schon auf einem Bild steht, wer spricht. */
export function stageStoryCast(
  dialog: Pick<Dialog, 'sections' | 'filmInventory' | 'stageFigures'>,
  board: Pick<FilmStoryboard, 'panels'>,
): string[] {
  const names: string[] = []
  for (const person of dialog.filmInventory?.people ?? []) names.push(person.name)
  for (const sheet of dialog.stageFigures ?? []) names.push(sheet.name)
  for (const panel of board.panels) {
    for (const pl of panel.placements) names.push(pl.name)
  }
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (inferDialogLineKind(line) !== 'speech') continue
      if (isStageSpeaker(line.speaker) || isNarratorName(line.speaker)) continue
      names.push(line.speaker)
    }
  }
  return stageCastNames(names)
}

function lineOnPanel(
  dialog: Pick<Dialog, 'sections'>,
  panel: FilmStoryboardPanel,
): ReturnType<typeof lineForFilmPanel> {
  const ids = new Set(panel.lineIds ?? [])
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (ids.has(line.id) && lineStoryText(line)) return line
    }
  }
  return undefined
}

export function planLinesFromBoard(dialog: Pick<Dialog, 'sections'>, board: FilmStoryboard): PlanLine[] {
  return board.panels.map((panel) => {
    const input = stageLineInput(dialog, board.panels, panel)
    const line = lineOnPanel(dialog, panel) ?? lineForFilmPanel(panel, dialog, board.panels)
    const kind = line ? inferDialogLineKind(line) : ''
    const lineText = line ? lineStoryText(line) : input.lineText
    return {
      panelId: panel.id,
      sectionId: panel.sectionId,
      lineText,
      actionText: input.actionText,
      speaker: kind === 'speech' ? line?.speaker || input.speaker : '',
      kind,
    }
  })
}

/**
 * Ohne KI. Wer da ist, bleibt. Der Ort bleibt, bis ein Abschnitt
 * oder ein Erzählersatz einen neuen nennt.
 */
export function ruleScenePlan(input: {
  lines: PlanLine[]
  places: StagePlaceRef[]
  cast: string[]
}): ScenePlanRow[] {
  const cast = stageCastNames(input.cast)
  let place: StagePlaceRef | null = null
  let sectionId = ''
  const present = new Map<string, ScenePlanPerson>()
  const rows: ScenePlanRow[] = []
  for (const line of input.lines) {
    let next: StagePlaceRef | null = place
    const fromSection = sectionPlace(line.sectionId, input.places)
    const sectionChanged = line.sectionId !== sectionId
    if (!next || (sectionChanged && fromSection)) next = fromSection ?? next
    if (line.kind !== 'speech') {
      const named = placeNamedIn(`${line.lineText} ${line.actionText}`, input.places)
      if (named) next = named
    }
    if (!next) next = { key: 'ort:leer', label: 'Ort' }
    const placeChanged = !place || place.key !== next.key
    place = next
    sectionId = line.sectionId
    if (placeChanged) present.clear()
    for (const name of cast) {
      if (personLeaves(line, name)) present.delete(name)
    }
    for (const name of mentioned(line, cast)) {
      if (personLeaves(line, name)) continue
      const had = present.get(name)
      const pose = poseFromText(name, line, cast)
      const action = actionFromText(name, line, cast)
      if (!had) {
        present.set(name, { name, pose: pose ?? 'steht', action: action || (pose ?? 'steht') })
        continue
      }
      present.set(name, {
        name,
        pose: pose ?? had.pose,
        action: action || had.action,
      })
    }
    rows.push({
      panelId: line.panelId,
      placeKey: place.key,
      people: [...present.values()].map((person) => ({ ...person })),
    })
  }
  return rows
}

function cleanPerson(raw: { name?: string; pose?: string; handlung?: string }, cast: string[]): ScenePlanPerson | null {
  const written = (raw.name ?? '').trim()
  const name = cast.find((person) => sameFigureName(person, written))
  if (!name) return null
  const poseText = (raw.pose ?? '').trim()
  const action = ((raw.handlung ?? '').trim() || (poseText && !/^(steht|sitzt)$/i.test(poseText) ? poseText : ''))
    .replace(/\s+/g, ' ')
    .slice(0, 120)
  const pose = SITTING.test(`${poseText} ${action}`) ? 'sitzt' : 'steht'
  return { name, pose, action: action || pose }
}

function matchPlace(raw: string, places: StagePlaceRef[]): StagePlaceRef | undefined {
  const text = raw.trim()
  if (!text) return undefined
  const byKey = places.find((place) => place.key === text)
  if (byKey) return byKey
  const lower = text.toLowerCase()
  const byLabel = places.find((place) => place.label.toLowerCase() === lower)
  if (byLabel) return byLabel
  return placeNamedIn(text, places)
}

/** Die Antwort der Text-KI auf die Bilder legen. Erfundene Namen fallen weg. */
export function normalizeScenePlan(
  raw: { bilder?: unknown } | null | undefined,
  rule: ScenePlanRow[],
  places: StagePlaceRef[],
  cast: string[],
): ScenePlanRow[] {
  const bilder = Array.isArray(raw?.bilder) ? raw.bilder : []
  return rule.map((ruleRow, index) => {
    const found = bilder.find((item) => {
      if (!item || typeof item !== 'object') return false
      const row = item as { id?: unknown; bild?: unknown }
      if (typeof row.id === 'string' && row.id.trim() === ruleRow.panelId) return true
      return row.bild === index + 1
    }) as { ort?: unknown; personen?: unknown } | undefined
    if (!found) return ruleRow
    const place = typeof found.ort === 'string' ? matchPlace(found.ort, places) : undefined
    const people: ScenePlanPerson[] = []
    if (Array.isArray(found.personen)) {
      for (const item of found.personen) {
        if (!item || typeof item !== 'object') continue
        const person = cleanPerson(item as { name?: string; pose?: string; handlung?: string }, cast)
        if (!person || people.some((have) => sameFigureName(have.name, person.name))) continue
        people.push(person)
      }
    }
    return {
      panelId: ruleRow.panelId,
      placeKey: place?.key || ruleRow.placeKey,
      people,
    }
  })
}

export function rowsForBoard(saved: ScenePlan | null | undefined, rule: ScenePlanRow[]): ScenePlanRow[] {
  if (!saved?.rows.length) return rule
  return rule.map((ruleRow) => saved.rows.find((row) => row.panelId === ruleRow.panelId) ?? ruleRow)
}

export function formatPlanWho(people: ScenePlanPerson[]): string {
  return people.map((person) => person.name).join(', ')
}

export function formatPlanActions(people: ScenePlanPerson[]): string {
  return people
    .map((person) => {
      const action = person.action.trim()
      const already = SITTING.test(action) || /^steht\b/i.test(action)
      const shown = already ? action : action ? `${person.pose}. ${action}` : person.pose
      return `${person.name}: ${shown || person.pose}`
    })
    .join('\n')
}

export function parsePlanPeople(who: string, actions: string, cast: string[]): ScenePlanPerson[] {
  const names: string[] = []
  for (const part of who.split(/[,;\n]+/)) {
    const name = cast.find((person) => sameFigureName(person, part.trim()))
    if (!name || names.some((have) => sameFigureName(have, name))) continue
    names.push(name)
  }
  const written = new Map<string, string>()
  for (const line of actions.split('\n')) {
    const match = /^(.*?):\s*(.*)$/.exec(line.trim())
    if (!match) continue
    written.set(match[1].trim().toLowerCase(), match[2].trim())
  }
  return names.map((name) => {
    const action = (written.get(name.toLowerCase()) ?? '').replace(/\s+/g, ' ').slice(0, 120)
    return { name, pose: SITTING.test(action) ? 'sitzt' : 'steht', action: action || 'steht' }
  })
}

/** Schon verschönert, von Hand gezogen, oder der Ort wurde anders gewählt. */
export function stageWasTouched(
  panel: { stageBeautifyUrl?: string; stagePlaceKey?: string; placements: Array<{ layoutLocked?: boolean }> },
  placeKey?: string,
): '' | 'verschönert' | 'von Hand' {
  if (panel.stageBeautifyUrl?.trim()) return 'verschönert'
  if (panel.placements.some((pl) => pl.layoutLocked)) return 'von Hand'
  const chosen = panel.stagePlaceKey?.trim()
  if (chosen && placeKey && chosen !== placeKey) return 'von Hand'
  return ''
}

type PoseCut = { imageUrl: string; assetId: string }

export function applyPlanToPanel<T extends FilmStoryboardPanel>(
  panel: T,
  row: ScenePlanRow,
  places: StagePlaceRef[],
  rooms: StageRoomPlate[] | null | undefined,
  cuts: Array<{ name: string; steht?: PoseCut; sitzt?: PoseCut }>,
): T {
  const withPeople = applyStageSuggestion(panel, {
    people: row.people.map((person) => ({ name: person.name, pose: person.pose })),
    cuts,
  })
  const place = places.find((item) => item.key === row.placeKey)
  const placed = place && place.key !== 'ort:leer' ? panelWithPlace(withPeople, place, rooms) : withPeople
  return {
    ...placed,
    placements: placed.placements.map((pl) => {
      const person = row.people.find((item) => sameFigureName(item.name, pl.name))
      const previous = panel.placements.find((item) => sameFigureName(item.name, pl.name))
      return {
        ...pl,
        ...(!pl.imageUrl && previous?.imageUrl
          ? { imageUrl: previous.imageUrl, libraryAssetId: previous.libraryAssetId, match: previous.match, matchNoteDe: previous.matchNoteDe }
          : {}),
        ...(previous
          ? {
              x: previous.x,
              y: previous.y,
              scale: previous.scale,
              flip: previous.flip,
              layoutLocked: previous.layoutLocked,
            }
          : {}),
        ...(person ? { action: person.action.trim() || person.pose } : {}),
      }
    }),
  }
}

export function applyPlanToBoard<T extends FilmStoryboardPanel>(
  panels: T[],
  rows: ScenePlanRow[],
  places: StagePlaceRef[],
  rooms: StageRoomPlate[] | null | undefined,
  cutsFor: (name: string) => { name: string; steht?: PoseCut; sitzt?: PoseCut },
  opts: { onlyPanelId?: string; skipLocked?: boolean; includeTouched?: boolean },
): T[] {
  return panels.map((panel) => {
    if (opts.onlyPanelId && panel.id !== opts.onlyPanelId) return panel
    const row = rows.find((item) => item.panelId === panel.id)
    if (!row) return panel
    if (opts.skipLocked && !panelShouldTakeSuggestion(panel, false)) return panel
    if (opts.includeTouched === false && stageWasTouched(panel, row.placeKey)) return panel
    const cuts = row.people.map((person) => cutsFor(person.name))
    return applyPlanToPanel(panel, row, places, rooms, cuts)
  })
}

export function scenePlanRows(
  dialog: Pick<Dialog, 'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan'>,
  board: FilmStoryboard,
): { source: 'regel' | 'gelesen'; rows: ScenePlanRow[] } {
  const places = stageCatalog(dialog)
  const rule = ruleScenePlan({
    lines: planLinesFromBoard(dialog, board),
    places,
    cast: stageStoryCast(dialog, board),
  })
  return {
    source: dialog.stageScenePlan?.source === 'gelesen' ? 'gelesen' : 'regel',
    rows: rowsForBoard(dialog.stageScenePlan, rule),
  }
}

/** Satz für die Rückfrage, leer wenn nichts verschönert oder von Hand ist. */
export function touchedPlanQuestion(board: FilmStoryboard, rows: ScenePlanRow[]): string {
  const bits: string[] = []
  for (const row of rows) {
    const panel = board.panels.find((item) => item.id === row.panelId)
    if (!panel) continue
    const why = stageWasTouched(panel, row.placeKey)
    if (!why) continue
    const n = board.panels.findIndex((item) => item.id === row.panelId) + 1
    bits.push(why === 'verschönert' ? `Bild ${n} ist schon verschönert` : `Bild ${n} hast du von Hand verändert`)
  }
  if (!bits.length) return ''
  return `${bits.join('. ')}.`
}

export function storyTextForPlan(
  dialog: Pick<Dialog, 'sections'>,
  board: FilmStoryboard,
  places: StagePlaceRef[],
  cast: string[],
): string {
  const lines = planLinesFromBoard(dialog, board)
  const chunks: string[] = []
  chunks.push(`Figuren: ${cast.join(', ') || 'keine'}`)
  chunks.push(`Orte: ${places.map((place) => place.label).join(', ') || 'keine'}`)
  chunks.push('', 'Geschichte:')
  for (const section of dialog.sections ?? []) {
    chunks.push(`Abschnitt: ${section.title || 'ohne Titel'}`)
    for (const line of section.lines ?? []) {
      const kind = inferDialogLineKind(line)
      const who = kind === 'speech' ? line.speaker : kind === 'narrator' ? 'Erzähler' : 'Handlung'
      const text = lineStoryText(line)
      if (text) chunks.push(`- ${who}: ${text}`)
    }
  }
  chunks.push('', 'Bilder:')
  board.panels.forEach((panel, index) => {
    const line = lines.find((item) => item.panelId === panel.id)
    chunks.push(
      `Bild ${index + 1} id=${panel.id} Satz: ${line?.lineText || panel.caption} Handlung: ${line?.actionText || ''}`,
    )
  })
  return chunks.join('\n')
}
