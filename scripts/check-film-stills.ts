/**
 * Standbilder Szene für Szene (ohne echte KI-Bilder).
 * Aufruf: npx tsx scripts/check-film-stills.ts
 */
import { readFileSync } from 'node:fs'
import { addRegieAttempt, REGIE_ATTEMPTS_MAX, setRegieAttemptVerdict } from '../shared/film-regie-plan.ts'
import {
  applyPanelStill,
  buildFilmStillPrompt,
  closeupCameraLine,
  insertCameraLine,
  closeupGenderLine,
  correctionIsFaceOnly,
  correctFromUrlForPanel,
  correctionRewritesPerson,
  filmStillLanguageEn,
  genderFromPictureNote,
  gazeLockEn,
  gazeNoteDe,
  panelsForScene,
  panelsNeedingStills,
  personNamedInCorrection,
  previousStillUrlInScene,
  referenceUrlsForPanel,
  replaceStillUrl,
  sceneContinuityBlock,
  sceneGrundbildPanel,
  sceneStillProgress,
  sceneWideStillUrl,
  seatingLockEn,
  seatingNoteDe,
  markLaterPanelsStaleAfterCorrection,
  stillAttachmentInstruction,
  stillLibraryHintDe,
  stillEditHintPriorityEn,
  stillReferencePack,
  stillTimeoutHintDe,
  situationLockEn,
  speakerIdentityUrl,
  STALE_STILL_NOTE_DE,
  STILL_EDIT_DIRECTOR_DE,
} from '../shared/film-stills.ts'
import { stillEditTimeoutHintDe } from '../shared/film-still-pack.ts'
import { genderFromKnownName, guessSpeakerGenderFromName } from '../lib/speaker-gender.ts'
import {
  buildSpeakerVoiceProfiles,
  getSpeakerVoice,
  resolveSpeakerGender,
  ttsDeliveryForSpeaker,
} from '../lib/speaker-voice.ts'
import {
  buildBoardFromDrafts,
  draftPanelsFromDialog,
  panelAddressee,
  lineNativeDe,
  panelDialogueLines,
  panelSpeakLines,
  planBoardWithoutAi,
  scenePlayBeats,
  scenePreviewBeats,
} from '../shared/film-storyboard.ts'
import {
  closeupCropBox,
  closeupKontextPrompt,
  closeupSpaceLine,
  seatSideFromX,
} from '../shared/film-closeup-space.ts'
import { lookForCharacterName } from '../shared/story-character-looks.ts'
import { isImageGenPath } from '../shared/api-timeout.ts'
import type { Dialog } from '../shared/types.ts'
import type { StoryLibraryAsset } from '../shared/story-types.ts'

function fail(msg: string): never {
  console.error(`FAIL: ${msg}`)
  process.exit(1)
}

if (!isImageGenPath('/film-storyboard-still')) fail('Standbild-Route muss als Bild-Wartezeit gelten')
if (!isImageGenPath('/film-storyboard-sketch')) fail('Skizze bleibt Bild-Route')

const julien: StoryLibraryAsset = {
  id: 'lib-julien',
  type: 'character',
  name: 'Julien',
  imageUrl: 'https://example.com/julien.png',
  tags: ['standing-front'],
  legPoseId: 'standing',
  headAngleId: 'front',
  armPoseId: 'relaxed',
  createdAt: '2026-01-01',
}

const park: StoryLibraryAsset = {
  id: 'lib-park',
  type: 'environment',
  name: 'Park',
  description: 'Park Bank',
  imageUrl: 'https://example.com/park.png',
  tags: ['park'],
  createdAt: '2026-01-01',
}

const dialog: Dialog = {
  id: 'd1',
  userId: 'u1',
  title: 'Le Cadeau Malentendu',
  sourceLanguage: 'de',
  targetLanguage: 'fr',
  length: 'short',
  imageDirection: 'Park',
  sections: [
    {
      id: 's1',
      title: 'La Chasse aux Cadeaux',
      lines: [
        {
          id: 'l1',
          speaker: 'Julien',
          text: 'Ein Geschenk!',
          cueImage: 'Julien steht im Park',
          nativeText: 'Un cadeau !',
          birkenbihl: [{ text: 'Ein Geschenk!', translation: 'Un cadeau !' }],
        },
        { id: 'l2', speaker: 'Julien', text: 'Ich winke.', cueImage: 'Julien winkt' },
      ],
    },
    {
      id: 's2',
      title: 'Szene 2',
      lines: [{ id: 'l3', speaker: 'Tara', text: 'Hallo', cueImage: 'Tara steht' }],
    },
  ],
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
}

const board = planBoardWithoutAi(dialog, [julien, park])
const scene1 = board.scenes[0]
if (!scene1) fail('Szene 1 fehlt')
const s1 = panelsForScene(board, scene1.id)
if (s1.length < 1) fail('Szene 1 braucht Bilder')
const scene2Id = board.scenes[1]?.id
if (scene2Id && panelsForScene(board, scene2Id).some((p) => s1.some((x) => x.id === p.id))) {
  fail('Szenen dürfen sich nicht mischen')
}

