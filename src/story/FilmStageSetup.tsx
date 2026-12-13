import { useEffect, useRef, useState } from 'react'
import { SmallImg } from './SmallImg'
import { api } from '../api/client'
import { useI18n } from '../i18n/I18nContext'
import { uniqueNames } from '../../shared/film-stage-beautify'
import { newPlaceKey, stageCatalog, type StagePlaceRef } from '../../shared/film-stage-places'
import { stageRoomFor } from '../../shared/film-stage-rooms'
import {
  basePoseLines,
  normalizePoseLines,
  poseImageIsWholeSheet,
  sameFigureName,
  SHEET_CUT_REMOVED_DE,
  type StagePoseLine,
} from '../../shared/film-figure-sheet'
import { appearanceText } from '../../shared/film-figure-look'
import { eveningAnchor } from '../../shared/film-evening'
import type { Dialog } from '../types'
import { isNarratorName, isStageSpeaker } from '../../shared/types'
import type { FilmStoryboard } from '../../shared/film-storyboard'

type Props = {
  dialog: Dialog
  board: FilmStoryboard
  disabled?: boolean
  onDialog: (dialog: Dialog) => void
  onBoard: (dialog: Dialog, board: FilmStoryboard) => void
}

function readStyleFile(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const max = 1280
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) {
        URL.revokeObjectURL(url)
        reject(new Error('Bild konnte nicht gelesen werden.'))
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', 0.85))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Bild konnte nicht gelesen werden.'))
    }
    img.src = url
  })
}

function imageSize(url: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img.naturalWidth > 0 ? { w: img.naturalWidth, h: img.naturalHeight } : null)
    img.onerror = () => resolve(null)
    img.src = url
  })
}

