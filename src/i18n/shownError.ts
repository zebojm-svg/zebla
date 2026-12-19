import {
  GOOGLE_BUSY_DE,
  GOOGLE_CREDIT_DE,
  GOOGLE_MONTH_CAP_DE,
  classifyGoogleAiError,
} from '../../shared/google-credit'
import type { MessageKey } from './messages'

type Say = (key: MessageKey, vars?: Record<string, string | number>) => string

const EXACT: Record<string, MessageKey> = {
  [GOOGLE_CREDIT_DE]: 'error.googleCredit',
  [GOOGLE_MONTH_CAP_DE]: 'error.googleCap',
  [GOOGLE_BUSY_DE]: 'error.googleBusy',
  'Du hast keine KI-Punkte mehr.': 'cost.none',
  'Die KI-Punkte konnten nicht geprüft werden. Bitte in einer Minute nochmals versuchen.': 'cost.checkFail',
  'Übersetzung fehlgeschlagen.': 'error.translate',
  Fehler: 'common.error',
}

/** What the page shows. The server may still send the German credit sentence. */
export function shownError(message: string, t: Say): string {
  const text = message.trim()
  if (!text) return text
  const kind = classifyGoogleAiError(text)
  if (kind === 'empty') return `${t('error.googleCredit')} ${t('error.googleCreditNext')}`
  if (kind === 'monthCap') return `${t('error.googleCap')} ${t('error.googleCapNext')}`
  if (kind === 'busy') return `${t('error.googleBusy')} ${t('error.googleBusyNext')}`
  const known = EXACT[text]
  if (known) return t(known)
  const failed = text.match(/^Anfrage fehlgeschlagen \((\d+)\)/)
  if (failed) return t('error.failed', { status: failed[1] })
  const server = text.match(/^Server-Fehler \((\d+)\)/)
  if (server) return t('error.server', { status: server[1] })
  return message
}
