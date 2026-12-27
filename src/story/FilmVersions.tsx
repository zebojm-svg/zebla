import { useEffect, useState } from 'react'
import { api } from '../api/client'

type Version = { id: string; label: string; createdAt: string; auto: boolean }

const when = (iso: string) =>
  new Date(iso).toLocaleString('de-CH', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Versionen einer Folge: jetzt sichern, Liste, zurückholen. */
export function FilmVersions({ dialogId }: { dialogId: string }) {
  const [open, setOpen] = useState(false)
  const [versions, setVersions] = useState<Version[]>([])
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    let cancel = false
    api.ai
      .dialogVersions(dialogId, 'list')
      .then((result) => {
        if (!cancel) setVersions(result.versions)
      })
      .catch((err) => {
        if (!cancel) setError(err instanceof Error ? err.message : 'Die Versionen lassen sich nicht laden.')
      })
    return () => {
      cancel = true
    }
  }, [open, dialogId])

  const act = async (action: 'save' | 'restore' | 'delete', extra: { versionId?: string; label?: string } = {}) => {
    setBusy(true)
    setError('')
    try {
      const result = await api.ai.dialogVersions(dialogId, action, extra)
      setVersions(result.versions)
      if (action === 'save') setLabel('')
      // Nach dem Zurückholen alles frisch laden, damit keine Seite den alten Stand weiter bearbeitet.
      if (action === 'restore') window.location.reload()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Das hat nicht geklappt.')
    } finally {
      setBusy(false)
    }
  }

  const restore = (version: Version) => {
    const ok = window.confirm(
      `Version «${version.label}» vom ${when(version.createdAt)} zurückholen?\n\nDer jetzige Stand wird vorher automatisch als Version gesichert.`,
    )
    if (ok) void act('restore', { versionId: version.id })
  }

  return (
    <div className="film-versions">
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        data-daron="versionen"
        onClick={() => setOpen((value) => !value)}
        title="Versionen: Stand sichern und zurückholen"
        aria-expanded={open}
      >
        🕘 Versionen
      </button>
      {open ? (
        <div className="film-versions-panel" role="dialog" aria-label="Versionen">
          <div className="film-versions-save">
            <input
              value={label}
              placeholder="Name, z. B. «vor den Nahaufnahmen»"
              onChange={(event) => setLabel(event.target.value)}
              disabled={busy}
            />
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void act('save', { label })}>
              Jetzt sichern
            </button>
          </div>
          {versions.length ? (
            <ul>
              {versions.map((version) => (
                <li key={version.id}>
                  <span>
                    <b>{version.label}</b> <span className="muted">· {when(version.createdAt)}{version.auto ? ' · automatisch' : ''}</span>
                  </span>
                  <span className="film-versions-actions">
                    <button type="button" className="btn btn-small" disabled={busy} onClick={() => restore(version)}>
                      Zurückholen
                    </button>
                    <button
                      type="button"
                      className="btn btn-small btn-ghost"
                      disabled={busy}
                      onClick={() => void act('delete', { versionId: version.id })}
                      aria-label="Version löschen"
                      title="Version löschen"
                    >
                      ×
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Noch keine Version gesichert.</p>
          )}
          {error ? <p className="redo-fix-error">{error}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
