import { FOLEY_KINDS, FOLEY_NONE, foleyForPicture, foleyLabel, type FoleyKind } from '../../shared/film-scene-foley'
import { useI18n } from '../i18n/I18nContext'
import type { MessageKey } from '../i18n/messages'

const FOLEY_KEY: Record<FoleyKind, MessageKey> = {
  fill: 'foley.fill',
  whistle: 'foley.whistle',
  pour: 'foley.pour',
  knock: 'foley.knock',
  crackle: 'foley.crackle',
  steps: 'foley.steps',
  doorOpen: 'foley.doorOpen',
  doorClose: 'foley.doorClose',
  birds: 'foley.birds',
  wind: 'foley.wind',
  rain: 'foley.rain',
  water: 'foley.water',
  ducks: 'foley.ducks',
  dog: 'foley.dog',
  cat: 'foley.cat',
  phone: 'foley.phone',
  buzz: 'foley.buzz',
  keys: 'foley.keys',
  shopBell: 'foley.shopBell',
  car: 'foley.car',
  dishes: 'foley.dishes',
  laugh: 'foley.laugh',
  children: 'foley.children',
  thought: 'foley.thought',
}

export function shownFoleyName(kind: FoleyKind, t: (key: MessageKey) => string): string {
  return t(FOLEY_KEY[kind])
}

export function foleyChoice(soundCue: string | undefined, heard: string): FoleyKind | 'off' | 'auto' {
  const cue = (soundCue || '').trim()
  if (cue === FOLEY_NONE) return 'off'
  const events = foleyForPicture(cue, heard)
  if (!events.length) return 'auto'
  if (events.length === 1 && foleyLabel(events[0]!) === cue) return events[0]!
  return events[0] ?? 'auto'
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
  const current =
    value === 'off'
      ? t('slideshow.soundNone')
      : value === 'auto'
        ? t('slideshow.soundAuto')
        : shownFoleyName(value, t)
  return (
    <label className="foley-chip">
      <span>{t('slideshow.sound')}</span>
      <select
        aria-label={t('slideshow.sound')}
        title={current}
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
        {FOLEY_KINDS.filter((kind) => kind !== 'thought').map((kind) => (
          <option key={kind} value={kind}>
            {shownFoleyName(kind, t)}
          </option>
        ))}
      </select>
    </label>
  )
}
