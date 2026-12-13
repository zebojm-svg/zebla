/** Kleine WebP-Vorschau neben dem vollen Bild. Reine Adressen, ohne Speicher. */

const STORAGE_HOST = '://storage.googleapis.com/'

export function thumbStoragePath(path: string): string {
  const clean = path.split('?')[0]
  if (clean.endsWith('.thumb.webp')) return clean
  const slash = clean.lastIndexOf('/')
  const dot = clean.lastIndexOf('.')
  const stem = dot > slash ? clean.slice(0, dot) : clean
  return `${stem}.thumb.webp`
}

/** Volle Speicher-Adresse → Vorschau. Andere Adressen bleiben. */
export function thumbUrlFrom(url: string): string {
  const q = url.indexOf('?')
  const base = q >= 0 ? url.slice(0, q) : url
  const query = q >= 0 ? url.slice(q) : ''
  if (!base.includes(STORAGE_HOST) || base.endsWith('.thumb.webp')) return url
  const slash = base.lastIndexOf('/')
  const dot = base.lastIndexOf('.')
  const stem = dot > slash ? base.slice(0, dot) : base
  return `${stem}.thumb.webp${query}`
}

const IMAGE_URL = /https:\/\/storage\.googleapis\.com\/[^\s"'<>]+?\.(?:png|jpe?g|webp)(?:\?[^\s"'<>]*)?/gi

/** Alle vollen Bilder in einem Dialog oder einer Bibliothek. Vorschauen selbst nicht. */
export function collectImageUrls(value: unknown): string[] {
  const found = new Set<string>()
  const walk = (node: unknown) => {
    if (typeof node === 'string') {
      const matches = node.match(IMAGE_URL)
      if (!matches) return
      for (const url of matches) {
        const bare = url.split('?')[0]
        if (!bare.endsWith('.thumb.webp') && !bare.endsWith('.play.webp')) found.add(bare)
      }
      return
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }
    if (node && typeof node === 'object') {
      for (const item of Object.values(node)) walk(item)
    }
  }
  walk(value)
  return [...found]
}
