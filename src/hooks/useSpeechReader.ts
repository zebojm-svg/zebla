import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { scheduleSpokenMix } from '../utils/mixSpokenLine'
import { cachedBlob, lineBlobKey, warmMedia } from '../story/lineAudioCache'
import { clearSpeechClock, setSpeechClock } from '../story/speechClock'
import { linePauseMs, lineSpeechText, slideHoldMs } from '../../shared/line-speech'
import {
  columnPhonetics,
  glowIndexAt,
  glowIndexFromTimes,
  mouthOpenAt,
  playWords,
  toneStillPlaying,
  wordWeights,
} from '../../shared/word-glow'
import type { BirkenbihlWord } from '../types'
import { genderFromKnownName, lookupSpeakerRecord } from '../../shared/speakers'

const SPEECH_LANG_MAP: Record<string, string> = {
  de: 'de-DE',
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  it: 'it-IT',
  pt: 'pt-PT',
  nl: 'nl-NL',
  pl: 'pl-PL',
  tr: 'tr-TR',
  ja: 'ja-JP',
  zh: 'zh-CN',
  ar: 'ar-SA',
  fa: 'fa-AF',
  ru: 'ru-RU',
  sv: 'sv-SE',
  da: 'da-DK',
  no: 'nb-NO',
  el: 'el-GR',
  cs: 'cs-CZ',
  hu: 'hu-HU',
  ko: 'ko-KR',
}

/** Fallback-Reihenfolge wenn die Browser-Stimme ein anderes Locale nutzt (z. B. Dari = fa-AF). */
const SPEECH_LANG_LOCALES: Record<string, string[]> = {
  fa: ['fa-AF', 'fa-IR', 'fa'],
  ar: ['ar-SA', 'ar-AE', 'ar-EG', 'ar'],
}

/** Bevorzugte Stimmen pro Sprache (Name-Fragmente, bessere Qualität zuerst). */
const PREFERRED_VOICES: Record<string, { female: string[]; male: string[] }> = {
  ko: {
    female: ['heami', 'sunhi', 'yuna', 'sora'],
    male: ['injoon', 'hyunsu', 'bongjin', 'gook'],
  },
  ja: {
    female: ['nanami', 'aoi', 'shiori'],
    male: ['keita', 'daichi', 'ichiro'],
  },
  zh: {
    female: ['xiaoxiao', 'xiaoyi', 'hsiaochen'],
    male: ['yunxi', 'yunyang', 'kangkang'],
  },
  de: {
    female: ['katja', 'amala', 'elke'],
    male: ['conrad', 'stefan', 'killian'],
  },
  en: {
    female: ['aria', 'jenny', 'samantha', 'zira', 'hazel'],
    male: ['guy', 'ryan', 'david', 'mark', 'james'],
  },
  fr: {
    female: ['denise', 'eloise', 'hortense'],
    male: ['henri', 'claude', 'jerome'],
  },
  es: {
    female: ['elvira', 'lucia', 'sabina'],
    male: ['alvaro', 'pablo', 'jorge'],
  },
  fa: {
    female: ['dari', 'farah', 'yasmin', 'hoda', 'zira', 'persian'],
    male: ['dari', 'farid', 'malek', 'mehdi', 'naayf', 'persian'],
  },
  ar: {
    female: ['hoda', 'salma', 'zira', 'layla'],
    male: ['naayf', 'hamid', 'tarik', 'moaz'],
  },
}

export interface SpeakLine {
  id: string
  text: string
  speaker: string
  audioUrl?: string
  birkenbihl?: BirkenbihlWord[]
  nativeText?: string
  kind?: 'speech' | 'action' | 'narrator'
  cueImage?: string
  /** Gesprochener Text, wenn die Zielsprache in der ganzen Geschichte fehlt. */
  playbackText?: string
  /** Sprache dieser Stimme, z. B. Deutsch statt der Zielsprache. */
  playbackLang?: string
  /** Wörter auf der Folie. Bleiben, auch wenn der gesprochene Satz woanders herkommt. */
  glowWords?: BirkenbihlWord[]
  /** Startzeit je Wort in Sekunden, wenn die Aufnahme sie mitliefert. */
  wordTimes?: number[]
  thought?: boolean
  chorusAudio?: Array<{ speaker: string; audioUrl: string; audioDurationSec?: number }>
}

function normalizeVoiceLang(lang: string): string {
  return lang.replace('_', '-')
}

function langPrefix(languageCode: string): string {
  return languageCode.slice(0, 2).toLowerCase()
}

function matchesLang(voice: SpeechSynthesisVoice, prefix: string): boolean {
  return voiceLangPrefix(voice) === prefix.toLowerCase()
}

function voiceLangPrefix(voice: SpeechSynthesisVoice): string {
  return normalizeVoiceLang(voice.lang).split('-')[0].toLowerCase()
}

