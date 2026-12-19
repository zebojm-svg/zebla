/**
 * Aufsicht-Regie nur LESEN: Bericht ausgeben, nichts speichern, nichts malen.
 * Aufruf: npx tsx scripts/_try-regie.ts [dialogId]
 */
import 'dotenv/config'
import {
  countRegieSummary,
  parseRegieAnswer,
  regieBrief,
  syntheticFaultsFound,
  syntheticRegieFaultDialog,
} from '../shared/film-regie-aufsicht.ts'
import { inspectRegieDialog } from '../lib/film-regie-aufsicht.ts'
import type { Dialog } from '../shared/types.ts'

const LIVE: Array<[string, string]> = [
  ['2m18qOrApOPIyrpAIlZX', 'Le Cadeau Malentendu'],
  ['ZjHRJouvWI33PAGFOfQI', 'Le Cadeau Malentendu (Jugendliche)'],
  ['wCV13vbBCiQLjaEHTeki', 'Tee im Park'],
]

function dialogFromSnap(id: string, data: Record<string, unknown>): Dialog {
  return {
    id,
    sections: Array.isArray(data.sections) ? data.sections : [],
    filmPrompt: typeof data.filmPrompt === 'string' ? data.filmPrompt : '',
    filmInventory: data.filmInventory ?? null,
    stageLooks: data.stageLooks ?? null,
    stagePlaces: data.stagePlaces ?? null,
    stageScenePlan: data.stageScenePlan ?? null,
    stageShotPlan: data.stageShotPlan ?? null,
    stageStyleSentence: data.stageStyleSentence ?? null,
    speakerVoices: data.speakerVoices ?? undefined,
    speakerProfiles: data.speakerProfiles ?? undefined,
    filmStoryboard: data.filmStoryboard ?? null,
    sourceLanguage: typeof data.sourceLanguage === 'string' ? data.sourceLanguage : 'de',
    targetLanguage: typeof data.targetLanguage === 'string' ? data.targetLanguage : 'fr',
    title: typeof data.title === 'string' ? data.title : id,
  } as Dialog
}

function printReport(title: string, items: ReturnType<typeof parseRegieAnswer>, extra?: string) {
  const summary = countRegieSummary({ at: '', rounds: 1, costRappen: 0, corrections: items })
  console.log(`\n=== ${title} ===`)
  console.log(`Korrekturen: ${items.length} (sicher angewandt würden ${summary.wouldApply}, Fragen ${summary.questions})`)
  if (extra) console.log(extra)
  for (const item of items) {
    console.log(`- [${item.stufe}/${item.kind}] ${item.warum}${item.lineId ? ` (${item.lineId})` : ''}`)
  }
  if (!items.length) console.log('(keine)')
}

async function live() {
  const wanted = process.argv[2]?.trim()
  const rows = wanted ? LIVE.filter(([id]) => id === wanted) : LIVE
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    console.log('Live-Daten nicht geladen (keine Firebase-Zugangsdaten).')
    return
  }
  const { adminDb } = await import('../lib/firebase-admin.ts')
  for (const [id, label] of rows) {
    const snap = await adminDb().collection('dialogs').doc(id).get()
    if (!snap.exists) {
      console.log(`${label} (${id}): nicht in der Datenbank`)
      continue
    }
    const dialog = dialogFromSnap(id, (snap.data() ?? {}) as Record<string, unknown>)
    console.log(`\n${label}: ${dialog.sections.reduce((n, section) => n + section.lines.length, 0)} Zeilen, Brief ${regieBrief(dialog).length} Zeichen.`)
    if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      console.log('Kein GEMINI_API_KEY — Regie nicht aufgerufen.')
      continue
    }
    try {
      const { items, model } = await inspectRegieDialog(dialog, 'full', 1)
      printReport(label, items, model ? `Modell ${model}` : undefined)
    } catch (err) {
      console.log(`${label}: ${err instanceof Error ? err.message : err}`)
    }
  }
}

async function synthetic() {
  const dialog = syntheticRegieFaultDialog()
  console.log('\n=== Künstlicher Fall (Kopie im Speicher) ===')
  console.log('Soll finden: Eltern raus, Plüschkatze, Tara weiblich, Geschenk gesprochen.')
  if (!process.env.GEMINI_API_KEY && !process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
    console.log('Kein GEMINI_API_KEY — künstlicher Fall nicht an die Regie geschickt.')
    return { parents: false, plush: false, voice: false, spoken: false }
  }
  const { items, model } = await inspectRegieDialog(dialog, 'full', 1)
  printReport('Künstlicher Fall', items, model ? `Modell ${model}` : undefined)
  const found = syntheticFaultsFound(items)
  console.log(`Gefunden: Eltern=${found.parents} Plüsch=${found.plush} Stimme=${found.voice} gesprochen=${found.spoken}`)
  return found
}

const found = await synthetic()
await live()

if (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
  if (!found.parents || !found.plush || !found.voice || !found.spoken) {
    console.error('FAIL: der künstliche Fall hat nicht alle vier Fehler gefunden.')
    process.exit(1)
  }
  console.log('\nOK: künstlicher Fall, alle vier Fehler gefunden.')
} else {
  console.log('\nPrüfskript ohne Schlüssel beendet (nichts gespeichert).')
}
