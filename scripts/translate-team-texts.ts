/**
 * Übersetzt die Texte des Produktionsteams einmal in alle Sprachen und schreibt shared/film-team-i18n.ts.
 * Bestehende Übersetzungen bleiben; nur fehlende Sprachen oder Texte werden ergänzt.
 * Aufruf: npx tsx scripts/translate-team-texts.ts
 */
import 'dotenv/config'
import { writeFileSync } from 'fs'
import { chatJson } from '../lib/ai.js'
import { TEAM_I18N } from '../shared/film-team-i18n.js'
import { TEAM_LANGS, TEAM_LANG_NAMES, TEAM_TEXT_DE } from '../shared/film-team-texts.js'

const SYSTEM = `You translate the user interface texts of a friendly teacher-facing app (Zebla: teachers make short picture-story films so their class learns a language).
The texts are spoken or shown by a team of assistants: Daron (production), Sara (series bible), Lina (script), Kira (pictures), Noah (sound), Maya (languages), Leo (review and practice).
Rules: natural, warm, short, informal "you" (du/tu/ты/너…, as is normal for friendly apps in that language). Keep names, symbols (▶ ↻ → …) and {placeholders} exactly. "Rappen" is Swiss money: keep the word "Rappen". Do not add anything.
Answer only as JSON: an object with exactly the same keys and the translated texts.`

const out: Record<string, Record<string, string>> = { ...TEAM_I18N }
for (const lang of TEAM_LANGS) {
  if (lang === 'de') continue
  const have = out[lang] ?? {}
  const missing = Object.fromEntries(Object.entries(TEAM_TEXT_DE).filter(([key]) => !have[key]))
  if (!Object.keys(missing).length) continue
  const got = await chatJson<Record<string, string>>(SYSTEM, `Target language: ${TEAM_LANG_NAMES[lang]} (${lang}).\n\n${JSON.stringify(missing, null, 1)}`, {
    temperature: 0.2,
    timeoutMs: 120_000,
  })
  const clean: Record<string, string> = {}
  for (const key of Object.keys(missing)) if (typeof got[key] === 'string' && got[key].trim()) clean[key] = got[key].trim()
  out[lang] = { ...have, ...clean }
  console.log(lang, Object.keys(clean).length, '/', Object.keys(missing).length)
}
const body = `/* Von scripts/translate-team-texts.ts erzeugt. Deutsch steht in film-team-texts.ts. */\nexport const TEAM_I18N: Record<string, Record<string, string>> = ${JSON.stringify(out, null, 2)}\n`
writeFileSync('shared/film-team-i18n.ts', body)
setTimeout(() => process.exit(0), 200)
