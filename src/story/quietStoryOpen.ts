import { useEffect, useRef } from 'react'
import { api } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { titleNeedsShortening } from '../../shared/film-draft'
import { lineNeedsWordPhonetic } from '../../shared/word-glow'
import { inferDialogLineKind, needsRomanization, type Dialog } from '../types'

/** Alte Geschichte: Lautschrift und kurzer Titel einmal, ohne Knopf. */
export function useQuietStoryOpen(
  dialog: Dialog | null,
  setDialog: (dialog: Dialog) => void,
  enabled: boolean,
) {
  const { user } = useAuth()
  const started = useRef('')

  useEffect(() => {
    if (!enabled || !dialog || !user || dialog.userId !== user.id) return
    if (started.current === dialog.id) return
    // Lateinische Schrift (z. B. Französisch): Die Wörter sind ihre eigene Lautschrift.
    const needsPhone = needsRomanization(dialog.targetLanguage || '') && dialog.sections.some((section) =>
      section.lines.some(
        (line) => inferDialogLineKind(line) !== 'action' && lineNeedsWordPhonetic(line.birkenbihl),
      ),
    )
    const prompt = dialog.filmPrompt || dialog.creationPrompt || ''
    const needsTitle = titleNeedsShortening(dialog.title, prompt)
    if (!needsPhone && !needsTitle) return
    started.current = dialog.id
    const id = dialog.id
    void (async () => {
      if (needsPhone) {
        try {
          const { dialog: next } = await api.ai.wordPhonetic(id)
          setDialog(next)
        } catch {
          /* Beim nächsten Öffnen noch einmal. */
        }
      }
      if (needsTitle) {
        try {
          const { dialog: next } = await api.ai.shortTitle(id)
          setDialog(next)
        } catch {
          /* Beim nächsten Öffnen noch einmal. */
        }
      }
    })()
  }, [dialog, enabled, setDialog, user])
}
