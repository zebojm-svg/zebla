/** Sekunden einer MP3-Datei. Gezählt über die Einzelbilder, nicht über die Dateigrösse. */
export function mp3DurationSeconds(bytes: Uint8Array): number {
  let offset = 0
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f)
    offset = 10 + size
  }
  let seconds = 0
  let frames = 0
  while (offset + 4 < bytes.length && frames < 200_000) {
    if (bytes[offset] !== 0xff || (bytes[offset + 1] & 0xe0) !== 0xe0) {
      offset += 1
      continue
    }
    const header = (bytes[offset] << 24) | (bytes[offset + 1] << 16) | (bytes[offset + 2] << 8) | bytes[offset + 3]
    const version = (header >> 19) & 3
    const layer = (header >> 17) & 3
    const bitrateIndex = (header >> 12) & 0xf
    const sampleIndex = (header >> 10) & 3
    const padding = (header >> 9) & 1
    if (version === 1 || layer === 0 || bitrateIndex === 0 || bitrateIndex === 15 || sampleIndex === 3) {
      offset += 1
      continue
    }
    const mpeg1 = version === 3
    const layer3 = layer === 1
    const bitrate = mpeg1
      ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0][bitrateIndex]
      : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0][bitrateIndex]
    const sampleRate = mpeg1
      ? [44100, 48000, 32000][sampleIndex]
      : version === 2
        ? [22050, 24000, 16000][sampleIndex]
        : [11025, 12000, 8000][sampleIndex]
    if (!bitrate || !sampleRate || !layer3) {
      offset += 1
      continue
    }
    const samples = mpeg1 ? 1152 : 576
    const frameBytes = Math.floor(((mpeg1 ? 144 : 72) * bitrate * 1000) / sampleRate) + padding
    if (frameBytes < 4 || offset + frameBytes > bytes.length + 4) {
      offset += 1
      continue
    }
    seconds += samples / sampleRate
    frames += 1
    offset += frameBytes
  }
  return frames ? seconds : 0
}
