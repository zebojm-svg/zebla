import { describeBody, logProtokoll, protokollOn } from '../lib/protokoll'
import type { SaraPoint } from '../../shared/film-lina-script'
import {
  clientTimeoutMessage,
  DEFAULT_API_TIMEOUT_MS,
  FILM_PLAN_TIMEOUT_MS,
  FILM_STEP_CLIENT_TIMEOUT_MS,
  IMAGE_CLIENT_TIMEOUT_MS,
  isStillEditPlanPath,
  TEXT_AI_TIMEOUT_MS,
} from '../../shared/api-timeout'
import {
  STILL_EDIT_PLAN_CLIENT_TIMEOUT_MS,
  STILL_EDIT_PLANNER_GOOGLE_DE,
} from '../../shared/film-still-pack'
import { RefApprovalRequired } from '../../shared/film-ref-approval'
import { googleCreditMessageDe } from '../../shared/google-credit'

const STILL_EDIT_PLAN_TIMEOUT_MS = STILL_EDIT_PLAN_CLIENT_TIMEOUT_MS

const API_BASE = '/api'

export { FILM_PLAN_TIMEOUT_MS }

let tokenGetter: (() => Promise<string | null>) | null = null

export function setAuthTokenGetter(getter: () => Promise<string | null>) {
  tokenGetter = getter
}

type RequestExtra = { signal?: AbortSignal }

/** Jeder Server-Aufruf landet im Protokoll (wenn es an ist): Route, sichere Kennungen, Dauer, Ergebnis. */
async function request<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_API_TIMEOUT_MS,
  extra?: RequestExtra,
): Promise<T> {
  if (!protokollOn()) return requestRaw<T>(path, options, timeoutMs, extra)
  const route = `${options.method ?? 'GET'} ${path.split('?')[0]}`
  const what = describeBody(options.body)
  const started = Date.now()
  logProtokoll('aufruf', what ? `${route} · ${what}` : route)
  try {
    const result = await requestRaw<T>(path, options, timeoutMs, extra)
    logProtokoll('antwort', `${route} · ok · ${((Date.now() - started) / 1000).toFixed(1)} s`)
    return result
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    logProtokoll('fehler', `${route} · nach ${((Date.now() - started) / 1000).toFixed(1)} s · ${message}`)
    throw err
  }
}

async function requestRaw<T>(
  path: string,
  options: RequestInit = {},
  timeoutMs = DEFAULT_API_TIMEOUT_MS,
  extra?: RequestExtra,
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  }

  if (tokenGetter) {
    const token = await tokenGetter()
    if (token) headers.Authorization = `Bearer ${token}`
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const onRunAbort = () => controller.abort()
  extra?.signal?.addEventListener('abort', onRunAbort)

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
    })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      if (extra?.signal?.aborted) {
        throw new Error('Angehalten.')
      }
      throw new Error(clientTimeoutMessage(path, 'abort'))
    }
    if (isStillEditPlanPath(path)) throw new Error(STILL_EDIT_PLANNER_GOOGLE_DE)
    throw err
  } finally {
    clearTimeout(timer)
    extra?.signal?.removeEventListener('abort', onRunAbort)
  }

  const text = await res.text()
  if (!text) {
    if (isStillEditPlanPath(path)) {
      throw new Error(
        res.status === 504 ? clientTimeoutMessage(path, 'server') : STILL_EDIT_PLANNER_GOOGLE_DE,
      )
    }
    throw new Error(`Leere Antwort vom Server (${res.status}).`)
  }
  if (
    text.includes('FUNCTION_INVOCATION_TIMEOUT') ||
    text.includes('FUNCTION_INVOCATION_FAILED')
  ) {
    throw new Error(clientTimeoutMessage(path, 'server'))
  }
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    if (isStillEditPlanPath(path)) {
      throw new Error(
        res.status === 504 ? clientTimeoutMessage(path, 'server') : STILL_EDIT_PLANNER_GOOGLE_DE,
      )
    }
    throw new Error(
      text.slice(0, 300) || `Server-Fehler (${res.status}). Bitte später erneut versuchen.`,
    )
  }
  if (res.ok && data && typeof data === 'object' && 'dialog' in data) {
    const dialog = (data as { dialog?: { id?: string; forked?: boolean } }).dialog
    if (dialog?.forked && dialog.id && typeof window !== 'undefined') {
      delete dialog.forked
      const found = window.location.pathname.match(/\/dialog\/([^/]+)/)
      if (found && found[1] !== dialog.id) {
        window.location.assign(
          window.location.pathname.replace(found[1], dialog.id) +
            window.location.search +
            window.location.hash,
        )
      }
    }
  }
  if (!res.ok) {
    const err = data as { error?: string; refApprovalBlock?: import('../../shared/film-ref-approval').RefApprovalBlock }
    if (err.refApprovalBlock?.messageDe) {
      throw new RefApprovalRequired(err.refApprovalBlock)
    }
    const fromServer = typeof err?.error === 'string' ? err.error.trim() : ''
    const credit =
      googleCreditMessageDe(fromServer) ||
      googleCreditMessageDe(text) ||
      (res.status === 402 || res.status === 429 ? googleCreditMessageDe(String(res.status)) : null)
    if (credit) throw new Error(credit)
    if (fromServer) throw new Error(fromServer)
    throw new Error(
      isStillEditPlanPath(path)
        ? STILL_EDIT_PLANNER_GOOGLE_DE
        : `Anfrage fehlgeschlagen (${res.status}). Prüfe GEMINI_API_KEY auf Vercel.`,
    )
  }
  return data as T
}

async function requestBlob(path: string, timeoutMs = 120_000): Promise<Blob> {
  const headers: Record<string, string> = {}
  if (tokenGetter) {
    const token = await tokenGetter()
    if (token) headers.Authorization = `Bearer ${token}`
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, { headers, signal: controller.signal })
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Download-Zeitlimit überschritten. Bitte erneut versuchen.')
    }
    throw err
  } finally {
    clearTimeout(timer)
  }

  if (!res.ok) {
    const text = await res.text()
    let message = `Download fehlgeschlagen (${res.status}).`
    try {
      const data = JSON.parse(text) as { error?: string }
      if (data.error) message = data.error
    } catch {
      if (text) message = text.slice(0, 200)
    }
    throw new Error(message)
  }
  return res.blob()
}

export type AiPoints = {
  allowed: boolean
  balance: number | null
  unlimited: boolean
  message: string | null
}

