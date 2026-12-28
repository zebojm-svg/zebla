/**
 * Kleidung dieser Folge: Vor den Bildern liest Kira Serienbibel, Aussehen, die fertigen Folgen und das
 * Drehbuch und schlägt vor, was jede Figur in dieser Folge trägt. Sara prüft die Vorschläge gegen die
 * Bibel und die fertigen Folgen, bevor sie gelten.
 */
import { chatJson } from './ai.js'
import { getDialog, updateDialog } from './firestore.js'
import { seriesContextFor, episodeScript } from './series-bible.js'
import { saraReviewClothing, type ClothingProposal } from './film-sara-review.js'
import { appearanceText } from '../shared/film-figure-look.js'
import { figureCardOf, upsertFigureCard } from '../shared/film-figure-card.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import type { Dialog } from '../shared/types.js'

const SYSTEM = `Du bist Kira, zuständig für das Aussehen der Figuren in einer Bilder-Serie.
Lege für DIESE Folge fest, was jede Figur trägt: kurz, auf Deutsch, Farben und Kleidungsstücke, z. B. «hellblaues Shirt mit Ketchup-Fleck, blaue Hose, weisse Turnschuhe».
Lies dafür die Serienbibel, das Aussehen jeder Figur, die fertigen Folgen und das Drehbuch dieser Folge, und überlege, was an diesem Tag stimmig ist.
Ändert sich laut Bibel, Aussehen oder Drehbuch etwas von Folge zu Folge, wähle für diese Folge etwas, das zum Tag passt und keiner fertigen Folge widerspricht. Sonst bleibt die bisherige Kleidung. Hat eine Figur keine bisherige Kleidung und gibt es keinen Grund für eine, lass sie weg.
Antworte nur mit JSON: {"figuren": [{"name": "", "kleidung": "", "warum": ""}]}`

export type ClothingChange = { name: string; before: string; clothing: string; sara?: string }

export async function planEpisodeClothing(
  dialogId: string,
  userId: string,
): Promise<{ dialog: Dialog; changes: ClothingChange[] }> {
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
  const script = episodeScript(dialog)
  const user = [
    series?.bible ? `Serienbibel:\n${series.bible.slice(0, 12_000)}` : '',
    series?.others ? `Fertige Folgen (Drehbuch):\n${series.others}` : '',
    `Figuren:\n${figures}`,
    `Drehbuch dieser Folge:\n${script.slice(0, 9_000)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const raw = await chatJson<{ figuren?: Array<{ name?: string; kleidung?: string }> }>(SYSTEM, user, { temperature: 0.4, timeoutMs: TEXT_AI_TIMEOUT_MS })
  const proposals: ClothingProposal[] = []
  for (const item of raw?.figuren ?? []) {
    const name = names.find((n) => n.toLowerCase() === String(item.name ?? '').trim().toLowerCase())
    const clothing = String(item.kleidung ?? '').replace(/\s+/g, ' ').trim().slice(0, 400)
    if (!name || !clothing) continue
    const before = figureCardOf(dialog.stageFigureCards, name)?.clothing?.trim() ?? ''
    if (before !== clothing) proposals.push({ name, before, clothing })
  }
  // Sara prüft Kiras Vorschläge gegen Bibel und fertige Folgen.
  const verdicts = await saraReviewClothing({ series, figures, script, proposals })
  let cards = dialog.stageFigureCards ?? []
  const changes: ClothingChange[] = []
  for (const proposal of proposals) {
    const verdict = verdicts.get(proposal.name)
    const clothing = verdict && !verdict.ok ? verdict.clothing : proposal.clothing
    if (!clothing || clothing === proposal.before) continue
    const have = figureCardOf(cards, proposal.name)
    cards = upsertFigureCard(cards, { ...have, name: proposal.name, clothing })
    changes.push({ ...proposal, clothing, ...(verdict && !verdict.ok && verdict.warum ? { sara: verdict.warum } : {}) })
  }
  if (!changes.length) return { dialog, changes }
  const updated = await updateDialog(dialogId, userId, { stageFigureCards: cards })
  if (!updated) throw new Error('Die Kleidung konnte nicht gespeichert werden.')
  return { dialog: updated, changes }
}
