/**
 * Töne fürs Üben, im Browser erzeugt (keine Dateien). Der Erfolgston ist immer derselbe kurze
 * Zweiklang nach oben mit hellem Glanz: Man erkennt ihn sofort wieder.
 */
let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function note(ac: AudioContext, freq: number, at: number, length: number, volume: number, type: OscillatorType = 'triangle') {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
  osc.connect(gain).connect(ac.destination)
  osc.start(at)
  osc.stop(at + length + 0.02)
}

/** Richtig: «ding-DING» (A5 → E6) mit leiser Oktave darüber. */
export function playRight() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  note(ac, 880, t, 0.18, 0.22)
  note(ac, 1318.5, t + 0.085, 0.32, 0.26)
  note(ac, 2637, t + 0.085, 0.22, 0.05, 'sine')
}

/** Falsch: weich und tief, nicht strafend. */
export function playWrong() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(260, t)
  osc.frequency.exponentialRampToValueAtTime(170, t + 0.22)
  gain.gain.setValueAtTime(0.0001, t)
  gain.gain.exponentialRampToValueAtTime(0.18, t + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.26)
  osc.connect(gain).connect(ac.destination)
  osc.start(t)
  osc.stop(t + 0.3)
}

/** Serie: Erfolgston plus ein dritter Ton. */
export function playCombo() {
  const ac = audio()
  if (!ac) return
  playRight()
  note(ac, 1760, ac.currentTime + 0.2, 0.3, 0.2)
}

/** Runde fertig: kleine Fanfare. */
export function playFanfare() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(ac, f, t + i * 0.11, i === 3 ? 0.6 : 0.2, 0.2))
  note(ac, 1318.5, t + 0.33, 0.5, 0.08, 'sine')
}

/** Erfolg freigeschaltet: Glitzern. */
export function playAchievement() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  ;[1318.5, 1567.98, 1975.53, 2637].forEach((f, i) => note(ac, f, t + i * 0.06, 0.35, 0.12, 'sine'))
}

/** Münzen ausgeben. */
export function playCoin() {
  const ac = audio()
  if (!ac) return
  const t = ac.currentTime
  note(ac, 987.77, t, 0.08, 0.15, 'square')
  note(ac, 1318.5, t + 0.07, 0.25, 0.12, 'square')
}
