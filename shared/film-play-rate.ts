/** Mit welchem Tempo der Film die Aufnahmen abspielt, wenn die Person nichts wählt. */
export function defaultFilmPlayRate(
  lines: Array<{ audioUrl?: string; audioVoice?: { engine?: string; slow?: boolean } }>,
): number {
  const spoken = lines.filter((line) => line.audioUrl)
  if (!spoken.length) return 0.85
  // Ältere ElevenLabs-Aufnahmen sprechen in normalem Tempo: im Film 0.70. Google und neue ElevenLabs: 0.85.
  const eleven = spoken.filter((line) => line.audioVoice?.engine === 'elevenlabs' && !line.audioVoice.slow).length
  return eleven * 2 >= spoken.length ? 0.7 : 0.85
}

/**
 * Text für die Google-Stimmen: «l' examen» liest die Stimme sonst als «l apostrophe examen».
 * Wort für Wort trennt französische Wörter am Apostroph; gesprochen gehören sie zusammen.
 */
export function joinElisions(text: string): string {
  return text.replace(/(\p{L}['’])\s+(?=\p{L})/gu, '$1')
}
