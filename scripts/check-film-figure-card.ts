/**
 * Figurenkarte, Katalog-Archiv, Grundbild-Upload. Ohne Schlüssel möglich.
 * Mit Firebase: Katalog des Besitzers von «Le Cadeau Malentendu (Jugendliche)».
 * Aufruf: npx tsx scripts/check-film-figure-card.ts
 */
import { readFileSync } from 'node:fs'
import {
  ARCHIVE_TAG,
  FIGURE_CARD_TAG,
  figureHasTemplate,
  figureSourceKind,
  figureTemplateUrl,
  isPoseCatalogEntry,
  newestSheetsByName,
  splitCardCatalog,
  visibleCharacterTiles,
  cardsToAttach,
} from '../shared/film-figure-card.ts'
import { PRICE_RAPPEN } from '../shared/price-table.ts'
import type { StoryLibraryAsset } from '../shared/story-types.ts'

const YOUTH_ID = 'ZjHRJouvWI33PAGFOfQI'
const PARK_ID = 'wCV13vbBCiQLjaEHTeki'
const NEED_CARDS = ['Ramo', 'Schöme', 'Julien', 'Tara', 'Mama', 'Papa']

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

const pose: StoryLibraryAsset = {
  id: 'pose-sit',
  type: 'character',
  name: 'Ramo',
  imageUrl: 'https://example.com/ramo-sit.png',
  tags: ['figurenbogen', 'bogen-sitzt'],
  createdAt: '2026-01-01T10:00:00.000Z',
}
const card: StoryLibraryAsset = {
  id: 'card-ramo',
  type: 'character',
  name: 'Ramo',
  imageUrl: 'https://example.com/ramo-karte.png',
  tags: [FIGURE_CARD_TAG, 'standing-front'],
  createdAt: '2026-12-01T10:00:00.000Z',
}
const room: StoryLibraryAsset = {
  id: 'room-park',
  type: 'environment',
  name: 'Park',
  imageUrl: 'https://example.com/park.png',
  tags: ['referenz'],
  createdAt: '2026-12-01T10:00:00.000Z',
}

if (!isPoseCatalogEntry(pose)) fail('Bogen-Pose ist Archiv')
if (isPoseCatalogEntry(card)) fail('Karte ist keine Pose')
const split = splitCardCatalog([pose, card, room])
if (split.active.filter((item) => item.type === 'character').length !== 1) fail('eine sichtbare Figur')
if (split.active[0]?.id !== 'card-ramo' && !split.active.some((item) => item.id === 'card-ramo')) {
  fail('sichtbar ist die Karte')
}
if (!split.archive.some((item) => item.id === 'pose-sit')) fail('Pose liegt im Archiv')
if (!split.active.some((item) => item.id === 'room-park')) fail('Ort bleibt sichtbar')
const tiles = visibleCharacterTiles([pose, card])
if (tiles.length !== 1 || tiles[0]?.name !== 'Ramo') fail('eine Kachel pro Figur')

const withCard = {
  stageFigureCards: [{ name: 'Ramo', cardUrl: 'https://card' }],
  stageFigures: [{ name: 'Ramo', sheetUrl: 'https://sheet' }],
}
if (figureTemplateUrl(withCard, 'Ramo') !== 'https://card') fail('Karte geht vor dem Bogen')
if (figureSourceKind(withCard, 'Ramo') !== 'card') fail('Quelle ist die Karte')
const onlySheet = {
  stageFigureCards: [],
  stageFigures: [{ name: 'Ramo', sheetUrl: 'https://sheet' }],
}
if (figureTemplateUrl(onlySheet, 'Ramo') !== 'https://sheet') fail('ohne Karte der Bogen')
if (!figureHasTemplate(onlySheet, 'Ramo')) fail('Bogen gilt als Vorlage')
const declined = {
  stageFigureCards: [{ name: 'Ramo', declined: true }],
  stageFigures: [{ name: 'Ramo', sheetUrl: 'https://sheet' }],
}
if (figureTemplateUrl(declined, 'Ramo') !== 'https://sheet') fail('abgewählt: Bogen')

