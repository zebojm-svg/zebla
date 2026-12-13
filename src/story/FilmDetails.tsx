import { type ReactNode, useEffect, useRef, useState } from 'react'

/** Wie <details>. Zugeklappt steht der Inhalt noch nicht auf der Seite. */
export function FilmDetails({
  className,
  summary,
  children,
  openOverride,
}: {
  className?: string
  summary: ReactNode
  children: ReactNode
  /** gesetzt = alle gleich; fehlt = Nutzer klappt selbst */
  openOverride?: boolean
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(openOverride === true)
  useEffect(() => {
    if (openOverride === undefined || !ref.current) return
    ref.current.open = openOverride
    setOpen(openOverride)
  }, [openOverride])
  return (
    <details
      ref={ref}
      className={className}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{summary}</summary>
      {open ? children : null}
    </details>
  )
}