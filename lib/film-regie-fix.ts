/**
 * Regie mit Werkzeugkiste: planen (ein Text-Aufruf mit Blick auf die Bilder) und Schritt für Schritt ausführen.
 */

import { randomUUID } from 'crypto'
import sharp from 'sharp'
import { regieJsonWithModel } from './ai.js'
import { fetchImageBuffer } from './film-image-parts.js'
import { paintGeminiParts } from './film-stills.js'
import { updateDialog, type UserProfile } from './firestore.js'
import {
  acceptStageSceneBase,
  beautifyFilmStage,
  clearFilmStageStamm,
  discardStageSceneBase,
  loadOwnedBoard,
  placeOf,
  savePanelPatch,
  sceneMasterOf,
  uploadPng,
} from './film-stage-beautify.js'
import { paintFilmView } from './film-blickwinkel.js'
import { measureScenePeople } from './film-stage-scene.js'
import { matchColorsTo } from './film-color-match.js'
import { drawFigureCard } from './film-figure-card.js'
import { drawStageRoom } from './film-stage-rooms.js'
import { storyFigureNames } from './film-figure-sheet.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { appearanceText } from '../shared/film-figure-look.js'
import { figureCardOf } from '../shared/film-figure-card.js'
import { sameFigureName } from '../shared/film-figure-sheet.js'
import { lineStoryText } from '../shared/film-dialog-native.js'
import { stageCatalog } from '../shared/film-stage-places.js'
import { drawnRoomRef, roomStammUrl } from '../shared/film-stage-rooms.js'
import { stageSceneGroups, watchBase } from '../shared/film-stage-scene.js'
import { scenePlanRows } from '../shared/film-stage-plan.js'
import { viewShotsOf, writeViewShot } from '../shared/film-blickwinkel.js'
import { shoulderParts } from '../shared/film-stage-beautify.js'
import { stillEditImageErrorDe } from '../shared/film-still-pack.js'
import { isRegieReport } from '../shared/film-regie-aufsicht.js'
import { isOwnStorageUrl } from '../shared/film-slides.js'
import type { FilmStoryboard, FilmStoryboardPanel } from '../shared/film-storyboard.js'
import type { Dialog } from '../shared/types.js'
import {
  parseRegieFixAnswer,
  regiePendingOf,
  REGIE_FIX_PLAN_RAPPEN,
  REGIE_FIX_SYSTEM,
  type RegieFixPlan,
  type RegieFixStep,
  type RegieFixTarget,
  type RegieFixWorld,
} from '../shared/film-regie-fix.js'

type Img = { mimeType: string; data: string }

function holderOf(dialog: Dialog, board: FilmStoryboard, panelId: string): FilmStoryboardPanel | undefined {
  const master = sceneMasterOf(dialog, board, panelId)
  if (!master) return undefined
  return watchBase(dialog, board, master.id)?.holder ?? master
}

/** Was im Moment als Grundbild zu sehen ist: der Vorschlag, sonst das übernommene. */
function shownBaseUrl(holder: FilmStoryboardPanel | undefined): string {
  return holder?.stageSceneBasePendingUrl?.trim() || holder?.stageSceneBaseUrl?.trim() || ''
}

function cardUrl(dialog: Dialog, name: string): string {
  return figureCardOf(dialog.stageFigureCards, name)?.cardUrl?.trim() ?? ''
}

