/** Abspiel-Fassung neben dem vollen Bild. 1920 px breit, WebP. Reine Adressen, ohne Speicher. */

const STORAGE_HOST = '://storage.googleapis.com/'

export function playStoragePath(path: string): string {
  const clean = path.split('?')[0]
  if (clean.endsWith('.play.webp') || clean.endsWith('.thumb.webp')) return clean
  const slash = clean.lastIndexOf('/')
  const dot = clean.lastIndexOf('.')
  const stem = dot > slash ? clean.slice(0, dot) : clean
  return `${stem}.play.webp`
}

/** Volle Speicher-Adresse → Abspiel-Fassung. Andere Adressen bleiben, auch die kleine Vorschau. */
export function playUrlFrom(url: string): string {
  const q = url.indexOf('?')
  const base = q >= 0 ? url.slice(0, q) : url
  const query = q >= 0 ? url.slice(q) : ''
  if (!base.includes(STORAGE_HOST) || base.endsWith('.play.webp') || base.endsWith('.thumb.webp')) return url
  const slash = base.lastIndexOf('/')
  const dot = base.lastIndexOf('.')
  const stem = dot > slash ? base.slice(0, dot) : base
  return `${stem}.play.webp${query}`
}
