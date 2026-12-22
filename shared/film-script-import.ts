/**
 * Drehbuch einfügen: ein fertiges Drehbuch wörtlich übernehmen, ohne KI.
 *
 * Erkannt wird:
 *   ## Szene 1 – Bushaltestelle, Morgen   → neue Szene
 *   Name: Text                            → Sprechzeile
 *   Leyla (Gedanke): Text                 → Gedanke
 *   Leyla (flüstert): Text                → Sprech-Regie «flüstert»
 *   Erzähler: Text                        → Erzähler
 *   Display: Text                         → Text auf dem Handy, der Erzähler liest ihn vor
 *   Mira und Leyla: Text                  → beide zusammen (Chor)
 *   [Bild 4] Was man sieht                → ab der nächsten Zeile ein neues Bild
 *   *Das Handy vibriert.*                 → stille Handlung
 *   # Titel                               → Titel
 *
 * Fett, kursiv, Aufzählungszeichen und Zeilennummern (1. 2. …) werden ignoriert,
 * damit auch ein aus dem Chat kopierter Text geht.
 */

import { applyNativeFirstDraftSections } from './film-dialog-native.js'
import { applyContinuityCues, deriveFilmInventory } from './film-inventory.js'
import type { DialogLine, DialogSection, FilmInventory } from './types.js'

export type ScriptIssue = {
  /** Zeilennummer im eingefügten Text, ab 1. */
  lineNo: number
  text: string
  why: string
}

export type ScriptParse = {
  title: string
  sections: DialogSection[]
  issues: ScriptIssue[]
  /** Zeilen ausserhalb einer Szene (Notizen, Gerüst). Sie werden nicht übernommen. */
  ignored: number
  stats: {
    scenes: number
    lines: number
    pictures: number
    narrator: number
    figures: string[]
  }
}

