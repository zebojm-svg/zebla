/**
 * Filme und Projekte: lesen, nicht schreiben, Kopie gehört dem Bearbeitenden.
 * Aufruf: npx tsx scripts/check-film-publish.ts
 */
import { readFileSync } from 'node:fs'
import {
  canReadProject,
  canWriteProject,
  forkSnapshot,
  isPublishAdmin,
  nextPublishState,
} from '../shared/film-publish.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const dialogs = rules.slice(rules.indexOf('match /dialogs/'))
if (!dialogs.includes("resource.data.projectPublish == 'live'")) {
  fail('Offenes Projekt muss in den Regeln lesbar sein')
}
const updateAt = dialogs.indexOf('allow update, delete')
const updateLine = dialogs.slice(updateAt, dialogs.indexOf(';', updateAt))
if (updateLine.includes('projectPublish')) {
  fail('Offenes Projekt darf in den Regeln nicht schreibbar sein')
}
if (!updateLine.includes('resource.data.userId == request.auth.uid')) {
  fail('Schreiben nur für den Eigentümer')
}
if (!dialogs.includes('request.resource.data.userId == request.auth.uid')) {
  fail('Eine neue Kopie gehört dem Bearbeitenden')
}
const readLine = dialogs.slice(dialogs.indexOf('allow read'), dialogs.indexOf('allow create'))
if (readLine.includes("projectPublish == 'live'") && readLine.includes('userId == request.auth.uid')) {
  /* eigenes immer, offenes zusätzlich */
} else {
  fail('Fremdes privates Projekt bleibt in den Regeln unsichtbar')
}

if (canReadProject({ userId: 'ada', projectPublish: 'none' }, 'ben')) {
  fail('Fremdes privates Projekt ist nicht lesbar')
}
if (!canReadProject({ userId: 'ada', projectPublish: 'live' }, 'ben')) {
  fail('Offenes Projekt ist lesbar')
}
if (canWriteProject({ userId: 'ada' }, 'ben')) fail('Offenes Projekt ist nicht schreibbar')
if (!canWriteProject({ userId: 'ben' }, 'ben')) fail('Die eigene Kopie ist schreibbar')

const source = {
  userId: 'ada',
  title: 'Park',
  sections: [{ lines: [{ imageUrl: 'https://bilder.example/ramo.png' }] }],
}
const copy = forkSnapshot(source, 'ben', 'src-1')
if (copy.userId !== 'ben') fail('Die Kopie gehört dem Bearbeitenden')
if (copy.forkedFromTitle !== 'Park') fail('nach Vorlage von …')
if (source.userId !== 'ada') fail('Das Original bleibt bei der Vorlage')
const image = (copy.sections as Array<{ lines: Array<{ imageUrl: string }> }>)[0]?.lines[0]?.imageUrl
if (image !== 'https://bilder.example/ramo.png') fail('Bilder werden verlinkt, nicht kopiert')
if (copy.projectPublish !== 'none' || copy.filmPublish !== 'none') {
  fail('Die Kopie ist nicht automatisch öffentlich')
}

if (nextPublishState(false) !== 'pending') fail('Normale Benutzer stellen einen Antrag')
if (nextPublishState(true) !== 'live') fail('Der Admin ist sofort öffentlich')
if (!isPublishAdmin({ role: 'master' })) fail('Admin ist die Rolle in Firestore')
if (!isPublishAdmin({ role: 'teacher', admin: true })) fail('Admin kann das Feld admin sein')
if (isPublishAdmin({ role: 'teacher', admin: false })) fail('Ohne Rolle kein Admin')
const adminSrc = readFileSync(new URL('../shared/film-publish.ts', import.meta.url), 'utf8')
if (adminSrc.includes('@') || adminSrc.toLowerCase().includes('gmail')) {
  fail('Keine E-Mail im Code')
}

const page = readFileSync(new URL('../src/pages/DashboardPage.tsx', import.meta.url), 'utf8')
if (!page.includes('dash.films')) fail('Übersicht zeigt Filme')
if (!page.includes('dash.myProjects')) fail('Darunter Meine Projekte')
if (!page.includes('dash.publishFilm') || !page.includes('dash.publishProject')) {
  fail('Zwei Stufen veröffentlichen')
}
if (!page.includes('dash.waiting') || !page.includes('dash.approve')) {
  fail('Der Admin sieht Wartet auf Freigabe')
}

console.log('OK: Filme und Projekte')
