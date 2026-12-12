import { useState } from 'react'

type FieldProps = {
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}

/** Kleines Feld neben «Nochmals». Der Satz geht als erste Anweisung an die Bild-KI. */
export function RedoFix({ value, disabled, onChange }: FieldProps) {
  return (
    <input
      className="input redo-fix-input"
      type="text"
      value={value}
      maxLength={400}
      disabled={disabled}
      placeholder="Was stimmt nicht? (optional)"
      aria-label="Was stimmt nicht? (optional)"
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

type StripProps = {
  disabled?: boolean
  onRedo: (note: string) => Promise<void>
}

/** «Nochmals» und das Feld, für eine Figur oder einen Ort in der Reihe. */
export function StripRedo({ disabled, onRedo }: StripProps) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="redo-fix">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disabled || busy}
        onClick={() => {
          setBusy(true)
          void onRedo(note).finally(() => setBusy(false))
        }}
      >
        Nochmals
      </button>
      <RedoFix value={note} disabled={disabled || busy} onChange={setNote} />
    </div>
  )
}
