const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp'])
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024
/** Vercel-Anfrage bleibt darunter. */
const MAX_DATA_BYTES = 2_800_000

export async function readImageFileAsDataUrl(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Das Bild ist grösser als 20 MB.')
  }
  const type = (file.type || '').toLowerCase()
  if (!ALLOWED.has(type)) {
    throw new Error('Bitte PNG, JPG oder WebP.')
  }
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const maxEdge = img.naturalWidth >= 2000 ? 3840 : Math.max(img.naturalWidth, 1280)
    let width = img.naturalWidth
    let height = img.naturalHeight
    const scale = Math.min(1, maxEdge / Math.max(width, height))
    width = Math.max(1, Math.round(width * scale))
    height = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Bild konnte nicht gelesen werden.')
    ctx.drawImage(img, 0, 0, width, height)
    let quality = 0.92
    let dataUrl = canvas.toDataURL('image/jpeg', quality)
    while (dataUrl.length > MAX_DATA_BYTES * 1.37 && quality > 0.55) {
      quality -= 0.08
      dataUrl = canvas.toDataURL('image/jpeg', quality)
    }
    if (dataUrl.length > MAX_DATA_BYTES * 1.37) {
      throw new Error('Das Bild ist nach dem Verkleinern noch zu gross.')
    }
    return dataUrl
  } finally {
    URL.revokeObjectURL(url)
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Bild konnte nicht gelesen werden.'))
    img.src = url
  })
}
