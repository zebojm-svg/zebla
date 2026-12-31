import type { Dialog } from './types.js'

/** Felder, die ein veröffentlichter Film nicht nach aussen gibt: Konto, Ordner, Klassen, Arbeitsnotizen. */
const PRIVATE_KEYS = [
  'id',
  'userId',
  'folderId',
  'classId',
  'shareToken',
  'filmPublish',
  'projectPublish',
  'forkedFromId',
  'forks',
  'creationPrompt',
  'creationChat',
  'filmPrompt',
  'regieReport',
  'createdAt',
  'updatedAt',
] as const

/** Der Film zum Abspielen ohne Anmeldung: alles, was Bilder, Ton und Untertitel brauchen. */
export function publicFilmView(dialog: Dialog): Partial<Dialog> {
  const out: Record<string, unknown> = { ...dialog }
  for (const key of PRIVATE_KEYS) delete out[key]
  return out as Partial<Dialog>
}
