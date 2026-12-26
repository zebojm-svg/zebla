/**
 * Bewegungs-Regie: Die Bilder stehen still, aber an passenden Stellen bewegt sich eine Person,
 * zum Beispiel dreht Jonas den Kopf zur Tür, wenn Herr Brunner hereinkommt. Die Regie plant das
 * pro Szene. Jede Bewegung ist ein kleines Stück über dem Bild (wie beim Blinzeln), das bei der
 * geplanten Zeile weich einblendet und bis zur letzten Zeile der Bewegung bleibt.
 */
import { patchFor, type LivingPatch } from './film-mimic.js'
import { PRICE_RAPPEN } from './price-table.js'

export type StageMove = {
  id: string
  /** Ab dieser Zeile … */
  lineId: string
  /** … bis und mit dieser Zeile. */
  toLineId: string
  name: string
  /** Kurz auf Deutsch, für die Liste. */
  was: string
  /** Malauftrag für die Bild-KI (englisch), nur diese eine Veränderung. */
  auftrag: string
  /** Das Bild, auf dem sich die Person bewegt. */
  base: string
  /** Grosses Bild (Szene mit allen): teurer zu ändern als eine Nahaufnahme. */
  wide?: boolean
  patch?: LivingPatch
  /** Dasselbe Stück wie diese andere Bewegung: nichts neu malen. */
  sameAs?: string
  failed?: boolean
}

/** Das Stück einer Bewegung, auch wenn es von einer gleichen Bewegung stammt. */
export function movePatch(move: StageMove, all: StageMove[]): LivingPatch | undefined {
  if (move.patch?.url) return move.patch
  if (!move.sameAs) return undefined
  const other = all.find((item) => item.id === move.sameAs)
  return other?.patch?.url && other.base === move.base ? other.patch : undefined
}

/** Was eine Bewegung noch kostet. Schon gemalt oder gleich wie eine andere: nichts. */
export function moveCostRappen(move: StageMove, all: StageMove[]): number {
  if (movePatch(move, all)) return 0
  if (move.sameAs && all.some((item) => item.id === move.sameAs)) return 0
  return move.wide ? PRICE_RAPPEN.imageGood2k : PRICE_RAPPEN.imageLite1k
}

/**
 * Alle Bewegungs-Stücke auf diesem Bild, mit «zeigen» für die Zeile, die gerade läuft.
 * Alle zurückgeben (nicht nur die sichtbaren), damit das Ein- und Ausblenden weich ist.
 */
export function movePiecesAt(
  moves: StageMove[],
  shownUrl: string | undefined,
  lineId: string | undefined,
  order: string[],
): Array<{ patch: LivingPatch; show: boolean; name: string }> {
  if (!shownUrl) return []
  const at = lineId ? order.indexOf(lineId) : -1
  const out: Array<{ patch: LivingPatch; show: boolean; name: string; from: number }> = []
  for (const move of moves) {
    const patch = patchFor(movePatch(move, moves), shownUrl)
    if (!patch) continue
    const from = order.indexOf(move.lineId)
    const to = order.indexOf(move.toLineId)
    out.push({ patch, name: move.name, from, show: at >= 0 && from >= 0 && at >= from && at <= Math.max(from, to) })
  }
  // Zwei Bewegungen derselben Person auf einmal: die spätere gilt.
  for (const item of out) {
    if (!item.show) continue
    if (out.some((other) => other !== item && other.show && other.name === item.name && other.from > item.from)) item.show = false
  }
  // Gleiches Stück zweimal (wiederverwendet): nur einmal zeichnen.
  const seen = new Map<string, { patch: LivingPatch; show: boolean; name: string }>()
  for (const item of out) {
    const have = seen.get(item.patch.url)
    if (have) have.show = have.show || item.show
    else seen.set(item.patch.url, { patch: item.patch, show: item.show, name: item.name })
  }
  return [...seen.values()]
}

/** Überlappen sich zwei Stücke? Dann gilt die Bewegung, Blinzeln und Mund darunter ruhen. */
export function piecesOverlap(a: LivingPatch, b: LivingPatch): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
}

export type MoveRow = { n: number; lineId: string; url: string; wide: boolean; names: string[] }

/** Den Plan der Regie prüfen: nur Personen auf dem Bild, nur so lange dasselbe Bild läuft. */
export function parseMovePlan(
  raw: unknown,
  rows: MoveRow[],
  existing: StageMove[],
  newId: () => string,
): StageMove[] {
  const list = raw && typeof raw === 'object' ? (raw as { bewegungen?: unknown }).bewegungen : undefined
  if (!Array.isArray(list)) return []
  const out: StageMove[] = []
  for (const item of list.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const startAt = rows.findIndex((entry) => entry.n === Math.floor(Number(row.zeile)))
    if (startAt < 0) continue
    const start = rows[startAt]!
    const person = String(row.person ?? '').trim().toLowerCase()
    const name = start.names.find((known) => known.toLowerCase() === person)
    const auftrag = String(row.auftrag ?? '').trim().slice(0, 500)
    const was = String(row.was ?? '').trim().slice(0, 120)
    if (!name || !auftrag || !was) continue
    // Bis zur genannten Zeile, aber nie über einen Bildwechsel hinaus.
    const wantTo = Math.floor(Number(row.bis)) || start.n
    let endAt = startAt
    while (endAt + 1 < rows.length && rows[endAt + 1]!.url === start.url && rows[endAt + 1]!.n <= wantTo) endAt += 1
    const same = String(row.gleich_wie ?? '').trim()
    const twin = existing.find((move) => move.id === same && move.base === start.url && move.name === name)
    if (out.some((move) => move.lineId === start.lineId && move.name === name)) continue
    out.push({
      id: newId(),
      lineId: start.lineId,
      toLineId: rows[endAt]!.lineId,
      name,
      was,
      auftrag,
      base: start.url,
      ...(start.wide ? { wide: true } : {}),
      ...(twin ? { sameAs: twin.id } : {}),
    })
    if (out.length >= 8) break
  }
  return out
}

/** Malauftrag: nur diese Person, nur diese Veränderung, der Rest bleibt Pixel für Pixel. */
/** Wo die Person im Bild steht, aus ihrem Kasten: links, in der Mitte, rechts. */
export function placeWord(box: { x: number; w: number } | undefined): string {
  if (!box) return ''
  const center = box.x + box.w / 2
  return center < 0.36 ? 'on the left' : center > 0.64 ? 'on the right' : 'in the middle'
}

export function movePrompt(
  move: Pick<StageMove, 'name' | 'auftrag'>,
  where?: { place?: string; look?: string; others?: Array<{ name: string; place?: string }> },
): string {
  const who = move.name.trim()
  // Die Bild-KI kennt die Namen nicht: sagen, wo die Person steht und wie sie aussieht.
  const self = [where?.place, where?.look ? `(${where.look.trim().slice(0, 200)})` : ''].filter(Boolean).join(' ')
  const others = (where?.others ?? [])
    .map((item) => [item.name, item.place].filter(Boolean).join(' '))
    .filter(Boolean)
  const id = self ? `${who} is the person ${self}. ` : ''
  const still = others.length ? `Do not change ${others.join(', ')}. ` : ''
  return `Edit this picture. ${id}${who}: ${move.auftrag.trim()} ${still}Change only ${who}'s head, face, eyes or one arm as far as this needs. Do not add, lift or move any object; everything on the tables and in the hands stays exactly where it is. Keep ${who}'s hair, clothes and size. Every other pixel stays the same: the other people and their faces, the room, the light, the colours, the crop.`
}
