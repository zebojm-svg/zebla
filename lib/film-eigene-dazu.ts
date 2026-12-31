/**
 * «Eigene Sprache dazufügen»: Untertitel und Wort für Wort in einer weiteren eigenen Sprache,
 * z. B. Englisch. Dann kann jemand, der Englisch versteht, mit demselben Film Französisch lernen.
 *
 * Schritt «text»: die deutschen Sätze des Films in die neue eigene Sprache (Untertitel).
 * Schritt «birkenbihl»: für jede Zielsprache des Films das Wort für Wort in die neue eigene Sprache.
 * Der Film selbst bleibt unverändert. Alles liegt in filmFassungen (lib/film-fassungen.ts).
 */
import { applyBirkenbihlDialog, remapLinesToSections, translateDialog } from './ai.js'
import { getDialog } from './firestore.js'
import { readEigene, readFassung, writeEigene, writeFassung } from './film-fassungen.js'
import { HttpError } from './api-utils.js'
import {
  eigeneFromView,
  fassungFromView,
  filmSources,
  filmTargets,
  sameLang,
  viewFilmIn,
  type DialogEigeneSprache,
} from '../shared/film-fassungen.js'
import { lineNeedsTargetBirkenbihl } from '../shared/film-dialog-native.js'
import { birkenbihlFitsLine } from '../shared/birkenbihl-fit.js'
import { inferDialogLineKind, LANGUAGES, languageName, type Dialog, type DialogLine, type UserProfile } from '../shared/types.js'

/** So viele Untertitel übersetzt ein Aufruf (Zeitgrenze des Servers). */
const TEXT_PRO_AUFRUF = 16
/** So viele Zeilen Wort für Wort macht ein Aufruf. */
const BIRK_PRO_AUFRUF = 4

export type EigeneStand = {
  source: string
  lines: number
  /** Zeilen mit Untertitel in der eigenen Sprache. */
  untertitel: number
  /** Pro Zielsprache: Zeilen mit Wort für Wort in der eigenen Sprache. */
  birkenbihl: Record<string, number>
}

export type EigeneSchritt = {
  stand: EigeneStand
  sources: string[]
  message: string
  fertig: boolean
}

function linesOf(dialog: Pick<Dialog, 'sections'>): DialogLine[] {
  return dialog.sections.flatMap((s) => s.lines)
}

function spoken(line: DialogLine): boolean {
  return inferDialogLineKind(line) !== 'action' && Boolean((line.nativeText || '').trim())
}

async function loadEigene(dialogId: string, userId: string, profile: UserProfile | null | undefined, sourceRaw: unknown) {
  const source = String(sourceRaw ?? '').trim().toLowerCase()
  if (!LANGUAGES.some((l) => l.code === source)) throw new HttpError('Diese Sprache kennt Zebla nicht.', 400)
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new HttpError('Die Geschichte wurde nicht gefunden.', 404)
  if (dialog.userId !== userId && profile?.role !== 'master') throw new HttpError('Nur wer den Film gemacht hat, kann Sprachen dazufügen.', 403)
  if (sameLang(source, dialog.sourceLanguage)) throw new HttpError(`${languageName(source)} ist schon die eigene Sprache dieses Films.`, 400)
  if (sameLang(source, dialog.targetLanguage)) throw new HttpError(`${languageName(source)} ist die Sprache, die man mit diesem Film lernt.`, 400)
  const eigene = await readEigene(dialog.id, source)
  return { dialog, source, eigene }
}

/** Zielsprachen, für die es in dieser eigenen Sprache Wort für Wort braucht (nicht die eigene Sprache selbst). */
function birkTargets(dialog: Dialog, source: string): string[] {
  return filmTargets(dialog).filter((t) => !sameLang(t, source))
}

async function standOf(dialog: Dialog, source: string, eigene: DialogEigeneSprache | null): Promise<EigeneStand> {
  const all = linesOf(dialog).filter(spoken)
  const birkenbihl: Record<string, number> = {}
  for (const target of birkTargets(dialog, source)) {
    const fassung = await readFassung(dialog.id, target)
    birkenbihl[target] = all.filter((l) => (fassung?.lines[l.id]?.birkenbihl?.[source]?.length ?? 0) > 0).length
  }
  return {
    source,
    lines: all.length,
    untertitel: all.filter((l) => eigene?.lines[l.id]?.text?.trim()).length,
    birkenbihl,
  }
}