const NARRATOR_RE = /^(erzähler|erzaehler|erzählerin|narrator|off|sprecher aus dem off)$/i
const SCREEN_RE = /^(display|bildschirm|handy|sms|nachricht|chat|screen)$/i
const GROUP_RE = /^(alle|alle zusammen|alle drei|alle vier|beide|beide zusammen|zusammen|chor)$/i
const THOUGHT_RE = /^(gedanke|gedanken|denkt|in gedanken|thought)$/i
const SCENE_RE = /^szene\b\s*\d*\s*[–—:.-]?\s*(.*)$/i
const PICTURE_RE = /^\[\s*(bild[^\]]*)\]\s*(.*)$/i
const SPEECH_RE = /^([^:()[\]«»"]{1,40}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/
const RULE_RE = /^(-{3,}|\*{3,}|_{3,})$/

function defaultId(): string {
  return globalThis.crypto.randomUUID()
}

/** Fett, Aufzählung, Nummer weg. Merkt, ob die ganze Zeile kursiv war. */
function cleanRow(raw: string): { text: string; italic: boolean } {
  let text = raw.replace(/\u00a0/g, ' ').trim()
  text = text.replace(/^>\s*/, '')
  text = text.replace(/\*\*/g, '')
  text = text.replace(/^(?:[-•–]\s+|\d{1,3}[.)]\s+)/, '')
  const italic = /^\*[^*].*\*$/.test(text) || /^_[^_].*_$/.test(text)
  text = text.replace(/\*/g, '').trim()
  if (italic) text = text.replace(/^_|_$/g, '').trim()
  return { text, italic }
}

function cleanSpeaker(name: string): string {
  return name.replace(/\s+/g, ' ').trim()
}

/** «Mira und Leyla», «Mira, Jonas und Leyla» → wie viele Namen. 0 = keine Gruppe. */
function groupSize(name: string): number {
  if (GROUP_RE.test(name)) return 3
  const parts = name.split(/\s*(?:,|\bund\b|&|\+)\s*/i).filter(Boolean)
  return parts.length >= 2 ? parts.length : 0
}

function looksLikeName(name: string): boolean {
  if (!name || /[.!?]/.test(name)) return false
  if (name.split(/\s+/).length > 5) return false
  return /^\p{Lu}/u.test(name)
}

export function parseScript(input: string, makeId: () => string = defaultId): ScriptParse {
  const rows = input.split(/\r?\n/)
  const sections: DialogSection[] = []
  const issues: ScriptIssue[] = []
  let title = ''
  let ignored = 0
  let current: DialogSection | null = null
  let pendingPicture: { desc: string; lineNo: number } | null = null
  let pictures = 0

  const closeScene = () => {
    if (current && pendingPicture) {
      issues.push({
        lineNo: pendingPicture.lineNo,
        text: pendingPicture.desc,
        why: 'Bild-Marke ohne Zeile danach.',
      })
    }
    pendingPicture = null
    current = null
  }

  const push = (line: Omit<DialogLine, 'id'>) => {
    if (!current) return
    const next: DialogLine = { id: makeId(), ...line }
    if (pendingPicture) {
      next.newPicture = true
      if (pendingPicture.desc) next.cueImage = pendingPicture.desc
      pendingPicture = null
    }
    current.lines.push(next)
  }

  rows.forEach((raw, index) => {
    const lineNo = index + 1
    const trimmed = raw.trim()
    if (!trimmed) return
    if (RULE_RE.test(trimmed)) {
      closeScene()
      return
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed)
    if (heading) {
      const head = cleanRow(heading[2]).text
      const scene = SCENE_RE.exec(head)
      if (scene) {
        closeScene()
        current = { id: makeId(), title: scene[1].trim() || `Szene ${sections.length + 1}`, lines: [] }
        sections.push(current)
        return
      }
      if (heading[1].length === 1 && !title && !sections.length) title = head
      closeScene()
      return
    }

    const { text, italic } = cleanRow(trimmed)
    if (!text) return

    const sceneWithoutHash = /^szene\s+\d+\b/i.test(text) ? SCENE_RE.exec(text) : null
    if (sceneWithoutHash) {
      closeScene()
      current = {
        id: makeId(),
        title: sceneWithoutHash[1].trim() || `Szene ${sections.length + 1}`,
        lines: [],
      }
      sections.push(current)
      return
    }

    const picture = PICTURE_RE.exec(text)
    if (picture) {
      if (!current) {
        issues.push({ lineNo, text, why: 'Bild-Marke vor der ersten Szene.' })
        return
      }
      if (pendingPicture) {
        issues.push({ lineNo: pendingPicture.lineNo, text: pendingPicture.desc, why: 'Zwei Bild-Marken ohne Zeile dazwischen.' })
      }
      pendingPicture = { desc: picture[2].trim(), lineNo }
      pictures += 1
      return
    }

    if (!current) {
      ignored += 1
      return
    }

    const speech = italic ? null : SPEECH_RE.exec(text)
    if (speech && looksLikeName(cleanSpeaker(speech[1]))) {
      const name = cleanSpeaker(speech[1])
      const paren = (speech[2] || '').trim()
      const said = speech[3].trim()
      if (NARRATOR_RE.test(name)) {
        push({ kind: 'narrator', speaker: 'Erzähler', text: said, cueSpeech: paren || undefined })
        return
      }
      if (SCREEN_RE.test(name)) {
        push({
          kind: 'narrator',
          speaker: 'Erzähler',
          text: said,
          onScreen: true,
          cueSpeech: paren || 'liest den Text vom Handy vor',
        })
        return
      }
      const group = groupSize(name)
      const speaker = group === 2 ? 'Beide' : group > 2 ? 'Alle zusammen' : name
      if (THOUGHT_RE.test(paren)) {
        push({ kind: 'speech', speaker, text: said, thought: true, cueSpeech: 'in Gedanken' })
        return
      }
      push({ kind: 'speech', speaker, text: said, cueSpeech: paren || undefined })
      return
    }

    const stage = italic ? text : /^\((.+)\)$/.exec(text)?.[1]
    if (stage) {
      push({ kind: 'action', speaker: 'Handlung', text: stage.trim() })
      return
    }

    issues.push({ lineNo, text, why: 'Nicht erkannt. So schreiben: «Name: Text».' })
  })
  closeScene()

  const kept = sections.filter((s) => s.lines.length > 0)
  for (const s of sections) {
    if (!s.lines.length) issues.push({ lineNo: 0, text: s.title, why: 'Szene ohne Zeilen.' })
  }

  const figures: string[] = []
  let narrator = 0
  let lines = 0
  for (const s of kept) {
    for (const l of s.lines) {
      lines += 1
      if (l.kind === 'narrator') narrator += 1
      if (l.kind === 'speech' && l.speaker !== 'Beide' && l.speaker !== 'Alle zusammen') {
        if (!figures.some((f) => f.toLowerCase() === l.speaker.toLowerCase())) figures.push(l.speaker)
      }
    }
  }

  return {
    title,
    sections: kept,
    issues,
    ignored,
    stats: { scenes: kept.length, lines, pictures, narrator, figures },
  }
}

/** Wie nach dem KI-Entwurf: Inventar, gleiche Dinge merken, Muttersprache zuerst. */
export function scriptToDialogParts(sections: DialogSection[]): {
  sections: DialogSection[]
  filmInventory: FilmInventory
} {
  const filmInventory = deriveFilmInventory({ sections, filmInventory: null })
  const withContinuity = applyContinuityCues(sections, filmInventory)
  return { sections: applyNativeFirstDraftSections(withContinuity), filmInventory }
}
