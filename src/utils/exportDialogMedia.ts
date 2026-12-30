import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
// @ts-expect-error lamejs has no types
import lamejs from 'lamejs'
import { api } from '../api/client'
import type { Dialog, DialogLine } from '../types'
import { lineSpeechText, speechTextDiffersFromLineText } from '../../shared/line-speech'
import { isRtlLanguage } from '../types'
import {
  drawPortraitKenBurns,
  KEN_BURNS_EXPORT_FRAMES,
} from '../lib/kenBurns'
import {
  benchMouthUrlForLine,
  isAnimalFigure,
  lerpWatchCrop,
  watchPictureForLine,
  type WatchMotion,
} from '../../shared/film-stage-scene'
import { mouthOpenAt } from '../../shared/word-glow'
import { BOOKEND_END_SEC, BOOKEND_FADE_SEC, BOOKEND_HOLD_SEC, BOOKEND_INTRO_SEC } from '../../shared/film-bookend'
import { thoughtBubbleForWatch } from '../../shared/film-stage-scene'
import { lineIsThought, type ThoughtBubbleLayout } from '../../shared/thought'
import { renderSpokenLine } from './mixSpokenLine'
import { sceneMusicBlob } from '../story/libraryAudio'

const FPS = 30
const GAP_SEC = 0.4

/** AVC Level 3.0 erlaubt max. 414720 Pixel – 1280×720 braucht Level 3.1+. */
const VIDEO_PRESETS = [
  { width: 1280, height: 720, codec: 'avc1.4D401F' },
  { width: 854, height: 480, codec: 'avc1.42E01E' },
  { width: 640, height: 360, codec: 'avc1.42E01E' },
] as const

async function resolveVideoPreset(): Promise<{
  width: number
  height: number
  codec: string
}> {
  for (const preset of VIDEO_PRESETS) {
    const check = await VideoEncoder.isConfigSupported({
      codec: preset.codec,
      width: preset.width,
      height: preset.height,
      bitrate: 2_000_000,
      framerate: FPS,
    })
    if (check.supported) return preset
  }
  throw new Error('Video-Encoder wird von diesem Browser nicht unterstützt.')
}

export interface ExportSlide {
  lineId: string
  speaker: string
  line: DialogLine
  imageUrl: string | null
  frame?: { x: number; y: number; w: number; h: number }
  motion?: WatchMotion
  mouthUrl?: string
  bubble?: ThoughtBubbleLayout
  sectionTitle: string
  /** Abschnitt = Szene, für die Musik darunter. */
  sectionId?: string
  durationSec: number
}

export interface ExportOptions {
  rate: number
  showTargetText?: boolean
  showRomanization: boolean
  showTranslation?: boolean
  targetLanguage: string
  nativeLanguage: string
  onProgress?: (message: string) => void
  bookend?: {
    title: string
    credits: string
  }
}

function safeFilename(name: string): string {
  return name.replace(/[^\wäöüÄÖÜß\- ]+/g, '').trim() || 'dialog'
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

export function buildExportSlides(dialog: Dialog): ExportSlide[] {
  const slides: ExportSlide[] = []
  for (const section of dialog.sections) {
    const sectionImage = section.imageUrl ?? null
    for (const line of section.lines) {
      if (!lineSpeechText(line)) continue
      const shot = watchPictureForLine(dialog, line.id)
      const mouthUrl = benchMouthUrlForLine(dialog, line.id, line.speaker)
      slides.push({
        lineId: line.id,
        speaker: line.speaker,
        line,
        imageUrl: shot?.url || line.imageUrl || sectionImage,
        ...(shot ? { frame: shot.frame } : {}),
        ...(shot?.motion ? { motion: shot.motion } : {}),
        ...(mouthUrl && !isAnimalFigure(dialog, line.speaker) ? { mouthUrl } : {}),
        ...(lineIsThought(line) && shot
          ? { bubble: thoughtBubbleForWatch(dialog, line, shot) ?? undefined }
          : lineIsThought(line)
            ? { bubble: thoughtBubbleForWatch(dialog, line, null) ?? undefined }
            : {}),
        sectionTitle: section.title,
        sectionId: section.id,
        durationSec: 0,
      })
    }
  }
  return slides
}

export function validateDialogExport(dialog: Dialog): string | null {
  const slides = buildExportSlides(dialog)
  if (slides.length === 0) return 'Keine Dialogzeilen zum Exportieren.'
  const missing = slides.filter(
    (s) => !s.line.audioUrl || speechTextDiffersFromLineText(s.line),
  )
  if (missing.length > 0) {
    return `${missing.length} Zeile${missing.length !== 1 ? 'n' : ''} ohne Audio. Zuerst „Audio vorbereiten“ (Cloud-Sprachausgabe).`
  }
  return null
}

function averageChannels(buffer: AudioBuffer): Float32Array {
  const len = buffer.length
  const out = new Float32Array(len)
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < len; i++) out[i] += data[i] / buffer.numberOfChannels
  }
  return out
}