/**
 * Ein Schritt: zuerst fehlende Untertitel (bis 16 Zeilen), sonst Wort für Wort
 * für die erste Zielsprache, die noch Zeilen offen hat (bis 4 Zeilen).
 */
export async function eigeneStep(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  sourceRaw: unknown,
): Promise<EigeneSchritt> {
  const { dialog, source, eigene } = await loadEigene(dialogId, userId, profile, sourceRaw)
  const name = languageName(source)
  const sources = filmSources({ sourceLanguage: dialog.sourceLanguage, eigeneSprachen: [...(dialog.eigeneSprachen ?? []), source] })

  // 1. Untertitel: deutsche Sätze in die eigene Sprache.
  const missing = linesOf(dialog).filter((l) => spoken(l) && !eigene?.lines[l.id]?.text?.trim())
  const needTitle = !eigene?.title && Boolean(dialog.title?.trim())
  if (missing.length > 0 || needTitle) {
    const chunk = missing.slice(0, TEXT_PRO_AUFRUF)
    const asks: DialogLine[] = chunk.map((l) => ({ ...l, text: '', nativeText: l.nativeText }))
    if (needTitle) asks.push({ id: '__titel__', kind: 'narrator', speaker: 'Titel', text: '', nativeText: dialog.title } as DialogLine)
    const out = await translateDialog(asks, source, dialog.sourceLanguage)
    const byId = new Map<string, string>()
    asks.forEach((ask, i) => {
      const text = (out[i]?.text ?? '').trim()
      if (text) byId.set(ask.id, text)
    })
    const viewLines = linesOf(dialog).map((l) => ({ ...l, nativeText: byId.get(l.id) ?? eigene?.lines[l.id]?.text ?? '' }))
    const view = { sections: remapLinesToSections(dialog.sections, viewLines), title: byId.get('__titel__') ?? eigene?.title ?? '' }
    const touched = new Set(chunk.map((l) => l.id).filter((id) => byId.has(id)))
    if (touched.size === 0 && !byId.has('__titel__')) throw new HttpError(`Keine Zeile wurde ins ${name} übersetzt. Bitte noch einmal.`, 502)
    const next = eigeneFromView(dialog, view, eigene, source, touched)
    await writeEigene(dialog, next)
    const stand = await standOf(dialog, source, next)
    return { stand, sources, fertig: false, message: `${name}: Untertitel für ${stand.untertitel} von ${stand.lines} Zeilen.` }
  }

  // 2. Wort für Wort für jede Zielsprache.
  for (const target of birkTargets(dialog, source)) {
    const fassung = await readFassung(dialog.id, target)
    const view = viewFilmIn(dialog, { target, source, fassung, eigene })
    const open = linesOf(view).filter((l) => lineNeedsTargetBirkenbihl(l, target, source))
    if (open.length === 0) continue
    const chunk = open.slice(0, BIRK_PRO_AUFRUF)
    const withBi = await applyBirkenbihlDialog(chunk, source, target, true)
    // Nur Wort für Wort, das wirklich aus der Zeile in der Zielsprache stammt (nicht aus dem Untertitel).
    const byId = new Map(withBi.filter((l) => birkenbihlFitsLine(l.birkenbihl, l.text)).map((l) => [l.id, l]))
    if (byId.size === 0) throw new HttpError(`Wort für Wort ${languageName(target)} → ${name} ging nicht. Bitte noch einmal.`, 502)
    const processed = linesOf(view).map((l) => byId.get(l.id) ?? l)
    const nextView = { ...view, sections: remapLinesToSections(view.sections, processed) }
    const next = fassungFromView(dialog, nextView, fassung, target, source, new Set(byId.keys()))
    await writeFassung(dialog, next)
    const stand = await standOf(dialog, source, eigene)
    return {
      stand,
      sources,
      fertig: false,
      message: `${name}: Wort für Wort ${languageName(target)} für ${stand.birkenbihl[target] ?? 0} von ${stand.lines} Zeilen.`,
    }
  }

  const stand = await standOf(dialog, source, eigene)
  return { stand, sources, fertig: true, message: `${name}: Untertitel und Wort für Wort sind fertig.` }
}
