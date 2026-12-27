/**
 * Regie mit Werkzeugkiste: liest eine Kritik (oder einen eigenen Befund),
 * überlegt, wo die Ursache liegt, und plant Schritte. Ausgeführt wird erst nach dem Ja.
 */

import { PRICE_RAPPEN } from './price-table.js'
import { viewShotsOf } from './film-blickwinkel.js'
import { stageSceneGroups, watchBase, type SceneDialog } from './film-stage-scene.js'
import type { FilmStoryboard } from './film-storyboard.js'

export type RegieFixTarget =
  | { kind: 'grundbild'; panelId: string }
  | { kind: 'blickwinkel'; panelId: string; viewId: string }
  | { kind: 'figur'; name: string }
  | { kind: 'raum'; placeKey: string }
  | { kind: 'befund'; findingId: string }

export type RegieFixStep =
  | { tool: 'aussehen'; name: string; appearance: string; warum: string }
  | { tool: 'figur'; name: string; auftrag: string; warum: string }
  | { tool: 'raum'; placeKey: string; auftrag: string; warum: string }
  | {
      tool: 'bild_aendern'
      panelId: string
      viewId?: string
      figuren: string[]
      auftrag: string
      warum: string
      vorlagen?: string[]
      /** Nur diese Zeilen bekommen das geänderte Bild (eigene Kopie); das Grundbild bleibt für die anderen. */
      nurZeilen?: string[]
      /** Neu malen statt ändern: das alte Bild zeigt nur Stil und Personen, nicht Licht oder Anordnung. */
      ohneVorlage?: boolean
    }
  | { tool: 'bild_neu'; panelId: string; viewId?: string; auftrag: string; warum: string }

/** Andere Bilder mit demselben Fehler: nur ein Vorschlag, kein Schritt. */
export type RegieFixAlso = { panelId: string; viewId?: string; figuren: string[]; auftrag: string; warum: string }

export type RegieFixPlan = {
  verstanden: string
  frage?: string
  schritte: RegieFixStep[]
  auch: RegieFixAlso[]
  /** Was das Nachdenken gekostet hat. */
  planRappen: number
}

export const REGIE_FIX_MAX_STEPS = 8
export const REGIE_FIX_PLAN_RAPPEN = PRICE_RAPPEN.textPro

export function regieStepRappen(step: RegieFixStep): number {
  if (step.tool === 'aussehen') return 0
  if (step.tool === 'figur' || step.tool === 'raum') return PRICE_RAPPEN.imageGood4k
  return step.viewId ? PRICE_RAPPEN.imageGood2k : PRICE_RAPPEN.imageGood4k
}

export function regiePlanRappen(steps: RegieFixStep[]): number {
  return Math.round(steps.reduce((sum, step) => sum + regieStepRappen(step), 0) * 10) / 10
}

/** Was die Regie geändert hat und noch auf «Übernehmen» oder «Verwerfen» wartet. */
export function regiePendingOf(
  dialog: SceneDialog,
  board: FilmStoryboard,
  target: RegieFixTarget,
): { before: string; after: string; holderId: string } | null {
  if (target.kind !== 'grundbild' && target.kind !== 'blickwinkel') return null
  const found = board.panels.find((item) => item.id === target.panelId)
  if (!found) return null
  const group = stageSceneGroups(dialog, board).find((item) => item.panelIds.includes(found.id))
  const master = board.panels.find((item) => item.id === group?.panelIds[0]) ?? found
  const holder = watchBase(dialog, board, master.id)?.holder ?? master
  if (target.kind === 'grundbild') {
    const after = holder.stageSceneBasePendingUrl?.trim() || ''
    return after ? { before: holder.stageSceneBaseUrl?.trim() || '', after, holderId: holder.id } : null
  }
  const view = viewShotsOf(holder).find((item) => item.id === target.viewId)
  const before = view?.previousUrl?.trim() || ''
  return before && view?.url ? { before, after: view.url, holderId: holder.id } : null
}

export function alsoAsStep(item: RegieFixAlso): RegieFixStep {
  return {
    tool: 'bild_aendern',
    panelId: item.panelId,
    viewId: item.viewId,
    figuren: item.figuren,
    auftrag: item.auftrag,
    warum: item.warum,
  }
}

function text(value: unknown, max = 600): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''
}

function names(value: unknown): string[] {
  return Array.isArray(value) ? value.map((item) => text(item, 60)).filter(Boolean).slice(0, 4) : []
}

export type RegieFixWorld = {
  figures: string[]
  placeKeys: string[]
  /** panelId → viewIds; Grundbild ohne viewId. */
  pictures: Map<string, Set<string>>
}

function canonicalName(world: RegieFixWorld, name: string): string {
  const want = name.trim().toLowerCase()
  return world.figures.find((item) => item.toLowerCase() === want) ?? ''
}

function pictureOk(world: RegieFixWorld, panelId: string, viewId: string): boolean {
  const views = world.pictures.get(panelId)
  if (!views) return false
  return !viewId || views.has(viewId)
}

