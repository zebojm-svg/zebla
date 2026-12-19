import type { Dialog, DialogLine } from '../../shared/types'
import { spokenVoiceCount, missingChorusNames } from '../../shared/chorus'
import { lineSpeechText } from '../../shared/line-speech'
import { formatRappenDe, timesPrice } from '../../shared/price-table'
import type { MessageKey } from '../i18n/messages'

function spokenTakes(dialog: Dialog, line: DialogLine): number {
  return spokenVoiceCount(dialog, line)
}

function missingTakes(dialog: Dialog, line: DialogLine): number {
  if (!lineSpeechText(line).trim()) return 0
  const n = spokenVoiceCount(dialog, line)
  if (n < 2) return line.audioUrl ? 0 : 1
  return missingChorusNames(dialog, line).length
}

export interface CostEstimate {
  title: string
  description: string
  items: { label: string; amount: string }[]
  totalHint: string
  note?: string
}

export type CostT = (key: MessageKey, vars?: Record<string, string | number>) => string

function lineCount(dialog: {
  sections: { lines: { text: string; nativeText?: string; audioUrl?: string }[] }[]
}): number {
  return dialog.sections.reduce(
    (n, s) => n + s.lines.filter((l) => (l.nativeText || l.text || '').trim()).length,
    0,
  )
}

function linesWord(n: number, t: CostT): string {
  return n === 1 ? t('cost.line') : t('cost.linesWord')
}

function about(rappen: number, t: CostT): string {
  if (rappen >= 100) {
    const fr = (Math.round(rappen) / 100).toFixed(2).replace('.', ',')
    return t('cost.caFr', { n: fr })
  }
  const shown = Number.isInteger(rappen) ? String(rappen) : String(Math.round(rappen * 10) / 10).replace('.', ',')
  return t('cost.caRp', { n: shown })
}

export function estimateRegenerateTts(dialog: Dialog, t: CostT): CostEstimate {
  const lines = dialog.sections.reduce(
    (n, s) => n + s.lines.filter((l) => Boolean(lineSpeechText(l).trim())).length,
    0,
  )
  const takes = dialog.sections.reduce(
    (n, s) => n + s.lines.reduce((m, l) => m + (lineSpeechText(l).trim() ? spokenTakes(dialog, l) : 0), 0),
    0,
  )
  const cents = Math.max(1, timesPrice(takes, 'voiceGoogle'))
  const items = [
    { label: t('cost.linesWord'), amount: String(lines) },
    { label: t('cost.estimated'), amount: about(cents, t) },
  ]
  if (takes > lines) items.splice(1, 0, { label: t('cost.newTts'), amount: String(takes) })
  return {
    title: t('cost.ttsRedo.title'),
    description: t('cost.ttsRedo.body', { n: takes, lines: linesWord(takes, t) }),
    items,
    totalHint: about(cents, t),
    note: t('cost.ttsRedo.note'),
  }
}