const newest = newestSheetsByName([
  {
    id: 'old',
    updatedAt: '2026-01-01T00:00:00.000Z',
    stageFigures: [{ name: 'Ramo', sheetUrl: 'https://old' }],
  },
  {
    id: 'new',
    updatedAt: '2026-12-01T00:00:00.000Z',
    stageFigures: [{ name: 'Ramo', sheetUrl: 'https://new' }],
  },
])
if (newest.get('ramo')?.sheetUrl !== 'https://new') fail('neueste sheetUrl gewinnt')

const attached = cardsToAttach(['Ramo'], [card], [])
if (attached[0]?.cardUrl !== card.imageUrl) fail('Bibliothek hängt die Karte an')
const ownSheet = cardsToAttach(['Ramo'], [card], [], [{ name: 'Ramo', sheetUrl: 'https://eigener-bogen' }])
if (ownSheet.length) fail('eigener Bogen der Geschichte bleibt, keine fremde Karte')

if (PRICE_RAPPEN.upload !== 0) fail('Upload 0 Rappen')
if (PRICE_RAPPEN.peopleLook !== 1) fail('Personensuche 1 Rappen')
if (PRICE_RAPPEN.imageGood4k !== 15) fail('Karte 15 Rappen')

const setup = readFileSync(new URL('../src/story/FilmStageSetup.tsx', import.meta.url), 'utf8')
if (!setup.includes('board.cardPaint') || !setup.includes('board.cardUpload')) fail('Karten-Knöpfe fehlen')
if (!setup.includes('board.cardClothes')) fail('Kleidung fehlt')
const scene = readFileSync(new URL('../src/story/FilmSceneBase.tsx', import.meta.url), 'utf8')
if (!scene.includes('board.baseUpload') || !scene.includes('filmStageSceneUpload')) fail('Grundbild-Upload fehlt')
if (!scene.includes('board.download')) fail('Grundbild Herunterladen fehlt')
const catalog = readFileSync(new URL('../src/story/ReferenceCatalog.tsx', import.meta.url), 'utf8')
if (!catalog.includes('Archiv zeigen')) fail('Schalter Archiv zeigen fehlt')
if (!catalog.includes('in {n} Geschichten') && !catalog.includes('in 1 Geschichte')) {
  fail('Katalog nennt die Geschichten')
}
const api = readFileSync(new URL('../api/[...slug].ts', import.meta.url), 'utf8')
const uploadAt = api.indexOf("route === 'film-stage-scene-upload'")
const uploadNext = api.indexOf('if (route ===', uploadAt + 20)
const uploadBody = api.slice(uploadAt, uploadNext)
if (!uploadBody.includes('acceptUploadedSceneBase')) fail('Upload speichert das Grundbild')
if (!uploadBody.includes('findStageScenePeople')) fail('Upload sucht Personen')
if (uploadBody.indexOf('gateAi') >= 0 && uploadBody.indexOf('gateAi') < uploadBody.indexOf('acceptUploadedSceneBase')) {
  fail('Upload selbst kostet keine KI')
}
const beautify = readFileSync(new URL('../lib/film-stage-beautify.ts', import.meta.url), 'utf8')
if (!beautify.includes('figureTemplateUrl')) fail('Malauftrag nimmt die Karte')
if (!beautify.includes('acceptUploadedSceneBase')) fail('Upload-Übernehmen fehlt')
const libCard = readFileSync(new URL('../lib/film-figure-card.ts', import.meta.url), 'utf8')
if (!libCard.includes('cardsFromNewestSheets')) fail('Bogen wird zur ersten Karte')
if (!libCard.includes(ARCHIVE_TAG) && !libCard.includes('archiv')) fail('Posen bekommen Archiv')

console.log('OK: Karte vor Bogen, eine Kachel, Upload, Archiv, Preise.')

