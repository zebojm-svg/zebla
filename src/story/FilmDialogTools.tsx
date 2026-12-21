import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { inferDialogLineKind } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { shownSpeaker } from '../i18n/shownSpeaker'
import { lineGermanText } from '../../shared/film-dialog-native'
import { timesPrice } from '../../shared/price-table'
import { formatCostAbout } from '../lib/costEstimates'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { canReadAloud, readAloud, type ReadItem } from './readAloud'
import { shotLabel } from './shotLabel'
import type { DialogRegie } from './dialogRegie'

type Props = {
  dialog: Dialog
  regie: DialogRegie
  disabled?: boolean
  onUpdated: (dialog: Dialog) => void
  onReading: (lineId: string) => void
}

/** Vorlesen (nur Dialog oder mit Regie) und «Mit KI korrigieren» oben im Tab «Dialog». */
export function FilmDialogTools({ dialog, regie, disabled, onUpdated, onReading }: Props) {
  const { t } = useI18n()
  const [withRegie, setWithRegie] = useState(true)
  const [reading, setReading] = useState(false)
  const [wish, setWish] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const stopRef = useRef<(() => void) | null>(null)
  const { pending, confirm, close } = useCostConfirm()

  useEffect(() => () => stopRef.current?.(), [])

  const items = (): ReadItem[] => {
    const out: ReadItem[] = []
    const narrator = t('chrome.narrator')
    const regieWord = t('dialog.regieWord')
    for (const section of dialog.sections) {
      for (const line of section.lines) {
        const info = regie.byLine.get(line.id)
        if (withRegie && info?.sceneStart?.seeDe) {
          out.push({ lineId: line.id, who: regieWord, text: info.sceneStart.seeDe })
        }
        const text = lineGermanText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()
        const kind = inferDialogLineKind(line)
        const who =
          kind === 'speech'
            ? `${shownSpeaker(line.speaker, narrator)}${line.thought ? ` ${t('dialog.inThought')}` : ''}`
            : kind === 'action'
              ? regieWord
              : narrator
        if (text) out.push({ lineId: line.id, who, text })
        if (withRegie) {
          const bits = [info?.viewDe, info?.shot ? shotLabel(info.shot, t) : '', line.cueImage, line.cueSound]
            .map((bit) => (bit || '').trim())
            .filter(Boolean)
          if (bits.length) out.push({ lineId: line.id, who: regieWord, text: bits.join('. ') })
        }
      }
    }
    return out
  }

  const start = () => {
    stopRef.current?.()
    setReading(true)
    stopRef.current = readAloud(items(), dialog.sourceLanguage || 'de', onReading, () => {
      setReading(false)
      onReading('')
      stopRef.current = null
    })
  }

  const stop = () => stopRef.current?.()

  const fix = async () => {
    const cost = formatCostAbout(timesPrice(1, 'textFlash'), t)
    const ok = await confirm({
      title: t('dialog.fixTitle'),
      description: wish.trim() ? t('dialog.fixCostWish') : t('dialog.fixCostNatural'),
      items: [{ label: t('dialog.fixTitle'), amount: cost }],
      totalHint: cost,
    })
    if (!ok) return
    setBusy(true)
    setError('')
    setNote('')
    try {
      const { dialog: next, changed } = await api.ai.naturalDialog(dialog.id, wish)
      onUpdated(next)
      setNote(t('dialog.fixDone', { n: changed ?? 0 }))
      setWish('')
    } catch (err) {
      setError(err instanceof Error ? err.message : t('dialog.fixFail'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel film-dialog-tools">
      <div className="film-dialog-tool">
        <h2>{t('dialog.listenTitle')}</h2>
        {canReadAloud() ? (
          <div className="button-row">
            {reading ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={stop}>
                ■ {t('dialog.stop')}
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-sm" onClick={start}>
                ▶ {t('dialog.listen')}
              </button>
            )}
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={withRegie}
                disabled={reading}
                onChange={(event) => setWithRegie(event.target.checked)}
              />
              {t('dialog.withRegie')}
            </label>
          </div>
        ) : (
          <p className="muted">{t('dialog.noVoice')}</p>
        )}
        <p className="muted film-dialog-hint">{t('dialog.listenHint')}</p>
      </div>
      <div className="film-dialog-tool">
        <h2>{t('dialog.fixTitle')}</h2>
        <textarea
          rows={2}
          value={wish}
          disabled={busy || disabled}
          placeholder={t('dialog.fixPlaceholder')}
          onChange={(event) => setWish(event.target.value)}
        />
        <div className="button-row">
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy || disabled} onClick={() => void fix()}>
            {busy ? t('editor.thinking') : wish.trim() ? t('dialog.fixWish') : t('dialog.fixNatural')}
          </button>
          <span className="muted">{formatCostAbout(timesPrice(1, 'textFlash'), t)}</span>
        </div>
        {note ? <p className="alert alert-info">{note}</p> : null}
        {error ? <p className="alert alert-error">{error}</p> : null}
      </div>
      {pending ? (
        <CostConfirmDialog estimate={pending.estimate} onConfirm={() => close(true)} onCancel={() => close(false)} />
      ) : null}
    </section>
  )
}