const prompt = buildFilmStillPrompt({
  caption: s1[0]!.caption,
  imageCue: s1[0]!.imageCue,
  settingHint: s1[0]!.settingHint,
  expressionHint: s1[0]!.expressionHint,
  sceneTitle: scene1.title,
  styleId: 'illustration-lebendig',
  names: ['Julien'],
  poseHints: ['Julien: Stehen'],
  hasLibraryRefs: true,
  targetLanguage: 'fr',
  beatIndex: 2,
  beatTotal: 5,
})
if (!prompt.toLowerCase().includes('still')) fail('Prompt muss Standbild sagen')
if (!prompt.includes('graphic novel') && !prompt.includes('watercolor')) {
  fail('Prompt muss den Stil tragen')
}
if (!prompt.toLowerCase().includes('exact person') && !prompt.toLowerCase().includes('keep')) {
  fail('Prompt muss die Figur festhalten')
}
if (filmStillLanguageEn('fr') !== 'French') fail('Französisch im Bild-Prompt')
if (!prompt.includes('French')) fail('Schilder und Prospekt müssen auf Französisch sein')
if (!/in-world text|stall labels|prospectus/i.test(prompt)) {
  fail('Prompt muss sichtbaren Text in der Szene erlauben (Schilder, Prospekt)')
}
if (!prompt.includes('Ignore any earlier')) {
  fail('Stil-Regel «kein Text» muss für Schilder aufgehoben werden')
}
if (!prompt.includes('Bratwurst') || !prompt.includes('Glühwein')) {
  fail('Prompt muss deutsche Stand-Schilder (Bratwurst/Glühwein) verbieten')
}
if (!prompt.toLowerCase().includes('collage') && !prompt.toLowerCase().includes('cut-out') && !prompt.toLowerCase().includes('into that exact room')) {
  fail('Prompt muss Collage/Freisteller-Kleben verbieten')
}
if (!prompt.toLowerCase().includes('different') && !prompt.toLowerCase().includes('must look different')) {
  fail('Jedes Bild muss ein neuer Moment sein')
}
if (!prompt.includes('moment 2 of 5')) fail('Prompt muss Bild 2 von 5 als eigenen Moment nennen')
if (!prompt.toLowerCase().includes('identity plates') && !prompt.toLowerCase().includes('into that exact room') && !prompt.toLowerCase().includes('matching the dialogue')) {
  fail('Prompt muss Figuren in den Raum malen, nicht als Sticker kleben')
}
if (!prompt.toLowerCase().includes('hips on the seat')) {
  fail('Prompt muss Sitzen auf dem Möbel verlangen, nicht davor kleben')
}
const closePrompt = buildFilmStillPrompt({
  caption: 'Khan spricht',
  imageCue: 'Nahaufnahme Khan',
  hasLibraryRefs: true,
  targetLanguage: 'fa',
  shot: 'closeup',
  closeupSpeaker: 'Khan',
  names: ['Khan'],
  speakerGender: 'male',
})
if (!closePrompt.toLowerCase().includes('close-up')) fail('Nahaufnahme muss Close-up verlangen')
if (!closePrompt.toLowerCase().includes('eyebrows')) fail('Nahaufnahme zeigt Augenbrauen')
if (!closePrompt.toLowerCase().includes('head and shoulders')) fail('Nahaufnahme ist Kopf und Schultern')
if (!closePrompt.toLowerCase().includes('cut-out') && !closePrompt.toLowerCase().includes('floating')) {
  fail('Nahaufnahme darf kein Freisteller-Torso sein')
}
if (!closePrompt.toLowerCase().includes('zoom') && !closePrompt.toLowerCase().includes('push-in')) {
  fail('Nahaufnahme zoomt in die Übersicht')
}
if (!closePrompt.toLowerCase().includes('empty room') && !closePrompt.toLowerCase().includes('emptied')) {
  fail('Nahaufnahme darf den Raum nicht leeren')
}
if (!closePrompt.toLowerCase().includes('giant') && !closePrompt.toLowerCase().includes('pasted')) {
  fail('Nahaufnahme darf keinen Riesenkopf über die Gruppe kleben')
}
if (!closePrompt.toLowerCase().includes('cropped screenshot') && !closePrompt.toLowerCase().includes('cut-out of the wide')) {
  fail('Nahaufnahme darf kein Ausschnitt des Weit-Bilds sein')
}
if (!closePrompt.toLowerCase().includes('same clothes') && !closePrompt.toLowerCase().includes('same face')) {
  fail('Nahaufnahme behält Gesicht und Kleidung')
}
if (!closePrompt.toLowerCase().includes('opaque') && !closePrompt.toLowerCase().includes('iris')) {
  fail('Nahaufnahme verlangt undurchsichtige Augen')
}
if (closePrompt.toLowerCase().includes('bokeh') || closePrompt.toLowerCase().includes('out-of-focus')) {
  fail('Nahaufnahme darf keinen unscharfen Studio-Hintergrund verlangen')
}
if (!closePrompt.toLowerCase().includes('this speaker is male')) fail('Khan bleibt männlich')
if (!closePrompt.toLowerCase().includes('turn') && !closePrompt.toLowerCase().includes('head toward')) {
  fail('Nahaufnahme verbietet nur den Kopf zur Linse drehen')
}
const kRight = closeupKontextPrompt({ speaker: 'Ramo', speakerX: 82, settingHint: 'Wohnzimmer' })
if (!kRight.toLowerCase().includes('move the camera')) fail('FLUX-Nahaufnahme versetzt die Kamera')
if (!kRight.toLowerCase().includes('left')) fail('Junge rechts: Kamera kommt von links')
if (!kRight.toLowerCase().includes('do not only turn')) fail('FLUX: nicht nur den Kopf drehen')
const kLeft = closeupKontextPrompt({ speaker: 'Schöme', speakerX: 18 })
if (!kLeft.toLowerCase().includes('right')) fail('Junge links: Kamera kommt von rechts')
const schoemePrompt = buildFilmStillPrompt({
  caption: 'Schöme spricht',
  imageCue: 'Nahaufnahme Schöme',
  hasLibraryRefs: true,
  targetLanguage: 'fa',
  shot: 'closeup',
  closeupSpeaker: 'Schöme',
  names: ['Schöme'],
})
if (!schoemePrompt.toLowerCase().includes('boy into a girl')) {
  fail('Ohne Geschlechtsangabe: nicht aus dem Namen ein Mädchen machen')
}
if (!closePrompt.toLowerCase().includes('3d room') && !closePrompt.toLowerCase().includes('behind this person')) {
  fail('Nahaufnahme kennt den Platz im Raum')
}
const schoemeBoy = buildFilmStillPrompt({
  caption: 'Schöme spricht',
  hasLibraryRefs: true,
  targetLanguage: 'fa',
  shot: 'closeup',
  closeupSpeaker: 'Schöme',
  names: ['Schöme'],
  speakerGender: 'male',
  speakerX: 22,
  settingHint: 'Küche, Tisch',
})
if (!schoemeBoy.toLowerCase().includes('this speaker is male')) fail('Schöme-Prompt: Junge')
if (!schoemeBoy.toLowerCase().includes('left')) fail('Schöme sitzt links im Raum')
const mimicPrompt = buildFilmStillPrompt({
  caption: 'Khan lacht',
  shot: 'closeup',
  closeupSpeaker: 'Khan',
  hasLibraryRefs: true,
  targetLanguage: 'fa',
  correctingExisting: true,
  stillCorrection: 'Only change facial muscles: freut sich',
})
if (!mimicPrompt.toLowerCase().includes('facial muscles') && !mimicPrompt.toLowerCase().includes('eyebrows')) {
  fail('Mimik ändert nur das Gesicht, nicht die ganze Nahaufnahme')
}

const fixPrompt = buildFilmStillPrompt({
  caption: 'Julien und Tara schauen in den Prospekt',
  imageCue: 'beide halten den Prospekt',
  hasLibraryRefs: true,
  targetLanguage: 'fr',
  stillCorrection: 'Prospekt fehlt, beide schauen in die Luft',
  correctingExisting: true,
})
if (!fixPrompt.includes('Prospekt fehlt')) fail('Korrektur-Notiz muss ins Bild')
if (!fixPrompt.toLowerCase().includes('current still')) {
  fail('Korrigieren muss das vorhandene Bild als Vorlage nehmen')
}

const refs = referenceUrlsForPanel(s1[0]!)
if (!refs.includes('https://example.com/julien.png')) fail('Julien-Foto aus Bibliothek als Vorlage')
if (!refs.includes('https://example.com/park.png')) fail('Park als Vorlage')
const sceneRefs = referenceUrlsForPanel(s1[0]!, 'https://example.com/prev.png')
if (sceneRefs[0] === 'https://example.com/prev.png') {
  fail('Nicht das vorige Standbild als Vorlage — sonst werden alle Bilder gleich')
}
if (sceneRefs[0] !== 'https://example.com/park.png') {
  fail('Zuerst der vollständige Raum, dann die Figuren')
}

const fixRefs = referenceUrlsForPanel(
  s1[0]!,
  'https://example.com/prev.png',
  'https://example.com/this-still.png',
)
if (fixRefs[0] !== 'https://example.com/this-still.png') {
  fail('Beim Korrigieren zuerst das aktuelle Standbild')
}

