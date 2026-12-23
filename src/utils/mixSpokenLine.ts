import { chorusVoiceMix } from '../../shared/chorus'

/** Kurzer, leichter Raum: Gedanken klingen «innen», aber nicht schwer. */
function thoughtImpulse(ctx: BaseAudioContext, seconds = 1.1): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * seconds))
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, 3.2)
  }
  return buffer
}

export function scheduleSpokenMix(
  ctx: BaseAudioContext,
  dest: AudioNode,
  voices: AudioBuffer[],
  opts?: { thought?: boolean; pad?: AudioBuffer | null; startAt?: number; rate?: number },
): { duration: number; stop: () => void } {
  const startAt = opts?.startAt ?? (ctx instanceof AudioContext ? ctx.currentTime : 0)
  const rate = Math.max(0.5, opts?.rate ?? 1)
  const mix = voices.map((_, index) => chorusVoiceMix(index, voices.length))
  const voiceDur = voices.reduce((max, buf, index) => {
    const plan = mix[index]!
    return Math.max(max, (buf.duration + plan.delaySec) / rate)
  }, 0.4)
  const duration = opts?.thought ? voiceDur + 0.35 : voiceDur
  const nodes: Array<AudioBufferSourceNode | ConvolverNode | BiquadFilterNode | GainNode> = []
  const stop = () => {
    for (const node of nodes) {
      try {
        if ('stop' in node) (node as AudioBufferSourceNode).stop()
      } catch {
        /* schon aus */
      }
      try {
        node.disconnect()
      } catch {
        /* schon weg */
      }
    }
  }

  let voiceDest: AudioNode = dest
  if (opts?.thought) {
    const dry = ctx.createGain()
    // Wenig Hall: leise vor sich hin, nicht tiefschürfend.
    dry.gain.value = 0.82
    const wet = ctx.createGain()
    wet.gain.value = 0.2
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    // Nicht zu dunkel: bei 1800 Hz klang eine Frauenstimme wie ein Mann.
    filter.frequency.value = 4200
    const quieter = ctx.createGain()
    quieter.gain.value = 0.85
    const conv = ctx.createConvolver()
    conv.buffer = thoughtImpulse(ctx)
    filter.connect(quieter)
    quieter.connect(dry)
    quieter.connect(conv)
    conv.connect(wet)
    dry.connect(dest)
    wet.connect(dest)
    voiceDest = filter
    nodes.push(filter, quieter, dry, wet, conv)
  }

  voices.forEach((buffer, index) => {
    const plan = mix[index] ?? { delaySec: 0, gain: 1 }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const gain = ctx.createGain()
    gain.gain.value = plan.gain
    src.playbackRate.value = rate
    src.connect(gain)
    gain.connect(voiceDest)
    src.start(startAt + plan.delaySec / rate)
    nodes.push(src, gain)
  })

  if (opts?.thought && opts.pad) {
    const padSrc = ctx.createBufferSource()
    padSrc.buffer = opts.pad
    padSrc.loop = true
    const padGain = ctx.createGain()
    padGain.gain.value = 0.05
    padSrc.connect(padGain)
    padGain.connect(dest)
    padSrc.start(startAt)
    padSrc.stop(startAt + duration)
    nodes.push(padSrc, padGain)
  }

  return { duration, stop }
}

export async function renderSpokenLine(
  voices: AudioBuffer[],
  opts?: { thought?: boolean; pad?: AudioBuffer | null; rate?: number },
): Promise<AudioBuffer> {
  const rate = Math.max(0.5, opts?.rate ?? 1)
  const mix = voices.map((_, index) => chorusVoiceMix(index, voices.length))
  const voiceDur = voices.reduce((max, buf, index) => {
    const plan = mix[index]!
    return Math.max(max, (buf.duration + plan.delaySec) / rate)
  }, 0.4)
  const duration = opts?.thought ? voiceDur + 0.35 : voiceDur
  const sampleRate = voices[0]?.sampleRate ?? 24000
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(duration * sampleRate)), sampleRate)
  scheduleSpokenMix(offline, offline.destination, voices, { ...opts, startAt: 0, rate })
  return offline.startRendering()
}
