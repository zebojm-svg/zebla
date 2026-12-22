/**
 * Pro Folie: welches Bild, welcher Ausschnitt.
 * Ohne Firebase läuft das Beispiel der Park-Geschichte (Vorschlag statt altes Einzelbild).
 * Mit Firebase-Zugangsdaten zusätzlich die echte Geschichte.
 * Aufruf: npx tsx scripts/check-park-slides.ts
 */
import { readFileSync } from 'node:fs'
import { PARK_KITCHEN_DIALOG_ID } from '../shared/film-stage-plan.ts'
import { scenePlanRows } from '../shared/film-stage-plan.ts'
import {
  fullStoredFrame,
  sceneMaster,
  stageSceneGroups,
  watchBase,
  watchMove,
  watchPicture,
} from '../shared/film-stage-scene.ts'
import type { StageFrame } from '../shared/film-stage-scene.ts'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard, type FilmStoryboardPanel } from '../shared/film-storyboard.ts'
import type { Dialog } from '../shared/types.ts'

type SlideDialog = Pick<Dialog, 'sections' | 'filmInventory' | 'stageFigures' | 'stagePlaces' | 'stageScenePlan' | 'stageRooms'> & {
  id?: string
}

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

function tail(url: string | undefined): string {
  const clean = (url ?? '').trim().split('?')[0] ?? ''
  if (!clean) return '—'
  return clean.split('/').filter(Boolean).pop() ?? '—'
}

function groupLine(dialog: SlideDialog, board: FilmStoryboard): string {
  return stageSceneGroups(dialog, board)
    .map((group) => `${group.placeKey}×${group.panelIds.length}`)
    .join(', ')
}

function sourceOf(
  url: string,
  panel: FilmStoryboardPanel,
  found: ReturnType<typeof watchBase>,
): string {
  if (!url) return 'keins'
  if (found && url === found.url) {
    return found.holder.stageSceneBaseUrl?.trim() === url ? 'grundbild' : 'vorschlag'
  }
  if ((found?.holder.stageShoulderShots ?? []).some((shot) => shot.url === url)) return 'schulter'
  if (url === panel.stageBeautifyUrl?.trim()) return 'einzelbild'
  return 'anderes'
}

function report(title: string, dialog: SlideDialog, board: FilmStoryboard): FilmStoryboard {
  const shown = normalizeFilmStoryboard(board)
  const raw = groupLine(dialog, board)
  const normalized = groupLine(dialog, shown)
  const plan = scenePlanRows(dialog, shown)
  console.log(title)
  console.log(`  Orte: ${(dialog.stagePlaces ?? []).map((place) => place.key).join(', ') || 'keine'}`)
  console.log(
    `  Szenenplan: ${
      dialog.stageScenePlan ? `${dialog.stageScenePlan.source}, ${dialog.stageScenePlan.rows.length} Zeilen` : 'fehlt'
    }, benutzt: ${plan.source}`,
  )
  console.log(`  Gruppen roh: ${raw}`)
  console.log(`  Gruppen wie Abspielen und Bilder-Seite: ${normalized}`)
  if (raw !== normalized) fail('Abspielen und die Bilder-Seite gruppieren verschieden')
  shown.panels.forEach((panel, index) => {
    const shot = watchPicture(dialog, shown, panel)
    const found = watchBase(dialog, shown, panel.id)
    const master = sceneMaster(dialog, shown, panel.id)
    const place = stageSceneGroups(dialog, shown).find((group) => group.panelIds.includes(panel.id))
    const planKey = plan.rows.find((row) => row.panelId === panel.id)?.placeKey ?? '—'
    const frame = `${shot.frame.kind}${shot.frame.name ? ` ${shot.frame.name}` : ''} ${shot.frame.w.toFixed(2)}×${shot.frame.h.toFixed(2)}`
    console.log(
      `  Folie ${index + 1}  Ort ${place?.placeKey ?? '—'}  Plan ${planKey}  Master ${master?.id ?? '—'}  übernommen ${tail(master?.stageSceneBaseUrl)}  Vorschlag ${tail(master?.stageSceneBasePendingUrl)}  Abspielen ${tail(shot.url)}  ${frame}  ${sourceOf(shot.url, panel, found)}`,
    )
  })
  console.log('  Vergleich Bild 4, 6 und 8')
  for (const index of [3, 5, 7]) {
    const panel = shown.panels[index]
    if (!panel) {
      console.log(`  Bild ${index + 1} fehlt`)
      continue
    }
    const shot = watchPicture(dialog, shown, panel)
    const master = sceneMaster(dialog, shown, panel.id)
    const found = watchBase(dialog, shown, panel.id)
    const names = (boxes: Array<{ name: string }> | undefined) => (boxes ?? []).map((item) => item.name).join(', ') || 'keine'
    console.log(
      `  Bild ${index + 1}  gespeichert ${storedText(panel.stageFrame)}  Köpfe am ersten Bild der Gruppe (${master?.id ?? '—'}): ${names(master?.stagePeopleBoxes)}  Köpfe am Grundbild (${found?.holder.id ?? '—'}): ${names(found?.holder.stagePeopleBoxes)}  Abspielen ${shot.frame.kind}${shot.frame.name ? ` ${shot.frame.name}` : ''} ${shot.frame.w.toFixed(2)}×${shot.frame.h.toFixed(2)}`,
    )
  }
  return shown
}

