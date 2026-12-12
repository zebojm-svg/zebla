import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { staleVoiceLineIds } from '../../shared/voice-stamp'

type Props = {
  dialog: Dialog
  disabled?: boolean
  onDialog: (dialog: Dialog) => void
}

/** Spricht nur Zeilen neu, deren gespeicherte Stimme fehlt oder nicht zur Person passt. */
export function VoiceAlignButton({ dialog, disabled, onDialog }: Props) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const left = staleVoiceLineIds(dialog).length
  if (left === 0 && !note && !busy) return null

  const align = async () => {
    setBusy(true)
    setNote('')
    let current = dialog
    let followUp = false
    try {
      for (let step = 0; step < 40; step++) {
        const ids = staleVoiceLineIds(current)
        if (ids.length === 0) break
        const result = await api.tts.ensureAll(current.id, undefined, {
          force: true,
          lineIds: ids.slice(0, 3),
          followUp,
        })
        followUp = true
        current = result.dialog
        onDialog(current)
        if (result.generated === 0) {
          setNote('Diese Zeilen liessen sich nicht neu sprechen.')
          break
        }
      }
    } catch (err) {
      setNote(err instanceof Error ? err.message : 'Stimmen liessen sich nicht angleichen.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="voice-align">
      {left > 0 ? (
        <button
          type="button"
          className="btn btn-secondary"
          disabled={disabled || busy}
          onClick={() => void align()}
        >
          {busy ? 'Stimmen werden angeglichen …' : `Stimmen angleichen (${left} Zeilen)`}
        </button>
      ) : null}
      {note ? <p className="muted">{note}</p> : null}
    </div>
  )
}