const closePanel = {
  ...s1[0]!,
  id: 'cu-test',
  shot: 'closeup' as const,
  closeupSpeaker: 'Julien',
}
const cuWithBg = {
  ...closePanel,
  placements: [{ ...closePanel.placements[0]!, imageUrl: 'https://example.com/julien.png' }],
  background: { ...closePanel.background, imageUrl: 'https://example.com/park.png', match: 'reuse' as const },
}
const cuRefs = referenceUrlsForPanel(
  cuWithBg,
  undefined,
  undefined,
  'https://example.com/wide.png',
)
if (cuRefs[0] !== 'https://example.com/wide.png') fail('Nahaufnahme zoomt zuerst in die Übersicht')
if (cuRefs.includes('https://example.com/park.png')) {
  fail('Nahaufnahme hängt nicht den ganzen Raum als Vorlage an')
}
if (!cuRefs.includes('https://example.com/julien.png')) {
  fail('Nahaufnahme hängt das Stammbild des Sprechers an (Gesicht und Kleidung)')
}
if (speakerIdentityUrl(cuWithBg) !== 'https://example.com/julien.png') {
  fail('Stammbild gehört zum Sprecher Julien')
}
const withWide = applyPanelStill(board, s1[0]!.id, 'https://example.com/wide.png', 'illustration-lebendig')
if (sceneWideStillUrl(withWide, closePanel) !== 'https://example.com/wide.png') {
  fail('Weit-Bild der Szene für die Nahaufnahme finden')
}

if (scene2Id) {
  const missingHint = stillLibraryHintDe(panelsForScene(board, scene2Id))
  if (!missingHint || !missingHint.toLowerCase().includes('bibliothek')) {
    fail('Fehlende Figur muss auf die Bibliothek zeigen')
  }
}

let progress = sceneStillProgress(s1)
if (progress.done !== 0) fail('Ohne stillUrl ist nichts fertig')
if (progress.total !== s1.length) fail('total = Anzahl Bilder der Szene')

const withStill = applyPanelStill(board, s1[0]!.id, 'https://example.com/still1.png', 'illustration-lebendig')
progress = sceneStillProgress(panelsForScene(withStill, scene1.id), 'illustration-lebendig')
if (progress.done !== 1) fail('Ein gespeichertes Standbild zählt')

const need = panelsNeedingStills(panelsForScene(withStill, scene1.id), 'illustration-lebendig')
if (need.some((p) => p.id === s1[0]!.id)) fail('Fertiges Bild nicht nochmal, ausser Stil wechselt')
if (need.length !== s1.length - 1) fail('Nur fehlende Bilder der Szene')

const otherStyle = panelsNeedingStills(panelsForScene(withStill, scene1.id), 'fotorealistisch')
if (!otherStyle.some((p) => p.id === s1[0]!.id)) fail('Anderer Stil → Bild neu')

const forceAll = panelsNeedingStills(panelsForScene(withStill, scene1.id), 'illustration-lebendig', true)
if (forceAll.length !== s1.length) fail('Nochmals erzeugen nimmt alle Bilder')

if (s1[1]) {
  const prev = previousStillUrlInScene(withStill, s1[1])
  if (prev !== 'https://example.com/still1.png') fail('Nächstes Bild darf das vorige Standbild sehen')
}

const kept = buildBoardFromDrafts(
  dialog,
  draftPanelsFromDialog(dialog),
  [julien, park],
  'rules',
  withStill,
)
const keptPanel = kept.panels.find((p) => p.id === s1[0]!.id)
if (keptPanel?.stillUrl !== 'https://example.com/still1.png') {
  fail('Standbild muss beim Neu-Planen bleiben')
}

const fresh = buildBoardFromDrafts(
  dialog,
  draftPanelsFromDialog(dialog),
  [julien, park],
  'rules',
)
const freshPanel = fresh.panels.find((p) => p.id === s1[0]!.id)
if (freshPanel?.stillUrl) fail('Vom Text neu darf keine alten Standbilder behalten')

const timeoutDe = stillTimeoutHintDe('Zeitlimit überschritten. Bitte nur ein Bild auf einmal generieren.')
if (!timeoutDe.includes('fertigen Bilder bleiben')) fail('Timeout-Text: fertige Bilder bleiben')
if (!timeoutDe.includes('Diese Szene erzeugen')) fail('Timeout-Text nennt den Knopf')
const packFail = stillTimeoutHintDe(
  'Die Drehbuch-KI hat den Packzettel nicht geliefert. Bitte noch einmal «Bild ändern».',
)
if (!packFail.includes('Bild ändern')) fail('Planner-Fehler bleibt «Bild ändern», nicht Szene erzeugen')
const editTimeout = stillEditTimeoutHintDe(
  'Zeitlimit überschritten. Bitte nur ein Bild auf einmal generieren.',
)
if (!editTimeout.includes('Bild ändern')) fail('Bild-ändern-Timeout nennt Bild ändern')
if (editTimeout.includes('Diese Szene erzeugen')) {
  fail('Bild-ändern-Timeout darf nicht Diese Szene erzeugen sagen')
}

{
  const hook = readFileSync('src/story/generateSceneStills.ts', 'utf8')
  const sceneReviewShared = readFileSync('shared/film-scene-review.ts', 'utf8')
  if (!hook.includes('SCENE_GENERATE_OVERALL_TIMEOUT_MS') || !hook.includes('sceneGenerateOverallTimeoutDe')) {
    fail('Szene erzeugen: Gesamt-Zeitlimit auf der Seite')
  }
  if (!hook.includes('sceneReviewProgressDe') || !sceneReviewShared.includes('Szene prüfen')) {
    fail('Gesamtschau: Fortschritt Szene prüfen X von Y')
  }
  if (!hook.includes('setSceneCompletion') || !hook.includes('runSceneReview(sceneId, panels')) {
    fail('Nach Ganze Szene neu: Abschluss-Satz und automatische Prüfung')
  }
  if (!hook.includes('SCENE_REVIEW_AUTO_MAX_MS')) fail('Gesamtschau nach Neuerzeugung: Zeitdeckel')
  const ux = readFileSync('src/story/FilmSceneGenerate.tsx', 'utf8')
  if (!ux.includes('film-scene-completion') || !ux.includes('Weiter')) {
    fail('Nach dem Lauf: Abschluss-Kasten mit Weiter-Knopf')
  }
}

const talk = panelDialogueLines(s1[0]!, dialog)
if (
  !talk.some(
    (l) =>
      l.speaker === 'Julien' && Boolean((l.nativeDe || l.text || '').trim()),
  )
) {
  fail('Unter dem Bild muss der Dialog stehen (Sprecher + Text)')
}
if (!talk.some((l) => l.nativeDe?.includes('cadeau'))) {
  fail('Unter der Zielsprache die Übersetzung zeigen')
}
const biOnly = {
  id: 'bx',
  speaker: 'Ubai',
  text: 'خسته‌ام',
  birkenbihl: [
    { text: 'خسته', translation: 'müde' },
    { text: 'ام', translation: 'ich-bin' },
  ],
}
if (lineNativeDe(biOnly)) {
  fail('Board darf Birkenbihl-Wortfolge nicht als Deutsch zeigen')
}
if (
  lineNativeDe({ ...biOnly, nativeText: 'Ubai ist müde.' }) !== 'Ubai ist müde.'
) {
  fail('Normale deutsche Übersetzung nutzen, mit lesbarem Namen')
}
const saladDe = biOnly.birkenbihl.map((w) => w.translation).join(' ')
if (lineNativeDe({ ...biOnly, nativeText: 'Ubai ist müde.' }) === saladDe) {
  fail('Deutsch-Schicht ist kein Birkenbihl-Wortsalat')
}
if (!talk.some((l) => l.birkenbihl?.length)) {
  fail('Birkenbihl kommt als eigenes Feld neben Deutsch und Zielsprache')
}
if (talk.some((l) => l.nativeDe && l.birkenbihl?.map((w) => w.text).join(' ') === l.nativeDe)) {
  fail('Deutsch-Schicht darf nicht die Zielwörter der Birkenbihl sein')
}
const layersUi = readFileSync(new URL('../src/components/LineLanguageLayers.tsx', import.meta.url), 'utf8')
if (layersUi.includes('(normale Sprache)')) fail('Board/Editor: Schild Deutsch, nicht Erklärung')
if (layersUi.includes('Zielsprache (')) fail('Board/Editor: Schild Zielsprache')
if (!/return 'Deutsch'\s*$/m.test(layersUi)) fail('Board/Editor: Schild Deutsch')
if (!layersUi.includes('>Birkenbihl<')) fail('Board/Editor: Schild Birkenbihl')
if (!/return 'Zielsprache'\s*$/m.test(layersUi)) fail('Board/Editor: Schild Zielsprache')
if (!layersUi.includes('>Lautschrift<')) fail('Board/Editor: Schild Lautschrift')
const spoken = panelSpeakLines(s1[0]!, dialog)
if (spoken[0]?.text === 'Ein Geschenk!') {
  fail('TTS darf Deutsch nicht als Zielsprache vorlesen — erst nach «Zielsprache machen»')
}
const beats = scenePreviewBeats(s1, dialog)
if (beats.length !== s1.length) fail('Vorschau: ein Takt pro Bild')
if (beats[0]?.lines[0] && beats[0].lines[0].speaker !== 'Julien') {
  fail('Vorschau-Takt trägt den Sprecher')
}

