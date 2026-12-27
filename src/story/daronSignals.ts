/** Kleine Zeichen aus den Seiten an Daron (ohne Text der Person), z. B. ein Bild wurde verworfen. */
export type DaronSignal = { kind: 'verworfen'; dialogId: string; key: string }

const KEY = 'zebla.daron.signals'
const EVENT = 'zebla-daron-signal'

type Counts = Record<string, number>

function read(): Counts {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(KEY) ?? '{}') as Counts
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

export function signalCount(kind: DaronSignal['kind'], dialogId: string, key: string): number {
  return read()[`${kind}|${dialogId}|${key}`] ?? 0
}

export function sendDaronSignal(signal: DaronSignal): void {
  const counts = read()
  const id = `${signal.kind}|${signal.dialogId}|${signal.key}`
  counts[id] = (counts[id] ?? 0) + 1
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(counts))
  } catch {
    /* ohne Speicher zählt Daron nicht mit */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { ...signal, count: counts[id] } }))
}

export function onDaronSignal(fn: (signal: DaronSignal & { count: number }) => void): () => void {
  const listener = (event: Event) => fn((event as CustomEvent<DaronSignal & { count: number }>).detail)
  window.addEventListener(EVENT, listener)
  return () => window.removeEventListener(EVENT, listener)
}
