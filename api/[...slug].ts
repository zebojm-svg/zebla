import type { VercelRequest, VercelResponse } from '@vercel/node'
import { adminAuth } from '../lib/firebase-admin.js'
import {
  requireAuth,
  methodNotAllowed,
  sendError,
  HttpError,
} from '../lib/api-utils.js'
import {
  loginWithStudentCode,
  listDialogs,
  createDialog,
  getDialog,
  updateDialog,
  deleteDialog,
  getDialogByShareToken,
  setDialogSharing,
  setFolderSharing,
  cloneDialog,
  upsertUserProfile,
  getUserProfile,
  profileToClientUser,
  listPublishedFilms,
  listPublishQueue,
  requestPublish,
  reviewPublish,
} from '../lib/firestore.js'
import { isPublishAdmin, type PublishLevel } from '../shared/film-publish.js'
import {
  createFolder,
  updateFolder,
  deleteFolder,
  getFolder,
} from '../lib/folders.js'
import {
  createStoryProject,
  wrapDialogAsStory,
  deleteStoryProject,
  deleteEmptyStoryFolder,
  syncStoryFolderName,
  createEpisodeFrom,
} from '../lib/story-project.js'
import {
  createClass,
  deleteClass,
  createStudentCode,
  listStudentCodes,
  deleteStudentCode,
  listClassesForTeacher,
  assertClassFolderAccess,
  getClass,
} from '../lib/classes.js'
import { loadLibraryForUser, enrichClientUser } from '../lib/library.js'
import {
  assertCanUseAi,
  requireProfile,
  requireRole,
  isProActive,
} from '../lib/access.js'
import { consumeQuota } from '../lib/usage.js'
import {
  createProCheckoutSession,
  confirmCheckoutSession,
  unlockProManually,
  isStripeConfigured,
  PRO_PRICE_CENTS,
} from '../lib/stripe.js'
import {
  handleAiStatus,
  handleGenerateTopic,
  handleGenerateSentences,
  handleGenerateChat,
  handleTranslate,
  handleBirkenbihl,
  handleFillSource,
  handleWordPhonetic,
  handleShortTitle,
  handleNaturalDialog,
  handleRewriteLine,
  handleSplit,
  handleImage,
  handleImageAll,
  handleImageLines,
  handleVisualBrief,
  handleVisualTest,
  handleVisualCritic,
} from '../lib/ai-handlers.js'
import { checkTtsHealth, synthesizeSpeech } from '../lib/tts.js'
import { meterAiRequest } from '../lib/ai-usage-ledger.js'
import { quoteAiFor, settleAiRequest } from '../lib/ai-authorize.js'
import {
  ensureDialogAudio,
  getOrCreateLineAudio,
  hearLineBoth,
  regenerateSpeakerAudio,
} from '../lib/dialog-audio.js'
import { exportDialogAudioZip } from '../lib/dialog-audio-export.js'
import { downloadLineAudio } from '../lib/audio-storage.js'
import { findLineInDialog } from '../lib/dialog-audio.js'
import { downloadImageByUrl } from '../lib/image-storage.js'
import {
  generateStoryScene,
  generateStoryCharacter,
  generateStoryEnvironment,
  rigStoryCharacterFromUrl,
} from '../lib/story-asset-gen.js'
import {
  listStoryAssets,
  saveStoryAsset,
  deleteStoryAsset,
  markStoryAssetReference,
  updateStoryAssetRig,
  type StoryAssetType,
} from '../lib/story-library.js'
import { SCENE_PRESETS } from '../shared/scene-presets.js'
import {
  DEFAULT_STORY_ART_STYLE,
  STORY_ART_STYLES,
  isStoryArtStyleId,
} from '../shared/story-art-styles.js'
import { isArmPoseId, isFaceExpressionId, isHeadAngleId, isLegPoseId } from '../shared/character-parts.js'
import { isCharacterRig } from '../shared/character-rig.js'
import { CHARACTER_REFERENCE_LINE, REFERENCE_TAG } from '../shared/reference-catalog.js'
import {
  listPublicCatalog,
  getPublicCatalogItem,
  createPublicFolder,
  updatePublicFolder,
  deletePublicFolder,
  createPublicItem,
  updatePublicItem,
  deletePublicItem,
  folderBreadcrumbs,
} from '../lib/public-catalog.js'
import {
  parseBase64Upload,
  uploadPublicCatalogMedia,
} from '../lib/public-media-storage.js'
import { buildDialogPdf } from '../lib/dialog-pdf.js'
import type { PublicCatalogMediaKind } from '../shared/public-catalog.js'
import { currentStillsStatus } from '../lib/story-stills-gen.js'
import { STILL_POSES, isStillPoseId } from '../shared/story-stills.js'
import { sanitizeRegiebuchEdit } from '../shared/film-continuity.js'
import { planFilmStoryboard, resetFilmStoryboardFromDialog, tweakFilmPanel, regenerateFilmScenes, commentFilmPanel, cueFilmPanel, noteFilmScene, musicFilmScene, insertFilmPanel, insertFilmScene, removeFilmScene, removeFilmPanel, saveFilmPack, writeFilmSceneDialog, sketchFilmPanel, stillFilmPanel, prepareFilmReferences, redrawRoomPlate, redrawSpeakerPortrait, regiebuchFilm, judgeFilmPanel, planFilmPanel, planFilmPanelStillEdit, saveFilmPlan, saveFilmPanelLayout, rematchFilmLibrary, reviewFilmScene, approveFilmSceneRefs } from '../lib/film-storyboard.js'
import {
  acceptFilmStageBeautify,
  acceptShoulderShot,
  acceptStageSceneBase,
  acceptUploadedSceneBase,
  assertShoulderReady,
  assertStagePlaceDrawn,
  beautifyFilmStage,
  discardShoulderShot,
  removeShoulderShot,
  discardStageSceneBase,
  clearFilmStageStamm,
  discardFilmStageBeautify,
  paintLivingEdit,
  paintMimicShot,
  paintShoulderShot,
  takeFilmStageStamm,
} from '../lib/film-stage-beautify.js'
import { paintFilmView, planFilmViews, removeFilmView } from '../lib/film-blickwinkel.js'
import { paintStageMove, planStageMoves, removeStageMove } from '../lib/film-moves.js'
import { paintWideLiving } from '../lib/film-wide-living.js'
import { paintSpeakerShot, planSceneSpeakers, removeSpeakerShot } from '../lib/film-speaker-shots.js'
import { paintSceneCloseUp, planSceneCloseUps, removeSceneCloseUp } from '../lib/film-close-ups.js'
import { askDaron } from '../lib/film-daron.js'
import { readTeamVoices, recordTeamVoices } from '../lib/team-voices.js'
import { isTeamLang } from '../shared/film-team-texts.js'
import { deleteDialogVersion, listDialogVersions, restoreDialogVersion, saveDialogVersion } from '../lib/dialog-versions.js'
import {
  applyAbsentMimic,
  applyMimicPlan,
  assertScenePeopleReady,
  findStageScenePeople,
  saveStageFrame,
  saveStageSceneLayout,
} from '../lib/film-stage-scene.js'
import { benchMouthUrlForLine, watchPictureForLine } from '../shared/film-stage-scene.js'
import { suggestFilmStage } from '../lib/film-stage-suggest.js'
import { applyFilmScenePlan, readFilmScenePlan, saveFilmScenePlan } from '../lib/film-stage-plan.js'
import { fixFilmBrief, noteIntoGroundBrief, writeFilmDrehbuch } from '../lib/film-drehbuch.js'
import { readFilmShotPlan, saveFilmShotLine } from '../lib/film-kamera-regie.js'
import { markRegieFindingDone, planRegieFix, runRegieStep, settleRegiePicture } from '../lib/film-regie-fix.js'
import { writeEpisodeScript } from '../lib/film-lina-script.js'
import { saraReviewScript, type SaraPoint } from '../lib/film-sara-review.js'
import { planEpisodeClothing } from '../lib/film-episode-clothing.js'
import { applySpeechRegie, planSpeechRegie } from '../lib/speech-regie.js'
import { markPicturesFit, applyAbnahmeScript, applyAbnahmeText, replyAbnahme, runAbnahme } from '../lib/film-abnahme.js'
import { getAbnahmeFor, putAbnahmeFor, saveAbnahmeReport } from '../lib/film-abnahme-store.js'
import { getFilmInSprache, readFassung, viewSharedIn } from '../lib/film-fassungen.js'
import { publicFilmView } from '../shared/public-film-view.js'
import { filmSources, filmTargets } from '../shared/film-fassungen.js'
import { spracheTextStep, spracheTonStep } from '../lib/film-sprache-dazu.js'
import { eigeneStep } from '../lib/film-eigene-dazu.js'
import { readSprachPruefung, spracheCheck, spracheFix } from '../lib/film-sprache-pruefung.js'
import { draftSeriesBible, getSeriesBible, proposeSeriesBibleUpdate, saveSeriesBible, seriesContextFor } from '../lib/series-bible.js'
import type { RegieFixStep, RegieFixTarget } from '../shared/film-regie-fix.js'
import { type CameraShot } from '../shared/film-kamera-regie.js'
import {
  applyFilmRegie,
  revertFilmRegie,
  runFilmRegie,
  runRegieVision,
  saveRegieVisionFlag,
} from '../lib/film-regie-aufsicht.js'
import {
  applyStagePlaces,
  saveStagePlaceList,
  setStagePanelPlace,
  suggestStagePlaces,
} from '../lib/film-stage-places.js'
import { drawStageRoom, saveStageStyle } from '../lib/film-stage-rooms.js'
import {
  drawOneFigurePose,
  dropInvalidSheetPoses,
  recutFigureSheet,
  saveFigureLook,
  saveFigurePoseLines,
  suggestEmptyLooks,
  suggestFigurePoses,
} from '../lib/film-figure-sheet.js'
import {
  drawFigureCard,
  saveFigureClothing,
  setFigureLibraryUse,
  syncOwnerFigureCards,
  uploadFigureCard,
} from '../lib/film-figure-card.js'
import {
  konfigAdopt,
  konfigApplyLookDe,
  konfigApplyRegiebuchSyncProposal,
  konfigChat,
  konfigPaint,
  konfigReviewAfterPaint,
  konfigProposeRegiebuchFromRefs,
  konfigSaveActiveRefs,
  konfigSaveBundle,
  konfigSeedStillPanel,
  konfigRestorePanelStill,
  konfigUploadAttach,
} from '../lib/film-konfig.js'
import { readSceneBed } from '../lib/scene-bed.js'
import { generateLibraryClip, libraryStatus, readLibraryClip } from '../lib/sound-library.js'
import { generateFilmFromPrompt, regieModelHealth } from '../lib/ai.js'
import type { DialogSection, Dialog } from '../shared/types.js'

function getRoute(req: VercelRequest): string {
  const slug = req.query.slug
  if (Array.isArray(slug) && slug.length > 0) {
    const joined = slug.filter((part) => part && part !== '[...slug]').join('/')
    if (joined) return joined
  } else if (typeof slug === 'string' && slug && slug !== '[...slug]') {
    return slug
  }

  const url = new URL(req.url ?? '/', 'http://localhost')
  const path = url.pathname.replace(/^\/api\/?/, '')
  if (path && path !== '[...slug]') return path
  return ''
}