function storedText(frame: StageFrame | undefined): string {
  if (!frame) return 'keiner'
  const name = frame.name ? ` ${frame.name}` : ''
  const moved = frame.moved ? ' bewegt' : ''
  const bad = fullStoredFrame(frame) ? ' ungültig' : ''
  return `${frame.kind}${name} x${frame.x.toFixed(2)} y${frame.y.toFixed(2)} ${frame.w.toFixed(2)}×${frame.h.toFixed(2)}${moved}${bad}`
}

function panel(id: string, place: string, lineId: string): FilmStoryboardPanel {
  return {
    id,
    sceneId: 's',
    sceneIndex: 0,
    panelIndex: 1,
    sectionId: place === 'sec:kueche' ? 'kueche' : 'park',
    lineIds: [lineId],
    caption: id,
    imageCue: '',
    soundCue: '',
    speechCue: '',
    settingHint: '',
    stagePlaceKey: place,
    placements: [],
    background: { hint: '', match: 'missing', matchNoteDe: '' },
  }
}

function example() {
  const places = [
    { key: 'sec:park', label: 'Im Park' },
    { key: 'sec:kueche', label: 'Küche' },
  ]
  const lines = Array.from({ length: 14 }, (_, index) => ({
    id: `z${index + 1}`,
    speaker: index === 3 ? 'Schöme' : 'Erzähler',
    kind: index === 3 ? ('speech' as const) : ('narrator' as const),
    text: 'Satz.',
    nativeText: 'Satz.',
  }))
  const dialog: SlideDialog = {
    sections: [
      { id: 'park', title: 'Im Park', lines: lines.slice(0, 8) },
      { id: 'kueche', title: 'Küche', lines: lines.slice(8) },
    ],
    stagePlaces: places,
  }
  const oldStill = 'https://files.example/film-stills/demo/buehne-p-da788c84.png'
  const parkBase = 'https://files.example/film-stills/demo/park-grund.png'
  const kitchenBase = 'https://files.example/film-stills/demo/kueche-grund.png'
  const shoulder = 'https://files.example/film-stills/demo/schulter-schoeme.png'
  const shoulderRamo = 'https://files.example/film-stills/demo/schulter-ramo.png'
  const panels = Array.from({ length: 14 }, (_, index) =>
    panel(`bild-${index + 1}`, index < 8 ? 'sec:park' : 'sec:kueche', `z${index + 1}`),
  )
  panels[0] = {
    ...panels[0]!,
    stageSceneBasePendingUrl: parkBase,
    stagePeopleBoxes: [
      { name: 'Schöme', head: { x: 0.2, y: 0.15, w: 0.1, h: 0.12 }, body: { x: 0.16, y: 0.15, w: 0.18, h: 0.55 } },
      { name: 'Ramo', head: { x: 0.62, y: 0.15, w: 0.1, h: 0.12 }, body: { x: 0.58, y: 0.15, w: 0.18, h: 0.55 } },
    ],
    stageShoulderShots: [
      { faceName: 'Schöme', foregroundName: 'Ramo', url: shoulder },
      { faceName: 'Ramo', foregroundName: 'Schöme', url: shoulderRamo },
    ],
  }
  panels[2] = {
    ...panels[2]!,
    stageFrame: { kind: 'schulter', name: 'Ramo', x: 0, y: 0, w: 1, h: 1 },
  }
  panels[3] = {
    ...panels[3]!,
    stageBeautifyUrl: oldStill,
    stageBeautifyOwn: true,
    stageFrame: { kind: 'nah', name: 'Schöme', x: 0, y: 0, w: 1, h: 1, moved: true },
  }
  panels[4] = {
    ...panels[4]!,
    stageFrame: { kind: 'schulter', name: 'Schöme', x: 0, y: 0, w: 1, h: 1 },
  }
  panels[5] = {
    ...panels[5]!,
    stageFrame: { kind: 'nah', name: 'Schöme', x: 0.12, y: 0.08, w: 0.36, h: 0.36, moved: true },
  }
  panels[7] = {
    ...panels[7]!,
    stageFrame: { kind: 'nah', name: 'Schöme', x: 0, y: 0, w: 1, h: 1, moved: true },
  }
  panels[8] = {
    ...panels[8]!,
    stageSceneBaseUrl: kitchenBase,
    stageThingBoxes: [{ name: 'Kessel', box: { x: 0.55, y: 0.5, w: 0.2, h: 0.2 } }],
  }
  panels[9] = {
    ...panels[9]!,
    stageFrame: { kind: 'nah', name: 'Kessel', x: 0, y: 0, w: 1, h: 1 },
  }
  const board: FilmStoryboard = {
    version: 1,
    source: 'rules',
    scenes: [],
    updatedAt: '',
    panels,
  }
  const shown = report('Beispiel, wie Folie 4 vor dem Fix: nur Vorschlag, altes Einzelbild liegt noch auf dem Bild', dialog, board)
  shown.panels.forEach((item, index) => {
    const shot = watchPicture(dialog, shown, item)
    const name = tail(shot.url)
    if (name.startsWith('buehne-')) fail(`Folie ${index + 1} zeigt das alte Einzelbild ${name}`)
    if (index < 8 && shot.url !== parkBase && shot.url !== shoulder && shot.url !== shoulderRamo) {
      fail(`Folie ${index + 1} ist nicht das Park-Grundbild und nicht die Schulter`)
    }
    if (index >= 8 && shot.url !== kitchenBase) fail(`Folie ${index + 1} ist nicht das Küchen-Grundbild`)
    if (shot.frame.kind === 'nah' && !(shot.frame.w < 1)) fail(`Folie ${index + 1} ist Nah, aber das ganze Bild`)
  })
  const four = watchPicture(dialog, shown, shown.panels[3]!)
  if (four.url !== parkBase || four.frame.name !== 'Schöme' || !(four.frame.w < 0.99)) {
    fail('Folie 4 muss Nah auf Schöme aus dem Park-Grundbild sein')
  }
  const eight = watchPicture(dialog, shown, shown.panels[7]!)
  if (eight.url !== parkBase || eight.frame.name !== 'Schöme' || !(eight.frame.w < 0.99)) {
    fail('Folie 8 muss Nah auf Schöme aus dem Park-Grundbild sein')
  }
  if (!fullStoredFrame(shown.panels[3]!.stageFrame) || !fullStoredFrame(shown.panels[7]!.stageFrame)) {
    fail('Bild 4 und 8 tragen im Beispiel den alten vollen Rahmen')
  }
  const six = watchPicture(dialog, shown, shown.panels[5]!)
  if (six.frame.name !== 'Schöme' || Math.abs(six.frame.w - 0.36) > 0.001) {
    fail('Bild 6 behält den gespeicherten Ausschnitt')
  }
  const overShoulder = watchPicture(dialog, shown, shown.panels[2]!)
  if (overShoulder.url !== shoulderRamo || overShoulder.frame.kind !== 'schulter' || overShoulder.frame.w !== 1) {
    fail('Folie 3 ist das Schulter-Bild von Ramo')
  }
  const cut = watchMove(overShoulder, four, false)
  if (cut.ride || cut.url !== parkBase || !(cut.frame.w < 1)) {
    fail('Schulter dann Nah schneidet auf den Ausschnitt, auch bei Play')
  }
  const paged = watchMove(overShoulder, four, true)
  if (paged.ride || !(paged.frame.w < 1)) fail('Weiter nach der Schulter zeigt den Ausschnitt sofort')
  const earlier = watchPicture(dialog, shown, shown.panels[0]!)
  const ride = watchMove(earlier, four, false)
  if (!ride.ride || !(ride.frame.w < 1)) fail('dasselbe Grundbild zoomt beim Abspielen auf den Ausschnitt')
  const jumped = watchMove(earlier, four, true)
  if (jumped.ride || !(jumped.frame.w < 1)) fail('Weiter zeigt den Ausschnitt sofort')
  const wide = { url: 'https://example.com/grund.png', frame: { x: 0, y: 0, w: 1, h: 1 } }
  const nahA = { url: wide.url, frame: { x: 0.1, y: 0.2, w: 0.34, h: 0.34 } }
  const nahB = { url: wide.url, frame: { x: 0.55, y: 0.2, w: 0.34, h: 0.34 } }
  if (watchMove(wide, nahA, false).step !== 'ride') fail('von der Totale in den Ausschnitt darf die Kamera fahren')
  const between = watchMove(nahA, nahB, false)
  if (between.ride || between.step !== 'fade') fail('zwischen zwei Ausschnitten keine Kamerafahrt')
  if (watchMove(nahA, { ...nahA }, false).step !== 'still') fail('derselbe Ausschnitt bleibt stehen')
  if (watchMove(nahB, wide, false).step !== 'fade') fail('vom Ausschnitt zurück zur Totale keine Kamerafahrt')
  const page = readFileSync(new URL('../src/pages/SlideshowPage.tsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')
  if (!page.includes('watchMove') || !page.includes("transition: 'none'") || !page.includes('playing={playingPictures}')) {
    fail('ein anderes Bild schneidet, Weiter zeigt den Ausschnitt sofort')
  }
  if (!page.includes('slideshow-watch-fade-in') || !css.includes('watch-fade-in 800ms')) {
    fail('zwischen zwei Ausschnitten eine Überblendung von 800 ms')
  }
  console.log('Beispiel in Ordnung: 1–8 Park oder Schulter, 9–14 Küche, Schulter dann Nah ist der Ausschnitt.')
}

async function live() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    console.log('Live-Daten nicht geladen (keine Firebase-Zugangsdaten).')
    return
  }
  const { adminDb } = await import('../lib/firebase-admin.ts')
  const snap = await adminDb().collection('dialogs').doc(PARK_KITCHEN_DIALOG_ID).get()
  if (!snap.exists) fail('die Park-Geschichte ist nicht in der Datenbank')
  const data = snap.data() ?? {}
  const board = data.filmStoryboard
  if (!isFilmStoryboard(board)) fail('die Park-Geschichte hat kein Bilder-Brett')
  const dialog: SlideDialog = {
    id: PARK_KITCHEN_DIALOG_ID,
    sections: Array.isArray(data.sections) ? data.sections : [],
    stagePlaces: data.stagePlaces ?? null,
    stageScenePlan: data.stageScenePlan ?? null,
    stageRooms: data.stageRooms ?? null,
    stageFigures: data.stageFigures ?? null,
    filmInventory: data.filmInventory ?? null,
  }
  const shown = report(`Park-Geschichte ${PARK_KITCHEN_DIALOG_ID}`, dialog, board)
  if (shown.panels.length < 14) fail(`erwartet mindestens 14 Folien, da sind ${shown.panels.length}`)
  const park = watchBase(dialog, shown, shown.panels[0]!.id)
  const kitchen = watchBase(dialog, shown, shown.panels[8]!.id)
  if (!park || !kitchen || park.url === kitchen.url) fail('Park und Küche brauchen je ein eigenes Grundbild')
  const parkKey = stageSceneGroups(dialog, shown).find((group) => group.panelIds.includes(shown.panels[0]!.id))?.placeKey
  const kitchenKey = stageSceneGroups(dialog, shown).find((group) => group.panelIds.includes(shown.panels[8]!.id))?.placeKey
  if (!parkKey || !kitchenKey || parkKey === kitchenKey) fail('Folie 1–8 und 9–14 sind nicht zwei Orte')
  let prevShot: { url: string; frame: { w: number } } | null = null
  shown.panels.slice(0, 14).forEach((item, index) => {
    const shot = watchPicture(dialog, shown, item)
    const found = watchBase(dialog, shown, item.id)
    const place = stageSceneGroups(dialog, shown).find((group) => group.panelIds.includes(item.id))?.placeKey
    if (index < 8 && place !== parkKey) fail(`Folie ${index + 1} gehört nicht zum Park`)
    if (index >= 8 && place !== kitchenKey) fail(`Folie ${index + 1} gehört nicht zur Küche`)
    const shoulder = (found?.holder.stageShoulderShots ?? []).some((entry) => entry.url === shot.url)
    const base = found?.url && shot.url === found.url
    if (!base && !shoulder) fail(`Folie ${index + 1} zeigt nicht das Grundbild und nicht die Schulter`)
    if (item.stageBeautifyUrl?.trim() && shot.url === item.stageBeautifyUrl.trim() && shot.url !== found?.url) {
      fail(`Folie ${index + 1} zeigt das alte Einzelbild`)
    }
    if ((shot.frame.kind === 'nah' || shot.frame.kind === 'halbnah') && !(shot.frame.w < 1)) {
      fail(`Folie ${index + 1} ist ${shot.frame.kind}, aber das ganze Bild`)
    }
    if (prevShot && prevShot.url !== shot.url) {
      const move = watchMove(prevShot, shot, false)
      if (move.ride) fail(`Folie ${index + 1} zoomt, obwohl das Bild wechselt`)
      if ((shot.frame.kind === 'nah' || shot.frame.kind === 'halbnah') && !(move.frame.w < 1)) {
        fail(`Folie ${index + 1} kommt von einem anderen Bild und bleibt die Totale`)
      }
    }
    if (prevShot && prevShot.url === shot.url && watchMove(prevShot, shot, true).ride) {
      fail(`Folie ${index + 1} fährt auch beim Blättern`)
    }
    prevShot = shot
  })
  console.log('Park-Geschichte in Ordnung.')
}

example()
live().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'unbekannter Fehler'
  fail(message)
})
