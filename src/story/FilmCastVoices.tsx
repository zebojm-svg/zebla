import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { isGroupSpeaker } from '../../shared/types'
import {
  genderFromKnownName,
  lookupSpeakerRecord,
  matchSpeakerName,
  speakerGender,
  uniqueSpeakersInDialog,
} from '../../shared/speakers'
import { voiceChoicesForLanguage } from '../../shared/voice-options'
import { speechLineIds } from '../../shared/tts-batch'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import {
  decideVoiceProbe,
  isTtsQuotaError,
  nextGoogleProbeAt,
  probeNow,
  TTS_QUOTA_COOLDOWN_MS,
  TTS_QUOTA_MSG,
  ttsUserError,
  voiceProbeCacheKey,
  type ProbeSample,
} from '../../shared/voice-probe'

type ElevenChoice = Awaited<ReturnType<typeof api.tts.elevenVoices>>['voices'][number]

const AGE_DE: Record<string, string> = { young: 'jung', middle_aged: 'mittel', old: 'älter' }

function elevenLabel(voice: ElevenChoice, usedBy: string[]): string {
  const bits = [voice.name.split(/\s+[-–—]\s+/)[0]]
  if (AGE_DE[voice.age]) bits.push(AGE_DE[voice.age])
  if (voice.descriptive) bits.push(voice.descriptive)
  if (voice.narrator) bits.push('Erzählstimme')
  const label = bits.join(' · ')
  return usedBy.length ? `${label} (schon: ${usedBy.join(', ')})` : label
}

/** Welche Stimme hat diese Figur zuletzt gesprochen (aus der gespeicherten Zeile)? */
function heardVoice(dialog: Dialog, speaker: string): string {
  for (const section of dialog.sections) {
    for (const line of section.lines) {
      if (!matchSpeakerName(line.speaker, speaker)) continue
      if (line.audioVoice?.engine === 'elevenlabs' && line.audioVoice.voiceLabel) {
        return line.audioVoice.voiceLabel.split(',')[0].split(/\s+[-–—]\s+/)[0]
      }
    }
  }
  return ''
}

type Props = {
  dialog: Dialog
  disabled?: boolean
  onDialogUpdated: (dialog: Dialog) => void
}

