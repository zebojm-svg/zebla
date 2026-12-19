/**
 * Gedanken: Flag, leise Stimme, Blase über dem Kopf. Kein Browser-Piepsen.
 */
import type { StagePersonBox } from './film-storyboard.js'
import { inferDialogLineKind, type DialogLine } from './types.js'

export const THOUGHT_PAD_ID = 'thought'
export const THOUGHT_MAX_CHARS = 90

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function compact(value: string): string {
  return value.replace(/\s+/g, ' ').trim()
}

/** Prompt sagt, dass diese Person den Satz nur denkt. */
export function promptMarksThought(prompt: string, speaker: string, text: string): boolean {
  const p = compact(prompt)
  const name = compact(speaker)
  const said = compact(text)
  if (!p || !name || !said) return false
  const needle = escapeRegExp(said.slice(0, 48))
  if (!needle) return false
  const re = new RegExp(
    `${escapeRegExp(name)}\\s+(?:denkt|dachte|sagt sich|überlegt|ueberlegt)(?:\\s+sich)?(?:\\s*,)?\\s*[:\\-–—]?\\s*[«»„“”"']?\\s*${needle}`,
    'i',
  )
  return re.test(p)
}

export function cueMarksThought(line: Pick<DialogLine, 'cueSpeech' | 'nativeText' | 'text'>): boolean {
  const blob = `${line.cueSpeech || ''} ${line.nativeText || ''} ${line.text || ''}`
  return /(in gedanken|sagt sich|ohne es auszusprechen|denkt:|denkt «|gedacht)/i.test(blob)
}

export function lineIsThought(
  line: Pick<DialogLine, 'thought' | 'kind' | 'speaker' | 'text' | 'cueImage' | 'cueSpeech' | 'nativeText'>,
): boolean {
  if (line.thought === true) return inferDialogLineKind(line) === 'speech'
  return false
}

export function thoughtWarum(warum?: string): boolean {
  return /denkt (diesen satz )?nur|nur (in )?gedanken|sagt sich|ohne es auszusprechen/i.test(warum || '')
}

/** Statt der normalen Regie: [softly] oder [whispers]. */
export function elevenThoughtTags(direction?: string): string {
  if (/flüster|fluester|wispert|tuschel/i.test(direction || '')) return '[whispers]'
  return '[softly]'
}

export function thoughtSpeechDirection(line: Pick<DialogLine, 'cueSpeech'>): string {
  const cue = (line.cueSpeech || '').trim()
  if (/flüster|fluester|wispert|tuschel/i.test(cue)) return 'flüstert, nur in Gedanken'
  return 'leise, wie ein Gedanke'
}

export function thoughtBubbleText(text: string): string {
  const t = compact(text)
  if (!t) return '…'
  if (t.length <= THOUGHT_MAX_CHARS) return t
  // Zu lang: am Wortende kürzen, damit man den Anfang des Gedankens liest.
  const cut = t.slice(0, THOUGHT_MAX_CHARS - 1)
  const space = cut.lastIndexOf(' ')
  return `${(space > 20 ? cut.slice(0, space) : cut).replace(/[\s,;:.!?]+$/, '')} …`
}

/** Breite und Höhe der Blase nach Textlänge, mehrere Zeilen erlaubt. */
function bubbleSize(shown: string, minW: number, maxW: number): { w: number; h: number } {
  if (shown === '…') return { w: minW, h: 0.12 }
  const w = clamp(minW + shown.length * 0.0035, minW, maxW)
  const perLine = Math.max(10, Math.round(w * 70))
  const lines = Math.max(1, Math.ceil(shown.length / perLine))
  return { w, h: clamp(0.07 + lines * 0.055, 0.12, 0.3) }
}

export type ThoughtStem = { x: number; y: number; r: number }
export type ThoughtBubbleLayout = {
  x: number
  y: number
  w: number
  h: number
  stems: ThoughtStem[]
  text: string
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

function inView(head: StagePersonBox, view: StagePersonBox): StagePersonBox {
  const w = view.w || 1
  const h = view.h || 1
  return {
    x: (head.x - view.x) / w,
    y: (head.y - view.y) / h,
    w: head.w / w,
    h: head.h / h,
  }
}

/**
 * Blase über dem Kopf, im Bild. Liegt der Kopf oben, rutscht sie zur Seite.
 * view = sichtbarer Ausschnitt im Grundbild (0–1), sonst das ganze Bild.
 */
export function thoughtBubbleLayout(
  head: StagePersonBox,
  text: string,
  view?: StagePersonBox,
): ThoughtBubbleLayout {
  const shown = thoughtBubbleText(text)
  const box = view ? inView(head, view) : head
  const { w, h } = bubbleSize(shown, 0.22, 0.42)
  const headTop = box.y
  const headMidX = box.x + box.w / 2
  let x = headMidX - w / 2
  let y = headTop - h - 0.06
  if (y < 0.02) {
    y = 0.02
    x = headMidX + box.w * 0.35
  }
  x = clamp(x, 0.02, 1 - w - 0.02)
  y = clamp(y, 0.02, 1 - h - 0.02)
  const startX = clamp(headMidX, 0.04, 0.96)
  const startY = clamp(box.y + box.h * 0.08, 0.04, 0.96)
  const endX = x + w * 0.28
  const endY = y + h
  const stems: ThoughtStem[] = [
    { x: startX, y: startY, r: 0.012 },
    { x: startX + (endX - startX) * 0.4, y: startY + (endY - startY) * 0.45, r: 0.018 },
    { x: startX + (endX - startX) * 0.75, y: startY + (endY - startY) * 0.8, r: 0.026 },
  ]
  return { x, y, w, h, stems, text: shown }
}

/** Mimik-Nahaufnahme: der Kopf füllt das Bild, Blase oben. */
export function thoughtBubbleOnFace(text: string): ThoughtBubbleLayout {
  const shown = thoughtBubbleText(text)
  const { w, h } = bubbleSize(shown, 0.3, 0.5)
  return {
    x: clamp(0.48, 0.02, 1 - w - 0.02),
    y: 0.04,
    w,
    h,
    stems: [
      { x: 0.42, y: 0.38, r: 0.016 },
      { x: 0.5, y: 0.3, r: 0.022 },
      { x: 0.58, y: 0.24, r: 0.03 },
    ],
    text: shown,
  }
}