export async function buildCombinedAudio(
  dialogId: string,
  slides: ExportSlide[],
  rate: number,
  onProgress?: (message: string) => void,
): Promise<AudioBuffer> {
  const ctx = new AudioContext()
  try {
    let pad: AudioBuffer | null = null
    if (slides.some((slide) => lineIsThought(slide.line))) {
      try {
        const blob = await api.soundLibrary.audio('foley', 'thought')
        pad = await ctx.decodeAudioData(await blob.arrayBuffer())
      } catch {
        pad = null
      }
    }
    const parts: AudioBuffer[] = []
    for (let i = 0; i < slides.length; i++) {
      onProgress?.(`Audio ${i + 1}/${slides.length} …`)
      const slide = slides[i]
      const takes = (slide.line.chorusAudio ?? []).filter((item) => item.audioUrl)
      const voices: AudioBuffer[] = []
      if (takes.length >= 2) {
        for (const take of takes) {
          const blob = await api.tts.lineAudio(dialogId, slide.lineId, take.speaker)
          voices.push(await ctx.decodeAudioData(await blob.arrayBuffer()))
        }
      } else {
        const blob = await api.tts.lineAudio(dialogId, slide.lineId)
        voices.push(await ctx.decodeAudioData(await blob.arrayBuffer()))
      }
      const mixed = await renderSpokenLine(voices, {
        thought: lineIsThought(slide.line),
        pad,
        rate,
      })
      parts.push(mixed)
      slides[i].durationSec = mixed.duration
    }

    const gapSamples = Math.floor(GAP_SEC * ctx.sampleRate)
    const totalLength =
      parts.reduce((sum, b) => sum + b.length, 0) + gapSamples * Math.max(0, parts.length - 1)
    const combined = ctx.createBuffer(1, totalLength, ctx.sampleRate)
    const channel = combined.getChannelData(0)
    let offset = 0
    for (let i = 0; i < parts.length; i++) {
      channel.set(averageChannels(parts[i]), offset)
      offset += parts[i].length
      if (i < parts.length - 1) offset += gapSamples
    }
    return combined
  } finally {
    await ctx.close()
  }
}

function audioBufferToMp3(buffer: AudioBuffer): Blob {
  const ch = buffer.getChannelData(0)
  const int16 = new Int16Array(ch.length)
  for (let i = 0; i < ch.length; i++) {
    const s = Math.max(-1, Math.min(1, ch[i]))
    int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff
  }
  const encoder = new lamejs.Mp3Encoder(1, buffer.sampleRate, 128)
  const block = 1152
  const chunks: Int8Array[] = []
  for (let i = 0; i < int16.length; i += block) {
    const slice = int16.subarray(i, i + block)
    const buf = encoder.encodeBuffer(slice)
    if (buf.length > 0) chunks.push(buf)
  }
  const end = encoder.flush()
  if (end.length > 0) chunks.push(end)
  return new Blob(chunks as BlobPart[], { type: 'audio/mpeg' })
}

/** Bilder über die API laden (Firebase-Storage blockiert Canvas-CORS im Browser). */
async function loadSlideBitmap(
  dialogId: string,
  slide: ExportSlide,
): Promise<ImageBitmap | null> {
  if (!slide.imageUrl) return null
  try {
    const blob = await api.tts.lineImage(dialogId, slide.lineId)
    return createImageBitmap(blob)
  } catch {
    return null
  }
}