export function FilmCastVoices({ dialog, disabled, onDialogUpdated }: Props) {
  const speakers = uniqueSpeakersInDialog(dialog)
  const voices = [...voiceChoicesForLanguage(dialog.targetLanguage)].sort((a, b) => {
    if (a.gender === b.gender) return a.label.localeCompare(b.label, 'de')
    return a.gender === 'male' ? -1 : 1
  })
  const [busy, setBusy] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const previewRef = useRef<HTMLAudioElement | null>(null)
  const objectUrlRef = useRef<string | null>(null)
  const cacheRef = useRef<Map<string, ProbeSample>>(new Map())
  const quotaUntilRef = useRef(0)
  const lastFetchAtRef = useRef(0)
  const runIdRef = useRef(0)
  const elevenOn = dialog.speechEngine !== 'google'
  const [eleven, setEleven] = useState<ElevenChoice[] | null>(null)
  /** Gewählt, aber noch nicht übernommen: erst anhören, dann neu sprechen. */
  const [pending, setPending] = useState<Record<string, string>>({})

  useEffect(() => {
    if (!elevenOn) return
    let cancelled = false
    api.tts
      .elevenVoices(dialog.targetLanguage)
      .then((res) => {
        if (!cancelled) setEleven(res.ready && res.voices.length ? res.voices : [])
      })
      .catch(() => {
        if (!cancelled) setEleven([])
      })
    return () => {
      cancelled = true
    }
  }, [elevenOn, dialog.targetLanguage])

  const stopPreview = () => {
    const el = previewRef.current
    if (el) {
      el.onended = null
      el.onerror = null
      el.pause()
      el.removeAttribute('src')
      el.load()
      previewRef.current = null
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current)
      objectUrlRef.current = null
    }
  }

  useEffect(() => {
    return () => {
      runIdRef.current += 1
      stopPreview()
    }
  }, [])

  const playSample = (sample: ProbeSample) => {
    stopPreview()
    const binary = atob(sample.audioBase64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const blob = new Blob([bytes], { type: sample.mimeType || 'audio/mpeg' })
    const url = URL.createObjectURL(blob)
    objectUrlRef.current = url
    const el = new Audio(url)
    el.setAttribute('playsinline', 'true')
    previewRef.current = el
    el.onended = () => {
      if (previewRef.current === el) stopPreview()
    }
    el.onerror = () => {
      if (previewRef.current === el) stopPreview()
    }
    void el.play().catch(() => {
      setStatus('Probe konnte nicht abgespielt werden. Nochmal Probe drücken.')
      if (previewRef.current === el) stopPreview()
    })
  }

  /** Hörprobe von ElevenLabs: eine Datei im Netz, kostet nichts. */
  const playUrl = (url: string) => {
    stopPreview()
    const el = new Audio(url)
    el.setAttribute('playsinline', 'true')
    previewRef.current = el
    el.onended = () => {
      if (previewRef.current === el) stopPreview()
    }
    void el.play().catch(() => {
      setStatus('Probe konnte nicht abgespielt werden. Nochmal Probe drücken.')
      if (previewRef.current === el) stopPreview()
    })
  }

  const saveElevenVoice = async (speaker: string, voice: ElevenChoice | null) => {
    setBusy(`save-${speaker}`)
    setStatus('')
    try {
      const profiles = { ...(dialog.speakerProfiles ?? {}) }
      const key = Object.keys(profiles).find((name) => matchSpeakerName(name, speaker)) ?? speaker
      const prev = { ...(profiles[key] ?? {}) }
      delete prev.elevenVoiceId
      delete prev.elevenVoiceName
      profiles[key] = voice
        ? { ...prev, gender: voice.gender, elevenVoiceId: voice.id, elevenVoiceName: voice.name }
        : prev
      const { dialog: next } = await api.dialogs.update(dialog.id, { speakerProfiles: profiles })
      onDialogUpdated(next)
      setPending((p) => {
        const rest = { ...p }
        delete rest[speaker]
        return rest
      })
      const spoken = await runAudioEnsurePass({
        dialog: next,
        force: true,
        lineIds: speechLineIds(next, speaker),
        onDialog: onDialogUpdated,
      })
      onDialogUpdated(spoken.dialog)
      setStatus(
        spoken.capped
          ? spoken.message
          : `${speaker} spricht jetzt mit ${voice ? voice.name : 'der automatischen Stimme'}.`,
      )
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Stimme konnte nicht gespeichert werden.'
      setStatus(ttsUserError(raw))
    } finally {
      setBusy(null)
    }
  }

  const playPreview = async (
    speaker: string,
    voiceName: string,
    gender: 'male' | 'female',
  ) => {
    const runId = ++runIdRef.current
    setBusy(`probe-${speaker}`)
    setStatus('')
    stopPreview()
    try {
      const key = voiceProbeCacheKey(voiceName, gender, dialog.targetLanguage)
      const decision = decideVoiceProbe({
        cache: cacheRef.current,
        key,
        now: probeNow(),
        quotaUntil: quotaUntilRef.current,
      })
      if (decision.action === 'play-cache') {
        playSample(decision.sample)
        return
      }
      if (decision.action === 'wait-quota') {
        setStatus(decision.message)
        return
      }
      const waitMs = nextGoogleProbeAt(lastFetchAtRef.current, probeNow())
      if (waitMs > 0) await new Promise((resolve) => window.setTimeout(resolve, waitMs))
      if (runId !== runIdRef.current) return
      lastFetchAtRef.current = probeNow()
      const { audioBase64, mimeType } = await api.tts.preview({
        dialogId: dialog.id,
        speaker,
        voiceName,
        gender,
      })
      if (runId !== runIdRef.current) return
      const sample: ProbeSample = {
        audioBase64,
        mimeType: mimeType || 'audio/mpeg',
      }
      cacheRef.current.set(key, sample)
      playSample(sample)
    } catch (err) {
      if (runId !== runIdRef.current) return
      const raw = err instanceof Error ? err.message : 'Probe fehlgeschlagen.'
      const msg = ttsUserError(raw)
      if (isTtsQuotaError(raw) || msg === TTS_QUOTA_MSG) {
        quotaUntilRef.current = probeNow() + TTS_QUOTA_COOLDOWN_MS
      }
      setStatus(msg)
      stopPreview()
    } finally {
      if (runId === runIdRef.current) setBusy(null)
    }
  }

  const saveVoice = async (
    speaker: string,
    voiceName: string,
    gender: 'male' | 'female',
  ) => {
    setBusy(`save-${speaker}`)
    setStatus('')
    try {
      const profiles = { ...(dialog.speakerProfiles ?? {}) }
      profiles[speaker] = {
        ...(profiles[speaker] ?? {}),
        gender,
        voiceName,
      }
      const characterBible = dialog.characterBible?.map((c) =>
        matchSpeakerName(c.name, speaker) ? { ...c, gender, voiceName } : c,
      )
      const speakerVoices = {
        ...(dialog.speakerVoices ?? {}),
        [speaker]: {
          ...(lookupSpeakerRecord(dialog.speakerVoices, speaker) ?? {}),
          gender,
          voiceName,
        },
      }
      const { dialog: next } = await api.dialogs.update(dialog.id, {
        speakerProfiles: profiles,
        characterBible,
        speakerVoices,
      })
      const spoken = await runAudioEnsurePass({
        dialog: next,
        force: true,
        lineIds: speechLineIds(next, speaker),
        onDialog: onDialogUpdated,
      })
      onDialogUpdated(spoken.dialog)
      setStatus(
        spoken.capped
          ? spoken.message
          : `Stimme für ${speaker} gespeichert und neu gesprochen.`,
      )
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Stimme konnte nicht gespeichert werden.'
      setStatus(ttsUserError(raw))
    } finally {
      setBusy(null)
    }
  }

  if (speakers.length === 0) return null

  if (elevenOn && eleven && eleven.length > 0) {
    const people = speakers.filter((name) => !isGroupSpeaker(name))
    const chosenOf = (name: string) =>
      lookupSpeakerRecord(dialog.speakerProfiles, name)?.elevenVoiceId?.trim() || ''
    return (
      <details className="film-cast-voices" open>
        <summary>Stimmen anpassen</summary>
        <p className="muted">
          Muttersprachliche Stimmen von ElevenLabs. Wähle eine Stimme, hör die Probe (gratis) und drück
          «Übernehmen»: Dann werden nur die Zeilen dieser Figur neu gesprochen. «Automatisch» lässt Zebla
          wählen.
        </p>
        {status ? <p className="film-cast-voices-status">{status}</p> : null}
        <div className="film-cast-voices-grid">
          {people.map((speaker) => {
            const chosen = chosenOf(speaker)
            const value = pending[speaker] ?? chosen
            const picked = eleven.find((v) => v.id === value) ?? null
            const heard = heardVoice(dialog, speaker)
            const usedBy = (id: string) =>
              people.filter((other) => other !== speaker && chosenOf(other) === id)
            const changed = (pending[speaker] ?? chosen) !== chosen
            return (
              <article key={speaker} className="film-cast-voice-card">
                <h3>
                  {speaker}{' '}
                  <span className="muted">
                    {picked
                      ? picked.gender === 'female'
                        ? 'weiblich'
                        : 'männlich'
                      : heard
                        ? `jetzt: ${heard}`
                        : 'automatisch'}
                  </span>
                </h3>
                <div className="film-cast-voice-row">
                  <select
                    className="input"
                    value={value}
                    disabled={disabled || !!busy}
                    onChange={(e) => {
                      const id = e.target.value
                      setPending((p) => ({ ...p, [speaker]: id }))
                      const voice = eleven.find((v) => v.id === id)
                      if (voice?.previewUrl) playUrl(voice.previewUrl)
                    }}
                  >
                    <option value="">Automatisch{heard ? ` (${heard})` : ''}</option>
                    {(['female', 'male'] as const).map((g) => (
                      <optgroup key={g} label={g === 'female' ? 'Frauenstimmen' : 'Männerstimmen'}>
                        {eleven
                          .filter((v) => v.gender === g)
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {elevenLabel(v, usedBy(v.id))}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={disabled || !!busy || !picked?.previewUrl}
                    onClick={() => picked?.previewUrl && playUrl(picked.previewUrl)}
                  >
                    Probe hören
                  </button>
                  {changed && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={disabled || !!busy}
                      onClick={() => void saveElevenVoice(speaker, picked)}
                    >
                      {busy === `save-${speaker}` ? '…' : 'Übernehmen'}
                    </button>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      </details>
    )
  }

  return (
    <details className="film-cast-voices">
      <summary>Stimmen anpassen</summary>
      <p className="muted">
        Jederzeit Probe hören und eine Stimme wählen. Jungennamen bleiben männlich. Erzähler
        bekommt hier eine eigene Stimme — Handlung bleibt still.
      </p>
      {status ? <p className="film-cast-voices-status">{status}</p> : null}
      <div className="film-cast-voices-grid">
        {speakers.map((speaker) => {
          const assigned = lookupSpeakerRecord(dialog.speakerVoices, speaker)
          const chosen = lookupSpeakerRecord(dialog.speakerProfiles, speaker)
          const gender = speakerGender(dialog, speaker) ?? assigned?.gender ?? 'male'
          const current = chosen?.voiceName || assigned?.voiceName || ''
          // Nur sichere Jungennamen sind auf Männerstimmen fest. Sonst darf man jede Stimme wählen.
          const shown =
            genderFromKnownName(speaker) === 'male' ? voices.filter((v) => v.gender === 'male') : voices
          const options = shown.length > 0 ? shown : voices
          const selected = options.find((v) => v.name === current) ?? options[0]
          return (
            <article key={speaker} className="film-cast-voice-card">
              <h3>
                {speaker}{' '}
                <span className="muted">{gender === 'male' ? 'männlich' : 'weiblich'}</span>
              </h3>
              <div className="film-cast-voice-row">
                <select
                  className="input"
                  value={selected?.name ?? ''}
                  disabled={disabled || !!busy}
                  onChange={(e) => {
                    const voice = options.find((v) => v.name === e.target.value)
                    if (voice) void saveVoice(speaker, voice.name, voice.gender)
                  }}
                >
                  {(['female', 'male'] as const).map((g) => {
                    const group = options.filter((v) => v.gender === g)
                    if (!group.length) return null
                    return (
                      <optgroup key={g} label={g === 'female' ? 'Frauenstimmen' : 'Männerstimmen'}>
                        {group.map((v) => (
                          <option key={v.name} value={v.name}>
                            {v.label}
                          </option>
                        ))}
                      </optgroup>
                    )
                  })}
                </select>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={disabled || !!busy || !selected}
                  onClick={() =>
                    selected && void playPreview(speaker, selected.name, selected.gender)
                  }
                >
                  {busy === `probe-${speaker}` ? '…' : 'Probe hören'}
                </button>
              </div>
            </article>
          )
        })}
      </div>
    </details>
  )
}
