import type { StoryMeta } from '../types'
import { useI18n } from '../i18n/I18nContext'
import { normalizeStoryMeta } from '../../shared/story-project'

type Props = {
  value: StoryMeta | null | undefined
  onChange: (next: StoryMeta) => void
  disabled?: boolean
  hideVoices?: boolean
}

export function StoryMetaSheet({ value, onChange, disabled, hideVoices }: Props) {
  const { t } = useI18n()
  const meta = normalizeStoryMeta(value)
  const set = (key: keyof StoryMeta, next: string) => {
    onChange({ ...meta, [key]: next })
  }

  return (
    <section className="panel story-meta-sheet">
      <h2>{t('story.box')}</h2>
      <div className="story-meta-grid">
        <label>
          {t('story.cast')}
          <textarea
            rows={2}
            disabled={disabled}
            value={meta.castNote}
            onChange={(e) => set('castNote', e.target.value)}
            placeholder={t('story.castPh')}
          />
        </label>
        {hideVoices ? null : (
        <label>
          {t('story.voices')}
          <textarea
            rows={2}
            disabled={disabled}
            value={meta.voicesNote}
            onChange={(e) => set('voicesNote', e.target.value)}
            placeholder={t('story.voicesPh')}
          />
        </label>
        )}
        <label>
          {t('story.rooms')}
          <textarea
            rows={2}
            disabled={disabled}
            value={meta.roomsNote}
            onChange={(e) => set('roomsNote', e.target.value)}
            placeholder={t('story.roomsPh')}
          />
        </label>
        <label>
          {t('story.look')}
          <textarea
            rows={2}
            disabled={disabled}
            value={meta.lookNote}
            onChange={(e) => set('lookNote', e.target.value)}
            placeholder={t('story.lookPh')}
          />
        </label>
      </div>
    </section>
  )
}
