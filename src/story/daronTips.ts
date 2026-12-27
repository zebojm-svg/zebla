import type { DaronSpot } from '../../shared/daron-spots'
import type { FilmTab } from '../../shared/film-team'
import type { TeamTextKey } from '../../shared/film-team-texts'
import { storyWorkflow } from '../../shared/film-workflow'
import { closeUpsOf } from '../../shared/film-close-ups'
import { filmLineNumbers } from '../../shared/film-slides'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import type { Dialog } from '../types'

/**
 * Daron meldet sich von selbst, ohne KI: aus dem Stand des Films und dem, was die Person tut.
 * Reihenfolge = Wichtigkeit. Ein weggeklickter Tipp kommt in dieser Sitzung nicht wieder.
 */
export type DaronTip = {
  id: string
  key: TeamTextKey
  vars?: Record<string, string>
  /** Wohin Daron zeigt; mit Tab, wenn die Stelle auf einer anderen Seite ist. */
  spot?: DaronSpot
  tab?: FilmTab
  action?: 'intro'
}

export type TipInput = {
  dialog: Dialog | null
  board: FilmStoryboard | null
  tab: FilmTab | undefined
  /** Sekunden ohne Klick auf dieser Seite. */
  idleSec: number
  newcomer: boolean
  /** Wie oft das zuletzt verworfene Bild schon verworfen wurde. */
  retries: number
  dismissed: Set<string>
  nextLabel: (labelDe: string) => string
}

const STEP_TAB: Record<string, FilmTab> = {
  story: 'story',
  pictures: 'pictures',
  mimic: 'mimic',
  translate: 'translate',
  audio: 'audio',
}

export function daronTipFor(input: TipInput): DaronTip | null {
  const tips: DaronTip[] = []
  const { dialog, board, tab } = input
  if (input.newcomer) tips.push({ id: 'new', key: 'tip.new', action: 'intro' })
  if (dialog) {
    const film = dialog.id
    if (input.retries >= 2) {
      tips.push({ id: `retry-${film}-${input.retries}`, key: 'tip.retry', vars: { n: String(input.retries) }, spot: 'regie-feld' })
    }
    const guide = (() => {
      try {
        return storyWorkflow(dialog, board)
      } catch {
        return null
      }
    })()
    const stale = guide?.steps.find((step) => step.id === 'pictures' && step.state === 'stale')?.stale?.lines ?? []
    if (stale.length) {
      const rows = filmLineNumbers(dialog)
      const ns = stale.map((id) => rows.find((row) => row.line.id === id)?.n).filter((n): n is number => typeof n === 'number')
      tips.push({ id: `stale-${film}-${stale.join(',')}`, key: 'tip.stale', vars: { lines: ns.join(', ') }, spot: 'bilder-passen', tab: 'pictures' })
    }
    const hasCloseUps = board ? closeUpsOf(board).some((item) => item.url && !item.failed) : false
    if (tab === 'mimic' && !dialog.livingOff && !hasCloseUps) {
      tips.push({ id: `living-${film}`, key: 'tip.living', spot: 'nahaufnahmen-alle', tab: 'mimic' })
    }
    const next = guide?.next
    if (next && input.idleSec >= 75) {
      if (next.action === 'play') {
        tips.push({ id: `done-${film}`, key: 'tip.done', spot: 'abspielen' })
      } else {
        const target = STEP_TAB[next.step]
        if (target && target !== tab) {
          tips.push({ id: `next-${film}-${next.action}-${next.count}`, key: 'tip.next', vars: { label: input.nextLabel(next.labelDe) }, spot: `tab-${target}` as DaronSpot })
        }
      }
    }
  }
  return tips.find((tip) => !input.dismissed.has(tip.id)) ?? null
}