const keptCorrection = {
  ...withStill,
  panels: withStill.panels.map((p) =>
    p.id === s1[0]!.id ? { ...p, stillCorrection: 'Stand auf Französisch' } : p,
  ),
}
const replayed = buildBoardFromDrafts(
  dialog,
  draftPanelsFromDialog(dialog),
  [julien, park],
  'rules',
  keptCorrection,
)
const replayedPanel = replayed.panels.find((p) => p.id === s1[0]!.id)
if (replayedPanel?.stillCorrection !== 'Stand auf Französisch') {
  fail('Korrektur-Notiz muss beim Neu-Planen bleiben')
}

if (guessSpeakerGenderFromName('Schöme', 2) !== 'male') fail('Schöme ist ein Junge, kein Mädchen')
if (guessSpeakerGenderFromName('Ubai', 1) !== 'male') fail('Ubai ist männlich')
if (resolveSpeakerGender('Ubai', 1, undefined, { Ubai: { gender: 'female' } }) !== 'male') {
  fail('Ubai bleibt männlich, auch wenn eine alte Stimme weiblich gespeichert ist')
}
const ubaiDialog: Dialog = {
  ...dialog,
  targetLanguage: 'fa',
  sections: [
    { id: 's', title: 'x', lines: [{ id: 'u1', speaker: 'Ubai', text: 'سلام' }] },
  ],
  speakerVoices: { Ubai: { gender: 'female', voiceName: 'Kore' } },
  speakerProfiles: { Ubai: { gender: 'female', voiceName: 'Kore' } },
}
const ubaiVoice = getSpeakerVoice(ubaiDialog, 'Ubai')
if (ubaiVoice.gender !== 'male') fail('getSpeakerVoice: Ubai männlich')
if (/kore|aoede|leda/i.test(ubaiVoice.voiceName)) fail('Ubai darf keine Frauenstimme bekommen')
if (guessSpeakerGenderFromName('Shome', 0) !== 'male') fail('Shome = Schöme, männlich')
if (guessSpeakerGenderFromName('Khan', 0) !== 'male') fail('Khan ist männlich')
if (genderFromKnownName('Schöme') !== 'male') fail('Schöme ohne Index ist männlich')
const schomeDialog: Dialog = {
  ...dialog,
  targetLanguage: 'fa',
  sections: [
    {
      id: 's',
      title: 'x',
      lines: [
        { id: 'h1', speaker: 'Handlung', kind: 'action', text: 'Ramo füllt Wasser.' },
        { id: 's1', speaker: 'Schoeme', text: 'سلام' },
      ],
    },
  ],
  speakerProfiles: { Schöme: { gender: 'male', voiceName: 'Puck' } },
}
const schomeVoice = getSpeakerVoice(schomeDialog, 'Schoeme')
if (schomeVoice.voiceName !== 'Puck') fail('Zugeordnete Stimme gilt auch bei anderer Schreibweise')
const voicesBuilt = buildSpeakerVoiceProfiles({
  ...schomeDialog,
  speakerProfiles: undefined,
  sections: [
    {
      id: 's',
      title: 'x',
      lines: [
        { id: 'h1', speaker: 'Handlung', kind: 'action', text: 'Ramo füllt Wasser.' },
        { id: 'r1', speaker: 'Ramo', text: 'سلام' },
        { id: 'k1', speaker: 'Khan', text: 'سلام' },
      ],
    },
  ],
})
if (voicesBuilt.Handlung) fail('Handlung bekommt keine Stimme und keinen Slot')
if (!voicesBuilt.Ramo?.voiceName) fail('Ramo bekommt die erste Männerstimme')
const erzDialog: Dialog = {
  ...dialog,
  targetLanguage: 'fa',
  sections: [
    {
      id: 's',
      title: 'x',
      lines: [{ id: 'n1', speaker: 'Off', kind: 'action', text: 'Ramo hat Gäste.' }],
    },
  ],
  speakerProfiles: { Erzähler: { gender: 'male', voiceName: 'Charon' } },
}
if (getSpeakerVoice(erzDialog, 'Off').voiceName !== 'Charon') {
  fail('Erzähler-Stimme gilt auch für Off')
}
if (getSpeakerVoice(erzDialog, 'Narrator').voiceName !== 'Charon') {
  fail('Erzähler-Stimme gilt auch unter dem Namen Narrator')
}
if (/teenager|lively teenager|jugend/i.test(ttsDeliveryForSpeaker(erzDialog, 'Erzähler').stylePrompt)) {
  fail('Erzähler klingt nicht wie ein Kind')
}
if (genderFromKnownName('Xyzzy') !== undefined) fail('Unbekannter Name: Geschlecht nicht raten')
if (!lookForCharacterName('Schöme')?.identityLock.toLowerCase().includes('boy')) {
  fail('Schöme-Look sperrt den Jungen')
}
if (!lookForCharacterName('Shome')?.identityLock.toLowerCase().includes('boy')) {
  fail('Shome findet denselben Schöme-Look')
}
if (seatSideFromX(20) !== 'left' || seatSideFromX(80) !== 'right') fail('Platz links/rechts')
const leftBox = closeupCropBox(1920, 1080, 18, true)
const rightBox = closeupCropBox(1920, 1080, 82, true)
if (leftBox.left >= rightBox.left) fail('Zoom-Fenster folgt der Person')
if (Math.abs(leftBox.width / leftBox.height - 16 / 9) > 0.08) fail('Zoom bleibt 16:9')
if (!closeupGenderLine().toLowerCase().includes('boy into a girl')) {
  fail('Ohne Angabe nicht das Geschlecht aus dem Namen raten')
}

if (!correctionRewritesPerson('Schöme ist ein Mann')) fail('«ist ein Mann» wechselt die Person')
if (correctionRewritesPerson('Mund etwas offener')) fail('Nur Mimik ist kein Personenwechsel')
if (genderFromPictureNote('Schöme ist ein Mann') !== 'male') fail('Notiz: Schöme männlich')
if (genderFromPictureNote('kein Mädchen') !== 'male') fail('Notiz: kein Mädchen = Junge')
if (genderFromPictureNote('Mund etwas offener')) fail('Mimik setzt kein Geschlecht')

