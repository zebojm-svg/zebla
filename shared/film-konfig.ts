/**
 * Konfig / Regieseite: Chat mit der Regie, «Prompt an den Maler», erst Senden malt.
 */

import { normalizeActiveRefs, type FilmKonfigActiveRefs, type FilmKonfigRegiebuchSyncProposal } from './film-konfig-active.js'

export type KonfigWorkbenchMode = 'figures' | 'rooms' | 'stills'

export type { FilmKonfigActiveRefs, FilmKonfigRegiebuchSyncProposal }

export type KonfigAttachmentSource = 'catalog' | 'paste'

export interface KonfigAttachment {
  id: string
  labelDe: string
  url: string
  source: KonfigAttachmentSource
  assetId?: string
  /** Für UI: «Anlage Lena» / «Anlage Raum» — nicht «Bild 1». */
  slot?: 'person' | 'place' | 'extra'
  slotName?: string
}

export interface KonfigChatTurn {
  role: 'user' | 'regie'
  text: string
  at: string
}

export interface KonfigPromptBundle {
  key: string
  kind: 'person' | 'place' | 'panel'
  target: string
  chat: KonfigChatTurn[]
  paintEn: string
  cameraDe?: string
  attachments: KonfigAttachment[]
  attachmentsSummaryDe: string
  approvedAt?: string
  lastResultUrl?: string
  /** Vorschlag der Regie für lookDe im Regiebuch — erst nach «Ins Regiebuch übernehmen». */
  lookDePending?: string
  /** Dialog widerspricht dem Vorschlag (kurz, Deutsch). */
  lookDeConflictDe?: string
  updatedAt: string
}

export interface FilmKonfigState {
  /** true = kein stilles Stammbild/Raumbild/Szenen-Batch. Fehlt = true. */
  konfigMode?: boolean
  bundles: Record<string, KonfigPromptBundle>
  activeRefs?: FilmKonfigActiveRefs
  regiebuchSyncProposal?: FilmKonfigRegiebuchSyncProposal
  /** true = Regiebuch nur Lage + Kurzzeiger; false = alte Langtexte erlaubt; fehlt = Auto wenn alle Aktiven gesetzt. */
  regiebuchNamesOnly?: boolean
}

export function filmKonfigModeActive(board: { konfig?: FilmKonfigState } | null | undefined): boolean {
  if (!board?.konfig) return true
  return board.konfig.konfigMode !== false
}

export function konfigKeyPerson(name: string): string {
  return `person:${name.trim().toLowerCase()}`
}

export function konfigKeyPlace(name: string): string {
  return `place:${name.trim().toLowerCase()}`
}

export function konfigKeyPanel(panelId: string): string {
  return `panel:${panelId}`
}

export function emptyKonfigState(): FilmKonfigState {
  return { konfigMode: true, bundles: {} }
}

export function normalizeKonfigState(state: FilmKonfigState | undefined): FilmKonfigState {
  if (!state) return emptyKonfigState()
  return {
    konfigMode: state.konfigMode !== false,
    bundles: state.bundles && typeof state.bundles === 'object' ? { ...state.bundles } : {},
    activeRefs: normalizeActiveRefs(state),
    ...(state.regiebuchSyncProposal ? { regiebuchSyncProposal: state.regiebuchSyncProposal } : {}),
    ...(state.regiebuchNamesOnly === true
      ? { regiebuchNamesOnly: true }
      : state.regiebuchNamesOnly === false
        ? { regiebuchNamesOnly: false }
        : {}),
  }
}

export function konfigBlockedPrepareDe(pending: number): string {
  if (pending <= 0) return ''
  return `Noch ${pending} Referenz${pending === 1 ? '' : 'en'} fehlen. Oben unter Konfig: «Figuren planen» und «Räume planen», dann Senden — die Szene malt hier nicht still vor.`
}

export const KONFIG_MODE_BANNER_DE =
  'Maler nur noch über Konfig-Senden. Unten «Alter Weg» nur mit Warnung.'

export const KONFIG_CHAT_RETRY_DE =
  'Die Regie-Antwort war unleserlich. Dein Prompt bleibt — bitte «Nochmal senden».'

/** Englischer Kamera-Satz für Raumbilder: möbliert wie Regiebuch, keine Leute, kein Puppenhaus. */
export const ROOM_PLATE_CAMERA_EN =
  'Furnished room matching the description below, NO people, NO faces. Camera at standing adult eye level inside the room, wide angle — NOT isometric, NOT dollhouse, NOT cutaway diorama, NOT bird\'s-eye view.'

export function ensureRoomPlatePaintEn(paintEn: string): string {
  const t = paintEn.trim()
  if (!t) return ROOM_PLATE_CAMERA_EN
  if (/eye level|Augenhöhe|standing inside/i.test(t)) return t
  if (/NOT isometric|KEIN Isometric|no dollhouse/i.test(t)) return t
  return `${t}\n${ROOM_PLATE_CAMERA_EN}`
}