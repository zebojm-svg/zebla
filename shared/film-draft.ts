import type { DialogSection, FilmDraftMode } from './types.js'

export const EMPTY_FILM_TITLE = 'Ohne Titel'

export const FILM_DRAFT_MODES: Array<{ id: FilmDraftMode; label: string; hint: string }> = [
  {
    id: 'embellish',
    label: 'Dialoge ausschmücken',
    hint: 'Die KI teilt die Geschichte hier in Szenen mit je eigenem Dialog — so lang wie der Stoff braucht.',
  },
  {
    id: 'ask',
    label: 'Zuerst Rückfragen',
    hint: 'Die KI fragt nach, bevor sie Dialog und Storyboard plant.',
  },
  {
    id: 'lucky',
    label: 'Auf gut Glück',
    hint: 'Kein Nachfragen. Sie nimmt den Text und macht daraus die Dialog-Szenen.',
  },
]

export function titleWords(title: string): string[] {
  return title.trim().split(/\s+/).filter(Boolean)
}

/** 2 bis 5 Wörter. Kein abgeschnittener Satz. */
export function titleIsShort(title: string): boolean {
  const count = titleWords(title).length
  return count >= 2 && count <= 5
}

export function firstPromptLine(prompt: string): string {
  return (
    prompt
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line.length > 0) || ''
  )
}

export function resolvedFilmTitle(title: string, prompt: string): string {
  const typed = title.trim()
  if (typed && typed !== EMPTY_FILM_TITLE) return typed
  const first = firstPromptLine(prompt)
  if (titleIsShort(first)) return first
  return EMPTY_FILM_TITLE
}

/** Der gespeicherte Titel ist der abgeschnittene Auftrag, oder er fehlt noch. */
export function titleNeedsShortening(title: string | undefined, prompt: string | undefined): boolean {
  const stored = (title || '').trim()
  const first = firstPromptLine(prompt || '')
  if (!stored || stored === EMPTY_FILM_TITLE) return Boolean(first)
  if (titleIsShort(stored)) return false
  if (!first) return true
  return first.startsWith(stored) || stored.startsWith(first.slice(0, Math.min(40, first.length)))
}

export function displayFilmTitle(title: string | undefined | null): string {
  const t = title?.trim()
  return t ? t : EMPTY_FILM_TITLE
}

export function isPlaceholderDraftSection(section: DialogSection | undefined): boolean {
  return section?.title === 'Entwurf'
}

export function placeholderDraftSection(id: string, lineId: string): DialogSection {
  return {
    id,
    title: 'Entwurf',
    lines: [
      {
        id: lineId,
        speaker: '—',
        text: 'Noch kein Dialog — dein Text ist gespeichert.',
      },
    ],
  }
}
