import type { WorkflowNext } from '../../shared/film-workflow'
import { formatCostAbout } from '../lib/costEstimates'
import type { MessageKey } from '../i18n/messages'

export function nextButtonLabel(
  t: (key: MessageKey, vars?: Record<string, string | number>) => string,
  next: WorkflowNext,
): string {
  const cost = formatCostAbout(next.rappen, t)
  if (next.action === 'write') return t('guide.write')
  if (next.action === 'prepare') return `${t('guide.prepare')} · ${cost}`
  if (next.action === 'paint') return `${t('guide.paint')} · ${t('guide.nPictures', { n: next.count })} · ${cost}`
  if (next.action === 'mimic') {
    const living = next.items.some((item) => item.label.includes('Mund') || item.label.includes('Lebendig'))
    return living
      ? `${t('board.living', { n: next.count })} · ${cost}`
      : `${t('board.mimic', { n: next.count })} · ${cost}`
  }
  if (next.action === 'translate') return `${t('editor.makeTarget')} · ${cost}`
  if (next.action === 'voices') return `${t('guide.voices')} · ${cost}`
  if (next.action === 'play') return t('guide.play')
  if (next.action === 'views') return `${t('guide.views', { n: next.count })} · ${cost}`
  return next.labelDe
}
