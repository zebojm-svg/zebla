import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { FOLEY_KINDS, foleyLabel } from '../../shared/film-scene-foley'
import { MUSIC_PIECES, ROOM_PIECES } from '../../shared/sound-library'

type Status = {
  elevenLabs: boolean
  music: Record<string, boolean>
  foley: Record<string, boolean>
  room: Record<string, boolean>
}

export function SoundLibraryAdmin() {
  const [status, setStatus] = useState<Status | null>(null)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState('')

  const reload = () => {
    api.soundLibrary
      .status()
      .then(setStatus)
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Bibliothek lässt sich nicht lesen.'))
  }

  useEffect(() => {
    reload()
  }, [])

  const make = async (slot: 'music' | 'foley' | 'room', id: string) => {
    setBusy(`${slot}:${id}`)
    setError('')
    setNote('')
    try {
      await api.soundLibrary.make(slot, id)
      setNote('Gespeichert. Das Stück gilt für alle Filme.')
      reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das Stück ist fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const makeMissing = async (slot: 'music' | 'foley' | 'room', ids: string[]) => {
    if (!status) return
    const have = status[slot]
    for (const id of ids) {
      if (have[id]) continue
      await make(slot, id)
    }
  }

  return (
    <section className="panel" style={{ padding: '1.25rem', marginTop: '1rem' }}>
      <h2>Musik und Geräusche</h2>
      <p className="muted">Einmal für alle Filme. Ein Film kostet dafür nichts. Lieber still als ein künstlicher Ton.</p>
      {status && !status.elevenLabs ? (
        <p className="alert alert-warn">Der Schlüssel für die Geräusche fehlt. Ohne ihn bleibt es still.</p>
      ) : null}
      {error ? <p className="alert alert-error">{error}</p> : null}
      {note ? <p className="alert alert-success">{note}</p> : null}

      <p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={Boolean(busy)}
          onClick={() => void makeMissing('music', MUSIC_PIECES.map((item) => item.id))}
        >
          Fehlende Musik erzeugen
        </button>
      </p>
      <ul>
        {MUSIC_PIECES.map((item) => (
          <li key={item.id}>
            {item.label} {status?.music[item.id] ? '— da' : '— fehlt'}{' '}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy)}
              onClick={() => void make('music', item.id)}
            >
              {busy === `music:${item.id}` ? '…' : 'neu'}
            </button>
          </li>
        ))}
      </ul>

      <p>
        <button
          type="button"
          className="btn btn-primary"
          disabled={Boolean(busy) || status?.elevenLabs === false}
          onClick={() =>
            void makeMissing(
              'room',
              ROOM_PIECES.map((item) => item.id),
            ).then(() => makeMissing('foley', [...FOLEY_KINDS]))
          }
        >
          Fehlende Geräusche erzeugen
        </button>
      </p>
      <ul>
        {ROOM_PIECES.map((item) => (
          <li key={item.id}>
            {item.label} {status?.room[item.id] ? '— da' : '— fehlt'}{' '}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy) || status?.elevenLabs === false}
              onClick={() => void make('room', item.id)}
            >
              {busy === `room:${item.id}` ? '…' : 'neu'}
            </button>
          </li>
        ))}
        {FOLEY_KINDS.map((kind) => (
          <li key={kind}>
            {foleyLabel(kind)} {status?.foley[kind] ? '— da' : '— fehlt'}{' '}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={Boolean(busy) || status?.elevenLabs === false}
              onClick={() => void make('foley', kind)}
            >
              {busy === `foley:${kind}` ? '…' : 'neu'}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
