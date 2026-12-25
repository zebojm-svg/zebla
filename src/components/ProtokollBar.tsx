import { useEffect, useState } from 'react'
import { useI18n } from '../i18n/I18nContext'
import {
  clearProtokoll,
  downloadProtokoll,
  onProtokollChange,
  protokollCount,
  protokollOn,
  setProtokollOn,
} from '../lib/protokoll'

/** Kleine Leiste unten links, solange das Protokoll läuft. */
export function ProtokollBar() {
  const { t } = useI18n()
  const [, setTick] = useState(0)
  useEffect(() => onProtokollChange(() => setTick((n) => n + 1)), [])
  // Im eingebetteten Abspielen (Editor) zeigt nur die äussere Seite die Leiste.
  if (!protokollOn() || window.self !== window.top) return null
  return (
    <div className="protokoll-bar" role="status">
      <span className="protokoll-dot" aria-hidden />
      <span>{t('protokoll.running', { n: protokollCount() })}</span>
      <button type="button" className="btn btn-secondary btn-sm" onClick={downloadProtokoll}>
        {t('protokoll.download')}
      </button>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => {
          if (window.confirm(t('protokoll.clearConfirm'))) clearProtokoll()
        }}
      >
        {t('protokoll.clear')}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProtokollOn(false)}>
        {t('protokoll.off')}
      </button>
    </div>
  )
}
