/**
 * Sprachprüfung: die Abnahme einer weiteren Zielsprache.
 * Eine KI liest jede übersetzte Zeile neben dem deutschen Text und meldet nur echte Fehler.
 * Dazu kommen Zeilen, bei denen die Hörprobe etwas anderes gehört hat.
 * Korrigieren schreibt nur die Sprachfassung; Birkenbihl und Ton der Zeile werden danach neu gemacht.
 */
import { chatJson } from './ai.js'
import { adminDb } from './firebase-admin.js'
import { readFassung, writeFassung } from './film-fassungen.js'
import { linesOf, loadSprache } from './film-sprache-dazu.js'
import { HttpError } from './api-utils.js'
import { FASSUNG_AUDIO_FIELDS, fassungDocId, fassungStand, type FassungStand, type SprachBefund, type SprachPruefung } from '../shared/film-fassungen.js'

export type { SprachBefund, SprachPruefung }
import { inferDialogLineKind, languageName, type UserProfile } from '../shared/types.js'

function pruefDoc(dialogId: string, target: string) {
  return adminDb().collection('filmFassungen').doc(`${fassungDocId(dialogId, target)}__pruefung`)
}

export async function readSprachPruefung(dialogId: string, target: string): Promise<SprachPruefung | null> {
  const snap = await pruefDoc(dialogId, target).get()
  if (!snap.exists) return null
  const data = snap.data() as Partial<SprachPruefung>
  return { target, at: data.at ?? 0, geprueft: data.geprueft ?? 0, befunde: data.befunde ?? [] }
}

async function writeSprachPruefung(dialogId: string, p: SprachPruefung) {
  await pruefDoc(dialogId, p.target).set(JSON.parse(JSON.stringify({ ...p, kind: 'pruefung', dialogId })))
}

const SYSTEM = `Du prüfst die Übersetzung eines kurzen Lernfilms für Jugendliche.
Zu jeder Zeile bekommst du: Nummer, Sprecher, den deutschen Text (die Vorlage), die Übersetzung in der Zielsprache und die Wort-für-Wort-Übersetzung (Birkenbihl) mit Lautschrift.
Melde nur echte Fehler, die Lernende stören würden:
- Die Übersetzung sagt etwas anderes als die Vorlage (Bedeutung, Zahl, Zeit, Person, Name).
- Die Übersetzung klingt für Muttersprachler falsch oder steif, wo die Vorlage locker gesprochen ist.
- Ein Wort-für-Wort-Eintrag ist falsch übersetzt oder die Lautschrift passt nicht zum Wort.
Melde keine Geschmacksfragen und keine Zeile, die gut ist. Wenn alles stimmt, gib eine leere Liste.
Schreibe das Problem kurz auf Deutsch in Schweizer Schreibweise (ss statt ß), per Du, ohne Fachjargon.
Wenn die Übersetzung selbst falsch ist, gib unter «vorschlag» die ganze verbesserte Zeile in der Zielsprache. Ist nur Wort für Wort falsch, lass «vorschlag» leer.
Antwort als JSON: {"befunde":[{"nr":3,"problem":"…","vorschlag":"…"}]}`

