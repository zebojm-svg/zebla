/**
 * Kleidung dieser Folge: Vor den Bildern liest Kira Serienbibel, Aussehen und Drehbuch und
 * legt fest, was jede Figur in dieser Folge trägt. So bekommt Jonas jede Folge ein anderes Shirt
 * und einen neuen Fleck, statt das Shirt der letzten Folge zu erben.
 */
import { chatJson } from './ai.js'
import { getDialog, updateDialog } from './firestore.js'
import { seriesContextFor, episodeScript } from './series-bible.js'
import { appearanceText } from '../shared/film-figure-look.js'
import { figureCardOf, upsertFigureCard } from '../shared/film-figure-card.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import type { Dialog } from '../shared/types.js'

const CHANGES_RE = /(jede[nrs]?|jedes Mal|immer wieder|von Folge zu Folge|jeden Tag)[^.]{0,60}(ander|neu|wechsel)|(ander|neu)[^.]{0,30}(Shirt|Fleck|Farbe|Kleid)/i

/** Nur die Zeilen früherer Folgen, die Kleidung oder Flecken nennen, mit der Folge davor. */
function wearLines(others: string): string {
  const out: string[] = []
  for (const row of others.split('\n')) {
    if (/^# Folge/.test(row)) out.push(row)
    else if (/fleck|shirt|pulli|pullover|jacke|schal|trägt|anzug|kittel/i.test(row)) out.push(row.slice(0, 200))
  }
  return out.join('\n').slice(-6_000) || '–'
}

const SYSTEM = `Du bist Kira, zuständig für das Aussehen der Figuren in einer Bilder-Serie.
Lege für DIESE Folge fest, was jede Figur trägt: kurz, auf Deutsch, Farben und Kleidungsstücke, z. B. «hellblaues Shirt mit Ketchup-Fleck, blaue Hose, weisse Turnschuhe».
Regeln:
- Steht in der Serienbibel, im Aussehen oder im Drehbuch, dass sich etwas von Folge zu Folge ändert (z. B. jeden Tag ein anderes Shirt oder ein anderer Fleck), wähle für diese Folge etwas Neues, das zum Tag und zum Drehbuch passt. Nimm nicht dasselbe wie in der letzten Folge.
- Nennt das Drehbuch die Kleidung oder einen Fleck, gilt das.
- Schau in den früheren Folgen nach, was die Figur dort trug (Flecken, Shirts), und wiederhole es nicht.
- Sonst bleibt die bisherige Kleidung gleich. Gibt es keine, lass die Figur weg.
Antworte nur mit JSON: {"figuren": [{"name": "", "kleidung": "", "warum": ""}]}`

export async function planEpisodeClothing(
  dialogId: string,
  userId: string,
): Promise<{ dialog: Dialog; changes: Array<{ name: string; before: string; clothing: string }> }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog || dialog.userId !== userId) throw new Error('Die Folge wurde nicht gefunden.')
  const names = (dialog.stageFigureCards ?? []).map((card) => card.name).filter(Boolean)
  if (!names.length) return { dialog, changes: [] }
  const series = await seriesContextFor(dialog).catch(() => null)
  const figures = names
    .map((name) => {
      const card = figureCardOf(dialog.stageFigureCards, name)
      const look = appearanceText({ id: dialog.id, stageLooks: dialog.stageLooks }, name).trim()
      return `- ${name}: Aussehen: ${look || '–'} | Kleidung bisher: ${card?.clothing?.trim() || '–'}`
    })
    .join('\n')
  const user = [
    series?.bible ? `Serienbibel:\n${series.bible.slice(0, 12_000)}` : '',
    series?.others ? `Kleidung und Flecken in früheren Folgen (aus deren Drehbuch):\n${wearLines(series.others)}` : '',
    `Figuren:\n${figures}`,
    `Drehbuch dieser Folge:\n${episodeScript(dialog).slice(0, 9_000)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const raw = await chatJson<{ figuren?: Array<{ name?: string; kleidung?: string }> }>(SYSTEM, user, { temperature: 0.4, timeoutMs: TEXT_AI_TIMEOUT_MS })
  let cards = dialog.stageFigureCards ?? []
  const changes: Array<{ name: string; before: string; clothing: string }> = []
  for (const item of raw?.figuren ?? []) {
    const name = names.find((n) => n.toLowerCase() === String(item.name ?? '').trim().toLowerCase())
    const clothing = String(item.kleidung ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)
    if (!name || !clothing) continue
    const have = figureCardOf(cards, name)
    const before = have?.clothing?.trim() ?? ''
    if (before === clothing) continue
    // Nur Figuren, die schon eine Folgen-Kleidung haben oder deren Kleidung sich laut Aussehen ändert.
    // Sonst bleibt die Figurenkarte massgebend; die KI soll nichts Neues erfinden.
    const look = appearanceText({ id: dialog.id, stageLooks: dialog.stageLooks }, name)
    if (!before && !CHANGES_RE.test(look)) continue
    cards = upsertFigureCard(cards, { ...have, name, clothing })
    changes.push({ name, before, clothing })
  }
  if (!changes.length) return { dialog, changes }
  const updated = await updateDialog(dialogId, userId, { stageFigureCards: cards })
  if (!updated) throw new Error('Die Kleidung konnte nicht gespeichert werden.')
  return { dialog: updated, changes }
}
