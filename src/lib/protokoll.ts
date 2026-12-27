/**
 * Protokoll zur Fehlersuche: was wann gedrückt wurde und was Zebla damit gemacht hat.
 * Nur eingeschaltet, nur im Browser (localStorage), bis man es herunterlädt.
 * Es schreibt keine Eingaben aus Textfeldern und keine Zugangsdaten mit, nur Knopfnamen,
 * Seiten, Server-Routen mit Dauer und Ergebnis, und Fehlermeldungen.
 * Ausnahme: das Gespräch mit Daron (Frage und Antwort), damit man später sieht, was gefragt wurde.
 */

const ON_KEY = 'zebla.protokoll.on'
const LOG_KEY = 'zebla.protokoll.log'
const MAX_ENTRIES = 3000

type Kind = 'start' | 'seite' | 'klick' | 'wahl' | 'aufruf' | 'antwort' | 'fehler' | 'daron'

type Entry = { t: number; k: Kind; m: string }

const listeners = new Set<() => void>()
let installed = false
let cache: Entry[] | null = null
let saveTimer: number | undefined

function read(): Entry[] {
  if (cache) return cache
  try {
    const raw = window.localStorage.getItem(LOG_KEY)
    const parsed = raw ? (JSON.parse(raw) as unknown) : []
    cache = Array.isArray(parsed) ? (parsed as Entry[]) : []
  } catch {
    cache = []
  }
  return cache
}

function save() {
  if (saveTimer !== undefined) return
  saveTimer = window.setTimeout(() => {
    saveTimer = undefined
    try {
      window.localStorage.setItem(LOG_KEY, JSON.stringify(read()))
    } catch {
      // Speicher voll: die ältere Hälfte weg und nochmals.
      cache = read().slice(-Math.floor(MAX_ENTRIES / 2))
      try {
        window.localStorage.setItem(LOG_KEY, JSON.stringify(cache))
      } catch {
        /* dann eben nur im Speicher */
      }
    }
  }, 400)
}

/** Fenster, Browser-Zoom und Fingerzoom: erklärt abgeschnittene Seiten. */
export function screenInfo(): string {
  const view = window.visualViewport
  const pinch = view ? ` · Fingerzoom ${Math.round(view.scale * 100)}%` : ''
  const wide = document.documentElement.scrollWidth > window.innerWidth + 1 ? ` · Seite breiter (${document.documentElement.scrollWidth}px)` : ''
  return `Fenster ${window.innerWidth}×${window.innerHeight}, Zoom ${Math.round(window.devicePixelRatio * 100)}%${pinch}${wide}`
}

export function protokollOn(): boolean {
  try {
    return window.localStorage.getItem(ON_KEY) === '1'
  } catch {
    return false
  }
}

export function protokollCount(): number {
  return read().length
}

export function onProtokollChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function changed() {
  for (const listener of listeners) listener()
}

export function logProtokoll(k: Kind, m: string) {
  if (!protokollOn()) return
  const list = read()
  list.push({ t: Date.now(), k, m: m.replace(/\s+/g, ' ').trim().slice(0, k === 'daron' ? 2000 : 400) })
  if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES)
  save()
  changed()
}

export function setProtokollOn(on: boolean) {
  try {
    if (on) window.localStorage.setItem(ON_KEY, '1')
    else window.localStorage.removeItem(ON_KEY)
  } catch {
    /* ohne Speicher kein Protokoll */
  }
  if (on) {
    installProtokoll()
    logProtokoll('start', `Protokoll an · ${navigator.userAgent} · ${screenInfo()}`)
    logProtokoll('seite', location.pathname)
  }
  changed()
}

export function clearProtokoll() {
  cache = []
  try {
    window.localStorage.removeItem(LOG_KEY)
  } catch {
    /* egal */
  }
  changed()
}

function stamp(t: number): string {
  const d = new Date(t)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
}

export function protokollText(): string {
  const label: Record<Kind, string> = {
    start: 'START  ',
    seite: 'SEITE  ',
    klick: 'KLICK  ',
    wahl: 'WAHL   ',
    aufruf: 'SERVER→',
    antwort: 'SERVER←',
    fehler: 'FEHLER ',
    daron: 'DARON  ',
  }
  return read()
    .map((entry) => `${stamp(entry.t)}  ${label[entry.k] ?? entry.k}  ${entry.m}`)
    .join('\n')
}

