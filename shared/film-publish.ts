/** Veröffentlichen: Film (nur Abspielen) und offenes Projekt. */

export type PublishLevel = 'film' | 'project'
export type PublishState = 'none' | 'pending' | 'live'

/** Admin steht in Firestore: Rolle master oder das Feld admin. Keine E-Mail. */
export function isPublishAdmin(
  profile: { role?: string | null; admin?: boolean | null } | null | undefined,
): boolean {
  if (!profile) return false
  return profile.role === 'master' || profile.admin === true
}

/** Der Admin ist sofort öffentlich. Alle anderen stellen einen Antrag. */
export function nextPublishState(admin: boolean): Exclude<PublishState, 'none'> {
  return admin ? 'live' : 'pending'
}

/** Fremdes privates Projekt ist nicht lesbar. Ein offenes Projekt ist lesbar. */
export function canReadProject(
  doc: { userId: string; projectPublish?: string | null },
  uid: string,
): boolean {
  if (!uid) return false
  if (doc.userId === uid) return true
  return doc.projectPublish === 'live'
}

/** Ein offenes Projekt bleibt für andere nur lesbar. */
export function canWriteProject(doc: { userId: string }, uid: string): boolean {
  return Boolean(uid) && doc.userId === uid
}

/** Felder, die ein Speichern vom Browser nicht setzen darf. */
export const PRIVILEGED_DIALOG_FIELDS = [
  'filmPublish',
  'projectPublish',
  'forks',
  'forkedFromId',
  'forkedFromTitle',
  'userId',
  'shareToken',
  'id',
  'classId',
] as const

const CLIENT_DIALOG_FIELDS = [
  'title',
  'sourceLanguage',
  'targetLanguage',
  'sections',
  'folderId',
  'creationMode',
  'creationPrompt',
  'creationChat',
  'imageDirection',
  'filmPrompt',
  'filmPlan',
  'soundDirection',
  'speechDirection',
  'speechEngine',
  'filmStoryboard',
  'referenceImageUrl',
  'referenceImagePrompt',
  'speakerProfiles',
  'characterBible',
  'speakerVoices',
  'visualScript',
  'visualBrief',
  'storyMeta',
  'filmInventory',
  'catalogCast',
  'paintStyleId',
  'stageStyleSentence',
  'stageStyleImageUrl',
  'stageRooms',
  'stagePlaces',
  'stageFigures',
  'stageFigureCards',
  'stageFigurePoses',
  'stageLooks',
  'stageScenePlan',
  'stageShotPlan',
  'regieReport',
  'regieVisionOn',
  'livingOff',
] as const

/** Nur harmlose Felder. Freigabe, Eigentümer und Kopie bleiben, wie der Server sie gesetzt hat. */
export function clientDialogPatch(body: object | null | undefined): Record<string, unknown> {
  const src = body && typeof body === 'object' ? (body as Record<string, unknown>) : {}
  const out: Record<string, unknown> = {}
  for (const key of CLIENT_DIALOG_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(src, key)) out[key] = src[key]
  }
  for (const key of PRIVILEGED_DIALOG_FIELDS) delete out[key]
  return out
}

export function previewUrlFromDialog(dialog: {
  sections?: Array<{ lines?: Array<{ imageUrl?: string | null }> }>
  stageStyleImageUrl?: string | null
  stageRooms?: Array<{ imageUrl?: string | null }> | null
  filmStoryboard?: {
    panels?: Array<{ stillUrl?: string | null; stageBeautifyUrl?: string | null }>
  } | null
  referenceImageUrl?: string | null
}): string {
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (line.imageUrl) return line.imageUrl
    }
  }
  if (dialog.stageStyleImageUrl) return dialog.stageStyleImageUrl
  for (const room of dialog.stageRooms ?? []) {
    if (room.imageUrl) return room.imageUrl
  }
  for (const panel of dialog.filmStoryboard?.panels ?? []) {
    if (panel.stageBeautifyUrl) return panel.stageBeautifyUrl
    if (panel.stillUrl) return panel.stillUrl
  }
  return dialog.referenceImageUrl || ''
}

/** Die Kopie gehört dem, der sie anlegt. Bilder bleiben dieselben Adressen. */
export function forkSnapshot<T extends { userId: string; title: string; sections?: unknown }>(
  source: T,
  editorId: string,
  sourceId: string,
): T & {
  userId: string
  folderId: null
  classId: null
  shareToken: null
  filmPublish: 'none'
  projectPublish: 'none'
  forkedFromId: string
  forkedFromTitle: string
} {
  const copy = {
    ...source,
    userId: editorId,
    folderId: null as null,
    classId: null as null,
    shareToken: null as null,
    filmPublish: 'none' as const,
    projectPublish: 'none' as const,
    forkedFromId: sourceId,
    forkedFromTitle: source.title,
  }
  delete (copy as { forks?: unknown }).forks
  return copy
}