function drawExportStill(
  ctx: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  frame: ExportSlide['frame'],
  destX: number,
  destY: number,
  destW: number,
  destH: number,
  progress: number,
  motion?: WatchMotion,
) {
  const crop = motion ? lerpWatchCrop(motion.from, motion.to, progress) : frame
  const cropped = crop && (crop.w < 0.999 || crop.h < 0.999 || crop.x > 0.001 || crop.y > 0.001)
  if (!cropped) {
    drawPortraitKenBurns(ctx, bitmap, destX, destY, destW, destH, progress)
    return
  }
  const sx = crop.x * bitmap.width
  const sy = crop.y * bitmap.height
  const sw = Math.max(1, crop.w * bitmap.width)
  const sh = Math.max(1, crop.h * bitmap.height)
  const fit = Math.min(destW / sw, destH / sh)
  const drawW = sw * fit
  const drawH = sh * fit
  ctx.drawImage(bitmap, sx, sy, sw, sh, destX + (destW - drawW) / 2, destY + (destH - drawH) / 2, drawW, drawH)
}

function drawThoughtBubble(
  ctx: CanvasRenderingContext2D,
  layout: ThoughtBubbleLayout,
  destX: number,
  destY: number,
  destW: number,
  destH: number,
) {
  ctx.save()
  ctx.fillStyle = 'rgba(255,255,255,0.94)'
  ctx.strokeStyle = '#2a2f3a'
  ctx.lineWidth = Math.max(2, destW * 0.0022)
  for (const stem of layout.stems) {
    ctx.beginPath()
    ctx.arc(destX + stem.x * destW, destY + stem.y * destH, Math.max(3, stem.r * destW), 0, Math.PI * 2)
    ctx.fill()
    ctx.stroke()
  }
  const x = destX + layout.x * destW
  const y = destY + layout.y * destH
  const w = layout.w * destW
  const h = layout.h * destH
  ctx.beginPath()
  ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#1a1f2b'
  const size = Math.round(Math.min(h * 0.24, destW * 0.022))
  ctx.font = `${size}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // Mehrere Zeilen, damit der ganze Gedanke in die Blase passt.
  const maxW = w * 0.74
  const rows: string[] = []
  for (const word of layout.text.split(/\s+/).filter(Boolean)) {
    const last = rows[rows.length - 1]
    if (last !== undefined && ctx.measureText(`${last} ${word}`).width <= maxW) rows[rows.length - 1] = `${last} ${word}`
    else rows.push(word)
  }
  const lineH = size * 1.2
  const top = y + h / 2 - ((rows.length - 1) * lineH) / 2
  rows.forEach((row, index) => ctx.fillText(row, x + w / 2, top + index * lineH, maxW))
  ctx.restore()
}

function drawSlide(
  ctx: CanvasRenderingContext2D,
  slide: ExportSlide,
  bitmap: ImageBitmap | null,
  options: ExportOptions,
  width: number,
  height: number,
  kenBurnsProgress = 0,
) {
  const targetRtl = isRtlLanguage(options.targetLanguage)
  const scale = height / 720

  ctx.fillStyle = '#020617'
  ctx.fillRect(0, 0, width, height)

  const imgH = Math.floor(height * 0.55)
  if (bitmap) {
    drawExportStill(ctx, bitmap, slide.frame, 0, 0, width, imgH, kenBurnsProgress, slide.motion)
  } else {
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(0, 0, width, imgH)
    ctx.fillStyle = '#64748b'
    ctx.font = `${Math.round(28 * scale)}px system-ui, sans-serif`
    ctx.textAlign = 'center'
    ctx.fillText(slide.sectionTitle, width / 2, imgH / 2)
  }
  if (slide.bubble) drawThoughtBubble(ctx, slide.bubble, 0, 0, width, imgH)

  const panelY = imgH
  const panelH = height - imgH
  ctx.fillStyle = '#1e293b'
  ctx.fillRect(0, panelY, width, panelH)

  ctx.fillStyle = '#a5b4fc'
  ctx.font = `bold ${Math.round(24 * scale)}px system-ui, sans-serif`
  ctx.textAlign = targetRtl ? 'right' : 'left'
  const pad = Math.round(40 * scale)
  ctx.fillText(slide.speaker, targetRtl ? width - pad : pad, panelY + 40 * scale)

  const line = slide.line
  const words = line.birkenbihl?.length ? line.birkenbihl : null
  const startY = panelY + 78 * scale
  const showTarget = options.showTargetText !== false
  const showTranslation = options.showTranslation !== false
  const targetSize = Math.round(32 * scale)
  const romanSize = Math.round(18 * scale)
  const translationSize = Math.round(22 * scale)

  if (words) {
    let x = targetRtl ? width - pad : pad
    const maxX = width - pad
    for (const w of words) {
      ctx.textAlign = 'center'
      const sample = showTarget ? w.text : w.romanization || w.translation || w.text
      const wordW = Math.max(56 * scale, sample.length * 16 * scale)
      if (!targetRtl && x + wordW > maxX) x = pad
      const cx = targetRtl ? x - wordW / 2 : x + wordW / 2

      let subY = startY
      if (showTarget) {
        ctx.fillStyle = '#f1f5f9'
        ctx.font = `${targetSize}px system-ui, sans-serif`
        ctx.fillText(w.text, cx, subY, wordW)
        subY += targetSize + 4 * scale
      }
      if (options.showRomanization && w.romanization) {
        ctx.fillStyle = '#9ca3af'
        ctx.font = `italic ${romanSize}px system-ui, sans-serif`
        ctx.fillText(w.romanization, cx, subY, wordW)
        subY += romanSize + 4 * scale
      }
      if (showTranslation) {
        ctx.fillStyle = '#94a3b8'
        ctx.font = `${translationSize}px system-ui, sans-serif`
        ctx.fillText(w.translation, cx, subY, wordW)
      }

      x = targetRtl ? x - wordW - 12 * scale : x + wordW + 12 * scale
    }
  } else if (showTarget) {
    ctx.fillStyle = '#f1f5f9'
    ctx.font = `${Math.round(30 * scale)}px system-ui, sans-serif`
    ctx.textAlign = targetRtl ? 'right' : 'left'
    const maxW = width - pad * 2
    wrapText(ctx, lineSpeechText(line), targetRtl ? width - pad : pad, startY, maxW, 36 * scale)
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
) {
  const words = text.split(/\s+/)
  let line = ''
  let dy = y
  for (const word of words) {
    const test = line ? `${line} ${word}` : word
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, dy)
      line = word
      dy += lineHeight
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, dy)
}

export async function exportDialogMp3(dialog: Dialog, options: ExportOptions): Promise<void> {
  const err = validateDialogExport(dialog)
  if (err) throw new Error(err)

  const slides = buildExportSlides(dialog)
  options.onProgress?.('Erstelle MP3 …')
  const audio = await layMusicUnder(
    dialog,
    slides,
    await buildCombinedAudio(dialog.id, slides, options.rate, options.onProgress),
    options.onProgress,
  )
  const mp3 = audioBufferToMp3(audio)
  triggerDownload(mp3, `${safeFilename(dialog.title)}-${options.rate.toFixed(2)}x.mp3`)
}

const MUSIC_UNDER_VOICE = 0.03
const MUSIC_BETWEEN = 0.08
const MUSIC_FADE_SEC = 1.2

/** Musik jeder Szene leise unter die Stimmen: eigenes Stück, sonst Bibliothek. Leiser, solange jemand spricht. */
async function layMusicUnder(
  dialog: Dialog,
  slides: ExportSlide[],
  speech: AudioBuffer,
  onProgress?: (message: string) => void,
): Promise<AudioBuffer> {
  const board = dialog.filmStoryboard
  const scenes = board && 'scenes' in board && Array.isArray(board.scenes) ? board.scenes : []
  if (scenes.length === 0 || slides.length === 0) return speech
  onProgress?.('Lege Musik darunter …')
  const rate = speech.sampleRate
  const gap = Math.floor(GAP_SEC * rate)
  type Run = { sceneId: string; start: number; end: number }
  const runs: Run[] = []
  let at = 0
  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i]
    const len = Math.round(slide.durationSec * rate)
    const scene =
      scenes.find((item) => item.id === slide.sectionId) ??
      scenes.find((item) => item.title === slide.sectionTitle)
    const sceneId = scene?.id ?? ''
    const last = runs[runs.length - 1]
    const end = Math.min(speech.length, at + len + (i < slides.length - 1 ? gap : 0))
    if (last && last.sceneId === sceneId) last.end = end
    else runs.push({ sceneId, start: at, end })
    at = end
  }
  const ctx = new AudioContext()
  try {
    const out = ctx.createBuffer(1, speech.length, rate)
    const channel = out.getChannelData(0)
    channel.set(speech.getChannelData(0))
    const voice = speech.getChannelData(0)
    const decoded = new Map<string, AudioBuffer | null>()
    const fade = Math.floor(MUSIC_FADE_SEC * rate)
    const attack = 1 - Math.exp(-1 / (0.02 * rate))
    const release = 1 - Math.exp(-1 / (0.5 * rate))
    for (const run of runs) {
      const scene = scenes.find((item) => item.id === run.sceneId)
      const key = scene?.musicOwnAt ? `own:${scene.id}:${scene.musicOwnAt}` : `lib:${scene?.musicMood ?? ''}:${scene?.title ?? ''}`
      if (!decoded.has(key)) {
        let buffer: AudioBuffer | null = null
        try {
          const blob = await sceneMusicBlob(dialog.id, scene)
          if (blob) buffer = await ctx.decodeAudioData(await blob.arrayBuffer())
        } catch {
          buffer = null
        }
        decoded.set(key, buffer)
      }
      const music = decoded.get(key)
      if (!music || music.length === 0) continue
      const src = music.getChannelData(0)
      let env = 0
      let gain = MUSIC_BETWEEN
      const runLen = run.end - run.start
      for (let i = run.start; i < run.end; i++) {
        const level = Math.abs(voice[i] || 0)
        env += (level > env ? attack : release) * (level - env)
        const target = env > 0.02 ? MUSIC_UNDER_VOICE : MUSIC_BETWEEN
        gain += (target - gain) * 0.0005
        const k = i - run.start
        const edge = Math.min(1, k / fade, (runLen - k) / fade)
        channel[i] += (src[k % src.length] || 0) * gain * Math.max(0, edge)
      }
    }
    return out
  } finally {
    await ctx.close()
  }
}

async function padBookendAudio(speech: AudioBuffer): Promise<AudioBuffer> {
  const ctx = new AudioContext()
  try {
    let music: AudioBuffer | null = null
    try {
      const blob = await api.soundLibrary.audio('music', 'froehlich')
      music = await ctx.decodeAudioData(await blob.arrayBuffer())
    } catch {
      music = null
    }
    const rate = speech.sampleRate
    const intro = Math.floor(BOOKEND_INTRO_SEC * rate)
    const hold = Math.floor(BOOKEND_HOLD_SEC * rate)
    const tail = hold + Math.floor((BOOKEND_END_SEC + BOOKEND_FADE_SEC) * rate)
    const out = ctx.createBuffer(1, intro + speech.length + tail, rate)
    const channel = out.getChannelData(0)
    channel.set(speech.getChannelData(0), intro)
    if (music && music.length > 0) {
      const src = music.getChannelData(0)
      for (let i = 0; i < intro; i++) channel[i] += (src[i % src.length] || 0) * 0.12
      // Abspann: Musik kommt sanft dazu und wird in den letzten Sekunden still.
      const start = intro + speech.length
      const fadeIn = rate
      const fadeOut = Math.floor(BOOKEND_FADE_SEC * rate)
      for (let i = 0; i < tail; i++) {
        const loud = Math.min(1, i / fadeIn, (tail - i) / fadeOut)
        channel[start + i] += (src[i % src.length] || 0) * 0.12 * Math.max(0, loud)
      }
    }
    return out
  } finally {
    await ctx.close()
  }
}

/** Schwarz, ein grosser Text in der Mitte (Titel oder «Mehr auf zebotools.ch») und ein Logo. */
function drawBlackCard(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  text: string,
  logo: ImageBitmap | null,
  logoFirst: boolean,
  dark = 0,
) {
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = '#f8fafc'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const size = Math.round(height * (logoFirst ? 0.2 : 0.14))
  ctx.font = `bold ${Math.round(height * (logoFirst ? 0.05 : 0.085))}px sans-serif`
  const rows: string[] = []
  let row = ''
  for (const word of text.split(' ')) {
    const next = row ? `${row} ${word}` : word
    if (row && ctx.measureText(next).width > width * 0.84) {
      rows.push(row)
      row = word
    } else row = next
  }
  if (row) rows.push(row)
  const lineH = height * (logoFirst ? 0.07 : 0.1)
  const block = rows.length * lineH + (logo ? size + height * 0.05 : 0)
  let y = (height - block) / 2
  const drawLogo = () => {
    if (!logo) return
    ctx.drawImage(logo, (width - size) / 2, y, size, size)
    y += size + height * 0.05
  }
  if (logoFirst) drawLogo()
  for (const item of rows) {
    ctx.fillText(item, width / 2, y + lineH / 2)
    y += lineH
  }
  if (!logoFirst) drawLogo()
  if (dark > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.min(1, dark)})`
    ctx.fillRect(0, 0, width, height)
  }
}