/** Die ganze Sprachfassung prüfen lassen (ein KI-Aufruf) und das Ergebnis speichern. */
export async function spracheCheck(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  targetRaw: unknown,
): Promise<SprachPruefung> {
  const { dialog, target, fassung, view } = await loadSprache(dialogId, userId, profile, targetRaw)
  const spoken = linesOf(view).filter((l) => inferDialogLineKind(l) !== 'action')
  const withText = spoken.filter((l) => l.text?.trim())
  if (!withText.length) throw new HttpError(`${languageName(target)} hat noch keinen Text.`, 400)
  const nrOf = new Map(spoken.map((l, i) => [l.id, i + 1]))
  const rows = withText.map((l) => {
    const words = (l.birkenbihl ?? []).map((w) => `${w.text}=${w.translation}${w.romanization ? ` (${w.romanization})` : ''}`).join('; ')
    return `${nrOf.get(l.id)}. [${l.speaker || 'Erzähler'}] DE: ${l.nativeText ?? ''} | ${languageName(target)}: ${l.text} | Wort für Wort: ${words}`
  })
  const user = `Zielsprache: ${languageName(target)}. Vorlage: Deutsch.\nTitel: ${dialog.title}\n\n${rows.join('\n')}`
  const out = await chatJson<{ befunde?: Array<{ nr?: unknown; problem?: unknown; vorschlag?: unknown }> }>(SYSTEM, user, {
    timeoutMessage: 'Die Sprachprüfung hat zu lange gedauert.',
  })
  const byNr = new Map(withText.map((l) => [nrOf.get(l.id)!, l]))
  const befunde: SprachBefund[] = []
  for (const b of out.befunde ?? []) {
    const line = byNr.get(Number(b.nr))
    const problem = String(b.problem ?? '').trim()
    if (!line || !problem || befunde.some((x) => x.lineId === line.id && x.art === 'uebersetzung')) continue
    const vorschlag = String(b.vorschlag ?? '').trim()
    befunde.push({
      lineId: line.id,
      nr: nrOf.get(line.id)!,
      speaker: line.speaker || 'Erzähler',
      native: line.nativeText ?? '',
      text: line.text ?? '',
      art: 'uebersetzung',
      problem,
      ...(vorschlag && vorschlag !== line.text?.trim() ? { vorschlag } : {}),
    })
  }
  for (const l of withText) {
    const check = fassung?.lines[l.id]?.audioCheck as { ok?: boolean; heard?: string } | undefined
    if (check?.ok !== false) continue
    befunde.push({
      lineId: l.id,
      nr: nrOf.get(l.id)!,
      speaker: l.speaker || 'Erzähler',
      native: l.nativeText ?? '',
      text: l.text ?? '',
      art: 'ton',
      problem: `Die Hörprobe hat «${check.heard ?? '…'}» gehört.`,
    })
  }
  befunde.sort((a, b) => a.nr - b.nr)
  const p: SprachPruefung = { target, at: Date.now(), geprueft: withText.length, befunde }
  await writeSprachPruefung(dialog.id, p)
  return p
}

/**
 * Einen Befund erledigen. Mit Text: Zeile ersetzen, Birkenbihl und Ton fallen weg und werden neu gemacht.
 * Ohne Text: nur den Ton neu sprechen lassen (Ton fällt weg). «weg»: Befund ohne Änderung streichen.
 */
export async function spracheFix(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  targetRaw: unknown,
  lineIdRaw: unknown,
  textRaw: unknown,
  mode: 'text' | 'ton' | 'weg',
): Promise<{ pruefung: SprachPruefung | null; stand: FassungStand }> {
  const { dialog, target, source } = await loadSprache(dialogId, userId, profile, targetRaw)
  const lineId = String(lineIdRaw ?? '').trim()
  const fassung = await readFassung(dialog.id, target)
  const line = fassung?.lines[lineId]
  if (!fassung || !line) throw new HttpError('Diese Zeile gibt es in der Sprachfassung nicht.', 404)
  if (mode !== 'weg') {
    if (mode === 'text') {
      const text = String(textRaw ?? '').trim()
      if (!text) throw new HttpError('Der neue Text fehlt.', 400)
      line.text = text
      line.birkenbihl = {}
    }
    for (const field of FASSUNG_AUDIO_FIELDS) delete line[field]
    await writeFassung(dialog, fassung)
  }
  const prev = await readSprachPruefung(dialog.id, target)
  const pruefung = prev ? { ...prev, befunde: prev.befunde.filter((b) => b.lineId !== lineId) } : null
  if (pruefung) await writeSprachPruefung(dialog.id, pruefung)
  return { pruefung, stand: fassungStand(dialog, { target, source, fassung }) }
}
