/**
 * Filmtitel je Zielsprache, für den Vorspann: «Комната 14 – Старый телефон» statt des deutschen Titels.
 * Liegt im Film als filmTitles { fr: '…', ru: '…' }. Wenige Rappen pro Sprache (Flash Lite).
 */
import { chatJson } from './ai.js'
import { adminDb } from './firebase-admin.js'
import { languageName, type Dialog } from '../shared/types.js'

/** Fehlende Titel für diese Sprachen übersetzen und speichern. Gibt die ganze Liste zurück. */
export async function ensureFilmTitles(
  dialog: Pick<Dialog, 'id' | 'title' | 'filmTitles'>,
  languages: string[],
): Promise<Record<string, string>> {
  const have = { ...(dialog.filmTitles ?? {}) }
  const title = (dialog.title ?? '').trim()
  const missing = [...new Set(languages.map((c) => c.trim().toLowerCase()).filter(Boolean))].filter((c) => !have[c]?.trim())
  if (!title || !missing.length) return have
  const out = await chatJson<{ titles?: Record<string, string> }>(
    `Du übersetzt Filmtitel für Lernfilme. Kurz, natürlich, wie ein echter Filmtitel in der Sprache. Eigennamen bleiben (Leyla, Jonas). Zahlen bleiben Ziffern. Trennstrich und Aufbau bleiben («Serie – Folge»). Nur in der Schrift der Sprache, keine Lautschrift.
Antworte nur mit JSON: {"titles": {"fr": "…"}}`,
    `Titel: ${title}\nSprachen: ${missing.map((c) => `${c} (${languageName(c)})`).join(', ')}`,
  )
  const update: Record<string, string> = {}
  for (const code of missing) {
    const value = String(out?.titles?.[code] ?? '').trim()
    if (value && value.length <= 160) {
      have[code] = value
      update[`filmTitles.${code}`] = value
    }
  }
  if (Object.keys(update).length) {
    await adminDb().collection('dialogs').doc(dialog.id).update(update)
  }
  return have
}