function localeRank(lang: string, languageCode: string): number {
  const normalized = normalizeVoiceLang(lang).toLowerCase()
  const preferred =
    SPEECH_LANG_LOCALES[languageCode] ??
    [SPEECH_LANG_MAP[languageCode] ?? languageCode].map((l) => l.toLowerCase())
  const idx = preferred.findIndex(
    (locale) => normalized === locale || normalized.startsWith(`${locale}-`),
  )
  return idx === -1 ? 99 : idx
}

function voicesForLanguage(
  voices: SpeechSynthesisVoice[],
  languageCode: string,
): SpeechSynthesisVoice[] {
  const prefix = langPrefix(languageCode)
  const matched = voices.filter((v) => matchesLang(v, prefix))
  return [...matched].sort(
    (a, b) => localeRank(a.lang, languageCode) - localeRank(b.lang, languageCode),
  )
}

function speechLocalesForLanguage(languageCode: string): string[] {
  const fromMap = SPEECH_LANG_LOCALES[languageCode] ?? [
    SPEECH_LANG_MAP[languageCode] ?? languageCode,
  ]
  return [...new Set(fromMap.map((l) => normalizeVoiceLang(l)))]
}

function pickVoiceForLocale(
  voices: SpeechSynthesisVoice[],
  locale: string,
): SpeechSynthesisVoice | undefined {
  const target = normalizeVoiceLang(locale).toLowerCase()
  return (
    voices.find((v) => normalizeVoiceLang(v.lang).toLowerCase() === target) ??
    voices.find((v) => normalizeVoiceLang(v.lang).toLowerCase().startsWith(`${target}-`)) ??
    voices.find((v) =>
      normalizeVoiceLang(v.lang).toLowerCase().startsWith(target.slice(0, 2)),
    )
  )
}

function estimateSpeechMs(text: string, rate: number): number {
  const chars = text.replace(/\s/g, '').length || text.length
  return Math.min(12000, Math.max(1500, (chars / (9 * Math.max(rate, 0.4))) * 1000))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

async function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  const existing = window.speechSynthesis.getVoices()
  if (existing.length > 0) return existing

  return new Promise((resolve) => {
    let timer: number | undefined
    const finish = () => {
      const loaded = window.speechSynthesis.getVoices()
      if (loaded.length > 0) {
        window.speechSynthesis.onvoiceschanged = null
        if (timer !== undefined) window.clearTimeout(timer)
        resolve(loaded)
      }
    }
    window.speechSynthesis.onvoiceschanged = finish
    timer = window.setTimeout(() => {
      window.speechSynthesis.onvoiceschanged = null
      resolve(window.speechSynthesis.getVoices())
    }, 800)
  })
}

function nameIncludes(name: string, fragments: string[]): boolean {
  const n = name.toLowerCase()
  return fragments.some((f) => n.includes(f))
}

function isMaleVoice(v: SpeechSynthesisVoice): boolean {
  const n = v.name.toLowerCase()
  if (n.includes('female') && !n.includes('male')) return false
  return (
    (n.includes('male') && !n.includes('female')) ||
    nameIncludes(n, [
      'injoon',
      'hyunsu',
      'bongjin',
      'gook',
      'david',
      'mark',
      'james',
      'daniel',
      'thomas',
      'hans',
      'stefan',
      'alex',
      'paul',
      'george',
      'fred',
      'conrad',
      'guy',
      'ryan',
      'alvaro',
      'henri',
      'keita',
      'yunxi',
    ])
  )
}

function isFemaleVoice(v: SpeechSynthesisVoice): boolean {
  const n = v.name.toLowerCase()
  return (
    n.includes('female') ||
    nameIncludes(n, [
      'heami',
      'sunhi',
      'yuna',
      'sora',
      'nanami',
      'xiaoxiao',
      'katja',
      'amala',
      'aria',
      'jenny',
      'zira',
      'samantha',
      'hazel',
      'denise',
      'elvira',
      'anna',
      'helena',
      'linda',
      'maria',
    ])
  )
}

function guessSpeakerGender(
  speaker: string,
  speakerIndex: number,
  hints?: Record<string, 'male' | 'female'>,
): 'male' | 'female' {
  // Aus dem Film (Aussehen, gespeicherte Stimme) — vor jedem Raten.
  const hinted = lookupSpeakerRecord(hints, speaker)
  if (hinted) return hinted
  const known = genderFromKnownName(speaker)
  if (known) return known
  const fold = speaker
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
  if (
    /\b(ben|max|tom|john|james|paul|mark|hans|peter|mike|david|alex|luke|tim|sam|chris|dan|min|jun|jin|hyun|joon|ho|seo|ramo|reza|ali|hassan|amir|mehdi|khan|ubai|schome|schoeme|shome)\b/.test(
      fold,
    )
  )
    return 'male'
  if (
    /\b(anna|maria|sarah|lisa|emma|julia|sophie|elena|kate|amy|linda|laura|nina|sara|ji|yuna|min|hee|su|young|mi|zahra|maryam|fatemeh)\b/.test(
      fold,
    )
  )
    return 'female'
  return speakerIndex % 2 === 0 ? 'female' : 'male'
}