const manPrompt = buildFilmStillPrompt({
  caption: 'Schöme spricht',
  hasLibraryRefs: true,
  targetLanguage: 'fa',
  shot: 'closeup',
  closeupSpeaker: 'Schöme',
  names: ['Schöme'],
  speakerGender: 'male',
  correctingExisting: true,
  stillCorrection: 'Schöme ist ein Mann',
})
if (manPrompt.toLowerCase().includes('change only facial muscles')) {
  fail('Geschlecht wechseln darf das Gesicht nicht einfrieren')
}
if (!manPrompt.toLowerCase().includes('sex and face may change')) {
  fail('Geschlecht wechseln: Gesicht neu')
}
if (!manPrompt.toLowerCase().includes('this speaker is male')) fail('Geschlecht-Prompt: männlich')
if (!manPrompt.toLowerCase().includes('wrong-gender')) {
  fail('Geschlecht wechseln: altes Gesicht nicht behalten')
}
if (!manPrompt.toLowerCase().includes('cropped screenshot') && !manPrompt.toLowerCase().includes('new closer')) {
  fail('Geschlecht wechseln: neu filmen, nicht ausschneiden')
}
if (!manPrompt.toLowerCase().includes('push-in') && !manPrompt.toLowerCase().includes('zoom')) {
  fail('Geschlecht wechseln: Zoom in die Übersicht, kein neues Porträt')
}

const seatPeople = [
  { name: 'Schöme', x: 18, poseId: 'sitting' as const, poseHint: 'sitzt' },
  { name: 'Khan', x: 50, poseId: 'sitting' as const, poseHint: 'sitzt' },
  { name: 'Ubai', x: 82, poseId: 'sitting' as const, poseHint: 'sitzt' },
]
const seatEn = seatingLockEn(seatPeople)
if (!seatEn.toLowerCase().includes('schöme') || !seatEn.toLowerCase().includes('left')) {
  fail('Sitzplan: Schöme links')
}
if (!seatEn.toLowerCase().includes('stays in that seat')) fail('Sitzplan sperrt die Plätze')
const seatDe = seatingNoteDe(seatPeople)
if (!seatDe || !seatDe.includes('Schöme sitzt links') || !seatDe.includes('Khan sitzt in der Mitte')) {
  fail('Sitzplan auf Deutsch')
}
if (!gazeLockEn('Schöme', 'Khan').toLowerCase().includes('looks at khan')) {
  fail('Blick: Schöme schaut Khan an')
}
if (gazeNoteDe('Schöme', 'Khan') !== 'Schöme schaut Khan an') fail('Blick-Notiz Deutsch')
if (personNamedInCorrection('Schöme ist ein Mann', ['Khan', 'Schöme']) !== 'Schöme') {
  fail('Notiz nennt Schöme')
}
const contig = sceneContinuityBlock({
  placements: seatPeople,
  speaker: 'Schöme',
  addressee: 'Khan',
  genders: { Schöme: 'male', Khan: 'male', Ubai: 'male' },
  stillCorrection: 'Schöme ist ein Mann',
  hasGrundbild: true,
})
if (!contig.includes('GROUNDBILD')) fail('Kontinuität: Grundbild')
if (!contig.includes('SEATING')) fail('Kontinuität: Sitzplan')
if (!contig.includes('GAZE LOCK')) fail('Kontinuität: Blick')
if (!contig.includes('CAST LOCK')) fail('Kontinuität: wer wer ist')
if (!contig.toLowerCase().includes('male')) fail('Kontinuität: Schöme männlich')

const manAttach = stillAttachmentInstruction({
  correctingExisting: true,
  closeup: true,
  rewritePerson: true,
})
if (manAttach.toLowerCase().includes('exact people')) {
  fail('Anhang darf bei Geschlechtswechsel das Gesicht nicht sperren')
}
if (!manAttach.toLowerCase().includes('sex and face may change')) {
  fail('Anhang sagt: Gesicht darf neu sein')
}
if (!manAttach.toLowerCase().includes('empty') && !manAttach.toLowerCase().includes('giant')) {
  fail('Anhang: Raum nicht leeren, keinen Riesenkopf')
}
if (!manAttach.toLowerCase().includes('groundbild')) {
  fail('Anhang schickt den Ort mit')
}
if (manAttach.toLowerCase().includes('first a crop') || manAttach.toLowerCase().includes('used only as a map')) {
  fail('Anhang darf keinen Pixel-Ausschnitt als erstes Foto schicken')
}
if (!correctionIsFaceOnly('Mund etwas offener')) fail('Mund = nur Mimik')
if (!correctionIsFaceOnly('etwas fröhlicher')) fail('fröhlicher = nur Mimik, keine Wandfarbe')
if (correctionIsFaceOnly('Schöme ist ein Mann')) fail('Mann ist kein Mimik-Fix')
if (correctionIsFaceOnly('Kamera näher')) fail('Kamera näher ist keine Mimik')
if (!closeupCameraLine('Ramo').toLowerCase().includes('cropped screenshot')) {
  fail('Kamera-Zeile verbietet den Ausschnitt')
}
if (!closeupCameraLine('Ramo').toLowerCase().includes('empty room')) {
  fail('Kamera-Zeile: Raum bleibt besetzt')
}
if (!closeupCameraLine('Ramo').toLowerCase().includes('giant')) {
  fail('Kamera-Zeile: kein Riesenkopf über die Gruppe')
}
const spaceLine = closeupSpaceLine({ speaker: 'Ramo', settingHint: 'Wohnzimmer', speakerX: 20 })
if (spaceLine.toLowerCase().includes('camera zoom of that gathering')) {
  fail('Raumzeile darf den Ausschnitt nicht als Kamera ausgeben')
}
if (!spaceLine.toLowerCase().includes('wide groundbild') && !spaceLine.toLowerCase().includes('wide grundbild')) {
  fail('Raumzeile: erstes Foto ist das Weit-Bild')
}
if (!spaceLine.toLowerCase().includes('empty the room')) {
  fail('Raumzeile: niemand verschwindet')
}
const closeAttach = stillAttachmentInstruction({ correctingExisting: false, closeup: true })
if (closeAttach.toLowerCase().includes('first a crop')) {
  fail('Nahaufnahme-Anhang beginnt nicht mit dem Ausschnitt')
}
if (!closeAttach.toLowerCase().includes('wide groundbild') && !closeAttach.toLowerCase().includes('wide grundbild')) {
  fail('Nahaufnahme-Anhang: zuerst das ganze Grundbild')
}
if (!closeAttach.toLowerCase().includes('empty') || !closeAttach.toLowerCase().includes('giant')) {
  fail('Nahaufnahme-Anhang: nicht leeren, nicht Riesenkopf')
}
const mimicAttach = stillAttachmentInstruction({
  correctingExisting: true,
  closeup: true,
})
if (!mimicAttach.toLowerCase().includes('exact people')) {
  fail('Nur Mimik: vorhandenes Gesicht behalten')
}

