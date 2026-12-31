/**
 * «Sprache dazufügen»: eine weitere Zielsprache eines Films füllen, in kleinen Schritten.
 * Text und Birkenbihl (auf die Hauptsprache des Films, meist Deutsch), dann Stimmen mit Hörprobe.
 * Der Film selbst bleibt unverändert: Alles landet in seiner Sprachfassung (lib/film-fassungen.ts).
 */
import { birkenbihlFitsLine } from '../shared/birkenbihl-fit.js'
import { applyBirkenbihlDialog, fillWordPhonetics, remapLinesToSections, translateNativeDialogToTarget } from './ai.js'
import { speakFassungLine } from './dialog-audio.js'
import { getDialog } from './firestore.js'
import { ensureFilmTitles } from './film-titles.js'
import { readFassung, writeFassung } from './film-fassungen.js'
import { HttpError } from './api-utils.js'
import { fassungFromView, fassungStand, filmTargets, sameLang, viewFilmIn, type FassungStand } from '../shared/film-fassungen.js'
import { lineNeedsTargetBirkenbihl, lineNeedsTargetTranslation, pickTargetTranslateChunk } from '../shared/film-dialog-native.js'
import { lineNeedsWordPhonetic } from '../shared/word-glow.js'
import { inferDialogLineKind, LANGUAGES, languageName, type Dialog, type DialogLine, type UserProfile } from '../shared/types.js'

export type SpracheSchritt = {
  stand: FassungStand
  targets: string[]
  message: string
  /** true, wenn für diesen Schritt nichts mehr zu tun ist */
  fertig: boolean
}

/** Bis so viele Zeilen spricht ein Aufruf (Zeitgrenze des Servers). */
const TON_PRO_AUFRUF = 3

export async function loadSprache(dialogId: string, userId: string, profile: UserProfile | null | undefined, targetRaw: unknown) {
  const target = String(targetRaw ?? '').trim().toLowerCase()
  if (!LANGUAGES.some((l) => l.code === target)) throw new HttpError('Diese Sprache kennt Zebla nicht.', 400)
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new HttpError('Die Geschichte wurde nicht gefunden.', 404)
  if (dialog.userId !== userId && profile?.role !== 'master') throw new HttpError('Nur wer den Film gemacht hat, kann Sprachen dazufügen.', 403)
  if (sameLang(target, dialog.targetLanguage)) throw new HttpError(`${languageName(target)} ist schon die Hauptsprache dieses Films.`, 400)
  if (sameLang(target, dialog.sourceLanguage)) throw new HttpError(`${languageName(target)} ist die eigene Sprache dieses Films.`, 400)
  const fassung = await readFassung(dialog.id, target)
  const source = dialog.sourceLanguage
  const view = viewFilmIn(dialog, { target, source, fassung })
  return { dialog, target, source, fassung, view }
}

export function linesOf(view: Pick<Dialog, 'sections'>): DialogLine[] {
  return view.sections.flatMap((s) => s.lines)
}

function changedIds(before: DialogLine[], after: DialogLine[]): Set<string> {
  const old = new Map(before.map((l) => [l.id, l]))
  const out = new Set<string>()
  for (const line of after) {
    const prev = old.get(line.id)
    if (!prev) continue
    if ((prev.text ?? '') !== (line.text ?? '') || JSON.stringify(prev.birkenbihl ?? []) !== JSON.stringify(line.birkenbihl ?? [])) out.add(line.id)
  }
  return out
}

