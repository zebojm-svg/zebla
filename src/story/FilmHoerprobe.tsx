import { useState } from 'react'
import { api } from '../api/client'
import type { Dialog } from '../types'
import { CostConfirmDialog } from '../components/CostConfirmDialog'
import { useCostConfirm } from '../hooks/useCostConfirm'
import { formatCostAbout } from '../lib/costEstimates'
import { useI18n } from '../i18n/I18nContext'
import { PRICE_RAPPEN } from '../../shared/price-table'
import { HOERPROBE_RAPPEN, needsAudioCheck } from '../../shared/hoerprobe'
import { runAudioEnsurePass } from './runAudioEnsurePass'

type Props = { dialog: Dialog; onDialog: (dialog: Dialog) => void }

/** Hörprobe: eine KI hört jede Aufnahme an und meldet, was nicht wie die Zeile klingt. */
export function FilmHoerprobe({ dialog, onDialog }: Props) {
  const { t } = useI18n()
  const { pending: costPending, confirm: confirmCost, close: closeCost } = useCostConfirm()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const lines = dialog.sections.flatMap((section) => section.lines)
  const open = lines.filter((line) => needsAudioCheck(line) && (line.text ?? '').trim())
  const bad = lines.filter(
    (line) => line.audioUrl && line.audioCheck && !line.audioCheck.ok && !needsAudioCheck(line),
  )
  const checked = lines.filter((line) => line.audioUrl && line.audioCheck && !needsAudioCheck(line)).length

  const checkAll = async () => {
    if (!open.length) return
    const rappen = Math.max(1, Math.ceil(open.length * HOERPROBE_RAPPEN))
    const ok = await confirmCost({
      title: 'Hörprobe für alle Zeilen',
      description: `Eine KI hört ${open.length} Aufnahmen an und vergleicht sie mit den Zeilen.`,
      items: [{ label: `Hörprobe, ${open.length} Zeilen`, amount: formatCostAbout(rappen, t) }],
      totalHint: formatCostAbout(rappen, t),
    })
    if (!ok) return
    setError('')
    let done = 0
    try {
      for (let round = 0; round < 40; round++) {
        setBusy(`Höre an … ${done} von ${open.length}`)
        const result = await api.tts.audioCheck(dialog.id)
        onDialog(result.dialog)
        done += result.checked
        if (!result.left || !result.checked) break
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  const respeakBad = async () => {
    if (!bad.length) return
    const rappen = bad.length * PRICE_RAPPEN.voiceEleven
    const ok = await confirmCost({
      title: `${bad.length} Zeilen neu sprechen`,
      description: 'Die Zeilen werden mit dem Satz davor als Zusammenhang neu gesprochen und danach nochmals angehört.',
      items: [{ label: `${bad.length} Zeilen`, amount: formatCostAbout(rappen, t) }],
      totalHint: formatCostAbout(rappen, t),
    })
    if (!ok) return
    setBusy('Spreche neu und höre nach …')
    setError('')
    try {
      await runAudioEnsurePass({ dialog, force: true, lineIds: bad.map((line) => line.id), onDialog })
    } catch (err) {
      setError(err instanceof Error ? err.message : t('common.error'))
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="hoerprobe">
      <p className="muted">
        Eine KI hört jede neue Aufnahme an und vergleicht sie mit der Zeile, auch in Sprachen, die du selbst nicht kannst.
        Klingt etwas falsch, spricht Zebla die Zeile einmal neu. Bleibt sie falsch, steht sie hier und in der Abnahme.
      </p>
      <p>
        {checked} Aufnahmen geprüft{open.length ? `, ${open.length} noch ohne Hörprobe` : ''}
        {bad.length ? `, ${bad.length} klingen falsch` : ''}.
      </p>
      {bad.length ? (
        <ul className="hoerprobe-bad">
          {bad.map((line) => (
            <li key={line.id}>
              <strong>{line.speaker}:</strong> «{line.text}»
              <br />
              <span className="muted">
                Gehört: «{line.audioCheck?.heard}»{line.audioCheck?.lang ? ` (${line.audioCheck.lang})` : ''}. {line.audioCheck?.problem}
              </span>
              <br />
              <audio controls preload="none" src={line.audioUrl} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="button-row">
        {open.length ? (
          <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => void checkAll()}>
            Hörprobe für alle Zeilen · {formatCostAbout(Math.max(1, Math.ceil(open.length * HOERPROBE_RAPPEN)), t)}
          </button>
        ) : null}
        {bad.length ? (
          <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => void respeakBad()}>
            Diese {bad.length} neu sprechen · {formatCostAbout(bad.length * PRICE_RAPPEN.voiceEleven, t)}
          </button>
        ) : null}
      </div>
      {busy ? <p className="muted">{busy}</p> : null}
      {error ? <p className="alert alert-error">{error}</p> : null}
      {costPending ? (
        <CostConfirmDialog estimate={costPending.estimate} onConfirm={() => closeCost(true)} onCancel={() => closeCost(false)} />
      ) : null}
    </div>
  )
}