export function FilmStageSetup({ dialog, board, disabled, onDialog, onBoard }: Props) {
  const { t } = useI18n()
  const [sentence, setSentence] = useState(dialog.stageStyleSentence ?? '')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState<{ url: string; title: string } | null>(null)
  const [poseDrafts, setPoseDrafts] = useState<Record<string, StagePoseLine[]>>({})
  const [lookDrafts, setLookDrafts] = useState<Record<string, string>>({})
  const [extraPose, setExtraPose] = useState<Record<string, string>>({})
  const [placeNames, setPlaceNames] = useState<Record<string, string>>({})
  const [addedPlace, setAddedPlace] = useState('')
  const [proposal, setProposal] = useState<Array<{ name: string; sectionIds: string[] }> | null>(null)
  const checkedSheets = useRef('')
  const figureQueue = useRef<string[]>([])
  const figureNow = useRef('')
  const [figureWait, setFigureWait] = useState<string[]>([])
  const onBoardRef = useRef(onBoard)
  onBoardRef.current = onBoard
  const places = stageCatalog(dialog)
  const sectionTitle = (id: string) => dialog.sections.find((section) => section.id === id)?.title || id
  const figures = uniqueNames([
    ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
    ...board.panels.flatMap((panel) => panel.placements.map((pl) => pl.name)),
  ]).filter((name) => !isStageSpeaker(name) && !isNarratorName(name))

  useEffect(() => {
    setSentence(dialog.stageStyleSentence ?? '')
  }, [dialog.id, dialog.stageStyleSentence])

  useEffect(() => {
    const sheets = dialog.stageFigures ?? []
    const signature = sheets
      .map((sheet) => `${sheet.name}:${sheet.sheetUrl}:${sheet.poses.map((pose) => pose.id + pose.imageUrl).join(',')}`)
      .join('|')
    if (!signature || checkedSheets.current === signature) return
    let cancelled = false
    void (async () => {
      const drops: Array<{ name: string; poseIds: string[] }> = []
      for (const sheet of sheets) {
        const sheetUrl = sheet.sheetUrl?.trim()
        if (!sheetUrl) continue
        const sheetSize = await imageSize(sheetUrl)
        if (!sheetSize || cancelled) return
        const poseIds: string[] = []
        for (const pose of sheet.poses) {
          const poseUrl = pose.imageUrl?.trim()
          if (!poseUrl || poseUrl === sheetUrl) {
            poseIds.push(pose.id)
            continue
          }
          const poseSize = await imageSize(poseUrl)
          if (
            poseSize &&
            poseImageIsWholeSheet(poseSize.w, poseSize.h, sheetSize.w, sheetSize.h)
          ) {
            poseIds.push(pose.id)
          }
        }
        if (poseIds.length) drops.push({ name: sheet.name, poseIds })
      }
      if (cancelled) return
      if (!drops.length) {
        checkedSheets.current = signature
        return
      }
      try {
        const result = await api.ai.filmStageFigureDrop(dialog.id, drops)
        if (cancelled) return
        checkedSheets.current = signature
        onBoardRef.current(result.dialog, result.board)
        setError(SHEET_CUT_REMOVED_DE)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Die ungültigen Ausschnitte konnten nicht entfernt werden.')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [dialog.id, dialog.stageFigures])

  useEffect(() => {
    setPoseDrafts((prev) => {
      const next = { ...prev }
      let changed = false
      for (const name of Object.keys(next)) {
        const saved = (dialog.stageFigurePoses ?? []).find((item) => sameFigureName(item.name, name))
        const server = saved?.poses ?? basePoseLines()
        if (JSON.stringify(server) === JSON.stringify(next[name])) {
          delete next[name]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [dialog.stageFigurePoses])

  useEffect(() => {
    if (!zoom) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setZoom(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom])

  const saveSentence = () => {
    const next = sentence.trim()
    if (next === (dialog.stageStyleSentence ?? '').trim()) return
    setBusy('satz')
    setError('')
    void api.ai
      .filmStageStyle(dialog.id, { sentence: next })
      .then(({ dialog: saved }) => onDialog(saved))
      .catch((err) => setError(err instanceof Error ? err.message : 'Stil konnte nicht gespeichert werden.'))
      .finally(() => setBusy(''))
  }

  const onFile = (file: File | undefined) => {
    if (!file) return
    setBusy('bild')
    setError('')
    void readStyleFile(file)
      .then((imageBase64) => api.ai.filmStageStyle(dialog.id, { imageBase64 }))
      .then(({ dialog: saved }) => onDialog(saved))
      .catch((err) => setError(err instanceof Error ? err.message : 'Beispielbild konnte nicht gespeichert werden.'))
      .finally(() => setBusy(''))
  }

  const clearStamm = (placeKey: string) => {
    setBusy(`stamm:${placeKey}`)
    setError('')
    void api.ai
      .filmStageStammClear(dialog.id, placeKey)
      .then(({ dialog: saved }) => onDialog(saved))
      .catch((err) => setError(err instanceof Error ? err.message : 'Das Stammbild konnte nicht entfernt werden.'))
      .finally(() => setBusy(''))
  }

  const drawPlace = (placeKey: string) => {
    setBusy(placeKey)
    setError('')
    void api.ai
      .filmStageRoom(dialog.id, placeKey)
      .then(({ dialog: saved, board: next }) => onBoard(saved, next))
      .catch((err) => setError(err instanceof Error ? err.message : 'Der Ort konnte nicht gezeichnet werden.'))
      .finally(() => setBusy(''))
  }

  const linesFor = (name: string): StagePoseLine[] => {
    if (poseDrafts[name]) return poseDrafts[name]
    const saved = (dialog.stageFigurePoses ?? []).find((item) => sameFigureName(item.name, name))
    return saved?.poses?.length ? saved.poses : basePoseLines()
  }

  const lookFor = (name: string): string => {
    if (lookDrafts[name] !== undefined) return lookDrafts[name]
    return appearanceText(dialog, name)
  }

  const saveLook = (name: string, appearance: string) => {
    setLookDrafts((prev) => ({ ...prev, [name]: appearance }))
    void api.ai
      .filmStageLookSave(dialog.id, name, appearance)
      .then(({ dialog: saved }) => {
        setLookDrafts((prev) => {
          const next = { ...prev }
          delete next[name]
          return next
        })
        onDialog(saved)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Das Aussehen konnte nicht gespeichert werden.'))
  }

  const saveLines = (name: string, poses: StagePoseLine[]) => {
    const next = normalizePoseLines(poses)
    setPoseDrafts((prev) => ({ ...prev, [name]: next }))
    void api.ai
      .filmStagePosesSave(dialog.id, name, next)
      .then(({ dialog: saved }) => onDialog(saved))
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Posen konnten nicht gespeichert werden.'))
  }

  const suggestPoses = (name: string) => {
    setBusy(`posen:${name}`)
    setError('')
    void api.ai
      .filmStagePoses(dialog.id, name)
      .then(({ dialog: saved }) => {
        setPoseDrafts((prev) => {
          const next = { ...prev }
          delete next[name]
          return next
        })
        onDialog(saved)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Posen konnten nicht gelesen werden.'))
      .finally(() => setBusy(''))
  }

  const drawFigureRef = useRef<(name: string) => Promise<void>>(async () => {})
  drawFigureRef.current = async (name: string) => {
    setBusy(`figur:${name}`)
    setError('')
    const { dialog: saved, board: next } = await api.ai
      .filmStageLookSave(dialog.id, name, lookFor(name))
      .then(() => api.ai.filmStageFigure(dialog.id, name, linesFor(name)))
    onBoard(saved, next)
  }

  const pumpFigures = () => {
    if (figureNow.current) return
    const next = figureQueue.current.shift()
    setFigureWait([...figureQueue.current])
    if (!next) {
      setBusy('')
      return
    }
    figureNow.current = next
    setBusy(`figur:${next}`)
    void drawFigureRef
      .current(next)
      .catch((err) => setError(err instanceof Error ? err.message : 'Der Figurenbogen konnte nicht gezeichnet werden.'))
      .finally(() => {
        figureNow.current = ''
        pumpFigures()
      })
  }

  const enqueueFigure = (name: string) => {
    if (disabled) return
    if (figureNow.current === name || figureQueue.current.includes(name)) return
    figureQueue.current.push(name)
    setFigureWait([...figureQueue.current])
    pumpFigures()
  }

  const addOnePose = (name: string) => {
    const text = (extraPose[name] ?? '').trim()
    if (!text) return
    setBusy(`eine:${name}`)
    setError('')
    void api.ai
      .filmStageLookSave(dialog.id, name, lookFor(name))
      .then(() => api.ai.filmStageFigurePose(dialog.id, name, text))
      .then(({ dialog: saved, board: next }) => {
        setExtraPose((prev) => ({ ...prev, [name]: '' }))
        onBoard(saved, next)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Pose konnte nicht gezeichnet werden.'))
      .finally(() => setBusy(''))
  }

  const savePlaces = (next: StagePlaceRef[], merge?: { from: string; into: string }) => {
    setBusy(merge ? 'ort-legen' : 'ort-liste')
    setError('')
    void api.ai
      .filmStagePlacesSave(dialog.id, next, merge)
      .then(({ dialog: saved, board: nextBoard }) => {
        setPlaceNames({})
        onBoard(saved, nextBoard)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Orte konnten nicht gespeichert werden.'))
      .finally(() => setBusy(''))
  }

  const renamePlace = (place: StagePlaceRef) => {
    const label = (placeNames[place.key] ?? place.label).trim()
    if (!label || label === place.label) return
    savePlaces(places.map((item) => (item.key === place.key ? { ...item, label } : item)))
  }

  const mergePlace = (from: string, into: string) => {
    if (!into || into === from) return
    savePlaces(
      places.filter((item) => item.key !== from),
      { from, into },
    )
  }

  const addPlace = () => {
    const label = addedPlace.trim()
    if (!label) return
    const key = newPlaceKey(label, places.map((item) => item.key))
    setAddedPlace('')
    savePlaces([...places, { key, label }])
  }

  const askPlaces = () => {
    setBusy('orte')
    setError('')
    void api.ai
      .filmStagePlacesSuggest(dialog.id)
      .then(({ proposal: next }) => setProposal(next))
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Orte konnten nicht gelesen werden.'))
      .finally(() => setBusy(''))
  }

  const takeProposal = () => {
    if (!proposal?.length) return
    setBusy('orte-an')
    setError('')
    void api.ai
      .filmStagePlacesApply(dialog.id, proposal)
      .then(({ dialog: saved, board: nextBoard }) => {
        setProposal(null)
        setPlaceNames({})
        onBoard(saved, nextBoard)
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Orte konnten nicht übernommen werden.'))
      .finally(() => setBusy(''))
  }

  const suggestAll = () => {
    setBusy('vorschlag')
    setError('')
    void api.ai
      .filmStageSuggest(dialog.id)
      .then(({ dialog: next, board: nextBoard }) => onBoard(next, nextBoard))
      .catch((err) => setError(err instanceof Error ? err.message : 'Der Vorschlag konnte nicht gesetzt werden.'))
      .finally(() => setBusy(''))
  }

  const recutFigure = (name: string) => {
    setBusy(`schnitt:${name}`)
    setError('')
    void api.ai
      .filmStageFigureCut(dialog.id, name)
      .then(({ dialog: saved, board: next }) => onBoard(saved, next))
      .catch((err) => setError(err instanceof Error ? err.message : 'Die Ausschnitte konnten nicht neu geschnitten werden.'))
      .finally(() => setBusy(''))
  }

  return (
    <section className="film-stage-setup">
      <h2>{t('board.stylePlaces')}</h2>
      <p className="muted">
        Ein Satz und ein Beispielbild gelten für die ganze Geschichte. Die Orte kommen aus der Geschichte.
        Jeder Ort wird einmal leer gezeichnet, drinnen oder draussen, ohne Personen. Das ist der Hintergrund
        der Bühne. Das erste übernommene schöne Bild eines Orts ist das Stammbild.
      </p>
      <label className="film-stage-style-label">
        Stilsatz
        <textarea
          value={sentence}
          disabled={disabled || busy !== ''}
          placeholder="Zum Beispiel: Aquarell mit Tusche, weiche Farben, klare Umrisse"
          onChange={(event) => setSentence(event.target.value)}
          onBlur={() => {
            if (disabled) return
            saveSentence()
          }}
        />
      </label>
      <div className="film-stage-style-file">
        <label className="btn btn-secondary">
          {busy === 'bild' ? 'Speichere …' : 'Beispielbild'}
          <input
            type="file"
            accept="image/*"
            disabled={disabled || busy !== ''}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              onFile(file)
            }}
          />
        </label>
        {dialog.stageStyleImageUrl ? (
          <SmallImg src={dialog.stageStyleImageUrl} alt="Beispiel für den Stil" />
        ) : null}
      </div>
      {error ? <p className="alert alert-error">{error}</p> : null}
      <h2>{t('board.places')}</h2>
      <p className="muted">
        Ein Abschnitt ist ein Ort. Der Name kommt aus dem Titel oder dem Erzählersatz. Du kannst ihn ändern,
        Orte zusammenlegen oder einen neuen dazufügen.
      </p>
      <div className="film-stage-rooms">
        {places.map((place) => (
          <div key={place.key} className="film-place-row">
            <input
              value={placeNames[place.key] ?? place.label}
              disabled={disabled || busy !== ''}
              aria-label={`Ort ${place.label}`}
              onChange={(event) => setPlaceNames((prev) => ({ ...prev, [place.key]: event.target.value }))}
              onBlur={() => renamePlace(place)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
              }}
            />
            {places.length > 1 ? (
              <select
                value=""
                disabled={disabled || busy !== ''}
                aria-label={`${place.label} zusammenlegen`}
                onChange={(event) => {
                  mergePlace(place.key, event.target.value)
                  event.target.value = ''
                }}
              >
                <option value="">zusammenlegen mit …</option>
                {places
                  .filter((item) => item.key !== place.key)
                  .map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.label}
                    </option>
                  ))}
              </select>
            ) : null}
          </div>
        ))}
      </div>
      <div className="film-place-row">
        <input
          value={addedPlace}
          disabled={disabled || busy !== ''}
          placeholder="Neuer Ort"
          aria-label="Neuer Ort"
          onChange={(event) => setAddedPlace(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addPlace()
          }}
        />
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={disabled || busy !== '' || !addedPlace.trim()}
          onClick={addPlace}
        >
          {busy === 'ort-liste' ? 'Speichere …' : 'Ort dazu'}
        </button>
      </div>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled || busy !== ''}
        onClick={askPlaces}
      >
        {busy === 'orte' ? 'Lese die Geschichte …' : 'Orte neu aus der Geschichte vorschlagen'}
      </button>
      {proposal ? (
        <div className="film-place-proposal">
          <p>
            Vorschlag. Die Bilder behalten ihren Ort, bis du übernimmst.
          </p>
          {proposal.map((item, index) => (
            <div key={item.sectionIds.join('-') || String(index)} className="film-place-row">
              <input
                value={item.name}
                disabled={disabled || busy !== ''}
                aria-label={`Vorschlag ${index + 1}`}
                onChange={(event) => {
                  const name = event.target.value
                  setProposal((prev) =>
                    prev?.map((row, rowIndex) => (rowIndex === index ? { ...row, name } : row)) ?? null,
                  )
                }}
              />
              <p className="muted">{item.sectionIds.map((id) => sectionTitle(id)).join(', ')}</p>
              {proposal.length > 1 ? (
                <select
                  value=""
                  disabled={disabled || busy !== ''}
                  aria-label={`${item.name} zusammenlegen`}
                  onChange={(event) => {
                    const into = Number(event.target.value)
                    if (!Number.isInteger(into) || into === index) return
                    setProposal((prev) => {
                      if (!prev) return prev
                      const target = prev[into]
                      const source = prev[index]
                      if (!target || !source) return prev
                      return prev
                        .map((row, rowIndex) =>
                          rowIndex === into
                            ? { ...row, sectionIds: [...row.sectionIds, ...source.sectionIds] }
                            : row,
                        )
                        .filter((_, rowIndex) => rowIndex !== index)
                    })
                  }}
                >
                  <option value="">zusammenlegen mit …</option>
                  {proposal.map((row, rowIndex) =>
                    rowIndex === index ? null : (
                      <option key={row.sectionIds.join('-')} value={rowIndex}>
                        {row.name}
                      </option>
                    ),
                  )}
                </select>
              ) : null}
            </div>
          ))}
          <div className="film-place-row">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={disabled || busy !== ''}
              onClick={takeProposal}
            >
              {busy === 'orte-an' ? 'Übernehme …' : 'Übernehmen'}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              disabled={busy !== ''}
              onClick={() => setProposal(null)}
            >
              Abbrechen
            </button>
          </div>
        </div>
      ) : null}
      <div className="film-stage-rooms">
        {places.map((place) => {
          const room = stageRoomFor(dialog.stageRooms, place.key)
          const plateUrl = room?.imageUrl.trim()
          const stammUrl = room?.stammUrl?.trim()
          const drawing = busy === place.key
          return (
            <div key={place.key} id={eveningAnchor('ort', place.key)} className="film-stage-room">
              {plateUrl ? <SmallImg src={plateUrl} alt="" /> : <div className="film-stage-room-empty">Noch leer</div>}
              {stammUrl ? (
                <div>
                  <button
                    type="button"
                    className="film-figure-zoom"
                    title={`${place.label}, Stammbild gross ansehen`}
                    onClick={() => setZoom({ url: stammUrl, title: `${place.label}, Stammbild` })}
                  >
                    <SmallImg src={stammUrl} alt={`${place.label}, Stammbild`} />
                  </button>
                  <p className="muted">Stammbild</p>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={disabled || busy !== ''}
                    onClick={() => clearStamm(place.key)}
                  >
                    {busy === `stamm:${place.key}` ? 'Entferne …' : 'Stammbild entfernen'}
                  </button>
                </div>
              ) : null}
              <div>
                <strong>{place.label}</strong>
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || busy !== ''}
                    onClick={() => drawPlace(place.key)}
                  >
                    {drawing ? 'Zeichne …' : plateUrl ? 'Ort nochmals zeichnen' : 'Ort leer zeichnen'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <h2>Vorschlag pro Zeile</h2>
      <p className="muted">
        Stellt auf jedes Bild den Ort, wer in der Zeile vorkommt, und Stehen oder Sitzen.
        Ohne KI. Bilder, die du schon gezogen hast, bleiben. Am einzelnen Bild holst du den Vorschlag nochmals.
      </p>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={disabled || busy !== ''}
        onClick={suggestAll}
      >
        {busy === 'vorschlag' ? 'Stelle …' : 'Vorschlag für alle Zeilen'}
      </button>
      <h2>{t('board.figures')}</h2>
      <p className="muted">
        Unter dem Namen steht, wie die Person aussieht. Der Figurenbogen bleibt ganz.
        Beim Verschönern ist er die Vorlage für Gesicht, Haar und Kleidung.
        Auf der Bühne stehen Puppen: steht oder sitzt, in der Farbe der Kleidung.
      </p>
      <div className="film-stage-rooms">
        {figures.map((name) => {
          const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
          const drawing = busy === `figur:${name}`
          const poses = linesFor(name)
          return (
            <div key={name} id={eveningAnchor('figur', name)} className="film-stage-room">
              {sheet ? (
                <button
                  type="button"
                  className="film-figure-zoom"
                  title={`${name}, ganzes Blatt gross ansehen`}
                  onClick={() => setZoom({ url: sheet.sheetUrl, title: `${name}, ganzes Blatt` })}
                >
                  <SmallImg src={sheet.sheetUrl} alt="" />
                </button>
              ) : (
                <div className="film-stage-room-empty">Noch kein Bogen</div>
              )}
              <div>
                <strong>{name}</strong>
                <label className="film-look">
                  Aussehen
                  <textarea
                    value={lookFor(name)}
                    aria-label={`Aussehen von ${name}`}
                    placeholder="Zum Beispiel: kurze schwarze Locken, olivgrüner Pulli"
                    rows={3}
                    disabled={disabled || busy !== ''}
                    onChange={(event) => {
                      const appearance = event.target.value
                      setLookDrafts((prev) => ({ ...prev, [name]: appearance }))
                    }}
                    onBlur={(event) => saveLook(name, event.target.value)}
                  />
                </label>
                {false && (sheet?.poses.length ?? 0) > 0 ? (
                  <div className="film-figure-poses">
                    {(sheet?.poses ?? []).map((pose) => (
                      <button
                        key={pose.id}
                        type="button"
                        className="film-figure-zoom"
                        title={`${pose.text || pose.label} gross ansehen`}
                        onClick={() => setZoom({ url: pose.imageUrl, title: `${name}, ${pose.text || pose.label}` })}
                      >
                        <SmallImg src={pose.imageUrl} alt={pose.text || pose.label} />
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="film-pose-list">
                  {poses.map((pose) => (
                    <input
                      key={pose.id}
                      value={pose.text}
                      readOnly={pose.id === 'steht' || pose.id === 'sitzt'}
                      disabled={disabled || busy !== ''}
                      aria-label={pose.id === 'steht' || pose.id === 'sitzt' ? pose.text : `Pose von ${name}`}
                      onChange={(event) => {
                        const text = event.target.value
                        setPoseDrafts((prev) => ({
                          ...prev,
                          [name]: poses.map((item) => (item.id === pose.id ? { ...item, text } : item)),
                        }))
                      }}
                      onBlur={(event) => {
                        const text = event.target.value
                        saveLines(
                          name,
                          poses.map((item) => (item.id === pose.id ? { ...item, text } : item)),
                        )
                      }}
                    />
                  ))}
                </div>
                <div className="film-figure-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || busy !== ''}
                    onClick={() => suggestPoses(name)}
                  >
                    {busy === `posen:${name}` ? 'Lese …' : 'Posen aus der Geschichte'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || (busy !== '' && !busy.startsWith('figur:'))}
                    onClick={() => enqueueFigure(name)}
                  >
                    {drawing
                      ? 'Zeichne …'
                      : figureWait.includes(name)
                        ? 'Wartet …'
                        : sheet
                          ? 'Figurenbogen nochmals'
                          : 'Figurenbogen zeichnen'}
                  </button>
                  {false && sheet ? (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={disabled || busy !== ''}
                      onClick={() => recutFigure(name)}
                    >
                      {busy === `schnitt:${name}` ? 'Schneide …' : 'Ausschnitte neu schneiden'}
                    </button>
                  ) : null}
                </div>
                {false ? (
                <div className="film-pose-add">
                  <input
                    value={extraPose[name] ?? ''}
                    disabled={disabled || busy !== ''}
                    placeholder="Zum Beispiel: rennt zur Tür"
                    aria-label={`Pose dazu für ${name}`}
                    onChange={(event) => setExtraPose((prev) => ({ ...prev, [name]: event.target.value }))}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') addOnePose(name)
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || busy !== '' || !(extraPose[name] ?? '').trim() || !sheet}
                    onClick={() => addOnePose(name)}
                  >
                    {busy === `eine:${name}` ? 'Zeichne …' : 'Pose dazu'}
                  </button>
                </div>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
      {zoom ? (
        <div className="modal-backdrop" role="presentation" onClick={() => setZoom(null)}>
          <h2 id="film-figure-zoom-title" className="visually-hidden">
            {zoom.title}
          </h2>
          <figure
            className="modal film-konfig-ref-lightbox film-figure-lightbox"
            role="dialog"
            aria-labelledby="film-figure-zoom-title"
            onClick={(event) => event.stopPropagation()}
          >
            <img src={zoom.url} alt={zoom.title} />
            <figcaption className="muted">{zoom.title}</figcaption>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setZoom(null)}>
                Schliessen
              </button>
            </div>
          </figure>
        </div>
      ) : null}
    </section>
  )
}
