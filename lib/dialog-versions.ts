/**
 * Versionen einer Folge: eine Kopie des ganzen Dialogs (Text, Bilder, Ton-Verweise, Storyboard) unter
 * dialogs/{id}/versions. Zurückholen sichert vorher den jetzigen Stand automatisch. Nur der Besitzer.
 */
import { adminDb } from './firebase-admin.js'

export type DialogVersionInfo = { id: string; label: string; createdAt: string; auto: boolean }

const KEEP = 30

async function ownedDoc(dialogId: string, userId: string) {
  const ref = adminDb().collection('dialogs').doc(dialogId)
  const snap = await ref.get()
  const data = snap.data()
  if (!snap.exists || !data || data.userId !== userId) throw new Error('Diese Folge gehört nicht dir.')
  return { ref, data }
}

function asIso(value: unknown): string {
  const v = value as { toDate?: () => Date } | string | undefined
  if (v && typeof v === 'object' && typeof v.toDate === 'function') return v.toDate().toISOString()
  return typeof v === 'string' ? v : new Date().toISOString()
}

export async function listDialogVersions(dialogId: string, userId: string): Promise<DialogVersionInfo[]> {
  const { ref } = await ownedDoc(dialogId, userId)
  const snap = await ref.collection('versions').orderBy('createdAt', 'desc').limit(KEEP).get()
  return snap.docs.map((doc) => {
    const data = doc.data()
    return { id: doc.id, label: String(data.label ?? ''), createdAt: asIso(data.createdAt), auto: Boolean(data.auto) }
  })
}

export async function saveDialogVersion(
  dialogId: string,
  userId: string,
  label: string,
  auto = false,
): Promise<DialogVersionInfo> {
  const { ref, data } = await ownedDoc(dialogId, userId)
  const createdAt = new Date().toISOString()
  const doc = await ref.collection('versions').add({
    label: label.trim().slice(0, 120) || 'Version',
    auto,
    createdAt,
    data,
  })
  // Ältere automatische Versionen aufräumen, damit es nicht ausufert.
  const all = await ref.collection('versions').orderBy('createdAt', 'desc').get()
  const autos = all.docs.filter((item) => item.data().auto)
  await Promise.all(autos.slice(10).map((item) => item.ref.delete()))
  return { id: doc.id, label: label.trim() || 'Version', createdAt, auto }
}

export async function restoreDialogVersion(dialogId: string, userId: string, versionId: string): Promise<void> {
  const { ref } = await ownedDoc(dialogId, userId)
  const version = await ref.collection('versions').doc(versionId).get()
  const saved = version.data()?.data as Record<string, unknown> | undefined
  if (!version.exists || !saved) throw new Error('Diese Version gibt es nicht.')
  if (saved.userId !== userId) throw new Error('Diese Version gehört nicht dir.')
  await saveDialogVersion(dialogId, userId, 'Vor dem Zurückholen', true)
  await ref.set({ ...saved, updatedAt: new Date().toISOString() })
}

export async function deleteDialogVersion(dialogId: string, userId: string, versionId: string): Promise<void> {
  const { ref } = await ownedDoc(dialogId, userId)
  await ref.collection('versions').doc(versionId).delete()
}
