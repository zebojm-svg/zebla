import { useState } from 'react'
import { useI18n } from '../i18n/I18nContext'

type FieldProps = {
  value: string
  disabled?: boolean
  onChange: (value: string) => void
}

/** Kleines Feld neben «Nochmals». Der Satz geht als erste Anweisung an die Bild-KI. */
export function RedoFix({ value, disabled, onChange }: FieldProps) {
  const { t } = useI18n()
  return (
    <input
      className="input redo-fix-input"
      type="text"
      value={value}
      maxLength={400}
      disabled={disabled}
      placeholder={t('board.wrong')}
      aria-label={t('board.wrong')}
      onChange={(event) => onChange(event.target.value)}
    />
  )
}

type StripProps = {
  disabled?: boolean
  onRedo: (note: string, onStart: () => void) => Promise<void>
}

/** «Nochmals» und das Feld. Ein zweiter Klick wartet, die Meldung steht unter dem Knopf. */
export function StripRedo({ disabled, onRedo }: StripProps) {
  const { t } = useI18n()
  const [note, setNote] = useState('')
  const [phase, setPhase] = useState<'idle' | 'wait' | 'run'>('idle')
  const [fault, setFault] = useState('')
  return (
    <div className="redo-fix">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        disabled={disabled || phase !== 'idle'}
        onClick={() => {
          const text = note
          setFault('')
          setPhase('wait')
          void onRedo(text, () => setPhase('run'))
            .then(() => {
              setNote('')
              setPhase('idle')
            })
            .catch((err) => {
              setFault(err instanceof Error ? err.message : 'Das Bild konnte nicht nochmals gemalt werden.')
              setPhase('idle')
            })
        }}
      >
        {phase === 'wait' ? t('board.waits') : t('board.again')}
      </button>
      {fault ? <p className="redo-fix-error">{fault}</p> : null}
      <RedoFix value={note} disabled={disabled || phase !== 'idle'} onChange={setNote} />
    </div>
  )
}
