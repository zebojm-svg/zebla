/** Google-Fehler trennen: Guthaben, Monatslimit, kurz überlastet. */

export const GOOGLE_CREDIT_DE =
  'Das Guthaben der Google-KI ist aufgebraucht. Bitte in AI Studio aufladen.'

export const GOOGLE_MONTH_CAP_DE =
  'Monatslimit bei Google erreicht. Bitte in AI Studio das Limit prüfen oder bis zum nächsten Monat warten.'

export const GOOGLE_BUSY_DE =
  'Die Google-KI ist kurz überlastet. Bitte in einer Minute nochmals versuchen.'

export type GoogleAiErrorKind = 'empty' | 'monthCap' | 'busy'

export function classifyGoogleAiError(raw: string): GoogleAiErrorKind | null {
  const text = raw.trim()
  if (!text) return null
  if (text === GOOGLE_CREDIT_DE) return 'empty'
  if (text === GOOGLE_MONTH_CAP_DE) return 'monthCap'
  if (text === GOOGLE_BUSY_DE) return 'busy'
  if (/\b402\b/.test(text) || /prepayment credits|payment required/i.test(text)) return 'empty'
  const rate = /\b429\b/.test(text) || /too many requests|rate[- ]?limit/i.test(text)
  const cap =
    /spending|billing cap|quota.*exceed|exceeded your current quota|resource_exhausted|resource exhausted/i.test(
      text,
    )
  if (rate && cap) return 'monthCap'
  if (cap && !/too many requests/i.test(text)) return 'monthCap'
  if (rate) return 'busy'
  if (/prepayment credits|payment required/i.test(text)) return 'empty'
  return null
}

export function isGoogleCreditError(raw: string): boolean {
  const kind = classifyGoogleAiError(raw)
  return kind === 'empty' || kind === 'monthCap'
}

export function googleCreditMessageDe(raw: string): string | null {
  const kind = classifyGoogleAiError(raw)
  if (kind === 'empty') return GOOGLE_CREDIT_DE
  if (kind === 'monthCap') return GOOGLE_MONTH_CAP_DE
  if (kind === 'busy') return GOOGLE_BUSY_DE
  return null
}
