/**
 * Sprecherbild: Statt kleiner Stücke gibt es pro ganzem Bild und Sprecher ein eigenes Bild. Darauf hat
 * die sprechende Person den Mund offen, und alle schauen passend. Spricht dieselbe Person auf demselben
 * Bild mehrmals, kommt dasselbe Bild wieder. Beim Erzähler bleibt das Grundbild.
 * Beim Abspielen blendet das Bild weich über, es wird nichts ausgeschnitten.
 */
import { filmSlides } from './film-slides.js'
import { isAnimalFigure, stageSceneGroups, watchBase } from './film-stage-scene.js'
import { sameFigureName } from './film-figure-sheet.js'
import { lineStoryText } from './film-dialog-native.js'
import { wideBoxesFor } from './film-wide-living.js'
import { PRICE_RAPPEN } from './price-table.js'
import type { Dialog } from './types.js'
import type { FilmStoryboard } from './film-storyboard.js'

export type SpeakerShot = {
  /** Das Bild, das ohne Sprecher läuft. */
  base: string
  speaker: string
  /** Das Sprecherbild; fehlt, solange es nicht gemalt ist. */
  url?: string
  /** Auftrag der Regie an die Bild-KI (Englisch). */
  auftrag?: string
  /** Die Bildprüfung hat abgelehnt oder es wurde verworfen: Es läuft das Grundbild. */
  failed?: boolean
  /** Gesicht der sprechenden Person nicht zu sehen: kein Sprecherbild. */
  skip?: boolean
  /** Grund für skip oder failed, zum Anzeigen. */
  warum?: string
}

export type SpeakerPair = {
  panelId: string
  base: string
  speaker: string
  names: string[]
  /** Was die Person auf diesem Bild sagt (für die Regie). */
  lines: string[]
}

const plain = (value: string) => value.trim().split('?')[0]

/** Alle Paare Bild und Sprecher, die der Film zeigt, gruppiert nach Szene (panelId = Szenen-Bild). */
export function speakerPairs(dialog: Dialog, board: FilmStoryboard | null): SpeakerPair[] {
  if (!board) return []
  const lines = new Map(dialog.sections.flatMap((section) => section.lines).map((line) => [line.id, line]))
  const groups = stageSceneGroups(dialog, board)
  const pairs = new Map<string, SpeakerPair>()
  for (const slide of filmSlides(dialog, board)) {
    if (!slide.url) continue
    for (const lineId of slide.lineIds) {
      if (slide.frames[lineId]?.kind === 'mimik') continue
      const line = lines.get(lineId)
      const speaker = line?.speaker?.trim() || ''
      if (!line || !speaker || /erzähler|narrator/i.test(speaker)) continue
      const panel = board.panels.find((item) => item.lineIds?.includes(lineId))
      const masterId = panel ? groups.find((item) => item.panelIds.includes(panel.id))?.panelIds[0] : undefined
      const holder = panel ? watchBase(dialog, board, panel.id)?.holder : undefined
      if (!masterId || !holder) continue
      const names = wideBoxesFor(dialog, holder, slide.url).map((box) => box.name)
      const name = names.find((item) => sameFigureName(item, speaker))
      if (!name || isAnimalFigure(dialog, name)) continue
      const key = `${masterId}|${plain(slide.url)}|${name}`
      const pair = pairs.get(key) ?? { panelId: masterId, base: plain(slide.url), speaker: name, names, lines: [] }
      pair.lines.push(lineStoryText(line))
      pairs.set(key, pair)
    }
  }
  return [...pairs.values()]
}

/** Schon gemalt (oder geprüft und abgelehnt)? */
export function speakerShotOf(board: FilmStoryboard | null | undefined, base: string, speaker: string): SpeakerShot | undefined {
  if (!board) return undefined
  return board.panels
    .flatMap((panel) => panel.stageSpeakerShots ?? [])
    .find((shot) => plain(shot.base) === plain(base) && sameFigureName(shot.speaker, speaker))
}

/** Noch zu tun pro Szene: Paare ohne Plan und geplante Paare ohne Bild. */
export function speakerWorkByScene(
  dialog: Dialog,
  board: FilmStoryboard | null,
): Array<{ panelId: string; unplanned: number; toPaint: SpeakerPair[] }> {
  const out: Array<{ panelId: string; unplanned: number; toPaint: SpeakerPair[] }> = []
  for (const pair of speakerPairs(dialog, board)) {
    const shot = speakerShotOf(board, pair.base, pair.speaker)
    if (shot && (shot.url || shot.failed || shot.skip)) continue
    let scene = out.find((item) => item.panelId === pair.panelId)
    if (!scene) {
      scene = { panelId: pair.panelId, unplanned: 0, toPaint: [] }
      out.push(scene)
    }
    if (!shot) scene.unplanned += 1
    scene.toPaint.push(pair)
  }
  return out
}

/** Geschätzte Kosten: ein Plan pro Szene, ein Bild pro Paar (Paare ohne Gesicht fallen später weg). */
export function speakerWorkCostRappen(work: ReturnType<typeof speakerWorkByScene>): number {
  const plans = work.filter((scene) => scene.unplanned > 0).length
  const pictures = work.reduce((n, scene) => n + scene.toPaint.length, 0)
  return Math.round((plans * PRICE_RAPPEN.textFlash + pictures * speakerShotCostRappen()) * 10) / 10
}

/** Beim Abspielen: das Bild für diese Zeile. Ohne Sprecherbild bleibt es das Grundbild. */
export function speakerPictureUrl(
  board: FilmStoryboard | null | undefined,
  base: string | undefined,
  speaker: string | undefined,
): string | undefined {
  if (!base || !speaker) return base
  const shot = speakerShotOf(board, base, speaker)
  return shot?.url && !shot.failed ? shot.url : base
}

/** Alle Sprecherbilder auf diesem Bild, «show» beim Sprecher der Zeile. Liegen beim Abspielen über dem Bild. */
export function speakerOverlays(
  board: FilmStoryboard | null | undefined,
  base: string | undefined,
  speaker: string | undefined,
): Array<{ url: string; show: boolean }> {
  if (!board || !base) return []
  return board.panels
    .flatMap((panel) => panel.stageSpeakerShots ?? [])
    .filter((shot) => shot.url && !shot.failed && plain(shot.base) === plain(base))
    .map((shot) => ({ url: shot.url!, show: Boolean(speaker && sameFigureName(shot.speaker, speaker)) }))
}

export function speakerShotCostRappen(): number {
  return PRICE_RAPPEN.imageGood4k + PRICE_RAPPEN.regieVision
}

/** Auftrag an die Bild-KI: nur Gesichter und Köpfe, alles andere bleibt. */
export function speakerPrompt(auftrag: string, speaker: { name: string; place?: string }): string {
  // Keine Beschreibungen der Figuren: Sonst malt die KI Dinge dazu, die auf diesem Bild nicht sind.
  const who = speaker.place ? `${speaker.name} is the person ${speaker.place}. ` : ''
  return `Edit this picture. ${who}${auftrag.trim()} Do not add or remove any person. Change only faces, eyes, mouths and the turn of heads. Do not change hair, clothes, hands, bodies, objects or the room. Every other pixel stays the same: the light, the colours, the crop.`
}
