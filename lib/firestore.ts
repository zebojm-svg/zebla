import { randomUUID } from 'crypto'
import { adminAuth, adminDb } from './firebase-admin.js'
import type {
  CharacterVisual,
  Dialog,
  DialogSection,
  DialogVisualScript,
  SubscriptionStatus,
  UserRole,
} from '../shared/types.js'
import { isProActive, resolveRole } from './roles.js'
import {
  clientDialogPatch,
  forkSnapshot,
  isPublishAdmin,
  nextPublishState,
  previewUrlFromDialog,
  type PublishLevel,
  type PublishState,
} from '../shared/film-publish.js'
import { getClassByCode, getClass } from './classes.js'
import { getFolder } from './folders.js'

export interface UserProfile {
  id: string
  name: string
  email?: string
  authType: 'google' | 'student'
  role: UserRole
  classIds: string[]
  subscriptionStatus: SubscriptionStatus
  stripeCustomerId?: string
  stripeSubscriptionId?: string
  /** Gesetzt in Firestore. Login überschreibt das nicht. */
  admin?: boolean
  createdAt: string
}

interface DialogDoc {
  userId: string
  title: string
  sourceLanguage: string
  targetLanguage: string
  length: Dialog['length']
  sections: DialogSection[]
  folderId?: string | null
  classId?: string | null
  shareToken?: string | null
  filmPublish?: PublishState
  projectPublish?: PublishState
  forkedFromId?: string | null
  forkedFromTitle?: string | null
  forks?: Record<string, string>
  creationMode?: Dialog['creationMode']
  creationPrompt?: string
  creationChat?: Dialog['creationChat']
  imageDirection?: string
  filmPrompt?: string
  filmPlan?: Dialog['filmPlan']
  soundDirection?: string
  speechDirection?: string
  filmBookends?: boolean
  speechEngine?: Dialog['speechEngine']
  filmStoryboard?: Dialog['filmStoryboard']
  referenceImageUrl?: string
  referenceImagePrompt?: string
  speakerProfiles?: Dialog['speakerProfiles']
  characterBible?: CharacterVisual[]
  speakerVoices?: Dialog['speakerVoices']
  visualScript?: DialogVisualScript
  visualBrief?: Dialog['visualBrief']
  storyMeta?: Dialog['storyMeta']
  filmInventory?: Dialog['filmInventory']
  catalogCast?: Dialog['catalogCast']
  paintStyleId?: Dialog['paintStyleId']
  stageStyleSentence?: Dialog['stageStyleSentence']
  stageStyleImageUrl?: Dialog['stageStyleImageUrl']
  stageRooms?: Dialog['stageRooms']
  stagePlaces?: Dialog['stagePlaces']
  stageFigures?: Dialog['stageFigures']
  stageFigureCards?: Dialog['stageFigureCards']
  stageFigurePoses?: Dialog['stageFigurePoses']
  stageLooks?: Dialog['stageLooks']
  stageScenePlan?: Dialog['stageScenePlan']
  stageShotPlan?: Dialog['stageShotPlan']
  regieReport?: Dialog['regieReport']
  regieVisionOn?: boolean
  livingOff?: boolean
  fassungen?: string[] | null
  eigeneSprachen?: string[] | null
  filmTitles?: Record<string, string> | null
  createdAt: string
  updatedAt: string
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as T
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [key, val] of Object.entries(value)) {
      if (val !== undefined) out[key] = stripUndefined(val)
    }
    return out as T
  }
  return value
}

function sanitizeSections(sections: DialogSection[]): DialogSection[] {
  return stripUndefined(sections)
}

