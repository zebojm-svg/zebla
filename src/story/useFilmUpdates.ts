import { useEffect, useRef } from 'react'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'

/** Arbeitet Daron mit dem Team am Film, übernimmt die offene Seite jede Änderung. */
export function useFilmUpdates(dialogId: string | undefined, apply: (dialog: Dialog, board: FilmStoryboard | null) => void) {
  const ref = useRef(apply)
  useEffect(() => {
    ref.current = apply
  })
  useEffect(() => {
    if (!dialogId) return
    const onUpdate = (event: Event) => {
      const detail = (event as CustomEvent<{ dialog: Dialog; board: FilmStoryboard | null }>).detail
      if (detail?.dialog?.id === dialogId) ref.current(detail.dialog, detail.board)
    }
    window.addEventListener('zebla-film-updated', onUpdate)
    return () => window.removeEventListener('zebla-film-updated', onUpdate)
  }, [dialogId])
}
