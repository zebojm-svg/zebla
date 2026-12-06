import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { uniqueNames } from '../../shared/film-stage-beautify'
import { roomPlateFor, stagePlacesFromPanels } from '../../shared/film-stage-rooms'
import { sameFigureName } from '../../shared/film-figure-sheet'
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

export function FilmStageSetup({ dialog, board, disabled, onDialog, onBoard }: Props) {
  const [sentence, setSentence] = useState(dialog.stageStyleSentence ?? '')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const places = stagePlacesFromPanels(board.panels)
  const figures = uniqueNames([
    ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
    ...board.panels.flatMap((panel) => panel.placements.map((pl) => pl.name)),
  ]).filter((name) => !isStageSpeaker(name) && !isNarratorName(name))

  useEffect(() => {
    setSentence(dialog.stageStyleSentence ?? '')
  }, [dialog.id, dialog.stageStyleSentence])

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

  const drawPlace = (placeKey: string) => {
    setBusy(placeKey)
    setError('')
    void api.ai
      .filmStageRoom(dialog.id, placeKey)
      .then(({ dialog: saved, board: next }) => onBoard(saved, next))
      .catch((err) => setError(err instanceof Error ? err.message : 'Der Ort konnte nicht gezeichnet werden.'))
      .finally(() => setBusy(''))
  }

  const drawFigure = (name: string) => {
    setBusy(`figur:${name}`)
    setError('')
    void api.ai
      .filmStageFigure(dialog.id, name)
      .then(({ dialog: saved, board: next }) => onBoard(saved, next))
      .catch((err) => setError(err instanceof Error ? err.message : 'Der Figurenbogen konnte nicht gezeichnet werden.'))
      .finally(() => setBusy(''))
  }

  return (
    <section className="film-stage-setup">
      <h2>Stil und Orte</h2>
      <p className="muted">
        Ein Satz und ein Beispielbild gelten für die ganze Geschichte. Jeder Ort wird einmal leer gezeichnet,
        ohne Hauptfiguren. Das ist der Hintergrund der Bühne.
      </p>
      <label className="film-stage-style-label">
        Stilsatz
        <textarea
          value={sentence}
          disabled={disabled || busy !== ''}
          placeholder="Zum Beispiel: Aquarell mit Tusche, weiche Farben, klare Umrisse"
          onChange={(event) => setSentence(event.target.value)}
          onBlur={() => saveSentence()}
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
          <img src={dialog.stageStyleImageUrl} alt="Beispiel für den Stil" />
        ) : null}
      </div>
      {error ? <p className="alert alert-error">{error}</p> : null}
      <div className="film-stage-rooms">
        {places.map((place) => {
          const plate = roomPlateFor(dialog.stageRooms, place.key)
          const drawing = busy === place.key
          return (
            <div key={place.key} className="film-stage-room">
              {plate ? <img src={plate.imageUrl} alt="" /> : <div className="film-stage-room-empty">Noch leer</div>}
              <div>
                <strong>{place.label}</strong>
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || busy !== ''}
                    onClick={() => drawPlace(place.key)}
                  >
                    {drawing ? 'Zeichne …' : plate ? 'Ort nochmals zeichnen' : 'Ort leer zeichnen'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
      <h2>Figuren</h2>
      <p className="muted">
        Jede Figur einmal, in mehreren Posen auf einem Blatt, vor grauem Grund. Zebla schneidet sie aus
        und legt sie ins Regal. Stehen und Sitzen kommen auf die Bühne. Das schöne Bild malt erst «Verschönern».
      </p>
      <div className="film-stage-rooms">
        {figures.map((name) => {
          const sheet = (dialog.stageFigures ?? []).find((item) => sameFigureName(item.name, name))
          const drawing = busy === `figur:${name}`
          return (
            <div key={name} className="film-stage-room">
              {sheet ? <img src={sheet.sheetUrl} alt="" /> : <div className="film-stage-room-empty">Noch kein Bogen</div>}
              <div>
                <strong>{name}</strong>
                {sheet?.poses.length ? (
                  <div className="film-figure-poses">
                    {sheet.poses.map((pose) => (
                      <img key={pose.id} src={pose.imageUrl} alt={pose.label} title={pose.label} />
                    ))}
                  </div>
                ) : null}
                <div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={disabled || busy !== ''}
                    onClick={() => drawFigure(name)}
                  >
                    {drawing ? 'Zeichne …' : sheet ? 'Figurenbogen nochmals' : 'Figurenbogen zeichnen'}
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
