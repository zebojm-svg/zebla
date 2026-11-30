/**
 * Konfig / Regieseite: Chat mit der Regie, «Prompt an den Maler», erst Senden malt.
 */

import { normalizeActiveRefs, type FilmKonfigActiveRefs, type FilmKonfigRegiebuchSyncProposal } from './film-konfig-active.js'
import type { RegieAttempt } from './film-regie-plan.js'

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

/** Empfehlung der Regie für Katalog-Anhänge — erst nach «Empfehlung übernehmen» in der Sendeliste. */
export interface KonfigSuggestedAttachment {
  assetId?: string
  slot?: 'person' | 'place' | 'extra'
  slotName?: string
  labelDe?: string
}

export function normalizeSuggestedAttachments(raw: unknown): KonfigSuggestedAttachment[] {
  if (!Array.isArray(raw)) return []
  const out: KonfigSuggestedAttachment[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const assetId = typeof o.assetId === 'string' ? o.assetId.trim() : undefined
    const slot =
      o.slot === 'person' || o.slot === 'place' || o.slot === 'extra' ? o.slot : undefined
    const slotName = typeof o.slotName === 'string' ? o.slotName.trim() : undefined
    const labelDe = typeof o.labelDe === 'string' ? o.labelDe.trim() : undefined
    if (!assetId && !slotName && !labelDe) continue
    out.push({
      ...(assetId ? { assetId } : {}),
      ...(slot ? { slot } : {}),
      ...(slotName ? { slotName } : {}),
      ...(labelDe ? { labelDe } : {}),
    })
  }
  return out
}

export interface KonfigChatTurn {
  role: 'user' | 'regie'
  text: string
  at: string
}

/** Zwischenergebnisse vom Maler (temporär pro Konfig-Bundle, zum erneut Anhängen). */
export interface KonfigPaintArchiveEntry {
  url: string
  at: string
  checked?: boolean
  ok?: boolean
  noteDe?: string
}

/** Nach automatischer Prüfung — kein zweites Malen, nur Vorschlag. */
export interface KonfigRegieReview {
  at: string
  checked: boolean
  ok: boolean
  noteDe: string
  seenDe?: string
  failed?: string[]
  fixEn?: string
  replyDe?: string
  suggestedPaintEn?: string
  suggestedCameraDe?: string
  suggestedAttachments?: KonfigSuggestedAttachment[]
  /** Fehlversuch als Extra-Anhang (URL), wenn die Regie darauf weiterbauen will. */
  attachArchiveUrl?: string
  /** Genau dieses Bild wurde geprüft (gleich wie Vorschau — sonst Hinweis). */
  stillUrl?: string
}

export const KONFIG_PAINT_ARCHIVE_MAX = 12

export const KONFIG_REGIE_REPLY_MAX = 360

/** Regie-Chat kurz halten — kein Bild-Roman. */
export function clipKonfigReplyDe(text: string): string {
  let t = text.trim().replace(/\s+/g, ' ')
  t = t.replace(/^(ich sehe( auf dem bild)?[^.!?]*[.!?]\s*)+/gi, '')
  t = t.replace(/^(auf dem bild[^.!?]*[.!?]\s*)+/gi, '')
  if (t.length <= KONFIG_REGIE_REPLY_MAX) return t
  return `${t.slice(0, KONFIG_REGIE_REPLY_MAX - 1).trimEnd()}…`
}

export const KONFIG_REGIE_REPLY_RULE = `replyDe (Deutsch): höchstens ${KONFIG_REGIE_REPLY_MAX} Zeichen, maximal 4 kurze Sätze. Kein Einstieg «Ich sehe…» / «Auf dem Bild…». Nur Problem(e) und konkrete Korrektur (Prompt, Kamera, Anhänge).`

export function normalizePaintArchive(raw: unknown): KonfigPaintArchiveEntry[] {
  if (!Array.isArray(raw)) return []
  const out: KonfigPaintArchiveEntry[] = []
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const o = item as Record<string, unknown>
    const url = typeof o.url === 'string' ? o.url.trim() : ''
    const at = typeof o.at === 'string' ? o.at : ''
    if (!url.startsWith('http') || !at) continue
    out.push({
      url,
      at,
      ...(typeof o.checked === 'boolean' ? { checked: o.checked } : {}),
      ...(typeof o.ok === 'boolean' ? { ok: o.ok } : {}),
      ...(typeof o.noteDe === 'string' ? { noteDe: o.noteDe.trim() } : {}),
    })
  }
  return out.slice(-KONFIG_PAINT_ARCHIVE_MAX)
}

