import type { Dialog } from '../types'

/** Zielsprachen (zum Lernen) und eigene Sprachen (Untertitel, Wort für Wort) eines Films, Hauptsprache zuerst. */
export function filmLanguageAxes(dialog: Pick<Dialog, 'targetLanguage' | 'sourceLanguage' | 'fassungen' | 'eigeneSprachen'>): {
  targets: string[]
  sources: string[]
} {
  const uniq = (list: Array<string | null | undefined>) =>
    [...new Set(list.map((c) => (c ?? '').trim().toLowerCase()).filter(Boolean))]
  return {
    targets: uniq([dialog.targetLanguage, ...(dialog.fassungen ?? [])]),
    sources: uniq([dialog.sourceLanguage, ...(dialog.eigeneSprachen ?? [])]),
  }
}

/** Adresse zum Abspielen in einem Sprachpaar. Die Hauptsprachen brauchen keinen Zusatz. */
export function playPath(dialog: Pick<Dialog, 'id' | 'targetLanguage' | 'sourceLanguage'>, target: string, source: string): string {
  const params = new URLSearchParams()
  if (target !== (dialog.targetLanguage ?? '').toLowerCase()) params.set('sprache', target)
  if (source !== (dialog.sourceLanguage ?? '').toLowerCase()) params.set('eigene', source)
  const q = params.toString()
  return `/dialog/${dialog.id}/slideshow${q ? `?${q}` : ''}`
}