const girlCu = {
  ...closePanel,
  id: 'cu-schoeme-girl',
  stillUrl: 'https://example.com/schoeme-girl.png',
  closeupSpeaker: 'Schöme',
  shot: 'closeup' as const,
}
const boardGirl = {
  ...withWide,
  panels: [...withWide.panels, girlCu],
}
if (correctFromUrlForPanel(boardGirl, girlCu, 'Schöme ist ein Mann') !== 'https://example.com/wide.png') {
  fail('Geschlecht wechseln nimmt die Übersicht, nicht das Mädchen-Porträt')
}
if (correctFromUrlForPanel(boardGirl, girlCu, 'Mund etwas offener') !== girlCu.stillUrl) {
  fail('Nur Mimik nimmt das vorhandene Nah-Bild')
}
const rewriteRefs = referenceUrlsForPanel(
  girlCu,
  undefined,
  'https://example.com/wide.png',
  'https://example.com/wide.png',
)
if (rewriteRefs[0] !== 'https://example.com/wide.png') fail('Neu malen: zuerst die Übersicht')
if (rewriteRefs.includes('https://example.com/schoeme-girl.png')) {
  fail('Neu malen hängt nicht das Mädchen-Porträt an')
}
if (sceneGrundbildPanel(boardGirl, girlCu.sceneId)?.stillUrl !== 'https://example.com/wide.png') {
  fail('Grundbild ist die Übersicht der Szene')
}
const reused = applyPanelStill(boardGirl, girlCu.id, 'https://example.com/wide.png', 'illustration-lebendig')
const swapped = replaceStillUrl(reused, 'https://example.com/wide.png', 'https://example.com/wide-boy.png', girlCu.sceneId)
if (swapped.panels.some((p) => p.stillUrl === 'https://example.com/wide.png' && p.sceneId === girlCu.sceneId)) {
  fail('Neues Grundbild ersetzt das alte in der Szene')
}
if (!swapped.panels.some((p) => p.stillUrl === 'https://example.com/wide-boy.png')) {
  fail('Neues Grundbild liegt auf den Zeilen')
}

if (panelAddressee({ ...s1[0]!, closeupSpeaker: 'Julien', lineIds: ['l1'] }, dialog) !== 'Tara') {
  fail('Gegenüber von Julien ist Tara')
}

const playQuiet = scenePlayBeats(s1, dialog)
if (playQuiet.some((b) => b.establishing)) fail('Ohne Weit-Bild keine extra Raumaufnahme')
if (playQuiet.filter((b) => !b.establishing && b.line).length !== 2) {
  fail('Abspielen: eine Takt pro Dialogzeile, nicht den ganzen Block')
}
const playWithRoom = scenePlayBeats(panelsForScene(withStill, scene1.id), dialog)
if (playWithRoom[0]?.establishing) fail('erste Zeile ist schon das Weit-Bild — nicht zweimal den Raum')
if (playWithRoom.filter((b) => b.line).length !== 2) fail('dann die Zeilen nacheinander')
if (playWithRoom[0]?.stillUrl !== 'https://example.com/still1.png') {
  fail('erstes Bild beim Abspielen ist das gemalte Weit-Bild')
}

const geminiIds: typeof s1 = s1.map((p) => ({
  ...p,
  sectionId: '1',
  sceneId: 'scene-1',
  lineIds: [],
}))
const fromTitle = scenePlayBeats(geminiIds, dialog, 'Szene 1: La Chasse aux Cadeaux')
if (fromTitle.filter((b) => b.line).length !== 2) {
  fail('Abspielen findet den Dialog auch wenn Gemini «1» statt der Abschnitts-Id schreibt')
}

const byLineId: typeof s1 = [
  {
    ...s1[0]!,
    sectionId: 'not-a-section',
    sceneId: 'other',
    lineIds: ['l1'],
    stillUrl: undefined,
  },
  {
    ...s1[0]!,
    id: 'p-l2',
    sectionId: 'not-a-section',
    sceneId: 'other',
    lineIds: ['l2'],
    stillUrl: undefined,
  },
]
const fromLineIds = scenePlayBeats(byLineId, dialog)
if (fromLineIds.filter((b) => b.line).map((b) => b.line?.lineId).join() !== 'l1,l2') {
  fail('Abspielen nimmt die Zeilen-Ids am Bild, nicht nur die Abschnitts-Id')
}

const laterStolen = s1.map((p) => ({
  ...p,
  id: `later-${p.id}`,
  sceneId: 'scene-extra',
  sectionId: 'scene-extra',
  sceneIndex: 1,
  stillUrl: undefined,
}))
const laterPlay = scenePlayBeats(laterStolen, dialog, 'Noch auf der Strasse')
if (laterPlay.some((b) => b.line)) {
  fail('Eine Extra-Szene darf den Dialog von Szene 1 nicht nochmal sprechen')
}
const scene2 = dialog.sections[1]
if (!scene2) fail('Testdialog braucht Szene 2')
const scene2Panels = panelsForScene(board, board.scenes[1]!.id)
const scene2Play = scenePlayBeats(scene2Panels, dialog, scene2.title)
if (!scene2Play.some((b) => b.line?.text === 'Hallo')) {
  fail('Eigener Dialog von Szene 2 bleibt erhalten')
}

const noteOnly = {
  ...s1[0]!,
  caption: 'Ubai ist müde, aber erleichtert angekommen zu sein',
  lineIds: ['l1'],
}
const talkNote = panelDialogueLines(noteOnly, dialog)
if (talkNote.some((l) => /müde|erleichtert/.test(l.text))) {
  fail('Bildnotiz darf nicht in der Zielsprache stehen')
}
if (
  !talkNote.some(
    (l) => l.speaker === 'Julien' && Boolean((l.nativeDe || l.text || '').trim()),
  )
) {
  fail('Zielsprache muss die Dialogzeile sein, nicht die Bildnotiz')
}

const noIds = { ...noteOnly, lineIds: [] as string[] }
const viaScene = panelDialogueLines(noIds, dialog, s1, scene1.title)
if (viaScene.some((l) => /müde/.test(l.text))) fail('Ohne lineIds nicht die Bildnotiz zeigen')
if (
  !viaScene.some((l) =>
    Boolean((l.nativeDe || l.text || '').trim()) && l.speaker === 'Julien',
  )
) {
  fail('Dialog über die Szene finden, nicht über die Bildnotiz')
}

const painted = s1.map((p, i) => ({
  ...p,
  stillUrl: `https://example.com/row-${i + 1}.png`,
  lineIds: i === 0 ? ['l1'] : ['l2'],
}))
const playPainted = scenePlayBeats(painted, dialog)
const spokenPainted = playPainted.filter((b) => b.line)
if (spokenPainted[0]?.stillUrl !== 'https://example.com/row-1.png') {
  fail('Abspielen zeigt das Standbild der ersten Zeile')
}
if (spokenPainted[1]?.stillUrl !== 'https://example.com/row-2.png') {
  fail('Abspielen wechselt zum Standbild der zweiten Zeile')
}

const insertPrompt = buildFilmStillPrompt({
  caption: 'Da klopft es an der Tür',
  imageCue: 'Die Tür füllt das Bild',
  hasLibraryRefs: true,
  shot: 'insert',
  settingHint: 'Wohnzimmer',
})
if (!insertPrompt.toLowerCase().includes('insert')) fail('Zwischenbild muss Insert verlangen')
if (!insertCameraLine('Die Tür').toLowerCase().includes('whole room')) {
  fail('Zwischenbild darf nicht der ganze Raum sein')
}
const insertAttach = stillAttachmentInstruction({
  correctingExisting: false,
  closeup: false,
  insert: true,
})
if (!insertAttach.toLowerCase().includes('not copy the wide')) {
  fail('Zwischenbild kopiert nicht das Weit-Bild')
}
if (!insertCameraLine('Tee').includes('ONCE') && !insertCameraLine('Tee').toLowerCase().includes('once')) {
  fail('Zwischenbild: jede Person nur einmal')
}

