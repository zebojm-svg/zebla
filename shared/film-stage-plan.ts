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
  'Wer in einer Szene da ist, bleibt da, bis der Text sagt, dass er geht, oder der Ort wechselt. Wer in einer Zeile spricht oder angesprochen wird, ist auf dem Bild, oder in der Nähe, zum Beispiel an der Tür. Wer in der Szene vorkommt, ist vom ersten Bild der Szene an da. Das gilt nicht, wenn der Text ein Ankommen nennt: kommt, kommt herein, kommt die Treppe hoch, betritt. Vor diesem Satz ist die Person nicht auf dem Bild. Auch wer gerade nicht spricht, ist auf dem Bild. Wer nur am Telefon zu hören ist, steht nicht auf dem Bild, auch wenn er spricht. Ein gesprochener Satz ist nie eine Handlung. Der Ort gilt für den ganzen Abschnitt, bis ein Erzählersatz oder ein neuer Abschnitt einen anderen Ort nennt. Nur Figuren der Geschichte, keine erfundenen.'

/** Die Park-Geschichte. Bilder 9–14 sind die Küche, mit dem festen Plan unten. */
export const PARK_KITCHEN_DIALOG_ID = 'wCV13vbBCiQLjaEHTeki'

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

const ARRIVES =
  /(?<![\p{L}\p{N}])(?:kommt(?:\s+herein|\s+die\s+treppe\s+hoch)?|betritt)(?![\p{L}\p{N}])/iu

/** Der Satz sagt, dass diese Person erst ankommt, nicht dass sie schon da ist. */
export function personArrives(line: PlanLine, name: string): boolean {
  const person = escapeRegExp(name.trim())
  if (!person) return false
  const cue = '(?<![\\p{L}\\p{N}])(?:kommt(?:\\s+herein|\\s+die\\s+treppe\\s+hoch)?|betritt)(?![\\p{L}\\p{N}])'
  const between = '(?:\\s+\\S+){0,2}'
  const about = new RegExp(
    `(?<![\\p{L}\\p{N}])${person}(?![\\p{L}\\p{N}])${between}\\s+${cue}|${cue}${between}\\s+(?<![\\p{L}\\p{N}])${person}(?![\\p{L}\\p{N}])`,
    'iu',
  )
  return sentencesOf(line.lineText, line.actionText).some(
    (sentence) => nameInText(sentence, name) && ARRIVES.test(sentence) && about.test(sentence),
  )
}

const PHONE_CUE = /telefon|anruf|anruft|\bruft\b|hörer|hoerer|handy/i

function remoteOnPhone(sentence: string, name: string): boolean {
  if (!PHONE_CUE.test(sentence) || !nameInText(sentence, name)) return false
  const person = escapeRegExp(name.trim())
  if (new RegExp(`(?:mit|an|von|bei)\\s+(?:(?:sein|ihr|der|die|dem|den|seine|seiner|seinen|ihrer|ihren)\\s+){0,3}${person}(?![\\p{L}\\p{N}])`, 'iu').test(sentence)) {
    return true
  }
  if (new RegExp(`(?<![\\p{L}\\p{N}])${person}\\s+am\\s+Telefon`, 'iu').test(sentence)) return true
  if (new RegExp(`(?:ruft|anruft).{0,40}(?<![\\p{L}\\p{N}])${person}(?![\\p{L}\\p{N}])`, 'iu').test(sentence)) return true
  if (new RegExp(`stimme\\s+(?:von\\s+|der\\s+|seiner\\s+|ihrer\\s+)?${person}(?![\\p{L}\\p{N}])`, 'iu').test(sentence)) return true
  return false
}

