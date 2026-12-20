export async function downloadImageUrl(url: string, filename: string): Promise<void> {
  const clean = url.trim()
  if (!clean) return
  try {
    const res = await fetch(clean)
    if (!res.ok) throw new Error('Bild nicht erreichbar')
    const blob = await res.blob()
    const href = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = href
    a.download = filename
    a.click()
    URL.revokeObjectURL(href)
  } catch {
    window.open(clean, '_blank', 'noopener')
  }
}
