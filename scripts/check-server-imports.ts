/**
 * Findet Importe, an denen der Server beim Start scheitert: relative Importe ohne «.js»
 * in jeder Datei, die von api/ aus erreichbar ist (Vite verzeiht das, Node nicht).
 * Aufruf: npx tsx scripts/check-server-imports.ts
 */
import { existsSync, readFileSync } from 'fs'
import { dirname, join, relative, resolve } from 'path'
import { fileURLToPath } from 'url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const seen = new Set<string>()
const bad: string[] = []
const queue = [join(root, 'api', '[...slug].ts')]

const IMPORT = /(?:^|\n)\s*(?:import|export)\s+(type\s+)?[^'";]*?from\s+['"](\.{1,2}\/[^'"]+)['"]|import\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)(\.)?/g

while (queue.length) {
  const file = queue.pop()!
  if (seen.has(file)) continue
  seen.add(file)
  const text = readFileSync(file, 'utf8')
  for (const m of text.matchAll(IMPORT)) {
    // «import('./x').Name» steht nur in Typen und fällt beim Bauen weg.
    const typeOnly = Boolean(m[1]) || Boolean(m[4])
    const spec = m[2] ?? m[3]
    if (!spec) continue
    if (!spec.endsWith('.js') && !spec.endsWith('.json')) {
      if (!typeOnly) bad.push(`${relative(root, file)}: ${spec}`)
      continue
    }
    const ts = resolve(dirname(file), spec.replace(/\.js$/, '.ts'))
    if (spec.endsWith('.js') && existsSync(ts)) queue.push(ts)
    else if (spec.endsWith('.js') && !existsSync(resolve(dirname(file), spec))) bad.push(`${relative(root, file)}: ${spec} (Datei fehlt)`)
  }
}

if (bad.length) {
  console.error(`Server würde abstürzen, ${bad.length} Import(e) ohne .js:`)
  for (const line of bad) console.error('  ' + line)
  process.exit(1)
}
console.log(`Server-Importe in Ordnung (${seen.size} Dateien geprüft).`)
