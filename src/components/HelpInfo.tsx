import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import type { MessageKey } from '../i18n/messages'

export type HelpTopic =
  | 'makeDialog'
  | 'natural'
  | 'target'
  | 'prepare'
  | 'paint'
  | 'mimic'
  | 'living'
  | 'voices'
  | 'figureCard'
  | 'uploadBase'

const PARTS = ['what', 'out', 'choice', 'cost', 'ifNot'] as const

type Props = {
  topic: HelpTopic
  vars?: Record<string, string | number>
}

export function HelpInfo({ topic, vars }: Props) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const popId = useId()

  useEffect(() => {
    if (!open) return
    const onDoc = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <span className="help-info" ref={wrapRef}>
      <button
        type="button"
        className="help-info-btn"
        aria-expanded={open}
        aria-controls={popId}
        aria-label={t('help.label')}
        title={t('help.label')}
        onClick={() => setOpen((on) => !on)}
      >
        i
      </button>
      {open ? (
        <div className="help-info-pop" id={popId} role="dialog" aria-label={t('help.label')}>
          {PARTS.map((part) => (
            <p key={part}>{t(`help.${topic}.${part}` as MessageKey, vars)}</p>
          ))}
        </div>
      ) : null}
    </span>
  )
}
