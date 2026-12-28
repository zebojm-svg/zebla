/**
 * Leo schaut einen Malauftrag an, bevor die Bild-KI malt: Passt er zu diesem Moment der Geschichte,
 * und passen die mitgeschickten Vorlagen? Statt fester Regeln entscheidet er im Einzelfall und gibt
 * der Bild-KI bei Bedarf einen kurzen Hinweis mit. Fehlt die Prüfung (Fehler, Zeitüberschreitung),
 * wird wie bisher gemalt.
 */
import sharp from 'sharp'
import { chatJsonWithImages } from './ai.js'
import { lineStoryText } from '../shared/film-dialog-native.js'
import type { Dialog } from '../shared/types.js'

export type PaintReviewRef = { label: string; mimeType: string; data: string }

const SYSTEM = `Du bist Leo und prüfst einen Malauftrag für einen Bildergeschichten-Film, bevor die Bild-KI malt.
Du bekommst die Zeilen der Geschichte, die dieses Bild zeigt, den Auftrag an die Bild-KI und die Vorlagen-Bilder, die mitgehen (in dieser Reihenfolge).
Überlege wie eine gute Regie:
- Passt der Auftrag zu diesem Moment der Geschichte? Wer ist da, wer darf (noch) nicht zu sehen sein, wo sind die Figuren, was tun sie, was tragen sie in dieser Folge?
- Steht auf einer Vorlage etwas, das die Bild-KI falsch übernehmen würde (Personen oder Körperteile, die nicht ins Bild gehören, alte Kleidung, ein falscher Gegenstand)?
- Fehlt im Auftrag etwas, ohne das das Bild die Geschichte nicht erzählt?
Melde nur echte Probleme, keine Geschmacksfragen. Ist alles in Ordnung: ok true.
Sonst: hinweis = eine kurze, konkrete Anweisung auf Englisch an die Bild-KI, die das Problem löst (sie wird dem Auftrag vorangestellt; nenne Vorlagen mit ihrer Nummer, z. B. «picture 2»). warum = ein Satz auf Deutsch für die Lehrperson.
Antworte nur mit JSON: {"ok": true, "hinweis": "", "warum": ""}`

/** Die Zeilen (Sprecher und Text der Ausgangssprache) für den Prüfer. */
export function storyLinesFor(dialog: Dialog, lineIds: readonly string[]): string {
  const wanted = new Set(lineIds)
  const out: string[] = []
  for (const line of dialog.sections.flatMap((section) => section.lines)) {
    if (!wanted.has(line.id)) continue
    const text = lineStoryText(line)
    if (text) out.push(`${line.speaker?.trim() || 'Erzähler'}: ${text}`)
  }
  return out.join('\n').slice(0, 4_000)
}

export async function reviewPaintOrder(input: {
  /** Was gemalt wird, kurz auf Deutsch («Grundbild der Szene», «Nahaufnahme von Jonas»). */
  what: string
  story: string
  prompt: string
  refs: PaintReviewRef[]
}): Promise<{ hint: string; warum: string }> {
  try {
    const images = await Promise.all(
      input.refs.slice(0, 6).map(async (ref) => ({
        mimeType: 'image/jpeg',
        data: (await sharp(Buffer.from(ref.data, 'base64')).resize(448, 448, { fit: 'inside' }).jpeg({ quality: 75 }).toBuffer()).toString('base64'),
      })),
    )
    const legend = input.refs.slice(0, 6).map((ref, index) => `picture ${index + 1}: ${ref.label}`).join('\n')
    const user = [
      `Was gemalt wird: ${input.what}`,
      `Zeilen der Geschichte:\n${input.story || '–'}`,
      `Auftrag an die Bild-KI:\n${input.prompt.slice(0, 6_000)}`,
      `Vorlagen:\n${legend || '–'}`,
    ].join('\n\n')
    const raw = await chatJsonWithImages<{ ok?: boolean; hinweis?: string; warum?: string }>(SYSTEM, user, images, {
      temperature: 0.2,
      timeoutMs: 45_000,
    })
    if (raw?.ok !== false) return { hint: '', warum: '' }
    return {
      hint: String(raw.hinweis ?? '').replace(/\s+/g, ' ').trim().slice(0, 600),
      warum: String(raw.warum ?? '').trim().slice(0, 300),
    }
  } catch {
    return { hint: '', warum: '' }
  }
}
