import { useState } from 'react'
import { api } from '../api/client'

/** Einmal für alle schon gespeicherten Bilder. Danach sind die alten Geschichten schnell. */
export function ImageThumbAdmin() {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')

  const run = async () => {
    setBusy(true)
    setError('')
    setNote('Kleine Vorschaubilder …')
    let cursor: string | undefined
    let made = 0
    try {
      for (let step = 0; step < 400; step++) {
        const result = await api.imageThumbs.backfill(cursor)
        made += result.made
        setNote(
          result.done
            ? `Fertig. ${made} neue kleine Bilder.`
            : `Kleine Bilder: ${made} neu …`,
        )
        if (result.done || !result.cursor) break
        if (result.cursor === cursor && result.made === 0) break
        cursor = result.cursor
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Die Vorschaubilder sind fehlgeschlagen.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel" style={{ padding: '1.25rem', marginTop: '1rem' }}>
      <h2>Kleine Vorschaubilder</h2>
      <p className="muted">
        Einmal für alle alten Bilder. Danach laden Übersicht, Bilder-Seite, Figuren und Orte die kleine Fassung.
        Abspielen nimmt die mittlere Fassung, nicht das grosse Bild. Die Park-Geschichte kommt zuerst.
      </p>
      {error ? <p className="alert alert-error">{error}</p> : null}
      {note ? <p className="muted">{note}</p> : null}
      <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void run()}>
        {busy ? '…' : 'Kleine Vorschaubilder nachholen'}
      </button>
    </section>
  )
}
