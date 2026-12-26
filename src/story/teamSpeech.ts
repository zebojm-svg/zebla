/**
 * Ton fürs Produktionsteam: Aufnahmen der Vorstellung (ElevenLabs) und die Browserstimme
 * für alles andere (Daron-Antworten, Sprachen ohne Aufnahme). Immer nur eine Stimme gleichzeitig.
 */
import { api } from '../api/client'
import type { TeamMemberId, TeamVoices } from '../../shared/film-team'

const MALE: TeamMemberId[] = ['daron', 'noah', 'leo']
/** Kleine Unterschiede, damit zwei Figuren mit derselben Browserstimme nicht gleich klingen. */
const PITCH: Record<TeamMemberId, number> = { daron: 0.95, noah: 1.08, leo: 0.88, sara: 1, lina: 1.12, kira: 1.05, maya: 0.94 }

// Typische Namen männlicher Stimmen in Windows, Edge, Chrome, Android und Apple.
const MALE_NAMES =
  /\b(male|man|conrad|stefan|killian|florian|ralf|jonas|guy|davis|andrew|brian|christopher|eric|roger|steffan|ryan|thomas|daniel|george|henri|denis|remy|claude|paul|alvaro|jorge|pablo|diego|raul|ahmet|emre|tolga|ostap|pavel|dmitry|dmitri|maxim|yuri|hamed|farid|injoon|hyunsu|minjun|bongjin|giuseppe|diego|cosimo|luca|benigno|isidoro|hamdan|shakir|naayf|tariq|fred|alex|aaron|arthur|gordon|reed|rocko|grandpa|eddy)\b/i
const FEMALE_NAMES =
  /\b(female|woman|katja|hedda|amala|seraphina|marlene|vicki|petra|anna|helena|aria|jenny|emma|ava|libby|sonia|zira|hazel|susan|denise|julie|hortense|eloise|vivienne|elvira|helena|laura|emel|seda|polina|svetlana|dariya|irina|milena|dilara|sunhi|yuna|seoyoung|jimin|heami|isabella|elsa|palmira|federica|salma|zariyah|hoda|samantha|karen|moira|tessa|kathy|flo|sandy|shelley)\b/i

let audio: HTMLAudioElement | null = null
let voicesCache: Promise<TeamVoices> | null = null

export function teamVoices(): Promise<TeamVoices> {
  if (!voicesCache) voicesCache = api.ai.teamVoices().then((r) => r.voices ?? {}).catch(() => ({}))
  return voicesCache
}

export function stopTeamSpeech(): void {
  if (audio) {
    audio.pause()
    audio = null
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel()
}

/** Spielt eine Aufnahme; false, wenn der Browser sie nicht abspielen durfte. */
export async function playTeamClip(url: string): Promise<boolean> {
  stopTeamSpeech()
  const next = new Audio(url)
  audio = next
  try {
    await next.play()
    return true
  } catch {
    return false
  }
}

function allVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return []
  return window.speechSynthesis.getVoices()
}

function quality(voice: SpeechSynthesisVoice): number {
  const name = voice.name
  if (/natural|neural|online/i.test(name)) return 3
  if (/google|premium|enhanced|siri/i.test(name)) return 2
  return voice.localService ? 1 : 1.5
}

/** Die beste Browserstimme für diese Sprache und dieses Geschlecht, sonst irgendeine der Sprache. */
export function browserVoice(lang: string, male: boolean): SpeechSynthesisVoice | null {
  const code = lang.slice(0, 2).toLowerCase()
  const fitting = allVoices().filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(code))
  if (!fitting.length) return null
  const wanted = fitting.filter((v) => (male ? MALE_NAMES.test(v.name) : FEMALE_NAMES.test(v.name)))
  const pool = wanted.length ? wanted : fitting.filter((v) => !(male ? FEMALE_NAMES : MALE_NAMES).test(v.name))
  const list = pool.length ? pool : fitting
  return [...list].sort((a, b) => quality(b) - quality(a))[0] ?? null
}

export function canSpeakBrowser(lang: string): boolean {
  return allVoices().some((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2).toLowerCase()))
}

/** Die Browserstimme liest einen Text als diese Figur. */
export function speakAsMember(text: string, lang: string, member: TeamMemberId): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) return
  stopTeamSpeech()
  const say = new SpeechSynthesisUtterance(text)
  say.lang = lang
  const voice = browserVoice(lang, MALE.includes(member))
  if (voice) say.voice = voice
  say.pitch = PITCH[member]
  say.rate = 1
  window.speechSynthesis.speak(say)
}

/** Die Liste der Browserstimmen kommt in Chrome erst nach einer Weile. */
export function onBrowserVoicesReady(fn: () => void): () => void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return () => {}
  window.speechSynthesis.addEventListener('voiceschanged', fn)
  return () => window.speechSynthesis.removeEventListener('voiceschanged', fn)
}

const SOUND_KEY = 'zebla.team.sound'

export function teamSoundOn(): boolean {
  try {
    return window.localStorage.getItem(SOUND_KEY) !== '0'
  } catch {
    return true
  }
}

export function setTeamSoundOn(on: boolean): void {
  try {
    window.localStorage.setItem(SOUND_KEY, on ? '1' : '0')
  } catch {
    // egal
  }
  if (!on) stopTeamSpeech()
}