/** Wer nur am anderen Ende des Telefons vorkommt, steht nicht auf dem Bild. */
export function phoneOnlyNames(lines: PlanLine[], cast: string[]): string[] {
  const away: string[] = []
  for (const name of stageCastNames(cast)) {
    let remote = false
    let here = false
    for (const line of lines) {
      const blob = `${line.lineText} ${line.actionText}`
      if (remoteOnPhone(blob, name)) remote = true
      if (line.kind === 'speech') continue
      if (!nameInText(line.lineText, name) && !nameInText(line.actionText, name)) continue
      if (remoteOnPhone(blob, name)) continue
      here = true
    }
    if (remote && !here) away.push(name)
  }
  return away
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

/** Gesprochener Text ist keine Haltung und keine Handlung. */
function directedLine(line: PlanLine): PlanLine {
  if (line.kind !== 'speech') return line
  return { ...line, lineText: '' }
}

function poseFromText(name: string, line: PlanLine, cast: string[]): 'steht' | 'sitzt' | null {
  const told = directedLine(line)
  const sentences = sentencesOf(told.lineText, told.actionText)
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

/** «zu Schöme» nennt Schöme, macht ihn aber nicht zum Satz. */
function nameIsObject(sentence: string, index: number): boolean {
  const before = sentence.slice(0, index).trim()
  return /\b(zu|zur|zum|an|am|auf|mit|von|vom|für|gegen|nach|bei|beim|hinter|vor|neben|über|unter|in|im|aus)\s*$/iu.test(
    before,
  )
}

/** Wer der Satz ist. «Ramo und Schöme sitzen» gilt für beide. «Ramo wendet sich Schöme zu» nur für Ramo. */
export function sentenceSubjects(sentence: string, cast: string[]): string[] {
  const named = cast
    .map((name) => ({ name, index: nameIndex(sentence, name) }))
    .filter((item) => item.index >= 0)
    .sort((a, b) => a.index - b.index || b.name.length - a.name.length)
  const subject = named.find((item) => !nameIsObject(sentence, item.index))
  if (!subject) return []
  const first = subject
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
  const told = directedLine(line)
  const mine = sentencesOf(told.lineText, told.actionText).filter((sentence) =>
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

function barePose(text: string): boolean {
  return !text || /^(steht|sitzt)$/i.test(text)
}

/** Die Handlung dieser Person. Ein Satz über jemand anderen bleibt nicht an ihr hängen. */
export function personFieldAction(people: ScenePlanPerson[], name: string, stored?: string): string {
  const cast = people.map((person) => person.name)
  const storedText = (stored ?? '').replace(/\s+/g, ' ').trim()
  const mine = people.find((person) => sameFigureName(person.name, name))
  const plan = (mine?.action ?? '').replace(/\s+/g, ' ').trim()
  const blocked = (text: string) => barePose(text) || textIsAboutSomeoneElse(text, name, cast)
  if (!blocked(plan) && (barePose(storedText) || storedText === plan)) return plan
  if (!blocked(storedText)) return storedText
  if (!blocked(plan)) return plan
  return mine?.pose || storedText || 'steht'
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
  const away = new Set(phoneOnlyNames(input.lines, cast).map((name) => name.toLowerCase()))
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
      if (away.has(name.toLowerCase())) continue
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
  return holdArrivals(fillSceneFromStart(rows, input.lines, cast), input.lines, cast)
}

/** Bilder derselben Szene, die vor dem Ankommen einer Person liegen. */
export function panelsBeforeArrival(lines: PlanLine[], rows: ScenePlanRow[]): string[] {
  const names = new Set<string>()
  for (const row of rows) {
    for (const person of row.people) names.add(person.name)
  }
  for (const line of lines) {
    if (line.speaker.trim()) names.add(line.speaker.trim())
  }
  const lineOf = new Map(lines.map((line) => [line.panelId, line]))
  const early: string[] = []
  let start = 0
  while (start < rows.length) {
    let end = start + 1
    while (end < rows.length && rows[end]!.placeKey === rows[start]!.placeKey) end += 1
    const arrival = new Map<string, number>()
    for (let index = start; index < end; index += 1) {
      const line = lineOf.get(rows[index]!.panelId)
      if (!line) continue
      for (const name of names) {
        if (arrival.has(name.toLowerCase())) continue
        if (personArrives(line, name)) arrival.set(name.toLowerCase(), index)
      }
    }
    for (let index = start; index < end; index += 1) {
      const waiting = [...arrival.values()].some((at) => index < at)
      if (waiting) early.push(rows[index]!.panelId)
    }
    start = end
  }
  return early
}

/**
 * Wer später ankommt, steht vorher nicht auf dem Bild.
 * Ohne ein Ankommen im Text bleibt, wer in der Szene vorkommt, von Anfang an da.
 */
export function holdArrivals(rows: ScenePlanRow[], lines: PlanLine[], cast: string[]): ScenePlanRow[] {
  const out = rows.map((row) => ({ ...row, people: row.people.map((person) => ({ ...person })) }))
  const lineOf = new Map(lines.map((line) => [line.panelId, line]))
  let start = 0
  while (start < out.length) {
    let end = start + 1
    while (end < out.length && out[end]!.placeKey === out[start]!.placeKey) end += 1
    const arrival = new Map<string, number>()
    for (let index = start; index < end; index += 1) {
      const line = lineOf.get(out[index]!.panelId)
      if (!line) continue
      for (const name of cast) {
        if (arrival.has(name.toLowerCase())) continue
        if (personArrives(line, name)) arrival.set(name.toLowerCase(), index)
      }
    }
    for (let index = start; index < end; index += 1) {
      const row = out[index]!
      row.people = row.people.filter((person) => {
        const at = arrival.get(person.name.toLowerCase())
        return at === undefined || index >= at
      })
    }
    start = end
  }
  return out
}

/** Wer später in derselben Szene vorkommt, ist schon auf dem ersten Bild da. */
function fillSceneFromStart(rows: ScenePlanRow[], lines: PlanLine[], cast: string[]): ScenePlanRow[] {
  const out = rows.map((row) => ({ ...row, people: row.people.map((person) => ({ ...person })) }))
  let start = 0
  while (start < out.length) {
    let end = start + 1
    while (end < out.length && out[end]!.placeKey === out[start]!.placeKey) end += 1
    const firstSeen = new Map<string, ScenePlanPerson>()
    for (let index = start; index < end; index += 1) {
      for (const person of out[index]!.people) {
        if (!firstSeen.has(person.name)) firstSeen.set(person.name, person)
      }
    }
    const gone = new Set<string>()
    for (let index = start; index < end; index += 1) {
      const line = lines[index]
      if (line) {
        for (const name of cast) {
          if (personLeaves(line, name)) gone.add(name)
        }
      }
      const row = out[index]!
      for (const person of firstSeen.values()) {
        if (gone.has(person.name)) continue
        if (row.people.some((have) => sameFigureName(have.name, person.name))) continue
        row.people.push({ name: person.name, pose: person.pose, action: person.pose })
      }
    }
    start = end
  }
  return out
}

function speechMatchesAction(action: string, speeches: string[]): boolean {
  const text = action.replace(/\s+/g, ' ').trim().toLowerCase()
  if (text.length < 12) return false
  return speeches.some((speech) => {
    const said = speech.replace(/\s+/g, ' ').trim().toLowerCase()
    if (said.length < 12) return false
    return said.startsWith(text) || text.startsWith(said)
  })
}

function cleanPerson(
  raw: { name?: string; pose?: string; handlung?: string },
  cast: string[],
  speeches: string[],
): ScenePlanPerson | null {
  const written = (raw.name ?? '').trim()
  const name = cast.find((person) => sameFigureName(person, written))
  if (!name) return null
  const poseText = (raw.pose ?? '').trim()
  const handed = (raw.handlung ?? '').trim()
  const fromPose = poseText && !/^(steht|sitzt)$/i.test(poseText) ? poseText : ''
  const longer = handed && /^(steht|sitzt)$/i.test(handed) && fromPose.length > handed.length ? fromPose : handed
  let action = (longer || fromPose).replace(/\s+/g, ' ').trim().slice(0, 120)
  const pose = SITTING.test(`${poseText} ${action}`) ? 'sitzt' : 'steht'
  if (speechMatchesAction(action, speeches)) action = ''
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
  speeches: string[] = [],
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
        const person = cleanPerson(item as { name?: string; pose?: string; handlung?: string }, cast, speeches)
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
  let current = ''
  const addPiece = (name: string, piece: string) => {
    const key = name.toLowerCase()
    const prev = written.get(key) ?? ''
    written.set(key, `${prev} ${piece}`.trim())
  }
  for (const line of actions.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) continue
    const match = /^(.*?):\s*(.*)$/.exec(trimmed)
    const known = match ? cast.find((person) => sameFigureName(person, match[1].trim())) : undefined
    if (known && match) {
      current = known
      addPiece(known, match[2])
      continue
    }
    if (current) {
      addPiece(current, trimmed)
      continue
    }
    if (names.length === 1) {
      current = names[0]!
      addPiece(current, trimmed)
    }
  }
  return names.map((name) => {
    const action = (written.get(name.toLowerCase()) ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
    const pose = SITTING.test(action) ? 'sitzt' : 'steht'
    return { name, pose, action: action || pose }
  })
}

export function samePlanDraft(
  a: { placeKey: string; who: string; actions: string },
  b: { placeKey: string; who: string; actions: string },
): boolean {
  return a.placeKey === b.placeKey && a.who === b.who && a.actions === b.actions
}

/** Gerade offene oder noch nicht gespeicherte Zeilen bleiben. Der Rest kommt vom Server. */
export function mergePlanDrafts<T extends { placeKey: string; who: string; actions: string }>(
  fresh: Record<string, T>,
  local: Record<string, T>,
  previous: Record<string, T>,
  focusId: string,
): Record<string, T> {
  const next = { ...fresh }
  for (const [id, mine] of Object.entries(local)) {
    const before = previous[id]
    const editing = focusId === id
    const unsaved = Boolean(before && !samePlanDraft(mine, before))
    if (editing || unsaved) next[id] = mine
  }
  return next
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

/** Erstes Bild der Szene: alle Personen dieser Szene, auch wenn die Zeile weniger nennt. */
function rowsForMaster(rows: ScenePlanRow[]): ScenePlanRow[] {
  const out = rows.map((row) => ({ ...row, people: row.people.map((person) => ({ ...person })) }))
  let start = 0
  while (start < out.length) {
    const place = out[start]!.placeKey
    let end = start + 1
    while (end < out.length && out[end]!.placeKey === place) end += 1
    if (place && place !== 'ort:leer') {
      const first = out[start]!
      for (let index = start + 1; index < end; index += 1) {
        for (const person of out[index]!.people) {
          if (first.people.some((have) => sameFigureName(have.name, person.name))) continue
          first.people.push({ ...person })
        }
      }
    }
    start = end
  }
  return out
}

export function applyPlanToBoard<T extends FilmStoryboardPanel>(
  panels: T[],
  rows: ScenePlanRow[],
  places: StagePlaceRef[],
  rooms: StageRoomPlate[] | null | undefined,
  cutsFor: (name: string) => { name: string; steht?: PoseCut; sitzt?: PoseCut },
  opts: { onlyPanelId?: string; onlyPanelIds?: string[]; skipLocked?: boolean; includeTouched?: boolean },
): T[] {
  const stageRows = rowsForMaster(rows)
  return panels.map((panel) => {
    if (opts.onlyPanelId && panel.id !== opts.onlyPanelId) return panel
    if (opts.onlyPanelIds && !opts.onlyPanelIds.includes(panel.id)) return panel
    const row = stageRows.find((item) => item.panelId === panel.id)
    if (!row) return panel
    if (opts.skipLocked && !panelShouldTakeSuggestion(panel, false)) return panel
    if (opts.includeTouched === false && stageWasTouched(panel, row.placeKey)) return panel
    const cuts = row.people.map((person) => cutsFor(person.name))
    return applyPlanToPanel(panel, row, places, rooms, cuts)
  })
}

const PARK_KITCHEN: Record<number, { ramo: string; schoeme: string }> = {
  9: { ramo: 'holt am Herd Tassen und Teedose hervor', schoeme: 'lehnt in der Küchentür und schaut zu' },
  10: { ramo: 'füllt den Kessel an der Spüle', schoeme: 'lehnt in der Küchentür und schaut zu' },
  11: { ramo: 'stellt den Kessel auf den Herd', schoeme: 'lehnt in der Küchentür und schaut zu' },
  12: { ramo: 'nimmt den pfeifenden Kessel vom Herd', schoeme: 'lehnt in der Küchentür und schaut zu' },
  13: { ramo: 'dreht sich zu Schöme und ruft ihm zu', schoeme: 'lehnt in der Tür und hört zu' },
  14: { ramo: 'giesst Tee auf', schoeme: 'winkt lächelnd ab und geht Richtung Wohnzimmer' },
}

function kitchenPlace(places: StagePlaceRef[], panelIds: string[], rows: ScenePlanRow[]): StagePlaceRef | undefined {
  const named = places.find((place) => /küche|kueche/i.test(`${place.label} ${place.key}`))
  if (named) return named
  const counts = new Map<string, number>()
  for (const id of panelIds.slice(9, 14)) {
    const row = rows.find((item) => item.panelId === id)
    if (!row?.placeKey || row.placeKey === 'ort:leer') continue
    counts.set(row.placeKey, (counts.get(row.placeKey) ?? 0) + 1)
  }
  let best = ''
  let count = 0
  for (const [key, n] of counts) {
    if (n > count) {
      best = key
      count = n
    }
  }
  const found = places.find((place) => place.key === best)
  if (!found || (/park/i.test(found.label) && !/küche|kueche/i.test(found.label))) return undefined
  return found
}

function kitchenRowBroken(row: ScenePlanRow, placeKey: string, ramo: string, schoeme: string): boolean {
  if (row.placeKey !== placeKey) return true
  const has = (name: string) => row.people.some((person) => sameFigureName(person.name, name))
  if (!has(ramo) || !has(schoeme)) return true
  return row.people.some((person) => /setz dich/i.test(person.action))
}

/** Bilder 9–14 der Park-Geschichte, solange der gespeicherte Plan die Küche falsch hat. */
export function withParkKitchen(
  dialogId: string | undefined,
  rows: ScenePlanRow[],
  places: StagePlaceRef[],
  cast: string[],
  panelIds: string[],
): ScenePlanRow[] {
  if (dialogId !== PARK_KITCHEN_DIALOG_ID) return rows
  const kitchen = kitchenPlace(places, panelIds, rows)
  const ramo = cast.find((name) => sameFigureName(name, 'Ramo'))
  const schoeme = cast.find((name) => sameFigureName(name, 'Schöme'))
  if (!kitchen || !ramo || !schoeme) return rows
  const byNumber = new Map<number, ScenePlanRow>()
  panelIds.forEach((id, index) => {
    const row = rows.find((item) => item.panelId === id)
    if (row) byNumber.set(index + 1, row)
  })
  const numbers = [9, 10, 11, 12, 13, 14]
  if (numbers.some((n) => !byNumber.has(n))) return rows
  if (!numbers.some((n) => kitchenRowBroken(byNumber.get(n)!, kitchen.key, ramo, schoeme))) return rows
  return rows.map((row) => {
    const number = panelIds.indexOf(row.panelId) + 1
    const text = PARK_KITCHEN[number]
    if (!text) return row
    return {
      panelId: row.panelId,
      placeKey: kitchen.key,
      people: [
        { name: ramo, pose: 'steht', action: text.ramo },
        { name: schoeme, pose: 'steht', action: text.schoeme },
      ],
    }
  })
}

type PlanDialog = Pick<Dialog, 'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan'> & {
  id?: string
}
type PlanResult = { source: 'regel' | 'gelesen'; rows: ScenePlanRow[] }

/** Was den Plan bestimmt. Ändert sich eins davon, wird neu gerechnet. */
function planInputs(dialog: PlanDialog, board: FilmStoryboard): unknown[] {
  return [
    dialog.id,
    dialog.sections,
    dialog.sections.length,
    dialog.filmInventory,
    dialog.stageFigures,
    dialog.stagePlaces,
    dialog.stageScenePlan,
    board.panels,
    board.panels.length,
    board.scenes,
  ]
}

const planMemory = new WeakMap<object, WeakMap<object, { inputs: unknown[]; result: PlanResult }>>()

/**
 * Der Plan der ganzen Geschichte. Die Bilder-Seite fragt ihn pro Bild viele Male ab.
 * Ohne Zwischenspeicher dauerte das bei 16 Bildern fast 30 Sekunden.
 */
export function scenePlanRows(dialog: PlanDialog, board: FilmStoryboard): PlanResult {
  const inputs = planInputs(dialog, board)
  let byBoard = planMemory.get(dialog)
  const kept = byBoard?.get(board)
  if (kept && kept.inputs.every((value, index) => value === inputs[index])) {
    return { source: kept.result.source, rows: [...kept.result.rows] }
  }
  const result = scenePlanRowsFresh(dialog, board)
  if (!byBoard) {
    byBoard = new WeakMap()
    planMemory.set(dialog, byBoard)
  }
  byBoard.set(board, { inputs, result })
  return { source: result.source, rows: [...result.rows] }
}

function scenePlanRowsFresh(dialog: PlanDialog, board: FilmStoryboard): PlanResult {
  const places = stageCatalog(dialog)
  const cast = stageStoryCast(dialog, board)
  const lines = planLinesFromBoard(dialog, board)
  const rule = ruleScenePlan({ lines, places, cast })
  const rows = rowsForBoard(dialog.stageScenePlan, rule)
  return {
    source: dialog.stageScenePlan?.source === 'gelesen' ? 'gelesen' : 'regel',
    rows: holdArrivals(
      withParkKitchen(dialog.id, rows, places, cast, board.panels.map((panel) => panel.id)),
      lines,
      cast,
    ),
  }
}

export function parkKitchenPending(
  dialog: Pick<Dialog, 'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan'> & { id?: string },
  board: FilmStoryboard,
): boolean {
  const places = stageCatalog(dialog)
  const cast = stageStoryCast(dialog, board)
  const saved = rowsForBoard(
    dialog.stageScenePlan,
    ruleScenePlan({ lines: planLinesFromBoard(dialog, board), places, cast }),
  )
  const next = withParkKitchen(dialog.id, saved, places, cast, board.panels.map((panel) => panel.id))
  return next !== saved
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

/** Die Bilderliste aus der Antwort, auch wenn sie nicht unter «bilder» steht. */
export function planBilderFromAnswer(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  if (!raw || typeof raw !== 'object') return []
  const obj = raw as Record<string, unknown>
  for (const key of ['bilder', 'images', 'panels', 'zeilen']) {
    if (Array.isArray(obj[key]) && obj[key].length) return obj[key]
  }
  const plan = obj.plan
  if (plan && typeof plan === 'object') {
    const nested = (plan as { bilder?: unknown }).bilder
    if (Array.isArray(nested) && nested.length) return nested
  }
  return []
}