async function small(url: string, width = 768): Promise<Img | null> {
  if (!url) return null
  const got = await fetchImageBuffer(url, 15_000)
  if (!got) return null
  const buffer = await sharp(got.buffer).resize({ width, withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer()
  return { mimeType: 'image/jpeg', data: buffer.toString('base64') }
}

function worldOf(dialog: Dialog, board: FilmStoryboard): RegieFixWorld {
  const pictures = new Map<string, Set<string>>()
  for (const group of stageSceneGroups(dialog, board)) {
    const masterId = group.panelIds[0]
    if (!masterId) continue
    const holder = holderOf(dialog, board, masterId)
    pictures.set(masterId, new Set(viewShotsOf(holder).map((view) => view.id)))
  }
  return {
    figures: storyFigureNames(dialog, board),
    placeKeys: stageCatalog(dialog).map((place) => place.key),
    pictures,
  }
}

/** Übersicht für die Regie: Drehbuch, Figuren, Orte, Bilder. */
function overview(dialog: Dialog, board: FilmStoryboard): string {
  const script = (dialog.sections ?? [])
    .map((section, index) => {
      const lines = section.lines
        .map((line) => {
          const said = lineStoryText(line)
          return said ? `${line.speaker ? `${line.speaker}: ` : ''}${said}` : ''
        })
        .filter(Boolean)
        .join('\n')
      return `## Szene ${index + 1}${section.title ? `: ${section.title}` : ''}\n${lines}`
    })
    .join('\n\n')
    .slice(0, 9000)
  const figures = storyFigureNames(dialog, board)
    .map((name) => {
      const look = appearanceText(dialog, name).trim() || '(kein Aussehen)'
      const clothing = figureCardOf(dialog.stageFigureCards, name)?.clothing?.trim()
      const wear = clothing ? ` · Kleidung in dieser Folge (gilt vor den Kleidern im Aussehen): ${clothing}` : ''
      return `- ${name}: ${look}${wear} · Karte: ${cardUrl(dialog, name) ? 'ja' : 'nein'}`
    })
    .join('\n')
  const places = stageCatalog(dialog)
    .map((place) => {
      const room = drawnRoomRef(dialog.stageRooms, place.key)
      return `- ${place.key}: ${place.label} · gezeichnet: ${room.url ? (room.isStamm ? 'ja, Stammbild aus einem Grundbild' : 'ja') : 'nein'}`
    })
    .join('\n')
  const rows = scenePlanRows(dialog, board).rows
  const pictures = stageSceneGroups(dialog, board)
    .map((group, index) => {
      const masterId = group.panelIds[0] ?? ''
      const holder = holderOf(dialog, board, masterId)
      if (!holder) return ''
      const row = rows.find((item) => item.panelId === masterId)
      const who = row?.people.map((person) => person.name).join(', ') || '–'
      const views = viewShotsOf(holder)
        .filter((view) => !view.stop)
        .map((view) => `  - Blickwinkel viewId=${view.id}: ${view.label} · Personen: ${view.people.join(', ') || '–'} · gemalt: ${view.url ? 'ja' : 'nein'}`)
        .join('\n')
      return `- Bild ${index + 1} panelId=${masterId}: Ort ${placeOf(dialog, board, holder).label} · Personen: ${who} · Grundbild: ${shownBaseUrl(holder) ? 'ja' : 'nein'}${views ? `\n${views}` : ''}`
    })
    .filter(Boolean)
    .join('\n')
  const brief = (dialog.creationPrompt || dialog.filmPrompt || '').trim().slice(0, 1200)
  return [
    brief ? `Auftrag der Geschichte:\n${brief}` : '',
    `Drehbuch:\n${script}`,
    `Figuren:\n${figures || '–'}`,
    `Orte:\n${places || '–'}`,
    `Bilder:\n${pictures || '–'}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

/** Ziel, Kritik und die Bilder, die die Regie anschauen soll. */
async function targetPart(
  dialog: Dialog,
  board: FilmStoryboard,
  target: RegieFixTarget,
): Promise<{ line: string; images: Img[]; labels: string[] }> {
  const images: Img[] = []
  const labels: string[] = []
  const add = async (url: string, label: string, width?: number) => {
    if (images.length >= 6) return
    const img = await small(url, width)
    if (!img) return
    images.push(img)
    labels.push(`Bild ${images.length}: ${label}`)
  }
  const addCards = async (people: string[]) => {
    for (const name of people) {
      const url = cardUrl(dialog, name)
      if (url) await add(url, `Figurenkarte von ${name}`, 512)
    }
  }
  if (target.kind === 'grundbild' || target.kind === 'blickwinkel') {
    const holder = holderOf(dialog, board, target.panelId)
    const masterId = sceneMasterOf(dialog, board, target.panelId)?.id ?? target.panelId
    const row = scenePlanRows(dialog, board).rows.find((item) => item.panelId === masterId)
    const people = row?.people.map((person) => person.name) ?? []
    if (target.kind === 'grundbild') {
      await add(shownBaseUrl(holder), `das Grundbild panelId=${masterId}, um das es geht`, 1024)
      await addCards(people)
      return { line: `Es geht um das Grundbild panelId=${masterId}.`, images, labels }
    }
    const view = viewShotsOf(holder).find((item) => item.id === target.viewId)
    await add(view?.url ?? '', `der Blickwinkel viewId=${target.viewId}, um den es geht`, 1024)
    await add(shownBaseUrl(holder), `das Grundbild derselben Szene`, 768)
    await addCards(view?.people.length ? view.people : people)
    return { line: `Es geht um den Blickwinkel viewId=${target.viewId} in Bild panelId=${masterId}.`, images, labels }
  }
  if (target.kind === 'figur') {
    await addCards([target.name])
    return { line: `Es geht um die Figur ${target.name}.`, images, labels }
  }
  if (target.kind === 'raum') {
    await add(drawnRoomRef(dialog.stageRooms, target.placeKey).url, `der Raum ${target.placeKey}`, 1024)
    return { line: `Es geht um den Raum placeKey=${target.placeKey}.`, images, labels }
  }
  await addCards(storyFigureNames(dialog, board).slice(0, 5))
  return { line: 'Es geht um einen Befund der Regie (unten).', images, labels }
}

function findingText(dialog: Dialog, findingId: string): string {
  const report = isRegieReport(dialog.regieReport) ? dialog.regieReport : null
  const item = report?.corrections.find((entry) => entry.id === findingId)
  if (!item) throw new Error('Diesen Befund gibt es nicht mehr.')
  return item.warum
}

export async function planRegieFix(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  target: RegieFixTarget,
  note: string,
): Promise<{ plan: RegieFixPlan }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const critique =
    target.kind === 'befund'
      ? `Dein eigener Befund: ${findingText(dialog, target.findingId)}${note.trim() ? `\nDazu die Person: ${note.trim()}` : ''}`
      : `Die Person sagt: ${note.trim()}`
  if (!critique.trim()) throw new Error('Schreib, was nicht stimmt.')
  const part = await targetPart(dialog, board, target)
  const user = [
    overview(dialog, board),
    `---\n${part.line}`,
    part.labels.length ? `Angehängt:\n${part.labels.join('\n')}` : 'Keine Bilder angehängt.',
    critique.slice(0, 1500),
  ].join('\n\n')
  const { value } = await regieJsonWithModel<unknown>(REGIE_FIX_SYSTEM, user, part.images, {
    temperature: 0.3,
    timeoutMs: TEXT_AI_TIMEOUT_MS,
    timeoutMessage: 'Die Regie hat zu lange überlegt. Bitte noch einmal.',
  })
  const parsed = parseRegieFixAnswer(value, worldOf(dialog, board))
  return { plan: { ...parsed, planRappen: REGIE_FIX_PLAN_RAPPEN } }
}

/** Das gezeigte Bild nur ändern: altes Bild als Vorlage, Karten der genannten Personen dazu. */
async function editPicture(
  dialog: Dialog,
  board: FilmStoryboard,
  step: Extract<RegieFixStep, { tool: 'bild_aendern' }>,
): Promise<Buffer> {
  const holder = holderOf(dialog, board, step.panelId)
  const view = step.viewId ? viewShotsOf(holder).find((item) => item.id === step.viewId) : undefined
  const sourceUrl = step.viewId ? view?.url?.trim() ?? '' : shownBaseUrl(holder)
  if (!sourceUrl) throw new Error('Dieses Bild ist noch nicht gemalt. Die Regie kann es nur neu malen.')
  const source = await fetchImageBuffer(sourceUrl, 15_000)
  if (!source) throw new Error('Das alte Bild lässt sich nicht lesen.')
  const width = (await sharp(source.buffer).metadata().catch(() => ({ width: 0 }))).width ?? 0
  const sourceSmall = await sharp(source.buffer).resize({ width: 2048, withoutEnlargement: true }).png().toBuffer()
  const fresh = step.ohneVorlage === true
  const images: Array<{ preface: string; mimeType: string; data: string }> = [
    {
      preface: fresh
        ? 'STYLE AND CAST REFERENCE: the earlier picture of this moment. Take only the drawing style and how the people look from it. Do NOT copy its layout, camera, light, colours or background.'
        : 'PICTURE TO EDIT. Keep its layout, camera, place, light, style and where everyone stands. Change only what the instruction says.',
      mimeType: 'image/png',
      data: sourceSmall.toString('base64'),
    },
  ]
  // Die Bild-KI nimmt höchstens 4 Bilder: das Bild selbst, dann angehängte Vorlagen, dann Figurenkarten.
  const ownRefs = (step.vorlagen ?? []).filter(isOwnStorageUrl).slice(0, 3)
  const cardSlots = Math.max(0, 3 - ownRefs.length)
  for (const name of step.figuren.slice(0, cardSlots)) {
    const url = cardUrl(dialog, name)
    if (!url) continue
    const got = await fetchImageBuffer(url, 15_000)
    if (!got) continue
    const card = await sharp(got.buffer).resize({ width: 1024, withoutEnlargement: true }).png().toBuffer()
    images.push({
      preface: `FIGURE CARD of ${name}: how ${name} looks now (face, hair, age, body). ${name} in the picture must match this card. Keep the pose and clothes of the picture unless the instruction says otherwise.`,
      mimeType: 'image/png',
      data: card.toString('base64'),
    })
  }
  let reference = 0
  for (const url of ownRefs) {
    const got = await fetchImageBuffer(url, 15_000)
    if (!got) continue
    const small = await sharp(got.buffer).resize({ width: 1024, withoutEnlargement: true }).png().toBuffer()
    reference += 1
    images.push({
      preface: `REFERENCE ${reference}: use it only for what the instruction takes from it. It is not the picture to edit.`,
      mimeType: 'image/png',
      data: small.toString('base64'),
    })
  }
  const prompt = fresh
    ? `Paint a new picture in the same drawing style, same aspect ratio. ${step.auftrag} The new picture follows this instruction, even if it looks very different from the reference (other light, darkness, framing).`
    : `Edit the first picture. ${step.auftrag} Change nothing else. Keep the exact colours, white balance and brightness of the first picture.`
  try {
    const painted = await paintGeminiParts(shoulderParts({ prompt, images }), width > 1600 ? '4K' : '2K')
    // Ein neues Bild darf anders aussehen (z. B. ganz dunkel): keine Farben vom alten Bild übernehmen.
    if (fresh) return painted
    // Die Bild-KI kippt beim Ändern ins Violett-Rosa; über mehrere Änderungen summiert sich das.
    return await matchColorsTo(painted, source.buffer)
  } catch (err) {
    throw new Error(stillEditImageErrorDe(err), { cause: err })
  }
}

export async function runRegieStep(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  step: RegieFixStep,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  if (step.tool === 'aussehen') {
    const { dialog } = await loadOwnedBoard(dialogId, userId, profile)
    const looks = (dialog.stageLooks ?? []).map((item) => ({ ...item }))
    const index = looks.findIndex((item) => sameFigureName(item.name, step.name))
    if (index >= 0) looks[index] = { name: looks[index]!.name, appearance: step.appearance }
    else looks.push({ name: step.name, appearance: step.appearance })
    await updateDialog(dialogId, userId, { stageLooks: looks }, profile)
    return loadOwnedBoard(dialogId, userId, profile)
  }
  if (step.tool === 'figur') return drawFigureCard(dialogId, userId, step.name, profile, step.auftrag || undefined)
  if (step.tool === 'raum') {
    const drawn = await drawStageRoom(dialogId, userId, step.placeKey, profile, step.auftrag || undefined)
    // Ein Stammbild ginge sonst weiter vor: der neue Raum soll gelten.
    if (!roomStammUrl(drawn.dialog.stageRooms, step.placeKey)) return drawn
    return clearFilmStageStamm(dialogId, userId, step.placeKey, profile)
  }
  if (step.tool === 'bild_neu') {
    if (step.viewId) {
      const viewId = step.viewId
      const before = await loadOwnedBoard(dialogId, userId, profile)
      const holderBefore = holderOf(before.dialog, before.board, step.panelId)
      const oldView = viewShotsOf(holderBefore).find((item) => item.id === viewId)
      const oldUrl = oldView?.previousUrl || oldView?.url || ''
      const done = await paintFilmView(dialogId, userId, step.panelId, viewId, profile, step.auftrag)
      const holderAfter = holderOf(done.dialog, done.board, step.panelId)
      const fresh = viewShotsOf(holderAfter).find((item) => item.id === viewId)
      if (!oldUrl || !holderAfter || !fresh?.url || fresh.url === oldUrl) return { dialog: done.dialog, board: done.board }
      // Wie bei «ändern»: das alte Bild bleibt, bis die Person übernimmt.
      return savePanelPatch(dialogId, userId, holderAfter.id, profile, (panel) => ({
        stageViewShots: writeViewShot(viewShotsOf(panel), viewId, { previousUrl: oldUrl }),
      }))
    }
    const done = await beautifyFilmStage(dialogId, userId, step.panelId, profile, true, step.auftrag)
    return { dialog: done.dialog, board: done.board }
  }
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const holder = holderOf(dialog, board, step.panelId)
  if (!holder) throw new Error('Dieses Bild gibt es nicht.')
  const painted = await editPicture(dialog, board, step)
  const url = await uploadPng(painted, `film-stills/${dialogId}/regie-${randomUUID()}.png`)
  const order = dialog.sections.flatMap((section) => section.lines.map((line) => line.id))
  const only = (Array.isArray(step.nurZeilen) ? step.nurZeilen : [])
    .filter((id): id is string => typeof id === 'string' && order.includes(id))
    .sort((a, b) => order.indexOf(a) - order.indexOf(b))
  if (step.viewId) {
    const viewId = step.viewId
    // Eigene Kopie: neu messen, wo die Personen stehen, damit die Kamera dorthin schaut.
    const isCopy = viewShotsOf(holder).some((item) => item.id === viewId && item.copy)
    const measured = isCopy ? await measureScenePeople(dialog, board, holder.id, url).catch(() => null) : null
    if (isCopy && only.length) {
      // Gilt die Änderung nur für einen Teil der Zeilen dieser Kopie, wird die Kopie dort geteilt:
      // Davor und danach bleibt das bisherige Bild (zum Beispiel Herr Brunner noch in der Tür).
      return savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => {
        let views = viewShotsOf(fresh)
        const old = views.find((item) => item.id === viewId)
        if (!old?.url) return { stageViewShots: views }
        const start = order.indexOf(old.lineId)
        const holdsAfter = views
          .filter((item) => item.hold && item.id !== old.id)
          .map((item) => order.indexOf(item.lineId))
          .filter((at) => at > start)
        const end = holdsAfter.length ? Math.min(...holdsAfter) : order.length
        const first = Math.max(order.indexOf(only[0]!), start)
        const last = Math.min(order.indexOf(only[only.length - 1]!), end - 1)
        const boxes = measured ? { peopleBoxes: measured.boxes, thingBoxes: measured.thingBoxes } : { peopleBoxes: undefined }
        const oldPart = {
          art: old.art,
          people: old.people,
          label: 'Eigene Kopie (Regie)',
          camera: '',
          hold: true,
          copy: true,
          ...(old.peopleBoxes ? { peopleBoxes: old.peopleBoxes } : {}),
          ...(old.thingBoxes ? { thingBoxes: old.thingBoxes } : {}),
        }
        if (first <= start) {
          views = writeViewShot(views, viewId, { url, failed: false, previousUrl: old.previousUrl || old.url, ...boxes })
        } else {
          views = [
            ...views,
            { id: `kopie-${randomUUID()}`, lineId: order[first]!, ...oldPart, url, previousUrl: old.url, ...boxes },
          ]
        }
        // Nach den geänderten Zeilen wieder das bisherige Bild, bis die Kopie ohnehin endet.
        if (last + 1 < end && !views.some((item) => item.hold && order.indexOf(item.lineId) === last + 1)) {
          views = [...views, { id: `kopie-${randomUUID()}`, lineId: order[last + 1]!, ...oldPart, url: old.url }]
        }
        return { stageViewShots: views }
      })
    }
    return savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => {
      const old = viewShotsOf(fresh).find((item) => item.id === viewId)
      // Das alte Bild merken, damit «Verwerfen» es zurückholen kann (nur das erste, nicht jede Zwischenstufe).
      const previousUrl = old?.previousUrl || old?.url
      const boxes = measured ? { peopleBoxes: measured.boxes, thingBoxes: measured.thingBoxes } : isCopy ? { peopleBoxes: undefined } : {}
      return { stageViewShots: writeViewShot(viewShotsOf(fresh), viewId, { url, failed: false, previousUrl, ...boxes }) }
    })
  }
  // Nur hier: Diese Zeilen bekommen eine eigene Kopie, das Grundbild bleibt für die anderen Stellen.
  if (only.length) {
    const first = only[0]!
    const next = order[order.indexOf(only[only.length - 1]!) + 1]
    const measured = await measureScenePeople(dialog, board, holder.id, url).catch(() => null)
    return savePanelPatch(dialogId, userId, holder.id, profile, (fresh) => {
      let views = viewShotsOf(fresh)
      const old = views.find((item) => item.copy && item.lineId === first)
      const copyId = old?.id ?? `kopie-${randomUUID()}`
      let stopId = old?.stopId
      // Ab der Zeile danach wieder das Grundbild, ausser dort beginnt schon ein anderes Bild.
      if (!stopId && next && !views.some((item) => item.hold && item.lineId === next)) {
        stopId = `halt-${randomUUID()}`
        views = [
          ...views,
          { id: stopId, lineId: next, art: 'schulter', people: [], label: 'Ab hier wieder das Grundbild', camera: '', hold: true, stop: true },
        ]
      }
      const copy: StageViewShot = {
        id: copyId,
        lineId: first,
        art: 'schulter',
        people: [],
        label: 'Eigene Kopie (Regie)',
        camera: '',
        url,
        hold: true,
        copy: true,
        previousUrl: old?.previousUrl || shownBaseUrl(fresh),
        ...(stopId ? { stopId } : {}),
        ...(measured ? { peopleBoxes: measured.boxes, thingBoxes: measured.thingBoxes } : {}),
      }
      views = old ? views.map((item) => (item.id === copyId ? copy : item)) : [...views, copy]
      return { stageViewShots: views }
    })
  }
  // Grundbild: als Vorschlag, die Person übernimmt oder verwirft wie gewohnt.
  return savePanelPatch(dialogId, userId, holder.id, profile, () => ({ stageSceneBasePendingUrl: url }))
}

/** Neues Bild der Regie übernehmen oder verwerfen. */
export async function settleRegiePicture(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  target: RegieFixTarget,
  keep: boolean,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog, board } = await loadOwnedBoard(dialogId, userId, profile)
  const pending = regiePendingOf(dialog, board, target)
  if (!pending) return { dialog, board }
  if (target.kind === 'grundbild') {
    return keep
      ? acceptStageSceneBase(dialogId, userId, pending.holderId, profile)
      : discardStageSceneBase(dialogId, userId, pending.holderId, profile)
  }
  if (target.kind !== 'blickwinkel') return { dialog, board }
  const viewId = target.viewId
  return savePanelPatch(dialogId, userId, pending.holderId, profile, (fresh) => {
    const old = viewShotsOf(fresh).find((item) => item.id === viewId)
    // Eigene Kopie verworfen: Kopie und ihre Marke fallen weg, dort gilt wieder das Grundbild.
    if (!keep && old?.copy) {
      return { stageViewShots: viewShotsOf(fresh).filter((item) => item.id !== viewId && item.id !== old.stopId) }
    }
    const patch = keep ? { previousUrl: undefined } : { url: old?.previousUrl || old?.url, previousUrl: undefined }
    return { stageViewShots: writeViewShot(viewShotsOf(fresh), viewId, patch) }
  })
}

/** Befund ist erledigt: keine Knöpfe mehr dazu. */
export async function markRegieFindingDone(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  findingId: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard }> {
  const { dialog } = await loadOwnedBoard(dialogId, userId, profile)
  const report = isRegieReport(dialog.regieReport) ? dialog.regieReport : null
  if (!report) return loadOwnedBoard(dialogId, userId, profile)
  const corrections = report.corrections.map((item) => (item.id === findingId ? { ...item, done: true } : item))
  await updateDialog(dialogId, userId, { regieReport: { ...report, corrections } }, profile)
  return loadOwnedBoard(dialogId, userId, profile)
}