const insertPanel = {
  ...s1[0]!,
  shot: 'insert' as const,
  placements: [{ ...s1[0]!.placements[0]!, imageUrl: 'https://example.com/julien.png' }],
  background: {
    ...s1[0]!.background,
    imageUrl: 'https://example.com/park.png',
    match: 'reuse' as const,
  },
}
const insertRefs = referenceUrlsForPanel(
  insertPanel,
  'https://example.com/prev.png',
  undefined,
  'https://example.com/wide.png',
)
if (insertRefs.includes('https://example.com/prev.png')) {
  fail('Zwischenbild hängt nicht das vorige Standbild an — sonst zwei gleiche Figuren')
}
if (insertRefs.includes('https://example.com/wide.png')) {
  fail('Zwischenbild hängt nicht das Weit-Bild an')
}
if (insertRefs.includes('https://example.com/park.png')) {
  fail('Zwischenbild hängt nicht den ganzen Raum an')
}
if (!insertRefs.includes('https://example.com/julien.png')) {
  fail('Zwischenbild darf das Stammbild der genannten Person')
}

const kitchenInsert = {
  ...s1[0]!,
  id: 'kitchen-insert',
  shot: 'insert' as const,
  stillUrl: 'https://example.com/kitchen.png',
}
const boardKitchen = {
  ...withWide,
  panels: [kitchenInsert, girlCu],
}
if (sceneGrundbildPanel(boardKitchen, girlCu.sceneId)?.stillUrl === 'https://example.com/kitchen.png') {
  fail('Küchen-Insert ist kein Grundbild fürs Wohnzimmer')
}

const wideGuests = buildFilmStillPrompt({
  caption: 'Gäste im Wohnzimmer',
  names: ['Ramo', 'Khan', 'Ubai'],
  hasLibraryRefs: true,
  shot: 'wide',
})
if (!wideGuests.toLowerCase().includes('empty room')) {
  fail('Weit-Bild mit Gästen darf kein leeres Zimmer sein')
}

const scenePanels = panelsForScene(withStill, scene1.id)
if (scenePanels.length >= 2) {
  const first = {
    ...scenePanels[0]!,
    stillUrl: 'https://example.com/scene-p1.png',
    shot: 'insert' as const,
    settingHint: 'Küche',
    imageCue: 'Ramo an der Spüle',
    panelIndex: 1,
    placements: [
      {
        ...(scenePanels[0]!.placements[0] ?? {
          name: 'Julien',
          poseId: 'standing' as const,
          poseHint: 'standing-front',
          depth: 'mid' as const,
          x: 40,
          scale: 1,
          flip: false,
          match: 'reuse' as const,
          matchNoteDe: '',
        }),
        name: 'Julien',
        imageUrl: 'https://example.com/julien.png',
      },
    ],
  }
  const second = {
    ...scenePanels[1]!,
    stillUrl: 'https://example.com/scene-p2.png',
    shot: 'insert' as const,
    settingHint: 'Küche',
    imageCue: 'Kessel auf dem Herd',
    panelIndex: 2,
    placements: first.placements,
  }
  const third = scenePanels[2]
    ? {
        ...scenePanels[2],
        stillUrl: 'https://example.com/scene-p3.png',
        shot: 'insert' as const,
        settingHint: 'Küche',
        imageCue: 'Tee eingießen',
        panelIndex: 3,
        placements: first.placements,
      }
    : {
        ...second,
        id: 'scene-p3',
        stillUrl: 'https://example.com/scene-p3.png',
        imageCue: 'Tee eingießen',
        panelIndex: 3,
      }
  const kitchenBoard = {
    ...withStill,
    panels: withStill.panels.map((p) => {
      if (p.id === first.id) return first
      if (p.id === second.id) return second
      if (p.id === third.id) return third
      return p
    }).concat(scenePanels[2] ? [] : [third]),
  }
  const packFirst = stillReferencePack(second, { board: kitchenBoard })
  const packFix = stillReferencePack(
    { ...second, stillCorrection: 'Ramo allein am Herd', directorNote: 'Ramo allein am Herd' },
    { board: kitchenBoard },
  )
  if (packFix.urls.includes(second.stillUrl || '') && packFirst.urls.includes(second.stillUrl || '') === false) {
    fail('Bild ändern hängt das aktuelle Tischbild nicht extra an')
  }
  if (packFix.items.some((it) => it.name === 'aktuelles Bild')) {
    fail('aktuelles Still ist keine GROUNDBILD-Sperre')
  }
  if (packFix.items.some((it) => it.name.startsWith('vorige'))) {
    fail('Bild ändern hängt keine vorigen Szenen-Bilder als Komposition an')
  }
  if (packFix.urls.length > 4) fail('Bild ändern: kleines Paket')
  if (
    !packFix.instruction.includes('GROUNDBILD') &&
    !packFix.instruction.includes('PREVIOUS') &&
    !packFix.instruction.includes('PROP') &&
    !packFix.instruction.includes('PERSON') &&
    !packFix.instruction.includes('PLACE')
  ) {
    fail('Bild ändern beschriftet Vorlagen (PROP/PLACE/PERSON/GROUNDBILD)')
  }
  const guestsHint = 'Ramo allein am Herd'
  const editPrompt = buildFilmStillPrompt({
    caption: second.caption,
    imageCue: second.imageCue,
    settingHint: second.settingHint,
    hasLibraryRefs: true,
    stillCorrection: guestsHint,
    directorNote: guestsHint,
    names: second.placements.map((p) => p.name),
    continuityEn: 'SEATING LOCK: Julien sits on the left; guests stay in frame.',
  })
  if (!editPrompt.startsWith(stillEditHintPriorityEn(guestsHint))) {
    fail('Hinweis steht am Anfang des Bild-Prompts')
  }
  if (editPrompt.indexOf(guestsHint) > editPrompt.indexOf('SEATING LOCK')) {
    fail('Hinweis steht vor dem Board-Sitzplan')
  }
  if (!editPrompt.includes(guestsHint)) fail('Hinweis wörtlich im Prompt')
  if (!editPrompt.includes(STILL_EDIT_DIRECTOR_DE)) fail('Regie-Satz: Hinweis ist die Regie; Fotos sind Aussehen')
  if (/MUST be visible/.test(editPrompt)) fail('Hinweis entscheidet wer im Bild ist')

  const stale = markLaterPanelsStaleAfterCorrection(kitchenBoard, second.id)
  const later = stale.panels.find((p) => p.id === third.id)
  if (!later?.harvestNoteDe?.includes(STALE_STILL_NOTE_DE)) {
    fail('Nach Bild 2 ändern müssen spätere Bilder der Szene neu gemalt werden')
  }
  const firstAfter = stale.panels.find((p) => p.id === first.id)
  if (firstAfter?.harvestNoteDe?.includes(STALE_STILL_NOTE_DE)) {
    fail('Vorige Bilder nicht als veraltet markieren')
  }
  const needAfter = panelsNeedingStills(
    stale.panels.filter((p) => p.sceneId === second.sceneId),
    'illustration-lebendig',
  )
  if (!needAfter.some((p) => p.id === third.id)) {
    fail('Diese Szene erzeugen nimmt die späteren Bilder nach einer Korrektur mit')
  }
  if (needAfter.some((p) => p.id === second.id)) {
    fail('Das gerade geänderte Bild nicht nochmal in der Warteschlange')
  }
}