export function estimateMissingTts(dialog: Dialog, t: CostT): CostEstimate {
  const missing = dialog.sections.reduce(
    (n, s) => n + s.lines.reduce((m, l) => m + missingTakes(dialog, l), 0),
    0,
  )
  const cents = Math.max(1, timesPrice(missing, 'voiceGoogle'))
  return {
    title: t('cost.ttsMissing.title'),
    description: t('cost.ttsMissing.body', { n: missing, lines: linesWord(missing, t) }),
    items: [
      { label: t('cost.newTts'), amount: String(missing) },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
    note: t('cost.ttsMissing.note'),
  }
}

export function estimateBirkenbihl(count: number, t: CostT): CostEstimate {
  const cents = timesPrice(Math.max(1, Math.ceil(count / 8)), 'textFlash')
  return {
    title: t('cost.under.title'),
    description: t('cost.under.body'),
    items: [
      { label: t('cost.dialogLines'), amount: String(count) },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
  }
}

export function estimateFillSource(count: number, t: CostT): CostEstimate {
  const cents = timesPrice(1, 'textFlash')
  return {
    title: t('cost.fill.title'),
    description: t('cost.fill.body', { n: count, lines: linesWord(count, t) }),
    items: [{ label: t('cost.estimated'), amount: about(cents, t) }],
    totalHint: about(cents, t),
  }
}

export function estimateWordPhonetic(t: CostT): CostEstimate {
  const cents = timesPrice(1, 'textFlash')
  return {
    title: t('cost.phonetic.title'),
    description: t('cost.phonetic.body'),
    items: [{ label: t('cost.estimated'), amount: about(cents, t) }],
    totalHint: about(cents, t),
  }
}

export function estimateTranslate(count: number, t: CostT): CostEstimate {
  const cents = timesPrice(Math.max(1, Math.ceil(count / 8)), 'textFlash')
  return {
    title: t('cost.target.title'),
    description: t('cost.target.body'),
    items: [
      { label: t('cost.dialogLines'), amount: String(count) },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
  }
}

export function estimateSectionImage(t: CostT): CostEstimate {
  const cents = timesPrice(1, 'imageGood4k')
  return {
    title: t('cost.titlePic.title'),
    description: t('cost.titlePic.body'),
    items: [
      { label: t('cost.pictures'), amount: '1' },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
    note: t('cost.titlePic.note'),
  }
}

export function estimateSceneImages(portraitCount = 2, t?: CostT): CostEstimate {
  const say = t ?? ((key: MessageKey) => key)
  const n = portraitCount + 2
  const cents = timesPrice(n, 'imageGood4k')
  return {
    title: say('cost.scenes.title'),
    description: say('cost.scenes.body', { n: portraitCount }),
    items: [
      { label: say('cost.portraits'), amount: String(n) },
      { label: say('cost.estimated'), amount: about(cents, say) },
    ],
    totalHint: about(cents, say),
    note: say('cost.scenes.note'),
  }
}

export function estimateVisualTest(t: CostT): CostEstimate {
  const cents = timesPrice(1, 'imageGood1k')
  return {
    title: t('cost.test.title'),
    description: t('cost.test.body'),
    items: [
      { label: t('cost.pictures'), amount: '1' },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
    note: t('cost.test.note'),
  }
}

export function estimateAllSectionImages(sectionCount: number, t: CostT): CostEstimate {
  const cents = timesPrice(sectionCount, 'imageGood4k')
  return {
    title: t('cost.allTitles.title'),
    description: t('cost.allTitles.body', { n: sectionCount }),
    items: [
      { label: t('cost.sections'), amount: String(sectionCount) },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
  }
}

export function estimateAllSceneImages(
  sectionCount: number,
  t: CostT,
  approxBeatsPerSection = 3,
): CostEstimate {
  const portraits = 2
  const scenes = sectionCount * approxBeatsPerSection
  const total = portraits + 1 + scenes
  const cents = timesPrice(total, 'imageGood4k')
  return {
    title: t('cost.allScenes.title'),
    description: t('cost.allScenes.body', { n: sectionCount, scenes }),
    items: [
      { label: t('cost.picturesAbout'), amount: String(total) },
      { label: t('cost.estimated'), amount: about(cents, t) },
    ],
    totalHint: about(cents, t),
    note: t('cost.allScenes.note'),
  }
}

export function estimatePrepare(items: { label: string; count: number; rappen: number }[], t: CostT): CostEstimate {
  const total = items.reduce((n, item) => n + item.rappen, 0)
  return {
    title: t('guide.prepare'),
    description: t('help.prepare.what'),
    items: items.map((item) => ({
      label: `${item.label} (${item.count})`,
      amount: about(item.rappen, t),
    })),
    totalHint: about(total, t),
  }
}

export { lineCount, about as formatCostAbout, formatRappenDe }