export function downloadProtokoll() {
  const blob = new Blob([protokollText() + '\n'], { type: 'text/plain;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  link.href = url
  link.download = `zebla-protokoll-${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}.txt`
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

/** Name eines Knopfs, wie man ihn sieht. Nie der Inhalt eines Textfelds. */
function nameOf(el: Element): string {
  const aria = el.getAttribute('aria-label')?.trim()
  const text = (el as HTMLElement).innerText?.trim()
  const title = el.getAttribute('title')?.trim()
  return (aria || text || title || el.tagName.toLowerCase()).slice(0, 120)
}

function pageOf(): string {
  const heading = document.querySelector('h1')?.textContent?.trim()
  return heading ? `${location.pathname} «${heading.slice(0, 40)}»` : location.pathname
}

function onClick(event: MouseEvent) {
  const target = event.target as Element | null
  if (!target?.closest) return
  const el = target.closest('button, a, summary, [role="button"], [role="menuitem"], [role="tab"], label')
  if (!el) return
  if (el.tagName === 'LABEL') {
    const box = el.querySelector('input[type="checkbox"], input[type="radio"]') as HTMLInputElement | null
    // Ein Klick auf den Text löst einen zweiten Klick auf das Kästchen aus: nur den zählen.
    if (!box || target.tagName !== 'INPUT') return
    // Der Wert kommt nach dem Klick: kurz warten.
    window.setTimeout(() => logProtokoll('wahl', `${nameOf(el)} → ${box.checked ? 'an' : 'aus'} · ${pageOf()}`), 0)
    return
  }
  const disabled = (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true'
  const href = el.tagName === 'A' ? ` → ${(el as HTMLAnchorElement).getAttribute('href') ?? ''}` : ''
  logProtokoll('klick', `${nameOf(el)}${disabled ? ' (gesperrt)' : ''}${href} · ${pageOf()}`)
}

function onChange(event: Event) {
  const el = event.target as HTMLElement | null
  if (!el) return
  if (el.tagName === 'SELECT') {
    const select = el as HTMLSelectElement
    const label = select.getAttribute('aria-label') || select.closest('label')?.firstChild?.textContent || select.name || 'Auswahl'
    logProtokoll('wahl', `${label.trim().slice(0, 60)} → ${select.selectedOptions[0]?.text?.trim().slice(0, 80) ?? ''} · ${pageOf()}`)
    return
  }
  if (el.tagName === 'INPUT') {
    const input = el as HTMLInputElement
    if (input.type === 'file') logProtokoll('wahl', `Datei gewählt (${input.files?.length ?? 0}) · ${pageOf()}`)
    if (input.type === 'range') logProtokoll('wahl', `Regler ${input.getAttribute('aria-label') ?? ''} → ${input.value} · ${pageOf()}`)
  }
}

let lastPath = ''
function onPage() {
  if (location.pathname === lastPath) return
  lastPath = location.pathname
  logProtokoll('seite', location.pathname)
  window.setTimeout(() => logProtokoll('seite', screenInfo()), 800)
}

/** Einmal beim Start: hört nur zu, wenn das Protokoll an ist. */
export function installProtokoll() {
  if (installed || typeof window === 'undefined') return
  installed = true
  lastPath = location.pathname
  document.addEventListener('click', onClick, true)
  document.addEventListener('change', onChange, true)
  window.addEventListener('popstate', onPage)
  for (const method of ['pushState', 'replaceState'] as const) {
    const original = history[method].bind(history)
    history[method] = ((...args: Parameters<History['pushState']>) => {
      original(...args)
      onPage()
    }) as History['pushState']
  }
  window.addEventListener('error', (event) => {
    logProtokoll('fehler', `Absturz im Browser: ${event.message} (${String(event.filename).split('/').pop()}:${event.lineno})`)
  })
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason instanceof Error ? event.reason.message : String(event.reason)
    logProtokoll('fehler', `Unbehandelt: ${reason}`)
  })
  // Lange stumm: zeigt, ob die Seite hängt.
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') logProtokoll('seite', 'Tab im Hintergrund')
    else logProtokoll('seite', `Tab wieder vorne · ${location.pathname}`)
  })
}

/** Sichere Teile eines Server-Auftrags: nur kurze Kennungen, keine Texte. */
const SAFE_KEYS = ['tool', 'kind', 'mode', 'panelId', 'viewId', 'sceneId', 'lineId', 'name', 'mood', 'placeKey', 'speaker', 'voiceId', 'styleId', 'targetLanguage', 'force']

export function describeBody(body: BodyInit | null | undefined): string {
  if (typeof body !== 'string') return ''
  try {
    const data = JSON.parse(body) as Record<string, unknown>
    const parts: string[] = []
    const walk = (obj: Record<string, unknown>, depth: number) => {
      for (const [key, value] of Object.entries(obj)) {
        if (SAFE_KEYS.includes(key) && (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')) {
          parts.push(`${key}=${String(value).slice(0, 40)}`)
        } else if (depth < 1 && value && typeof value === 'object' && !Array.isArray(value)) {
          walk(value as Record<string, unknown>, depth + 1)
        }
      }
    }
    walk(data, 0)
    return parts.join(' ')
  } catch {
    return ''
  }
}
