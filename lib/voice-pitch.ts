import { MPEGDecoder } from 'mpg123-decoder'
import { medianPitchHz } from '../shared/voice-pitch.js'

/** Tonhöhe einer MP3-Aufnahme (Base64) in Hz, 0 wenn sie sich nicht messen lässt. Wirft nie. */
export async function mp3PitchHz(audioBase64: string): Promise<number> {
  const decoder = new MPEGDecoder()
  try {
    await decoder.ready
    const { channelData, sampleRate } = decoder.decode(new Uint8Array(Buffer.from(audioBase64, 'base64')))
    const mono = channelData[0]
    if (!mono || !sampleRate) return 0
    return medianPitchHz(mono, sampleRate)
  } catch {
    return 0
  } finally {
    try {
      decoder.free()
    } catch {
      /* schon frei */
    }
  }
}
