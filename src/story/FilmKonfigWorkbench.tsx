import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import {
  konfigKeyPanel,
  konfigKeyPerson,
  konfigKeyPlace,
  ensureRoomPlatePaintEn,
  KONFIG_CHAT_RETRY_DE,
  type KonfigAttachment,
  type KonfigPromptBundle,
  type KonfigWorkbenchMode,
} from '../../shared/film-konfig'
import { portraitFor } from '../../shared/film-portrait-plate'
import { roomPlateFor } from '../../shared/film-room-plate'
import { stillPackNumber } from '../../shared/film-still-pack'
import { REF_APPROVE_LABEL_DE } from '../../shared/film-ref-approval'
import { FilmRegiebuch } from './FilmRegiebuch'
import type { StoryArtStyleId } from '../../shared/story-art-styles'

const MODES: Array<{ id: KonfigWorkbenchMode; label: string }> = [
  { id: 'figures', label: 'Figuren planen' },
  { id: 'rooms', label: 'Räume planen' },
  { id: 'stills', label: 'Szenenbilder' },
]

type Props = {
  dialogId: string
  board: FilmStoryboard
  styleId: StoryArtStyleId
  disabled?: boolean
  onApplied: (dialog: Dialog, board: FilmStoryboard) => void
  initialMode?: KonfigWorkbenchMode
  jumpPerson?: string
  jumpPlace?: string
  jumpPanelId?: string
}

