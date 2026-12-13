import { FieldPath } from 'firebase-admin/firestore'
import { adminDb } from './firebase-admin.js'
import { ensureThumbForUrl } from './image-thumb.js'
import { collectImageUrls } from '../shared/image-thumb.js'

const COLLECTIONS = ['dialogs', 'storyAssets', 'publicCatalogItems'] as const
const NEW_PER_CALL = 12

export type ThumbBackfillCursor = {
  col: (typeof COLLECTIONS)[number]
  after: string
  docId: string
  index: number
}

export type ThumbBackfillResult = {
  made: number
  already: number
  missing: number
  cursor: string | null
  done: boolean
}

function parseCursor(raw?: string): ThumbBackfillCursor {
  if (!raw) return { col: 'dialogs', after: '', docId: '', index: 0 }
  try {
    const data = JSON.parse(raw) as Partial<ThumbBackfillCursor>
    const col = COLLECTIONS.includes(data.col as ThumbBackfillCursor['col'])
      ? (data.col as ThumbBackfillCursor['col'])
      : 'dialogs'
    return {
      col,
      after: typeof data.after === 'string' ? data.after : '',
      docId: typeof data.docId === 'string' ? data.docId : '',
      index: typeof data.index === 'number' && data.index > 0 ? data.index : 0,
    }
  } catch {
    return { col: 'dialogs', after: '', docId: '', index: 0 }
  }
}

/** Ein Stück der alten Bilder. Der Knopf ruft das so lange auf, bis done wahr ist. */
export async function backfillImageThumbs(cursorText?: string): Promise<ThumbBackfillResult> {
  const cursor = parseCursor(cursorText)
  let { col, after, docId, index } = cursor
  let made = 0
  let already = 0
  let missing = 0
  let reads = 0
  const db = adminDb()

  while (reads < 40 && made < NEW_PER_CALL) {
    let data: FirebaseFirestore.DocumentData | undefined
    if (!docId) {
      let query = db.collection(col).orderBy(FieldPath.documentId()).limit(1)
      if (after) query = query.startAfter(after)
      const snap = await query.get()
      reads += 1
      if (snap.empty) {
        const next = COLLECTIONS[COLLECTIONS.indexOf(col) + 1]
        if (!next) {
          return { made, already, missing, cursor: null, done: true }
        }
        col = next
        after = ''
        continue
      }
      docId = snap.docs[0].id
      data = snap.docs[0].data()
      index = 0
    } else {
      const snap = await db.collection(col).doc(docId).get()
      reads += 1
      if (!snap.exists) {
        after = docId
        docId = ''
        index = 0
        continue
      }
      data = snap.data()
    }

    const urls = collectImageUrls(data)
    let checks = 0
    while (index < urls.length && made < NEW_PER_CALL && checks < 80) {
      checks += 1
      const result = await ensureThumbForUrl(urls[index])
      index += 1
      if (result === 'made') made += 1
      else if (result === 'already') already += 1
      else missing += 1
    }
    if (index >= urls.length) {
      after = docId
      docId = ''
      index = 0
    }
  }

  const done = false
  return {
    made,
    already,
    missing,
    cursor: JSON.stringify({ col, after, docId, index }),
    done,
  }
}
