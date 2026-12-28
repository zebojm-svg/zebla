/**
 * Sara führt die Serienbibel. Sie prüft, was Lina und Kira für eine Folge vorschlagen, gegen die Bibel
 * und die fertigen Folgen: nicht nach festen Regeln, sondern so, wie eine Redaktion liest.
 */
import { chatJson, REGIE_MODEL } from './ai.js'

import type { SaraPoint } from '../shared/film-lina-script.js'

export type { SaraPoint }

type SeriesContext = { bible: string; others: string; name: string }

const SCRIPT_SYSTEM = `Du bist Sara und führst die Serienbibel einer Lern-Serie. Lina hat das Drehbuch einer neuen Folge geschrieben.
Lies es wie eine Redaktion und prüfe es gegen die Serienbibel und die fertigen Folgen:
- Inhalt: Figuren und ihre Eigenheiten, Kanon (was die Zuschauer schon wissen), Folgenplan, Auflösung des letzten Cliffhangers, neuer Cliffhanger.
- Logik in der Folge: Wer ist wo, wer sieht oder hört was, wer weiss was? Passt jede Handlung zu dem, was vorher gesagt wurde und was die Figuren wissen?
- Fortsetzung: Widerspricht etwas einer fertigen Folge (auch Kleinigkeiten, die dort gesagt wurden)?
- Sprache: so, wie die Bibel sie für diese Serie verlangt (Niveau, Ton, Länge). Was die Bibel erlaubt oder wünscht, ist richtig, auch Umgangssprache.
- Format: Kann man jede Zeile so sprechen, wie sie dasteht?
Melde nur echte Widersprüche, Logikfehler und Lücken, keine Geschmacksfragen. Ist alles stimmig, gib eine leere Liste.
Für jeden Punkt: stelle (Szene und kurzes Zitat), problem (ein Satz), vorschlag (konkret, was Lina ändern soll).
Schreib Schweizer Hochdeutsch (ss statt ß).
Antworte nur mit JSON: {"punkte": [{"stelle": "", "problem": "", "vorschlag": ""}]}`

export async function saraReviewScript(series: SeriesContext | null, script: string): Promise<{ punkte: SaraPoint[] }> {
  if (!series?.bible) return { punkte: [] }
  const user = [
    `Serienbibel «${series.name}»:\n${series.bible.slice(0, 16_000)}`,
    series.others ? `Fertige Folgen (Drehbuch):\n${series.others}` : '',
    `Linas Drehbuch der neuen Folge:\n${script.slice(0, 20_000)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  const raw = await chatJson<{ punkte?: Array<Partial<SaraPoint>> }>(SCRIPT_SYSTEM, user, {
    model: REGIE_MODEL,
    temperature: 0.2,
    timeoutMs: 150_000,
  })
  const punkte = (raw?.punkte ?? [])
    .map((item) => ({
      stelle: String(item.stelle ?? '').trim().slice(0, 300),
      problem: String(item.problem ?? '').trim().slice(0, 500),
      vorschlag: String(item.vorschlag ?? '').trim().slice(0, 500),
    }))
    .filter((item) => item.problem)
    .slice(0, 15)
  return { punkte }
}

export type ClothingProposal = { name: string; before: string; clothing: string }

const CLOTHING_SYSTEM = `Du bist Sara und führst die Serienbibel einer Bilder-Serie. Kira schlägt vor, was die Figuren in dieser Folge tragen.
Prüfe jeden Vorschlag gegen die Serienbibel, das Aussehen der Figur, die fertigen Folgen und das Drehbuch dieser Folge:
- Gibt es einen Grund für eine Änderung (Bibel, Aussehen oder Drehbuch sagen, dass sich etwas ändert)? Ohne Grund bleibt die bisherige Kleidung.
- Widerspricht der Vorschlag etwas, das in einer fertigen Folge gesagt oder gezeigt wurde (z. B. ein Fleck, den die Figur schon an einem anderen Tag hatte)?
- Passt er zum Tag und zur Geschichte dieser Folge?
Die Kleidung gilt für die ganze Folge; spielt die Folge an mehreren Tagen, nimm die Kleidung des Tages, an dem der grösste Teil spielt.
Ist ein Vorschlag gut, ok true. Sonst ok false und kleidung = dein besserer Vorschlag (kurz, Farben und Stücke) oder leer, wenn die bisherige Kleidung bleiben soll. warum: ein Satz auf Deutsch.
Antworte nur mit JSON: {"figuren": [{"name": "", "ok": true, "kleidung": "", "warum": ""}]}`

export async function saraReviewClothing(input: {
  series: SeriesContext | null
  figures: string
  script: string
  proposals: ClothingProposal[]
}): Promise<Map<string, { ok: boolean; clothing: string; warum: string }>> {
  const out = new Map<string, { ok: boolean; clothing: string; warum: string }>()
  if (!input.proposals.length) return out
  const user = [
    input.series?.bible ? `Serienbibel:\n${input.series.bible.slice(0, 12_000)}` : '',
    input.series?.others ? `Fertige Folgen (Drehbuch):\n${input.series.others}` : '',
    `Figuren:\n${input.figures}`,
    `Drehbuch dieser Folge:\n${input.script.slice(0, 9_000)}`,
    `Kiras Vorschläge:\n${input.proposals.map((p) => `- ${p.name}: bisher «${p.before || '–'}» → neu «${p.clothing}»`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  try {
    const raw = await chatJson<{ figuren?: Array<{ name?: string; ok?: boolean; kleidung?: string; warum?: string }> }>(CLOTHING_SYSTEM, user, {
      model: REGIE_MODEL,
      temperature: 0.2,
      timeoutMs: 90_000,
    })
    for (const item of raw?.figuren ?? []) {
      const name = input.proposals.find((p) => p.name.toLowerCase() === String(item.name ?? '').trim().toLowerCase())?.name
      if (!name) continue
      out.set(name, {
        ok: item.ok !== false,
        clothing: String(item.kleidung ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
        warum: String(item.warum ?? '').trim().slice(0, 300),
      })
    }
  } catch {
    // Ohne Prüfung gelten Kiras Vorschläge.
  }
  return out
}