/** Verlauf aus Konfig-Archiv plus gespeicherte Malversuche am Szenenbild (Board). */
export function konfigPaintArchiveMerged(
  archive: unknown,
  attempts: RegieAttempt[] | undefined,
): KonfigPaintArchiveEntry[] {
  const fromBundle = normalizePaintArchive(archive)
  const fromAttempts: KonfigPaintArchiveEntry[] = (attempts ?? [])
    .filter((a) => a.stillUrl?.startsWith('http'))
    .map((a) => ({
      url: a.stillUrl,
      at: a.at,
      ...(a.verdict ? { checked: !a.verdict.unchecked } : {}),
      ...(typeof a.verdict?.ok === 'boolean' ? { ok: a.verdict.ok } : {}),
      ...(a.verdict?.noteDe
        ? { noteDe: a.verdict.noteDe.slice(0, 160) }
        : a.planned
          ? { noteDe: 'Geplant über Konfig' }
          : { noteDe: 'Malversuch' }),
    }))
  const byUrl = new Map<string, KonfigPaintArchiveEntry>()
  for (const entry of [...fromAttempts, ...fromBundle]) {
    const prev = byUrl.get(entry.url)
    if (!prev || entry.at.localeCompare(prev.at) > 0) byUrl.set(entry.url, entry)
  }
  return [...byUrl.values()].sort((a, b) => a.at.localeCompare(b.at)).slice(-KONFIG_PAINT_ARCHIVE_MAX)
}

export function normalizeRegieReview(raw: unknown): KonfigRegieReview | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const o = raw as Record<string, unknown>
  const at = typeof o.at === 'string' ? o.at : ''
  if (!at) return undefined
  const checked = o.checked === true
  const ok = o.ok === true
  const noteDe = typeof o.noteDe === 'string' ? o.noteDe.trim() : ''
  return {
    at,
    checked,
    ok,
    noteDe,
    ...(typeof o.seenDe === 'string' ? { seenDe: o.seenDe.trim() } : {}),
    ...(Array.isArray(o.failed)
      ? { failed: o.failed.filter((x): x is string => typeof x === 'string').slice(0, 12) }
      : {}),
    ...(typeof o.fixEn === 'string' ? { fixEn: o.fixEn.trim() } : {}),
    ...(typeof o.replyDe === 'string' ? { replyDe: o.replyDe.trim() } : {}),
    ...(typeof o.suggestedPaintEn === 'string' ? { suggestedPaintEn: o.suggestedPaintEn.trim() } : {}),
    ...(typeof o.suggestedCameraDe === 'string' ? { suggestedCameraDe: o.suggestedCameraDe.trim() } : {}),
    ...(Array.isArray(o.suggestedAttachments)
      ? { suggestedAttachments: normalizeSuggestedAttachments(o.suggestedAttachments) }
      : {}),
    ...(typeof o.attachArchiveUrl === 'string' && o.attachArchiveUrl.startsWith('http')
      ? { attachArchiveUrl: o.attachArchiveUrl.trim() }
      : {}),
    ...(typeof o.stillUrl === 'string' && o.stillUrl.startsWith('http') ? { stillUrl: o.stillUrl.trim() } : {}),
  }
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
  suggestedAttachments?: KonfigSuggestedAttachment[]
  /** Nur mit Haken: bestehendes Szenenbild / letztes Konfig-Ergebnis als Maler-Vorlage mitschicken. */
  sendLastStillToPainter?: boolean
  approvedAt?: string
  lastResultUrl?: string
  /** Vorschlag der Regie für lookDe im Regiebuch — erst nach «Ins Regiebuch übernehmen». */
  lookDePending?: string
  /** Dialog widerspricht dem Vorschlag (kurz, Deutsch). */
  lookDeConflictDe?: string
  paintArchive?: KonfigPaintArchiveEntry[]
  regieReview?: KonfigRegieReview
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