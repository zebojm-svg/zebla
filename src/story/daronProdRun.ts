/**
 * Daron als Produktionsleiter: Er führt die Schritte eines Films selbst nacheinander aus
 * (Übersetzung, Vorbereiten, Grundbilder, Nahaufnahmen, Stimmen, Abnahme) und verteilt dabei
 * ein Kontingent, das die Lehrperson ihm gibt. Keine Kostenfrage pro Schritt: Reicht das
 * Kontingent nicht, hält er an. Der Stand liegt im Browser; nach dem Neuladen geht es mit
 * «Weitermachen» an derselben Stelle weiter. Läuft nur, solange der Tab offen ist.
 */
import { api } from '../api/client'
import type { Dialog } from '../types'
import type { FilmStoryboard } from '../../shared/film-storyboard'
import { boardOf, prepareCostItems } from '../../shared/film-workflow'
import { grundbildMasters, prepareOpen, readyToPaint } from '../../shared/film-evening'
import { countRemainingTargetWork } from '../../shared/film-dialog-native'
import { needsRomanization, inferDialogLineKind } from '../../shared/types'
import { lineSpeechText } from '../../shared/line-speech'
import { stageSceneGroups } from '../../shared/film-stage-scene'
import { abnahmeRappen } from '../../shared/film-abnahme'
import { writeAbnahme } from './abnahmeStore'
import { filmLineSlides } from '../../shared/film-slides'
import { PRICE_RAPPEN, addRappen, timesPrice } from '../../shared/price-table'
import { DEFAULT_STORY_ART_STYLE, isStoryArtStyleId } from '../../shared/story-art-styles'
import type { TeamMemberId } from '../../shared/film-team'
import { translateTargetUntilDone } from '../lib/translateTarget'
import { runAudioEnsurePass } from './runAudioEnsurePass'
import { closeUpWork, runCloseUps } from './filmCloseUpRun'
import { runPaint, runPrepare } from './filmEveningRun'
import { logProtokoll } from '../lib/protokoll'
import type { useI18n } from '../i18n/I18nContext'

export type ProdStepId = 'translate' | 'prepare' | 'paint' | 'closeups' | 'audio' | 'review'

export const PROD_STEPS: Array<{ id: ProdStepId; member: TeamMemberId; label: string }> = [
  { id: 'translate', member: 'maya', label: 'Übersetzung und Birkenbihl' },
  { id: 'prepare', member: 'kira', label: 'Orte, Figuren und Plan' },
  { id: 'paint', member: 'kira', label: 'Grundbilder' },
  { id: 'closeups', member: 'kira', label: 'Nahaufnahmen' },
  { id: 'audio', member: 'noah', label: 'Stimmen' },
  { id: 'review', member: 'leo', label: 'Abnahme' },
]

export type ProdStatus = 'running' | 'paused' | 'done'

export type ProdState = {
  dialogId: string
  title: string
  budgetRappen: number
  spentRappen: number
  done: ProdStepId[]
  status: ProdStatus
  current?: ProdStepId
  step?: string
  /** Warum Daron angehalten hat, oder seine Zusammenfassung am Schluss. */
  note?: string
  /** Abnahme: so viele Befunde zum Anschauen. */
  findings?: number
}

const KEY = (dialogId: string) => `zebla.daron.prod.${dialogId}`
const listeners = new Set<() => void>()
let running: { dialogId: string; stop: boolean } | null = null

export function readProd(dialogId: string): ProdState | null {
  try {
    const raw = window.localStorage.getItem(KEY(dialogId))
    if (!raw) return null
    const state = JSON.parse(raw) as ProdState
    // Läuft nichts mehr (Seite neu geladen), ist eine «laufende» Produktion angehalten.
    if (state.status === 'running' && running?.dialogId !== dialogId) {
      return { ...state, status: 'paused', current: undefined, step: undefined, note: state.note ?? 'Unterbrochen. Mit «Weitermachen» geht es an derselben Stelle weiter.' }
    }
    return state
  } catch {
    return null
  }
}

function writeProd(state: ProdState) {
  try {
    window.localStorage.setItem(KEY(state.dialogId), JSON.stringify(state))
  } catch {
    // ohne Speicher
  }
  for (const listener of listeners) listener()
}

export function clearProd(dialogId: string) {
  window.localStorage.removeItem(KEY(dialogId))
  for (const listener of listeners) listener()
}

export function onProdChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function prodRunning(): string | null {
  return running?.dialogId ?? null
}

export function stopProd() {
  if (running) running.stop = true
}

/** Seiten, die den Film zeigen, übernehmen die Änderungen des Teams. */
export function emitFilmUpdate(dialog: Dialog, board?: FilmStoryboard | null) {
  window.dispatchEvent(new CustomEvent('zebla-film-updated', { detail: { dialog, board: board ?? boardOf(dialog) ?? null } }))
}

function speechLineIds(dialog: Dialog): string[] {
  return dialog.sections.flatMap((section) => section.lines).flatMap((line) => {
    if (inferDialogLineKind(line) === 'action') return []
    if (!lineSpeechText(line, dialog.targetLanguage, dialog.sourceLanguage).trim()) return []
    return line.audioUrl ? [] : [line.id]
  })
}

