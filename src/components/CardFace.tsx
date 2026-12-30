/**
 * Das grosse Gesicht links auf einer Figurenkarte. Die Karte ist breit (etwa 16:9): links das Porträt,
 * rechts die Figur von Kopf bis Fuss. Gezeigt wird nur das Porträt, im Hoch- oder Quadratformat.
 */
export function CardFace({ url, shape, className }: { url: string; shape: 'tall' | 'square'; className?: string }) {
  return (
    <span className={`card-face card-face--${shape}${className ? ` ${className}` : ''}`}>
      <img src={url} alt="" loading="lazy" />
    </span>
  )
}
