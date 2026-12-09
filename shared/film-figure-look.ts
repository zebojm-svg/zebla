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

const CLOTHES =
  /pulli|kapuze|hemd|pullunder|hose|jeans|jacke|mantel|kleid|rock|shirt|weste|bluse|anzug|schuh/i

/** Längere Farbwörter zuerst, damit «hellblau» nicht zu «blau» wird. */
const COLOR_WORDS: Array<{ re: RegExp; hex: string }> = [
  { re: /olivgr[uü]n/i, hex: '#6a8f3a' },
  { re: /hellblau/i, hex: '#7eb6d6' },
  { re: /dunkelblau/i, hex: '#1e4b8a' },
  { re: /hellgr[uü]n/i, hex: '#7dae45' },
  { re: /dunkelgr[uü]n/i, hex: '#2f6b3a' },
  { re: /gr[uü]n/i, hex: '#3d8c40' },
  { re: /blau/i, hex: '#3b6ea5' },
  { re: /orange/i, hex: '#d06a1f' },
  { re: /gelb/i, hex: '#d4a017' },
  { re: /braun/i, hex: '#8a5a32' },
  { re: /schwarz/i, hex: '#2a2a2a' },
  { re: /wei[sß]/i, hex: '#f4f4f4' },
  { re: /grau/i, hex: '#8a8a8a' },
  { re: /rosa/i, hex: '#d48aa0' },
  { re: /lila/i, hex: '#7a5ea7' },
  { re: /rot/i, hex: '#b33a3a' },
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

/** Erste Kleidungsfarbe. Haar und Bart zählen nicht. */
export function mainWearColor(text: string): string | undefined {
  const parts = text.split(/[,;]/)
  for (const part of parts) {
    if (!CLOTHES.test(part)) continue
    for (const color of COLOR_WORDS) {
      if (color.re.test(part)) return color.hex
    }
  }
  return undefined
}

export function wearColorsFor(
  dialog: { id: string; stageLooks?: StageLook[] | null },
  names: string[],
): Array<{ name: string; color: string }> {
  const out: Array<{ name: string; color: string }> = []
  for (const name of names) {
    const color = mainWearColor(appearanceText(dialog, name))
    if (color) out.push({ name, color })
  }
  return out
}
