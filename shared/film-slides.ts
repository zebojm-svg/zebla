import { viewShotsOf } from './film-blickwinkel.js'
import type { RegieFixStep, RegieFixTarget } from './film-regie-fix.js'
import type { SpeechDelivery } from './speech-delivery.js'
import { watchBase, watchPicture, watchPictureOnLine, type SceneDialog, type StageFrame, type WatchMotion } from './film-stage-scene.js'
import { lineStoryText } from './film-dialog-native.js'
import { panelHasStagePicture } from './film-still-arrange.js'
import { dialogLinesOnPanel, type FilmStoryboard } from './film-storyboard.js'
import { PRICE_RAPPEN } from './price-table.js'
import type { DialogLine } from './types.js'

/** Ein Bild im Film, so wie es beim Abspielen zu sehen ist, mit den Zeilen, die dabei laufen. */
export type FilmSlide = {
  url: string
  /** Eindeutig, auch wenn dasselbe Bild im Film mehrmals vorkommt. */
  key: string
  /** Ausschnitt der Kamera pro Zeile, wie beim Abspielen. */
  frames: Record<string, StageFrame>
  /** Kamerafahrt pro Zeile, falls eine geplant ist. */
  motions: Record<string, WatchMotion>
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
        slide = { url: shot.url, key: `${shot.url}#${line.id}`, target, scene: scene?.title || '', lineIds: [], frames: {}, motions: {} }
        out.push(slide)
        last = slide
      }
      if (!slide.lineIds.includes(line.id)) slide.lineIds.push(line.id)
      slide.frames[line.id] = shot.frame
      if (shot.motion) slide.motions[line.id] = shot.motion
    }
  }
  return out
}

/** Nur Bilder aus Zeblas eigenem Speicher: keine fremden Adressen abrufen. */
export function isOwnStorageUrl(url: string): boolean {
  return /^https:\/\/storage\.googleapis\.com\/[^/]+\/film-stills\//.test(url.trim())
}


type NumberedDialog = { sections?: Array<{ title?: string; lines?: DialogLine[] }> }

/**
 * Die Nummern der Zeilen im Film: 1, 2, 3 … ohne Regieanweisungen und leere Zeilen.
 * Dieselben Nummern sieht die Person im Editor und die Regie beim Planen («Bild 38»).
 */
export function filmLineNumbers(dialog: NumberedDialog): Array<{ n: number; line: DialogLine; scene: string }> {
  const out: Array<{ n: number; line: DialogLine; scene: string }> = []
  for (const section of dialog.sections ?? []) {
    for (const line of section.lines ?? []) {
      if (line.kind === 'action') continue
      if (!lineStoryText(line).trim()) continue
      out.push({ n: out.length + 1, line, scene: section.title || '' })
    }
  }
  return out
}

/** Ein Bild pro Zeile, wie beim Abspielen: Nummer, Bild mit Ausschnitt und das Bild, zu dem die Zeile gehört. */
export type FilmLineSlide = {
  n: number
  line: DialogLine
  scene: string
  url: string
  frame?: StageFrame
  motion?: WatchMotion
  slide?: FilmSlide
}

export function filmLineSlides(
  dialog: SceneDialog & { sections: Array<{ title?: string; lines: DialogLine[] }> },
  board: FilmStoryboard | null,
): FilmLineSlide[] {
  // Ohne Bilder (früh im Ablauf): jede Zeile trotzdem ein «Bild», nur mit Untertitel.
  const bySlide = new Map<string, FilmSlide>()
  if (board) for (const slide of filmSlides(dialog, board)) for (const id of slide.lineIds) bySlide.set(id, slide)
  return filmLineNumbers(dialog).map(({ n, line, scene }) => {
    const slide = bySlide.get(line.id)
    return { n, line, scene: slide?.scene || scene, url: slide?.url ?? '', frame: slide?.frames[line.id], motion: slide?.motions[line.id], slide }
  })
}

/** Was die Regie zu einem Hinweis auf einem Bild vorschlägt. Ausgeführt wird erst nach dem Ja. */
export type SlideHintPlan = {
  /** Ein, zwei Sätze an die Person: was sie verstanden hat und was sie ändern würde. */
  antwort: string
  /** Text: neue Zeilen in Ausgangs- und Zielsprache. */
  zeilen: Array<{ lineId: string; speaker: string; beforeStory: string; beforeTarget: string; story: string; target: string }>
  /** Ton: neue Sprechweise, die Zeile wird damit neu gesprochen. */
  sprechweise: Array<{ lineId: string; speaker: string; text: string; delivery: SpeechDelivery }>
  /** Gedanken: Text-Blase über dem Bild zeigen oder nicht (wenn der Gedanke ins Bild gemalt ist). */
  blase?: Array<{ lineId: string; n: number; zeigen: boolean }>
  /** Bild: ein fertiger Mal-Schritt. */
  bild?: { step: RegieFixStep; plan: string }
  /** Bereich prüfen: mehrere Bilder zum Ändern, jedes mit seiner Nummer. */
  bilder?: Array<{ n: number; url: string; step: RegieFixStep; plan: string }>
  /** Bilder, die die Regie als Vorlage gesehen hat (angehängt oder mit «Bild 38» genannt). */
  vorlagen?: Array<{ label: string; url: string }>
}

/** Die Regie liest, schaut das Bild an und plant (Pro-Modell). */
export const SLIDE_HINT_RAPPEN = PRICE_RAPPEN.textPro
/** Bereich prüfen: mehr Text und mehrere Bilder, etwa doppelt so viel wie ein Hinweis. */
export const RANGE_CHECK_RAPPEN = PRICE_RAPPEN.textPro * 2
