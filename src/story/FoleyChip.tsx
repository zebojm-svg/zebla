import { FOLEY_KINDS, FOLEY_NONE, foleyEventsFromText, foleyLabel, type FoleyKind } from '../../shared/film-scene-foley'
import { useI18n } from '../i18n/I18nContext'

export function foleyChoice(soundCue: string | undefined, heard: string): FoleyKind | 'off' | 'auto' {
  const cue = (soundCue || '').trim()
  if (cue === FOLEY_NONE) return 'off'
  const fromCue = foleyEventsFromText(cue)
  if (fromCue.length === 1 && foleyLabel(fromCue[0]!) === cue) return fromCue[0]!
  if (!cue) return foleyEventsFromText(heard)[0] ?? 'auto'
  return fromCue[0] ?? foleyEventsFromText(heard)[0] ?? 'auto'
}

export function FoleyChip({
  soundCue,
  heard,
  disabled,
  onChange,
}: {
  soundCue?: string
  heard: string
  disabled?: boolean
  onChange: (soundCue: string) => void
}) {
  const { t } = useI18n()
  const value = foleyChoice(soundCue, heard)
  return (
    <label className="foley-chip">
      <span>{t('slideshow.sound')}</span>
      <select
        aria-label={t('slideshow.sound')}
        disabled={disabled}
        value={value === 'auto' ? '' : value}
        onChange={(e) => {
          const next = e.target.value
          if (next === 'off') onChange(FOLEY_NONE)
          else if (!next) onChange('')
          else onChange(foleyLabel(next as FoleyKind))
        }}
      >
        <option value="">{t('slideshow.soundAuto')}</option>
        <option value="off">{t('slideshow.soundNone')}</option>
        {FOLEY_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {foleyLabel(kind)}
          </option>
        ))}
      </select>
    </label>
  )
}