function voiceQualityScore(
  voice: SpeechSynthesisVoice,
  gender: 'male' | 'female',
  languageCode: string,
): number {
  const n = voice.name.toLowerCase()
  let score = 0

  if (matchesLang(voice, langPrefix(languageCode))) score += 20

  const prefs = PREFERRED_VOICES[langPrefix(languageCode)]
  if (prefs) {
    const list = gender === 'male' ? prefs.male : prefs.female
    for (let i = 0; i < list.length; i++) {
      if (n.includes(list[i])) score += 80 - i * 5
    }
  }

  if (n.includes('neural') || n.includes('natural') || n.includes('online')) score += 45
  if (n.includes('microsoft')) score += 25
  if (n.includes('google') && n.includes('network')) score += 15
  if (gender === 'male' && isMaleVoice(voice)) score += 35
  if (gender === 'female' && isFemaleVoice(voice)) score += 35

  if (n.includes('espeak')) score -= 80
  if (n.includes('android') && !n.includes('network')) score -= 15
  if (n.includes('default')) score -= 10

  return score
}

function pickVoicesForSpeakers(
  voices: SpeechSynthesisVoice[],
  speakers: string[],
  speakerIndexMap: Map<string, number>,
  languageCode: string,
  hints?: Record<string, 'male' | 'female'>,
): Map<string, SpeechSynthesisVoice> {
  const langVoices = voicesForLanguage(voices, languageCode)
  const pool = langVoices.length > 0 ? langVoices : voices
  const used = new Set<string>()
  const result = new Map<string, SpeechSynthesisVoice>()

  for (const speaker of speakers) {
    const idx = speakerIndexMap.get(speaker) ?? 0
    const gender = guessSpeakerGender(speaker, idx, hints)
    const ranked = [...pool].sort(
      (a, b) =>
        voiceQualityScore(b, gender, languageCode) -
        voiceQualityScore(a, gender, languageCode),
    )
    const voice =
      ranked.find((v) => !used.has(v.name)) ??
      ranked.find((v) => (gender === 'male' ? isMaleVoice(v) : isFemaleVoice(v))) ??
      ranked[0]
    if (voice) {
      result.set(speaker, voice)
      used.add(voice.name)
    }
  }

  return result
}

/** Mini-Stille, damit der Browser Audio nach einem Klick erlaubt. */
const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'

export interface SpeechReaderOptions {
  /** Cloud-TTS (kostenpflichtig) statt Windows-Sprachausgabe. */
  useCloudTts?: boolean
  /** Ausgangssprache, damit Deutsch nicht als Zielsprache gilt. */
  sourceLanguage?: string
  /** Mund auf/zu aus den Wortzeiten, die Stimme bleibt am Audio-Element. */
  living?: boolean
  /** Mann oder Frau pro Person, aus Aussehen und gespeicherter Stimme. */
  speakerGenders?: Record<string, 'male' | 'female'>
  /** Weitere Sprachfassung: Gedanken und Chor holen ihren Ton aus dieser Sprache, nicht aus der Hauptsprache. */
  audioLang?: string
}

