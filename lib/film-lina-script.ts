/**
 * Lina schreibt das Drehbuch einer Folge, im Format von «Drehbuch einfügen».
 * Sie kennt die Serienbibel und die fertigen Folgen; die Lehrperson liest danach und übernimmt.
 */
import { chatJson, REGIE_MODEL } from './ai.js'
import { getDialog } from './firestore.js'
import { seriesContextFor } from './series-bible.js'
import { languageName } from '../shared/types.js'
import type { SaraPoint } from '../shared/film-lina-script.js'

const FORMAT = `Format (genau so, jede Zeile für sich):
# Titel der Folge
## Szene 1 – Ort, Tageszeit
[Bild 1] Was man auf dem Bild sieht: Ort, wer wo ist, wichtige Dinge. Höchstens zwei Personen gross im Bild.
Erzähler: Satz.
Name: Satz.
Name (Gedanke): Satz, den die Figur nur denkt.
Name (flüstert): Satz. (auch: ruft, leise, lacht …)
Display: Text, der auf dem Handy steht.
Name und Name: Satz, den beide zusammen sagen.
*Leyla hält den Atem an.* (eine stille Handlung, nur wenn wirklich etwas still geschieht)
Ein neues [Bild N] kommt, wenn sich zeigt, was man sieht (anderer Ort, jemand kommt, ein wichtiger Gegenstand), etwa alle 3 bis 6 Zeilen. Die Bild-Nummern laufen durch die ganze Folge.`

const SYSTEM = `Du bist Lina, die Drehbuchautorin einer Lern-Serie für Schulklassen (Bildergeschichten-Film mit Erzähler und Figurenstimmen).
Du schreibst das ganze Drehbuch einer Folge in der Ausgangssprache. Übersetzt wird später.
Halte dich genau an die Serienbibel: Figuren, Eigenheiten, Orte, Regeln, Kanon und den Folgenplan. Widersprich keiner fertigen Folge.
Die Folge beginnt dort, wo die letzte Folge aufgehört hat, und löst deren Cliffhanger kurz und logisch auf. Am Schluss steht der Cliffhanger aus dem Folgenplan.
Sprache: so einfach wie die Bibel verlangt (kurze Sätze, Präsens, Alltagswörter), aber lebendig, mit Humor und den Eigenheiten der Figuren. Das Wortschatz-Thema der Folge kommt oft vor.
Länge: so lang wie die Bibel sagt (meist 3–4 Szenen, 60–80 Zeilen).
Der Erzähler sagt, was man zum Verstehen braucht; die Figuren sprechen direkt.
Schreib Schweizer Hochdeutsch (ss statt ß), wenn die Ausgangssprache Deutsch ist.
${FORMAT}
Antworte nur mit JSON: {"drehbuch": "das ganze Drehbuch als ein Text, Zeilen mit \\n getrennt"}. Kannst du die Folge nicht schreiben, gib {"drehbuch": "", "warum": "kurz auf Deutsch"}.`

export async function writeEpisodeScript(
  dialogId: string,
  userId: string,
  idea: string,
  /** Überarbeiten: Linas Entwurf und Saras Punkte. */
  revise?: { draft: string; punkte: SaraPoint[] },
): Promise<{ script: string; noteDe?: string }> {
  const dialog = await getDialog(dialogId, userId)
  if (!dialog || dialog.userId !== userId) throw new Error('Die Folge wurde nicht gefunden.')
  const series = await seriesContextFor(dialog).catch(() => null)
  if (!series?.bible && !idea.trim()) {
    throw new Error('Lina braucht eine Serienbibel oder eine Idee. Schreib oben kurz, was in der Folge passieren soll.')
  }
  const source = languageName((dialog.sourceLanguage || 'de').slice(0, 2))
  const parts = [
    `Ausgangssprache: ${source}. Lernsprache später: ${languageName((dialog.targetLanguage || 'fr').slice(0, 2))}.`,
    series?.bible ? `Serienbibel «${series.name}»:\n${series.bible}` : '',
    series?.others ? `Fertige Folgen (Drehbuch, in dieser Reihenfolge):\n${series.others}` : '',
    series ? `Schreib jetzt Folge ${series.otherEpisodes + 1}.` : 'Schreib eine kurze Folge.',
    idea.trim() ? `Wunsch der Lehrperson:\n${idea.trim().slice(0, 4000)}` : '',
    ...(revise
      ? [
          `Dein Entwurf:\n${revise.draft.slice(0, 20_000)}`,
          `Sara hat den Entwurf gegen die Serienbibel und die fertigen Folgen geprüft:\n${revise.punkte
            .slice(0, 15)
            .map((p, i) => `${i + 1}. ${p.stelle}: ${p.problem} Vorschlag: ${p.vorschlag}`)
            .join('\n')}`,
          'Schreib das ganze Drehbuch noch einmal, mit diesen Punkten gelöst. Wo du anderer Meinung bist als Sara, entscheide im Sinn der Bibel. Sonst bleibt es, wie es ist.',
        ]
      : []),
  ].filter(Boolean)
  const raw = await chatJson<{ drehbuch?: string; warum?: string }>(SYSTEM, parts.join('\n\n'), {
    model: REGIE_MODEL,
    temperature: 0.7,
    timeoutMs: 160_000,
  })
  const text = String(raw?.drehbuch ?? '')
  if (!text.trim()) throw new Error(`Lina hat kein Drehbuch geschrieben${raw?.warum ? `: ${String(raw.warum).slice(0, 300)}` : '.'}`)
  const script = text
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .trim()
  if (!/^##\s*Szene/im.test(script)) throw new Error('Lina hat kein Drehbuch im richtigen Format geschrieben. Bitte noch einmal.')
  return { script }
}
