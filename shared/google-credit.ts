/** Google hat kein Guthaben mehr (402) oder sperrt mit 429. Kein «noch einmal». */

export const GOOGLE_CREDIT_DE =
  'Das Guthaben der Google-KI ist aufgebraucht. Bitte in AI Studio aufladen.'

export function isGoogleCreditError(raw: string): boolean {
  const text = raw.trim()
  if (!text) return false
  if (text === GOOGLE_CREDIT_DE) return true
  if (/\b402\b/.test(text) || /\b429\b/.test(text)) return true
  if (/prepayment credits|payment required|resource_exhausted|resource exhausted/i.test(text)) return true
  return false
}

export function googleCreditMessageDe(raw: string): string | null {
  return isGoogleCreditError(raw) ? GOOGLE_CREDIT_DE : null
}