function styleOf(dialog: Dialog): string {
  return dialog.paintStyleId && isStoryArtStyleId(dialog.paintStyleId) ? dialog.paintStyleId : DEFAULT_STORY_ART_STYLE
}

/** Ist der Schritt noch offen, und was kostet er nach dem jetzigen Stand etwa (Rappen)? */
export function stepWork(id: ProdStepId, dialog: Dialog, board: FilmStoryboard | null): { open: boolean; rappen: number } {
  const lines = dialog.sections.reduce((n, s) => n + s.lines.length, 0)
  const scenes = Math.max(1, dialog.sections.length)
  if (id === 'translate') {
    const left = dialog.targetLanguage ? countRemainingTargetWork(dialog) : 0
    return { open: left > 0, rappen: timesPrice(Math.max(1, Math.ceil(left / 8)) * 2, 'textFlash') }
  }
  if (id === 'prepare') {
    const open = !board || prepareOpen(dialog, board)
    const items = prepareCostItems(dialog, board)
    const rappen = items.length ? addRappen(...items.map((item) => item.rappen)) : PRICE_RAPPEN.textPro * 3 + timesPrice(scenes + 3, 'imageGood4k')
    return { open, rappen: open ? rappen : 0 }
  }
  if (id === 'paint') {
    const n = board ? grundbildMasters(dialog, board).length : scenes
    const open = !board || readyToPaint(dialog, board) || prepareOpen(dialog, board)
    return { open, rappen: open ? timesPrice(n, 'imageGood4k') + n * PRICE_RAPPEN.peopleLook : 0 }
  }
  if (id === 'closeups') {
    if (!board || !grundbildMasters(dialog, board).length || readyToPaint(dialog, board)) return { open: true, rappen: scenes * 22 }
    let rappen = 0
    let open = 0
    for (const group of stageSceneGroups(dialog, board)) {
      const work = closeUpWork(dialog, board, group.panelIds[0]!)
      open += work.open
      rappen += work.rappen
    }
    return { open: open > 0, rappen }
  }
  if (id === 'audio') {
    const n = speechLineIds(dialog).length
    return { open: n > 0, rappen: timesPrice(n, 'voiceEleven') }
  }
  const pictures = filmLineSlides(dialog, board).length || lines
  return { open: true, rappen: abnahmeRappen(pictures) }
}

/** Der Plan für die Lehrperson: was noch offen ist, wer es macht, was es etwa kostet. */
export function prodPlan(dialog: Dialog, done: ProdStepId[] = []) {
  const board = boardOf(dialog) ?? null
  return PROD_STEPS.map((step) => {
    const work = done.includes(step.id) ? { open: false, rappen: 0 } : stepWork(step.id, dialog, board)
    return { ...step, ...work }
  })
}

type T = ReturnType<typeof useI18n>['t']

async function fresh(dialogId: string): Promise<{ dialog: Dialog; board: FilmStoryboard | null }> {
  const { dialog } = await api.dialogs.get(dialogId)
  return { dialog, board: boardOf(dialog) ?? null }
}

