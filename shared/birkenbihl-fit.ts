import type { BirkenbihlWord } from './types.js'

const letters = (value: string) => value.toLocaleLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/**
 * Passt das Wort für Wort zur Zeile? Die Wörter (Feld text) müssen aus der Zeile in der Zielsprache stammen.
 * Manchmal nimmt die KI stattdessen den Untertitel (z. B. Englisch) als Vorlage: dann stimmt fast nichts.
 */
export function birkenbihlFitsLine(words: BirkenbihlWord[] | undefined, lineText: string | undefined): boolean {
  const line = letters(lineText ?? '')
  const list = (words ?? []).map((w) => letters(w.text ?? '')).filter(Boolean)
  if (!line || list.length === 0) return false
  const found = list.filter((w) => line.includes(w)).length
  return found / list.length >= 0.6
}
