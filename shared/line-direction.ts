/** Kurze Regie für eine Zeile. Gefühl aus dem Satz, nicht ein Lehrbuch. */

export function lineSpeechDirection(line: {
  text?: string
  nativeText?: string
  cueSpeech?: string
  cueImage?: string
}): string {
  const cue = (line.cueSpeech || '').trim()
  if (cue) return cue.slice(0, 80)
  const blob = `${line.nativeText || ''} ${line.text || ''} ${line.cueImage || ''}`
  if (/erstaunt|überrascht|unglaublich/i.test(blob)) return 'erstaunt'
  if (/lach|haha|grins|kicher/i.test(blob)) return 'leise lachend'
  if (/traurig|weint/i.test(blob)) return 'leise, ein wenig traurig'
  if (/[?？]\s*$/.test((line.text || line.nativeText || '').trim())) return 'fragend'
  if (/!/.test(line.text || '')) return 'lebendig, nicht schreiend'
  return 'natürlich, wie im Alltag'
}
