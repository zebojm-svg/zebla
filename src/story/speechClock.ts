/**
 * Uhr der Zeile, die gerade gesprochen wird. Der Karaoke-Balken liest sie Bild für Bild,
 * ohne dass die ganze Seite neu gezeichnet werden muss.
 */
export type SpeechClock = {
  lineId: string
  /** Zeit in der Aufnahme, in Sekunden (auch bei Tempo 0.85×). */
  now: () => number
  /** Länge der Aufnahme in Sekunden, 0 solange unbekannt. */
  duration: () => number
  /** Gespeicherte Startzeit je Wort, wenn vorhanden. */
  starts?: number[]
}

let clock: SpeechClock | null = null

export function setSpeechClock(next: SpeechClock): void {
  clock = next
}

export function clearSpeechClock(lineId: string): void {
  if (clock?.lineId === lineId) clock = null
}

export function speechClock(): SpeechClock | null {
  return clock
}
