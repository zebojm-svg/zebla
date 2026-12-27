import type { DaronSpot } from '../../shared/daron-spots'

/**
 * Daron zeigt auf eine Stelle: hinscrollen und ein paar Sekunden leuchten lassen.
 * Ist die Stelle (noch) nicht da, z. B. weil ein anderer Tab erst lädt, wird kurz gewartet.
 */
export function pointAt(spot: DaronSpot, waitMs = 4000): Promise<boolean> {
  const started = Date.now()
  return new Promise((resolve) => {
    const tryNow = () => {
      const el = document.querySelector<HTMLElement>(`[data-daron="${spot}"]`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.remove('daron-spot')
        // neu starten, falls schon einmal geleuchtet
        void el.offsetWidth
        el.classList.add('daron-spot')
        window.setTimeout(() => el.classList.remove('daron-spot'), 6000)
        resolve(true)
        return
      }
      if (Date.now() - started > waitMs) {
        resolve(false)
        return
      }
      window.setTimeout(tryNow, 250)
    }
    tryNow()
  })
}
