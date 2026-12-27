import { adminDb } from './firebase-admin.js'
import { getDialog } from './firestore.js'
import type { AbnahmeReport } from '../shared/film-abnahme.js'

/** Leos letzte Abnahme einer Folge, beim Film gespeichert: gleich in jedem Browser, und Daron kann sie lesen. */
export type AbnahmeSaved = { report: AbnahmeReport; done: string[]; at: number }

function doc(dialogId: string) {
  return adminDb().collection('filmAbnahmen').doc(dialogId)
}

function clean(value: AbnahmeSaved): AbnahmeSaved {
  return JSON.parse(JSON.stringify(value)) as AbnahmeSaved
}

/** Ohne Zugriffsprüfung: nur nach getDialog aufrufen. */
export async function readAbnahmeSaved(dialogId: string): Promise<AbnahmeSaved | null> {
  const snap = await doc(dialogId).get()
  if (!snap.exists) return null
  const data = snap.data() as Partial<AbnahmeSaved>
  if (!data.report || !Array.isArray(data.report.findings)) return null
  return { report: data.report, done: Array.isArray(data.done) ? data.done.filter((x) => typeof x === 'string') : [], at: Number(data.at) || 0 }
}

export async function saveAbnahmeReport(dialogId: string, report: AbnahmeReport): Promise<AbnahmeSaved> {
  const value = clean({ report, done: [], at: Date.now() })
  await doc(dialogId).set(value)
  return value
}

export async function getAbnahmeFor(dialogId: string, userId: string): Promise<AbnahmeSaved | null> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  return readAbnahmeSaved(dialogId)
}

/** Erledigt-Liste nachführen, oder einen Bericht aus dem Browser übernehmen, wenn beim Film noch keiner liegt. */
export async function putAbnahmeFor(
  dialogId: string,
  userId: string,
  body: { done?: unknown; report?: unknown; at?: unknown },
): Promise<AbnahmeSaved | null> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const done = Array.isArray(body.done) ? body.done.filter((x): x is string => typeof x === 'string').slice(0, 500) : null
  const current = await readAbnahmeSaved(dialogId)
  const report = body.report as AbnahmeReport | undefined
  if (report && Array.isArray(report.findings)) {
    const at = Number(body.at) || Date.now()
    if (current && current.at >= at) return current
    const value = clean({ report, done: done ?? [], at })
    await doc(dialogId).set(value)
    return value
  }
  if (!current) return null
  if (done) {
    await doc(dialogId).update({ done })
    return { ...current, done }
  }
  return current
}
