/**
 * Ton der nächsten Zeilen im Voraus laden, damit beim Abspielen keine Zeile auf das Netz wartet.
 * Normale Zeilen: verstecktes Audio-Element lädt die Datei in den Browser-Speicher
 * (der Speicher erlaubt kein fetch aus dem Browser, Abspielen aber schon).
 * Gedanken und Chor brauchen die Bytes zum Mischen: die holt der eigene Server, einmal pro Zeile.
 */

const MEDIA_MAX = 12
const BLOB_MAX = 40

const media = new Map<string, HTMLAudioElement>()
const blobs = new Map<string, Promise<Blob>>()

function trim<T>(map: Map<string, T>, max: number, drop?: (value: T) => void) {
  while (map.size > max) {
    const first = map.keys().next().value as string | undefined
    if (first == null) return
    const value = map.get(first)
    map.delete(first)
    if (value !== undefined) drop?.(value)
  }
}

/** Datei einer normalen Zeile vorausladen. */
export function warmMedia(url: string): void {
  if (!url || typeof document === 'undefined') return
  if (media.has(url)) {
    const el = media.get(url)!
    media.delete(url)
    media.set(url, el)
    return
  }
  const el = document.createElement('audio')
  el.preload = 'auto'
  el.muted = true
  el.src = url
  try {
    el.load()
  } catch {
    /* Vorausladen ist nur eine Hilfe. */
  }
  media.set(url, el)
  trim(media, MEDIA_MAX, (old) => {
    old.removeAttribute('src')
    try {
      old.load()
    } catch {
      /* egal */
    }
  })
}

/** Bytes über den eigenen Server, einmal geholt, beim Fehler ein zweiter Versuch. */
export function cachedBlob(key: string, load: () => Promise<Blob>): Promise<Blob> {
  const have = blobs.get(key)
  if (have) return have
  const run = load()
    .catch(() => new Promise<Blob>((resolve, reject) => {
      window.setTimeout(() => load().then(resolve, reject), 600)
    }))
  blobs.set(key, run)
  run.catch(() => {
    if (blobs.get(key) === run) blobs.delete(key)
  })
  trim(blobs, BLOB_MAX)
  return run
}

export function lineBlobKey(dialogId: string, lineId: string, url: string, speaker?: string): string {
  return `${dialogId}|${lineId}|${speaker ?? ''}|${url}`
}