/** Ein Block Übersetzung, danach bis 4 Zeilen Birkenbihl. */
export async function spracheTextStep(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  targetRaw: unknown,
): Promise<SpracheSchritt> {
  const { dialog, target, source, fassung, view } = await loadSprache(dialogId, userId, profile, targetRaw)
  const before = linesOf(view)
  let processed = before
  // Titel für den Vorspann in dieser Sprache (und der Hauptsprache), einmal. Fehlt er, bleibt der deutsche.
  await ensureFilmTitles(dialog, [target, dialog.targetLanguage]).catch((err) => console.error('Filmtitel:', err))
  const chunk = pickTargetTranslateChunk(view.sections, target, source)
  if (chunk.length > 0) {
    processed = await translateNativeDialogToTarget(before, target, source, true, { maxLines: chunk.length, skipBirkenbihl: true })
  }
  const biLines = processed.filter((line) => lineNeedsTargetBirkenbihl(line, target, source)).slice(0, 4)
  if (biLines.length > 0) {
    try {
      const withBi = await applyBirkenbihlDialog(biLines, source, target, true)
      // Nur Wort für Wort, das aus der Zeile in der Zielsprache stammt; sonst in der nächsten Runde nochmals.
      const byId = new Map(withBi.filter((l) => birkenbihlFitsLine(l.birkenbihl, l.text)).map((l) => [l.id, l]))
      processed = processed.map((l) => byId.get(l.id) ?? l)
    } catch {
      // Text ist trotzdem gespeichert. Birkenbihl kommt in der nächsten Runde.
    }
  }
  try {
    if (processed.some((l) => inferDialogLineKind(l) !== 'action' && lineNeedsWordPhonetic(l.birkenbihl))) {
      processed = await fillWordPhonetics(processed, target)
    }
  } catch {
    /* Lautschrift kommt in der nächsten Runde. */
  }
  const touched = changedIds(before, processed)
  const nextView = { ...view, sections: remapLinesToSections(view.sections, processed) }
  const next = fassungFromView(dialog, nextView, fassung, target, source, touched)
  if (touched.size > 0) await writeFassung(dialog, next)
  const stand = fassungStand(dialog, { target, source, fassung: next })
  const offen = linesOf(nextView).filter(
    (l) => lineNeedsTargetTranslation(l, target, source) || lineNeedsTargetBirkenbihl(l, target, source),
  ).length
  if (chunk.length > 0 && touched.size === 0 && offen > 0) {
    throw new HttpError(`Keine Zeile wurde ins ${languageName(target)} übersetzt. Bitte noch einmal versuchen.`, 502)
  }
  const targets = filmTargets({ targetLanguage: dialog.targetLanguage, fassungen: [...(dialog.fassungen ?? []), target] })
  return {
    stand,
    targets,
    fertig: offen === 0,
    message:
      offen === 0
        ? `${languageName(target)}: Text und Birkenbihl sind fertig.`
        : stand.text < stand.lines
          ? `${languageName(target)}: ${stand.text} von ${stand.lines} Zeilen übersetzt.`
          : `${languageName(target)}: Birkenbihl für ${stand.birkenbihl} von ${stand.lines} Zeilen.`,
  }
}

/** Bis 3 Zeilen sprechen, die Text haben und noch keinen Ton. Jede Zeile wird gleich gespeichert. */
export async function spracheTonStep(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  targetRaw: unknown,
  limit = TON_PRO_AUFRUF,
): Promise<SpracheSchritt> {
  const loaded = await loadSprache(dialogId, userId, profile, targetRaw)
  const { dialog, target, source } = loaded
  let { fassung, view } = loaded
  const pending = linesOf(view).filter((l) => inferDialogLineKind(l) !== 'action' && l.text?.trim() && !l.audioUrl)
  const failed: string[] = []
  for (const line of pending.slice(0, Math.max(1, Math.min(limit, TON_PRO_AUFRUF)))) {
    try {
      const spoken = await speakFassungLine(view, line.id)
      view = { ...view, sections: view.sections.map((s) => ({ ...s, lines: s.lines.map((l) => (l.id === line.id ? spoken : l)) })) }
      fassung = fassungFromView(dialog, view, fassung, target, source, new Set())
      await writeFassung(dialog, fassung)
    } catch (err) {
      failed.push(line.id)
      if (pending.length === 1) throw err
    }
  }
  const stand = fassungStand(dialog, { target, source, fassung })
  const offen = Math.max(0, stand.text - stand.audio)
  if (failed.length && failed.length >= Math.min(pending.length, TON_PRO_AUFRUF)) {
    throw new HttpError(`Die Stimmen für ${languageName(target)} konnten nicht gesprochen werden.`, 502)
  }
  return {
    stand,
    targets: filmTargets(dialog),
    fertig: offen === 0,
    message: offen === 0 ? `${languageName(target)}: alle Stimmen sind gesprochen.` : `${languageName(target)}: ${stand.audio} von ${stand.text} Zeilen gesprochen.`,
  }
}