async function live() {
  if (!process.env.FIREBASE_PROJECT_ID || !process.env.FIREBASE_CLIENT_EMAIL || !process.env.FIREBASE_PRIVATE_KEY) {
    console.log('Live-Daten nicht geladen (keine Firebase-Zugangsdaten).')
    return
  }
  const { adminDb } = await import('../lib/firebase-admin.ts')
  const db = adminDb()
  const youth = await db.collection('dialogs').doc(YOUTH_ID).get()
  if (!youth.exists) {
    console.log(`Jugendliche (${YOUTH_ID}): nicht in der Datenbank`)
    return
  }
  const youthData = (youth.data() ?? {}) as Record<string, unknown>
  const userId = typeof youthData.userId === 'string' ? youthData.userId : ''
  if (!userId) fail('Jugendliche ohne Besitzer')

  const park = await db.collection('dialogs').doc(PARK_ID).get()
  const parkData = (park.data() ?? {}) as Record<string, unknown>
  const parkSheets = (parkData.stageFigures as Array<{ name?: string; sheetUrl?: string }> | undefined) ?? []
  const youthSheets = (youthData.stageFigures as Array<{ name?: string; sheetUrl?: string }> | undefined) ?? []
  if (!parkSheets.some((sheet) => sheet.sheetUrl?.trim())) {
    console.log('Warnung: Tee im Park hat keine sheetUrl (Fallback für alte Wege).')
  } else {
    console.log('Tee im Park: sheetUrl bleibt, Abspielen unverändert.')
  }
  if (!youthSheets.some((sheet) => sheet.sheetUrl?.trim())) {
    console.log('Warnung: Jugendliche hat keine sheetUrl.')
  } else {
    console.log('Jugendliche: sheetUrl bleibt, Abspielen unverändert.')
  }

  const dialogSnap = await db.collection('dialogs').where('userId', '==', userId).get()
  const dialogs = dialogSnap.docs.map((doc) => {
    const data = doc.data() as Record<string, unknown>
    return {
      id: doc.id,
      title: typeof data.title === 'string' ? data.title : '',
      updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : '',
      createdAt: typeof data.createdAt === 'string' ? data.createdAt : '',
      filmInventory: data.filmInventory as { people?: Array<{ name: string }> } | null,
      stageFigures: data.stageFigures as Array<{ name: string; sheetUrl?: string }> | null,
      stageFigureCards: data.stageFigureCards as Array<{ name: string; cardUrl?: string }> | null,
      stageLooks: data.stageLooks as Array<{ name: string }> | null,
    }
  })
  const assetSnap = await db.collection('storyAssets').where('userId', '==', userId).limit(2500).get()
  const assets = assetSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }) as StoryLibraryAsset)

  const before = visibleCharacterTiles(assets)
  console.log(`Katalog vorher: ${before.length} sichtbare Figuren-Kacheln`)
  for (const item of before) console.log(`  ${item.name} ${item.id}`)

  const newestLive = newestSheetsByName(dialogs)
  const simulated = [...assets]
  const created: string[] = []
  for (const pick of newestLive.values()) {
    if (simulated.some((asset) => asset.type === 'character' && (asset.tags ?? []).includes(FIGURE_CARD_TAG) && asset.name.toLowerCase() === pick.name.toLowerCase())) {
      continue
    }
    created.push(pick.name)
    simulated.unshift({
      id: `sim-${pick.name}`,
      type: 'character',
      name: pick.name,
      imageUrl: pick.sheetUrl,
      tags: [FIGURE_CARD_TAG, 'standing-front'],
      createdAt: pick.updatedAt || '2026-12-20T00:00:00.000Z',
    })
  }
  const after = visibleCharacterTiles(simulated)
  console.log(`Katalog nachher (Simulation, nichts geschrieben): ${after.length} Kacheln, neu aus Bogen: ${created.join(', ') || '—'}`)
  for (const item of after) {
    const n = dialogs.filter((dialog) => {
      const names = [
        ...(dialog.filmInventory?.people ?? []).map((person) => person.name),
        ...(dialog.stageFigures ?? []).map((sheet) => sheet.name),
        ...(dialog.stageFigureCards ?? []).map((entry) => entry.name),
      ]
      return names.some((name) => name.trim().toLowerCase() === item.name.trim().toLowerCase())
    }).length
    console.log(`  ${item.name} in ${n} Geschichten`)
  }

  const missing = NEED_CARDS.filter(
    (name) => !after.some((item) => item.name.trim().toLowerCase() === name.trim().toLowerCase()),
  )
  if (missing.length) fail(`Karten fehlen für: ${missing.join(', ')}`)
  const youthNames = [
    ...((youthData.filmInventory as { people?: Array<{ name: string }> } | undefined)?.people ?? []).map((p) => p.name),
    ...youthSheets.map((sheet) => sheet.name ?? ''),
  ]
  console.log(`Jugendliche Figuren: ${[...new Set(youthNames.filter(Boolean))].join(', ')}`)
  console.log('Live-Prüfung nur gelesen, nichts an den Geschichten des Benutzers geändert.')
}

void live().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