function docToDialog(id: string, data: DialogDoc): Dialog {
  return {
    id,
    userId: data.userId,
    title: data.title,
    sourceLanguage: data.sourceLanguage,
    targetLanguage: data.targetLanguage,
    length: data.length,
    sections: sanitizeSections(data.sections),
    folderId: data.folderId ?? null,
    classId: data.classId ?? null,
    shareToken: data.shareToken ?? null,
    filmPublish: data.filmPublish ?? 'none',
    projectPublish: data.projectPublish ?? 'none',
    forkedFromId: data.forkedFromId ?? null,
    forkedFromTitle: data.forkedFromTitle ?? null,
    forks: data.forks,
    creationMode: data.creationMode,
    creationPrompt: data.creationPrompt,
    creationChat: data.creationChat,
    imageDirection: data.imageDirection,
    filmPrompt: data.filmPrompt,
    filmPlan: data.filmPlan ?? null,
    soundDirection: data.soundDirection,
    speechDirection: data.speechDirection,
    filmBookends: data.filmBookends,
    speechEngine: data.speechEngine,
    filmStoryboard: data.filmStoryboard ?? null,
    referenceImageUrl: data.referenceImageUrl,
    referenceImagePrompt: data.referenceImagePrompt,
    speakerProfiles: data.speakerProfiles,
    characterBible: data.characterBible,
    speakerVoices: data.speakerVoices,
    visualScript: data.visualScript,
    visualBrief: data.visualBrief ?? null,
    storyMeta: data.storyMeta ?? null,
    filmInventory: data.filmInventory ?? null,
    catalogCast: data.catalogCast ?? null,
    paintStyleId: data.paintStyleId ?? null,
    stageStyleSentence: data.stageStyleSentence ?? null,
    stageStyleImageUrl: data.stageStyleImageUrl ?? null,
    stageRooms: data.stageRooms ?? null,
    stagePlaces: data.stagePlaces ?? null,
    stageFigures: data.stageFigures ?? null,
    stageFigureCards: data.stageFigureCards ?? null,
    stageFigurePoses: data.stageFigurePoses ?? null,
    stageLooks: data.stageLooks ?? null,
    stageScenePlan: data.stageScenePlan ?? null,
    stageShotPlan: data.stageShotPlan ?? null,
    regieReport: data.regieReport ?? null,
    regieVisionOn: data.regieVisionOn,
    livingOff: data.livingOff,
    fassungen: data.fassungen ?? null,
    eigeneSprachen: data.eigeneSprachen ?? null,
    filmTitles: data.filmTitles ?? null,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

function mapProfile(uid: string, data: Record<string, unknown>): UserProfile {
  const authType = (data.authType as 'google' | 'student') ?? 'google'
  const email = data.email as string | undefined
  const role = (data.role as UserRole) ?? resolveRole(authType, email)
  const subscriptionStatus =
    (data.subscriptionStatus as SubscriptionStatus) ?? 'none'
  return {
    id: uid,
    name: data.name as string,
    email,
    authType,
    role,
    classIds: Array.isArray(data.classIds) ? (data.classIds as string[]) : [],
    admin: data.admin === true,
    subscriptionStatus,
    stripeCustomerId: data.stripeCustomerId as string | undefined,
    stripeSubscriptionId: data.stripeSubscriptionId as string | undefined,
    createdAt: data.createdAt as string,
  }
}

export function profileToClientUser(profile: UserProfile) {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    authType: profile.authType,
    role: profile.role,
    publishAdmin: isPublishAdmin(profile),
    classIds: profile.classIds,
    subscriptionStatus: profile.subscriptionStatus,
    proActive: isProActive(profile.role, profile.subscriptionStatus),
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await adminDb().collection('users').doc(uid).get()
  if (!snap.exists) return null
  return mapProfile(uid, snap.data() as Record<string, unknown>)
}

export async function upsertUserProfile(
  uid: string,
  data: {
    name: string
    email?: string
    authType: 'google' | 'student'
    classIds?: string[]
  },
): Promise<UserProfile> {
  const ref = adminDb().collection('users').doc(uid)
  const existing = await ref.get()
  const now = new Date().toISOString()
  const role = resolveRole(data.authType, data.email)

  if (existing.exists) {
    const prev = existing.data()!
    const updates: Record<string, unknown> = {
      name: data.name,
      role,
      ...(data.email ? { email: data.email } : {}),
    }
    // Master-E-Mail nachträglich erkannt
    if (role === 'master' && prev.role !== 'master') {
      updates.subscriptionStatus = 'active'
    }
    if (data.classIds) {
      updates.classIds = data.classIds
    }
    await ref.update(updates)
    const updated = await ref.get()
    return mapProfile(uid, updated.data() as Record<string, unknown>)
  }

  const profile = {
    name: data.name,
    email: data.email ?? null,
    authType: data.authType,
    role,
    classIds: data.classIds ?? [],
    subscriptionStatus: role === 'master' ? 'active' : 'none',
    createdAt: now,
  }
  await ref.set(profile)
  return mapProfile(uid, profile as Record<string, unknown>)
}

export async function setUserSubscription(
  uid: string,
  data: {
    subscriptionStatus: SubscriptionStatus
    stripeCustomerId?: string
    stripeSubscriptionId?: string | null
  },
): Promise<UserProfile | null> {
  const ref = adminDb().collection('users').doc(uid)
  const snap = await ref.get()
  if (!snap.exists) return null
  await ref.update({
    subscriptionStatus: data.subscriptionStatus,
    ...(data.stripeCustomerId ? { stripeCustomerId: data.stripeCustomerId } : {}),
    ...(data.stripeSubscriptionId !== undefined
      ? { stripeSubscriptionId: data.stripeSubscriptionId }
      : {}),
  })
  const updated = await ref.get()
  return mapProfile(uid, updated.data() as Record<string, unknown>)
}

export async function loginWithStudentCode(
  studentCode: string,
  displayName?: string,
  classCode?: string,
): Promise<{ uid: string; profile: UserProfile; customToken: string }> {
  const normalized = studentCode.toUpperCase().trim()
  const codeRef = adminDb().collection('studentCodes').doc(normalized)
  const codeSnap = await codeRef.get()

  if (!codeSnap.exists) {
    throw new Error('Ungültiger Schülercode.')
  }

  const codeData = codeSnap.data()!
  const codeClassId = codeData.classId as string | undefined

  if (classCode?.trim()) {
    const classroom = await getClassByCode(classCode)
    if (!classroom) throw new Error('Ungültiger Klassencode.')
    if (codeClassId && codeClassId !== classroom.id) {
      throw new Error('Schülercode gehört nicht zu dieser Klasse.')
    }
  } else if (!codeClassId) {
    // Legacy-Demo-Codes ohne Klasse weiter erlauben
  } else {
    throw new Error('Bitte auch den Klassencode eingeben.')
  }

  let uid = codeData.userId as string | undefined
  const name = displayName?.trim() || `Schüler ${normalized.slice(-4)}`
  const classIds = codeClassId ? [codeClassId] : []

  if (!uid) {
    uid = randomUUID()
    await adminAuth().createUser({ uid, displayName: name })
    await codeRef.update({ userId: uid })
    const profile = await upsertUserProfile(uid, {
      name,
      authType: 'student',
      classIds,
    })
    const customToken = await adminAuth().createCustomToken(uid)
    return { uid, profile, customToken }
  }

  const profile = await getUserProfile(uid)
  if (!profile) {
    await upsertUserProfile(uid, { name, authType: 'student', classIds })
  } else {
    await upsertUserProfile(uid, {
      name: displayName?.trim() || profile.name,
      authType: 'student',
      classIds: classIds.length ? classIds : profile.classIds,
    })
  }

  const finalProfile = (await getUserProfile(uid))!
  const customToken = await adminAuth().createCustomToken(uid)
  return { uid, profile: finalProfile, customToken }
}

export async function listDialogs(userId: string): Promise<Dialog[]> {
  const snap = await adminDb()
    .collection('dialogs')
    .where('userId', '==', userId)
    .orderBy('updatedAt', 'desc')
    .get()

  return snap.docs.map((doc) => docToDialog(doc.id, doc.data() as DialogDoc))
}

export async function listDialogsForClassIds(classIds: string[]): Promise<Dialog[]> {
  if (!classIds.length) return []
  const dialogs: Dialog[] = []
  for (const classId of [...new Set(classIds)]) {
    const snap = await adminDb()
      .collection('dialogs')
      .where('classId', '==', classId)
      .get()
    for (const doc of snap.docs) {
      dialogs.push(docToDialog(doc.id, doc.data() as DialogDoc))
    }
  }
  return dialogs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

async function canAccessDialog(
  data: DialogDoc,
  userId: string,
  profile?: UserProfile | null,
): Promise<boolean> {
  if (data.userId === userId) return true
  if (data.projectPublish === 'live') return true
  if (profile?.role === 'master') return true
  if (
    isPublishAdmin(profile) &&
    (data.filmPublish === 'pending' ||
      data.projectPublish === 'pending' ||
      data.filmPublish === 'live')
  ) {
    return true
  }
  if (!data.classId) return false
  if (profile?.classIds.includes(data.classId)) return true
  const classroom = await getClass(data.classId)
  return !!classroom && classroom.teacherId === userId
}

export async function getDialog(
  id: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<Dialog | null> {
  const snap = await adminDb().collection('dialogs').doc(id).get()
  if (!snap.exists) return null
  const data = snap.data() as DialogDoc
  if (!(await canAccessDialog(data, userId, profile))) return null
  return docToDialog(snap.id, data)
}

export async function createDialog(
  userId: string,
  data: {
    title: string
    sourceLanguage: string
    targetLanguage: string
    length: Dialog['length']
    sections: DialogSection[]
    folderId?: string | null
    classId?: string | null
    creationMode?: Dialog['creationMode']
    creationPrompt?: string
    creationChat?: Dialog['creationChat']
    imageDirection?: string
    filmPrompt?: string
    soundDirection?: string
    speechDirection?: string
    referenceImageUrl?: string
    referenceImagePrompt?: string
    speakerProfiles?: Dialog['speakerProfiles']
    filmInventory?: Dialog['filmInventory']
  },
): Promise<Dialog> {
  let classId = data.classId ?? null
  if (data.folderId) {
    const folder = await getFolder(data.folderId)
    if (folder?.scope === 'class') {
      classId = folder.classId ?? null
    }
  }

  const now = new Date().toISOString()
  const doc: DialogDoc = {
    userId,
    title: data.title,
    sourceLanguage: data.sourceLanguage,
    targetLanguage: data.targetLanguage,
    length: data.length,
    sections: sanitizeSections(data.sections),
    folderId: data.folderId ?? null,
    classId,
    creationMode: data.creationMode,
    creationPrompt: data.creationPrompt,
    creationChat: data.creationChat,
    imageDirection: data.imageDirection,
    filmPrompt: data.filmPrompt,
    soundDirection: data.soundDirection,
    speechDirection: data.speechDirection,
    referenceImageUrl: data.referenceImageUrl,
    referenceImagePrompt: data.referenceImagePrompt,
    speakerProfiles: data.speakerProfiles,
    filmInventory: data.filmInventory ?? undefined,
    filmPublish: 'none',
    projectPublish: 'none',
    createdAt: now,
    updatedAt: now,
  }
  const ref = await adminDb().collection('dialogs').add(doc)
  return docToDialog(ref.id, doc)
}

export async function updateDialog(
  id: string,
  userId: string,
  data: Partial<{
    title: string
    sourceLanguage: string
    targetLanguage: string
    sections: DialogSection[]
    folderId: string | null
    creationMode: Dialog['creationMode']
    creationPrompt: string
    creationChat: Dialog['creationChat']
    imageDirection: string
    filmPrompt: string
    filmPlan: Dialog['filmPlan']
    soundDirection: string
    speechDirection: string
    filmBookends: boolean
    speechEngine: Dialog['speechEngine']
    filmStoryboard: Dialog['filmStoryboard']
    /** null = Feld löschen (z. B. bei Bild-Neuaufbau). */
    referenceImageUrl: string | null
    referenceImagePrompt: string | null
    speakerProfiles: Dialog['speakerProfiles']
    characterBible: CharacterVisual[]
    speakerVoices: Dialog['speakerVoices']
    visualScript: DialogVisualScript | null
    visualBrief: Dialog['visualBrief']
    storyMeta: Dialog['storyMeta']
    filmInventory: Dialog['filmInventory']
    catalogCast: Dialog['catalogCast']
    paintStyleId: Dialog['paintStyleId']
    stageStyleSentence: Dialog['stageStyleSentence']
    stageStyleImageUrl: Dialog['stageStyleImageUrl']
    stageRooms: Dialog['stageRooms']
    stagePlaces: Dialog['stagePlaces']
    stageFigures: Dialog['stageFigures']
    stageFigureCards: Dialog['stageFigureCards']
    stageFigurePoses: Dialog['stageFigurePoses']
    stageLooks: Dialog['stageLooks']
    stageScenePlan: Dialog['stageScenePlan']
    stageShotPlan: Dialog['stageShotPlan']
    regieReport: Dialog['regieReport']
    regieVisionOn: boolean
    livingOff: boolean
  }>,
  profile?: UserProfile | null,
): Promise<Dialog | null> {
  data = clientDialogPatch(data) as typeof data
  const existing = await getDialog(id, userId, profile)
  if (!existing) return null

  const isOwner = existing.userId === userId
  if (!isOwner && existing.projectPublish === 'live') {
    return forkOpenEdit(id, existing, userId, data, profile)
  }
  let isClassTeacher = profile?.role === 'master'
  if (!isOwner && existing.classId) {
    const classroom = await getClass(existing.classId)
    isClassTeacher = isClassTeacher || (!!classroom && classroom.teacherId === userId)
  }
  if (!isOwner && !isClassTeacher) return null

  // Nur Eigentümer oder Klassenlehrer (via canAccess) dürfen speichern;
  // Owner bleibt der ursprüngliche userId.
  const folderId = data.folderId !== undefined ? data.folderId : (existing.folderId ?? null)
  let classId = existing.classId ?? null
  if (data.folderId !== undefined) {
    if (data.folderId) {
      const folder = await getFolder(data.folderId)
      if (!folder) throw new Error('Zielordner nicht gefunden.')
      classId = folder.scope === 'class' ? (folder.classId ?? null) : null
    } else {
      classId = null
    }
  }

  const pick = <T,>(next: T | null | undefined, prev: T | undefined): T | undefined => {
    if (next === null) return undefined
    if (next !== undefined) return next
    return prev
  }

  const updated: DialogDoc = {
    userId: existing.userId,
    title: data.title ?? existing.title,
    sourceLanguage: data.sourceLanguage ?? existing.sourceLanguage,
    targetLanguage: data.targetLanguage ?? existing.targetLanguage,
    length: existing.length,
    sections: sanitizeSections(data.sections ?? existing.sections),
    folderId,
    classId,
    shareToken: existing.shareToken ?? null,
    filmPublish: existing.filmPublish ?? 'none',
    projectPublish: existing.projectPublish ?? 'none',
    forkedFromId: existing.forkedFromId ?? null,
    forkedFromTitle: existing.forkedFromTitle ?? null,
    forks: existing.forks,
    creationMode: data.creationMode !== undefined ? data.creationMode : existing.creationMode,
    creationPrompt:
      data.creationPrompt !== undefined ? data.creationPrompt : existing.creationPrompt,
    creationChat: data.creationChat !== undefined ? data.creationChat : existing.creationChat,
    imageDirection:
      data.imageDirection !== undefined ? data.imageDirection : existing.imageDirection,
    filmPrompt: data.filmPrompt !== undefined ? data.filmPrompt : existing.filmPrompt,
    filmPlan: pick(data.filmPlan, existing.filmPlan ?? undefined),
    soundDirection:
      data.soundDirection !== undefined ? data.soundDirection : existing.soundDirection,
    speechDirection:
      data.speechDirection !== undefined ? data.speechDirection : existing.speechDirection,
    filmBookends: data.filmBookends !== undefined ? data.filmBookends : existing.filmBookends,
    speechEngine:
      data.speechEngine === 'google' || data.speechEngine === 'elevenlabs'
        ? data.speechEngine
        : existing.speechEngine,
    filmStoryboard: pick(data.filmStoryboard, existing.filmStoryboard ?? undefined),
    referenceImageUrl: pick(data.referenceImageUrl, existing.referenceImageUrl),
    referenceImagePrompt: pick(data.referenceImagePrompt, existing.referenceImagePrompt),
    speakerProfiles:
      data.speakerProfiles !== undefined ? data.speakerProfiles : existing.speakerProfiles,
    characterBible:
      data.characterBible !== undefined ? data.characterBible : existing.characterBible,
    speakerVoices:
      data.speakerVoices !== undefined ? data.speakerVoices : existing.speakerVoices,
    visualScript: pick(data.visualScript, existing.visualScript),
    visualBrief: pick(data.visualBrief, existing.visualBrief ?? undefined),
    storyMeta: pick(data.storyMeta, existing.storyMeta ?? undefined),
    filmInventory: pick(data.filmInventory, existing.filmInventory ?? undefined),
    catalogCast: pick(data.catalogCast, existing.catalogCast ?? undefined),
    paintStyleId: pick(data.paintStyleId, existing.paintStyleId ?? undefined),
    stageStyleSentence: pick(data.stageStyleSentence, existing.stageStyleSentence ?? undefined),
    stageStyleImageUrl: pick(data.stageStyleImageUrl, existing.stageStyleImageUrl ?? undefined),
    stageRooms: pick(data.stageRooms, existing.stageRooms ?? undefined),
    stagePlaces: pick(data.stagePlaces, existing.stagePlaces ?? undefined),
    stageFigures: pick(data.stageFigures, existing.stageFigures ?? undefined),
    stageFigureCards: pick(data.stageFigureCards, existing.stageFigureCards ?? undefined),
    stageFigurePoses: pick(data.stageFigurePoses, existing.stageFigurePoses ?? undefined),
    stageLooks: pick(data.stageLooks, existing.stageLooks ?? undefined),
    stageScenePlan: pick(data.stageScenePlan, existing.stageScenePlan ?? undefined),
    stageShotPlan: pick(data.stageShotPlan, existing.stageShotPlan ?? undefined),
    regieReport: pick(data.regieReport, existing.regieReport ?? undefined),
    regieVisionOn: data.regieVisionOn !== undefined ? data.regieVisionOn : existing.regieVisionOn,
    livingOff: data.livingOff !== undefined ? data.livingOff : existing.livingOff,
    // Sprachfassungen trägt nur lib/film-fassungen.ts ein. Ein normales Speichern darf sie nicht verlieren.
    fassungen: existing.fassungen ?? undefined,
    eigeneSprachen: existing.eigeneSprachen ?? undefined,
    filmTitles: existing.filmTitles ?? undefined,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
  }

  // Vollständiges set ohne undefined-Felder → gelöschte Keys verschwinden wirklich
  await adminDb().collection('dialogs').doc(id).set(stripUndefined(updated))
  return docToDialog(id, updated)
}

export async function deleteDialog(
  id: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<boolean> {
  const existing = await getDialog(id, userId, profile)
  if (!existing) return false

  const isOwner = existing.userId === userId
  let isClassTeacher = profile?.role === 'master'
  if (!isOwner && existing.classId) {
    const classroom = await getClass(existing.classId)
    isClassTeacher = isClassTeacher || (!!classroom && classroom.teacherId === userId)
  }
  if (!isOwner && !isClassTeacher) return false

  await adminDb().collection('dialogs').doc(id).delete()
  // Sprachfassungen liegen neben dem Film (lib/film-fassungen.ts) und gehen mit.
  const fassungen = await adminDb().collection('filmFassungen').where('dialogId', '==', id).get()
  if (!fassungen.empty) {
    const batch = adminDb().batch()
    for (const d of fassungen.docs) batch.delete(d.ref)
    await batch.commit()
  }
  return true
}

export async function getDialogByShareToken(token: string): Promise<Dialog | null> {
  const snap = await adminDb()
    .collection('dialogs')
    .where('shareToken', '==', token)
    .limit(1)
    .get()
  if (snap.empty) return null
  const doc = snap.docs[0]
  return docToDialog(doc.id, doc.data() as DialogDoc)
}

export async function setDialogSharing(
  id: string,
  userId: string,
  enabled: boolean,
  profile?: UserProfile | null,
): Promise<Dialog | null> {
  const existing = await getDialog(id, userId, profile)
  if (!existing) return null
  // Klasseninhalte: kein Link-Teilen (nur persönliche Bibliothek → Öffentlichkeit).
  if (existing.classId) return null

  const shareToken = enabled ? randomUUID() : null
  await adminDb()
    .collection('dialogs')
    .doc(id)
    .update({
      shareToken,
      updatedAt: new Date().toISOString(),
    })

  return { ...existing, shareToken, updatedAt: new Date().toISOString() }
}

/** Alle Dialoge eines persönlichen Ordners öffentlich freigeben oder Freigabe beenden. */
export async function setFolderSharing(
  folderId: string,
  userId: string,
  enabled: boolean,
): Promise<{ updated: number; dialogs: Dialog[] } | null> {
  const folder = await getFolder(folderId)
  if (!folder || folder.userId !== userId || folder.scope === 'class') {
    return null
  }

  const snap = await adminDb()
    .collection('dialogs')
    .where('userId', '==', userId)
    .where('folderId', '==', folderId)
    .get()

  const now = new Date().toISOString()
  const dialogs: Dialog[] = []
  const batch = adminDb().batch()
  let ops = 0

  for (const doc of snap.docs) {
    const data = doc.data() as DialogDoc
    if (data.classId) continue
    const shareToken = enabled
      ? data.shareToken && String(data.shareToken).length > 0
        ? String(data.shareToken)
        : randomUUID()
      : null
    batch.update(doc.ref, { shareToken, updatedAt: now })
    ops++
    dialogs.push(
      docToDialog(doc.id, {
        ...data,
        shareToken,
        updatedAt: now,
      }),
    )
  }

  if (ops > 0) await batch.commit()
  return { updated: ops, dialogs }
}

export async function cloneDialog(
  source: Dialog,
  userId: string,
  folderId?: string | null,
): Promise<Dialog> {
  let classId: string | null = null
  if (folderId) {
    const folder = await getFolder(folderId)
    if (folder?.scope === 'class') classId = folder.classId ?? null
  }

  const now = new Date().toISOString()
  const doc: DialogDoc = {
    userId,
    title: `${source.title} (geteilt)`,
    sourceLanguage: source.sourceLanguage,
    targetLanguage: source.targetLanguage,
    length: source.length,
    sections: sanitizeSections(JSON.parse(JSON.stringify(source.sections)) as DialogSection[]),
    folderId: folderId ?? null,
    classId,
    creationMode: source.creationMode,
    creationPrompt: source.creationPrompt,
    // Kein creationChat — private Prompt-Historie bleibt beim Original.
    imageDirection: source.imageDirection,
    filmPrompt: source.filmPrompt,
    filmPlan: source.filmPlan
      ? JSON.parse(JSON.stringify(source.filmPlan))
      : undefined,
    soundDirection: source.soundDirection,
    speechDirection: source.speechDirection,
    filmBookends: source.filmBookends,
    speechEngine: source.speechEngine,
    filmStoryboard: source.filmStoryboard
      ? JSON.parse(JSON.stringify(source.filmStoryboard))
      : undefined,
    referenceImageUrl: source.referenceImageUrl,
    referenceImagePrompt: source.referenceImagePrompt,
    speakerProfiles: source.speakerProfiles
      ? JSON.parse(JSON.stringify(source.speakerProfiles))
      : undefined,
    characterBible: source.characterBible
      ? JSON.parse(JSON.stringify(source.characterBible))
      : undefined,
    storyMeta: source.storyMeta
      ? JSON.parse(JSON.stringify(source.storyMeta))
      : undefined,
    catalogCast: source.catalogCast
      ? JSON.parse(JSON.stringify(source.catalogCast))
      : undefined,
    paintStyleId: source.paintStyleId,
    stageStyleSentence: source.stageStyleSentence,
    stageStyleImageUrl: source.stageStyleImageUrl,
    stageRooms: source.stageRooms
      ? JSON.parse(JSON.stringify(source.stageRooms))
      : undefined,
    stagePlaces: source.stagePlaces
      ? JSON.parse(JSON.stringify(source.stagePlaces))
      : undefined,
    stageFigures: source.stageFigures
      ? JSON.parse(JSON.stringify(source.stageFigures))
      : undefined,
    stageFigureCards: source.stageFigureCards
      ? JSON.parse(JSON.stringify(source.stageFigureCards))
      : undefined,
    stageFigurePoses: source.stageFigurePoses
      ? JSON.parse(JSON.stringify(source.stageFigurePoses))
      : undefined,
    stageLooks: source.stageLooks ? JSON.parse(JSON.stringify(source.stageLooks)) : undefined,
    stageScenePlan: source.stageScenePlan
      ? JSON.parse(JSON.stringify(source.stageScenePlan))
      : undefined,
    stageShotPlan: source.stageShotPlan
      ? JSON.parse(JSON.stringify(source.stageShotPlan))
      : undefined,
    regieReport: source.regieReport ? JSON.parse(JSON.stringify(source.regieReport)) : undefined,
    regieVisionOn: source.regieVisionOn,
    livingOff: source.livingOff,
    filmInventory: source.filmInventory
      ? JSON.parse(JSON.stringify(source.filmInventory))
      : undefined,
    createdAt: now,
    updatedAt: now,
  }
  const ref = await adminDb().collection('dialogs').add(doc)
  return docToDialog(ref.id, doc)
}

async function forkOpenEdit(
  sourceId: string,
  source: Dialog,
  editorId: string,
  data: Parameters<typeof updateDialog>[2],
  profile?: UserProfile | null,
): Promise<Dialog | null> {
  const known = source.forks?.[editorId]
  if (known) {
    const dialog = await updateDialog(known, editorId, data, profile)
    if (dialog && dialog.userId === editorId) return { ...dialog, forked: true }
  }
  const now = new Date().toISOString()
  const snap = forkSnapshot(source, editorId, sourceId)
  const doc: DialogDoc = stripUndefined({
    userId: editorId,
    title: snap.title,
    sourceLanguage: snap.sourceLanguage,
    targetLanguage: snap.targetLanguage,
    length: snap.length,
    sections: sanitizeSections(JSON.parse(JSON.stringify(snap.sections)) as DialogSection[]),
    folderId: null,
    classId: null,
    shareToken: null,
    filmPublish: 'none',
    projectPublish: 'none',
    forkedFromId: sourceId,
    forkedFromTitle: source.title,
    creationMode: snap.creationMode,
    creationPrompt: snap.creationPrompt,
    imageDirection: snap.imageDirection,
    filmPrompt: snap.filmPrompt,
    filmPlan: snap.filmPlan ? JSON.parse(JSON.stringify(snap.filmPlan)) : undefined,
    soundDirection: snap.soundDirection,
    speechDirection: snap.speechDirection,
    filmStoryboard: snap.filmStoryboard ? JSON.parse(JSON.stringify(snap.filmStoryboard)) : undefined,
    referenceImageUrl: snap.referenceImageUrl,
    referenceImagePrompt: snap.referenceImagePrompt,
    speakerProfiles: snap.speakerProfiles ? JSON.parse(JSON.stringify(snap.speakerProfiles)) : undefined,
    characterBible: snap.characterBible ? JSON.parse(JSON.stringify(snap.characterBible)) : undefined,
    speakerVoices: snap.speakerVoices ? JSON.parse(JSON.stringify(snap.speakerVoices)) : undefined,
    visualScript: snap.visualScript ? JSON.parse(JSON.stringify(snap.visualScript)) : undefined,
    visualBrief: snap.visualBrief ? JSON.parse(JSON.stringify(snap.visualBrief)) : undefined,
    storyMeta: snap.storyMeta ? JSON.parse(JSON.stringify(snap.storyMeta)) : undefined,
    filmInventory: snap.filmInventory ? JSON.parse(JSON.stringify(snap.filmInventory)) : undefined,
    catalogCast: snap.catalogCast ? JSON.parse(JSON.stringify(snap.catalogCast)) : undefined,
    paintStyleId: snap.paintStyleId,
    stageStyleSentence: snap.stageStyleSentence,
    stageStyleImageUrl: snap.stageStyleImageUrl,
    stageRooms: snap.stageRooms ? JSON.parse(JSON.stringify(snap.stageRooms)) : undefined,
    stagePlaces: snap.stagePlaces ? JSON.parse(JSON.stringify(snap.stagePlaces)) : undefined,
    stageFigures: snap.stageFigures ? JSON.parse(JSON.stringify(snap.stageFigures)) : undefined,
    stageFigureCards: snap.stageFigureCards
      ? JSON.parse(JSON.stringify(snap.stageFigureCards))
      : undefined,
    stageFigurePoses: snap.stageFigurePoses
      ? JSON.parse(JSON.stringify(snap.stageFigurePoses))
      : undefined,
    stageLooks: snap.stageLooks ? JSON.parse(JSON.stringify(snap.stageLooks)) : undefined,
    stageScenePlan: snap.stageScenePlan ? JSON.parse(JSON.stringify(snap.stageScenePlan)) : undefined,
    stageShotPlan: snap.stageShotPlan ? JSON.parse(JSON.stringify(snap.stageShotPlan)) : undefined,
    regieReport: snap.regieReport ? JSON.parse(JSON.stringify(snap.regieReport)) : undefined,
    regieVisionOn: snap.regieVisionOn,
    livingOff: snap.livingOff,
    createdAt: now,
    updatedAt: now,
  })
  const created = await adminDb().collection('dialogs').add(doc)
  await adminDb()
    .collection('dialogs')
    .doc(sourceId)
    .update({ [`forks.${editorId}`]: created.id })
  const dialog = await updateDialog(created.id, editorId, data, profile)
  if (!dialog) return docToDialog(created.id, doc)
  return { ...dialog, forked: true }
}

export interface FilmCard {
  id: string
  title: string
  previewUrl: string
  ownerName: string
  filmLive: boolean
  projectLive: boolean
  filmPending: boolean
  projectPending: boolean
  shareToken: string | null
  forkedFromTitle: string | null
}

async function ownerName(userId: string, cache: Map<string, string>): Promise<string> {
  const known = cache.get(userId)
  if (known !== undefined) return known
  const profile = await getUserProfile(userId)
  const name = profile?.name?.trim() || ''
  cache.set(userId, name)
  return name
}

function toCard(dialog: Dialog, ownerNameText: string): FilmCard {
  return {
    id: dialog.id,
    title: dialog.title,
    previewUrl: previewUrlFromDialog(dialog),
    ownerName: ownerNameText,
    filmLive: dialog.filmPublish === 'live',
    projectLive: dialog.projectPublish === 'live',
    filmPending: dialog.filmPublish === 'pending',
    projectPending: dialog.projectPublish === 'pending',
    shareToken: dialog.shareToken ?? null,
    forkedFromTitle: dialog.forkedFromTitle ?? null,
  }
}

async function dialogsWhere(field: 'filmPublish' | 'projectPublish', state: PublishState) {
  const snap = await adminDb().collection('dialogs').where(field, '==', state).get()
  return snap.docs.map((doc) => docToDialog(doc.id, doc.data() as DialogDoc))
}

export async function listPublishedFilms(): Promise<FilmCard[]> {
  const [byFilm, byProject] = await Promise.all([
    dialogsWhere('filmPublish', 'live'),
    dialogsWhere('projectPublish', 'live'),
  ])
  const byId = new Map<string, Dialog>()
  for (const dialog of [...byFilm, ...byProject]) byId.set(dialog.id, dialog)
  const names = new Map<string, string>()
  const cards: FilmCard[] = []
  for (const dialog of byId.values()) {
    cards.push(toCard(dialog, await ownerName(dialog.userId, names)))
  }
  return cards.sort((a, b) => a.title.localeCompare(b.title, 'de'))
}

export async function listPublishQueue(): Promise<FilmCard[]> {
  const [films, projects] = await Promise.all([
    dialogsWhere('filmPublish', 'pending'),
    dialogsWhere('projectPublish', 'pending'),
  ])
  const byId = new Map<string, Dialog>()
  for (const dialog of [...films, ...projects]) byId.set(dialog.id, dialog)
  const names = new Map<string, string>()
  const cards: FilmCard[] = []
  for (const dialog of byId.values()) {
    cards.push(toCard(dialog, await ownerName(dialog.userId, names)))
  }
  return cards
}

export async function requestPublish(
  id: string,
  userId: string,
  level: PublishLevel,
  profile?: UserProfile | null,
): Promise<Dialog | null> {
  const existing = await getDialog(id, userId, profile)
  if (!existing || existing.userId !== userId || existing.classId) return null
  const state = nextPublishState(isPublishAdmin(profile))
  const patch: Record<string, unknown> = {
    updatedAt: new Date().toISOString(),
  }
  if (level === 'film' || level === 'project') patch.filmPublish = state
  if (level === 'project') patch.projectPublish = state
  if (state === 'live' && !existing.shareToken) patch.shareToken = randomUUID()
  await adminDb().collection('dialogs').doc(id).update(patch)
  return getDialog(id, userId, profile)
}

export async function reviewPublish(
  id: string,
  level: PublishLevel,
  decision: 'live' | 'none',
  profile?: UserProfile | null,
): Promise<Dialog | null> {
  if (!isPublishAdmin(profile)) return null
  const snap = await adminDb().collection('dialogs').doc(id).get()
  if (!snap.exists) return null
  const data = snap.data() as DialogDoc
  const patch: Record<string, unknown> = { updatedAt: new Date().toISOString() }
  if (level === 'film' || (level === 'project' && decision === 'live')) patch.filmPublish = decision
  if (level === 'project') patch.projectPublish = decision
  if (decision === 'live' && !data.shareToken) patch.shareToken = randomUUID()
  await snap.ref.update(patch)
  return docToDialog(snap.id, { ...data, ...patch } as DialogDoc)
}

export async function seedStudentCodes(codes: string[]): Promise<void> {
  const batch = adminDb().batch()
  for (const code of codes) {
    const ref = adminDb().collection('studentCodes').doc(code)
    batch.set(
      ref,
      {
        label: `Demo-Code ${code}`,
        createdAt: new Date().toISOString(),
      },
      { merge: true },
    )
  }
  await batch.commit()
}