/** Startet oder setzt fort. Läuft bis fertig, Kontingent leer, ein Fehler oder «Anhalten». */
export async function runProd(dialog: Dialog, budgetRappen: number, t: T): Promise<void> {
  if (running) return
  const before = readProd(dialog.id)
  let state: ProdState = {
    dialogId: dialog.id,
    title: dialog.title,
    budgetRappen,
    spentRappen: before?.spentRappen ?? 0,
    done: before?.done ?? [],
    status: 'running',
  }
  running = { dialogId: dialog.id, stop: false }
  const me = running
  const save = (patch: Partial<ProdState>) => {
    state = { ...state, ...patch }
    writeProd(state)
  }
  const onStep = (text: string) => {
    if (me.stop) throw new Error('Angehalten.')
    save({ step: text })
  }
  const onUpdated = (d: Dialog, b: FilmStoryboard) => emitFilmUpdate(d, b)
  save({})
  logProtokoll('daron', `Produktion gestartet: Kontingent ${budgetRappen} Rp., schon ausgegeben ${state.spentRappen} Rp.`)
  try {
    for (const step of PROD_STEPS) {
      if (state.done.includes(step.id)) continue
      if (me.stop) {
        save({ status: 'paused', current: undefined, step: undefined, note: 'Angehalten. Mit «Weitermachen» geht es an derselben Stelle weiter.' })
        return
      }
      let { dialog: d, board: b } = await fresh(dialog.id)
      const work = stepWork(step.id, d, b)
      if (!work.open) {
        save({ done: [...state.done, step.id] })
        continue
      }
      if (state.spentRappen + work.rappen > state.budgetRappen + 0.5) {
        save({
          status: 'paused',
          current: undefined,
          step: undefined,
          note: `Das Kontingent reicht nicht mehr für «${step.label}» (etwa ${Math.round(work.rappen)} Rp., übrig ${Math.max(0, Math.round(state.budgetRappen - state.spentRappen))} Rp.). Erhöhe das Kontingent und klick «Weitermachen».`,
        })
        return
      }
      // Die Kosten zählen beim Start des Schritts: Bricht er ab, ist das Geld meist schon ausgegeben.
      save({ current: step.id, step: `${step.label} …`, note: undefined, spentRappen: Math.round((state.spentRappen + work.rappen) * 10) / 10 })
      logProtokoll('daron', `Schritt ${step.id} (etwa ${Math.round(work.rappen)} Rp.)`)
      if (step.id === 'translate') {
        const lang = d.targetLanguage!
        const result = await translateTargetUntilDone({
          dialogId: d.id,
          targetLanguage: lang,
          includeRomanization: needsRomanization(lang),
          onProgress: (info) => {
            onStep(`Übersetzung: noch ${info.remainingCount} Zeilen …`)
            emitFilmUpdate(info.dialog)
          },
        })
        d = result.dialog
        if (countRemainingTargetWork(d) > 0) {
          onStep('Birkenbihl …')
          d = (await api.ai.birkenbihl(d.id, d.sourceLanguage || 'de', needsRomanization(lang))).dialog
          emitFilmUpdate(d)
        }
      } else if (step.id === 'prepare') {
        // Zuerst die Kleidung dieser Folge (Serienbibel, Aussehen, Drehbuch), dann Orte und Figuren.
        onStep('Kira plant die Kleidung, Sara prüft …')
        try {
          const clothes = await api.ai.filmEpisodeClothing(d.id)
          d = clothes.dialog
          emitFilmUpdate(d)
          for (const change of clothes.changes) logProtokoll('daron', `Kleidung ${change.name}: ${change.clothing}${change.sara ? ` (Sara: ${change.sara})` : ''}`)
        } catch (err) {
          logProtokoll('daron', `Kleidung nicht geplant: ${err instanceof Error ? err.message : String(err)}`)
        }
        await runPrepare({ dialog: d, board: b, styleId: styleOf(d), onUpdated, onStep })
      } else if (step.id === 'paint') {
        if (!b) throw new Error('Es gibt noch keinen Bilderplan.')
        await runPaint({ dialog: d, board: b, onUpdated, onStep })
      } else if (step.id === 'closeups') {
        if (!b) throw new Error('Es gibt noch keine Bilder.')
        const groups = stageSceneGroups(d, b)
        for (let i = 0; i < groups.length; i += 1) {
          ;({ dialog: d, board: b } = await fresh(dialog.id))
          const panelId = groups[i]!.panelIds[0]!
          if (!closeUpWork(d, b!, panelId).open) continue
          onStep(`Nahaufnahmen, Szene ${i + 1} von ${groups.length} …`)
          await runCloseUps(d, b!, panelId, onUpdated, (text) => onStep(`Szene ${i + 1}: ${text}`), t)
        }
      } else if (step.id === 'audio') {
        const ids = speechLineIds(d)
        await runAudioEnsurePass({
          dialog: d,
          force: false,
          lineIds: ids,
          onDialog: (next) => {
            onStep(`Stimmen: ${speechLineIds(next).length} Zeilen offen …`)
            emitFilmUpdate(next)
          },
        })
      } else if (step.id === 'review') {
        onStep('Leo schaut den ganzen Film an …')
        const { report } = await api.ai.filmAbnahme(d.id)
        // Befunde dort ablegen, wo der Tab Abnahme sie liest.
        writeAbnahme(d.id, { report, done: [], at: Date.now() })
        const real = report.costRappen || work.rappen
        save({ findings: report.findings.length, spentRappen: Math.round((state.spentRappen - work.rappen + real) * 10) / 10, done: [...state.done, step.id] })
        continue
      }
      save({ done: [...state.done, step.id] })
      const after = await fresh(dialog.id)
      const still = stepWork(step.id, after.dialog, after.board)
      if (still.open && step.id !== 'closeups') {
        // Einmal nachfassen lohnt nicht blind: anhalten und sagen, was offen blieb.
        save({ status: 'paused', current: undefined, step: undefined, done: state.done.filter((id) => id !== step.id), note: `«${step.label}» ist nicht ganz fertig geworden. Schau im Tab nach oder klick «Weitermachen».` })
        return
      }

    }
    save({
      status: 'done',
      current: undefined,
      step: undefined,
      note:
        state.findings && state.findings > 0
          ? `Fertig. Leo hat ${state.findings} Punkte gefunden; du siehst sie im Tab Abnahme.`
          : 'Fertig. Leo hat nichts Wichtiges gefunden.',
    })
    logProtokoll('daron', `Produktion fertig, ausgegeben etwa ${state.spentRappen} Rp.`)
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unbekannter Fehler.'
    save({ status: 'paused', current: undefined, step: undefined, note: me.stop ? 'Angehalten. Mit «Weitermachen» geht es an derselben Stelle weiter.' : `Angehalten: ${msg}` })
    logProtokoll('daron', `Produktion angehalten: ${msg}`)
  } finally {
    running = null
    for (const listener of listeners) listener()
  }
}
