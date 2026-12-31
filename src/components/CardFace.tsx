/** Seitenverhältnis der Figurenkarten (breit, etwa 16:9). */
const CARD_RATIO = 16 / 9
/** So viel der Breite nimmt das Porträt auf den Zebla-Karten ein. */
const DEFAULT_SHARE = 0.47

/**
 * Lage des Kartenbilds im Rahmen, in Prozent des Rahmens. Das Porträt (Anteil `share` der Kartenbreite)
 * füllt den Rahmen in der Breite und steht mittig; ist es zu schmal für die Höhe, wird die Karte grösser.
 * Oben bleibt mehr stehen als unten, weil dort das Gesicht ist.
 */
function cardFaceBox(shape: 'tall' | 'square', share = DEFAULT_SHARE): { width: number; left: number; top: number } {
  const s = Math.min(0.9, Math.max(0.2, share))
  const frame = shape === 'tall' ? 3 / 4 : 1
  const width = Math.max(1 / s, CARD_RATIO / frame)
  const height = (width * frame) / CARD_RATIO
  return {
    width: width * 100,
    left: (-(s * width - 1) / 2) * 100,
    top: (-(height - 1) / 4) * 100,
  }
}

/**
 * Das grosse Gesicht links auf einer Figurenkarte. Die Karte ist breit (etwa 16:9): links das Porträt,
 * rechts die Figur von Kopf bis Fuss. Gezeigt wird nur das Porträt, im Hoch- oder Quadratformat.
 * `share`: Anteil der Kartenbreite für das Porträt, wenn die Karte anders aufgebaut ist.
 */
export function CardFace({ url, shape, share, className }: { url: string; shape: 'tall' | 'square'; share?: number; className?: string }) {
  const box = cardFaceBox(shape, share)
  return (
    <span className={`card-face card-face--${shape}${className ? ` ${className}` : ''}`}>
      <img src={url} alt="" loading="lazy" style={{ width: `${box.width}%`, left: `${box.left}%`, top: `${box.top}%` }} />
    </span>
  )
}
