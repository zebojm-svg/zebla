/**
 * Aufträge von Daron an das Team. Der Chat legt einen Auftrag ab, die zuständige Stelle
 * (Regie im Bild-Editor, Kira im Tab Mimik) holt ihn ab und führt ihn mit ihren eigenen
 * Kostenfragen aus. Ein Auftrag gilt kurz und nur für seinen Film.
 */
import type { DaronAuftrag } from '../../shared/film-team'

export type DaronOrder = DaronAuftrag & { dialogId: string; at: number }

const KEY = 'zebla.daron.order'
const EVENT = 'zebla-daron-order'
const FRESH_MS = 5 * 60_000

/** notify=false: nur ablegen (die Zielseite öffnet sich erst und holt ihn beim Laden ab). */
export function putDaronOrder(dialogId: string, auftrag: DaronAuftrag, notify = true) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...auftrag, dialogId, at: Date.now() }))
  } catch {
    // ohne Speicher: nur das Ereignis
  }
  if (notify) window.dispatchEvent(new Event(EVENT))
}

/** Holt einen passenden Auftrag ab (und löscht ihn), sonst null. */
export function takeDaronOrder(dialogId: string, arts: Array<DaronAuftrag['art']>): DaronOrder | null {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    if (!raw) return null
    const order = JSON.parse(raw) as DaronOrder
    if (Date.now() - (order.at || 0) > FRESH_MS) {
      window.sessionStorage.removeItem(KEY)
      return null
    }
    if (order.dialogId !== dialogId || !arts.includes(order.art)) return null
    window.sessionStorage.removeItem(KEY)
    return order
  } catch {
    return null
  }
}

export function onDaronOrder(listener: () => void): () => void {
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