async function gateAi(uid: string) {
  const profile = await requireProfile(uid)
  await assertCanUseAi(profile)
  await consumeQuota(profile, 'aiCalls')
  return profile
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const route = getRoute(req)
  meterAiRequest(route)

  try {
    if (route === 'health' && req.method === 'GET') {
      if (req.query.regie) {
        res.json({ ok: true, service: 'zebla', regie: await regieModelHealth() })
        return
      }
      res.json({ ok: true, service: 'zebla' })
      return
    }

    if (
      (route === 'student-login' || route === 'auth/student') &&
      req.method === 'POST'
    ) {
      const { code, studentCode, name, classCode } = req.body as {
        code?: string
        studentCode?: string
        name?: string
        classCode?: string
      }
      const resolvedCode = (code ?? studentCode)?.trim()
      if (!resolvedCode) {
        res.status(400).json({ error: 'Schülercode fehlt.' })
        return
      }
      const { customToken, profile } = await loginWithStudentCode(
        resolvedCode,
        name,
        classCode,
      )
      res.json({
        customToken,
        user: await enrichClientUser(profile),
      })
      return
    }

    
    if (route === 'hub-sso' && req.method === 'POST') {
      const expected = process.env.HUB_SSO_SECRET?.trim()
      if (!expected) {
        res.status(503).json({ error: 'HUB_SSO_SECRET nicht konfiguriert.' })
        return
      }
      const body = req.body as { secret?: string; email?: string; name?: string }
      if (!body.secret || body.secret !== expected) {
        res.status(401).json({ error: 'Ungültiges SSO-Geheimnis.' })
        return
      }
      const email = body.email?.trim().toLowerCase()
      if (!email || !email.includes('@')) {
        res.status(400).json({ error: 'E-Mail fehlt.' })
        return
      }
      const displayName = body.name?.trim() || email

      let uid: string
      try {
        const existing = await adminAuth().getUserByEmail(email)
        uid = existing.uid
        if (displayName && existing.displayName !== displayName) {
          await adminAuth().updateUser(uid, { displayName })
        }
      } catch {
        const created = await adminAuth().createUser({
          email,
          displayName,
          emailVerified: true,
        })
        uid = created.uid
      }

      const profile = await upsertUserProfile(uid, {
        name: displayName,
        email,
        authType: 'google',
      })
      const customToken = await adminAuth().createCustomToken(uid, {
        src: 'zebotools',
      })
      res.json({
        customToken,
        user: await enrichClientUser(profile),
      })
      return
    }

    if (route === 'public-shared' && req.method === 'GET') {
      const { adminDb } = await import('../lib/firebase-admin.js')
      const snap = await adminDb()
        .collection('dialogs')
        .where('filmPublish', '==', 'live')
        .limit(60)
        .get()
      const items = snap.docs
        .map((doc) => {
          const d = doc.data()
          const token = d.shareToken as string | null | undefined
          if (!token) return null
          return {
            id: doc.id,
            title: (d.title as string) || 'Dialog',
            sourceLanguage: d.sourceLanguage as string | undefined,
            targetLanguage: d.targetLanguage as string | undefined,
            shareToken: token,
            updatedAt: d.updatedAt as string | undefined,
          }
        })
        .filter(Boolean)
      res.json({ items })
      return
    }

    if (route === 'public-catalog' && req.method === 'GET') {
      const {
        listPublicCatalog,
        folderBreadcrumbs,
        getPublicCatalogItem,
      } = await import('../lib/public-catalog.js')
      const itemId = typeof req.query.item === 'string' ? req.query.item : undefined
      if (itemId) {
        const item = await getPublicCatalogItem(itemId)
        if (!item) {
          res.status(404).json({ error: 'Eintrag nicht gefunden.' })
          return
        }
        res.json({ item })
        return
      }
      const folderId =
        typeof req.query.folder === 'string' && req.query.folder ? req.query.folder : null
      const { folders, items } = await listPublicCatalog(folderId)
      const breadcrumbs = await folderBreadcrumbs(folderId)
      res.json({ folders, items, breadcrumbs })
      return
    }

    if (route === 'public-catalog/pdf' && req.method === 'GET') {
      const itemId = typeof req.query.item === 'string' ? req.query.item : ''
      if (!itemId) {
        res.status(400).json({ error: 'item fehlt.' })
        return
      }
      const { getPublicCatalogItem } = await import('../lib/public-catalog.js')
      const item = await getPublicCatalogItem(itemId)
      if (!item) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      if (item.pdfUrl) {
        res.redirect(302, item.pdfUrl)
        return
      }
      if (!item.shareToken) {
        res.status(404).json({ error: 'Kein PDF für diesen Eintrag.' })
        return
      }
      const dialog = await getDialogByShareToken(item.shareToken)
      if (!dialog) {
        res.status(404).json({ error: 'Dialog nicht gefunden.' })
        return
      }
      const { buildDialogPdf } = await import('../lib/dialog-pdf.js')
      const pdf = await buildDialogPdf(dialog)
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(dialog.title || 'dialog')}.pdf"`,
      )
      res.send(pdf)
      return
    }

    if (route === 'public-catalog/folder' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { name, parentId, sourceLanguage, targetLanguage } = req.body as {
        name?: string
        parentId?: string | null
        sourceLanguage?: string
        targetLanguage?: string
      }
      if (!name?.trim()) {
        res.status(400).json({ error: 'Name fehlt.' })
        return
      }
      const { createPublicFolder } = await import('../lib/public-catalog.js')
      const folder = await createPublicFolder({
        name,
        parentId: parentId ?? null,
        sourceLanguage,
        targetLanguage,
      })
      res.json({ folder })
      return
    }

    if (route === 'public-catalog/folder' && req.method === 'PATCH') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { id, name, sortOrder } = req.body as {
        id?: string
        name?: string
        sortOrder?: number
      }
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const { updatePublicFolder } = await import('../lib/public-catalog.js')
      const folder = await updatePublicFolder(id, { name, sortOrder })
      if (!folder) {
        res.status(404).json({ error: 'Ordner nicht gefunden.' })
        return
      }
      res.json({ folder })
      return
    }

    if (route === 'public-catalog/folder' && req.method === 'DELETE') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const id = typeof req.query.id === 'string' ? req.query.id : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const { deletePublicFolder } = await import('../lib/public-catalog.js')
      try {
        await deletePublicFolder(id)
        res.json({ ok: true })
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Löschen fehlgeschlagen.' })
      }
      return
    }

    if (route === 'public-catalog/item' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { folderId, title, description, shareToken, dialogId } = req.body as {
        folderId?: string
        title?: string
        description?: string
        shareToken?: string
        dialogId?: string
      }
      if (!folderId || !title?.trim()) {
        res.status(400).json({ error: 'Ordner und Titel fehlen.' })
        return
      }
      const { createPublicItem } = await import('../lib/public-catalog.js')
      const item = await createPublicItem({
        folderId,
        title,
        description,
        shareToken,
        dialogId,
      })
      res.json({ item })
      return
    }

    if (route === 'public-catalog/item' && req.method === 'PATCH') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { id, ...patch } = req.body as {
        id?: string
        title?: string
        description?: string
        shareToken?: string
        dialogId?: string
        thumbnailUrl?: string
        videoUrl?: string
        pdfUrl?: string
        folderId?: string
      }
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const { updatePublicItem } = await import('../lib/public-catalog.js')
      const item = await updatePublicItem(id, patch)
      if (!item) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      res.json({ item })
      return
    }

    if (route === 'public-catalog/item' && req.method === 'DELETE') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const id = typeof req.query.id === 'string' ? req.query.id : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const { deletePublicItem } = await import('../lib/public-catalog.js')
      await deletePublicItem(id)
      res.json({ ok: true })
      return
    }

    if (route === 'public-catalog/upload' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { itemId, kind, dataBase64 } = req.body as {
        itemId?: string
        kind?: 'thumbnail' | 'video' | 'pdf'
        dataBase64?: string
      }
      if (!itemId || !kind || !dataBase64) {
        res.status(400).json({ error: 'itemId, kind und dataBase64 fehlen.' })
        return
      }
      if (!['thumbnail', 'video', 'pdf'].includes(kind)) {
        res.status(400).json({ error: 'Ungültiger Medientyp.' })
        return
      }
      const { parseBase64Upload, uploadPublicCatalogMedia } = await import(
        '../lib/public-media-storage.js'
      )
      const { updatePublicItem, getPublicCatalogItem } = await import('../lib/public-catalog.js')
      const existing = await getPublicCatalogItem(itemId)
      if (!existing) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      const { buffer, contentType } = parseBase64Upload(dataBase64)
      const maxMb = kind === 'video' ? 8 : 12
      if (buffer.length > maxMb * 1024 * 1024) {
        res.status(400).json({
          error: `Datei zu gross für Direkt-Upload (max. ${maxMb} MB). Für Videos «Grosses Video» nutzen.`,
        })
        return
      }
      const url = await uploadPublicCatalogMedia(itemId, kind, buffer, contentType)
      const patch =
        kind === 'thumbnail'
          ? { thumbnailUrl: url }
          : kind === 'video'
            ? { videoUrl: url }
            : { pdfUrl: url }
      const item = await updatePublicItem(itemId, patch)
      res.json({ item, url })
      return
    }

    if (route === 'public-catalog/upload-url' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { itemId, kind, contentType } = req.body as {
        itemId?: string
        kind?: 'video'
        contentType?: string
      }
      if (!itemId || kind !== 'video') {
        res.status(400).json({ error: 'itemId und kind=video erforderlich.' })
        return
      }
      const { getPublicCatalogItem } = await import('../lib/public-catalog.js')
      const existing = await getPublicCatalogItem(itemId)
      if (!existing) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      const { createPublicCatalogUploadUrl } = await import('../lib/public-media-storage.js')
      const signed = await createPublicCatalogUploadUrl(itemId, 'video', contentType ?? 'video/mp4')
      res.json(signed)
      return
    }

    if (route === 'public-catalog/upload-complete' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { itemId, path } = req.body as { itemId?: string; path?: string }
      if (!itemId || !path?.startsWith('public-catalog/')) {
        res.status(400).json({ error: 'itemId und path fehlen.' })
        return
      }
      const { finalizePublicCatalogUpload } = await import('../lib/public-media-storage.js')
      const { updatePublicItem } = await import('../lib/public-catalog.js')
      const url = await finalizePublicCatalogUpload(path)
      const item = await updatePublicItem(itemId, { videoUrl: url })
      res.json({ item, url })
      return
    }

    if (route === 'public-catalog' && req.method === 'GET') {
      const folderId = typeof req.query.folder === 'string' ? req.query.folder : null
      const { folders, items } = await listPublicCatalog(folderId)
      const breadcrumbs = folderId ? await folderBreadcrumbs(folderId) : []
      res.json({ folders, items, breadcrumbs })
      return
    }

    if (route === 'public-catalog/item' && req.method === 'GET') {
      const id = typeof req.query.id === 'string' ? req.query.id : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const item = await getPublicCatalogItem(id)
      if (!item) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      res.json({ item })
      return
    }

    if (route === 'public-catalog/pdf' && req.method === 'GET') {
      const id = typeof req.query.id === 'string' ? req.query.id : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const item = await getPublicCatalogItem(id)
      if (!item) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      if (item.pdfUrl) {
        res.redirect(302, item.pdfUrl)
        return
      }
      if (!item.shareToken) {
        res.status(404).json({ error: 'Kein PDF für diesen Eintrag.' })
        return
      }
      const dialog = await getDialogByShareToken(item.shareToken)
      if (!dialog) {
        res.status(404).json({ error: 'Dialog nicht gefunden.' })
        return
      }
      const pdf = await buildDialogPdf(dialog)
      res.setHeader('Content-Type', 'application/pdf')
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(item.title)}.pdf"`,
      )
      res.send(pdf)
      return
    }

    if (route === 'public-catalog/folder' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { name, parentId, sourceLanguage, targetLanguage } = req.body as {
        name?: string
        parentId?: string | null
        sourceLanguage?: string
        targetLanguage?: string
      }
      if (!name?.trim()) {
        res.status(400).json({ error: 'Ordnername fehlt.' })
        return
      }
      const folder = await createPublicFolder({
        name,
        parentId: parentId ?? null,
        sourceLanguage,
        targetLanguage,
      })
      res.json({ folder })
      return
    }

    if (route === 'public-catalog/folder' && req.method === 'PATCH') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { id, name, sortOrder } = req.body as {
        id?: string
        name?: string
        sortOrder?: number
      }
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const folder = await updatePublicFolder(id, { name, sortOrder })
      if (!folder) {
        res.status(404).json({ error: 'Ordner nicht gefunden.' })
        return
      }
      res.json({ folder })
      return
    }

    if (route === 'public-catalog/folder' && req.method === 'DELETE') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const id = typeof req.query.id === 'string' ? req.query.id : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      try {
        await deletePublicFolder(id)
        res.json({ ok: true })
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Löschen fehlgeschlagen.' })
      }
      return
    }

    if (route === 'public-catalog/item' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { folderId, title, description, shareToken, dialogId } = req.body as {
        folderId?: string
        title?: string
        description?: string
        shareToken?: string
        dialogId?: string
      }
      if (!folderId || !title?.trim()) {
        res.status(400).json({ error: 'Ordner und Titel fehlen.' })
        return
      }
      const item = await createPublicItem({
        folderId,
        title,
        description,
        shareToken,
        dialogId,
      })
      res.json({ item })
      return
    }

    if (route === 'public-catalog/item' && req.method === 'PATCH') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { id, ...patch } = req.body as {
        id?: string
        title?: string
        description?: string
        shareToken?: string
        dialogId?: string
        folderId?: string
        thumbnailUrl?: string
        videoUrl?: string
        pdfUrl?: string
      }
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const item = await updatePublicItem(id, patch)
      if (!item) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      res.json({ item })
      return
    }

    if (route === 'public-catalog/item' && req.method === 'DELETE') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const id = typeof req.query.id === 'string' ? req.query.id : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      await deletePublicItem(id)
      res.json({ ok: true })
      return
    }

    if (route === 'public-catalog/upload' && req.method === 'POST') {
      await requireRole((await requireAuth(req)).uid, ['master'])
      const { itemId, kind, dataBase64 } = req.body as {
        itemId?: string
        kind?: PublicCatalogMediaKind
        dataBase64?: string
      }
      if (!itemId || !kind || !dataBase64) {
        res.status(400).json({ error: 'itemId, kind und dataBase64 fehlen.' })
        return
      }
      if (!['thumbnail', 'video', 'pdf'].includes(kind)) {
        res.status(400).json({ error: 'Ungültiger Medientyp.' })
        return
      }
      const item = await getPublicCatalogItem(itemId)
      if (!item) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      const { buffer, contentType } = parseBase64Upload(dataBase64)
      const url = await uploadPublicCatalogMedia(itemId, kind, buffer, contentType)
      const patch =
        kind === 'thumbnail'
          ? { thumbnailUrl: url }
          : kind === 'video'
            ? { videoUrl: url }
            : { pdfUrl: url }
      const updated = await updatePublicItem(itemId, patch)
      res.json({ item: updated, url })
      return
    }

    if ((route === 'sync' || route === 'auth/sync') && req.method === 'POST') {
      const authUser = await requireAuth(req)
      const { name } = req.body as { name?: string }
      const userRecord = await adminAuth().getUser(authUser.uid)
      const isGoogle = userRecord.providerData.some(
        (p) => p.providerId === 'google.com',
      )
      const profile = await upsertUserProfile(authUser.uid, {
        name: name ?? userRecord.displayName ?? authUser.name ?? 'Nutzer',
        email: authUser.email ?? userRecord.email,
        authType: isGoogle ? 'google' : 'student',
      })
      res.json({
        user: await enrichClientUser(profile),
      })
      return
    }

    if (route === 'shared' && req.method === 'GET') {
      const token = req.query.token as string
      if (!token?.trim()) {
        res.status(400).json({ error: 'Freigabe-Link ungültig.' })
        return
      }
      const shared = await getDialogByShareToken(token.trim())
      if (!shared) {
        res.status(404).json({ error: 'Dialog nicht gefunden oder Freigabe beendet.' })
        return
      }
      const dialog = await viewSharedIn(shared, req.query.sprache, req.query.eigene)
      res.json({
        targets: filmTargets(shared),
        sources: filmSources(shared),
        // Der ganze Film fürs Abspielen (Storyboard, Bilder, Figuren), ohne Konto, Ordner und Arbeitsnotizen.
        dialog: publicFilmView(dialog),
      })
      return
    }

    if (route === 'dialog-share' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['teacher', 'master'])
      const { id, enabled } = req.body as { id?: string; enabled?: boolean }
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const dialog = await setDialogSharing(id, user.uid, enabled !== false, profile)
      if (!dialog) {
        res.status(404).json({
          error:
            'Dialog nicht gefunden oder Klasseninhalt (Klassen-Dialoge können nicht öffentlich geteilt werden).',
        })
        return
      }
      res.json({ dialog, shareToken: dialog.shareToken ?? null })
      return
    }

    if (route === 'folder-share' && req.method === 'POST') {
      const user = await requireAuth(req)
      await requireRole(user.uid, ['teacher', 'master'])
      const { id, enabled } = req.body as { id?: string; enabled?: boolean }
      if (!id) {
        res.status(400).json({ error: 'Ordner-ID fehlt.' })
        return
      }
      const result = await setFolderSharing(id, user.uid, enabled !== false)
      if (!result) {
        res.status(404).json({
          error: 'Persönlicher Ordner nicht gefunden.',
        })
        return
      }
      res.json(result)
      return
    }

    if (route === 'dialog-clone' && req.method === 'POST') {
      const user = await requireAuth(req)
      await requireRole(user.uid, ['teacher', 'master'])
      const { token, folderId } = req.body as {
        token?: string
        folderId?: string | null
      }
      if (!token?.trim()) {
        res.status(400).json({ error: 'Freigabe-Link ungültig.' })
        return
      }
      const source = await getDialogByShareToken(token.trim())
      if (!source) {
        res.status(404).json({ error: 'Dialog nicht gefunden oder Freigabe beendet.' })
        return
      }
      if (source.userId === user.uid) {
        res.status(400).json({ error: 'Das ist dein eigener Dialog.' })
        return
      }
      const dialog = await cloneDialog(source, user.uid, folderId ?? null)
      res.status(201).json({ dialog })
      return
    }

    if (route === 'films' && req.method === 'GET') {
      await requireAuth(req)
      const films = await listPublishedFilms()
      res.json({ films })
      return
    }

    if (route === 'publish-queue' && req.method === 'GET') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      if (!isPublishAdmin(profile)) {
        res.status(403).json({ error: 'Nur der Admin sieht die Warteschlange.' })
        return
      }
      const queue = await listPublishQueue()
      res.json({ queue })
      return
    }

    if (route === 'publish' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, level } = req.body as { dialogId?: string; level?: PublishLevel }
      if (!dialogId?.trim() || (level !== 'film' && level !== 'project')) {
        res.status(400).json({ error: 'dialogId und level fehlen.' })
        return
      }
      const dialog = await requestPublish(dialogId.trim(), user.uid, level, profile)
      if (!dialog) {
        res.status(404).json({ error: 'Projekt nicht gefunden.' })
        return
      }
      res.json({ dialog })
      return
    }

    if (route === 'publish-review' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, level, decision } = req.body as {
        dialogId?: string
        level?: PublishLevel
        decision?: 'live' | 'none'
      }
      if (!dialogId?.trim() || (level !== 'film' && level !== 'project')) {
        res.status(400).json({ error: 'dialogId und level fehlen.' })
        return
      }
      if (decision !== 'live' && decision !== 'none') {
        res.status(400).json({ error: 'Freigeben oder ablehnen.' })
        return
      }
      const dialog = await reviewPublish(dialogId.trim(), level, decision, profile)
      if (!dialog) {
        res.status(403).json({ error: 'Nur der Admin gibt frei.' })
        return
      }
      res.json({ dialog })
      return
    }

    if (route === 'library' && req.method === 'GET') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const library = await loadLibraryForUser(profile)
      res.json(library)
      return
    }

    if (route === 'classes') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['teacher', 'master'])
      if (req.method === 'GET') {
        const classes = await listClassesForTeacher(profile.id)
        res.json({ classes })
        return
      }
      if (req.method === 'POST') {
        const { name } = req.body as { name?: string }
        if (!name?.trim()) {
          res.status(400).json({ error: 'Klassenname fehlt.' })
          return
        }
        const classroom = await createClass(profile.id, name)
        res.status(201).json({ class: classroom })
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'class') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['teacher', 'master'])
      const id = (req.query.id ?? (req.body as { id?: string })?.id) as string
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      if (req.method === 'DELETE') {
        const ok = await deleteClass(id, profile.id, profile.role === 'master')
        if (!ok) {
          res.status(404).json({ error: 'Klasse nicht gefunden.' })
          return
        }
        res.json({ ok: true })
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'class-students') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['teacher', 'master'])
      const classId = (req.query.classId ??
        (req.body as { classId?: string })?.classId) as string
      if (!classId) {
        res.status(400).json({ error: 'classId fehlt.' })
        return
      }
      if (req.method === 'GET') {
        const students = await listStudentCodes(
          classId,
          profile.id,
          profile.role === 'master',
        )
        res.json({ students })
        return
      }
      if (req.method === 'POST') {
        const { label } = req.body as { label?: string }
        const student = await createStudentCode(
          classId,
          profile.id,
          label,
          profile.role === 'master',
        )
        res.status(201).json({ student })
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'class-student') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['teacher', 'master'])
      const code = (req.query.code ??
        (req.body as { code?: string })?.code) as string
      if (!code?.trim()) {
        res.status(400).json({ error: 'Code fehlt.' })
        return
      }
      if (req.method === 'DELETE') {
        const ok = await deleteStudentCode(
          code,
          profile.id,
          profile.role === 'master',
        )
        if (!ok) {
          res.status(404).json({ error: 'Schülercode nicht gefunden.' })
          return
        }
        res.json({ ok: true })
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'dialog-copy-to-class' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, classId, folderId } = req.body as {
        dialogId?: string
        classId?: string
        folderId?: string | null
      }
      if (!dialogId || !classId) {
        res.status(400).json({ error: 'dialogId und classId fehlen.' })
        return
      }
      const classroom = await getClass(classId)
      if (!classroom) {
        res.status(404).json({ error: 'Klasse nicht gefunden.' })
        return
      }
      const canAccess =
        profile.role === 'master' ||
        classroom.teacherId === profile.id ||
        profile.classIds.includes(classId)
      if (!canAccess) {
        throw new HttpError('Keine Berechtigung für diese Klasse.', 403)
      }
      const source = await getDialog(dialogId, user.uid, profile)
      if (!source) {
        res.status(404).json({ error: 'Dialog nicht gefunden.' })
        return
      }
      const targetFolderId = folderId ?? classroom.rootFolderId
      await assertClassFolderAccess(
        targetFolderId,
        profile.id,
        profile.role,
        profile.classIds,
        'read',
      )
      const dialog = await cloneDialog(source, user.uid, targetFolderId)
      res.status(201).json({ dialog })
      return
    }

    if (route === 'billing/status' && req.method === 'GET') {
      const user = await requireAuth(req)
      const profile = await getUserProfile(user.uid)
      if (!profile) throw new HttpError('Profil nicht gefunden.', 401)
      res.json({
        user: await enrichClientUser(profile),
        client: profileToClientUser(profile),
        stripeConfigured: isStripeConfigured(),
        priceCents: PRO_PRICE_CENTS,
        subscriptionStatus: profile.subscriptionStatus,
        proActive: isProActive(profile.role, profile.subscriptionStatus),
      })
      return
    }

    if (route === 'billing/checkout' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['teacher', 'master'])
      const { successUrl, cancelUrl } = req.body as {
        successUrl?: string
        cancelUrl?: string
      }
      if (!successUrl?.trim() || !cancelUrl?.trim()) {
        res.status(400).json({ error: 'successUrl und cancelUrl fehlen.' })
        return
      }
      const session = await createProCheckoutSession({
        uid: profile.id,
        email: profile.email,
        successUrl: successUrl.trim(),
        cancelUrl: cancelUrl.trim(),
      })
      res.json(session)
      return
    }

    if (route === 'billing/confirm' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { sessionId } = req.body as { sessionId?: string }
      if (!sessionId?.trim()) {
        res.status(400).json({ error: 'sessionId fehlt.' })
        return
      }
      await confirmCheckoutSession(sessionId.trim(), user.uid)
      const profile = await requireProfile(user.uid)
      res.json({ user: await enrichClientUser(profile) })
      return
    }

    if (route === 'billing/dev-unlock' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireRole(user.uid, ['master'])
      await unlockProManually(profile.id)
      const updated = await requireProfile(profile.id)
      res.json({ user: await enrichClientUser(updated) })
      return
    }

    if (route === 'story-projects' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { title, filmPrompt, targetLanguage, parentId } = req.body as {
        title?: string
        filmPrompt?: string
        targetLanguage?: string
        parentId?: string | null
      }
      if (!targetLanguage) {
        res.status(400).json({ error: 'Zielsprache fehlt.' })
        return
      }
      if (parentId) {
        const parent = await getFolder(parentId)
        if (!parent) {
          res.status(400).json({ error: 'Ordner nicht gefunden.' })
          return
        }
        if (parent.scope === 'class') {
          await assertClassFolderAccess(
            parentId,
            profile.id,
            profile.role,
            profile.classIds,
            'read',
          )
        } else if (parent.userId !== user.uid) {
          throw new HttpError('Keine Berechtigung.', 403)
        }
      }
      await consumeQuota(profile, 'dialogCreates')
      try {
        const result = await createStoryProject(user.uid, {
          title: title ?? '',
          filmPrompt: filmPrompt ?? '',
          targetLanguage,
          parentId: parentId ?? null,
        })
        res.status(201).json(result)
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Geschichte konnte nicht angelegt werden.',
        })
      }
      return
    }

    if (route === 'story-episode' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { sourceId } = req.body as { sourceId?: string }
      if (!sourceId) {
        res.status(400).json({ error: 'Welche Geschichte?' })
        return
      }
      await consumeQuota(profile, 'dialogCreates')
      try {
        res.status(201).json(await createEpisodeFrom(user.uid, sourceId, profile))
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Die neue Folge konnte nicht angelegt werden.',
        })
      }
      return
    }

    if (route === 'story-project-wrap' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const result = await wrapDialogAsStory(user.uid, dialogId, profile)
        res.json(result)
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Konnte die Geschichte nicht in einen Ordner legen.',
        })
      }
      return
    }

    if (route === 'story-project') {
      const user = await requireAuth(req)
      const id = (req.query.id ?? (req.body as { id?: string })?.id) as string
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const existing = await getFolder(id)
      if (!existing) {
        res.status(404).json({ error: 'Ordner nicht gefunden.' })
        return
      }
      const profile = await requireProfile(user.uid)
      if (existing.scope === 'class') {
        await assertClassFolderAccess(
          id,
          profile.id,
          profile.role,
          profile.classIds,
          'manage',
        )
      } else if (existing.userId !== user.uid) {
        throw new HttpError('Keine Berechtigung.', 403)
      }
      if (req.method === 'DELETE') {
        try {
          const ok = await deleteStoryProject(user.uid, id, profile)
          if (!ok) {
            res.status(404).json({ error: 'Ordner nicht gefunden.' })
            return
          }
          res.json({ ok: true })
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Geschichte konnte nicht gelöscht werden.',
          })
        }
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'folders') {
      const user = await requireAuth(req)
      if (req.method === 'POST') {
        const { name, parentId } = req.body as {
          name?: string
          parentId?: string | null
        }
        if (!name?.trim()) {
          res.status(400).json({ error: 'Ordnername fehlt.' })
          return
        }
        if (parentId) {
          const parent = await getFolder(parentId)
          if (parent?.scope === 'class') {
            const profile = await requireProfile(user.uid)
            await assertClassFolderAccess(
              parentId,
              profile.id,
              profile.role,
              profile.classIds,
              'manage',
            )
          }
        }
        try {
          const folder = await createFolder(user.uid, name, parentId ?? null)
          res.status(201).json({ folder })
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Ordner konnte nicht erstellt werden.',
          })
        }
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'folder') {
      const user = await requireAuth(req)
      const id = (req.query.id ?? (req.body as { id?: string })?.id) as string
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const existing = await getFolder(id)
      if (!existing) {
        res.status(404).json({ error: 'Ordner nicht gefunden.' })
        return
      }
      const profile = await requireProfile(user.uid)
      if (existing.scope === 'class') {
        await assertClassFolderAccess(
          id,
          profile.id,
          profile.role,
          profile.classIds,
          'manage',
        )
      } else if (existing.userId !== user.uid) {
        throw new HttpError('Keine Berechtigung.', 403)
      }

      if (req.method === 'PATCH') {
        const { name, parentId } = req.body as {
          name?: string
          parentId?: string | null
        }
        try {
          const folder = await updateFolder(id, { name, parentId })
          if (!folder) {
            res.status(404).json({ error: 'Ordner nicht gefunden.' })
            return
          }
          res.json({ folder })
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Ordner konnte nicht aktualisiert werden.',
          })
        }
        return
      }
      if (req.method === 'DELETE') {
        try {
          const ok = await deleteFolder(id)
          if (!ok) {
            res.status(404).json({ error: 'Ordner nicht gefunden.' })
            return
          }
          res.json({ ok: true })
        } catch (err) {
          res.status(400).json({
            error: err instanceof Error ? err.message : 'Ordner konnte nicht gelöscht werden.',
          })
        }
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'dialogs') {
      const user = await requireAuth(req)
      if (req.method === 'GET') {
        const dialogs = await listDialogs(user.uid)
        res.json({ dialogs })
        return
      }
      if (req.method === 'POST') {
        const profile = await requireProfile(user.uid)
        const {
          title,
          sourceLanguage,
          targetLanguage,
          length,
          sections,
          folderId,
          creationMode,
          creationPrompt,
          creationChat,
          imageDirection,
          filmPrompt,
          soundDirection,
          speechDirection,
          filmInventory,
        } = req.body as {
          title?: string
          sourceLanguage?: string
          targetLanguage?: string
          length?: string
          sections?: DialogSection[]
          folderId?: string | null
          creationMode?: string
          creationPrompt?: string
          creationChat?: Dialog['creationChat']
          imageDirection?: string
          filmPrompt?: string
          soundDirection?: string
          speechDirection?: string
          filmInventory?: Dialog['filmInventory']
        }
        if (!title || !targetLanguage || !length || !sections?.length) {
          res.status(400).json({ error: 'Pflichtfelder fehlen.' })
          return
        }
        if (folderId) {
          const folder = await getFolder(folderId)
          if (folder?.scope === 'class') {
            await assertClassFolderAccess(
              folderId,
              profile.id,
              profile.role,
              profile.classIds,
              'read',
            )
          }
        }
        await consumeQuota(profile, 'dialogCreates')
        const dialog = await createDialog(user.uid, {
          title,
          sourceLanguage: sourceLanguage ?? 'de',
          targetLanguage,
          length: length as 'short' | 'medium' | 'long',
          sections,
          folderId: folderId ?? null,
          creationMode: creationMode as Dialog['creationMode'] | undefined,
          creationPrompt,
          creationChat,
          imageDirection,
          filmPrompt,
          soundDirection,
          speechDirection,
          filmInventory: filmInventory ?? undefined,
        })
        res.status(201).json({ dialog })
        return
      }
      methodNotAllowed(res)
      return
    }

    if (route === 'dialog' || route.startsWith('dialogs/')) {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const id =
        route.startsWith('dialogs/')
          ? route.slice('dialogs/'.length)
          : ((req.query.id ?? (req.body as { id?: string })?.id) as string)
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      if (req.method === 'GET') {
        const dialog = await getDialog(id, user.uid, profile)
        if (!dialog) {
          res.status(404).json({ error: 'Dialog nicht gefunden.' })
          return
        }
        res.json({ dialog })
        return
      }
      if (req.method === 'PATCH') {
        const dialog = await updateDialog(id, user.uid, req.body, profile)
        if (!dialog) {
          res.status(404).json({ error: 'Dialog nicht gefunden.' })
          return
        }
        if (typeof (req.body as { title?: unknown }).title === 'string') {
          await syncStoryFolderName(dialog.folderId, dialog.title)
        }
        res.json({ dialog })
        return
      }
      if (req.method === 'DELETE') {
        const existingDialog = await getDialog(id, user.uid, profile)
        const folderId = existingDialog?.folderId ?? null
        const ok = await deleteDialog(id, user.uid, profile)
        if (!ok) {
          res.status(404).json({ error: 'Dialog nicht gefunden.' })
          return
        }
        await deleteEmptyStoryFolder(folderId)
        res.json({ ok: true })
        return
      }
      methodNotAllowed(res)
      return
    }

    if ((route === 'tts-status' || route === 'tts/status') && req.method === 'GET') {
      const lang = req.query.lang as string | undefined
      const health = await checkTtsHealth(lang)
      res.json(health)
      return
    }

    if (route === 'tts' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, lineId, rate } = req.body as {
        dialogId?: string
        lineId?: string
        rate?: number
      }
      if (!dialogId || !lineId) {
        res.status(400).json({ error: 'dialogId und lineId fehlen.' })
        return
      }
      try {
        const result = await getOrCreateLineAudio(
          dialogId,
          user.uid,
          lineId,
          rate ?? 0.85,
        )
        res.json({
          audioUrl: result.audioUrl,
          cached: result.cached,
          dialog: result.dialog,
        })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'eleven-voices' && req.method === 'GET') {
      await requireAuth(req)
      const language = String(req.query.language || '').trim()
      if (!language) {
        res.status(400).json({ error: 'Sprache fehlt.' })
        return
      }
      try {
        const { elevenSpeechReady, elevenVoiceChoices } = await import('../lib/eleven-speech.js')
        const { voiceChoiceId } = await import('../shared/eleven-voices.js')
        if (!elevenSpeechReady()) {
          res.json({ ready: false, voices: [] })
          return
        }
        const voices = await elevenVoiceChoices(language)
        res.json({
          ready: true,
          voices: voices.map((voice) => ({
            id: voiceChoiceId(voice),
            name: voice.name,
            gender: voice.gender,
            age: voice.age || '',
            accent: voice.accent || '',
            descriptive: voice.descriptive || '',
            previewUrl: voice.previewUrl || '',
            narrator: Boolean(voice.narrator),
          })),
        })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'tts-preview' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, speaker, voiceName, gender } = req.body as {
        dialogId?: string
        speaker?: string
        voiceName?: string
        gender?: 'male' | 'female'
      }
      if (!dialogId || !speaker) {
        res.status(400).json({ error: 'dialogId und Sprecher fehlen.' })
        return
      }
      try {
        const dialog = await getDialog(dialogId, user.uid)
        if (!dialog) {
          res.status(404).json({ error: 'Dialog nicht gefunden.' })
          return
        }
        const sample =
          dialog.sections
            .flatMap((s) => s.lines)
            .find((l) => l.speaker.trim() === speaker.trim() && l.text.trim())?.text.trim() || 'سلام.'
        const { getSpeakerVoice } = await import('../lib/speaker-voice.js')
        const base = getSpeakerVoice(dialog, speaker)
        const tts = await synthesizeSpeech({
          text: sample,
          languageCode: dialog.targetLanguage,
          gender: gender ?? base.gender,
          voiceName: voiceName || base.voiceName,
          voicePrompt: base.voicePrompt,
          speakerIndex: 0,
        })
        res.json({ audioBase64: tts.audioBase64, mimeType: tts.mimeType })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-audio-export' && req.method === 'GET') {
      const user = await requireAuth(req)
      const dialogId = req.query.dialogId as string | undefined
      const format = (req.query.format as string | undefined) ?? 'zip'
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      if (format !== 'zip') {
        res.status(400).json({ error: 'Nur format=zip über die API. WAV wird im Browser erstellt.' })
        return
      }
      try {
        const { buffer, filename } = await exportDialogAudioZip(dialogId, user.uid)
        res.setHeader('Content-Type', 'application/zip')
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`)
        res.send(buffer)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-audio-line' && req.method === 'GET') {
      const user = await requireAuth(req)
      const dialogId = req.query.dialogId as string | undefined
      const lineId = req.query.lineId as string | undefined
      if (!dialogId || !lineId) {
        res.status(400).json({ error: 'dialogId und lineId fehlen.' })
        return
      }
      try {
        const dialog = await getDialog(dialogId, user.uid)
        if (!dialog) {
          res.status(404).json({ error: 'Dialog nicht gefunden.' })
          return
        }
        const speaker = typeof req.query.speaker === 'string' ? req.query.speaker.trim() : ''
        // Weitere Sprachfassung: Ton liegt im Ordner der Sprache (dialog-audio/<film>/<sprache>/).
        const lang = typeof req.query.lang === 'string' ? req.query.lang.trim().toLowerCase() : ''
        const inFassung = /^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(lang) && lang !== dialog.targetLanguage.toLowerCase()
        const fassungLine = inFassung ? (await readFassung(dialog.id, lang))?.lines[lineId] : undefined
        if (inFassung && !fassungLine) {
          res.status(404).json({ error: 'Keine Audiodatei für diese Zeile.' })
          return
        }
        const source = inFassung ? fassungLine : findLineInDialog(dialog, lineId)?.line
        const chorusTake = speaker
          ? (source?.chorusAudio ?? []).find(
              (item) => item.speaker.trim().toLowerCase() === speaker.toLowerCase() && item.audioUrl,
            )
          : undefined
        const audioUrl = chorusTake?.audioUrl || source?.audioUrl
        if (!audioUrl) {
          res.status(404).json({ error: 'Keine Audiodatei für diese Zeile.' })
          return
        }
        let buffer: Buffer
        try {
          buffer = await downloadLineAudio(inFassung ? `${dialogId}/${lang}` : dialogId, lineId, chorusTake && speaker ? speaker : undefined)
        } catch {
          const remote = await fetch(audioUrl)
          if (!remote.ok) throw new Error('Audiodatei nicht lesbar.')
          buffer = Buffer.from(await remote.arrayBuffer())
        }
        res.setHeader('Content-Type', 'audio/mpeg')
        res.setHeader('Cache-Control', 'private, max-age=3600')
        res.send(buffer)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-image' && req.method === 'GET') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const dialogId = req.query.dialogId as string | undefined
      const lineId = req.query.lineId as string | undefined
      if (!dialogId || !lineId) {
        res.status(400).json({ error: 'dialogId und lineId fehlen.' })
        return
      }
      try {
        const dialog = await getDialog(dialogId, user.uid, profile)
        if (!dialog) {
          res.status(404).json({ error: 'Dialog nicht gefunden.' })
          return
        }
        const found = findLineInDialog(dialog, lineId)
        if (!found) {
          res.status(404).json({ error: 'Zeile nicht gefunden.' })
          return
        }
        const watched = watchPictureForLine(dialog, lineId)
        const mouth = req.query.part === 'mouth'
        const imageUrl = mouth
          ? benchMouthUrlForLine(dialog, lineId, found.line.speaker) || null
          : watched?.url || found.line.imageUrl || found.section.imageUrl || null
        if (!imageUrl) {
          res.status(404).json({ error: 'Kein Bild für diese Zeile.' })
          return
        }
        const { playUrlFrom } = await import('../shared/image-play.js')
        const { ensurePlayForUrl } = await import('../lib/image-play.js')
        const playUrl = playUrlFrom(imageUrl)
        await ensurePlayForUrl(imageUrl)
        const { buffer, contentType } = await downloadImageByUrl(playUrl)
        res.setHeader('Content-Type', contentType)
        res.setHeader('Cache-Control', 'private, max-age=3600')
        res.send(buffer)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-ensure-audio' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, rate, force, lineIds, followUp, passId, callIndex } = req.body as {
        dialogId?: string
        rate?: number
        force?: boolean
        lineIds?: string[]
        followUp?: boolean
        passId?: string
        callIndex?: number
      }
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      if (followUp === true) {
        const profile = await requireProfile(user.uid)
        await assertCanUseAi(profile)
      } else {
        const profile = await gateAi(user.uid)
        await consumeQuota(profile, 'slideshowPreps')
      }
      try {
        const ids = Array.isArray(lineIds)
          ? lineIds.map((id) => String(id)).filter(Boolean).slice(0, 3)
          : undefined
        const runId = typeof passId === 'string' ? passId : undefined
        const index = Number.isFinite(callIndex) ? Math.floor(Number(callIndex)) : undefined
        const result = await ensureDialogAudio(dialogId, user.uid, rate ?? 0.85, {
          force: force === true,
          lineIds: ids,
          limit: 3,
          passId: runId,
          callIndex: index,
        })
        const freshIds = result.freshIds ?? []
        const failedIds = runId
          ? result.failedIds
          : [...new Set([...result.failedIds, ...freshIds])]
        res.json({ ...result, failedIds, freshIds })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-audio-check' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, lineIds } = (req.body ?? {}) as { dialogId?: string; lineIds?: string[] }
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const profile = await requireProfile(user.uid)
      await assertCanUseAi(profile)
      try {
        const { checkDialogAudio } = await import('../lib/hoerprobe.js')
        const ids = Array.isArray(lineIds) ? lineIds.map(String).filter(Boolean).slice(0, 12) : undefined
        res.json(await checkDialogAudio(dialogId, user.uid, ids))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-hear-both' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, lineId } = req.body as { dialogId?: string; lineId?: string }
      if (!dialogId?.trim() || !lineId?.trim()) {
        res.status(400).json({ error: 'dialogId und lineId fehlen.' })
        return
      }
      try {
        const result = await hearLineBoth(dialogId.trim(), user.uid, lineId.trim())
        res.json(result)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'dialog-regenerate-speaker-audio' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, speaker } = req.body as { dialogId?: string; speaker?: string }
      if (!dialogId || !speaker?.trim()) {
        res.status(400).json({ error: 'dialogId und speaker fehlen.' })
        return
      }
      try {
        const result = await regenerateSpeakerAudio(dialogId, user.uid, speaker.trim())
        res.json(result)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (
      (route === 'ai-status' || route === 'ai/status') &&
      req.method === 'GET'
    ) {
      handleAiStatus(req, res)
      return
    }
    if (
      (route === 'topic' || route === 'ai/topic' || route === 'ai/generate/topic') &&
      req.method === 'POST'
    ) {
      return handleGenerateTopic(req, res)
    }
    if (
      (route === 'sentences' ||
        route === 'ai/sentences' ||
        route === 'ai/generate/sentences') &&
      req.method === 'POST'
    ) {
      return handleGenerateSentences(req, res)
    }
    if (
      (route === 'chat' || route === 'ai/chat' || route === 'ai/generate/chat') &&
      req.method === 'POST'
    ) {
      return handleGenerateChat(req, res)
    }
    if (
      (route === 'translate' || route === 'ai/translate') &&
      req.method === 'POST'
    ) {
      return handleTranslate(req, res)
    }
    if (
      (route === 'birkenbihl' || route === 'ai/birkenbihl') &&
      req.method === 'POST'
    ) {
      return handleBirkenbihl(req, res)
    }
    if ((route === 'fill-source' || route === 'ai/fill-source') && req.method === 'POST') {
      return handleFillSource(req, res)
    }
    if ((route === 'word-phonetic' || route === 'ai/word-phonetic') && req.method === 'POST') {
      return handleWordPhonetic(req, res)
    }

    if ((route === 'short-title' || route === 'ai/short-title') && req.method === 'POST') {
      return handleShortTitle(req, res)
    }

    if ((route === 'natural-dialog' || route === 'ai/natural-dialog') && req.method === 'POST') {
      return handleNaturalDialog(req, res)
    }

    if ((route === 'line-native' || route === 'ai/line-native') && req.method === 'POST') {
      return handleRewriteLine(req, res)
    }
    if ((route === 'split' || route === 'ai/split') && req.method === 'POST') {
      return handleSplit(req, res)
    }
    if (
      (route === 'image-lines' || route === 'ai/image-lines') &&
      req.method === 'POST'
    ) {
      return handleImageLines(req, res)
    }
    if ((route === 'image' || route === 'ai/image') && req.method === 'POST') {
      return handleImage(req, res)
    }
    if (
      (route === 'image-all' || route === 'ai/image-all') &&
      req.method === 'POST'
    ) {
      return handleImageAll(req, res)
    }
    if (
      (route === 'visual-brief' || route === 'ai/visual-brief') &&
      req.method === 'POST'
    ) {
      return handleVisualBrief(req, res)
    }
    if (
      (route === 'visual-test' || route === 'ai/visual-test') &&
      req.method === 'POST'
    ) {
      return handleVisualTest(req, res)
    }
    if (
      (route === 'visual-critic' || route === 'ai/visual-critic') &&
      req.method === 'POST'
    ) {
      return handleVisualCritic(req, res)
    }

    // --- Film: Dialog → billiges Storyboard, Bibliothek zuerst ---
    if (route === 'film-storyboard' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string; cheapAi?: boolean }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await planFilmStoryboard(dialogId.trim(), user.uid, profile, {
        cheapAi: false,
      })
      res.json(result)
      return
    }

    if (route === 'film-storyboard-reset' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await resetFilmStoryboardFromDialog(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-episode-clothing' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        res.json(await planEpisodeClothing(dialogId.trim(), user.uid))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-lina-script' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, idea, draft, punkte } = req.body as { dialogId?: string; idea?: string; draft?: string; punkte?: SaraPoint[] }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const revise = typeof draft === 'string' && draft.trim() && Array.isArray(punkte) ? { draft, punkte } : undefined
        res.json(await writeEpisodeScript(dialogId.trim(), user.uid, typeof idea === 'string' ? idea : '', revise))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-sara-script' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, script } = req.body as { dialogId?: string; script?: string }
      if (!dialogId?.trim() || typeof script !== 'string' || !script.trim()) {
        res.status(400).json({ error: 'dialogId oder Drehbuch fehlt.' })
        return
      }
      try {
        const dialog = await getDialog(dialogId.trim(), user.uid)
        if (!dialog || dialog.userId !== user.uid) throw new Error('Die Folge wurde nicht gefunden.')
        res.json(await saraReviewScript(await seriesContextFor(dialog), script))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-from-prompt' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { prompt, targetLanguage, mode, answers, sourceLanguage } = req.body as {
        prompt?: string
        targetLanguage?: string
        mode?: 'embellish' | 'ask' | 'lucky'
        answers?: string
        length?: 'short' | 'medium' | 'long'
        sourceLanguage?: string
      }
      if (!prompt?.trim() || !targetLanguage) {
        res.status(400).json({ error: 'Prompt und Sprache fehlen.' })
        return
      }
      const draftMode = mode === 'embellish' || mode === 'ask' || mode === 'lucky' ? mode : 'lucky'
      const result = await generateFilmFromPrompt(
        prompt.trim(),
        targetLanguage,
        draftMode,
        answers,
        sourceLanguage || 'de',
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-regenerate' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, sceneIds } = req.body as { dialogId?: string; sceneIds?: string[] }
      if (!dialogId?.trim() || !sceneIds?.length) {
        res.status(400).json({ error: 'dialogId und sceneIds fehlen.' })
        return
      }
      const result = await regenerateFilmScenes(dialogId.trim(), user.uid, sceneIds, profile)
      res.json(result)
      return
    }

    if (route === 'film-storyboard-comment' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, comment } = req.body as {
        dialogId?: string
        panelId?: string
        comment?: string
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await commentFilmPanel(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        comment ?? '',
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-cues' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, soundCue, imageCue, speechCue } = req.body as {
        dialogId?: string
        panelId?: string
        soundCue?: string
        imageCue?: string
        speechCue?: string
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await cueFilmPanel(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        { soundCue, imageCue, speechCue },
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-scene-note' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, sceneId, noteDe } = req.body as {
        dialogId?: string
        sceneId?: string
        noteDe?: string
      }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      const result = await noteFilmScene(
        dialogId.trim(),
        user.uid,
        sceneId.trim(),
        noteDe ?? '',
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-scene-music-line' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, sceneId, musicLine } = req.body as {
        dialogId?: string
        sceneId?: string
        musicLine?: string
      }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      const result = await musicFilmScene(
        dialogId.trim(),
        user.uid,
        sceneId.trim(),
        musicLine ?? '',
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-insert-panel' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, afterPanelId, text } = req.body as {
        dialogId?: string
        afterPanelId?: string
        text?: string
      }
      if (!dialogId?.trim() || !afterPanelId?.trim() || !text?.trim()) {
        res.status(400).json({ error: 'dialogId, afterPanelId und text fehlen.' })
        return
      }
      const result = await insertFilmPanel(
        dialogId.trim(),
        user.uid,
        afterPanelId.trim(),
        text.trim(),
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-remove-panel' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as {
        dialogId?: string
        panelId?: string
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await removeFilmPanel(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-storyboard-pack' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const {
        dialogId,
        panelId,
        speaker,
        imageCue,
        directorNote,
        soundCue,
        nativeText,
        stillCorrection,
        stillMarkRedo,
        refApprovedByUser,
      } = req.body as {
        dialogId?: string
        panelId?: string
        speaker?: string | null
        imageCue?: string
        directorNote?: string
        soundCue?: string
        nativeText?: string
        stillCorrection?: string | null
        stillMarkRedo?: boolean | null
        refApprovedByUser?: boolean | null
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await saveFilmPack(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        { speaker, imageCue, directorNote, soundCue, nativeText, stillCorrection, stillMarkRedo, refApprovedByUser },
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-approve-scene-refs' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, sceneId } = req.body as { dialogId?: string; sceneId?: string }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      const result = await approveFilmSceneRefs(dialogId.trim(), user.uid, sceneId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-storyboard-insert-scene' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, afterSceneId, title } = req.body as {
        dialogId?: string
        afterSceneId?: string | null
        title?: string
      }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await insertFilmScene(
        dialogId.trim(),
        user.uid,
        afterSceneId ?? null,
        title?.trim() || 'Neue Szene',
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-remove-scene' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, sceneId, after } = req.body as {
        dialogId?: string
        sceneId?: string
        after?: boolean
      }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      const result = await removeFilmScene(
        dialogId.trim(),
        user.uid,
        sceneId.trim(),
        profile,
        { after: Boolean(after) },
      )
      res.json(result)
      return
    }

    if (route === 'film-scene-dialog' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, sceneId } = req.body as { dialogId?: string; sceneId?: string }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      const result = await writeFilmSceneDialog(
        dialogId.trim(),
        user.uid,
        sceneId.trim(),
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-scene-music' && req.method === 'POST') {
      await requireAuth(req)
      res.json({ cached: true, fallback: true, library: true })
      return
    }

    if (route === 'sound-library' && req.method === 'GET') {
      res.json(await libraryStatus())
      return
    }

    if (route === 'sound-library-file' && req.method === 'GET') {
      const slot = String(req.query.slot || '')
      const id = String(req.query.id || '')
      const file = await readLibraryClip(slot, id)
      if (!file) {
        res.status(404).json({ error: 'Dieses Stück fehlt.' })
        return
      }
      res.setHeader('Content-Type', file.mime)
      res.setHeader('Cache-Control', 'public, max-age=86400')
      res.send(file.buffer)
      return
    }

    if (route === 'dialog-play-images' && req.method === 'POST') {
      const { dialogId, cursor, shareToken } = (req.body ?? {}) as {
        dialogId?: string
        cursor?: string
        shareToken?: string
      }
      const start = Number(cursor)
      const index = Number.isFinite(start) && start > 0 ? start : 0
      let dialog = null
      if (shareToken?.trim()) {
        dialog = await getDialogByShareToken(shareToken.trim())
      } else {
        const user = await requireAuth(req)
        const profile = await requireProfile(user.uid)
        if (!dialogId?.trim()) {
          res.status(400).json({ error: 'dialogId fehlt.' })
          return
        }
        dialog = await getDialog(dialogId.trim(), user.uid, profile)
      }
      if (!dialog) {
        res.status(404).json({ error: 'Dialog nicht gefunden.' })
        return
      }
      try {
        const { ensureDialogPlayImages } = await import('../lib/image-play.js')
        const result = await ensureDialogPlayImages(dialog, index)
        res.json({
          made: result.made,
          already: result.already,
          missing: result.missing,
          cursor: result.done ? null : String(result.index),
          done: result.done,
        })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'image-thumbs' && req.method === 'POST') {
      const user = await requireAuth(req)
      await requireRole(user.uid, ['master'])
      const { cursor } = (req.body ?? {}) as { cursor?: string }
      const { backfillImageThumbs } = await import('../lib/image-thumb-backfill.js')
      const result = await backfillImageThumbs(typeof cursor === 'string' ? cursor : undefined)
      res.json(result)
      return
    }

    if (route === 'sound-library' && req.method === 'POST') {
      const user = await requireAuth(req)
      await requireRole(user.uid, ['master'])
      const { slot, id } = req.body as { slot?: string; id?: string }
      if (!slot?.trim() || !id?.trim()) {
        res.status(400).json({ error: 'slot und id fehlen.' })
        return
      }
      const result = await generateLibraryClip(slot.trim(), id.trim())
      res.json(result)
      return
    }

    if (route === 'film-scene-music-file' && req.method === 'GET') {
      const user = await requireAuth(req)
      const dialogId = String(req.query.dialogId || '').trim()
      const sceneId = String(req.query.sceneId || '').trim()
      if (!dialogId || !sceneId) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      const dialog = await getDialog(dialogId, user.uid)
      if (!dialog) {
        res.status(404).json({ error: 'Dialog nicht gefunden.' })
        return
      }
      const { downloadSceneMusic } = await import('../lib/audio-storage.js')
      const buffer = await downloadSceneMusic(dialogId, sceneId)
      if (!buffer) {
        res.status(404).json({ error: 'Keine eigene Musik.' })
        return
      }
      res.setHeader('Content-Type', 'audio/mpeg')
      res.setHeader('Cache-Control', 'private, max-age=3600')
      res.send(buffer)
      return
    }

    if (
      (route === 'film-scene-music-make' || route === 'film-scene-music-mood' || route === 'film-scene-music-drop') &&
      req.method === 'POST'
    ) {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, sceneId, mood, wish } = (req.body ?? {}) as {
        dialogId?: string
        sceneId?: string
        mood?: unknown
        wish?: unknown
      }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId und sceneId fehlen.' })
        return
      }
      try {
        const music = await import('../lib/film-scene-music.js')
        let dialog
        if (route === 'film-scene-music-make') {
          await gateAi(user.uid)
          dialog = await music.makeSceneMusic(
            dialogId.trim(),
            user.uid,
            sceneId.trim(),
            typeof wish === 'string' ? wish : '',
            profile,
          )
        } else if (route === 'film-scene-music-mood') {
          dialog = await music.pickSceneMusicMood(
            dialogId.trim(),
            user.uid,
            sceneId.trim(),
            typeof mood === 'string' ? mood : '',
            profile,
          )
        } else {
          dialog = await music.dropSceneMusic(dialogId.trim(), user.uid, sceneId.trim(), profile)
        }
        res.json({ dialog })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-scene-music-audio' && req.method === 'GET') {
      const user = await requireAuth(req)
      const dialogId = req.query.dialogId as string | undefined
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const dialog = await getDialog(dialogId.trim(), user.uid)
      if (!dialog) {
        res.status(404).json({ error: 'Dialog nicht gefunden.' })
        return
      }
      try {
        const buffer = await readSceneBed(dialogId.trim())
        res.setHeader('Content-Type', 'audio/mpeg')
        res.setHeader('Cache-Control', 'private, max-age=3600')
        res.send(buffer)
      } catch {
        res.status(404).json({ error: 'Keine Szenenmusik.' })
      }
      return
    }

    if (route === 'film-storyboard-sketch' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await sketchFilmPanel(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-storyboard-still-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, panelId, styleId, note } = req.body as {
        dialogId?: string
        panelId?: string
        styleId?: string
        note?: string
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      if (!note?.trim()) {
        res.status(400).json({ error: 'Schreib zuerst einen kurzen Hinweis, dann «Bild ändern».' })
        return
      }
      try {
        const packzettel = await planFilmPanelStillEdit(
          dialogId.trim(),
          user.uid,
          panelId.trim(),
          note.trim(),
          profile,
          styleId?.trim(),
        )
        res.json({ packzettel })
      } catch (err) {
        if (err instanceof HttpError) throw err
        console.error('[film-storyboard-still-plan]', err)
        throw err
      }
      return
    }

    if (route === 'film-regiebuch' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, edit, fresh } = req.body as { dialogId?: string; edit?: unknown; fresh?: boolean }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const clean = edit === undefined ? undefined : sanitizeRegiebuchEdit(edit)
      if (edit !== undefined && !clean) {
        res.status(400).json({ error: 'Das Regiebuch ist leer.' })
        return
      }
      const result = await regiebuchFilm(
        dialogId.trim(),
        user.uid,
        { edit: clean ?? undefined, fresh: fresh === true },
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-storyboard-prepare' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, styleId, skipPlates } = req.body as { dialogId?: string; styleId?: string; skipPlates?: boolean }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await prepareFilmReferences(dialogId.trim(), user.uid, styleId?.trim(), profile, {
        skipPlates: skipPlates === true,
      })
      res.json(result)
      return
    }

    if (route === 'film-scene-review' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, sceneId, fresh } = req.body as { dialogId?: string; sceneId?: string; fresh?: boolean }
      if (!dialogId?.trim() || !sceneId?.trim()) {
        res.status(400).json({ error: 'dialogId oder sceneId fehlt.' })
        return
      }
      const result = await reviewFilmScene(dialogId.trim(), user.uid, sceneId.trim(), profile, { fresh: fresh === true })
      res.json(result)
      return
    }

    if (route === 'film-room-plate' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, place, note, styleId } = req.body as {
        dialogId?: string
        place?: string
        note?: string
        styleId?: string
      }
      if (!dialogId?.trim() || !place?.trim()) {
        res.status(400).json({ error: 'dialogId oder Ort fehlt.' })
        return
      }
      const result = await redrawRoomPlate(dialogId.trim(), user.uid, place.trim(), {
        note: note?.trim(),
        styleId: styleId?.trim(),
        profile,
      })
      res.json(result)
      return
    }

    if (route === 'film-portrait' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, person, note, styleId } = req.body as {
        dialogId?: string
        person?: string
        note?: string
        styleId?: string
      }
      if (!dialogId?.trim() || !person?.trim()) {
        res.status(400).json({ error: 'dialogId oder Person fehlt.' })
        return
      }
      const result = await redrawSpeakerPortrait(dialogId.trim(), user.uid, person.trim(), {
        note: note?.trim(),
        styleId: styleId?.trim(),
        profile,
      })
      res.json(result)
      return
    }

    if (route === 'film-konfig-chat' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, mode, target, message, attachments } = req.body as {
        dialogId?: string
        mode?: 'figures' | 'rooms' | 'stills'
        target?: string
        message?: string
        attachments?: import('../shared/film-konfig.js').KonfigAttachment[]
      }
      if (!dialogId?.trim() || !mode || !target?.trim() || !message?.trim()) {
        res.status(400).json({ error: 'dialogId, Modus, Ziel oder Nachricht fehlt.' })
        return
      }
      const result = await konfigChat(
        dialogId.trim(),
        user.uid,
        mode,
        target.trim(),
        message.trim(),
        Array.isArray(attachments) ? attachments : [],
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-konfig-seed-still' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId oder panelId fehlt.' })
        return
      }
      const result = await konfigSeedStillPanel(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-konfig-paint' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, bundleKey, styleId } = req.body as {
        dialogId?: string
        bundleKey?: string
        styleId?: string
      }
      if (!dialogId?.trim() || !bundleKey?.trim()) {
        res.status(400).json({ error: 'dialogId oder bundleKey fehlt.' })
        return
      }
      const result = await konfigPaint(dialogId.trim(), user.uid, bundleKey.trim(), styleId?.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-konfig-review' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, bundleKey } = req.body as { dialogId?: string; bundleKey?: string }
      if (!dialogId?.trim() || !bundleKey?.trim()) {
        res.status(400).json({ error: 'dialogId oder bundleKey fehlt.' })
        return
      }
      const result = await konfigReviewAfterPaint(
        dialogId.trim(),
        user.uid,
        bundleKey.trim(),
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-konfig-bundle' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, bundle } = req.body as {
        dialogId?: string
        bundle?: import('../shared/film-konfig.js').KonfigPromptBundle
      }
      if (!dialogId?.trim() || !bundle?.key) {
        res.status(400).json({ error: 'dialogId oder Bundle fehlt.' })
        return
      }
      const result = await konfigSaveBundle(dialogId.trim(), user.uid, bundle, profile)
      res.json(result)
      return
    }

    if (route === 'film-konfig-attach' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, dataUrl, labelDe } = req.body as { dialogId?: string; dataUrl?: string; labelDe?: string }
      if (!dialogId?.trim() || !dataUrl?.trim()) {
        res.status(400).json({ error: 'dialogId oder Bild fehlt.' })
        return
      }
      const result = await konfigUploadAttach(dialogId.trim(), user.uid, dataUrl.trim(), labelDe ?? '', profile)
      res.json(result)
      return
    }

    if (route === 'film-konfig-adopt' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, bundleKey, refApproved } = req.body as {
        dialogId?: string
        bundleKey?: string
        refApproved?: boolean
      }
      if (!dialogId?.trim() || !bundleKey?.trim()) {
        res.status(400).json({ error: 'dialogId oder bundleKey fehlt.' })
        return
      }
      const result = await konfigAdopt(dialogId.trim(), user.uid, bundleKey.trim(), {
        refApproved: refApproved === true,
        profile,
      })
      res.json(result)
      return
    }

    if (route === 'film-konfig-restore-still' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, bundleKey, imageUrl } = req.body as {
        dialogId?: string
        bundleKey?: string
        imageUrl?: string
      }
      if (!dialogId?.trim() || !bundleKey?.trim() || !imageUrl?.trim()) {
        res.status(400).json({ error: 'dialogId, bundleKey oder imageUrl fehlt.' })
        return
      }
      const result = await konfigRestorePanelStill(
        dialogId.trim(),
        user.uid,
        bundleKey.trim(),
        imageUrl.trim(),
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-konfig-regiebuch-lookde' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, bundleKey, force } = req.body as {
        dialogId?: string
        bundleKey?: string
        force?: boolean
      }
      if (!dialogId?.trim() || !bundleKey?.trim()) {
        res.status(400).json({ error: 'dialogId oder bundleKey fehlt.' })
        return
      }
      const result = await konfigApplyLookDe(dialogId.trim(), user.uid, bundleKey.trim(), {
        force: force === true,
        profile,
      })
      res.json(result)
      return
    }

    if (route === 'film-konfig-active-refs' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, activeRefs, regiebuchNamesOnly } = req.body as {
        dialogId?: string
        activeRefs?: import('../shared/film-konfig-active.js').FilmKonfigActiveRefs
        regiebuchNamesOnly?: boolean
      }
      if (!dialogId?.trim() || !activeRefs) {
        res.status(400).json({ error: 'dialogId oder activeRefs fehlt.' })
        return
      }
      const result = await konfigSaveActiveRefs(dialogId.trim(), user.uid, activeRefs, profile, {
        ...(regiebuchNamesOnly === true
          ? { regiebuchNamesOnly: true }
          : regiebuchNamesOnly === false
            ? { regiebuchNamesOnly: false }
            : {}),
      })
      res.json(result)
      return
    }

    if (route === 'film-konfig-regiebuch-sync-propose' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await konfigProposeRegiebuchFromRefs(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-konfig-regiebuch-sync-apply' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, force } = req.body as { dialogId?: string; force?: boolean }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await konfigApplyRegiebuchSyncProposal(dialogId.trim(), user.uid, {
        force: force === true,
        profile,
      })
      res.json(result)
      return
    }

    if (route === 'film-storyboard-still' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, panelId, styleId, note, regie, planErrorDe } = req.body as {
        dialogId?: string
        panelId?: string
        styleId?: string
        note?: string
        regie?: { fixEn?: unknown; freshRefs?: unknown }
        planErrorDe?: unknown
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      try {
        const result = await stillFilmPanel(
          dialogId.trim(),
          user.uid,
          panelId.trim(),
          styleId?.trim(),
          profile,
          note?.trim(),
          typeof regie?.fixEn === 'string' && regie.fixEn.trim()
            ? { fixEn: regie.fixEn.trim().slice(0, 500), freshRefs: regie.freshRefs === true }
            : undefined,
          typeof planErrorDe === 'string' && planErrorDe.trim() ? planErrorDe.trim().slice(0, 200) : undefined,
        )
        res.json(result)
      } catch (err) {
        const { RefApprovalRequired } = await import('../shared/film-ref-approval.js')
        if (err instanceof RefApprovalRequired) {
          res.status(409).json({ error: err.block.messageDe, refApprovalBlock: err.block })
          return
        }
        throw err
      }
      return
    }

    if (route === 'film-storyboard-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await planFilmPanel(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-storyboard-judge' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, panelId, pickBest } = req.body as { dialogId?: string; panelId?: string; pickBest?: boolean }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await judgeFilmPanel(dialogId.trim(), user.uid, panelId.trim(), profile, { pickBest: pickBest === true })
      res.json(result)
      return
    }

    if (route === 'film-panel-layout' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, placements, stageThings, stageSplitY } = req.body as {
        dialogId?: string
        panelId?: string
        placements?: Array<{
          name: string
          poseId: string
          x: number
          y: number
          scale: number
          flip?: boolean
          action?: string
        }>
        stageThings?: string
        stageSplitY?: number
      }
      if (!dialogId?.trim() || !panelId?.trim() || !Array.isArray(placements)) {
        res.status(400).json({ error: 'dialogId, panelId und placements fehlen.' })
        return
      }
      const result = await saveFilmPanelLayout(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        placements,
        profile,
        typeof stageThings === 'string' ? stageThings : undefined,
        typeof stageSplitY === 'number' ? stageSplitY : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-places-suggest' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await suggestStagePlaces(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-places-apply' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, places } = req.body as {
        dialogId?: string
        places?: Array<{ name?: string; sectionIds?: string[] }>
      }
      if (!dialogId?.trim() || !Array.isArray(places)) {
        res.status(400).json({ error: 'dialogId und places fehlen.' })
        return
      }
      const result = await applyStagePlaces(dialogId.trim(), user.uid, places, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-places-save' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, places, mergeFrom, mergeInto } = req.body as {
        dialogId?: string
        places?: Array<{ key?: string; label?: string }>
        mergeFrom?: string
        mergeInto?: string
      }
      if (!dialogId?.trim() || !Array.isArray(places)) {
        res.status(400).json({ error: 'dialogId und places fehlen.' })
        return
      }
      const merge =
        mergeFrom?.trim() && mergeInto?.trim()
          ? { from: mergeFrom.trim(), into: mergeInto.trim() }
          : undefined
      const result = await saveStagePlaceList(
        dialogId.trim(),
        user.uid,
        places.flatMap((place) =>
          place.key?.trim() && place.label?.trim() ? [{ key: place.key.trim(), label: place.label.trim() }] : [],
        ),
        profile,
        merge,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-place' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, placeKey, label } = req.body as {
        dialogId?: string
        panelId?: string
        placeKey?: string
        label?: string
      }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await setStagePanelPlace(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        { placeKey, label },
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-suggest' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, dropName } = req.body as {
        dialogId?: string
        panelId?: string
        dropName?: string
      }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await suggestFilmStage(
        dialogId.trim(),
        user.uid,
        profile,
        panelId?.trim() || undefined,
        dropName?.trim() || undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await readFilmScenePlan(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-plan-save' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, source, rows } = req.body as {
        dialogId?: string
        source?: 'regel' | 'gelesen'
        rows?: Array<{
          panelId?: string
          placeKey?: string
          people?: Array<{ name?: string; pose?: 'steht' | 'sitzt'; action?: string }>
        }>
      }
      if (!dialogId?.trim() || !Array.isArray(rows)) {
        res.status(400).json({ error: 'dialogId und Zeilen fehlen.' })
        return
      }
      const result = await saveFilmScenePlan(
        dialogId.trim(),
        user.uid,
        profile,
        source === 'gelesen' ? 'gelesen' : 'regel',
        rows.map((row) => ({
          panelId: row.panelId?.trim() || '',
          placeKey: row.placeKey?.trim() || '',
          people: (row.people ?? []).map((person) => ({
            name: person.name?.trim() || '',
            pose: person.pose === 'sitzt' ? 'sitzt' : 'steht',
            action: person.action?.trim() || '',
          })),
        })),
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-plan-apply' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, includeTouched, rows, panelIds } = req.body as {
        dialogId?: string
        includeTouched?: boolean
        panelIds?: string[]
        rows?: Array<{
          panelId?: string
          placeKey?: string
          people?: Array<{ name?: string; pose?: 'steht' | 'sitzt'; action?: string }>
        }>
      }
      if (!dialogId?.trim() || !Array.isArray(rows)) {
        res.status(400).json({ error: 'dialogId und Zeilen fehlen.' })
        return
      }
      const result = await applyFilmScenePlan(
        dialogId.trim(),
        user.uid,
        profile,
        rows.map((row) => ({
          panelId: row.panelId?.trim() || '',
          placeKey: row.placeKey?.trim() || '',
          people: (row.people ?? []).map((person) => ({
            name: person.name?.trim() || '',
            pose: person.pose === 'sitzt' ? 'sitzt' : 'steht',
            action: person.action?.trim() || '',
          })),
        })),
        includeTouched === true,
        Array.isArray(panelIds) ? panelIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()) : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-shot' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await readFilmShotPlan(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-shot-save' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, lineId, shot } = req.body as {
        dialogId?: string
        lineId?: string
        shot?: CameraShot
      }
      if (!dialogId?.trim() || !lineId?.trim() || !shot || typeof shot !== 'object' || !shot.kind) {
        res.status(400).json({ error: 'dialogId, Zeile und Einstellung fehlen.' })
        return
      }
      const result = await saveFilmShotLine(dialogId.trim(), user.uid, profile, lineId.trim(), shot)
      res.json(result)
      return
    }

    if (route === 'film-regie' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, mode } = req.body as { dialogId?: string; mode?: 'full' | 'voice' }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await runFilmRegie(
        dialogId.trim(),
        user.uid,
        profile,
        mode === 'voice' ? 'voice' : 'full',
      )
      res.json(result)
      return
    }

    if (route === 'film-regie-revert' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, correctionId } = req.body as { dialogId?: string; correctionId?: string }
      if (!dialogId?.trim() || !correctionId?.trim()) {
        res.status(400).json({ error: 'dialogId und Korrektur fehlen.' })
        return
      }
      const result = await revertFilmRegie(dialogId.trim(), user.uid, profile, correctionId.trim())
      res.json(result)
      return
    }

    if (route === 'film-regie-apply' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, correctionId } = req.body as { dialogId?: string; correctionId?: string }
      if (!dialogId?.trim() || !correctionId?.trim()) {
        res.status(400).json({ error: 'dialogId und Korrektur fehlen.' })
        return
      }
      const result = await applyFilmRegie(dialogId.trim(), user.uid, profile, correctionId.trim())
      res.json(result)
      return
    }

    if (route === 'speech-regie-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, note } = req.body as { dialogId?: string; note?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        res.json(await planSpeechRegie(dialogId.trim(), user.uid, typeof note === 'string' ? note : ''))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-abnahme' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const result = await runAbnahme(dialogId.trim(), user.uid)
        await saveAbnahmeReport(dialogId.trim(), result.report)
        res.json(result)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-sprache' && req.method === 'GET') {
      const user = await requireAuth(req)
      const dialogId = String(req.query.dialogId ?? '').trim()
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const profile = await getUserProfile(user.uid).catch(() => null)
        res.json(await getFilmInSprache(dialogId, user.uid, req.query.target, req.query.source, profile))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-sprache-dazu' && req.method === 'POST') {
      const user = await requireAuth(req)
      const body = (req.body ?? {}) as { dialogId?: string; target?: string; step?: string }
      const dialogId = String(body.dialogId ?? '').trim()
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const profile = await gateAi(user.uid)
        const result =
          body.step === 'ton'
            ? await spracheTonStep(dialogId, user.uid, profile, body.target)
            : await spracheTextStep(dialogId, user.uid, profile, body.target)
        res.json(result)
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-eigene-dazu' && req.method === 'POST') {
      const user = await requireAuth(req)
      const body = (req.body ?? {}) as { dialogId?: string; source?: string }
      const dialogId = String(body.dialogId ?? '').trim()
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const profile = await gateAi(user.uid)
        res.json(await eigeneStep(dialogId, user.uid, profile, body.source))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-sprache-pruefung' && (req.method === 'GET' || req.method === 'POST')) {
      const user = await requireAuth(req)
      const body = (req.method === 'POST' ? req.body ?? {} : req.query) as { dialogId?: string; target?: string }
      const dialogId = String(body.dialogId ?? '').trim()
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        if (req.method === 'GET') {
          const profile = await getUserProfile(user.uid).catch(() => null)
          const dialog = await getDialog(dialogId, user.uid, profile)
          if (!dialog) {
            res.status(404).json({ error: 'Die Geschichte wurde nicht gefunden.' })
            return
          }
          res.json({ pruefung: await readSprachPruefung(dialog.id, String(body.target ?? '').trim().toLowerCase()) })
          return
        }
        const profile = await gateAi(user.uid)
        res.json({ pruefung: await spracheCheck(dialogId, user.uid, profile, body.target) })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-sprache-fix' && req.method === 'POST') {
      const user = await requireAuth(req)
      const body = (req.body ?? {}) as { dialogId?: string; target?: string; lineId?: string; text?: string; mode?: string }
      const dialogId = String(body.dialogId ?? '').trim()
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const profile = await getUserProfile(user.uid).catch(() => null)
        const mode = body.mode === 'ton' || body.mode === 'weg' ? body.mode : 'text'
        res.json(await spracheFix(dialogId, user.uid, profile, body.target, body.lineId, body.text, mode))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-abnahme-saved' && (req.method === 'GET' || req.method === 'POST')) {
      const user = await requireAuth(req)
      const body = (req.method === 'POST' ? req.body : {}) as { dialogId?: string; done?: unknown; report?: unknown; at?: unknown }
      const dialogId = (req.method === 'GET' ? String(req.query.dialogId ?? '') : String(body.dialogId ?? '')).trim()
      if (!dialogId) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        const saved = req.method === 'GET' ? await getAbnahmeFor(dialogId, user.uid) : await putAbnahmeFor(dialogId, user.uid, body)
        res.json({ saved })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'series-bible' && req.method === 'GET') {
      const user = await requireAuth(req)
      const dialogId = typeof req.query.dialogId === 'string' ? req.query.dialogId.trim() : ''
      const folderId = typeof req.query.folderId === 'string' ? req.query.folderId.trim() : ''
      if (!dialogId && !folderId) {
        res.status(400).json({ error: 'dialogId oder folderId fehlt.' })
        return
      }
      try {
        res.json({ series: await getSeriesBible(user.uid, { dialogId, folderId }) })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'series-bible' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { folderId, text } = req.body as { folderId?: string; text?: string }
      if (!folderId?.trim() || typeof text !== 'string') {
        res.status(400).json({ error: 'Serie und Text fehlen.' })
        return
      }
      try {
        res.json({ series: await saveSeriesBible(user.uid, folderId.trim(), text) })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'series-bible-draft' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { folderId, idea, current } = req.body as { folderId?: string; idea?: string; current?: string }
      if (!folderId?.trim() || !idea?.trim()) {
        res.status(400).json({ error: 'folderId oder Idee fehlt.' })
        return
      }
      try {
        res.json(await draftSeriesBible(user.uid, folderId.trim(), idea, typeof current === 'string' ? current : undefined))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'series-bible-update' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      try {
        res.json(await proposeSeriesBibleUpdate(user.uid, dialogId.trim()))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-pictures-fit' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, lineIds } = req.body as { dialogId?: string; lineIds?: unknown }
      if (!dialogId?.trim() || !Array.isArray(lineIds)) {
        res.status(400).json({ error: 'dialogId und Zeilen fehlen.' })
        return
      }
      try {
        res.json(await markPicturesFit(dialogId.trim(), user.uid, lineIds.map(String)))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-abnahme-script' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, fixes } = req.body as { dialogId?: string; fixes?: unknown }
      if (!dialogId?.trim() || !Array.isArray(fixes)) {
        res.status(400).json({ error: 'dialogId und Zeilen fehlen.' })
        return
      }
      const clean = (fixes as Array<Record<string, unknown>>).map((fix) => ({
        lineId: String(fix?.lineId ?? ''),
        story: typeof fix?.story === 'string' ? fix.story : '',
        target: typeof fix?.target === 'string' ? fix.target : '',
      }))
      try {
        res.json(await applyAbnahmeScript(dialogId.trim(), user.uid, clean))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-slide-hint' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, url, note, lineId, refs, uploads } = req.body as {
        dialogId?: string
        url?: string
        note?: string
        lineId?: string
        refs?: unknown
        uploads?: unknown
      }
      const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [])
      if (!dialogId?.trim() || (!url?.trim() && !lineId?.trim()) || typeof note !== 'string' || !note.trim()) {
        res.status(400).json({ error: 'dialogId, Bild und Hinweis fehlen.' })
        return
      }
      try {
        const { planSlideHint } = await import('../lib/film-slide-hint.js')
        res.json(
          await planSlideHint(dialogId.trim(), user.uid, (url ?? '').trim(), note, typeof lineId === 'string' ? lineId : undefined, {
            refs: strings(refs).slice(0, 4),
            uploads: strings(uploads).slice(0, 3),
          }),
        )
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-range-check' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, from, to, note } = req.body as { dialogId?: string; from?: unknown; to?: unknown; note?: unknown }
      const lo = Math.floor(Number(from))
      const hi = Math.floor(Number(to))
      if (!dialogId?.trim() || !Number.isFinite(lo) || !Number.isFinite(hi)) {
        res.status(400).json({ error: 'dialogId und Bereich fehlen.' })
        return
      }
      try {
        const { planRangeCheck } = await import('../lib/film-slide-hint.js')
        res.json(await planRangeCheck(dialogId.trim(), user.uid, lo, hi, typeof note === 'string' ? note : ''))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-abnahme-reply' && req.method === 'POST') {
      const user = await requireAuth(req)
      await gateAi(user.uid)
      const { dialogId, finding, comment } = req.body as {
        dialogId?: string
        finding?: { kind?: string; problem?: string; lineIds?: string[]; fix?: string; before?: string }
        comment?: string
      }
      if (!dialogId?.trim() || !finding || typeof finding !== 'object' || typeof comment !== 'string') {
        res.status(400).json({ error: 'dialogId, Befund und Rückmeldung fehlen.' })
        return
      }
      const kind = finding.kind === 'sprache' || finding.kind === 'bild' || finding.kind === 'ton' ? finding.kind : 'drehbuch'
      try {
        res.json(
          await replyAbnahme(
            dialogId.trim(),
            user.uid,
            {
              kind,
              problem: String(finding.problem ?? ''),
              lineIds: Array.isArray(finding.lineIds) ? finding.lineIds.map(String) : [],
              fix: typeof finding.fix === 'string' ? finding.fix : undefined,
              before: typeof finding.before === 'string' ? finding.before : undefined,
            },
            comment,
          ),
        )
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-regie-settle' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, target, keep } = req.body as { dialogId?: string; target?: RegieFixTarget; keep?: boolean }
      if (!dialogId?.trim() || !target || typeof target !== 'object' || typeof keep !== 'boolean') {
        res.status(400).json({ error: 'dialogId, Bild und Entscheid fehlen.' })
        return
      }
      res.json(await settleRegiePicture(dialogId.trim(), user.uid, profile, target, keep))
      return
    }

    if (route === 'film-abnahme-text' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, lineId, fix } = req.body as { dialogId?: string; lineId?: string; fix?: string }
      if (!dialogId?.trim() || !lineId?.trim() || typeof fix !== 'string') {
        res.status(400).json({ error: 'dialogId, Zeile und Korrektur fehlen.' })
        return
      }
      try {
        res.json(await applyAbnahmeText(dialogId.trim(), user.uid, lineId.trim(), fix))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'speech-regie-apply' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, items } = req.body as { dialogId?: string; items?: unknown }
      if (!dialogId?.trim() || !Array.isArray(items)) {
        res.status(400).json({ error: 'dialogId und Zeilen fehlen.' })
        return
      }
      try {
        res.json(await applySpeechRegie(dialogId.trim(), user.uid, items as Array<{ lineId?: unknown; delivery?: unknown }>))
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'film-regie-fix-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, target, note } = req.body as { dialogId?: string; target?: RegieFixTarget; note?: string }
      if (!dialogId?.trim() || !target || typeof target !== 'object') {
        res.status(400).json({ error: 'dialogId und Ziel fehlen.' })
        return
      }
      const result = await planRegieFix(dialogId.trim(), user.uid, profile, target, typeof note === 'string' ? note : '')
      res.json(result)
      return
    }

    if (route === 'film-regie-fix-step' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, step } = req.body as { dialogId?: string; step?: RegieFixStep }
      if (!dialogId?.trim() || !step || typeof step !== 'object') {
        res.status(400).json({ error: 'dialogId und Schritt fehlen.' })
        return
      }
      const result = await runRegieStep(dialogId.trim(), user.uid, profile, step)
      res.json(result)
      return
    }

    if (route === 'film-regie-fix-done' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, findingId } = req.body as { dialogId?: string; findingId?: string }
      if (!dialogId?.trim() || !findingId?.trim()) {
        res.status(400).json({ error: 'dialogId und Befund fehlen.' })
        return
      }
      const result = await markRegieFindingDone(dialogId.trim(), user.uid, profile, findingId.trim())
      res.json(result)
      return
    }

    if (route === 'film-regie-vision' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, on } = req.body as { dialogId?: string; on?: boolean }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      if (typeof on === 'boolean') {
        const dialog = await saveRegieVisionFlag(dialogId.trim(), user.uid, profile, on)
        res.json({ dialog })
        return
      }
      const result = await runRegieVision(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-beautify' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      await assertStagePlaceDrawn(dialogId.trim(), user.uid, panelId.trim(), profile)
      await gateAi(user.uid)
      const result = await beautifyFilmStage(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-scene-beautify' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, note } = req.body as { dialogId?: string; panelId?: string; note?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      await assertStagePlaceDrawn(dialogId.trim(), user.uid, panelId.trim(), profile)
      await gateAi(user.uid)
      // Mit Drehbuch: der Hinweis geht zuerst an die Regie, die den Auftrag neu schreibt.
      await noteIntoGroundBrief(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        typeof note === 'string' ? note : undefined,
        profile,
      ).catch(() => false)
      const result = await beautifyFilmStage(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        profile,
        true,
        typeof note === 'string' ? note : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-scene-beautify-accept' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await acceptStageSceneBase(dialogId.trim(), user.uid, panelId.trim(), profile)
      // Neues Grundbild: die Personen stehen vielleicht anders. Gleich neu suchen, für Mimik und Kamera.
      try {
        await gateAi(user.uid)
        res.json(await findStageScenePeople(dialogId.trim(), user.uid, panelId.trim(), profile))
      } catch {
        res.json(result)
      }
      return
    }

    if (route === 'film-stage-scene-upload' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, dataUrl } = req.body as {
        dialogId?: string
        panelId?: string
        dataUrl?: string
      }
      if (!dialogId?.trim() || !panelId?.trim() || !dataUrl?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und Bild fehlen.' })
        return
      }
      const uploaded = await acceptUploadedSceneBase(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        dataUrl.trim(),
        profile,
      )
      try {
        await gateAi(user.uid)
        const found = await findStageScenePeople(dialogId.trim(), user.uid, panelId.trim(), profile)
        res.json(found)
      } catch {
        res.json(uploaded)
      }
      return
    }

    if (route === 'film-stage-scene-beautify-discard' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await discardStageSceneBase(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-scene-layout' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const body = req.body as {
        dialogId?: string
        panelId?: string
        scope?: string
        placements?: Array<{
          name: string
          poseId: string
          x: number
          y: number
          scale: number
          flip?: boolean
          action?: string
        }>
        stageThings?: string
        stageSplitY?: number
      }
      if (!body.dialogId?.trim() || !body.panelId?.trim() || !Array.isArray(body.placements)) {
        res.status(400).json({ error: 'dialogId, panelId und placements fehlen.' })
        return
      }
      const result = await saveStageSceneLayout(
        body.dialogId.trim(),
        user.uid,
        body.panelId.trim(),
        body.placements,
        body.scope === 'panel' ? 'panel' : 'scene',
        profile,
        typeof body.stageThings === 'string' ? body.stageThings : undefined,
        typeof body.stageSplitY === 'number' ? body.stageSplitY : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-frame' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const body = req.body as {
        dialogId?: string
        panelId?: string
        frame?: { kind?: 'totale' | 'nah' | 'halbnah' | 'schulter'; name?: string; x?: number; y?: number; w?: number; h?: number; moved?: boolean }
      }
      if (!body.dialogId?.trim() || !body.panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await saveStageFrame(body.dialogId.trim(), user.uid, body.panelId.trim(), body.frame, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-scene-people' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      await assertScenePeopleReady(dialogId.trim(), user.uid, panelId.trim(), profile)
      await gateAi(user.uid)
      const result = await findStageScenePeople(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-shoulder' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, faceName, note } = req.body as {
        dialogId?: string
        panelId?: string
        faceName?: string
        note?: string
      }
      if (!dialogId?.trim() || !panelId?.trim() || !faceName?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und faceName fehlen.' })
        return
      }
      await assertShoulderReady(dialogId.trim(), user.uid, panelId.trim(), faceName.trim(), profile)
      await gateAi(user.uid)
      const result = await paintShoulderShot(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        faceName.trim(),
        profile,
        typeof note === 'string' ? note : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-shoulder-accept' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, faceName } = req.body as { dialogId?: string; panelId?: string; faceName?: string }
      if (!dialogId?.trim() || !panelId?.trim() || !faceName?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und faceName fehlen.' })
        return
      }
      const result = await acceptShoulderShot(dialogId.trim(), user.uid, panelId.trim(), faceName.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-shoulder-discard' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, faceName } = req.body as { dialogId?: string; panelId?: string; faceName?: string }
      if (!dialogId?.trim() || !panelId?.trim() || !faceName?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und faceName fehlen.' })
        return
      }
      const result = await discardShoulderShot(dialogId.trim(), user.uid, panelId.trim(), faceName.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-mimic' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, name, mood } = req.body as {
        dialogId?: string
        panelId?: string
        name?: string
        mood?: string
      }
      if (!dialogId?.trim() || !panelId?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und name fehlen.' })
        return
      }
      if (mood !== 'spricht' && mood !== 'hoert' && mood !== 'denkt') {
        res.status(400).json({ error: 'Diese Mimik gibt es nicht.' })
        return
      }
      await gateAi(user.uid)
      const result = await paintMimicShot(dialogId.trim(), user.uid, panelId.trim(), name.trim(), mood, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-mimic-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await applyMimicPlan(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-mimic-present' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await applyAbsentMimic(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-drehbuch-write' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      await gateAi(user.uid)
      res.json(await writeFilmDrehbuch(dialogId.trim(), user.uid, profile))
      return
    }

    if (route === 'film-drehbuch-fix' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, briefId, note } = req.body as {
        dialogId?: string
        panelId?: string
        briefId?: string
        note?: string
      }
      if (!dialogId?.trim() || !panelId?.trim() || !briefId?.trim() || !note?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId, briefId und note fehlen.' })
        return
      }
      await gateAi(user.uid)
      res.json(await fixFilmBrief(dialogId.trim(), user.uid, panelId.trim(), briefId.trim(), note, profile))
      return
    }

    if (route === 'film-stage-views-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      await gateAi(user.uid)
      res.json(await planFilmViews(dialogId.trim(), user.uid, profile))
      return
    }

    if (route === 'film-stage-view' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, viewId } = req.body as { dialogId?: string; panelId?: string; viewId?: string }
      if (!dialogId?.trim() || !panelId?.trim() || !viewId?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und viewId fehlen.' })
        return
      }
      await gateAi(user.uid)
      res.json(await paintFilmView(dialogId.trim(), user.uid, panelId.trim(), viewId.trim(), profile))
      return
    }

    if (route === 'film-stage-view-remove' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, viewId } = req.body as { dialogId?: string; panelId?: string; viewId?: string }
      if (!dialogId?.trim() || !panelId?.trim() || !viewId?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und viewId fehlen.' })
        return
      }
      res.json(await removeFilmView(dialogId.trim(), user.uid, panelId.trim(), viewId.trim(), profile))
      return
    }

    if (route === 'film-stage-living' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, name, mood, part } = req.body as {
        dialogId?: string
        panelId?: string
        name?: string
        mood?: string
        part?: string
      }
      if (!dialogId?.trim() || !panelId?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und name fehlen.' })
        return
      }
      if (mood !== 'spricht' && mood !== 'hoert' && mood !== 'denkt') {
        res.status(400).json({ error: 'Diese Mimik gibt es nicht.' })
        return
      }
      if (part !== 'blink' && part !== 'gaze' && part !== 'gesture' && part !== 'mouth') {
        res.status(400).json({ error: 'Augen, Blick, Hand oder Mund fehlen.' })
        return
      }
      await gateAi(user.uid)
      const result = await paintLivingEdit(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        name.trim(),
        mood,
        part,
        profile,
      )
      res.json(result)
      return
    }

    if ((route === 'film-stage-moves-plan' || route === 'film-stage-move-paint' || route === 'film-stage-move-remove') && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, moveId } = req.body as { dialogId?: string; panelId?: string; moveId?: string }
      if (!dialogId?.trim() || !panelId?.trim() || (route !== 'film-stage-moves-plan' && !moveId?.trim())) {
        res.status(400).json({ error: 'dialogId, panelId oder moveId fehlen.' })
        return
      }
      if (route === 'film-stage-move-remove') {
        res.json(await removeStageMove(dialogId.trim(), user.uid, panelId.trim(), moveId!.trim(), profile))
        return
      }
      await gateAi(user.uid)
      if (route === 'film-stage-moves-plan') {
        res.json(await planStageMoves(dialogId.trim(), user.uid, panelId.trim(), profile))
        return
      }
      res.json(await paintStageMove(dialogId.trim(), user.uid, panelId.trim(), moveId!.trim(), profile))
      return
    }

    if (route === 'dialog-versions' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { dialogId, action, versionId, label } = req.body as {
        dialogId?: string
        action?: 'list' | 'save' | 'restore' | 'delete'
        versionId?: string
        label?: string
      }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const id = dialogId.trim()
      if (action === 'save') {
        await saveDialogVersion(id, user.uid, label ?? '')
      } else if (action === 'restore' || action === 'delete') {
        if (!versionId?.trim()) {
          res.status(400).json({ error: 'versionId fehlt.' })
          return
        }
        if (action === 'restore') await restoreDialogVersion(id, user.uid, versionId.trim())
        else await deleteDialogVersion(id, user.uid, versionId.trim())
      }
      res.json({ versions: await listDialogVersions(id, user.uid) })
      return
    }

    if (route === 'team-voices' && req.method === 'GET') {
      await requireAuth(req)
      res.json({ voices: await readTeamVoices() })
      return
    }

    if (route === 'team-voices-record' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      if (profile.role !== 'master') {
        res.status(403).json({ error: 'Nur für Master.' })
        return
      }
      const { lang } = req.body as { lang?: string }
      if (!isTeamLang(lang)) {
        res.status(400).json({ error: 'Unbekannte Sprache.' })
        return
      }
      try {
        res.json({ voices: await recordTeamVoices(lang) })
      } catch (err) {
        sendError(res, err)
      }
      return
    }

    if (route === 'daron' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, tab, messages, lang } = req.body as { dialogId?: string; tab?: string; lang?: string; messages?: Array<{ from?: string; text?: string }> }
      const list = (Array.isArray(messages) ? messages : [])
        .filter((m) => m && typeof m.text === 'string')
        .map((m) => ({ from: m.from === 'daron' ? ('daron' as const) : ('me' as const), text: String(m.text) }))
      if (!list.length) {
        res.status(400).json({ error: 'Keine Frage.' })
        return
      }
      await gateAi(user.uid)
      res.json(await askDaron(user.uid, profile, { dialogId: dialogId?.trim() || undefined, tab: tab?.trim(), lang: lang?.trim(), messages: list }))
      return
    }

    if ((route === 'film-stage-closeup-plan' || route === 'film-stage-closeup-paint' || route === 'film-stage-closeup-remove') && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, closeUpId } = req.body as { dialogId?: string; panelId?: string; closeUpId?: string }
      if (!dialogId?.trim() || !panelId?.trim() || (route !== 'film-stage-closeup-plan' && !closeUpId?.trim())) {
        res.status(400).json({ error: 'dialogId, panelId oder closeUpId fehlen.' })
        return
      }
      if (route === 'film-stage-closeup-remove') {
        res.json(await removeSceneCloseUp(dialogId.trim(), user.uid, panelId.trim(), closeUpId!.trim(), profile))
        return
      }
      await gateAi(user.uid)
      if (route === 'film-stage-closeup-plan') {
        res.json(await planSceneCloseUps(dialogId.trim(), user.uid, panelId.trim(), profile))
        return
      }
      res.json(await paintSceneCloseUp(dialogId.trim(), user.uid, panelId.trim(), closeUpId!.trim(), profile))
      return
    }

    if ((route === 'film-stage-speaker-plan' || route === 'film-stage-speaker-paint' || route === 'film-stage-speaker-remove') && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, base, speaker } = req.body as { dialogId?: string; panelId?: string; base?: string; speaker?: string }
      if (!dialogId?.trim() || !panelId?.trim() || (route !== 'film-stage-speaker-plan' && (!base?.trim() || !speaker?.trim()))) {
        res.status(400).json({ error: 'dialogId, panelId, base oder speaker fehlen.' })
        return
      }
      if (route === 'film-stage-speaker-remove') {
        res.json(await removeSpeakerShot(dialogId.trim(), user.uid, panelId.trim(), base!.trim(), speaker!.trim(), profile))
        return
      }
      await gateAi(user.uid)
      if (route === 'film-stage-speaker-plan') {
        res.json(await planSceneSpeakers(dialogId.trim(), user.uid, panelId.trim(), profile))
        return
      }
      res.json(await paintSpeakerShot(dialogId.trim(), user.uid, panelId.trim(), base!.trim(), speaker!.trim(), profile))
      return
    }

    if (route === 'film-stage-wide-living' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, url, part } = req.body as { dialogId?: string; panelId?: string; url?: string; part?: string }
      if (!dialogId?.trim() || !panelId?.trim() || !url?.trim() || (part !== 'blink' && part !== 'mouth')) {
        res.status(400).json({ error: 'dialogId, panelId, url oder part fehlen.' })
        return
      }
      await gateAi(user.uid)
      res.json(await paintWideLiving(dialogId.trim(), user.uid, panelId.trim(), url.trim(), part, profile))
      return
    }

    if (route === 'film-stage-shoulder-remove' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, faceName } = req.body as { dialogId?: string; panelId?: string; faceName?: string }
      if (!dialogId?.trim() || !panelId?.trim() || !faceName?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und faceName fehlen.' })
        return
      }
      const result = await removeShoulderShot(dialogId.trim(), user.uid, panelId.trim(), faceName.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-beautify-accept' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await acceptFilmStageBeautify(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-stamm' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await takeFilmStageStamm(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-stamm-clear' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, placeKey } = req.body as { dialogId?: string; placeKey?: string }
      if (!dialogId?.trim() || !placeKey?.trim()) {
        res.status(400).json({ error: 'dialogId und placeKey fehlen.' })
        return
      }
      const result = await clearFilmStageStamm(dialogId.trim(), user.uid, placeKey.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-beautify-discard' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId } = req.body as { dialogId?: string; panelId?: string }
      if (!dialogId?.trim() || !panelId?.trim()) {
        res.status(400).json({ error: 'dialogId und panelId fehlen.' })
        return
      }
      const result = await discardFilmStageBeautify(dialogId.trim(), user.uid, panelId.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-style' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, sentence, imageBase64 } = req.body as {
        dialogId?: string
        sentence?: string
        imageBase64?: string
      }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await saveStageStyle(dialogId.trim(), user.uid, profile, {
        ...(typeof sentence === 'string' ? { sentence } : {}),
        ...(typeof imageBase64 === 'string' && imageBase64.trim() ? { imageBase64: imageBase64.trim() } : {}),
      })
      res.json(result)
      return
    }

    if (route === 'film-stage-room' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, placeKey, note } = req.body as { dialogId?: string; placeKey?: string; note?: string }
      if (!dialogId?.trim() || !placeKey?.trim()) {
        res.status(400).json({ error: 'dialogId und placeKey fehlen.' })
        return
      }
      const result = await drawStageRoom(
        dialogId.trim(),
        user.uid,
        placeKey.trim(),
        profile,
        typeof note === 'string' ? note : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-figure' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, name, note } = req.body as {
        dialogId?: string
        name?: string
        poses?: Array<{ id?: string; text?: string }>
        note?: string
      }
      if (!dialogId?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'dialogId und name fehlen.' })
        return
      }
      const result = await drawFigureCard(
        dialogId.trim(),
        user.uid,
        name.trim(),
        profile,
        typeof note === 'string' ? note : undefined,
      )
      res.json(result)
      return
    }

    if (route === 'film-figure-cards-sync' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      const result = await syncOwnerFigureCards(
        user.uid,
        typeof dialogId === 'string' ? dialogId : undefined,
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-figure-upload' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, name, dataUrl } = req.body as {
        dialogId?: string
        name?: string
        dataUrl?: string
      }
      if (!dialogId?.trim() || !name?.trim() || !dataUrl?.trim()) {
        res.status(400).json({ error: 'dialogId, name und Bild fehlen.' })
        return
      }
      const result = await uploadFigureCard(dialogId.trim(), user.uid, name.trim(), dataUrl.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-figure-clothing' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, name, clothing } = req.body as {
        dialogId?: string
        name?: string
        clothing?: string
      }
      if (!dialogId?.trim() || !name?.trim() || typeof clothing !== 'string') {
        res.status(400).json({ error: 'dialogId, name und clothing fehlen.' })
        return
      }
      const result = await saveFigureClothing(dialogId.trim(), user.uid, name.trim(), clothing, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-figure-use' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, name, useLibrary } = req.body as {
        dialogId?: string
        name?: string
        useLibrary?: boolean
      }
      if (!dialogId?.trim() || !name?.trim() || typeof useLibrary !== 'boolean') {
        res.status(400).json({ error: 'dialogId, name und useLibrary fehlen.' })
        return
      }
      const result = await setFigureLibraryUse(
        dialogId.trim(),
        user.uid,
        name.trim(),
        useLibrary,
        profile,
      )
      res.json(result)
      return
    }

    if (route === 'film-stage-poses' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, name } = req.body as { dialogId?: string; name?: string }
      if (!dialogId?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'dialogId und name fehlen.' })
        return
      }
      const result = await suggestFigurePoses(dialogId.trim(), user.uid, name.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-poses-save' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, name, poses } = req.body as {
        dialogId?: string
        name?: string
        poses?: Array<{ id?: string; text?: string }>
      }
      if (!dialogId?.trim() || !name?.trim() || !Array.isArray(poses)) {
        res.status(400).json({ error: 'dialogId, name und poses fehlen.' })
        return
      }
      const result = await saveFigurePoseLines(dialogId.trim(), user.uid, name.trim(), poses, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-look-save' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, name, appearance } = req.body as {
        dialogId?: string
        name?: string
        appearance?: string
      }
      if (!dialogId?.trim() || !name?.trim() || typeof appearance !== 'string') {
        res.status(400).json({ error: 'dialogId, name und appearance fehlen.' })
        return
      }
      const result = await saveFigureLook(dialogId.trim(), user.uid, name.trim(), appearance, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-looks' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await suggestEmptyLooks(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-figure-pose' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      await gateAi(user.uid)
      const { dialogId, name, text } = req.body as { dialogId?: string; name?: string; text?: string }
      if (!dialogId?.trim() || !name?.trim() || !text?.trim()) {
        res.status(400).json({ error: 'dialogId, name und text fehlen.' })
        return
      }
      const result = await drawOneFigurePose(dialogId.trim(), user.uid, name.trim(), text.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-figure-drop' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, drops } = req.body as {
        dialogId?: string
        drops?: Array<{ name?: string; poseIds?: string[] }>
      }
      if (!dialogId?.trim() || !Array.isArray(drops)) {
        res.status(400).json({ error: 'dialogId und drops fehlen.' })
        return
      }
      const result = await dropInvalidSheetPoses(dialogId.trim(), user.uid, drops, profile)
      res.json(result)
      return
    }

    if (route === 'film-stage-figure-cut' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, name } = req.body as { dialogId?: string; name?: string }
      if (!dialogId?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'dialogId und name fehlen.' })
        return
      }
      const result = await recutFigureSheet(dialogId.trim(), user.uid, name.trim(), profile)
      res.json(result)
      return
    }

    if (route === 'film-library-rematch' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId } = req.body as { dialogId?: string }
      if (!dialogId?.trim()) {
        res.status(400).json({ error: 'dialogId fehlt.' })
        return
      }
      const result = await rematchFilmLibrary(dialogId.trim(), user.uid, profile)
      res.json(result)
      return
    }

    if (route === 'film-plan' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, plan } = req.body as {
        dialogId?: string
        plan?: import('../shared/film-storyboard.js').FilmPlan
      }
      if (!dialogId?.trim() || !plan) {
        res.status(400).json({ error: 'dialogId und plan fehlen.' })
        return
      }
      const dialog = await saveFilmPlan(dialogId.trim(), user.uid, plan, profile)
      res.json({ dialog })
      return
    }

    if (route === 'film-storyboard-tweak' && req.method === 'POST') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const { dialogId, panelId, note } = req.body as {
        dialogId?: string
        panelId?: string
        note?: string
      }
      if (!dialogId?.trim() || !panelId?.trim() || !note?.trim()) {
        res.status(400).json({ error: 'dialogId, panelId und note fehlen.' })
        return
      }
      const result = await tweakFilmPanel(
        dialogId.trim(),
        user.uid,
        panelId.trim(),
        note.trim(),
        profile,
      )
      res.json(result)
      return
    }

    // --- Story Asset Generation ---
    if (route === 'story-art-styles' && req.method === 'GET') {
      await requireAuth(req)
      res.json({ styles: STORY_ART_STYLES, defaultStyleId: DEFAULT_STORY_ART_STYLE })
      return
    }

    if (route === 'story-stills-status' && req.method === 'GET') {
      await requireAuth(req)
      const status = currentStillsStatus()
      res.json({
        ...status,
        poses: STILL_POSES.map((p) => ({ id: p.id, label: p.label, hintDe: p.hintDe })),
      })
      return
    }

    if (route === 'story-generate-scene' && req.method === 'POST') {
      await requireAuth(req)
      const { description, styleId } = req.body as {
        description?: string
        styleId?: string
      }
      if (!description?.trim()) {
        res.status(400).json({ error: 'Szenenbeschreibung fehlt.' })
        return
      }
      const style = isStoryArtStyleId(styleId ?? '') ? styleId : undefined
      const result = await generateStoryScene(description.trim(), '16:9', style)
      res.json(result)
      return
    }

    if (route === 'story-generate-character' && req.method === 'POST') {
      await requireAuth(req)
      const {
        description,
        name,
        styleId,
        legPoseId,
        headAngleId,
        armPoseId,
        referenceImageUrl,
        faceExpressionId,
        stillPoseId,
        buildRig,
        referencePlate,
      } = req.body as {
        description?: string
        name?: string
        styleId?: string
        legPoseId?: string
        headAngleId?: string
        armPoseId?: string
        referenceImageUrl?: string
        faceExpressionId?: string
        stillPoseId?: string
        buildRig?: boolean
        referencePlate?: boolean
      }
      if (!description?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'Name und Beschreibung fehlen.' })
        return
      }
      const style = isStoryArtStyleId(styleId ?? '') ? styleId : undefined
      const plate = referencePlate === true
      const still = plate
        ? 'standing-front'
        : isStillPoseId(stillPoseId ?? '')
          ? stillPoseId
          : undefined
      const legPose = isLegPoseId(legPoseId ?? '') ? legPoseId : undefined
      const headAngle = isHeadAngleId(headAngleId ?? '') ? headAngleId : undefined
      const armPose = isArmPoseId(armPoseId ?? '') ? armPoseId : undefined
      const face = isFaceExpressionId(faceExpressionId ?? '') ? faceExpressionId : undefined
      const result = await generateStoryCharacter(
        plate ? `${description.trim()}\n${CHARACTER_REFERENCE_LINE}` : description.trim(),
        name.trim(),
        style,
        plate ? 'standing' : legPose,
        plate ? 'front' : headAngle,
        plate ? 'relaxed' : armPose,
        typeof referenceImageUrl === 'string' ? referenceImageUrl : undefined,
        face,
        still,
        buildRig === true,
        plate ? false : true,
      )
      res.json(result)
      return
    }

    if (route === 'story-rig-character' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { imageUrl, name, libraryAssetId } = req.body as {
        imageUrl?: string
        name?: string
        libraryAssetId?: string
      }
      if (!imageUrl?.trim()) {
        res.status(400).json({ error: 'Bild-URL fehlt.' })
        return
      }
      const result = await rigStoryCharacterFromUrl(imageUrl.trim(), name?.trim() || 'character')
      let asset = null
      if (libraryAssetId?.trim()) {
        asset = await updateStoryAssetRig(user.uid, libraryAssetId.trim(), result.rig, result.imageUrl)
      }
      res.json({ ...result, asset })
      return
    }

    if (route === 'story-generate-environment' && req.method === 'POST') {
      await requireAuth(req)
      const { description, name, styleId, referenceImageUrl, changeNote } = req.body as {
        description?: string
        name?: string
        styleId?: string
        referenceImageUrl?: string
        changeNote?: string
      }
      if (!description?.trim() || !name?.trim()) {
        res.status(400).json({ error: 'Name und Beschreibung fehlen.' })
        return
      }
      const style = isStoryArtStyleId(styleId ?? '') ? styleId : undefined
      const result = await generateStoryEnvironment(description.trim(), name.trim(), style, {
        imageUrl: typeof referenceImageUrl === 'string' ? referenceImageUrl : undefined,
        change: typeof changeNote === 'string' ? changeNote : undefined,
      })
      res.json(result)
      return
    }

    if (route === 'story-library' && req.method === 'GET') {
      const user = await requireAuth(req)
      const type = req.query.type as StoryAssetType | undefined
      const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined
      const assets = await listStoryAssets(user.uid, { type, tag })
      res.json({ assets })
      return
    }

    if (
      req.method === 'DELETE' &&
      (route === 'story-library' || route.startsWith('story-library/'))
    ) {
      const user = await requireAuth(req)
      const fromPath = route.startsWith('story-library/')
        ? route.slice('story-library/'.length)
        : ''
      const fromQuery = typeof req.query.id === 'string' ? req.query.id : ''
      const fromBody = typeof (req.body as { id?: string } | undefined)?.id === 'string'
        ? (req.body as { id: string }).id
        : ''
      const id = (fromQuery || fromPath || fromBody).trim()
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const ok = await deleteStoryAsset(user.uid, id)
      if (!ok) {
        res.status(404).json({ error: 'Eintrag nicht gefunden.' })
        return
      }
      res.json({ ok: true })
      return
    }

    if (route === 'story-library-reference' && req.method === 'POST') {
      const user = await requireAuth(req)
      const id = typeof (req.body as { id?: string } | undefined)?.id === 'string'
        ? (req.body as { id: string }).id.trim()
        : ''
      if (!id) {
        res.status(400).json({ error: 'ID fehlt.' })
        return
      }
      const asset = await markStoryAssetReference(user.uid, id)
      if (!asset) {
        res.status(404).json({ error: 'Figur oder Raum nicht gefunden.' })
        return
      }
      res.json({ asset })
      return
    }

    if (route === 'story-library' && req.method === 'POST') {
      const user = await requireAuth(req)
      const { type, name, description, imageUrl, tags, styleId, legPoseId, headAngleId, armPoseId, faceExpressionId, rig, basisId, prompt } = req.body as {
        type?: StoryAssetType
        name?: string
        description?: string
        imageUrl?: string
        tags?: string[]
        styleId?: string
        legPoseId?: string
        headAngleId?: string
        armPoseId?: string
        faceExpressionId?: string
        rig?: unknown
        basisId?: string
        prompt?: string
      }
      if (!type || !name?.trim() || (type !== 'sound' && type !== 'prop' && !imageUrl?.trim())) {
        res.status(400).json({ error: 'Typ, Name und Bild-URL fehlen.' })
        return
      }
      if (!['character', 'environment', 'scene', 'prop', 'sound'].includes(type)) {
        res.status(400).json({ error: 'Ungültiger Asset-Typ.' })
        return
      }
      const asset = await saveStoryAsset(user.uid, {
        type,
        name: name.trim(),
        description: description?.trim(),
        imageUrl: imageUrl?.trim() || '',
        tags: Array.isArray(tags) ? tags : type === 'sound' ? [REFERENCE_TAG] : [],
        basisId: typeof basisId === 'string' ? basisId : undefined,
        prompt: typeof prompt === 'string' ? prompt : undefined,
        styleId: isStoryArtStyleId(styleId ?? '') ? styleId : undefined,
        legPoseId: isLegPoseId(legPoseId ?? '') ? legPoseId : undefined,
        headAngleId: isHeadAngleId(headAngleId ?? '') ? headAngleId : undefined,
        armPoseId: isArmPoseId(armPoseId ?? '') ? armPoseId : undefined,
        faceExpressionId: isFaceExpressionId(faceExpressionId ?? '') ? faceExpressionId : undefined,
        rig: isCharacterRig(rig) ? rig : undefined,
      })
      res.json({ asset })
      return
    }

    if (route === 'ai-points' && req.method === 'GET') {
      const user = await requireAuth(req)
      const profile = await requireProfile(user.uid)
      const quote = await quoteAiFor(profile, ['tts'])
      if (!quote) {
        res.status(503).json({ error: 'KI-Punkte nicht erreichbar.' })
        return
      }
      res.json({
        allowed: quote.allowed === true,
        balance: quote.balance ?? null,
        unlimited: quote.unlimited === true,
        message: quote.message ?? null,
      })
      return
    }

    if (route === 'story-presets' && req.method === 'GET') {
      await requireAuth(req)
      res.json({ presets: SCENE_PRESETS })
      return
    }

    res.status(404).json({ error: `API-Route nicht gefunden: ${route}` })
  } catch (err) {
    if (err instanceof Error && err.message === 'Ungültiger Schülercode.') {
      res.status(401).json({ error: err.message })
      return
    }
    sendError(res, err)
  } finally {
    settleAiRequest()
  }
}
