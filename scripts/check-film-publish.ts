/**
 * Filme und Projekte: lesen, nicht schreiben, Kopie gehört dem Bearbeitenden.
 * Regeln gegen den Firestore-Emulator:
 * npx firebase-tools emulators:exec --only firestore --project demo-zebla "npx tsx scripts/check-film-publish.ts"
 */
import { readFileSync } from 'node:fs'
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore'
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing'
import {
  canReadProject,
  canWriteProject,
  clientDialogPatch,
  forkSnapshot,
  isPublishAdmin,
  nextPublishState,
} from '../shared/film-publish.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')
const users = rules.slice(rules.indexOf('match /users/'), rules.indexOf('match /dialogs/'))
const dialogs = rules.slice(rules.indexOf('match /dialogs/'), rules.indexOf('match /folders/'))
if (users.includes('allow read, write')) fail('Der Browser darf das eigene Benutzerdokument nicht schreiben')
if (!users.includes('allow read:') || !users.includes('allow write: if false')) {
  fail('Benutzer: nur lesen, Schreiben ist verboten')
}
if (!dialogs.includes("resource.data.projectPublish == 'live'")) {
  fail('Offenes Projekt muss in den Regeln lesbar sein')
}
if (!dialogs.includes('allow create, update, delete: if false')) {
  fail('Dialoge schreibt nur der Server')
}
const readLine = dialogs.slice(dialogs.indexOf('allow read'), dialogs.indexOf('allow create'))
if (!(readLine.includes("projectPublish == 'live'") && readLine.includes('userId == request.auth.uid'))) {
  fail('Fremdes privates Projekt bleibt in den Regeln unsichtbar')
}

const patched = clientDialogPatch({
  title: 'Neu',
  filmPublish: 'live',
  projectPublish: 'live',
  forks: { ben: 'copy' },
  forkedFromId: 'src',
  forkedFromTitle: 'Fremd',
  userId: 'ben',
  shareToken: 'geheim',
  classId: 'klasse',
})
if (patched.title !== 'Neu') fail('Der Titel darf mitgespeichert werden')
for (const key of [
  'filmPublish',
  'projectPublish',
  'forks',
  'forkedFromId',
  'forkedFromTitle',
  'userId',
  'shareToken',
  'classId',
]) {
  if (key in patched) fail(`updateDialog darf ${key} aus dem Body nicht übernehmen`)
}
const updateSrc = readFileSync(new URL('../lib/firestore.ts', import.meta.url), 'utf8')
const updateFn = updateSrc.slice(
  updateSrc.indexOf('export async function updateDialog'),
  updateSrc.indexOf('export async function deleteDialog'),
)
if (!updateFn.includes('clientDialogPatch(data)')) fail('updateDialog filtert den Body')
if (updateFn.includes('data.filmPublish') || updateFn.includes('data.projectPublish')) {
  fail('updateDialog liest die Freigabe nicht aus dem Body')
}
if (!updateFn.includes('filmPublish: existing.filmPublish')) {
  fail('Die Freigabe bleibt, wie sie war')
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

async function expectFail(op: Promise<unknown>, message: string) {
  try {
    await assertFails(op)
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    fail(`${message} (${detail})`)
  }
}

async function expectOk(op: Promise<unknown>, message: string) {
  try {
    await assertSucceeds(op)
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    fail(`${message} (${detail})`)
  }
}

async function checkRulesInEmulator() {
  if (!process.env.FIRESTORE_EMULATOR_HOST) {
    fail(
      'Firestore-Emulator fehlt. Aufruf: npx firebase-tools emulators:exec --only firestore --project demo-zebla "npx tsx scripts/check-film-publish.ts"',
    )
  }
  const testEnv = await initializeTestEnvironment({
    projectId: 'demo-zebla',
    firestore: { rules },
  })
  try {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore()
      await setDoc(doc(db, 'users/ada'), {
        role: 'teacher',
        admin: false,
        subscriptionStatus: 'none',
      })
      await setDoc(doc(db, 'dialogs/private'), {
        userId: 'ada',
        title: 'privat',
        filmPublish: 'none',
        projectPublish: 'none',
      })
      await setDoc(doc(db, 'dialogs/open'), {
        userId: 'ada',
        title: 'offen',
        filmPublish: 'live',
        projectPublish: 'live',
      })
    })

    const ada = testEnv.authenticatedContext('ada').firestore()
    const ben = testEnv.authenticatedContext('ben').firestore()

    await expectFail(
      updateDoc(doc(ada, 'users/ada'), { role: 'master' }),
      'Eigenes Benutzerdokument: role master ist verboten',
    )
    await expectFail(
      updateDoc(doc(ada, 'users/ada'), { admin: true }),
      'Eigenes Benutzerdokument: admin true ist verboten',
    )
    await expectFail(
      updateDoc(doc(ada, 'users/ada'), { subscriptionStatus: 'active' }),
      'Eigenes Benutzerdokument: Pro-Status ist verboten',
    )
    await expectFail(setDoc(doc(ada, 'users/ada'), { role: 'master' }), 'Benutzerdokument überschreiben ist verboten')
    await expectOk(getDoc(doc(ada, 'users/ada')), 'Das eigene Benutzerdokument bleibt lesbar')
    await expectFail(getDoc(doc(ben, 'users/ada')), 'Fremdes Benutzerdokument ist nicht lesbar')

    await expectFail(
      updateDoc(doc(ada, 'dialogs/private'), { filmPublish: 'live' }),
      'Der Eigentümer darf filmPublish nicht selbst auf live setzen',
    )
    await expectFail(
      updateDoc(doc(ada, 'dialogs/private'), { projectPublish: 'live' }),
      'Der Eigentümer darf projectPublish nicht selbst auf live setzen',
    )
    await expectFail(
      updateDoc(doc(ada, 'dialogs/private'), { title: 'ohne Server' }),
      'Dialoge schreibt der Browser nicht direkt',
    )
    await expectFail(
      setDoc(doc(ada, 'dialogs/self-live'), {
        userId: 'ada',
        title: 'selbst',
        filmPublish: 'live',
        projectPublish: 'live',
      }),
      'Anlegen mit filmPublish live ist verboten',
    )
    await expectFail(
      setDoc(doc(ada, 'dialogs/self-none'), {
        userId: 'ada',
        title: 'leer',
        filmPublish: 'none',
        projectPublish: 'none',
      }),
      'Anlegen eines Dialogs geht nur über den Server',
    )
    await expectOk(getDoc(doc(ada, 'dialogs/private')), 'Das eigene private Projekt bleibt lesbar')
    await expectFail(getDoc(doc(ben, 'dialogs/private')), 'Fremdes privates Projekt ist nicht lesbar')
    await expectOk(getDoc(doc(ben, 'dialogs/open')), 'Ein offenes Projekt ist lesbar')
    await expectFail(
      updateDoc(doc(ben, 'dialogs/open'), { title: 'fremd' }),
      'Ein offenes Projekt ist nicht schreibbar',
    )
    await expectFail(
      updateDoc(doc(ben, 'dialogs/open'), { userId: 'ben', forks: { ben: 'x' }, forkedFromId: 'open' }),
      'forks und userId setzt der Browser nicht',
    )
  } finally {
    await testEnv.cleanup()
  }
}

await checkRulesInEmulator()
console.log('OK: Filme und Projekte')
