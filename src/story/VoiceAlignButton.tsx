import { useState } from 'react'
import type { Dialog } from '../types'
import { slowPaceHints } from '../../shared/tts-pace'
import { staleVoiceLineIds } from '../../shared/voice-stamp'
import { runAudioEnsurePass } from './runAudioEnsurePass'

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
  const slow = slowPaceHints(dialog)
  if (left === 0 && !note && !busy && slow.length === 0) return null

  const align = async () => {
    setBusy(true)
    setNote('')
    try {
      const result = await runAudioEnsurePass({
        dialog,
        force: true,
        lineIds: staleVoiceLineIds(dialog),
        onDialog,
      })
      const hints = slowPaceHints(result.dialog)
      if (result.message) setNote(result.message)
      else if (hints.length) setNote(hints.join(' '))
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
      {slow.length && !note ? <p className="muted">{slow.join(' ')}</p> : null}
      {note ? <p className="muted">{note}</p> : null}
    </div>
  )
}
