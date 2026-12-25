import type { ReactNode } from 'react'

type Props = {
  /** Oben links: der Film Bild für Bild mit der Regie darunter. Fehlt er, stehen nur die Werkzeuge da. */
  stage?: ReactNode
  /** Überschrift der Werkzeug-Spalte, z. B. «Werkzeuge · Audio». */
  title?: string
  children: ReactNode
}

/** Jede Phase sieht gleich aus: links die Bühne mit der Regie, rechts die Werkzeuge der Phase. */
export function FilmWorkspace({ stage, title, children }: Props) {
  if (!stage) return <>{children}</>
  return (
    <div className="film-workspace">
      <div className="film-workspace-stage">{stage}</div>
      <aside className="film-workspace-tools" aria-label={title}>
        {title ? <h2 className="film-workspace-title">{title}</h2> : null}
        {children}
      </aside>
    </div>
  )
}
