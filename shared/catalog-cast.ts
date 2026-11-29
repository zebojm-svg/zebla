/** Bilder aus dem Katalog, die die Regie für diese Geschichte nehmen soll. */

export interface CatalogCast {
  personIds: string[]
  placeIds: string[]
}

export function emptyCatalogCast(): CatalogCast {
  return { personIds: [], placeIds: [] }
}

export function namesMatch(assetName: string, want: string): boolean {
  const left = assetName.trim().toLowerCase()
  const right = want.trim().toLowerCase()
  if (!left || !right) return false
  if (left === right) return true
  if (left.length >= 3 && right.includes(left)) return true
  if (right.length >= 3 && left.includes(right)) return true
  return false
}

/** Neues Katalogbild für diese Figur oder diesen Ort — alte Wahl mit gleichem Namen fällt weg. */
export function catalogCastWithAsset(
  cast: CatalogCast | null | undefined,
  library: Array<{ id: string; name?: string }>,
  slot: 'personIds' | 'placeIds',
  assetId: string,
  name: string,
): CatalogCast {
  const base = cast ?? emptyCatalogCast()
  const key = slot
  const filtered = base[key].filter((id) => {
    const asset = library.find((item) => item.id === id)
    if (!asset) return true
    return !namesMatch(asset.name || '', name)
  })
  const ids = filtered.includes(assetId) ? filtered : [...filtered, assetId]
  return { ...base, [key]: ids }
}

export function pickedCastUrl(
  library: Array<{ id: string; name?: string; imageUrl?: string; tags?: string[] }>,
  ids: string[] | undefined,
  name: string,
): string | undefined {
  if (!ids?.length) return undefined
  for (const id of ids) {
    const asset = library.find((item) => item.id === id)
    if (!asset?.imageUrl?.startsWith('http')) continue
    if ((asset.tags ?? []).includes('stammbild:verworfen')) continue
    if (namesMatch(asset.name || '', name)) return asset.imageUrl
  }
  return undefined
}
