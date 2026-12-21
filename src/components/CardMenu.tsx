import { useEffect, useRef, useState } from 'react'

export type CardMenuItem = {
  label: string
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  title?: string
}

/** Leere Einträge (false, null, '') fallen weg. */
export type CardMenuEntry = CardMenuItem | null | false | undefined | ''

/** Drei Pünktchen auf einer Kachel: Umbenennen, Verschieben, Teilen, Löschen … klappen hier auf. */
export function CardMenu({ items, label }: { items: CardMenuEntry[]; label: string }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const shown = items.filter((item): item is CardMenuItem => Boolean(item))

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setOpen(false)
        return
      }
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (!shown.length) return null
  return (
    <div className="card-menu" ref={box}>
      <button
        type="button"
        className="card-menu-toggle"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        title={label}
        onClick={() => setOpen((on) => !on)}
      >
        ⋯
      </button>
      {open ? (
        <div className="card-menu-list" role="menu">
          {shown.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`card-menu-item${item.danger ? ' is-danger' : ''}`}
              disabled={item.disabled}
              title={item.title}
              onClick={() => {
                setOpen(false)
                item.onClick()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
