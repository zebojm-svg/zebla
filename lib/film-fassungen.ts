/**
 * Sprachfassungen eines Films speichern und lesen. Sie liegen neben dem Film in «filmFassungen»,
 * damit der Film selbst klein bleibt. Zugriff nur über getDialog (gleiche Rechte wie der Film).
 */
import { FieldValue } from 'firebase-admin/firestore'
import { adminDb } from './firebase-admin.js'
import { getDialog } from './firestore.js'
import {
  eigeneDocId,
  fassungDocId,
  fassungStand,
  filmSources,
  filmTargets,
  sameLang,
  viewFilmIn,
  type DialogEigeneSprache,
  type DialogFassung,
  type FassungStand,
} from '../shared/film-fassungen.js'
import type { Dialog, UserProfile } from '../shared/types.js'

const COLLECTION = 'filmFassungen'

function col() {
  return adminDb().collection(COLLECTION)
}

function clean<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function langCode(value: unknown): string {
  const code = String(value ?? '').trim().toLowerCase()
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code)) throw new Error('Unbekannter Sprachcode.')
  return code
}

/** Ohne Zugriffsprüfung: nur nach getDialog aufrufen. */
export async function readFassung(dialogId: string, target: string): Promise<DialogFassung | null> {
  const snap = await col().doc(fassungDocId(dialogId, target)).get()
  if (!snap.exists) return null
  const data = snap.data() as Partial<DialogFassung>
  return { dialogId, target, lines: data.lines ?? {}, updatedAt: data.updatedAt }
}

/** Ohne Zugriffsprüfung: nur nach getDialog aufrufen. */
export async function readEigene(dialogId: string, source: string): Promise<DialogEigeneSprache | null> {
  const snap = await col().doc(eigeneDocId(dialogId, source)).get()
  if (!snap.exists) return null
  const data = snap.data() as Partial<DialogEigeneSprache>
  return { dialogId, source, title: data.title, lines: data.lines ?? {}, updatedAt: data.updatedAt }
}

/** Ohne Zugriffsprüfung. Trägt die Zielsprache beim Film ein, wenn sie neu ist. */
export async function writeFassung(dialog: Pick<Dialog, 'id' | 'targetLanguage'>, fassung: DialogFassung): Promise<void> {
  await col().doc(fassungDocId(dialog.id, fassung.target)).set(clean({ ...fassung, kind: 'ziel', dialogId: dialog.id }))
  if (!sameLang(fassung.target, dialog.targetLanguage)) {
    await adminDb().collection('dialogs').doc(dialog.id).update({ fassungen: FieldValue.arrayUnion(fassung.target) })
  }
}

/** Ohne Zugriffsprüfung. Trägt die eigene Sprache beim Film ein, wenn sie neu ist. */
export async function writeEigene(dialog: Pick<Dialog, 'id' | 'sourceLanguage'>, eigene: DialogEigeneSprache): Promise<void> {
  await col().doc(eigeneDocId(dialog.id, eigene.source)).set(clean({ ...eigene, kind: 'eigen', dialogId: dialog.id }))
  if (!sameLang(eigene.source, dialog.sourceLanguage)) {
    await adminDb().collection('dialogs').doc(dialog.id).update({ eigeneSprachen: FieldValue.arrayUnion(eigene.source) })
  }
}

/** Alle Fassungen eines Films löschen. deleteDialog macht dasselbe selbst. */
export async function deleteFassungenOf(dialogId: string): Promise<void> {
  const snap = await col().where('dialogId', '==', dialogId).get()
  if (snap.empty) return
  const batch = adminDb().batch()
  for (const d of snap.docs) batch.delete(d.ref)
  await batch.commit()
}

export type FilmInSprache = {
  dialog: Dialog
  targets: string[]
  sources: string[]
  stand: FassungStand
}

/** Der Film in einer Zielsprache und einer eigenen Sprache, mit dem Stand der Fassung. */
/** Freigabe-Link: Film in einer anderen Zielsprache, wenn es die Fassung gibt; sonst unverändert. */
export async function viewSharedIn(dialog: Dialog, sprache: unknown, eigeneRaw?: unknown): Promise<Dialog> {
  const pick = (value: unknown, known: string[], main: string): string => {
    const raw = typeof value === 'string' ? value.trim() : ''
    if (!raw) return main
    try {
      const code = langCode(raw)
      return known.some((x) => sameLang(x, code)) ? code : main
    } catch {
      return main
    }
  }
  const t = pick(sprache, filmTargets(dialog), dialog.targetLanguage)
  const s = pick(eigeneRaw, filmSources(dialog), dialog.sourceLanguage)
  const mainTarget = sameLang(t, dialog.targetLanguage)
  const mainSource = sameLang(s, dialog.sourceLanguage)
  if (mainTarget && mainSource) return dialog
  // Auch bei der Hauptzielsprache braucht eine andere eigene Sprache die Fassung (Wort für Wort darin).
  const [fassung, eigene] = await Promise.all([readFassung(dialog.id, t), mainSource ? Promise.resolve(null) : readEigene(dialog.id, s)])
  if (!mainTarget && !fassung) return dialog
  return viewFilmIn(dialog, { target: t, source: s, fassung, eigene })
}

export async function getFilmInSprache(
  dialogId: string,
  userId: string,
  target: unknown,
  source: unknown,
  profile?: UserProfile | null,
): Promise<FilmInSprache> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Die Geschichte wurde nicht gefunden.')
  const t = target ? langCode(target) : dialog.targetLanguage
  const s = source ? langCode(source) : dialog.sourceLanguage
  const needFassung = !sameLang(t, dialog.targetLanguage) || !sameLang(s, dialog.sourceLanguage)
  const [fassung, eigene] = await Promise.all([
    needFassung ? readFassung(dialog.id, t) : Promise.resolve(null),
    sameLang(s, dialog.sourceLanguage) ? Promise.resolve(null) : readEigene(dialog.id, s),
  ])
  const view = { target: t, source: s, fassung, eigene }
  return { dialog: viewFilmIn(dialog, view), targets: filmTargets(dialog), sources: filmSources(dialog), stand: fassungStand(dialog, view) }
}