export const api = {
  aiPoints: () => request<AiPoints>('/ai-points'),
  auth: {
    student: (code: string, name?: string, classCode?: string) =>
      request<{ customToken: string; user: import('../types').User }>('/student-login', {
        method: 'POST',
        body: JSON.stringify({ code, studentCode: code, name, classCode }),
      }),
    sync: (name?: string) =>
      request<{ user: import('../types').User }>('/sync', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
  },
  films: {
    list: () =>
      request<{
        films: Array<{
          id: string
          title: string
          previewUrl: string
          ownerName: string
          filmLive: boolean
          projectLive: boolean
          shareToken: string | null
          forkedFromTitle: string | null
        }>
      }>('/films'),
    queue: () =>
      request<{
        queue: Array<{
          id: string
          title: string
          previewUrl: string
          ownerName: string
          filmLive: boolean
          projectLive: boolean
          filmPending: boolean
          projectPending: boolean
          shareToken: string | null
        }>
      }>('/publish-queue'),
  },
  library: {
    list: () =>
      request<{
        folders: import('../types').DialogFolder[]
        dialogs: import('../types').Dialog[]
        classes: import('../types').ClassRoom[]
      }>('/library'),
  },
  classes: {
    list: () => request<{ classes: import('../types').ClassRoom[] }>('/classes'),
    create: (name: string) =>
      request<{ class: import('../types').ClassRoom }>('/classes', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/class?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    listStudents: (classId: string) =>
      request<{ students: import('../types').StudentCodeInfo[] }>(
        `/class-students?classId=${encodeURIComponent(classId)}`,
      ),
    createStudent: (classId: string, label?: string) =>
      request<{ student: import('../types').StudentCodeInfo }>('/class-students', {
        method: 'POST',
        body: JSON.stringify({ classId, label }),
      }),
    deleteStudent: (code: string) =>
      request<{ ok: boolean }>(`/class-student?code=${encodeURIComponent(code)}`, {
        method: 'DELETE',
      }),
  },
  billing: {
    status: () =>
      request<{
        user: import('../types').User
        stripeConfigured: boolean
        priceCents: number
      }>('/billing/status'),
    checkout: (successUrl?: string, cancelUrl?: string) =>
      request<{ url: string }>('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ successUrl, cancelUrl }),
      }),
    confirm: (sessionId: string) =>
      request<{ user: import('../types').User }>('/billing/confirm', {
        method: 'POST',
        body: JSON.stringify({ sessionId }),
      }),
    devUnlock: (userId?: string) =>
      request<{ user: import('../types').User }>('/billing/dev-unlock', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      }),
  },
  storyProjects: {
    create: (data: {
      title: string
      filmPrompt: string
      targetLanguage: string
      parentId?: string | null
    }) =>
      request<{
        folder: import('../types').DialogFolder
        dialog: import('../types').Dialog
      }>('/story-projects', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    /** Neue Folge: gleiche Figuren, Stimmen, Stil und Räume, leerer Dialog. */
    episode: (sourceId: string) =>
      request<{
        folder: import('../types').DialogFolder
        dialog: import('../types').Dialog
      }>('/story-episode', {
        method: 'POST',
        body: JSON.stringify({ sourceId }),
      }),
    wrap: (dialogId: string) =>
      request<{
        folder: import('../types').DialogFolder
        dialog: import('../types').Dialog
      }>('/story-project-wrap', {
        method: 'POST',
        body: JSON.stringify({ dialogId }),
      }),
    delete: (folderId: string) =>
      request<{ ok: boolean }>(`/story-project?id=${encodeURIComponent(folderId)}`, {
        method: 'DELETE',
      }),
  },
  folders: {
    create: (name: string, parentId?: string | null) =>
      request<{ folder: import('../types').DialogFolder }>('/folders', {
        method: 'POST',
        body: JSON.stringify({ name, parentId: parentId ?? null }),
      }),
    update: (id: string, data: { name?: string; parentId?: string | null }) =>
      request<{ folder: import('../types').DialogFolder }>('/folder', {
        method: 'PATCH',
        body: JSON.stringify({ id, ...data }),
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/folder?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    setSharing: (id: string, enabled: boolean) =>
      request<{ updated: number; dialogs: import('../types').Dialog[] }>('/folder-share', {
        method: 'POST',
        body: JSON.stringify({ id, enabled }),
      }),
  },
  dialogs: {
    list: () => request<{ dialogs: import('../types').Dialog[] }>('/dialogs'),
    get: (id: string) =>
      request<{ dialog: import('../types').Dialog }>(`/dialog?id=${encodeURIComponent(id)}`),
    create: (data: {
      title: string
      sourceLanguage: string
      targetLanguage: string
      length: import('../types').DialogLength
      sections: import('../types').DialogSection[]
      folderId?: string | null
      creationMode?: import('../types').CreateMode
      creationPrompt?: string
      creationChat?: import('../types').ChatMessage[]
      imageDirection?: string
      filmPrompt?: string
      soundDirection?: string
      speechDirection?: string
      filmInventory?: import('../types').FilmInventory | null
    }) =>
      request<{ dialog: import('../types').Dialog }>('/dialogs', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: Partial<import('../types').Dialog>) =>
      request<{ dialog: import('../types').Dialog }>('/dialog', {
        method: 'PATCH',
        body: JSON.stringify({ id, ...data }),
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/dialog?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    publish: (id: string, level: 'film' | 'project') =>
      request<{ dialog: import('../types').Dialog }>('/publish', {
        method: 'POST',
        body: JSON.stringify({ dialogId: id, level }),
      }),
    review: (id: string, level: 'film' | 'project', decision: 'live' | 'none') =>
      request<{ dialog: import('../types').Dialog }>('/publish-review', {
        method: 'POST',
        body: JSON.stringify({ dialogId: id, level, decision }),
      }),
    setSharing: (id: string, enabled: boolean) =>
      request<{ dialog: import('../types').Dialog; shareToken: string | null }>(
        '/dialog-share',
        {
          method: 'POST',
          body: JSON.stringify({ id, enabled }),
        },
      ),
    cloneFromShare: (token: string, folderId?: string | null) =>
      request<{ dialog: import('../types').Dialog }>('/dialog-clone', {
        method: 'POST',
        body: JSON.stringify({ token, folderId: folderId ?? null }),
      }),
    copyToClass: (dialogId: string, classId: string, folderId?: string | null) =>
      request<{ dialog: import('../types').Dialog }>('/dialog-copy-to-class', {
        method: 'POST',
        body: JSON.stringify({ dialogId, classId, folderId: folderId ?? null }),
      }),
  },
  shared: {
    get: (token: string, sprache?: string, eigene?: string) =>
      request<{
        dialog: Pick<
          import('../types').Dialog,
          'title' | 'sourceLanguage' | 'targetLanguage' | 'length' | 'sections'
        > &
          Partial<import('../types').Dialog>
        targets?: string[]
        sources?: string[]
      }>(
        `/shared?token=${encodeURIComponent(token)}${sprache ? `&sprache=${encodeURIComponent(sprache)}` : ''}${eigene ? `&eigene=${encodeURIComponent(eigene)}` : ''}`,
      ),
  },
  tts: {
    status: (languageCode?: string) =>
      request<{ configured: boolean; working: boolean; provider: string; error?: string }>(
        `/tts-status${languageCode ? `?lang=${encodeURIComponent(languageCode)}` : ''}`,
      ),
    getOrCreate: (
      data: { dialogId: string; lineId: string; rate?: number },
      timeoutMs = DEFAULT_API_TIMEOUT_MS,
    ) =>
      request<{ audioUrl: string; cached: boolean; dialog: import('../types').Dialog }>(
        '/tts',
        {
          method: 'POST',
          body: JSON.stringify(data),
        },
        timeoutMs,
      ),
    hearBoth: (dialogId: string, lineId: string) =>
      request<{
        google: { audioBase64: string; model: string; voiceLabel: string; engine: 'google' | 'elevenlabs' }
        eleven:
          | { audioBase64: string; model: string; voiceLabel: string; engine: 'elevenlabs' }
          | { error: string }
      }>(
        '/dialog-hear-both',
        { method: 'POST', body: JSON.stringify({ dialogId, lineId }) },
        90_000,
      ),
    ensureAll: (
      dialogId: string,
      rate?: number,
      options?: {
        force?: boolean
        lineIds?: string[]
        followUp?: boolean
        passId?: string
        callIndex?: number
      },
    ) =>
      request<{
        dialog: import('../types').Dialog
        generated: number
        skipped: number
        failedIds: string[]
        freshIds?: string[]
        leftIds?: string[]
        capped?: boolean
      }>(
        '/dialog-ensure-audio',
        {
          method: 'POST',
          body: JSON.stringify({
            dialogId,
            rate,
            force: options?.force === true,
            lineIds: options?.lineIds?.slice(0, 3),
            followUp: options?.followUp === true,
            passId: options?.passId,
            callIndex: options?.callIndex,
          }),
        },
        50_000,
      ),
    /** Hörprobe: eine KI hört bestehende Aufnahmen an (ein Stück pro Aufruf). */
    audioCheck: (dialogId: string, lineIds?: string[]) =>
      request<{ dialog: import('../types').Dialog; checked: number; bad: number; left: number }>(
        '/dialog-audio-check',
        { method: 'POST', body: JSON.stringify({ dialogId, lineIds }) },
        120_000,
      ),
    speechRegiePlan: (dialogId: string, note = '') =>
      request<{ plan: import('../../shared/speech-delivery').SpeechRegiePlan }>(
        '/speech-regie-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, note }) },
        180_000,
      ),
    speechRegieApply: (dialogId: string, items: Array<{ lineId: string; delivery: import('../../shared/speech-delivery').SpeechDelivery }>) =>
      request<{ dialog: import('../types').Dialog; respeakIds: string[] }>(
        '/speech-regie-apply',
        { method: 'POST', body: JSON.stringify({ dialogId, items }) },
        60_000,
      ),
    regenerateSpeaker: (dialogId: string, speaker: string) =>
      request<{ dialog: import('../types').Dialog; generated: number }>(
        '/dialog-regenerate-speaker-audio',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, speaker }),
        },
        300_000,
      ),
    lineAudio: (dialogId: string, lineId: string, speaker?: string, lang?: string) =>
      requestBlob(
        `/dialog-audio-line?dialogId=${encodeURIComponent(dialogId)}&lineId=${encodeURIComponent(lineId)}${
          speaker ? `&speaker=${encodeURIComponent(speaker)}` : ''
        }${lang ? `&lang=${encodeURIComponent(lang)}` : ''}`,
      ),
    /** ElevenLabs-Stimmen dieser Sprache zum Wählen, mit Hörprobe. */
    elevenVoices: (language: string) =>
      request<{
        ready: boolean
        voices: Array<{
          id: string
          name: string
          gender: 'male' | 'female'
          age: string
          accent: string
          descriptive: string
          previewUrl: string
          narrator: boolean
        }>
      }>(`/eleven-voices?language=${encodeURIComponent(language)}`, {}, FILM_PLAN_TIMEOUT_MS),
    preview: (data: {
      dialogId: string
      speaker: string
      voiceName?: string
      gender?: 'male' | 'female'
    }) =>
      request<{ audioBase64: string; mimeType: string }>(
        '/tts-preview',
        {
          method: 'POST',
          body: JSON.stringify(data),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    exportZip: (dialogId: string) =>
      requestBlob(
        `/dialog-audio-export?dialogId=${encodeURIComponent(dialogId)}&format=zip`,
        180_000,
      ),
    lineImage: (dialogId: string, lineId: string, part?: 'mouth') =>
      requestBlob(
        `/dialog-image?dialogId=${encodeURIComponent(dialogId)}&lineId=${encodeURIComponent(lineId)}${part === 'mouth' ? '&part=mouth' : ''}`,
        60_000,
      ),
  },
  ai: {
    status: () => request<{ configured: boolean }>('/ai-status'),
    topic: (
      topic: string,
      targetLanguage: string,
      length: import('../types').DialogLength,
    ) =>
      request<{ title: string; sections: import('../types').DialogSection[] }>('/topic', {
        method: 'POST',
        body: JSON.stringify({ topic, targetLanguage, length }),
      }),
    sentences: (
      sentences: string[],
      targetLanguage: string,
      length: import('../types').DialogLength,
    ) =>
      request<{ title: string; sections: import('../types').DialogSection[] }>('/sentences', {
        method: 'POST',
        body: JSON.stringify({ sentences, targetLanguage, length }),
      }),
    chat: (
      messages: import('../types').ChatMessage[],
      targetLanguage: string,
      length: import('../types').DialogLength,
    ) =>
      request<{
        reply: string
        dialog?: { title: string; sections: import('../types').DialogSection[] }
      }>('/chat', {
        method: 'POST',
        body: JSON.stringify({ messages, targetLanguage, length }),
      }),
    translate: (
      dialogId: string,
      targetLanguage: string,
      fromNative?: boolean,
      includeRomanization?: boolean,
    ) =>
      request<{
        dialog: import('../types').Dialog
        unchanged?: boolean
        translatedCount?: number
        remainingCount?: number
        message?: string
      }>(
        '/translate',
        {
          method: 'POST',
          body: JSON.stringify({
            dialogId,
            targetLanguage,
            fromNative,
            includeRomanization,
          }),
        },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmStoryboard: (dialogId: string, cheapAi = false) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, cheapAi }),
        },
        DEFAULT_API_TIMEOUT_MS,
      ),
    filmStoryboardReset: (dialogId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-reset',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        },
        DEFAULT_API_TIMEOUT_MS,
      ),
    filmStoryboardTweak: (dialogId: string, panelId: string, note: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-tweak',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, panelId, note }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmFromPrompt: (
      prompt: string,
      targetLanguage: string,
      mode: import('../types').FilmDraftMode,
      answers?: string,
      sourceLanguage?: string,
    ) =>
      request<{
        title?: string
        sections?: import('../types').DialogSection[]
        imageDirection?: string
        soundDirection?: string
        speechDirection?: string
        filmInventory?: import('../types').FilmInventory | null
        questions?: string[]
      }>(
        '/film-from-prompt',
        {
          method: 'POST',
          body: JSON.stringify({ prompt, targetLanguage, mode, answers, sourceLanguage }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmStoryboardRegenerate: (dialogId: string, sceneIds: string[]) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-regenerate',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, sceneIds }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmStoryboardComment: (dialogId: string, panelId: string, comment: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-storyboard-comment', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, comment }),
      }),
    filmStoryboardCues: (
      dialogId: string,
      panelId: string,
      cues: { soundCue?: string; imageCue?: string; speechCue?: string },
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-storyboard-cues', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, ...cues }),
      }),
    filmSceneMusicLine: (dialogId: string, sceneId: string, musicLine: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-scene-music-line', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sceneId, musicLine }),
      }),
    sceneMusicFile: (dialogId: string, sceneId: string) =>
      requestBlob(
        `/film-scene-music-file?dialogId=${encodeURIComponent(dialogId)}&sceneId=${encodeURIComponent(sceneId)}`,
      ),
    sceneMusicMake: (dialogId: string, sceneId: string, wish: string) =>
      request<{ dialog: import('../types').Dialog }>(
        '/film-scene-music-make',
        { method: 'POST', body: JSON.stringify({ dialogId, sceneId, wish }) },
        FILM_PLAN_TIMEOUT_MS,
      ),
    sceneMusicMood: (dialogId: string, sceneId: string, mood: string) =>
      request<{ dialog: import('../types').Dialog }>('/film-scene-music-mood', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sceneId, mood }),
      }),
    sceneMusicDrop: (dialogId: string, sceneId: string) =>
      request<{ dialog: import('../types').Dialog }>('/film-scene-music-drop', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sceneId }),
      }),
    filmSceneNote: (dialogId: string, sceneId: string, noteDe: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-scene-note', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sceneId, noteDe }),
      }),
    filmInsertPanel: (dialogId: string, afterPanelId: string, text: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-insert-panel',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, afterPanelId, text }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmRemovePanel: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-storyboard-remove-panel', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmPack: (
      dialogId: string,
      panelId: string,
      fields: {
        speaker?: string | null
        imageCue?: string
        directorNote?: string
        soundCue?: string
        nativeText?: string
        stillCorrection?: string | null
        stillMarkRedo?: boolean | null
        refApprovedByUser?: boolean | null
      },
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-storyboard-pack', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, ...fields }),
      }),
    filmApproveSceneRefs: (dialogId: string, sceneId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-storyboard-approve-scene-refs', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sceneId }),
      }),
    filmInsertScene: (dialogId: string, afterSceneId: string | null, title: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-insert-scene',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, afterSceneId, title }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmRemoveScene: (dialogId: string, sceneId: string, after = false) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-storyboard-remove-scene', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sceneId, after }),
      }),
    filmSceneDialog: (dialogId: string, sceneId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-scene-dialog',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, sceneId }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmSceneMusic: (dialogId: string) =>
      request<{ cached: boolean; fallback: boolean; error?: string }>(
        '/film-scene-music',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        },
        FILM_PLAN_TIMEOUT_MS,
      ),
    filmSceneMusicAudio: (dialogId: string) =>
      requestBlob(`/film-scene-music-audio?dialogId=${encodeURIComponent(dialogId)}`),
    filmSketch: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-sketch',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStillPlan: (dialogId: string, panelId: string, styleId: string | undefined, note: string) =>
      request<{ packzettel: { imagePrompt: string; imageIds: string[] } }>(
        '/film-storyboard-still-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, styleId, note }) },
        STILL_EDIT_PLAN_TIMEOUT_MS,
      ),
    filmRegiebuch: (
      dialogId: string,
      opts: { edit?: import('../../shared/film-continuity').RegiebuchEdit; fresh?: boolean } = {},
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        errorDe?: string
      }>(
        '/film-regiebuch',
        { method: 'POST', body: JSON.stringify({ dialogId, ...opts }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmPrepare: (dialogId: string, styleId?: string, skipPlates = false, signal?: AbortSignal) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        pending: number
        didDe: string
        done: boolean
        plateErrorDe?: string
        portraitErrorDe?: string
      }>(
        '/film-storyboard-prepare',
        { method: 'POST', body: JSON.stringify({ dialogId, styleId, skipPlates }) },
        FILM_STEP_CLIENT_TIMEOUT_MS,
        { signal },
      ),
    filmSceneReview: (dialogId: string, sceneId: string, fresh = true, signal?: AbortSignal) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        review: import('../../shared/film-scene-review').FilmSceneReview
        done: boolean
        didDe: string
      }>(
        '/film-scene-review',
        { method: 'POST', body: JSON.stringify({ dialogId, sceneId, fresh }) },
        FILM_STEP_CLIENT_TIMEOUT_MS,
        { signal },
      ),
    filmRoomPlate: (dialogId: string, place: string, note?: string, styleId?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
      }>(
        '/film-room-plate',
        { method: 'POST', body: JSON.stringify({ dialogId, place, note, styleId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmPortrait: (dialogId: string, person: string, note?: string, styleId?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
      }>(
        '/film-portrait',
        { method: 'POST', body: JSON.stringify({ dialogId, person, note, styleId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmKonfigChat: (
      dialogId: string,
      mode: 'figures' | 'rooms' | 'stills',
      target: string,
      message: string,
      attachments: import('../../shared/film-konfig').KonfigAttachment[],
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        bundle: import('../../shared/film-konfig').KonfigPromptBundle
        chatWarnDe?: string
        chatNeedsRetry?: boolean
      }>(
        '/film-konfig-chat',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, mode, target, message, attachments }),
        },
        FILM_STEP_CLIENT_TIMEOUT_MS,
      ),
    filmKonfigSeedStill: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        bundle: import('../../shared/film-konfig').KonfigPromptBundle
        seededChat?: boolean
      }>(
        '/film-konfig-seed-still',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        FILM_STEP_CLIENT_TIMEOUT_MS,
      ),
    filmKonfigPaint: (dialogId: string, bundleKey: string, styleId?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
        reviewPending?: boolean
      }>(
        '/film-konfig-paint',
        { method: 'POST', body: JSON.stringify({ dialogId, bundleKey, styleId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmKonfigReviewAfterPaint: (dialogId: string, bundleKey: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
      }>(
        '/film-konfig-review',
        { method: 'POST', body: JSON.stringify({ dialogId, bundleKey }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmKonfigBundle: (dialogId: string, bundle: import('../../shared/film-konfig').KonfigPromptBundle) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-konfig-bundle', {
        method: 'POST',
        body: JSON.stringify({ dialogId, bundle }),
      }),
    filmKonfigAttach: (dialogId: string, dataUrl: string, labelDe?: string) =>
      request<{ url: string; attachment: import('../../shared/film-konfig').KonfigAttachment }>(
        '/film-konfig-attach',
        { method: 'POST', body: JSON.stringify({ dialogId, dataUrl, labelDe }) },
        DEFAULT_API_TIMEOUT_MS,
      ),
    filmKonfigAdopt: (dialogId: string, bundleKey: string, refApproved?: boolean) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
      }>('/film-konfig-adopt', {
        method: 'POST',
        body: JSON.stringify({ dialogId, bundleKey, refApproved }),
      }),
    filmKonfigRestoreStill: (dialogId: string, bundleKey: string, imageUrl: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
      }>('/film-konfig-restore-still', {
        method: 'POST',
        body: JSON.stringify({ dialogId, bundleKey, imageUrl }),
      }),
    filmKonfigRegiebuchLookDe: (dialogId: string, bundleKey: string, force?: boolean) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
        conflicts?: string[]
      }>(
        '/film-konfig-regiebuch-lookde',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, bundleKey, force }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmKonfigActiveRefs: (
      dialogId: string,
      activeRefs: import('../../shared/film-konfig-active').FilmKonfigActiveRefs,
      regiebuchNamesOnly?: boolean,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-konfig-active-refs', {
        method: 'POST',
        body: JSON.stringify({
          dialogId,
          activeRefs,
          ...(regiebuchNamesOnly === true
            ? { regiebuchNamesOnly: true }
            : regiebuchNamesOnly === false
              ? { regiebuchNamesOnly: false }
              : {}),
        }),
      }),
    filmKonfigRegiebuchSyncPropose: (dialogId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        proposal: import('../../shared/film-konfig-active').FilmKonfigRegiebuchSyncProposal
      }>('/film-konfig-regiebuch-sync-propose', {
        method: 'POST',
        body: JSON.stringify({ dialogId }),
      }),
    filmKonfigRegiebuchSyncApply: (dialogId: string, force?: boolean) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        noteDe: string
        conflicts?: string[]
      }>(
        '/film-konfig-regiebuch-sync-apply',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, force }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStill: (
      dialogId: string,
      panelId: string,
      styleId?: string,
      note?: string,
      regie?: { fixEn: string; freshRefs: boolean },
      planErrorDe?: string,
      signal?: AbortSignal,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-storyboard-still',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, styleId, note, regie, planErrorDe }) },
        IMAGE_CLIENT_TIMEOUT_MS,
        { signal },
      ),
    filmPlanPanel: (dialogId: string, panelId: string, signal?: AbortSignal) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        planned: boolean
        reused?: boolean
        errorDe?: string
        refApprovalBlock?: import('../../shared/film-ref-approval').RefApprovalBlock
      }>(
        '/film-storyboard-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        FILM_STEP_CLIENT_TIMEOUT_MS,
        { signal },
      ),
    filmJudge: (dialogId: string, panelId: string, pickBest = false, signal?: AbortSignal) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        verdict: import('../../shared/film-regie-judge').RegieVerdict
        pickedAttempt?: number
      }>(
        '/film-storyboard-judge',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, pickBest }) },
        FILM_STEP_CLIENT_TIMEOUT_MS,
        { signal },
      ),
    filmStageStyle: (dialogId: string, input: { sentence?: string; imageBase64?: string }) =>
      request<{ dialog: import('../types').Dialog }>('/film-stage-style', {
        method: 'POST',
        body: JSON.stringify({ dialogId, ...input }),
      }),
    filmStageFigure: (
      dialogId: string,
      name: string,
      poses?: Array<{ id?: string; text?: string }>,
      note?: string,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-stage-figure',
        { method: 'POST', body: JSON.stringify({ dialogId, name, poses, note }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmFigureCardsSync: (dialogId?: string) =>
      request<{
        dialog?: import('../types').Dialog
        board?: import('../../shared/film-storyboard').FilmStoryboard
        assets: import('../../shared/story-types').StoryLibraryAsset[]
        figureStories: Record<string, number>
        created: string[]
        archived: number
        beforeVisible: Array<{ id: string; name: string }>
        afterVisible: Array<{ id: string; name: string }>
      }>('/film-figure-cards-sync', {
        method: 'POST',
        body: JSON.stringify({ dialogId }),
      }),
    filmStageFigureUpload: (dialogId: string, name: string, dataUrl: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-stage-figure-upload',
        { method: 'POST', body: JSON.stringify({ dialogId, name, dataUrl }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageFigureClothing: (dialogId: string, name: string, clothing: string) =>
      request<{ dialog: import('../types').Dialog }>('/film-stage-figure-clothing', {
        method: 'POST',
        body: JSON.stringify({ dialogId, name, clothing }),
      }),
    filmStageFigureUse: (dialogId: string, name: string, useLibrary: boolean) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-figure-use', {
        method: 'POST',
        body: JSON.stringify({ dialogId, name, useLibrary }),
      }),
    filmStagePoses: (dialogId: string, name: string) =>
      request<{ dialog: import('../types').Dialog }>(
        '/film-stage-poses',
        { method: 'POST', body: JSON.stringify({ dialogId, name }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmStagePosesSave: (dialogId: string, name: string, poses: Array<{ id?: string; text?: string }>) =>
      request<{ dialog: import('../types').Dialog }>('/film-stage-poses-save', {
        method: 'POST',
        body: JSON.stringify({ dialogId, name, poses }),
      }),
    filmStageLookSave: (dialogId: string, name: string, appearance: string) =>
      request<{ dialog: import('../types').Dialog }>('/film-stage-look-save', {
        method: 'POST',
        body: JSON.stringify({ dialogId, name, appearance }),
      }),
    filmStageLooks: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog }>(
        '/film-stage-looks',
        { method: 'POST', body: JSON.stringify({ dialogId }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmStageFigurePose: (dialogId: string, name: string, text: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-stage-figure-pose',
        { method: 'POST', body: JSON.stringify({ dialogId, name, text }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageFigureDrop: (dialogId: string, drops: Array<{ name: string; poseIds: string[] }>) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        removed: number
      }>('/film-stage-figure-drop', { method: 'POST', body: JSON.stringify({ dialogId, drops }) }),
    filmStageFigureCut: (dialogId: string, name: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-figure-cut', { method: 'POST', body: JSON.stringify({ dialogId, name }) }),
    filmStageRoom: (dialogId: string, placeKey: string, note?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-stage-room',
        { method: 'POST', body: JSON.stringify({ dialogId, placeKey, note }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageSceneBeautify: (dialogId: string, panelId: string, note?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        previewUrl: string
      }>(
        '/film-stage-scene-beautify',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, note }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageScenePeople: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-stage-scene-people',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmStageSceneBeautifyAccept: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-scene-beautify-accept', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmStageSceneUpload: (dialogId: string, panelId: string, dataUrl: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-stage-scene-upload',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, dataUrl }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageSceneBeautifyDiscard: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-scene-beautify-discard', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmStageSceneLayout: (
      dialogId: string,
      panelId: string,
      placements: Array<{
        name: string
        poseId: string
        x: number
        y: number
        scale: number
        flip?: boolean
        action?: string
      }>,
      scope: 'scene' | 'panel',
      stageThings?: string,
      stageSplitY?: number,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-scene-layout', {
        method: 'POST',
        body: JSON.stringify({
          dialogId,
          panelId,
          placements,
          scope,
          ...(typeof stageThings === 'string' ? { stageThings } : {}),
          ...(typeof stageSplitY === 'number' ? { stageSplitY } : {}),
        }),
      }),
    filmStageMovesPlan: (dialogId: string, panelId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard }>(
        '/film-stage-moves-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
      ),
    dialogVersions: (
      dialogId: string,
      action: 'list' | 'save' | 'restore' | 'delete',
      extra: { versionId?: string; label?: string } = {},
    ) =>
      request<{ versions: Array<{ id: string; label: string; createdAt: string; auto: boolean }> }>('/dialog-versions', {
        method: 'POST',
        body: JSON.stringify({ dialogId, action, ...extra }),
      }),
    teamVoices: () => request<{ voices: import('../../shared/film-team').TeamVoices }>('/team-voices'),
    teamVoicesRecord: (lang: string) =>
      request<{ voices: import('../../shared/film-team').TeamVoices }>(
        '/team-voices-record',
        { method: 'POST', body: JSON.stringify({ lang }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    daron: (input: { dialogId?: string; tab?: string; lang?: string; messages: import('../../shared/film-team').DaronMessage[] }) =>
      request<import('../../shared/film-team').DaronAnswer>('/daron', { method: 'POST', body: JSON.stringify(input) }),
    filmStageCloseUpPlan: (dialogId: string, panelId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard }>(
        '/film-stage-closeup-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageCloseUpPaint: (dialogId: string, panelId: string, closeUpId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard; ok: boolean; warum?: string }>(
        '/film-stage-closeup-paint',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, closeUpId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageCloseUpRemove: (dialogId: string, panelId: string, closeUpId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard }>(
        '/film-stage-closeup-remove',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, closeUpId }) },
      ),
    filmStageSpeakerPlan: (dialogId: string, panelId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard }>(
        '/film-stage-speaker-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageSpeakerPaint: (dialogId: string, panelId: string, base: string, speaker: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard; ok: boolean; warum?: string }>(
        '/film-stage-speaker-paint',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, base, speaker }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageSpeakerRemove: (dialogId: string, panelId: string, base: string, speaker: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard }>(
        '/film-stage-speaker-remove',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, base, speaker }) },
      ),
    filmStageWideLiving: (dialogId: string, panelId: string, url: string, part: 'blink' | 'mouth') =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard; ok: boolean }>(
        '/film-stage-wide-living',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, url, part }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageMovePaint: (dialogId: string, panelId: string, moveId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard; ok: boolean }>(
        '/film-stage-move-paint',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, moveId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageMoveRemove: (dialogId: string, panelId: string, moveId: string) =>
      request<{ dialog: import('../types').Dialog; board: import('../../shared/film-storyboard').FilmStoryboard }>(
        '/film-stage-move-remove',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, moveId }) },
      ),
    filmStageLiving: (
      dialogId: string,
      panelId: string,
      name: string,
      mood: 'spricht' | 'hoert' | 'denkt',
      part: 'blink' | 'gaze' | 'gesture' | 'mouth',
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        previewUrl: string
      }>(
        '/film-stage-living',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, name, mood, part }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmDrehbuchWrite: (dialogId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        count: number
        needLook: number
        overallDe: string
      }>(
        '/film-drehbuch-write',
        { method: 'POST', body: JSON.stringify({ dialogId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmDrehbuchFix: (dialogId: string, panelId: string, briefId: string, note: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-drehbuch-fix', { method: 'POST', body: JSON.stringify({ dialogId, panelId, briefId, note }) }),
    filmStageViewsPlan: (dialogId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        planned: number
      }>('/film-stage-views-plan', { method: 'POST', body: JSON.stringify({ dialogId }) }),
    filmStageView: (dialogId: string, panelId: string, viewId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        previewUrl: string
        ok: boolean
      }>(
        '/film-stage-view',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, viewId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageViewRemove: (dialogId: string, panelId: string, viewId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-view-remove', { method: 'POST', body: JSON.stringify({ dialogId, panelId, viewId }) }),
    filmStageMimicPresent: (dialogId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-mimic-present', {
        method: 'POST',
        body: JSON.stringify({ dialogId }),
      }),
    filmStageMimicPlan: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-mimic-plan', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmStageMimic: (dialogId: string, panelId: string, name: string, mood: 'spricht' | 'hoert' | 'denkt') =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        previewUrl: string
      }>(
        '/film-stage-mimic',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, name, mood }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageShoulder: (dialogId: string, panelId: string, faceName: string, note?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        previewUrl: string
      }>(
        '/film-stage-shoulder',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId, faceName, note }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageShoulderAccept: (dialogId: string, panelId: string, faceName: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-shoulder-accept', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, faceName }),
      }),
    filmStageShoulderDiscard: (dialogId: string, panelId: string, faceName: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-shoulder-discard', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, faceName }),
      }),
    filmStageShoulderRemove: (dialogId: string, panelId: string, faceName: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-shoulder-remove', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, faceName }),
      }),
    filmStageFrame: (
      dialogId: string,
      panelId: string,
      frame: {
        kind: 'totale' | 'nah' | 'halbnah' | 'schulter' | 'mimik'
        name?: string
        mood?: 'spricht' | 'hoert' | 'denkt'
        x: number
        y: number
        w: number
        h: number
        moved?: boolean
      },
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-frame', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, frame }),
      }),
    filmStageBeautify: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
        previewUrl: string
      }>(
        '/film-stage-beautify',
        { method: 'POST', body: JSON.stringify({ dialogId, panelId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmStageBeautifyAccept: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-beautify-accept', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmStageBeautifyDiscard: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-beautify-discard', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmStageStamm: (dialogId: string, panelId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-stamm', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId }),
      }),
    filmStageStammClear: (dialogId: string, placeKey: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-stamm-clear', {
        method: 'POST',
        body: JSON.stringify({ dialogId, placeKey }),
      }),
    filmStagePlacesSuggest: (dialogId: string) =>
      request<{ proposal: Array<{ name: string; sectionIds: string[] }> }>(
        '/film-stage-places-suggest',
        { method: 'POST', body: JSON.stringify({ dialogId }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmStagePlacesApply: (dialogId: string, places: Array<{ name: string; sectionIds: string[] }>) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-places-apply', {
        method: 'POST',
        body: JSON.stringify({ dialogId, places }),
      }),
    filmStagePlacesSave: (
      dialogId: string,
      places: Array<{ key: string; label: string }>,
      merge?: { from: string; into: string },
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-places-save', {
        method: 'POST',
        body: JSON.stringify({
          dialogId,
          places,
          ...(merge ? { mergeFrom: merge.from, mergeInto: merge.into } : {}),
        }),
      }),
    filmStagePlace: (dialogId: string, panelId: string, input: { placeKey?: string; label?: string }) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-place', {
        method: 'POST',
        body: JSON.stringify({ dialogId, panelId, ...input }),
      }),
    filmStageSuggest: (dialogId: string, panelId?: string, dropName?: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-suggest', {
        method: 'POST',
        body: JSON.stringify({
          dialogId,
          ...(panelId ? { panelId } : {}),
          ...(dropName ? { dropName } : {}),
        }),
      }),
    filmStageShot: async (dialogId: string) => {
      const once = () =>
        request<{
          dialog: import('../types').Dialog
          board: import('../../shared/film-storyboard').FilmStoryboard
        }>(
          '/film-stage-shot',
          {
            method: 'POST',
            body: JSON.stringify({ dialogId }),
          },
          TEXT_AI_TIMEOUT_MS,
        )
      try {
        return await once()
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (/angehalten/i.test(msg)) throw err
        return await once()
      }
    },
    filmStageShotSave: (
      dialogId: string,
      lineId: string,
      shot: import('../../shared/film-kamera-regie').CameraShot,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-shot-save', {
        method: 'POST',
        body: JSON.stringify({ dialogId, lineId, shot }),
      }),
    filmRegie: (dialogId: string, mode?: 'full' | 'voice') =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard | null
        report: import('../../shared/film-regie-aufsicht').RegieReport
      }>(
        '/film-regie',
        { method: 'POST', body: JSON.stringify({ dialogId, mode }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmRegieRevert: (dialogId: string, correctionId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard | null
      }>('/film-regie-revert', {
        method: 'POST',
        body: JSON.stringify({ dialogId, correctionId }),
      }),
    filmRegieFixPlan: (
      dialogId: string,
      target: import('../../shared/film-regie-fix').RegieFixTarget,
      note: string,
    ) =>
      request<{ plan: import('../../shared/film-regie-fix').RegieFixPlan }>(
        '/film-regie-fix-plan',
        { method: 'POST', body: JSON.stringify({ dialogId, target, note }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmAbnahme: (dialogId: string) =>
      request<{ report: import('../../shared/film-abnahme').AbnahmeReport }>(
        '/film-abnahme',
        { method: 'POST', body: JSON.stringify({ dialogId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmSprache: (dialogId: string, target?: string, source?: string) =>
      request<{ dialog: import('../types').Dialog; targets: string[]; sources: string[]; stand: import('../../shared/film-fassungen').FassungStand }>(
        `/film-sprache?dialogId=${encodeURIComponent(dialogId)}${target ? `&target=${encodeURIComponent(target)}` : ''}${source ? `&source=${encodeURIComponent(source)}` : ''}`,
      ),
    filmSprachePruefung: (dialogId: string, target: string, run = false) =>
      request<{ pruefung: import('../../shared/film-fassungen').SprachPruefung | null }>(
        run ? '/film-sprache-pruefung' : `/film-sprache-pruefung?dialogId=${encodeURIComponent(dialogId)}&target=${encodeURIComponent(target)}`,
        run ? { method: 'POST', body: JSON.stringify({ dialogId, target }) } : {},
        run ? 180_000 : undefined,
      ),
    filmSpracheFix: (dialogId: string, target: string, lineId: string, mode: 'text' | 'ton' | 'weg', text?: string) =>
      request<{ pruefung: import('../../shared/film-fassungen').SprachPruefung | null; stand: import('../../shared/film-fassungen').FassungStand }>('/film-sprache-fix', {
        method: 'POST',
        body: JSON.stringify({ dialogId, target, lineId, mode, text }),
      }),
    filmSpracheStep: (dialogId: string, target: string, step: 'text' | 'ton') =>
      request<{ stand: import('../../shared/film-fassungen').FassungStand; targets: string[]; message: string; fertig: boolean }>(
        '/film-sprache-dazu',
        { method: 'POST', body: JSON.stringify({ dialogId, target, step }) },
        180_000,
      ),
    /** Eigene Sprache (Untertitel und Wort für Wort), z. B. Englisch. Ein Schritt pro Aufruf. */
    filmEigeneStep: (dialogId: string, source: string) =>
      request<{
        stand: { source: string; lines: number; untertitel: number; birkenbihl: Record<string, number> }
        sources: string[]
        message: string
        fertig: boolean
      }>('/film-eigene-dazu', { method: 'POST', body: JSON.stringify({ dialogId, source }) }, 180_000),
    filmAbnahmeSaved: (dialogId: string) =>
      request<{ saved: import('../story/abnahmeStore').AbnahmeStored | null }>(`/film-abnahme-saved?dialogId=${encodeURIComponent(dialogId)}`),
    filmAbnahmeSave: (dialogId: string, value: { done?: string[]; report?: import('../../shared/film-abnahme').AbnahmeReport; at?: number }) =>
      request<{ saved: import('../story/abnahmeStore').AbnahmeStored | null }>('/film-abnahme-saved', {
        method: 'POST',
        body: JSON.stringify({ dialogId, ...value }),
      }),
    seriesBible: (input: { dialogId?: string; folderId?: string }) =>
      request<{ series: import('../../shared/series-bible').SeriesBible | null }>(
        `/series-bible?${input.folderId ? `folderId=${encodeURIComponent(input.folderId)}` : `dialogId=${encodeURIComponent(input.dialogId ?? '')}`}`,
      ),
    seriesBibleSave: (folderId: string, text: string) =>
      request<{ series: import('../../shared/series-bible').SeriesBible }>('/series-bible', {
        method: 'POST',
        body: JSON.stringify({ folderId, text }),
      }),
    seriesBibleDraft: (folderId: string, idea: string, current?: string) =>
      request<{ text: string }>('/series-bible-draft', { method: 'POST', body: JSON.stringify({ folderId, idea, current }) }, IMAGE_CLIENT_TIMEOUT_MS),
    seriesBibleUpdate: (dialogId: string) =>
      request<{ proposal: import('../../shared/series-bible').SeriesBibleProposal }>(
        '/series-bible-update',
        { method: 'POST', body: JSON.stringify({ dialogId }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmEpisodeClothing: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog; changes: Array<{ name: string; before: string; clothing: string; sara?: string }> }>('/film-episode-clothing', { method: 'POST', body: JSON.stringify({ dialogId }) }, IMAGE_CLIENT_TIMEOUT_MS),
    filmLinaScript: (dialogId: string, idea: string, revise?: { draft: string; punkte: SaraPoint[] }) =>
      request<{ script: string; noteDe?: string }>('/film-lina-script', { method: 'POST', body: JSON.stringify({ dialogId, idea, ...(revise ? { draft: revise.draft, punkte: revise.punkte } : {}) }) }, IMAGE_CLIENT_TIMEOUT_MS),
    filmSaraScript: (dialogId: string, script: string) =>
      request<{ punkte: SaraPoint[] }>('/film-sara-script', { method: 'POST', body: JSON.stringify({ dialogId, script }) }, IMAGE_CLIENT_TIMEOUT_MS),
    filmPicturesFit: (dialogId: string, lineIds: string[]) =>
      request<{ dialog: import('../types').Dialog }>('/film-pictures-fit', { method: 'POST', body: JSON.stringify({ dialogId, lineIds }) }),
    filmAbnahmeScript: (dialogId: string, fixes: Array<{ lineId: string; story: string; target: string }>) =>
      request<{ dialog: import('../types').Dialog; respeakIds: string[] }>(
        '/film-abnahme-script',
        { method: 'POST', body: JSON.stringify({ dialogId, fixes }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmRangeCheck: (dialogId: string, from: number, to: number, note = '') =>
      request<{ plan: import('../../shared/film-slides').SlideHintPlan }>(
        '/film-range-check',
        { method: 'POST', body: JSON.stringify({ dialogId, from, to, note }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmSlideHint: (dialogId: string, url: string, note: string, lineId?: string, attach: { refs?: string[]; uploads?: string[] } = {}) =>
      request<{ plan: import('../../shared/film-slides').SlideHintPlan }>(
        '/film-slide-hint',
        { method: 'POST', body: JSON.stringify({ dialogId, url, note, lineId, ...attach }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmAbnahmeReply: (
      dialogId: string,
      finding: Pick<import('../../shared/film-abnahme').AbnahmeFinding, 'kind' | 'problem' | 'lineIds' | 'fix' | 'before'>,
      comment: string,
    ) =>
      request<{ reply: import('../../shared/film-abnahme').AbnahmeReply }>(
        '/film-abnahme-reply',
        { method: 'POST', body: JSON.stringify({ dialogId, finding, comment }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmRegieSettle: (dialogId: string, target: import('../../shared/film-regie-fix').RegieFixTarget, keep: boolean) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-regie-settle', { method: 'POST', body: JSON.stringify({ dialogId, target, keep }) }),
    filmAbnahmeText: (dialogId: string, lineId: string, fix: string) =>
      request<{ dialog: import('../types').Dialog; respeakIds: string[] }>(
        '/film-abnahme-text',
        { method: 'POST', body: JSON.stringify({ dialogId, lineId, fix }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmRegieFixStep: (dialogId: string, step: import('../../shared/film-regie-fix').RegieFixStep) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>(
        '/film-regie-fix-step',
        { method: 'POST', body: JSON.stringify({ dialogId, step }) },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    filmRegieFixDone: (dialogId: string, findingId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-regie-fix-done', {
        method: 'POST',
        body: JSON.stringify({ dialogId, findingId }),
      }),
    filmRegieApply: (dialogId: string, correctionId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard | null
      }>('/film-regie-apply', {
        method: 'POST',
        body: JSON.stringify({ dialogId, correctionId }),
      }),
    filmRegieVision: (dialogId: string, on?: boolean) =>
      request<{
        dialog: import('../types').Dialog
        board?: import('../../shared/film-storyboard').FilmStoryboard | null
      }>(
        '/film-regie-vision',
        { method: 'POST', body: JSON.stringify({ dialogId, on }) },
        TEXT_AI_TIMEOUT_MS,
      ),
    filmStagePlanRead: async (dialogId: string) => {
      const once = () =>
        request<{
          dialog: import('../types').Dialog
          board: import('../../shared/film-storyboard').FilmStoryboard
        }>('/film-stage-plan', {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        })
      try {
        return await once()
      } catch (err) {
        const msg = err instanceof Error ? err.message : ''
        if (/angehalten/i.test(msg)) throw err
        return await once()
      }
    },
    filmStagePlanSave: (
      dialogId: string,
      source: 'regel' | 'gelesen',
      rows: Array<{
        panelId: string
        placeKey: string
        people: Array<{ name: string; pose: 'steht' | 'sitzt'; action: string }>
      }>,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-plan-save', {
        method: 'POST',
        body: JSON.stringify({ dialogId, source, rows }),
      }),
    filmStagePlanApply: (
      dialogId: string,
      rows: Array<{
        panelId: string
        placeKey: string
        people: Array<{ name: string; pose: 'steht' | 'sitzt'; action: string }>
      }>,
      includeTouched: boolean,
      panelIds?: string[],
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-stage-plan-apply', {
        method: 'POST',
        body: JSON.stringify({
          dialogId,
          rows,
          includeTouched,
          ...(panelIds?.length ? { panelIds } : {}),
        }),
      }),
    filmPanelLayout: (
      dialogId: string,
      panelId: string,
      placements: Array<{
        name: string
        poseId: string
        x: number
        y: number
        scale: number
        flip?: boolean
        action?: string
      }>,
      stageThings?: string,
      stageSplitY?: number,
    ) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-panel-layout', {
        method: 'POST',
        body: JSON.stringify({
          dialogId,
          panelId,
          placements,
          ...(typeof stageThings === 'string' ? { stageThings } : {}),
          ...(typeof stageSplitY === 'number' ? { stageSplitY } : {}),
        }),
      }),
    filmLibraryRematch: (dialogId: string) =>
      request<{
        dialog: import('../types').Dialog
        board: import('../../shared/film-storyboard').FilmStoryboard
      }>('/film-library-rematch', {
        method: 'POST',
        body: JSON.stringify({ dialogId }),
      }),
    filmPlanSave: (
      dialogId: string,
      plan: import('../../shared/film-storyboard').FilmPlan,
    ) =>
      request<{ dialog: import('../types').Dialog }>('/film-plan', {
        method: 'POST',
        body: JSON.stringify({ dialogId, plan }),
      }),
    rewriteLine: (dialogId: string, lineId: string, nativeText: string) =>
      request<{ dialog: import('../types').Dialog; line: import('../types').DialogLine }>(
        '/line-native',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, lineId, nativeText }),
        },
        TEXT_AI_TIMEOUT_MS,
      ),
    wordPhonetic: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog }>(
        '/word-phonetic',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        },
        TEXT_AI_TIMEOUT_MS,
      ),
    naturalDialog: (dialogId: string, instruction?: string) =>
      request<{ dialog: import('../types').Dialog; changed?: number; changedIds?: string[] }>(
        '/natural-dialog',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, instruction: instruction?.trim() || undefined }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    shortTitle: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog }>(
        '/short-title',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        },
        TEXT_AI_TIMEOUT_MS,
      ),
    fillSource: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog; filledCount?: number }>(
        '/fill-source',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        },
        TEXT_AI_TIMEOUT_MS,
      ),
    birkenbihl: (
      dialogId: string,
      nativeLanguage: string,
      includeRomanization?: boolean,
    ) =>
      request<{ dialog: import('../types').Dialog }>(
        '/birkenbihl',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, nativeLanguage, includeRomanization }),
        },
        TEXT_AI_TIMEOUT_MS,
      ),
    split: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog }>('/split', {
        method: 'POST',
        body: JSON.stringify({ dialogId }),
      }),
    image: (dialogId: string, sectionId: string) =>
      request<{ dialog: import('../types').Dialog; imageUrl: string }>(
        '/image',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, sectionId }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    imageAll: (dialogId: string) =>
      request<{ dialog: import('../types').Dialog }>(
        '/image-all',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    imageLines: (
      dialogId: string,
      sectionId: string,
      beatIndex: number,
      replan?: boolean,
      retry?: boolean,
      forceImages?: boolean,
    ) =>
      request<{
        dialog: import('../types').Dialog
        done: boolean
        totalBeats: number
        currentBeat: number
        reason?: string
        prepPending?: boolean
      }>(
        '/image-lines',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, sectionId, beatIndex, replan, retry, forceImages }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    visualBrief: (
      dialogId: string,
      data?: { answers?: Record<string, string>; askQuestions?: boolean },
    ) =>
      request<{
        dialog: import('../types').Dialog
        questions: import('../types').VisualQuestion[]
        brief: import('../types').VisualBrief | null
      }>('/visual-brief', {
        method: 'POST',
        body: JSON.stringify({ dialogId, ...data }),
      }),
    visualTest: (dialogId: string, data?: { comment?: string; approve?: boolean }) =>
      request<{ dialog: import('../types').Dialog }>(
        '/visual-test',
        {
          method: 'POST',
          body: JSON.stringify({ dialogId, ...data }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    visualCritic: (
      dialogId: string,
      sectionId: string,
      fromBeat: number,
      toBeat: number,
    ) =>
      request<{
        dialog: import('../types').Dialog
        ok: boolean
        notes: string
        retryBeatIndexes: number[]
      }>('/visual-critic', {
        method: 'POST',
        body: JSON.stringify({ dialogId, sectionId, fromBeat, toBeat }),
      }),
  },
  story: {
    listArtStyles: () =>
      request<{
        styles: import('../../shared/story-art-styles').StoryArtStyle[]
        defaultStyleId: import('../../shared/story-art-styles').StoryArtStyleId
      }>('/story-art-styles'),
    stillsStatus: () =>
      request<{
        lockEngine: import('../../shared/story-stills').StillsEngineId
        masterEngine: import('../../shared/story-stills').StillsEngineId
        engines: import('../../shared/story-stills').StillsEngineInfo[]
        poses: Array<{ id: string; label: string; hintDe: string }>
      }>('/story-stills-status'),
    generateScene: (description: string, styleId?: string) =>
      request<{ imageUrl: string; prompt: string; styleId: string }>(
        '/story-generate-scene',
        {
          method: 'POST',
          body: JSON.stringify({ description, styleId }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    generateCharacter: (
      name: string,
      description: string,
      styleId?: string,
      legPoseId?: string,
      headAngleId?: string,
      armPoseId?: string,
      referenceImageUrl?: string,
      faceExpressionId?: string,
      stillPoseId?: string,
      referencePlate?: boolean,
    ) =>
      request<{
        imageUrl: string
        prompt: string
        styleId: string
        engine: import('../../shared/story-stills').StillsEngineId
        locked: boolean
        stillPoseId?: import('../../shared/story-stills').StillPoseId
        rig?: import('../../shared/character-rig').CharacterRig
      }>(
        '/story-generate-character',
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            description,
            styleId,
            legPoseId,
            headAngleId,
            armPoseId,
            referenceImageUrl,
            faceExpressionId,
            stillPoseId,
            referencePlate,
          }),
        },
        140_000,
      ),
    rigCharacter: (imageUrl: string, name?: string, libraryAssetId?: string) =>
      request<{
        imageUrl: string
        rig: import('../../shared/character-rig').CharacterRig
        asset: import('../../shared/story-types').StoryLibraryAsset | null
      }>(
        '/story-rig-character',
        {
          method: 'POST',
          body: JSON.stringify({ imageUrl, name, libraryAssetId }),
        },
        80_000,
      ),
    generateEnvironment: (
      name: string,
      description: string,
      styleId?: string,
      reference?: { imageUrl?: string; change?: string },
    ) =>
      request<{ imageUrl: string; prompt: string; styleId: string }>(
        '/story-generate-environment',
        {
          method: 'POST',
          body: JSON.stringify({
            name,
            description,
            styleId,
            referenceImageUrl: reference?.imageUrl,
            changeNote: reference?.change,
          }),
        },
        IMAGE_CLIENT_TIMEOUT_MS,
      ),
    listLibrary: (opts?: { type?: 'character' | 'environment' | 'scene'; tag?: string }) => {
      const params = new URLSearchParams()
      if (opts?.type) params.set('type', opts.type)
      if (opts?.tag) params.set('tag', opts.tag)
      const qs = params.toString()
      return request<{ assets: import('../../shared/story-types').StoryLibraryAsset[] }>(
        `/story-library${qs ? `?${qs}` : ''}`,
      )
    },
    markReference: (id: string) =>
      request<{ asset: import('../../shared/story-types').StoryLibraryAsset }>(
        '/story-library-reference',
        { method: 'POST', body: JSON.stringify({ id }) },
      ),
    saveToLibrary: (input: {
      type: 'character' | 'environment' | 'scene' | 'prop' | 'sound'
      name: string
      description?: string
      imageUrl?: string
      tags: string[]
      basisId?: string
      prompt?: string
      styleId?: string
      legPoseId?: string
      headAngleId?: string
      armPoseId?: string
      faceExpressionId?: string
      rig?: import('../../shared/character-rig').CharacterRig
    }) =>
      request<{ asset: import('../../shared/story-types').StoryLibraryAsset }>('/story-library', {
        method: 'POST',
        body: JSON.stringify(input),
      }),
    deleteFromLibrary: (id: string) =>
      request<{ ok: boolean }>(`/story-library?id=${encodeURIComponent(id)}`, { method: 'DELETE' }),
    listPresets: () =>
      request<{ presets: import('../../shared/scene-presets').ScenePreset[] }>('/story-presets'),
  },
  publicCatalog: {
    list: (folderId?: string | null) => {
      const qs = folderId ? `?folder=${encodeURIComponent(folderId)}` : ''
      return request<{
        folders: import('../../shared/public-catalog').PublicCatalogFolder[]
        items: import('../../shared/public-catalog').PublicCatalogItem[]
        breadcrumbs: import('../../shared/public-catalog').PublicCatalogFolder[]
      }>(`/public-catalog${qs}`)
    },
    getItem: (itemId: string) =>
      request<{ item: import('../../shared/public-catalog').PublicCatalogItem }>(
        `/public-catalog?item=${encodeURIComponent(itemId)}`,
      ),
    createFolder: (input: {
      name: string
      parentId?: string | null
      sourceLanguage?: string
      targetLanguage?: string
    }) =>
      request<{ folder: import('../../shared/public-catalog').PublicCatalogFolder }>(
        '/public-catalog/folder',
        { method: 'POST', body: JSON.stringify(input) },
      ),
    deleteFolder: (id: string) =>
      request<{ ok: boolean }>(`/public-catalog/folder?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    createItem: (input: {
      folderId: string
      title: string
      description?: string
      shareToken?: string
    }) =>
      request<{ item: import('../../shared/public-catalog').PublicCatalogItem }>(
        '/public-catalog/item',
        { method: 'POST', body: JSON.stringify(input) },
      ),
    deleteItem: (id: string) =>
      request<{ ok: boolean }>(`/public-catalog/item?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      }),
    uploadSmall: (itemId: string, kind: 'thumbnail' | 'pdf', dataBase64: string) =>
      request<{ item: import('../../shared/public-catalog').PublicCatalogItem }>(
        '/public-catalog/upload',
        { method: 'POST', body: JSON.stringify({ itemId, kind, dataBase64 }) },
        120_000,
      ),
    videoUploadUrl: (itemId: string, contentType?: string) =>
      request<{ uploadUrl: string; publicUrl: string; path: string }>(
        '/public-catalog/upload-url',
        { method: 'POST', body: JSON.stringify({ itemId, kind: 'video', contentType }) },
      ),
    videoUploadComplete: (itemId: string, path: string) =>
      request<{ item: import('../../shared/public-catalog').PublicCatalogItem }>(
        '/public-catalog/upload-complete',
        { method: 'POST', body: JSON.stringify({ itemId, path }) },
      ),
    pdfUrl: (itemId: string) => `/api/public-catalog/pdf?item=${encodeURIComponent(itemId)}`,
  },
  imagePlay: {
    ensure: (dialogId: string, cursor?: string, shareToken?: string) =>
      request<{
        made: number
        already: number
        missing: number
        cursor: string | null
        done: boolean
      }>(
        '/dialog-play-images',
        {
          method: 'POST',
          body: JSON.stringify({
            dialogId,
            cursor: cursor ?? '',
            ...(shareToken ? { shareToken } : {}),
          }),
        },
        170_000,
      ),
  },
  imageThumbs: {
    backfill: (cursor?: string) =>
      request<{
        made: number
        already: number
        missing: number
        cursor: string | null
        done: boolean
      }>(
        '/image-thumbs',
        { method: 'POST', body: JSON.stringify({ cursor: cursor ?? '' }) },
        170_000,
      ),
  },
  soundLibrary: {
    status: () =>
      request<{
        elevenLabs: boolean
        music: Record<string, boolean>
        foley: Record<string, boolean>
        room: Record<string, boolean>
      }>('/sound-library'),
    audio: (slot: string, id: string) =>
      requestBlob(
        `/sound-library-file?slot=${encodeURIComponent(slot)}&id=${encodeURIComponent(id)}`,
      ),
    make: (slot: string, id: string) =>
      request<{ slot: string; id: string }>(
        '/sound-library',
        { method: 'POST', body: JSON.stringify({ slot, id }) },
        FILM_PLAN_TIMEOUT_MS,
      ),
  },
}
