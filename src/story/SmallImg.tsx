import { useEffect, useState } from 'react'
import { thumbUrlFrom } from '../../shared/image-thumb'

/** Kleine Ansicht. Volle Grösse nur, wenn die Vorschau noch fehlt. */
export function SmallImg({
  src,
  alt,
  className,
  style,
  eager,
}: {
  src?: string
  alt: string
  className?: string
  style?: React.CSSProperties
  /** Das erste grosse Bild der Seite. Das lädt sofort. */
  eager?: boolean
}) {
  const [full, setFull] = useState(false)
  useEffect(() => {
    setFull(false)
  }, [src])
  if (!src) return null
  const preview = thumbUrlFrom(src)
  const shown = full || preview === src ? src : preview
  return (
    <img
      src={shown}
      alt={alt}
      className={className}
      style={style}
      loading={eager ? undefined : 'lazy'}
      decoding={eager ? undefined : 'async'}
      onError={() => {
        if (!full && shown !== src) setFull(true)
      }}
    />
  )
}
