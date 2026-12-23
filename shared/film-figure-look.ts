/**
 * Aussehen einer Figur, gespeichert an der Geschichte.
 * Die Hauptfarbe der Kleidung färbt die Puppe auf der Bühne.
 */
import { sameFigureName } from './film-figure-sheet.js'

export type StageLook = { name: string; appearance: string }

/** Park-Geschichte. Nur diese eine, und nur solange das Feld noch leer ist. */
export const PARK_DIALOG_ID = 'wCV13vbBCiQLjaEHTeki'

export const STORY_LOOK_SEEDS: Record<string, StageLook[]> = {
  [PARK_DIALOG_ID]: [
    {
      name: 'Ramo',
      appearance:
        'Mann aus Afghanistan, ca. 30, kurze schwarze Locken, kurzer gepflegter Bart, schlank, olivgrüner Kapuzenpulli, helle Stoffhose, Turnschuhe',
    },
    {
      name: 'Schöme',
      appearance:
        'Mann, ca. 40, kurze hellbraune Haare, Brille, glattrasiert, hellblaues Hemd mit dunkelblauem Pullunder, dunkle Jeans, braune Lederschuhe',
    },
  ],
}

/** Anteil der Kleidungsfarbe auf dem Körper. Der Kopf bleibt. */
export const WEAR_TINT_ALPHA = 0.58
export const WEAR_TINT_TOP = 0.34

const TOP =
  /pullover|pullunder|pulli|kapuze|hemd|shirt|jacke|mantel|weste|bluse|kleid|rock/i
const CLOTHES =
  /pullover|pullunder|pulli|kapuze|hemd|shirt|jacke|mantel|weste|bluse|kleid|rock|hose|jeans|anzug|schuh/i

/** Längere Farbwörter zuerst, damit «hellblau» nicht zu «blau» wird. */
const COLOR_WORDS: Array<{ re: RegExp; hex: string; en: string }> = [
  { re: /olivgr[uü]n/i, hex: '#6a8f3a', en: 'olive-green' },
  { re: /hellblau/i, hex: '#7eb6d6', en: 'light-blue' },
  { re: /dunkelblau/i, hex: '#1e4b8a', en: 'dark-blue' },
  { re: /hellgr[uü]n/i, hex: '#7dae45', en: 'light-green' },
  { re: /dunkelgr[uü]n/i, hex: '#2f6b3a', en: 'dark-green' },
  { re: /gr[uü]n/i, hex: '#3d8c40', en: 'green' },
  { re: /blau/i, hex: '#3b6ea5', en: 'blue' },
  { re: /orange/i, hex: '#d06a1f', en: 'orange' },
  { re: /gelb/i, hex: '#d4a017', en: 'yellow' },
  { re: /braun/i, hex: '#8a5a32', en: 'brown' },
  { re: /schwarz/i, hex: '#2a2a2a', en: 'black' },
  { re: /wei[sß]/i, hex: '#f4f4f4', en: 'white' },
  { re: /grau/i, hex: '#8a8a8a', en: 'grey' },
  { re: /rosa/i, hex: '#d48aa0', en: 'pink' },
  { re: /lila/i, hex: '#7a5ea7', en: 'purple' },
  { re: /rot/i, hex: '#b33a3a', en: 'red' },
]

export function storedLook(
  looks: StageLook[] | null | undefined,
  name: string,
): StageLook | undefined {
  return (looks ?? []).find((item) => sameFigureName(item.name, name))
}

/** Gespeicherter Text gewinnt, auch wenn er leer ist. Sonst der eingetragene Satz dieser Geschichte. */
export function appearanceText(
  dialog: { id: string; stageLooks?: StageLook[] | null },
  name: string,
): string {
  const stored = storedLook(dialog.stageLooks, name)
  if (stored) return stored.appearance.replace(/\s+/g, ' ').trim()
  const seed = (STORY_LOOK_SEEDS[dialog.id] ?? []).find((item) => sameFigureName(item.name, name))
  return seed?.appearance.replace(/\s+/g, ' ').trim() ?? ''
}

function colorIn(part: string): string | undefined {
  for (const color of COLOR_WORDS) {
    if (color.re.test(part)) return color.hex
  }
  return undefined
}

/** Farbe vom Oberteil. Hose nur, wenn kein Pullover, keine Jacke, kein Hemd. Haar und Bart zählen nicht. */
export function mainWearColor(text: string): string | undefined {
  const parts = text.split(/[,;]/)
  let top: string | undefined
  let rest: string | undefined
  for (const part of parts) {
    if (!CLOTHES.test(part)) continue
    const hex = colorIn(part)
    if (!hex) continue
    if (TOP.test(part)) {
      if (!top) top = hex
    } else if (!rest) {
      rest = hex
    }
  }
  return top || rest
}

/** Englischer Farbname zur Puppe, für den Satz an die Bild-KI. */
export function wearColorName(hex: string | undefined): string {
  const key = hex?.trim().toLowerCase() ?? ''
  return COLOR_WORDS.find((color) => color.hex === key)?.en ?? ''
}

export type LookFields = {
  name?: string
  age?: string
  sex?: string
  hair?: string
  skin?: string
  mark?: string
  top?: string
  bottom?: string
  shoes?: string
  animal?: string
  fur?: string
  size?: string
  appearance?: string
}

function lookBit(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

/** Ein Satz aus den Feldern. Ein Tier bleibt ein Tier. Ein dünner Satz bleibt, wenn die Felder fehlen. */
export function appearanceFromLookFields(row: LookFields): string {
  const animal = lookBit(row.animal)
  if (animal) {
    return [animal, lookBit(row.fur), lookBit(row.size)].filter(Boolean).join(', ').slice(0, 400)
  }
  const parts = [row.age, row.sex, row.hair, row.skin, row.mark, row.top, row.bottom, row.shoes]
    .map((part) => lookBit(part))
    .filter(Boolean)
  if (parts.length >= 3) return parts.join(', ').slice(0, 400)
  return lookBit(row.appearance).slice(0, 400)
}

export function wearColorsFor(
  dialog: { id: string; stageLooks?: StageLook[] | null; stageFigureCards?: Array<{ name: string; clothing?: string }> | null },
  names: string[],
): Array<{ name: string; color: string }> {
  const out: Array<{ name: string; color: string }> = []
  for (const name of names) {
    // Die Kleidung dieser Geschichte gilt vor den Kleidern im Aussehen.
    const clothing = (dialog.stageFigureCards ?? []).find((card) => sameFigureName(card.name, name))?.clothing?.trim() ?? ''
    const color = (clothing ? mainWearColor(clothing) : '') || mainWearColor(appearanceText(dialog, name))
    if (color) out.push({ name, color })
  }
  return out
}