const together = situationLockEn('Ramo und Lena sitzen in der Küche und trinken Tee.')
if (!together.includes('one physical room')) fail('Ohne Videowort bleiben alle im selben Raum')
if (!together.toLowerCase().includes('forbidden: video call')) fail('Videogespräch ist verboten, wenn die Szene keines ist')
const call = situationLockEn('Lena und Amir sind per Videogespräch verbunden.')
if (!call.includes('video call')) fail('Videogespräch bleibt ein Videogespräch')
if (call.toLowerCase().includes('forbidden: video call')) fail('Ein echtes Videogespräch wird nicht verboten')
const kitchenPrompt = buildFilmStillPrompt({
  caption: 'Lena: Hallo.',
  settingHint: 'Küche',
  sceneTitle: 'Tee',
  hasLibraryRefs: false,
  shot: 'closeup',
  closeupSpeaker: 'Lena',
  situationText: 'Ramo und Lena sitzen in der Küche.',
})
if (!kitchenPrompt.includes('SITUATION LOCK')) fail('Jedes Bild bekommt die Lage der Szene')
if (!kitchenPrompt.toLowerCase().includes('forbidden: video call')) fail('Nahaufnahme darf kein Videogespräch erfinden')
if (kitchenPrompt.toLowerCase().includes('single laptop')) fail('Küche bleibt kein Videogespräch')
const videoPrompt = buildFilmStillPrompt({
  caption: 'Amir: Hallo Lena.',
  settingHint: 'Amirs Zimmer',
  sceneTitle: 'Erste Begegnung im Videochat',
  hasLibraryRefs: true,
  shot: 'closeup',
  closeupSpeaker: 'Amir',
  names: ['Lena', 'Amir'],
  situationText: 'Erste Begegnung im Videochat. Lena am Laptop, Amir in seinem Zimmer.',
  continuityBriefEn: 'They are physically together. FORBIDDEN: video call.',
})
if (videoPrompt.toLowerCase().includes('gathering')) fail('Videogespräch sagt nicht, dass alle zusammensitzen')
if (videoPrompt.toLowerCase().includes('over-the-shoulder') || videoPrompt.toLowerCase().includes('neighbour')) {
  fail('Videogespräch erfindet keinen Nachbarn über die Schulter')
}
if (!videoPrompt.includes('single laptop')) fail('die andere Person nur einmal im Laptop')
if (!videoPrompt.includes('Only Amir has a body')) fail('im Bild ist nur der Körper der Person, deren Raum wir sehen')
if (!videoPrompt.includes('FORBIDDEN: an extra person')) fail('keine fremde Person')

const stillGenSrc = readFileSync(new URL('../lib/film-storyboard.ts', import.meta.url), 'utf8')
const stillFn = stillGenSrc.slice(
  stillGenSrc.indexOf('export async function stillFilmPanel'),
  stillGenSrc.indexOf('export async function saveFilmPlan'),
)
if (!stillFn.includes('stillReferencePack')) {
  fail('Erstes Malen nutzt stillReferencePack')
}
if (!stillFn.includes('DIRECTOR FIX')) fail('Der Fehler, den die Regie sieht, geht an den Maler')
{
  const loop = readFileSync('src/story/generateSceneStills.ts', 'utf8')
  if (!loop.includes('filmJudge') || !loop.includes('REGIE_TRIES = 2')) {
    fail('Nach jedem Bild schaut die Regie hin, höchstens zwei neue Versuche')
  }
  const judge = readFileSync('lib/film-continuity.ts', 'utf8')
  const checklist = readFileSync('shared/film-regie-judge.ts', 'utf8')
  if (!checklist.includes('jede höchstens einmal') || !judge.includes('REGIE_CHECKS')) fail('Regie prüft: jede Person höchstens einmal')
  if (/\b(videochat|ente|schwan)\b/i.test(judge.slice(judge.indexOf('const JUDGE'), judge.indexOf('/**', judge.indexOf('const JUDGE'))))) {
    fail('Die Bildprüfung kennt keine festen Orte oder Tiere')
  }
}
if (!stillFn.includes('situationText')) {
  fail('Jedes Bild bekommt denselben Satz zur Lage')
}
const stillPngSrc = readFileSync(new URL('../lib/film-stills.ts', import.meta.url), 'utf8')
const stillFnSrc = readFileSync(new URL('../lib/film-storyboard.ts', import.meta.url), 'utf8')
if (!stillFn.includes('askRegieForPlan') || !stillFn.includes('hintDe: correction')) {
  fail('Bild ändern plant neu mit Hinweis statt FLUX nur auf dem alten Foto')
}
if (!stillFnSrc.includes('stillUrlForPackRef')) fail('Bild ändern: «wie in Bild n» als Vorlage')
if (!stillFn.includes('paintRegiePlannedStill')) fail('Bild ändern malt mit Regie-Plan und Vorlagen')
if (stillFn.includes('resolveStillEditPaint') || stillFn.includes('stillEditCatalog')) {
  fail('Bild ändern schickt nicht den Filmkatalog')
}
if (!stillGenSrc.includes('markLaterPanelsStaleAfterCorrection')) {
  fail('Nach Bild ändern werden spätere Bilder der Szene markiert')
}

const painterSrc = readFileSync(new URL('../lib/film-stills.ts', import.meta.url), 'utf8')
const planPainter = painterSrc.slice(painterSrc.indexOf('export async function paintRegiePlannedStill'))
if (!planPainter.includes('regieAttachmentLegendEn') || !planPainter.includes('paintGeminiParts')) {
  fail('Mit Plan: genau die Vorlagen der Regie, mit ihren Sätzen')
}
if (/stillAttachmentInstruction|buildFilmStillPrompt|editImageWithKontext|cropWideStillToSpeaker/.test(planPainter)) {
  fail('Mit Plan: keine alten Ort-Regeln, kein FLUX-Heranfahren, kein Zuschneiden')
}

if (!stillGenSrc.includes('planForPaint') || !stillGenSrc.includes('PAINTED_WITH_PLAN_DE') || !stillGenSrc.includes('PAINTED_WITHOUT_PLAN_DE')) {
  fail('Unter jedem Bild steht, ob nach Plan oder auf dem alten Weg gemalt wurde')
}
if (!stillGenSrc.includes('planErrorDe') || !stillGenSrc.includes('regiePlanErrorLineDe')) {
  fail('Ohne Plan gemalt: der Grund steht beim Bild')
}

{
  const shot = (n: number) => ({ stillUrl: `https://example.com/${n}.png`, at: `t${n}`, planned: true })
  let attempts = addRegieAttempt(undefined, shot(1), true)
  for (let n = 2; n <= 9; n++) attempts = addRegieAttempt(attempts, shot(n), false)
  if (attempts.length !== REGIE_ATTEMPTS_MAX || attempts[0]?.stillUrl !== 'https://example.com/4.png') {
    fail('Verlauf: höchstens 6 Versuche, die neuesten bleiben')
  }
  if (addRegieAttempt(attempts, shot(10), true).length !== 1) fail('Verlauf: neuer Durchgang beginnt leer')
  const judged = setRegieAttemptVerdict(attempts, 'https://example.com/9.png', { ok: false, noteDe: 'Falscher Raum.' })
  if (judged?.[judged.length - 1]?.verdict?.noteDe !== 'Falscher Raum.') fail('Verlauf: Urteil gehört zum richtigen Versuch')
  const stillFnSrc = stillGenSrc.slice(stillGenSrc.indexOf('export async function stillFilmPanel'), stillGenSrc.indexOf('export async function saveFilmPlan'))
  if ((stillFnSrc.match(/withAttempt\(/g) ?? []).length < 3) fail('Verlauf: jeder Malweg schreibt einen Versuch')
  if (!stillGenSrc.includes('setRegieAttemptVerdict(panel.regieAttempts')) fail('Verlauf: das Urteil der Regie kommt zum Versuch')
}

console.log('OK: Szene für Szene Standbilder, Dialog, Korrektur, Geschlecht, Sprache, Vorschau')
