import { createContext, useContext } from 'react'

/** Platz für den Regie-Chat in der Werkzeug-Spalte; die Bühne schreibt ihn dorthin. */
export const WorkspaceChatSlot = createContext<HTMLDivElement | null>(null)

export function useWorkspaceChatSlot(): HTMLDivElement | null {
  return useContext(WorkspaceChatSlot)
}
