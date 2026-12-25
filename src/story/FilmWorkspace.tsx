import { useState, type ReactNode } from 'react'
import { WorkspaceChatSlot as ChatSlot } from './workspaceChatSlot'

type Props = {
  /** Links: der Film Bild für Bild. Fehlt er, stehen nur die Werkzeuge da. */
  stage?: ReactNode
  /** Überschrift der Werkzeug-Spalte, z. B. «Werkzeuge · Audio». */
  title?: string
  children: ReactNode
}

/** Jede Phase sieht gleich aus: links die Bühne, rechts zuerst die Regie, darunter die Werkzeuge der Phase. */
export function FilmWorkspace({ stage, title, children }: Props) {
  const [slot, setSlot] = useState<HTMLDivElement | null>(null)
  if (!stage) return <>{children}</>
  return (
    <ChatSlot.Provider value={slot}>
      <div className="film-workspace">
        <div className="film-workspace-stage">{stage}</div>
        <aside className="film-workspace-tools" aria-label={title}>
          <section className="panel film-workspace-chat">
            <h2 className="film-workspace-chat-title">Regie</h2>
            <div ref={setSlot} />
          </section>
          {title ? <h2 className="film-workspace-title">{title}</h2> : null}
          {children}
        </aside>
      </div>
    </ChatSlot.Provider>
  )
}
