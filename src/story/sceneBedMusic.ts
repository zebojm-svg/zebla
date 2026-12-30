/** Bibliotheks-Musik, Orts-Teppich und Geräusche. Kein Oszillator, kein Rauschen. */

import { SCENE_FOLEY_GAIN, SCENE_PAD_GAIN, SCENE_VOICE_GAIN } from '../../shared/film-scene-foley'

const MUSIC_DUCK = 0.028
const ROOM_GAIN = 0.07
const ROOM_DUCK = 0.02
const FADE_S = 1.15

function audioContextCtor(): (new () => AudioContext) | null {
  const w = window as typeof window & { webkitAudioContext?: typeof AudioContext }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

type Loop = { src: AudioBufferSourceNode; gain: GainNode; buffer: AudioBuffer }

export type SceneBedMusic = {
  prepare: () => Promise<boolean>
  setMusic: (on: boolean) => void
  duck: (under: boolean) => void
  playMusic: (buffer: AudioBuffer | null) => void
  playRoom: (buffer: AudioBuffer | null) => void
  playFoley: (buffers: AudioBuffer[]) => number
  decode: (data: ArrayBuffer) => Promise<AudioBuffer>
  decodeVoice: (data: ArrayBuffer) => Promise<AudioBuffer>
  playVoice: (buffer: AudioBuffer, rate?: number) => Promise<void>
  stopVoice: () => void
  pause: () => void
  /** Musik und Raum langsam leiser bis still, z. B. am Ende des Abspanns. */
  fadeOut: (seconds: number) => void
  stop: () => void
  dispose: () => void
}

export function createSceneBedMusic(): SceneBedMusic {
  let ctx: AudioContext | null = null
  let master: GainNode | null = null
  let foleyBus: GainNode | null = null
  let musicOn = true
  let ducked = false
  let musicLoop: Loop | null = null
  let roomLoop: Loop | null = null
  let wantedMusic: AudioBuffer | null = null
  let voiceGen = 0
  let voiceSrc: AudioBufferSourceNode | null = null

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
    master.gain.value = 1
    master.connect(ctx.destination)
    foleyBus = ctx.createGain()
    foleyBus.gain.value = 1
    foleyBus.connect(ctx.destination)
    return true
  }

  function musicLoud(): number {
    if (!musicOn) return 0
    return ducked ? MUSIC_DUCK : SCENE_PAD_GAIN
  }

  function roomLoud(): number {
    return ducked ? ROOM_DUCK : ROOM_GAIN
  }

  function fadeTo(gain: GainNode, value: number) {
    if (!ctx) return
    const now = ctx.currentTime
    gain.gain.cancelScheduledValues(now)
    gain.gain.setValueAtTime(gain.gain.value, now)
    gain.gain.linearRampToValueAtTime(value, now + 0.28)
  }

  function dropLoop(loop: Loop | null) {
    if (!loop || !ctx) return
    const now = ctx.currentTime
    loop.gain.gain.cancelScheduledValues(now)
    loop.gain.gain.setValueAtTime(loop.gain.gain.value, now)
    loop.gain.gain.linearRampToValueAtTime(0, now + FADE_S)
    try {
      loop.src.stop(now + FADE_S + 0.05)
    } catch {
      /* schon aus */
    }
  }

  function startLoop(buffer: AudioBuffer, loud: number): Loop | null {
    if (!ctx || !master) return null
    const now = ctx.currentTime
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(loud, now + FADE_S)
    gain.connect(master)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    src.connect(gain)
    src.start()
    return { src, gain, buffer }
  }

  function swap(current: Loop | null, buffer: AudioBuffer | null, loud: number): Loop | null {
    if (current && buffer && current.buffer === buffer) {
      fadeTo(current.gain, loud)
      return current
    }
    dropLoop(current)
    if (!buffer) return null
    return startLoop(buffer, loud)
  }

  async function prepare(): Promise<boolean> {
    if (!ensure() || !ctx) return false
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume()
      } catch {
        return false
      }
    }
    return true
  }

  function setMusic(on: boolean) {
    musicOn = on
    if (!on) {
      if (musicLoop) fadeTo(musicLoop.gain, 0)
      return
    }
    if (wantedMusic) musicLoop = swap(musicLoop, wantedMusic, musicLoud())
  }

  function duck(under: boolean) {
    ducked = under
    if (musicLoop) fadeTo(musicLoop.gain, musicLoud())
    if (roomLoop) fadeTo(roomLoop.gain, roomLoud())
  }

  function playMusic(buffer: AudioBuffer | null) {
    wantedMusic = buffer
    if (!ensure()) return
    if (!buffer) {
      dropLoop(musicLoop)
      musicLoop = null
      return
    }
    if (!musicOn) {
      if (musicLoop) fadeTo(musicLoop.gain, 0)
      return
    }
    musicLoop = swap(musicLoop, buffer, musicLoud())
  }

  function playRoom(buffer: AudioBuffer | null) {
    if (!ensure()) return
    roomLoop = swap(roomLoop, buffer, buffer ? roomLoud() : 0)
  }

  function playFoley(buffers: AudioBuffer[]): number {
    if (!ensure() || !ctx || !foleyBus || buffers.length === 0) return 0
    const now = ctx.currentTime + 0.02
    let ms = 0
    for (const buffer of buffers) {
      const src = ctx.createBufferSource()
      src.buffer = buffer
      const gain = ctx.createGain()
      gain.gain.value = SCENE_FOLEY_GAIN
      src.connect(gain)
      gain.connect(foleyBus)
      src.start(now)
      ms = Math.max(ms, Math.round(buffer.duration * 1000))
    }
    return ms
  }

  async function decode(data: ArrayBuffer): Promise<AudioBuffer> {
    if (!(await prepare()) || !ctx) throw new Error('Kein Audio im Browser.')
    return ctx.decodeAudioData(data.slice(0))
  }

  function stopVoice() {
    voiceGen += 1
    if (voiceSrc) {
      try {
        voiceSrc.stop()
      } catch {
        /* schon aus */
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
        /* schon aus */
      }
      voiceSrc = null
    }
    duck(true)
    return new Promise((resolve) => {
      if (!ctx || gen !== voiceGen) {
        duck(false)
        resolve()
        return
      }
      const src = ctx.createBufferSource()
      src.buffer = buffer
      src.playbackRate.value = Math.min(1.3, Math.max(0.4, rate))
      const gain = ctx.createGain()
      gain.gain.value = SCENE_VOICE_GAIN
      src.connect(gain)
      gain.connect(ctx.destination)
      voiceSrc = src
      src.onended = () => {
        if (voiceSrc === src) voiceSrc = null
        if (gen === voiceGen) duck(false)
        resolve()
      }
      try {
        src.start()
      } catch {
        duck(false)
        resolve()
      }
    })
  }

  function fadeOut(seconds: number) {
    if (!ctx) return
    const now = ctx.currentTime
    for (const loop of [musicLoop, roomLoop]) {
      if (!loop) continue
      loop.gain.gain.cancelScheduledValues(now)
      loop.gain.gain.setValueAtTime(loop.gain.gain.value, now)
      loop.gain.gain.linearRampToValueAtTime(0, now + Math.max(0.1, seconds))
    }
  }

  function pause() {
    dropLoop(musicLoop)
    dropLoop(roomLoop)
    musicLoop = null
    roomLoop = null
    wantedMusic = null
    stopVoice()
    ducked = false
  }

  function dispose() {
    pause()
    try {
      void ctx?.close()
    } catch {
      /* schon zu */
    }
    ctx = null
    master = null
    foleyBus = null
  }

  return {
    prepare,
    setMusic,
    duck,
    playMusic,
    playRoom,
    playFoley,
    decode,
    decodeVoice: decode,
    playVoice,
    stopVoice,
    pause,
    fadeOut,
    stop: pause,
    dispose,
  }
}