/** Die Antwort der KI prüfen: nur bekannte Figuren, Orte und Bilder. Unbekanntes fällt weg. */
export function parseRegieFixAnswer(raw: unknown, world: RegieFixWorld): Omit<RegieFixPlan, 'planRappen'> {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const steps: RegieFixStep[] = []
  for (const item of Array.isArray(obj.schritte) ? obj.schritte : []) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const tool = text(row.tool, 20)
    const warum = text(row.warum, 300)
    const auftrag = text(row.auftrag, 700)
    if (tool === 'aussehen') {
      const name = canonicalName(world, text(row.name, 60))
      const appearance = text(row.appearance, 600)
      if (name && appearance) steps.push({ tool, name, appearance, warum })
    } else if (tool === 'figur') {
      const name = canonicalName(world, text(row.name, 60))
      if (name) steps.push({ tool, name, auftrag, warum })
    } else if (tool === 'raum') {
      const placeKey = text(row.placeKey, 80)
      if (world.placeKeys.includes(placeKey)) steps.push({ tool, placeKey, auftrag, warum })
    } else if (tool === 'bild_aendern' || tool === 'bild_neu') {
      const panelId = text(row.panelId, 80)
      const viewId = text(row.viewId, 80)
      if (!pictureOk(world, panelId, viewId) || !auftrag) continue
      if (tool === 'bild_neu') steps.push({ tool, panelId, ...(viewId ? { viewId } : {}), auftrag, warum })
      else {
        const figuren = names(row.figuren).map((name) => canonicalName(world, name)).filter(Boolean)
        steps.push({ tool, panelId, ...(viewId ? { viewId } : {}), figuren, auftrag, warum })
      }
    }
    if (steps.length >= REGIE_FIX_MAX_STEPS) break
  }
  const auch: RegieFixAlso[] = []
  for (const item of Array.isArray(obj.auch) ? obj.auch : []) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const panelId = text(row.panelId, 80)
    const viewId = text(row.viewId, 80)
    const auftrag = text(row.auftrag, 700)
    if (!pictureOk(world, panelId, viewId) || !auftrag) continue
    if (steps.some((step) => 'panelId' in step && step.panelId === panelId && (step.viewId ?? '') === viewId)) continue
    const figuren = names(row.figuren).map((name) => canonicalName(world, name)).filter(Boolean)
    auch.push({ panelId, ...(viewId ? { viewId } : {}), figuren, auftrag, warum: text(row.warum, 300) })
    if (auch.length >= 12) break
  }
  const frage = text(obj.frage, 400)
  return {
    verstanden: text(obj.verstanden, 600) || (frage ? '' : 'Die Regie hat keinen Plan gefunden.'),
    ...(frage ? { frage } : {}),
    schritte: frage ? [] : steps,
    auch: frage ? [] : auch,
  }
}

/** Grundsätze statt Einzelregeln: die Regie soll selbst denken. */
export const REGIE_FIX_SYSTEM = [
  'Du bist die Regie eines Bilderbuch-Films für Sprachlernende. Eine Person zeigt dir ein Problem, oder du hast selbst eines bemerkt.',
  'Denk zuerst nach: Was erwartet die Person, was ist anders? Schau dir die Bilder an. Wo liegt die Ursache: im Aussehen-Text einer Figur, in ihrer Figurenkarte, im Raum oder nur in diesem einen Bild?',
  'Behebe die Ursache, damit auch spätere Bilder stimmen. Ändere aber nur, was nötig ist. Was die Person nicht kritisiert, bleibt.',
  'Ein Bild, das sonst gut ist, änderst du mit bild_aendern: Das alte Bild geht als Vorlage mit, Anordnung, Kamera und Ort bleiben. bild_neu nur, wenn das Bild als Ganzes nicht stimmt oder die Person es so will.',
  'Bei bild_aendern nennst du in figuren die Personen, deren Karte mitgehen soll, weil sie im Bild anders aussehen sollen. Zeichnest du eine Karte neu, kommt der Schritt vorher.',
  'Aufträge an die Bild-KI (auftrag) schreibst du auf Englisch, konkret und kurz, und sagst, was gleich bleiben soll. Aussehen-Texte schreibst du auf Deutsch, so ausführlich wie die vorhandenen.',
  'Ist die Kritik unklar oder sind zwei Wege gleich gut, stellst du eine kurze Rückfrage in frage und planst keine Schritte.',
  'Kosten: aussehen gratis, figur und raum je ca. 15 Rappen, ein Bild ändern oder neu malen ca. 12 bis 15 Rappen. Plane, was das Problem löst, nicht mehr. Andere Bilder mit demselben Fehler kommen in auch, nicht in schritte.',
  'verstanden: ein bis zwei Sätze auf Deutsch, für die Person: woran es liegt und was du tust. warum: ein kurzer Satz auf Deutsch.',
  'Antworte nur als JSON: {"verstanden":"","frage":"","schritte":[{"tool":"aussehen","name":"","appearance":"","warum":""},{"tool":"figur","name":"","auftrag":"","warum":""},{"tool":"raum","placeKey":"","auftrag":"","warum":""},{"tool":"bild_aendern","panelId":"","viewId":"","figuren":[""],"auftrag":"","warum":""},{"tool":"bild_neu","panelId":"","viewId":"","auftrag":"","warum":""}],"auch":[{"panelId":"","viewId":"","figuren":[""],"auftrag":"","warum":""}]}. Die Reihenfolge der Schritte ist die Ausführung. viewId leer heisst Grundbild. Nur IDs und Namen aus der Übersicht.',
].join('\n')