export function useSpeechReader(
  languageCode: string,
  dialogId?: string,
  onDialogUpdated?: (dialog: import('../types').Dialog) => void,
  options?: SpeechReaderOptions,
) {
  const useCloudTts = options?.useCloudTts !== false
  const sourceLanguage = options?.sourceLanguage
  const speakerGenders = options?.speakerGenders
  const audioLangRef = useRef(options?.audioLang)
  useEffect(() => {
    audioLangRef.current = options?.audioLang
  }, [options?.audioLang])
  const speakerGendersRef = useRef(speakerGenders)
  useEffect(() => {
    speakerGendersRef.current = speakerGenders
  }, [speakerGenders])
  const [speaking, setSpeaking] = useState(false)
  const [activeLineId, setActiveLineId] = useState<string | null>(null)
  const [highlightIndex, setHighlightIndex] = useState<number | null>(null)
  const [cloudTtsReady, setCloudTtsReady] = useState(false)
  const [ttsError, setTtsError] = useState<string | null>(null)
  const stoppedRef = useRef(false)
  const glowOnRef = useRef(false)
  const glowWordsRef = useRef<BirkenbihlWord[] | undefined>(undefined)
  const glowTimesRef = useRef<number[] | undefined>(undefined)
  const speakerVoicesRef = useRef<Map<string, SpeechSynthesisVoice>>(new Map())
  const speakerVoiceLangRef = useRef('')
  const speakerPitchRef = useRef<Map<string, number>>(new Map())
  const voicesRef = useRef<SpeechSynthesisVoice[]>([])
  const cloudAudioRef = useRef<HTMLAudioElement | null>(null)
  const glowRaf = useRef<number | null>(null)
  const glowGen = useRef(0)
  const playCleanup = useRef<((ok: boolean) => void) | null>(null)
  const mixCtxRef = useRef<AudioContext | null>(null)
  const mixStopRef = useRef<(() => void) | null>(null)
  const padBufRef = useRef<AudioBuffer | null>(null)
  const livingRef = useRef(false)
  livingRef.current = Boolean(options?.living)
  const [mouthOpen, setMouthOpen] = useState(false)

  const endMouth = useCallback(() => {
    setMouthOpen(false)
  }, [])

  useEffect(() => {
    if (!useCloudTts) {
      setCloudTtsReady(false)
      setTtsError(null)
      return
    }
    api.tts
      .status(languageCode)
      .then((r) => {
        setCloudTtsReady(r.working)
        setTtsError(r.working ? null : r.error ?? null)
      })
      .catch((err) => {
        setCloudTtsReady(false)
        setTtsError(err instanceof Error ? err.message : 'TTS-Status nicht erreichbar')
      })
  }, [languageCode, useCloudTts])

  useEffect(() => {
    speakerVoicesRef.current.clear()
    speakerPitchRef.current.clear()
  }, [languageCode])

  useEffect(() => {
    const loadVoices = () => {
      voicesRef.current = window.speechSynthesis.getVoices()
    }
    loadVoices()
    window.speechSynthesis.onvoiceschanged = loadVoices
    const t = window.setTimeout(loadVoices, 250)
    return () => {
      window.speechSynthesis.onvoiceschanged = null
      window.clearTimeout(t)
    }
  }, [])

  const cancelGlow = useCallback(() => {
    glowGen.current += 1
    if (glowRaf.current != null) {
      window.cancelAnimationFrame(glowRaf.current)
      glowRaf.current = null
    }
  }, [])

  const ensureAudioEl = useCallback((): HTMLAudioElement => {
    if (!cloudAudioRef.current) {
      const el = document.createElement('audio')
      el.setAttribute('playsinline', 'true')
      el.preload = 'auto'
      el.hidden = true
      el.setAttribute('aria-hidden', 'true')
      document.body.appendChild(el)
      cloudAudioRef.current = el
    }
    return cloudAudioRef.current
  }, [])

  /** Zeit aus genau diesem Audio, Bild für Bild. currentTime folgt auch Tempo 0.85×. */
  const followGlow = useCallback(
    (audio: HTMLAudioElement, onDone?: () => void) => {
      cancelGlow()
      const gen = glowGen.current
      let sawPlay = false
      const tick = () => {
        if (gen !== glowGen.current) return
        if (!audio.paused && !audio.ended) sawPlay = true
        const words = playWords(glowWordsRef.current)
        const dur = audio.duration
        if (words.length && Number.isFinite(dur) && dur > 0) {
          const phonetics = columnPhonetics(glowWordsRef.current)
          const weighted = words.map((word, index) => ({
            ...word,
            romanization: phonetics[index] || word.romanization,
          }))
          const saved = glowTimesRef.current
          if (glowOnRef.current) {
            const index =
              saved && saved.length === words.length
                ? glowIndexFromTimes(saved, audio.currentTime)
                : glowIndexAt(wordWeights(weighted), audio.currentTime, dur)
            setHighlightIndex((prev) => (prev === index ? prev : index))
          }
          if (livingRef.current) {
            const open = mouthOpenAt(audio.currentTime, dur, weighted, saved)
            setMouthOpen((prev) => (prev === open ? prev : open))
          } else {
            setMouthOpen((prev) => (prev ? false : prev))
          }
        }
        const still = toneStillPlaying({
          started: sawPlay,
          ended: audio.ended,
          paused: audio.paused,
          currentTime: audio.currentTime,
          duration: audio.duration,
        })
        if (stoppedRef.current || (sawPlay && !still)) {
          glowRaf.current = null
          if (sawPlay && !still) onDone?.()
          return
        }
        glowRaf.current = window.requestAnimationFrame(tick)
      }
      glowRaf.current = window.requestAnimationFrame(tick)
    },
    [cancelGlow],
  )

  useEffect(() => cancelGlow, [cancelGlow])

  /** Im Klick aufrufen — Stille weiterlaufen lassen, nicht sofort pausieren. */
  const unlockPlayback = useCallback(() => {
    const el = ensureAudioEl()
    try {
      el.loop = true
      el.muted = false
      el.volume = 0
      el.src = SILENT_WAV
      void el.play().catch(() => undefined)
    } catch {
      /* kein HTML-Audio */
    }
    try {
      const u = new SpeechSynthesisUtterance(' ')
      u.volume = 0
      window.speechSynthesis.speak(u)
    } catch {
      /* kein Browser-TTS */
    }
  }, [ensureAudioEl])

  const stop = useCallback(() => {
    stoppedRef.current = true
    window.speechSynthesis.cancel()
    cancelGlow()
    mixStopRef.current?.()
    mixStopRef.current = null
    playCleanup.current?.(false)
    if (cloudAudioRef.current) {
      cloudAudioRef.current.loop = false
      cloudAudioRef.current.pause()
    }
    setSpeaking(false)
    setActiveLineId(null)
    setHighlightIndex(null)
    endMouth()
  }, [cancelGlow, endMouth])

  const ensureSpeakerVoices = useCallback(
    (lines: SpeakLine[], speakerIndexMap: Map<string, number>, voiceLang?: string) => {
      const want = voiceLang || languageCode
      const speakers =
        voiceLang && speakerIndexMap.size > 0
          ? [...speakerIndexMap.keys()]
          : [...new Set(lines.map((l) => l.speaker))]
      const missing = speakers.some((s) => !speakerVoicesRef.current.has(s))
      if (!missing && speakerVoicesRef.current.size > 0 && speakerVoiceLangRef.current === want) {
        return
      }

      const picked = pickVoicesForSpeakers(
        voicesRef.current,
        speakers,
        speakerIndexMap,
        want,
        speakerGendersRef.current,
      )
      speakerVoicesRef.current = picked
      speakerVoiceLangRef.current = want

      const uniqueNames = new Set([...picked.values()].map((v) => v.name))
      if (uniqueNames.size === 1 && speakers.length > 1) {
        speakers.forEach((speaker, i) => {
          speakerPitchRef.current.set(speaker, i % 2 === 0 ? 1.05 : 0.9)
        })
      }
    },
    [languageCode],
  )

  const getVoiceForSpeaker = useCallback((speaker: string): SpeechSynthesisVoice | null => {
    return speakerVoicesRef.current.get(speaker) ?? null
  }, [])

  const playAudioOnce = useCallback(
    (src: string, lineId: string, rate: number): Promise<boolean> => {
      if (stoppedRef.current) return Promise.resolve(false)

      return new Promise<boolean>((resolve) => {
        const audio = ensureAudioEl()
        const clamped = Math.min(1.3, Math.max(0.4, rate))
        const applyRate = () => {
          audio.playbackRate = clamped
        }
        audio.loop = false
        audio.muted = false
        // Erst leise: Rest der vorigen Zeile (nach Pause) darf nicht kurz aufblitzen. Laut, sobald die neue spielt.
        audio.volume = 0
        applyRate()
        setActiveLineId(lineId)
        setHighlightIndex(glowOnRef.current ? 0 : null)

        let settled = false
        let stallTimer: number | null = null
        const cleanup = (ok: boolean) => {
          if (settled) return
          settled = true
          if (stallTimer != null) window.clearTimeout(stallTimer)
          clearSpeechClock(lineId)
          if (playCleanup.current === cleanup) playCleanup.current = null
          audio.onended = null
          audio.onerror = null
          audio.onplaying = null
          audio.removeEventListener('loadedmetadata', applyRate)
          audio.removeEventListener('playing', applyRate)
          cancelGlow()
          endMouth()
          resolve(ok)
        }
        playCleanup.current = cleanup

        let started = false
        const finishIfDone = (ok: boolean) => {
          if (!ok) {
            if (!audio.paused && !audio.ended) return
            cleanup(false)
            return
          }
          if (
            toneStillPlaying({
              started,
              ended: audio.ended,
              paused: audio.paused,
              currentTime: audio.currentTime,
              duration: audio.duration,
            })
          ) {
            return
          }
          cleanup(true)
        }
        audio.addEventListener('loadedmetadata', applyRate)
        audio.addEventListener('playing', applyRate)
        audio.onplaying = () => {
          started = true
          if (stallTimer != null) window.clearTimeout(stallTimer)
          stallTimer = null
          audio.volume = 1
          applyRate()
        }
        audio.onended = () => finishIfDone(true)
        audio.onerror = () => cleanup(false)
        // Hängt das Laden, nicht ewig warten: der zweite Versuch holt die Datei frisch.
        stallTimer = window.setTimeout(() => {
          if (!started) cleanup(false)
        }, 9000)
        audio.src = src
        setSpeechClock({
          lineId,
          now: () => (started ? audio.currentTime : 0),
          duration: () => (Number.isFinite(audio.duration) ? audio.duration : 0),
          starts: glowTimesRef.current,
        })
        applyRate()
        followGlow(audio, () => {
          started = true
          finishIfDone(true)
        })
        audio.play().then(applyRate).catch(() => finishIfDone(false))
      })
    },
    [cancelGlow, endMouth, ensureAudioEl, followGlow],
  )

  /** Erst aus dem Browser-Speicher (vorausgeladen), bei einem Fehler einmal frisch vom Netz. */
  const playAudioUrl = useCallback(
    async (audioUrl: string, lineId: string, rate: number): Promise<boolean> => {
      if (await playAudioOnce(audioUrl, lineId, rate)) return true
      if (stoppedRef.current) return false
      const fresh = audioUrl.includes('?') ? `${audioUrl}&retry=${Date.now()}` : `${audioUrl}?retry=${Date.now()}`
      return playAudioOnce(fresh, lineId, rate)
    },
    [playAudioOnce],
  )

  const followGlowClock = useCallback(
    (startedAt: number, duration: number, onDone?: () => void) => {
      cancelGlow()
      const gen = glowGen.current
      const tick = () => {
        if (gen !== glowGen.current) return
        const t = (performance.now() - startedAt) / 1000
        const words = playWords(glowWordsRef.current)
        if (words.length && duration > 0) {
          const phonetics = columnPhonetics(glowWordsRef.current)
          const weighted = words.map((word, index) => ({
            ...word,
            romanization: phonetics[index] || word.romanization,
          }))
          const saved = glowTimesRef.current
          if (glowOnRef.current) {
            const index =
              saved && saved.length === words.length
                ? glowIndexFromTimes(saved, t)
                : glowIndexAt(wordWeights(weighted), t, duration)
            setHighlightIndex((prev) => (prev === index ? prev : index))
          }
          if (livingRef.current) {
            const open = mouthOpenAt(t, duration, weighted, saved)
            setMouthOpen((prev) => (prev === open ? prev : open))
          } else {
            setMouthOpen((prev) => (prev ? false : prev))
          }
        }
        if (stoppedRef.current || t >= duration) {
          glowRaf.current = null
          if (!stoppedRef.current && t >= duration) onDone?.()
          return
        }
        glowRaf.current = window.requestAnimationFrame(tick)
      }
      glowRaf.current = window.requestAnimationFrame(tick)
    },
    [cancelGlow],
  )

  const playSpokenLine = useCallback(
    async (line: SpeakLine, rate: number): Promise<boolean> => {
      const chorus = (line.chorusAudio ?? []).filter((item) => item.audioUrl)
      const thought = Boolean(line.thought)
      if (!thought && chorus.length < 2) {
        if (!line.audioUrl) return false
        return playAudioUrl(line.audioUrl, line.id, rate)
      }
      if (stoppedRef.current) return false
      const ctx =
        mixCtxRef.current && mixCtxRef.current.state !== 'closed' ? mixCtxRef.current : new AudioContext()
      mixCtxRef.current = ctx
      if (ctx.state === 'suspended') await ctx.resume()
      const voices: AudioBuffer[] = []
      if (chorus.length >= 2 && dialogId) {
        for (const take of chorus) {
          const blob = await cachedBlob(lineBlobKey(dialogId, line.id, take.audioUrl, take.speaker), () =>
            api.tts.lineAudio(dialogId, line.id, take.speaker, audioLangRef.current),
          )
          voices.push(await ctx.decodeAudioData(await blob.arrayBuffer()))
        }
      } else {
        const blob = dialogId
          ? await cachedBlob(lineBlobKey(dialogId, line.id, line.audioUrl || ''), () =>
              api.tts.lineAudio(dialogId, line.id, undefined, audioLangRef.current),
            )
          : await fetch(line.audioUrl || '').then((res) => res.blob())
        voices.push(await ctx.decodeAudioData(await blob.arrayBuffer()))
      }
      let pad: AudioBuffer | null = null
      if (thought) {
        if (padBufRef.current) pad = padBufRef.current
        else {
          try {
            const blob = await api.soundLibrary.audio('foley', 'thought')
            pad = await ctx.decodeAudioData(await blob.arrayBuffer())
            padBufRef.current = pad
          } catch {
            pad = null
          }
        }
      }
      return new Promise<boolean>((resolve) => {
        let settled = false
        const cleanup = (ok: boolean) => {
          if (settled) return
          settled = true
          clearSpeechClock(line.id)
          if (playCleanup.current === cleanup) playCleanup.current = null
          mixStopRef.current?.()
          mixStopRef.current = null
          cancelGlow()
          endMouth()
          resolve(ok)
        }
        playCleanup.current = cleanup
        setActiveLineId(line.id)
        setHighlightIndex(glowOnRef.current ? 0 : null)
        const { duration, stop } = scheduleSpokenMix(ctx, ctx.destination, voices, { thought, pad, rate })
        mixStopRef.current = stop
        const startedAt = performance.now()
        const voiceSec = voices[0]?.duration ?? duration * rate
        setSpeechClock({
          lineId: line.id,
          now: () => Math.min(voiceSec, ((performance.now() - startedAt) / 1000) * rate),
          duration: () => voiceSec,
          starts: line.wordTimes,
        })
        followGlowClock(startedAt, duration, () => cleanup(true))
        window.setTimeout(() => cleanup(true), duration * 1000 + 80)
      })
    },
    [cancelGlow, dialogId, endMouth, followGlowClock, playAudioUrl],
  )

  const playBlob = useCallback(
    (blob: Blob, lineId: string, rate: number): Promise<boolean> => {
      if (stoppedRef.current) return Promise.resolve(false)
      const objectUrl = URL.createObjectURL(blob)
      return new Promise<boolean>((resolve) => {
        const audio = ensureAudioEl()
        audio.loop = false
        audio.muted = false
        audio.volume = 1
        audio.playbackRate = Math.min(1.3, Math.max(0.4, rate))
        setActiveLineId(lineId)
        setHighlightIndex(null)

        const cleanup = (ok: boolean) => {
          audio.onended = null
          audio.onerror = null
          endMouth()
          URL.revokeObjectURL(objectUrl)
          resolve(ok)
        }

        audio.onended = () => cleanup(true)
        audio.onerror = () => cleanup(false)
        audio.src = objectUrl
        audio.play().then(() => {}).catch(() => cleanup(false))
      })
    },
    [endMouth, ensureAudioEl],
  )

  const speakCloud = useCallback(
    async (line: SpeakLine, rate: number): Promise<boolean> => {
      if (line.audioUrl || (line.chorusAudio?.length ?? 0) >= 2) {
        return playSpokenLine(line, rate)
      }

      if (!dialogId) return false
      // Andere Sprache (Fassung): nie die Aufnahme der Hauptsprache holen oder neu machen.
      if (audioLangRef.current) return false

      const { audioUrl, dialog } = await api.tts.getOrCreate({
        dialogId,
        lineId: line.id,
        rate,
      })
      onDialogUpdated?.(dialog)

      const updatedLine = dialog.sections
        .flatMap((s) => s.lines)
        .find((l) => l.id === line.id)
      return playSpokenLine(
        {
          ...line,
          ...(updatedLine ?? {}),
          audioUrl: updatedLine?.audioUrl ?? audioUrl,
          chorusAudio: updatedLine?.chorusAudio ?? line.chorusAudio,
          thought: updatedLine?.thought ?? line.thought,
          wordTimes: updatedLine?.wordTimes ?? line.wordTimes,
        },
        rate,
      )
    },
    [dialogId, onDialogUpdated, playSpokenLine],
  )

  const speakText = useCallback(
    async (
      line: SpeakLine,
      speakerIndexMap: Map<string, number>,
      rate: number,
      highlightWords: boolean,
      allLines: SpeakLine[],
    ): Promise<void> => {
      if (stoppedRef.current) return

      const override = line.playbackText?.trim() ?? ''
      const text = override || lineSpeechText(line, languageCode, sourceLanguage).trim()
      const speakLang = override && line.playbackLang ? line.playbackLang : languageCode
      if (!text) {
        const hold = slideHoldMs(line, rate, languageCode, sourceLanguage)
        setActiveLineId(line.id)
        let left = hold
        while (left > 0) {
          if (stoppedRef.current) return
          const slice = Math.min(200, left)
          await sleep(slice)
          left -= slice
        }
        return
      }

      ensureSpeakerVoices(allLines, speakerIndexMap, override ? speakLang : undefined)

      // In einer anderen Sprache ohne eigene Aufnahme: Browser-Stimme in dieser Sprache, nie die Hauptsprache.
      const missingInView = Boolean(audioLangRef.current) && !line.audioUrl && (line.chorusAudio?.length ?? 0) < 2
      if (!override && useCloudTts && cloudTtsReady && !missingInView) {
        glowOnRef.current = highlightWords
        glowWordsRef.current = line.glowWords ?? line.birkenbihl
        glowTimesRef.current = line.wordTimes
        try {
          const ok = await speakCloud(line, rate)
          if (ok || stoppedRef.current) {
            if (ok) setTtsError(null)
            return
          }
          setTtsError('Diese Zeile hat noch keine Stimme.')
        } catch (err) {
          setTtsError(err instanceof Error ? err.message : 'Diese Zeile hat noch keine Stimme.')
        }
        if (!stoppedRef.current) await sleep(900)
        return
      }

      const assignedVoice = getVoiceForSpeaker(line.speaker)
      const targetPrefix = langPrefix(speakLang)
      const assignedLang = assignedVoice ? normalizeVoiceLang(assignedVoice.lang).toLowerCase() : ''
      const assignedMatchesTarget = Boolean(assignedLang.startsWith(targetPrefix))
      const locales = [
        ...(assignedMatchesTarget && assignedVoice ? [normalizeVoiceLang(assignedVoice.lang)] : []),
        ...speechLocalesForLanguage(speakLang),
      ]
      const uniqueLocales = [...new Set(locales)]

      setActiveLineId(line.id)

      for (const locale of uniqueLocales) {
        if (stoppedRef.current) return

        const spoke = await new Promise<boolean>((resolve) => {
          const utterance = new SpeechSynthesisUtterance(text)
          utterance.lang = locale
          utterance.rate = rate
          utterance.pitch = speakerPitchRef.current.get(line.speaker) ?? 1

          const localeVoice =
            pickVoiceForLocale(voicesRef.current, locale) ??
            (assignedVoice &&
            normalizeVoiceLang(assignedVoice.lang)
              .toLowerCase()
              .startsWith(locale.slice(0, 2).toLowerCase())
              ? assignedVoice
              : undefined)

          if (localeVoice) {
            utterance.voice = localeVoice
            utterance.lang = normalizeVoiceLang(localeVoice.lang)
          }

          let started = false
          let settled = false
          const startTime = performance.now()

          const finish = (success: boolean) => {
            if (settled) return
            settled = true
            resolve(success)
          }

          if (highlightWords) {
            utterance.onboundary = (event) => {
              if (event.name === 'word') {
                const before = text.slice(0, event.charIndex)
                const wordIdx = before.split(/\s+/).filter(Boolean).length
                setHighlightIndex(wordIdx)
              }
            }
            utterance.onstart = () => {
              started = true
              setHighlightIndex(0)
            }
          } else {
            utterance.onstart = () => {
              started = true
            }
            setHighlightIndex(null)
          }

          utterance.onend = () =>
            finish(started || performance.now() - startTime > 250)
          utterance.onerror = (event) => {
            finish(
              event.error !== 'interrupted' &&
                (started || performance.now() - startTime > 250),
            )
          }

          window.speechSynthesis.speak(utterance)

          window.setTimeout(() => {
            if (!settled && !started) finish(false)
          }, 500)
        })

        if (spoke) return
        window.speechSynthesis.cancel()
        await sleep(80)
      }

      if (!stoppedRef.current) {
        await sleep(estimateSpeechMs(text, rate))
      }
    },
    [useCloudTts, cloudTtsReady, ensureSpeakerVoices, getVoiceForSpeaker, languageCode, sourceLanguage, speakCloud],
  )

  const speakFrom = useCallback(
    async (
      lines: SpeakLine[],
      speakerIndexMap: Map<string, number>,
      startIndex: number,
      rate: number,
      highlightWords: boolean,
      onLineChange?: (index: number) => void,
    ): Promise<boolean> => {
      stoppedRef.current = true
      window.speechSynthesis.cancel()
      mixStopRef.current?.()
      mixStopRef.current = null
      if (cloudAudioRef.current && !cloudAudioRef.current.loop) {
        cloudAudioRef.current.pause()
      }
      await sleep(80)
      stoppedRef.current = false

      voicesRef.current = await waitForVoices()
      setSpeaking(true)
      ensureSpeakerVoices(lines, speakerIndexMap)

      const warmAhead = (from: number) => {
        if (!useCloudTts || !cloudTtsReady) return
        for (let k = from; k < Math.min(lines.length, from + 4); k++) {
          const next = lines[k]
          const chorus = (next.chorusAudio ?? []).filter((item) => item.audioUrl)
          if (dialogId && chorus.length >= 2) {
            for (const take of chorus) {
              void cachedBlob(lineBlobKey(dialogId, next.id, take.audioUrl, take.speaker), () =>
                api.tts.lineAudio(dialogId, next.id, take.speaker, audioLangRef.current),
              ).catch(() => undefined)
            }
          } else if (dialogId && next.thought && next.audioUrl) {
            void cachedBlob(lineBlobKey(dialogId, next.id, next.audioUrl), () =>
              api.tts.lineAudio(dialogId, next.id, undefined, audioLangRef.current),
            ).catch(() => undefined)
          } else if (next.audioUrl) {
            warmMedia(next.audioUrl)
          }
        }
      }

      for (let i = startIndex; i < lines.length; i++) {
        if (stoppedRef.current) break
        onLineChange?.(i)
        const line = lines[i]
        warmAhead(i + 1)
        await speakText(line, speakerIndexMap, rate, highlightWords, lines)
        if (!stoppedRef.current) onLineChange?.(i + 1)
        const spoke = Boolean(line.playbackText?.trim() || lineSpeechText(line, languageCode, sourceLanguage).trim())
        const pause = spoke ? linePauseMs(line, lines[i + 1], rate) : 0
        if (pause > 0 && !stoppedRef.current) await sleep(pause)
      }

      setSpeaking(false)
      setActiveLineId(null)
      setHighlightIndex(null)
      return stoppedRef.current
    },
    [cloudTtsReady, dialogId, ensureSpeakerVoices, languageCode, sourceLanguage, speakText, useCloudTts],
  )

  return {
    speakFrom,
    stop,
    unlockPlayback,
    playBlob,
    speaking,
    activeLineId,
    highlightIndex,
    mouthOpen,
    cloudTtsReady,
    ttsError,
    useCloudTts,
  }
}

export function buildSpeakerIndexMap(lines: SpeakLine[]): Map<string, number> {
  const map = new Map<string, number>()
  let idx = 0
  for (const line of lines) {
    if (!map.has(line.speaker)) {
      map.set(line.speaker, idx++)
    }
  }
  return map
}