function supportsMp4Export(): boolean {
  return typeof VideoEncoder !== 'undefined' && typeof AudioEncoder !== 'undefined'
}

export async function exportDialogMp4(dialog: Dialog, options: ExportOptions): Promise<void> {
  const err = validateDialogExport(dialog)
  if (err) throw new Error(err)
  if (!supportsMp4Export()) {
    throw new Error(
      'MP4-Export braucht Chrome oder Edge (WebCodecs). Bitte diesen Browser verwenden.',
    )
  }

  const slides = buildExportSlides(dialog)
  options.onProgress?.('Lade Bilder …')
  const bitmaps: (ImageBitmap | null)[] = []
  const mouthBitmaps: (ImageBitmap | null)[] = []
  for (let i = 0; i < slides.length; i++) {
    options.onProgress?.(`Bild ${i + 1}/${slides.length} …`)
    bitmaps.push(await loadSlideBitmap(dialog.id, slides[i]))
    if (!slides[i].mouthUrl) {
      mouthBitmaps.push(null)
      continue
    }
    try {
      const blob = await api.tts.lineImage(dialog.id, slides[i].lineId, 'mouth')
      mouthBitmaps.push(await createImageBitmap(blob))
    } catch {
      mouthBitmaps.push(null)
    }
  }

  options.onProgress?.('Bereite Audio vor …')
  let audioBuffer = await layMusicUnder(
    dialog,
    slides,
    await buildCombinedAudio(dialog.id, slides, options.rate, options.onProgress),
    options.onProgress,
  )
  let logo: ImageBitmap | null = null
  let toolsLogo: ImageBitmap | null = null
  const loadLogo = async (url: string) => {
    try {
      const response = await fetch(url)
      return response.ok ? await createImageBitmap(await response.blob()) : null
    } catch {
      return null
    }
  }
  if (options.bookend) {
    audioBuffer = await padBookendAudio(audioBuffer)
    logo = await loadLogo('/icon-512.png')
    toolsLogo = await loadLogo('/zebotools-logo.png')
  }

  const videoPreset = await resolveVideoPreset()
  const { width: vidW, height: vidH, codec: vidCodec } = videoPreset

  const canvas = document.createElement('canvas')
  canvas.width = vidW
  canvas.height = vidH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas nicht verfügbar.')

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: vidW, height: vidH },
    audio: { codec: 'aac', sampleRate: audioBuffer.sampleRate, numberOfChannels: 1 },
    fastStart: 'in-memory',
  })

  let videoEncoder: VideoEncoder
  let audioEncoder: AudioEncoder

  videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      throw e
    },
  })
  videoEncoder.configure({
    codec: vidCodec,
    width: vidW,
    height: vidH,
    bitrate: 2_500_000,
    framerate: FPS,
  })

  audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => {
      throw e
    },
  })
  audioEncoder.configure({
    codec: 'mp4a.40.2',
    sampleRate: audioBuffer.sampleRate,
    numberOfChannels: 1,
    bitrate: 128_000,
  })

  const channel = audioBuffer.getChannelData(0)
  const chunkFrames = Math.min(channel.length, 480_000)
  let audioTimestamp = 0
  for (let offset = 0; offset < channel.length; offset += chunkFrames) {
    const frames = Math.min(chunkFrames, channel.length - offset)
    const slice = channel.subarray(offset, offset + frames)
    const audioData = new AudioData({
      format: 'f32',
      sampleRate: audioBuffer.sampleRate,
      numberOfFrames: frames,
      numberOfChannels: 1,
      timestamp: audioTimestamp,
      data: slice,
    })
    audioEncoder.encode(audioData)
    audioData.close()
    audioTimestamp += Math.round((frames / audioBuffer.sampleRate) * 1_000_000)
  }

  let timestampUs = 0
  const totalSlides = slides.length
  const totalSec = slides.reduce((s, sl) => s + sl.durationSec, 0) + GAP_SEC * Math.max(0, slides.length - 1)
  options.onProgress?.(
    `Video: ${totalSlides} Szenen (ca. ${Math.ceil(totalSec)} s) — bitte kurz warten …`,
  )

  /** Ein Frame pro Szene mit voller Dauer (statt 30/s) → Export in Sekunden statt Minuten. */
  const pushFrame = (durationSec: number, keyFrame: boolean) => {
    const durationUs = Math.max(1, Math.round(durationSec * 1_000_000))
    const frame = new VideoFrame(canvas, { timestamp: timestampUs, duration: durationUs })
    videoEncoder.encode(frame, { keyFrame })
    frame.close()
    timestampUs += durationUs
  }

  if (options.bookend) {
    // Schwarz, Titel gross, darunter das Zebla-Logo.
    drawBlackCard(ctx, vidW, vidH, options.bookend.title, logo, false)
    pushFrame(BOOKEND_INTRO_SEC, true)
  }

  for (let i = 0; i < slides.length; i++) {
    const slide = slides[i]
    const bmp = bitmaps[i]
    options.onProgress?.(`Video: Szene ${i + 1}/${totalSlides} …`)

    const mouthBmp = mouthBitmaps[i]
    const speed = Math.min(1.3, Math.max(0.4, options.rate))
    const frameCount =
      mouthBmp || slide.motion
        ? Math.max(2, Math.round(slide.durationSec * 10))
        : Math.max(2, KEN_BURNS_EXPORT_FRAMES)
    const frameDur = slide.durationSec / frameCount
    for (let f = 0; f < frameCount; f++) {
      const progress = frameCount > 1 ? f / (frameCount - 1) : 0
      const at = (f + 0.5) * frameDur
      const open =
        mouthBmp &&
        mouthOpenAt(at * speed, slide.durationSec * speed, slide.line.birkenbihl, slide.line.wordTimes)
      drawSlide(ctx, slide, open ? mouthBmp : bmp, options, vidW, vidH, progress)
      pushFrame(frameDur, f === 0)
    }

    if (i < slides.length - 1) {
      drawSlide(ctx, slide, bmp, options, vidW, vidH, 1)
      pushFrame(GAP_SEC, false)
    }
    await new Promise((r) => setTimeout(r, 0))
  }

  if (options.bookend && slides.length) {
    // Letztes Bild noch stehen lassen, dann auf Schwarz, Zebotools-Logo, am Schluss ausblenden.
    const last = slides[slides.length - 1]!
    const lastBmp = bitmaps[slides.length - 1] ?? null
    drawSlide(ctx, last, lastBmp, options, vidW, vidH, 1)
    pushFrame(BOOKEND_HOLD_SEC, false)
    const steps = 8
    for (let f = 1; f <= steps; f++) {
      drawSlide(ctx, last, lastBmp, options, vidW, vidH, 1)
      ctx.fillStyle = `rgba(0,0,0,${f / steps})`
      ctx.fillRect(0, 0, vidW, vidH)
      pushFrame(0.8 / steps, false)
    }
    for (let f = 1; f <= steps; f++) {
      drawBlackCard(ctx, vidW, vidH, options.bookend.credits, toolsLogo, true, 1 - f / steps)
      pushFrame(0.6 / steps, f === 1)
    }
    drawBlackCard(ctx, vidW, vidH, options.bookend.credits, toolsLogo, true)
    // Ton und Bild gleich lang: Halten + Abspann + Ausblenden (die 0.8 + 0.6 s Übergang zählen zum Abspann).
    pushFrame(Math.max(0.5, BOOKEND_END_SEC - 1.4), false)
    for (let f = 1; f <= steps * 2; f++) {
      drawBlackCard(ctx, vidW, vidH, options.bookend.credits, toolsLogo, true, f / (steps * 2))
      pushFrame(BOOKEND_FADE_SEC / (steps * 2), false)
    }
  }

  options.onProgress?.('Finalisiere MP4 (fast fertig) …')
  await videoEncoder.flush()
  await audioEncoder.flush()
  videoEncoder.close()
  audioEncoder.close()
  muxer.finalize()

  const buffer = (muxer.target as ArrayBufferTarget).buffer
  triggerDownload(
    new Blob([buffer], { type: 'video/mp4' }),
    `${safeFilename(dialog.title)}-${options.rate.toFixed(2)}x.mp4`,
  )

  bitmaps.forEach((b) => b?.close())
  mouthBitmaps.forEach((b) => b?.close())
  logo?.close()
  toolsLogo?.close()
}