export function FilmKonfigWorkbench({
  dialogId,
  board,
  styleId,
  disabled,
  onApplied,
  initialMode = 'figures',
  jumpPerson,
  jumpPlace,
  jumpPanelId,
}: Props) {
  const [mode, setMode] = useState<KonfigWorkbenchMode>(initialMode)
  const [selectedPerson, setSelectedPerson] = useState('')
  const [selectedPlace, setSelectedPlace] = useState('')
  const [selectedSceneId, setSelectedSceneId] = useState(board.scenes[0]?.id ?? '')
  const [selectedPanelId, setSelectedPanelId] = useState('')
  const [chatDraft, setChatDraft] = useState('')
  const [paintDraft, setPaintDraft] = useState('')
  const [attachments, setAttachments] = useState<KonfigAttachment[]>([])
  const [busy, setBusy] = useState<'chat' | 'paint' | 'save' | 'adopt' | 'regiebuch' | ''>('')
  const [regiebuchConflict, setRegiebuchConflict] = useState<string[]>([])
  const [adoptRefApproved, setAdoptRefApproved] = useState(false)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [chatWarn, setChatWarn] = useState('')
  const [chatRetryMsg, setChatRetryMsg] = useState('')
  const [catalogAssets, setCatalogAssets] = useState<
    import('../../shared/story-types').StoryLibraryAsset[]
  >([])
  const pasteRef = useRef<HTMLInputElement>(null)

  const continuity = board.continuity

  useEffect(() => {
    void api.story.listLibrary().then(({ assets }) => setCatalogAssets(assets))
  }, [])

  useEffect(() => {
    if (jumpPerson) {
      setMode('figures')
      setSelectedPerson(jumpPerson)
    }
    if (jumpPlace) {
      setMode('rooms')
      setSelectedPlace(jumpPlace)
    }
    if (jumpPanelId) {
      setMode('stills')
      setSelectedPanelId(jumpPanelId)
      const panel = board.panels.find((p) => p.id === jumpPanelId)
      if (panel) setSelectedSceneId(panel.sceneId)
    }
  }, [jumpPerson, jumpPlace, jumpPanelId, board.panels])

  useEffect(() => {
    if (!selectedPerson && continuity?.people[0]) setSelectedPerson(continuity.people[0].name)
    if (!selectedPlace && continuity?.places[0]) setSelectedPlace(continuity.places[0].name)
  }, [continuity, selectedPerson, selectedPlace])

  const targetKey = useMemo(() => {
    if (mode === 'figures' && selectedPerson) return konfigKeyPerson(selectedPerson)
    if (mode === 'rooms' && selectedPlace) return konfigKeyPlace(selectedPlace)
    if (mode === 'stills' && selectedPanelId) return konfigKeyPanel(selectedPanelId)
    return ''
  }, [mode, selectedPerson, selectedPlace, selectedPanelId])

  const bundle: KonfigPromptBundle | undefined = targetKey ? board.konfig?.bundles[targetKey] : undefined

  useEffect(() => {
    setPaintDraft(bundle?.paintEn ?? defaultPaintEn(mode, board, selectedPerson, selectedPlace, selectedPanelId))
    setAttachments(bundle?.attachments ?? [])
  }, [bundle?.key, bundle?.updatedAt, mode, selectedPerson, selectedPlace, selectedPanelId])

  const scenePanels = useMemo(
    () =>
      board.panels
        .filter((p) => p.sceneId === selectedSceneId)
        .sort((a, b) => a.panelIndex - b.panelIndex),
    [board.panels, selectedSceneId],
  )

  useEffect(() => {
    if (!selectedPanelId && scenePanels[0]) setSelectedPanelId(scenePanels[0].id)
  }, [scenePanels, selectedPanelId])

  const locked = disabled || busy !== ''

  const sendChat = async (overrideMsg?: string) => {
    const msg = (overrideMsg ?? chatDraft).trim()
    if (!msg) return
    const target =
      mode === 'figures' ? selectedPerson : mode === 'rooms' ? selectedPlace : selectedPanelId
    if (!target) return
    setBusy('chat')
    setError('')
    setChatWarn('')
    setStatus('Die Regie antwortet …')
    try {
      const result = await api.ai.filmKonfigChat(dialogId, mode, target, msg, attachments)
      onApplied(result.dialog, result.board)
      setChatDraft('')
      setPaintDraft(result.bundle.paintEn)
      setAttachments(result.bundle.attachments)
      if (result.chatNeedsRetry) {
        setChatRetryMsg(msg)
        setChatWarn(result.chatWarnDe ?? KONFIG_CHAT_RETRY_DE)
        setStatus('Der Chat steht — bitte noch einmal senden.')
      } else {
        setChatRetryMsg('')
        setStatus('Die Regie hat den Prompt aktualisiert.')
      }
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Chat fehlgeschlagen.'
      if (/JSON der KI war ungültig/i.test(text)) {
        setChatRetryMsg(msg)
        setChatWarn(KONFIG_CHAT_RETRY_DE)
        setError('')
        setStatus('')
      } else {
        setError(text)
        setStatus('')
      }
    } finally {
      setBusy('')
    }
  }

  const clearMalerFromChat = async () => {
    if (!targetKey || !bundle?.lastResultUrl) return
    setBusy('save')
    setError('')
    try {
      const next: KonfigPromptBundle = {
        ...bundle,
        lastResultUrl: undefined,
        updatedAt: new Date().toISOString(),
      }
      const result = await api.ai.filmKonfigBundle(dialogId, next)
      onApplied(result.dialog, result.board)
      setChatWarn('')
      setChatRetryMsg('')
      setStatus('Das Malerbild wird beim nächsten Chat nicht mehr mitgeschickt.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Konnte nicht speichern.')
    } finally {
      setBusy('')
    }
  }

  const savePrompt = async () => {
    if (!targetKey || !bundle) return
    setBusy('save')
    setError('')
    try {
      const next: KonfigPromptBundle = {
        ...bundle,
        paintEn: paintDraft.trim(),
        attachments,
        updatedAt: new Date().toISOString(),
      }
      const result = await api.ai.filmKonfigBundle(dialogId, next)
      onApplied(result.dialog, result.board)
      setStatus('Prompt gespeichert.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.')
    } finally {
      setBusy('')
    }
  }

  const applyLookDe = async (force = false) => {
    if (!targetKey) return
    setBusy('regiebuch')
    setError('')
    setRegiebuchConflict([])
    setStatus('Regiebuch wird angepasst …')
    try {
      const result = await api.ai.filmKonfigRegiebuchLookDe(dialogId, targetKey, force)
      if (!force && result.conflicts?.length) {
        setRegiebuchConflict(result.conflicts)
        setStatus(result.noteDe)
        return
      }
      onApplied(result.dialog, result.board)
      setRegiebuchConflict([])
      setStatus(result.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Regiebuch konnte nicht gespeichert werden.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const adoptImage = async () => {
    if (!targetKey) return
    setBusy('adopt')
    setError('')
    setStatus('Bild wird übernommen …')
    try {
      const result = await api.ai.filmKonfigAdopt(
        dialogId,
        targetKey,
        mode === 'stills' ? adoptRefApproved : undefined,
      )
      onApplied(result.dialog, result.board)
      setStatus(result.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Übernehmen fehlgeschlagen.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const sendPaint = async () => {
    if (!targetKey) return
    if (!paintDraft.trim()) {
      setError('Der Prompt an den Maler ist noch leer.')
      return
    }
    setBusy('paint')
    setError('')
    setStatus('Der Maler läuft … (kann einige Minuten brauchen)')
    try {
      const base = bundle ?? {
        key: targetKey,
        kind: mode === 'figures' ? 'person' : mode === 'rooms' ? 'place' : 'panel',
        target:
          mode === 'figures' ? selectedPerson : mode === 'rooms' ? selectedPlace : selectedPanelId,
        chat: [],
        paintEn: paintDraft,
        attachments,
        attachmentsSummaryDe: attachmentSummaryDe(attachments),
        updatedAt: new Date().toISOString(),
      }
      const saved = await api.ai.filmKonfigBundle(dialogId, {
        ...base,
        paintEn: paintDraft.trim(),
        attachments,
      })
      onApplied(saved.dialog, saved.board)
      const painted = await api.ai.filmKonfigPaint(dialogId, targetKey, styleId)
      onApplied(painted.dialog, painted.board)
      setStatus(painted.noteDe)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Malen fehlgeschlagen.')
      setStatus('')
    } finally {
      setBusy('')
    }
  }

  const addCatalogAsset = (asset: import('../../shared/story-types').StoryLibraryAsset) => {
    if (!asset.imageUrl) return
    setAttachments((prev) => [
      ...prev,
      {
        id: `catalog-${asset.id}`,
        labelDe: asset.name,
        url: asset.imageUrl as string,
        source: 'catalog',
        assetId: asset.id,
      },
    ])
  }

  const onPasteFile = useCallback(
    async (file: File) => {
      const reader = new FileReader()
      const dataUrl = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden.'))
        reader.readAsDataURL(file)
      })
      const { attachment } = await api.ai.filmKonfigAttach(dialogId, dataUrl, file.name)
      setAttachments((prev) => [...prev, attachment])
    },
    [dialogId],
  )

  const panel = board.panels.find((p) => p.id === selectedPanelId)
  const resultUrl =
    bundle?.lastResultUrl ??
    (mode === 'figures' && selectedPerson
      ? portraitFor(continuity?.portraitStamps, selectedPerson)?.url
      : mode === 'rooms' && selectedPlace
        ? roomPlateFor(continuity?.plates, selectedPlace)?.url
        : panel?.stillUrl)
  const malerContextLabel =
    bundle?.lastResultUrl?.startsWith('http')
      ? 'Letztes Bild vom Maler — die Regie sieht es beim nächsten Chat.'
      : ''
  const discussPaintStarter =
    mode === 'rooms'
      ? 'Schau dir das letzte Raumbild an: stimmen Wände, Möbel und Perspektive? Das Puppenhaus von oben war falsch — ich will Augenhöhe im Raum.'
      : mode === 'figures'
        ? 'Schau dir das letzte Stammbild an: stimmt Gesicht, Haare und Kleidung?'
        : 'Schau dir das letzte Szenenbild an: passt es zum Satz und zur Kamera?'
  const adoptLabel =
    mode === 'stills' ? 'Bild übernehmen' : 'Bild als Referenz übernehmen'
  const adoptHint = bundle?.approvedAt
    ? 'Dieses Bild gilt schon als Referenz — du musst nicht noch einmal senden.'
    : resultUrl
      ? 'Passt dir dieses Bild? Dann übernehmen — der Maler läuft nicht noch einmal.'
      : ''

  return (
    <section className="film-konfig" aria-label="Konfig Regieseite">
      <div className="film-konfig-modes" role="tablist">
        {MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            className={`film-konfig-mode${mode === item.id ? ' is-active' : ''}`}
            disabled={locked}
            onClick={() => setMode(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error ? (
        <p className="alert alert-error" role="alert">
          {error}
        </p>
      ) : null}
      {status ? (
        <p className="alert alert-info" role="status">
          {status}
        </p>
      ) : null}

      <FilmRegiebuch
        dialogId={dialogId}
        board={board}
        styleId={styleId}
        disabled={locked}
        onApplied={onApplied}
      />

      <div className="film-konfig-layout">
        <aside className="film-konfig-sidebar">
          {mode === 'figures' ? (
            <>
              <h2 className="film-konfig-side-title">Figuren</h2>
              <ul className="film-konfig-list">
                {(continuity?.people ?? []).map((person) => (
                  <li key={person.name}>
                    <button
                      type="button"
                      className={`film-konfig-pick${selectedPerson === person.name ? ' is-active' : ''}`}
                      disabled={locked}
                      onClick={() => setSelectedPerson(person.name)}
                    >
                      {person.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {mode === 'rooms' ? (
            <>
              <h2 className="film-konfig-side-title">Räume</h2>
              <ul className="film-konfig-list">
                {(continuity?.places ?? []).map((place) => (
                  <li key={place.name}>
                    <button
                      type="button"
                      className={`film-konfig-pick${selectedPlace === place.name ? ' is-active' : ''}`}
                      disabled={locked}
                      onClick={() => setSelectedPlace(place.name)}
                    >
                      {place.name}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          {mode === 'stills' ? (
            <>
              <h2 className="film-konfig-side-title">Szenenbilder</h2>
              <label className="film-konfig-field">
                <span className="muted">Szene</span>
                <select
                  className="input"
                  value={selectedSceneId}
                  disabled={locked}
                  onChange={(e) => {
                    setSelectedSceneId(e.target.value)
                    setSelectedPanelId('')
                  }}
                >
                  {board.scenes.map((scene) => (
                    <option key={scene.id} value={scene.id}>
                      {scene.title}
                    </option>
                  ))}
                </select>
              </label>
              <ul className="film-konfig-list">
                {scenePanels.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className={`film-konfig-pick${selectedPanelId === p.id ? ' is-active' : ''}`}
                      disabled={locked}
                      onClick={() => setSelectedPanelId(p.id)}
                    >
                      Bild {stillPackNumber(board, p)} — {p.caption.slice(0, 42)}
                      {p.caption.length > 42 ? '…' : ''}
                    </button>
                  </li>
                ))}
              </ul>
              {panel ? (
                <p className="film-konfig-jump">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const name = panel.closeupSpeaker || panel.placements[0]?.name
                      if (name) {
                        setMode('figures')
                        setSelectedPerson(name)
                      }
                    }}
                  >
                    Zurück zu Figur {panel.closeupSpeaker || panel.placements[0]?.name || '…'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setMode('rooms')
                      setSelectedPlace(panel.settingHint || continuity?.places[0]?.name || '')
                    }}
                  >
                    Raum {panel.settingHint || continuity?.places[0]?.name || '…'} planen
                  </button>
                </p>
              ) : null}
            </>
          ) : null}
        </aside>

        <div className="film-konfig-work">
          <div className="film-konfig-chat-col">
            <h2 className="film-konfig-col-title">Chat mit der Regie</h2>
            {malerContextLabel ? (
              <div className="film-konfig-painter-ctx" role="status">
                <p>{malerContextLabel}</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={locked}
                  onClick={() => void clearMalerFromChat()}
                >
                  Malerbild aus dem Chat nehmen
                </button>
              </div>
            ) : null}
            {chatWarn ? (
              <p className="alert alert-warn" role="alert">
                {chatWarn}{' '}
                {chatRetryMsg ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={locked}
                    onClick={() => void sendChat(chatRetryMsg)}
                  >
                    {busy === 'chat' ? '…' : 'Nochmal senden'}
                  </button>
                ) : null}
              </p>
            ) : null}
            <div className="film-konfig-thread" aria-live="polite">
              {(bundle?.chat ?? []).length === 0 ? (
                <p className="muted">Schreib, wie die Figur, der Raum oder das Bild aussehen soll.</p>
              ) : (
                bundle?.chat.map((turn, index) => (
                  <div
                    key={`${turn.at}-${index}`}
                    className={`film-konfig-msg film-konfig-msg--${turn.role}`}
                  >
                    <span className="film-konfig-msg-who">
                      {turn.role === 'user' ? 'Du' : 'Regie'}
                    </span>
                    <p>{turn.text}</p>
                  </div>
                ))
              )}
            </div>
            <label className="film-konfig-field">
              <span className="muted">Deine Nachricht</span>
              <textarea
                className="input"
                rows={3}
                value={chatDraft}
                disabled={locked}
                onChange={(e) => setChatDraft(e.target.value)}
                placeholder="z.B. Lena trägt ein rotes Kleid und eine Brille …"
              />
            </label>
            {mode === 'rooms' && bundle?.lookDePending ? (
              <div className="film-konfig-regiebuch-pending">
                <p className="muted">
                  <strong>Vorschlag fürs Regiebuch:</strong> {bundle.lookDePending}
                </p>
                {bundle.lookDeConflictDe ? (
                  <p className="alert alert-warn" role="alert">
                    {bundle.lookDeConflictDe}
                  </p>
                ) : null}
                {regiebuchConflict.length ? (
                  <p className="alert alert-warn" role="alert">
                    {regiebuchConflict.join(' ')}{' '}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={locked}
                      onClick={() => void applyLookDe(true)}
                    >
                      Trotzdem ins Regiebuch
                    </button>
                  </p>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={locked}
                  onClick={() => void applyLookDe(false)}
                >
                  {busy === 'regiebuch' ? '…' : 'Ins Regiebuch übernehmen'}
                </button>
              </div>
            ) : null}
            <div className="film-konfig-chat-actions">
              {bundle?.lastResultUrl?.startsWith('http') ? (
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={locked}
                  onClick={() => setChatDraft(discussPaintStarter)}
                >
                  Weiter mit diesem Bild besprechen
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-secondary"
                disabled={locked || !chatDraft.trim()}
                onClick={() => void sendChat()}
              >
                {busy === 'chat' ? '…' : 'An Regie senden'}
              </button>
            </div>

            <details className="film-konfig-attach">
              <summary>Anhänge (Katalog oder Foto)</summary>
              <p className="muted">
                Aus dem{' '}
                <Link to={`/library?dialog=${dialogId}`}>Katalog</Link> oder Foto einfügen. Die Regie
                sagt im Chat, wofür jedes Bild gilt.
              </p>
              <div className="film-konfig-attach-list">
                {attachments.map((a, i) => (
                  <figure key={a.id} className="film-konfig-attach-item">
                    <img src={a.url} alt="" />
                    <figcaption>
                      Bild {i + 1}: {a.labelDe}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                      >
                        Entfernen
                      </button>
                    </figcaption>
                  </figure>
                ))}
              </div>
              <div className="film-konfig-catalog-pick">
                {catalogAssets
                  .filter((a) => a.imageUrl && (a.type === 'character' || a.type === 'environment'))
                  .slice(0, 24)
                  .map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className="film-konfig-catalog-btn"
                      title={asset.name}
                      onClick={() => addCatalogAsset(asset)}
                    >
                      <img src={asset.imageUrl} alt="" />
                      <span>{asset.name}</span>
                    </button>
                  ))}
              </div>
              <input
                ref={pasteRef}
                type="file"
                accept="image/*"
                className="visually-hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void onPasteFile(file).catch(() => setError('Foto konnte nicht hochgeladen werden.'))
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => pasteRef.current?.click()}
              >
                Foto wählen oder einfügen
              </button>
            </details>
          </div>

          <div className="film-konfig-prompt-col">
            <h2 className="film-konfig-col-title">Prompt an den Maler</h2>
            <p className="muted film-konfig-attach-sum">
              {bundle?.attachmentsSummaryDe || attachmentSummaryDe(attachments) || 'Noch keine Anhänge.'}
            </p>
            <textarea
              className="input film-konfig-paint"
              rows={14}
              value={paintDraft}
              disabled={locked}
              onChange={(e) => setPaintDraft(e.target.value)}
              spellCheck={false}
            />
            <div className="film-konfig-prompt-actions">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={locked}
                onClick={() => void savePrompt()}
              >
                {busy === 'save' ? '…' : 'Prompt speichern'}
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={locked || !paintDraft.trim()}
                onClick={() => void sendPaint()}
              >
                {busy === 'paint' ? 'Maler läuft …' : 'Senden — jetzt malen'}
              </button>
            </div>
            {resultUrl ? (
              <figure className="film-konfig-result">
                <img src={resultUrl} alt="Vorschau des Bildes" />
                <figcaption className="muted">
                  {bundle?.approvedAt ? 'Übernommene Referenz' : 'Vorschau — bestehendes oder letztes gemaltes Bild'}
                </figcaption>
                {adoptHint ? <p className="muted film-konfig-adopt-hint">{adoptHint}</p> : null}
                {mode === 'stills' ? (
                  <label className="film-konfig-field film-konfig-adopt-opt">
                    <input
                      type="checkbox"
                      checked={adoptRefApproved}
                      disabled={locked}
                      onChange={(e) => setAdoptRefApproved(e.target.checked)}
                    />
                    <span>{REF_APPROVE_LABEL_DE}</span>
                  </label>
                ) : null}
                <div className="film-konfig-prompt-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={locked || Boolean(bundle?.approvedAt)}
                    onClick={() => void adoptImage()}
                  >
                    {busy === 'adopt' ? '…' : adoptLabel}
                  </button>
                </div>
              </figure>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  )
}

function attachmentSummaryDe(attachments: KonfigAttachment[]): string {
  if (!attachments.length) return ''
  return attachments.map((a, i) => `Bild ${i + 1}: ${a.labelDe}`).join(' · ')
}

function defaultPaintEn(
  mode: KonfigWorkbenchMode,
  board: FilmStoryboard,
  person: string,
  place: string,
  panelId: string,
): string {
  const c = board.continuity
  if (mode === 'figures' && person) {
    return c?.people.find((p) => p.name === person)?.lookEn ?? ''
  }
  if (mode === 'rooms' && place) {
    const look = c?.places.find((p) => p.name === place)?.lookEn ?? ''
    return look ? ensureRoomPlatePaintEn(look) : ''
  }
  if (mode === 'stills' && panelId) {
    const panel = board.panels.find((p) => p.id === panelId)
    return panel?.regiePlan?.paintEn ?? panel?.imageCue ?? panel?.caption ?? ''
  }
  return ''
}