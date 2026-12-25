import { viewShotsOf } from './film-blickwinkel'
import type { RegieFixStep, RegieFixTarget } from './film-regie-fix'
import type { SpeechDelivery } from './speech-delivery'
import { watchBase, watchPicture, watchPictureOnLine, type SceneDialog } from './film-stage-scene'
import { panelHasStagePicture } from './film-still-arrange'
import { dialogLinesOnPanel, type FilmStoryboard } from './film-storyboard'
import { PRICE_RAPPEN } from './price-table'
import type { DialogLine } from './types'

/** Ein Bild im Film, so wie es beim Abspielen zu sehen ist, mit den Zeilen, die dabei laufen. */
export type FilmSlide = {
  url: string
  /** Eindeutig, auch wenn dasselbe Bild im Film mehrmals vorkommt. */
  key: string
  target: RegieFixTarget
  scene: string
  lineIds: string[]
}

/** Alle Bilder des Films der Reihe nach. Dasselbe Bild auf Zeilen hintereinander ist ein Bild. */
export function filmSlides(dialog: SceneDialog & { sections: Array<{ title?: string; lines: DialogLine[] }> }, board: FilmStoryboard): FilmSlide[] {
  const out: FilmSlide[] = []
  // Folgt dem Film: ein neues Bild, sobald sich das Bild von der Zeile davor unterscheidet.
  // Kommt dasselbe Bild später wieder, ist es ein eigenes Bild an seiner Stelle im Film.
  let last: FilmSlide | undefined
  const panels = board.panels.filter((panel) => watchPicture(dialog, board, panel).url || panelHasStagePicture(panel))
  for (const panel of panels) {
    const scene = board.scenes.find((item) => item.id === panel.sceneId)
    const peers = board.panels.filter((item) => item.sceneId === panel.sceneId)
    const lines = dialogLinesOnPanel(panel, dialog as never, peers, scene?.title)
    const ids = lines.map((line) => line.id)
    const holder = watchBase(dialog, board, panel.id)?.holder
    for (const line of lines) {
      const shot = watchPictureOnLine(dialog, board, panel, ids, line.id)
      if (!shot.url) continue
      let slide = last && last.url === shot.url ? last : undefined
      if (!slide) {
        const view = viewShotsOf(holder).find((item) => item.url === shot.url)
        const target: RegieFixTarget = view
          ? { kind: 'blickwinkel', panelId: holder?.id ?? panel.id, viewId: view.id }
          : { kind: 'grundbild', panelId: holder?.id ?? panel.id }
        slide = { url: shot.url, key: `${shot.url}#${line.id}`, target, scene: scene?.title || '', lineIds: [] }
        out.push(slide)
        last = slide
      }
      if (!slide.lineIds.includes(line.id)) slide.lineIds.push(line.id)
    }
  }
  return out
}

/** Was die Regie zu einem Hinweis auf einem Bild vorschlägt. Ausgeführt wird erst nach dem Ja. */
export type SlideHintPlan = {
  /** Ein, zwei Sätze an die Person: was sie verstanden hat und was sie ändern würde. */
  antwort: string
  /** Text: neue Zeilen in Ausgangs- und Zielsprache. */
  zeilen: Array<{ lineId: string; speaker: string; beforeStory: string; beforeTarget: string; story: string; target: string }>
  /** Ton: neue Sprechweise, die Zeile wird damit neu gesprochen. */
  sprechweise: Array<{ lineId: string; speaker: string; text: string; delivery: SpeechDelivery }>
  /** Bild: ein fertiger Mal-Schritt. */
  bild?: { step: RegieFixStep; plan: string }
}

/** Die Regie liest, schaut das Bild an und plant (Pro-Modell). */
export const SLIDE_HINT_RAPPEN = PRICE_RAPPEN.textPro
