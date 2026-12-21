/**
 * Vorlesen mit der Stimme des Browsers: kostet nichts. Weil der Browser nur eine Stimme hat,
 * klingt zwischen zwei Sprechern ein kurzes «Ping», und der Name wird mitgesprochen.
 */

export type ReadItem = {
  /** Zum Hervorheben der Zeile, die gerade läuft. */
  lineId: string
  /** «Julien», «Erzähler», «Regie» … wird vor dem Satz gesprochen. */
  who: string
  text: string
}

let audio: AudioContext | null = null

function ping(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctx) return resolve()
      audio = audio ?? new Ctx()
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = 'sine'
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.0001, audio.currentTime)
      gain.gain.exponentialRampToValueAtTime(0.25, audio.currentTime + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.18)
      osc.connect(gain).connect(audio.destination)
      osc.start()
      osc.stop(audio.currentTime + 0.2)
      window.setTimeout(resolve, 320)
    } catch {
      resolve()
    }
  })
}

function speak(text: string, lang: string): Promise<void> {
  return new Promise((resolve) => {
    const utter = new SpeechSynthesisUtterance(text)
    utter.lang = lang
    const voice = window.speechSynthesis.getVoices().find((item) => item.lang.toLowerCase().startsWith(lang.slice(0, 2)))
    if (voice) utter.voice = voice
    utter.rate = 1
    utter.onend = () => resolve()
    utter.onerror = () => resolve()
    window.speechSynthesis.speak(utter)
  })
}

export function canReadAloud(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window
}

/** Startet das Vorlesen. Die Rückgabe stoppt es. */
export function readAloud(
  items: ReadItem[],
  lang: string,
  onLine: (lineId: string) => void,
  onEnd: () => void,
): () => void {
  let stopped = false
  const run = async () => {
    let last = ''
    for (const item of items) {
      if (stopped) return
      if (!item.text.trim()) continue
      if (last && item.who !== last) await ping()
      if (stopped) return
      onLine(item.lineId)
      await speak(`${item.who}: ${item.text}`, lang)
      last = item.who
    }
    if (!stopped) onEnd()
  }
  window.speechSynthesis.cancel()
  void run()
  return () => {
    stopped = true
    window.speechSynthesis.cancel()
    onEnd()
  }
}
