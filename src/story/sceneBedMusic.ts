/** Leise persische Figur (Santur-artig), Foley und Dialogstimme in der Szenen-Vorschau. */

import {
  SCENE_FOLEY_GAIN,
  SCENE_PAD_GAIN,
  SCENE_VOICE_GAIN,
  foleyDurationMs,
  roomKindFromPlace,
  type FoleyKind,
} from '../../shared/film-scene-foley'

/** D-Schur, angenähert — keine westliche C-Dur-Drohne. */
const DRONE = [
  { freq: 146.83, gain: 0.18 },
  { freq: 220.0, gain: 0.1 },
]
const PHRASE = [293.66, 349.23, 392.0, 466.16, 392.0, 349.23, 311.13, 293.66]

function audioContextCtor(): (new () => AudioContext) | null {
  const w = window as typeof window & { webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

export type SceneBedMusic = {
  prepare: () => Promise<boolean>
  loadBed: (data: ArrayBuffer) => Promise<boolean>
  start: (opts?: { crackle?: boolean; city?: boolean }) => Promise<void>
  playFoley: (kinds: FoleyKind[]) => number
  playRoom: (ms: number, place?: string) => number
  setMusic: (on: boolean) => void
  duck: (under: boolean) => void
  decodeVoice: (data: ArrayBuffer) => Promise<AudioBuffer>
  playVoice: (buffer: AudioBuffer, rate?: number) => Promise<void>
  stopVoice: () => void
  pauseBed: () => void
  pause: () => void
  stop: () => void
  dispose: () => void
}

export function createSceneBedMusic(): SceneBedMusic {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let foleyBus: GainNode | null = null
  let musicOn = true
  let padOn = false
  let audible = false
  const padNodes: OscillatorNode[] = []
  const cityNodes: AudioNode[] = []
  const foleyNodes: AudioNode[] = []
  let crackleTimer: number | null = null
  let musicTimer: number | null = null
  let wantCrackle = false
  let wantCity = false
  let cityOn = false
  let voiceGen = 0
  let voiceSrc: AudioBufferSourceNode | null = null
  let keepAlive: OscillatorNode | null = null
  let loopBuf: AudioBuffer | null = null
  let loopSrc: AudioBufferSourceNode | null = null

  function ensure(): boolean {
    if (ctx && ctx.state !== 'closed') return true
    const Ctor = audioContextCtor()
    if (!Ctor) return false
    try {
      ctx = new Ctor()
    } catch {
      ctx = null
      return false
    }
    master = ctx.createGain()
    master.gain.value = 0
    master.connect(ctx.destination)
    foleyBus = ctx.createGain()
    foleyBus.gain.value = 0
    foleyBus.connect(ctx.destination)
    keepAlive = ctx.createOscillator()
    keepAlive.frequency.value = 20
    const keepGain = ctx.createGain()
    keepGain.gain.value = 0.0004
    keepAlive.connect(keepGain)
    keepGain.connect(ctx.destination)
    try {
      keepAlive.start()
    } catch {
      keepAlive = null
    }
    return true
  }

  function clearCrackleTimer() {
    if (crackleTimer != null) {
      window.clearTimeout(crackleTimer)
      crackleTimer = null
    }
  }

  function clearMusicTimer() {
    if (musicTimer != null) {
      window.clearTimeout(musicTimer)
      musicTimer = null
    }
  }

  function noiseBuffer(seconds: number): AudioBuffer | null {
    if (!ctx) return null
    const n = Math.max(1, Math.floor(ctx.sampleRate * seconds))
    const buf = ctx.createBuffer(1, n, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1
    return buf
  }

  function playCrackle() {
    if (!ctx || !foleyBus || !audible || !wantCrackle) return
    const dur = 0.018 + Math.random() * 0.02
    const buf = noiseBuffer(dur)
    if (!buf) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 2200 + Math.random() * 900
    bp.Q.value = 3.2
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1100
    const g = ctx.createGain()
    const now = ctx.currentTime
    const peak = 0.55 + Math.random() * 0.2
    g.gain.setValueAtTime(0.0001, now)
    g.gain.linearRampToValueAtTime(peak, now + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur)
    src.connect(hp)
    hp.connect(bp)
    bp.connect(g)
    g.connect(foleyBus)
    src.start(now)
    src.stop(now + dur + 0.02)
    foleyNodes.push(src, hp, bp, g)
    src.onended = () => {
      for (const n of [src, hp, bp, g]) {
        const i = foleyNodes.indexOf(n)
        if (i >= 0) foleyNodes.splice(i, 1)
      }
    }
  }

  function scheduleCrackle() {
    if (!audible || !wantCrackle) return
    playCrackle()
    crackleTimer = window.setTimeout(scheduleCrackle, 8000 + Math.random() * 10000)
  }

  function spawnCity() {
    if (!ctx || !foleyBus || cityOn || !wantCity) return
    const buf = noiseBuffer(2)
    if (!buf) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 240
    const g = ctx.createGain()
    g.gain.value = 0.55
    src.connect(lp)
    lp.connect(g)
    g.connect(foleyBus)
    src.start()
    cityNodes.push(src, lp, g)
    cityOn = true
  }

  function stopCity() {
    for (const n of cityNodes) {
      try {
        if ('stop' in n && typeof (n as AudioBufferSourceNode).stop === 'function') {
          ;(n as AudioBufferSourceNode).stop()
        }
      } catch {
        /* already stopped */
      }
    }
    cityNodes.length = 0
    cityOn = false
  }

  function stopList(list: OscillatorNode[], when?: number) {
    const t = when ?? ctx?.currentTime ?? 0
    for (const n of list) {
      try {
        n.stop(t)
      } catch {
        /* already stopped */
      }
    }
    list.length = 0
  }

  function pluck(freq: number, when: number, amp: number) {
    if (!ctx || !master || !audible) return
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.value = freq
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, when)
    g.gain.exponentialRampToValueAtTime(Math.max(0.002, amp), when + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, when + 1.4)
    osc.connect(g)
    g.connect(master)
    osc.start(when)
    osc.stop(when + 1.45)
    padNodes.push(osc)
    osc.onended = () => {
      const i = padNodes.indexOf(osc)
      if (i >= 0) padNodes.splice(i, 1)
    }

    const harm = ctx.createOscillator()
    harm.type = 'sine'
    harm.frequency.value = freq * 2.002
    const hg = ctx.createGain()
    hg.gain.setValueAtTime(0.0001, when)
    hg.gain.exponentialRampToValueAtTime(amp * 0.2, when + 0.01)
    hg.gain.exponentialRampToValueAtTime(0.0001, when + 0.55)
    harm.connect(hg)
    hg.connect(master)
    harm.start(when)
    harm.stop(when + 0.6)
    padNodes.push(harm)
    harm.onended = () => {
      const i = padNodes.indexOf(harm)
      if (i >= 0) padNodes.splice(i, 1)
    }
  }

  function schedulePhrase() {
    if (!ctx || !audible) return
    const t0 = ctx.currentTime + 0.04
    PHRASE.forEach((freq, i) => pluck(freq, t0 + i * 0.68, 0.55))
    musicTimer = window.setTimeout(schedulePhrase, 7200 + Math.random() * 2200)
  }

  function stopLoop() {
    if (loopSrc) {
      try {
        loopSrc.stop()
      } catch {
        /* already stopped */
      }
      loopSrc = null
    }
  }

  function spawnLoop() {
    if (!ctx || !master || padOn || !loopBuf) return
    const src = ctx.createBufferSource()
    src.buffer = loopBuf
    src.loop = true
    src.connect(master)
    src.start()
    loopSrc = src
    padOn = true
  }

  function spawnPad() {
    if (!ctx || !master || padOn) return
    if (loopBuf) {
      spawnLoop()
      return
    }
    for (const voice of DRONE) {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = voice.freq
      const g = ctx.createGain()
      g.gain.value = voice.gain
      osc.connect(g)
      g.connect(master)
      osc.start()
      padNodes.push(osc)
    }
    padOn = true
  }

  function fadeGain(node: GainNode | null, value: number, seconds: number) {
    if (!ctx || !node) return
    const now = ctx.currentTime
    node.gain.cancelScheduledValues(now)
    node.gain.setValueAtTime(Math.max(0.0001, node.gain.value), now)
    if (value <= 0) node.gain.exponentialRampToValueAtTime(0.0001, now + seconds)
    else node.gain.linearRampToValueAtTime(value, now + seconds)
  }

  async function prepare(): Promise<boolean> {
    if (!ensure() || !ctx) return false
    try {
      await ctx.resume()
    } catch {
      return false
    }
    return ctx.state !== 'closed'
  }

  async function loadBed(data: ArrayBuffer): Promise<boolean> {
    if (!(await prepare()) || !ctx) return false
    try {
      loopBuf = await ctx.decodeAudioData(data.slice(0))
      return Boolean(loopBuf && loopBuf.duration > 0.4)
    } catch {
      loopBuf = null
      return false
    }
  }

  function trackFoley(...nodes: AudioNode[]) {
    foleyNodes.push(...nodes)
  }

  function playNoiseBurst(opts: {
    duration: number
    when: number
    peak: number
    lowpass?: number
    bandpass?: number
    q?: number
    into?: AudioNode
  }) {
    const dest = opts.into ?? foleyBus
    if (!ctx || !dest) return
    const buf = noiseBuffer(opts.duration)
    if (!buf) return
    const src = ctx.createBufferSource()
    src.buffer = buf
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.0001, opts.when)
    g.gain.linearRampToValueAtTime(opts.peak, opts.when + Math.min(0.04, opts.duration / 6))
    g.gain.exponentialRampToValueAtTime(0.0001, opts.when + opts.duration)
    let node: AudioNode = src
    if (opts.lowpass) {
      const lp = ctx.createBiquadFilter()
      lp.type = 'lowpass'
      lp.frequency.value = opts.lowpass
      node.connect(lp)
      node = lp
      trackFoley(lp)
    }
    if (opts.bandpass) {
      const bp = ctx.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = opts.bandpass
      bp.Q.value = opts.q ?? 1.2
      node.connect(bp)
      node = bp
      trackFoley(bp)
    }
    node.connect(g)
    g.connect(dest)
    src.start(opts.when)
    src.stop(opts.when + opts.duration + 0.02)
    trackFoley(src, g)
  }

  function playOneFoley(kind: FoleyKind, when: number): number {
    if (!ctx || !foleyBus) return 0
    if (kind === 'knock') {
      for (let i = 0; i < 3; i++) {
        const t = when + i * 0.22
        playNoiseBurst({ duration: 0.05, when: t, peak: 0.9, lowpass: 420 })
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.value = 90
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(0.45, t + 0.008)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
        osc.connect(g)
        g.connect(foleyBus)
        osc.start(t)
        osc.stop(t + 0.14)
        trackFoley(osc, g)
      }
      return 1.1
    }
    if (kind === 'whistle') {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(1680, when)
      osc.frequency.linearRampToValueAtTime(2280, when + 1.7)
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 6
      const lfoG = ctx.createGain()
      lfoG.gain.value = 18
      lfo.connect(lfoG)
      lfoG.connect(osc.frequency)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, when)
      g.gain.linearRampToValueAtTime(0.22, when + 0.12)
      g.gain.setValueAtTime(0.2, when + 1.4)
      g.gain.exponentialRampToValueAtTime(0.0001, when + 1.95)
      osc.connect(g)
      g.connect(foleyBus)
      osc.start(when)
      lfo.start(when)
      osc.stop(when + 2)
      lfo.stop(when + 2)
      trackFoley(osc, lfo, lfoG, g)
      return 2
    }
    if (kind === 'fill') {
      playNoiseBurst({ duration: 1.9, when, peak: 0.28, lowpass: 780, bandpass: 520, q: 0.7 })
      return 2
    }
    if (kind === 'pour') {
      playNoiseBurst({ duration: 1.8, when, peak: 0.32, bandpass: 1400, q: 0.9 })
      playNoiseBurst({ duration: 1.6, when: when + 0.12, peak: 0.18, lowpass: 2400 })
      return 2
    }
    if (kind === 'steps') {
      for (let i = 0; i < 4; i++) {
        playNoiseBurst({ duration: 0.08, when: when + i * 0.32, peak: 0.55, lowpass: 220 })
      }
      return 1.4
    }
    if (kind === 'doorOpen') {
      playNoiseBurst({ duration: 0.55, when, peak: 0.35, bandpass: 400, q: 0.6 })
      return 0.7
    }
    if (kind === 'doorClose') {
      playNoiseBurst({ duration: 0.12, when: when + 0.35, peak: 0.8, lowpass: 180 })
      return 0.6
    }
    if (kind === 'birds' || kind === 'children') {
      for (let i = 0; i < 4; i++) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.value = kind === 'birds' ? 2200 + i * 280 : 640 + i * 90
        const g = ctx.createGain()
        const t = when + i * 0.28
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(kind === 'children' ? 0.08 : 0.12, t + 0.04)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
        osc.connect(g)
        g.connect(foleyBus)
        osc.start(t)
        osc.stop(t + 0.24)
        trackFoley(osc, g)
      }
      return 1.4
    }
    if (kind === 'wind' || kind === 'rain' || kind === 'water') {
      playNoiseBurst({
        duration: 1.8,
        when,
        peak: 0.22,
        lowpass: kind === 'wind' ? 500 : 2400,
        bandpass: kind === 'water' ? 700 : undefined,
        q: 0.6,
      })
      return 1.8
    }
    if (kind === 'ducks' || kind === 'dog' || kind === 'cat' || kind === 'laugh') {
      const osc = ctx.createOscillator()
      osc.type = kind === 'laugh' ? 'triangle' : 'sine'
      const startHz = kind === 'dog' ? 180 : kind === 'cat' ? 700 : kind === 'ducks' ? 420 : 260
      osc.frequency.setValueAtTime(startHz, when)
      osc.frequency.linearRampToValueAtTime(startHz * (kind === 'cat' ? 1.8 : 0.7), when + 0.25)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, when)
      g.gain.linearRampToValueAtTime(0.2, when + 0.04)
      g.gain.exponentialRampToValueAtTime(0.0001, when + 0.35)
      osc.connect(g)
      g.connect(foleyBus)
      osc.start(when)
      osc.stop(when + 0.4)
      trackFoley(osc, g)
      return 0.5
    }
    if (kind === 'phone' || kind === 'shopBell') {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = kind === 'phone' ? 440 : 880
      const g = ctx.createGain()
      g.gain.setValueAtTime(0.0001, when)
      g.gain.linearRampToValueAtTime(0.2, when + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, when + (kind === 'phone' ? 1.2 : 0.8))
      osc.connect(g)
      g.connect(foleyBus)
      osc.start(when)
      osc.stop(when + 1.3)
      trackFoley(osc, g)
      return kind === 'phone' ? 1.3 : 0.9
    }
    if (kind === 'keys' || kind === 'dishes') {
      for (let i = 0; i < 5; i++) {
        playNoiseBurst({
          duration: 0.04,
          when: when + i * 0.09,
          peak: 0.4,
          bandpass: kind === 'keys' ? 3200 : 1800,
          q: 3,
        })
      }
      return 0.6
    }
    if (kind === 'car') {
      playNoiseBurst({ duration: 1.6, when, peak: 0.3, lowpass: 240 })
      return 1.6
    }
    if (kind === 'crackle') {
      playCrackle()
      return 0.4
    }
    return 0
  }

  function playFoley(kinds: FoleyKind[]): number {
    if (!kinds.length) return 0
    if (!ensure() || !ctx || !foleyBus) return 0
    audible = true
    fadeGain(foleyBus, SCENE_FOLEY_GAIN, 0.04)
    const t0 = ctx.currentTime + 0.02
    let offset = 0
    for (const kind of kinds) {
      offset += playOneFoley(kind, t0 + offset)
    }
    return foleyDurationMs(kinds)
  }

  /** Leiser Teppich zum Ort: Park Vögel, Küche Brummen, Strasse Verkehr. */
  function playRoom(ms: number, place?: string): number {
    if (!ensure() || !ctx || !master) return ms
    audible = true
    const room = roomKindFromPlace(place)
    const when = ctx.currentTime + 0.02
    const duration = Math.max(0.8, ms / 1000)
    const carpet = ctx.createGain()
    carpet.gain.value = 0.22
    carpet.connect(master)
    trackFoley(carpet)
    if (room === 'park') {
      const chirps = Math.min(8, Math.max(2, Math.floor(duration / 0.7)))
      for (let i = 0; i < chirps; i++) {
        const osc = ctx.createOscillator()
        osc.type = 'sine'
        osc.frequency.value = 1800 + (i % 4) * 220
        const g = ctx.createGain()
        const t = when + i * 0.7
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(0.04, t + 0.03)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
        osc.connect(g)
        g.connect(carpet)
        osc.start(t)
        osc.stop(t + 0.2)
        trackFoley(osc, g)
      }
    } else if (room === 'kitchen') {
      const osc = ctx.createOscillator()
      osc.type = 'sine'
      osc.frequency.value = 60
      const g = ctx.createGain()
      g.gain.value = 0.04
      osc.connect(g)
      g.connect(carpet)
      osc.start(when)
      osc.stop(when + duration)
      trackFoley(osc, g)
    } else if (room === 'street') {
      playNoiseBurst({ duration, when, peak: 0.12, lowpass: 200, into: carpet })
    } else {
      playNoiseBurst({ duration, when, peak: 0.08, lowpass: 280, into: carpet })
    }
    return ms
  }

  async function start(opts?: { crackle?: boolean; city?: boolean }) {
    wantCrackle = Boolean(opts?.crackle)
    wantCity = Boolean(opts?.city)
    if (!(await prepare()) || !ctx || !master || !foleyBus) return
    spawnPad()
    if (wantCity) spawnCity()
    else stopCity()
    audible = true
    clearCrackleTimer()
    clearMusicTimer()
    if (!loopBuf) schedulePhrase()
    if (wantCrackle) scheduleCrackle()
    fadeGain(master, SCENE_PAD_GAIN, 0.7)
    fadeGain(foleyBus, wantCity || wantCrackle ? SCENE_FOLEY_GAIN : 0, 0.12)
  }

  async function decodeVoice(data: ArrayBuffer): Promise<AudioBuffer> {
    if (!(await prepare()) || !ctx) throw new Error('Kein Audio im Browser.')
    const copy = data.slice(0)
    return ctx.decodeAudioData(copy)
  }

  function stopVoice() {
    voiceGen += 1
    if (voiceSrc) {
      try {
        voiceSrc.stop()
      } catch {
        /* already stopped */
      }
      voiceSrc = null
    }
  }

  async function playVoice(buffer: AudioBuffer, rate = 1): Promise<void> {
    await prepare()
    const gen = ++voiceGen
    if (voiceSrc) {
      try {
        voiceSrc.stop()
      } catch {
        /* already stopped */
      }
      voiceSrc = null
    }
    return new Promise((resolve) => {
      if (!ctx || gen !== voiceGen) {
        resolve()
        return
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.playbackRate.value = Math.min(1.3, Math.max(0.4, rate))
      const g = ctx.createGain()
      g.gain.value = SCENE_VOICE_GAIN
      src.connect(g)
      g.connect(ctx.destination)
      voiceSrc = src
      if (musicOn && master) fadeGain(master, SCENE_PAD_GAIN * 0.28, 0.08)
      src.onended = () => {
        if (musicOn && master) fadeGain(master, SCENE_PAD_GAIN, 0.2)
        if (voiceSrc === src) voiceSrc = null
        resolve()
      }
      try {
        src.start()
      } catch {
        resolve()
      }
    })
  }

  function pauseBed() {
    audible = false
    fadeGain(master, 0, 0.28)
    fadeGain(foleyBus, 0, 0.28)
    clearCrackleTimer()
    clearMusicTimer()
    stopCity()
    stopLoop()
    padOn = false
  }

  function pause() {
    pauseBed()
    stopVoice()
  }

  function stop() {
    pause()
  }

  function dispose() {
    audible = false
    padOn = false
    cityOn = false
    stopVoice()
    clearCrackleTimer()
    clearMusicTimer()
    stopCity()
    stopLoop()
    loopBuf = null
    stopList(padNodes)
    if (keepAlive) {
      try {
        keepAlive.stop()
      } catch {
        /* already stopped */
      }
      keepAlive = null
    }
    for (const n of foleyNodes) {
      try {
        if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
          ;(n as OscillatorNode).stop()
        }
      } catch {
        /* already stopped */
      }
    }
    foleyNodes.length = 0
    if (ctx && ctx.state !== 'closed') {
      void ctx.close()
    }
    ctx = null
    master = null
    foleyBus = null
  }

  function setMusic(on: boolean) {
    musicOn = on
    if (!master) return
    fadeGain(master, on ? SCENE_PAD_GAIN : 0, 0.2)
  }

  function duck(under: boolean) {
    if (!master || !musicOn) return
    fadeGain(master, under ? SCENE_PAD_GAIN * 0.28 : SCENE_PAD_GAIN, 0.08)
  }

  return {
    prepare,
    loadBed,
    start,
    setMusic,
    duck,
    playFoley,
    playRoom,
    decodeVoice,
    playVoice,
    stopVoice,
    pauseBed,
    pause,
    stop,
    dispose,
  }
}
