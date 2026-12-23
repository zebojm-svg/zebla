import type { VercelRequest, VercelResponse } from '@vercel/node'
import { HttpError, requireAuth, sendError } from './api-utils.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { requireProfile, assertCanUseAi } from './access.js'
import { consumeQuota } from './usage.js'
import { uploadDialogImage } from './image-storage.js'
import {
  generateDialogFromTopic,
  generateDialogFromSentences,
  chatForDialog,
  rewriteLineFromNative,
  translateNativeDialogToTarget,
  applyBirkenbihlDialog,
  fillMissingSourceLanguage,
  fillWordPhonetics,
  suggestShortFilmTitle,
  naturalizeDialogSpeech,
  remapLinesToSections,
  spreadPhoneticsOntoLine,
  splitIntoSections,
  buildCharacterBible,
  planSpeakerPortraits,
  applySpeakerPortraits,
  ensureDialogVisualScript,
  ensureCharacterPortraits,
  ensureNextCharacterPortrait,
  ensureReferenceImage,
  generateSectionImage,
  generateUploadedImage,
  isAiConfigured,
  regieJson,
} from './ai.js'
import { referenceUrlsForScene } from './reference-image.js'
import { previousSceneImageUrl } from './visual-script.js'
import { buildVisualBrief, neededVisualQuestions, testImagePrompt } from './visual-director.js'
import { reviewRecentBeats } from './visual-critic.js'
import { formatCharacterBibleForPrompt } from './visual-script.js'
import type { ChatMessage, Dialog, DialogLength, DialogSection } from '../shared/types.js'
import { inferDialogLineKind, languageName, needsRomanization } from '../shared/types.js'
import { lineNeedsWordPhonetic } from '../shared/word-glow.js'
import { titleNeedsShortening } from '../shared/film-draft.js'
import { lineHasTargetSpeech } from '../shared/film-dialog-native.js'
import {
  countFilledTargetSpeech,
  countMissingSourceText,
  countRemainingTargetWork,
  dialogNeedsTargetTranslation,
  lineNeedsTargetBirkenbihl,
  lineNeedsTargetTranslation,
  openTargetLineLabel,
  openTargetLinesMessage,
  pickTargetBirkenbihlChunk,
  pickTargetTranslateChunk,
} from '../shared/film-dialog-native.js'
import { findLineInDialog } from './dialog-audio.js'

export function handleAiStatus(_req: VercelRequest, res: VercelResponse) {
  res.json({ configured: isAiConfigured() })
}

export async function handleGenerateTopic(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const { topic, targetLanguage, length } = req.body as {
      topic?: string
      targetLanguage?: string
      length?: DialogLength
    }
    if (!topic || !targetLanguage || !length) {
      res.status(400).json({ error: 'Pflichtfelder fehlen.' })
      return
    }
    const result = await generateDialogFromTopic(topic, targetLanguage, length)
    res.json(result)
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleGenerateSentences(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const { sentences, targetLanguage, length } = req.body as {
      sentences?: string[]
      targetLanguage?: string
      length?: DialogLength
    }
    if (!sentences?.length || !targetLanguage || !length) {
      res.status(400).json({ error: 'Pflichtfelder fehlen.' })
      return
    }
    const result = await generateDialogFromSentences(sentences, targetLanguage, length)
    res.json(result)
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleGenerateChat(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const { messages, targetLanguage, length } = req.body as {
      messages?: ChatMessage[]
      targetLanguage?: string
      length?: DialogLength
    }
    if (!messages?.length || !targetLanguage || !length) {
      res.status(400).json({ error: 'Pflichtfelder fehlen.' })
      return
    }
    const result = await chatForDialog(messages, targetLanguage, length)
    res.json(result)
  } catch (err) {
    sendError(res, err)
  }
}

const regieBrief = <T>(system: string, user: string) => regieJson<T>(system, user)

function dialogIdFromRequest(req: VercelRequest, body: { dialogId?: string }): string | undefined {
  return body.dialogId ?? (req.query.dialogId as string | undefined)
}

async function ensureCharacterBibleOnDialog(
  dialog: Dialog,
  userId: string,
  profile?: UserProfile | null,
): Promise<Dialog> {
  let current = dialog
  if (!current.characterBible?.length) {
    const characterBible = await buildCharacterBible(current)
    const updated = await updateDialog(current.id, userId, { characterBible }, profile)
    current = updated ?? { ...current, characterBible }
  }
  if (!current.speakerVoices || !Object.keys(current.speakerVoices).length) {
    const { buildSpeakerVoiceProfiles, mergeVoiceProfilesIntoDialog } = await import(
      './speaker-voice.js'
    )
    const profiles = buildSpeakerVoiceProfiles(current)
    const merged = mergeVoiceProfilesIntoDialog(current, profiles)
    const updated = await updateDialog(current.id, userId, merged, profile)
    current = updated ?? { ...current, ...merged }
  }
  return current
}

async function attachSectionImage(
  dialog: Dialog,
  section: DialogSection,
  userId: string,
  profile?: UserProfile | null,
) {
  let withBible = await ensureCharacterBibleOnDialog(dialog, userId, profile)
  if (!dialog.visualBrief?.testApproved) {
    withBible = await ensureCharacterPortraits(withBible, userId, false)
  }
  withBible = await ensureReferenceImage(withBible, userId, false)
  const speakers = [...new Set(section.lines.map((l) => l.speaker))]
  const activeSpeaker = speakers[0]
  const { imageUrl: dataUrl, prompt } = await generateSectionImage(
    section,
    withBible.title,
    withBible.characterBible,
    referenceUrlsForScene(withBible, activeSpeaker),
    withBible.referenceImagePrompt,
    activeSpeaker,
    withBible.paintStyleId,
  )
  let imageUrl = dataUrl
  try {
    imageUrl = await uploadDialogImage(dataUrl, dialog.id, section.id)
  } catch (storageErr) {
    console.warn('Storage-Upload fehlgeschlagen, nutze Data-URL:', storageErr)
  }
  const sections = dialog.sections.map((s) =>
    s.id === section.id ? { ...s, imageUrl, imagePrompt: prompt } : s,
  )
  const updated = await updateDialog(
    dialog.id,
    userId,
    {
      sections,
      characterBible: withBible.characterBible,
      referenceImageUrl: withBible.referenceImageUrl,
      referenceImagePrompt: withBible.referenceImagePrompt,
    },
    profile,
  )
  return { updated, imageUrl, sectionId: section.id }
}

export async function handleTranslate(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    const body = req.body as {
      dialogId?: string
      targetLanguage?: string
      fromNative?: boolean
      includeRomanization?: boolean
    }
    const dialogId = dialogIdFromRequest(req, body)
    const { targetLanguage, includeRomanization, fromNative } = body
    if (!dialogId || !targetLanguage) {
      res.status(400).json({ error: 'dialogId und Zielsprache fehlen.' })
      return
    }
    // fromNative: immer Muttersprache → Zielsprache. Die alte Richtung Ziel→Deutsch ist tot.
    void fromNative
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const sourceLanguage = dialog.sourceLanguage || 'de'
    const scoped = { ...dialog, targetLanguage, sourceLanguage }
    const needsTarget = dialogNeedsTargetTranslation(scoped)
    const translateChunk = pickTargetTranslateChunk(
      dialog.sections,
      targetLanguage,
      sourceLanguage,
    )
    const birkenbihlChunk = pickTargetBirkenbihlChunk(
      dialog.sections,
      targetLanguage,
      sourceLanguage,
    )
    const sameLang =
      sourceLanguage.slice(0, 2).toLowerCase() === targetLanguage.slice(0, 2).toLowerCase()
    const speechCount = dialog.sections.reduce(
      (n, s) => n + s.lines.filter((l) => inferDialogLineKind(l) !== 'action').length,
      0,
    )
    if (sameLang) {
      res.json({
        dialog,
        unchanged: true,
        translatedCount: 0,
        remainingCount: 0,
        httpStatus: 200,
        message: `0 Zeilen — Zielsprache und Deutsch sind dieselbe Sprache (${languageName(targetLanguage)}).`,
      })
      return
    }
    if (speechCount === 0) {
      res.json({
        dialog,
        unchanged: true,
        translatedCount: 0,
        remainingCount: 0,
        httpStatus: 200,
        message: '0 Zeilen — keine Sprech- oder Erzählerzeile zum Übersetzen.',
      })
      return
    }
    if (
      !needsTarget &&
      birkenbihlChunk.length === 0 &&
      dialog.targetLanguage === targetLanguage
    ) {
      res.json({
        dialog,
        unchanged: true,
        translatedCount: 0,
        remainingCount: 0,
        httpStatus: 200,
        message: `0 Zeilen — die Zielsprache ${languageName(targetLanguage)} steht schon. Für fehlendes Deutsch «Deutsch unter die Zeilen» — die Bilder bleiben.`,
      })
      return
    }
    await consumeQuota(profile, 'aiCalls')
    const allLines = dialog.sections.flatMap((s) => s.lines)
    const filledBefore = countFilledTargetSpeech(allLines, targetLanguage, sourceLanguage)
    let processed = allLines
    let openNote = ''
    if (translateChunk.length > 0) {
      try {
        processed = await translateNativeDialogToTarget(
          allLines,
          targetLanguage,
          sourceLanguage,
          includeRomanization !== false,
          { maxLines: translateChunk.length, skipBirkenbihl: true },
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Übersetzung fehlgeschlagen.'
        if (/kein deutscher satz/i.test(msg)) {
          res.json({
            dialog,
            unchanged: true,
            translatedCount: 0,
            remainingCount: 0,
            httpStatus: 200,
            message: `0 Zeilen — ${msg}`,
          })
          return
        }
        if (/fehlt noch/.test(msg)) {
          openNote = msg
        } else {
          throw err
        }
      }
      const translatedNow = countFilledTargetSpeech(
        processed,
        targetLanguage,
        sourceLanguage,
      )
      if (translatedNow <= filledBefore && !openNote) {
        throw new HttpError(
          `Keine Zeile wurde ins ${languageName(targetLanguage)} übersetzt. Deutsch bleibt in der Deutsch-Zeile. Bitte noch einmal «Zielsprache machen» drücken.`,
          502,
        )
      }
      if (translatedNow > filledBefore) {
        const afterTranslate = await updateDialog(
          dialog.id,
          user.uid,
          { targetLanguage, sections: remapLinesToSections(dialog.sections, processed) },
          profile,
        )
        processed = afterTranslate.sections.flatMap((s) => s.lines)
      }
    } else if (birkenbihlChunk.length === 0) {
      throw new HttpError(
        `Keine Zeile wurde ins ${languageName(targetLanguage)} übersetzt. Deutsch bleibt in der Deutsch-Zeile. Bitte noch einmal «Zielsprache machen» drücken.`,
        502,
      )
    }
    const biLines = processed
      .filter((line) => lineNeedsTargetBirkenbihl(line, targetLanguage, sourceLanguage))
      .slice(0, 4)
    if (biLines.length > 0) {
      const fillBirkenbihl = () =>
        applyBirkenbihlDialog(biLines, sourceLanguage, targetLanguage, includeRomanization !== false)
      try {
        const withBi = await fillBirkenbihl()
        const byId = new Map(withBi.map((l) => [l.id, l]))
        processed = processed.map((l) => byId.get(l.id) ?? l)
      } catch {
        try {
          const withBi = await fillBirkenbihl()
          const byId = new Map(withBi.map((l) => [l.id, l]))
          processed = processed.map((l) => byId.get(l.id) ?? l)
        } catch {
          // Zielsprache ist schon gespeichert — Birkenbihl in der nächsten Runde.
        }
      }
    }
    try {
      const pending = processed.filter(
        (line) => inferDialogLineKind(line) !== 'action' && lineNeedsWordPhonetic(line.birkenbihl),
      )
      if (pending.length) processed = await fillWordPhonetics(processed, targetLanguage)
    } catch {
      // Zielsprache bleibt. Die Lautschrift kommt beim nächsten Öffnen.
    }
    const sections = remapLinesToSections(dialog.sections, processed)
    const updated = await updateDialog(
      dialog.id,
      user.uid,
      { targetLanguage, sections },
      profile,
    )
    const translatedCount = Math.max(
      0,
      countFilledTargetSpeech(
        updated.sections.flatMap((s) => s.lines),
        targetLanguage,
        sourceLanguage,
      ) - filledBefore,
    )
    const remainingCount = countRemainingTargetWork({
      ...updated,
      targetLanguage,
      sourceLanguage,
    })
    const lang = languageName(targetLanguage)
    const doneMsg =
      translatedCount > 0
        ? `${translatedCount} Zeile${translatedCount === 1 ? '' : 'n'} auf ${lang}`
        : `Birkenbihl für ${Math.max(birkenbihlChunk.length, 1)} Zeile${
            birkenbihlChunk.length === 1 ? '' : 'n'
          }`
    const flat = updated.sections.flatMap((section) => section.lines)
    const openLabels = flat
      .filter((line) => lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage))
      .map((line) => openTargetLineLabel(flat, line))
    const named = openTargetLinesMessage(openLabels)
    res.json({
      dialog: updated,
      translatedCount,
      remainingCount,
      httpStatus: 200,
      message: named || openNote || (remainingCount > 0 ? `${doneMsg}. Noch ${remainingCount} Zeilen.` : `${doneMsg}.`),
    })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleBirkenbihl(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as {
      dialogId?: string
      nativeLanguage?: string
      includeRomanization?: boolean
    }
    const dialogId = dialogIdFromRequest(req, body)
    const { nativeLanguage, includeRomanization } = body
    if (!dialogId || !nativeLanguage) {
      res.status(400).json({ error: 'dialogId und Muttersprache fehlen.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const allLines = dialog.sections.flatMap((s) => s.lines)
    const processed = await applyBirkenbihlDialog(
      allLines,
      nativeLanguage,
      dialog.targetLanguage,
      includeRomanization !== false,
    )
    const sections = remapLinesToSections(dialog.sections, processed)
    const updated = await updateDialog(
      dialog.id,
      user.uid,
      {
        sourceLanguage: nativeLanguage,
        sections,
      },
      profile,
    )
    res.json({ dialog: updated })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleFillSource(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    const body = req.body as { dialogId?: string }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const sourceLanguage = dialog.sourceLanguage || 'de'
    const missing = countMissingSourceText(dialog)
    if (missing === 0) {
      res.json({ dialog, filledCount: 0 })
      return
    }
    await consumeQuota(profile, 'aiCalls')
    const allLines = dialog.sections.flatMap((section) => section.lines)
    const processed = await fillMissingSourceLanguage(
      allLines,
      sourceLanguage,
      dialog.targetLanguage,
    )
    const sections = remapLinesToSections(dialog.sections, processed)
    const updated = await updateDialog(dialog.id, user.uid, { sections }, profile)
    const filledCount = missing - countMissingSourceText(updated)
    if (filledCount === 0) {
      res.status(500).json({ error: 'Die Ursprungssprache ist leer geblieben.' })
      return
    }
    res.json({ dialog: updated, filledCount })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleWordPhonetic(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    const body = req.body as { dialogId?: string }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const allLines = dialog.sections.flatMap((section) => section.lines)
    const spread = allLines.map(spreadPhoneticsOntoLine)
    const needsAi =
      needsRomanization(dialog.targetLanguage || '') &&
      spread.some((line) => inferDialogLineKind(line) !== 'action' && lineNeedsWordPhonetic(line.birkenbihl))
    const processed = needsAi
      ? await (async () => {
          await assertCanUseAi(profile)
          await consumeQuota(profile, 'aiCalls')
          return fillWordPhonetics(spread, dialog.targetLanguage)
        })()
      : spread
    const sections = remapLinesToSections(dialog.sections, processed)
    const updated = await updateDialog(dialog.id, user.uid, { sections }, profile)
    res.json({ dialog: updated })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleShortTitle(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    const body = req.body as { dialogId?: string }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const prompt = dialog.filmPrompt || dialog.creationPrompt || ''
    if (dialog.userId !== user.uid || !titleNeedsShortening(dialog.title, prompt)) {
      res.json({ dialog })
      return
    }
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const title = await suggestShortFilmTitle(prompt || dialog.title)
    const updated = await updateDialog(dialog.id, user.uid, { title }, profile)
    res.json({ dialog: updated })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleNaturalDialog(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as { dialogId?: string; instruction?: unknown }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const source = dialog.sourceLanguage || 'de'
    const before = new Map(
      dialog.sections.flatMap((section) =>
        section.lines.map((line) => [line.id, (line.nativeText || line.text || '').trim()] as const),
      ),
    )
    const instruction = typeof body.instruction === 'string' ? body.instruction : ''
    const sections = await naturalizeDialogSpeech(dialog.sections, source, instruction)
    const originals = new Map(dialog.sections.flatMap((item) => item.lines).map((line) => [line.id, line]))
    const changed: string[] = []
    // Lange Geschichten (40+ Zeilen): höchstens 4 Übersetzungen gleichzeitig, sonst Sperre bei Google.
    // Gesprochen wird danach im Browser, je 3 Zeilen pro Aufruf, sonst läuft der Server in die Zeitgrenze.
    const jobs: Array<() => Promise<void>> = []
    for (const section of sections) {
      section.lines.forEach((line, index) => {
        const prev = before.get(line.id) || ''
        const now = (line.nativeText || '').trim()
        if (!now || now === prev) return
        changed.push(line.id)
        const original = originals.get(line.id)
        if (!original || !lineHasTargetSpeech(original)) return
        jobs.push(async () => {
          const rewritten = await rewriteLineFromNative(original, now, dialog.targetLanguage, source)
          section.lines[index] = { ...rewritten, audioUrl: undefined, wordTimes: undefined }
        })
      })
    }
    let next = 0
    await Promise.all(
      Array.from({ length: Math.min(4, jobs.length) }, async () => {
        while (next < jobs.length) await jobs[next++]!()
      }),
    )
    const updated = await updateDialog(dialog.id, user.uid, { sections }, profile)
    if (!updated) {
      res.status(500).json({ error: 'Die Zeilen wurden nicht gespeichert.' })
      return
    }
    res.json({ dialog: updated, changed: changed.length, changedIds: changed })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleSplit(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as { dialogId?: string }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const allLines = dialog.sections.flatMap((s) => s.lines)
    const sections = await splitIntoSections(allLines)
    const updated = await updateDialog(
      dialog.id,
      user.uid,
      { sections, visualScript: null },
      profile,
    )
    res.json({ dialog: updated })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleImageLines(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as {
      dialogId?: string
      sectionId?: string
      beatIndex?: number
      replan?: boolean
      retry?: boolean
      forceImages?: boolean
    }
    const dialogId = dialogIdFromRequest(req, body)
    const sectionId = body.sectionId
    if (!dialogId || !sectionId) {
      res.status(400).json({ error: 'dialogId und sectionId fehlen.' })
      return
    }
    let dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const section = dialog.sections.find((s) => s.id === sectionId)
    if (!section) {
      res.status(404).json({ error: 'Abschnitt nicht gefunden.' })
      return
    }

    dialog = await ensureCharacterBibleOnDialog(dialog, user.uid, profile)

    const clearAndReplan = body.replan === true
    const keepTest = Boolean(dialog.visualBrief?.testApproved)
    const forceImages = body.forceImages === true || body.retry === true || clearAndReplan

    if (!dialog.visualScript?.beats?.length || clearAndReplan) {
      if (clearAndReplan) {
        const clearedBible = keepTest
          ? dialog.characterBible
          : dialog.characterBible?.map((c) => {
              const { portraitUrl: _p, portraitPrompt: _pp, ...rest } = c
              return rest
            })
        const clearedSections = dialog.sections.map((s) => {
          const { speakerPortraits: _sp, lineImageBeats: _lb, ...secRest } = s
          return {
            ...secRest,
            lines: s.lines.map((l) => {
              const { imageUrl: _iu, imagePrompt: _ip, ...lineRest } = l
              return lineRest
            }),
          }
        })
        const cleared = await updateDialog(
          dialog.id,
          user.uid,
          {
            visualScript: null,
            characterBible: clearedBible,
            sections: clearedSections,
            ...(keepTest
              ? {}
              : { referenceImageUrl: null, referenceImagePrompt: null }),
          },
          profile,
        )
        if (cleared) dialog = cleared
      }
      const script = await ensureDialogVisualScript(dialog)
      const withScript = await updateDialog(
        dialog.id,
        user.uid,
        { visualScript: script },
        profile,
      )
      dialog = withScript ?? { ...dialog, visualScript: script }
    }

    const skipPortraits =
      keepTest || dialog.visualBrief?.cameraLanguage === 'picture_story'

    if (body.beatIndex === -1) {
      if (!skipPortraits) {
        const step = await ensureNextCharacterPortrait(
          dialog,
          user.uid,
          clearAndReplan && !keepTest,
        )
        dialog = step.dialog
        if (step.generatedName || step.remaining > 0) {
          res.json({
            dialog,
            done: false,
            totalBeats: dialog.visualScript?.beats.filter((b) => b.sectionId === section.id)
              .length ?? 0,
            currentBeat: 0,
            prepPending: true,
            reason: step.generatedName
              ? `Portrait ${step.generatedName} (noch ${step.remaining})`
              : 'Figuren-Portraits',
          })
          return
        }
      }

      dialog = await ensureReferenceImage(dialog, user.uid, clearAndReplan && !keepTest)
      res.json({
        dialog,
        done: false,
        totalBeats: dialog.visualScript?.beats.filter((b) => b.sectionId === section.id).length ?? 0,
        currentBeat: 0,
        prepPending: false,
        reason: 'Referenz-Cast (intern)',
      })
      return
    }

    let beats = dialog.visualScript!.beats.filter((b) => b.sectionId === section.id)
    if (!beats.length) {
      const portraits = await planSpeakerPortraits(section, dialog)
      beats = portraits.map((p) => ({
        id: p.id,
        sectionId: section.id,
        lineIndices: p.lineIndices,
        sceneId: 'main',
        activeSpeaker: p.speaker,
        addressee: p.addressee ?? '',
        mood: p.mood,
        gaze: p.gaze,
        framing: p.framing,
        newSetup: true,
        cameraEn: `from empty seat of ${p.addressee ?? 'partner'} looking at ${p.speaker}, partner completely out of frame`,
        expressionEn: p.mood,
        prompt: p.prompt,
        imageUrl: undefined,
        reason: p.reason,
      }))
    }

    const beatIndex = body.beatIndex ?? 0
    if (!beats.length) {
      res.status(400).json({ error: 'Kein Bilderskript geplant.' })
      return
    }
    if (beatIndex >= beats.length) {
      res.json({
        dialog,
        done: true,
        totalBeats: beats.length,
        currentBeat: beats.length,
      })
      return
    }

    const beat = beats[beatIndex]
    if (!beat.imageUrl || forceImages) {
      const storageKey = `${section.id}-beat-${beat.id.replace(/[^\w\-]+/g, '_').slice(0, 48)}${body.retry ? '-r' : ''}`
      const prevSceneUrl = previousSceneImageUrl(
        dialog.visualScript,
        beat.sceneId,
        beat.id,
      )
      const pictureStory = dialog.visualBrief?.cameraLanguage === 'picture_story'
      const imageUrl = await generateUploadedImage(
        beat.prompt,
        dialog.id,
        storageKey,
        dialog.characterBible,
        dialog.referenceImagePrompt,
        referenceUrlsForScene(
          dialog,
          pictureStory ? undefined : beat.activeSpeaker,
          prevSceneUrl,
        ),
        pictureStory ? undefined : beat.activeSpeaker,
        dialog.visualBrief,
        dialog.paintStyleId,
      )
      beats = beats.map((b, i) => (i === beatIndex ? { ...b, imageUrl } : b))
    }

    const allBeats = dialog.visualScript!.beats.map((b) =>
      b.sectionId === section.id ? (beats.find((x) => x.id === b.id) ?? b) : b,
    )
    const visualScript = { ...dialog.visualScript!, beats: allBeats }
    const portraits = beats.map((b) => ({
      id: b.id,
      speaker: b.activeSpeaker,
      mood: b.mood,
      gaze: b.gaze,
      addressee: b.addressee,
      lineIndices: b.lineIndices,
      framing: b.framing,
      prompt: b.prompt,
      imageUrl: b.imageUrl,
      reason: b.reason,
    }))
    const lines = applySpeakerPortraits(section.lines, portraits)
    const sections = dialog.sections.map((s) =>
      s.id === section.id
        ? {
            ...s,
            lines,
            speakerPortraits: portraits,
            lineImageBeats: undefined,
            imageUrl: portraits.find((p) => p.imageUrl)?.imageUrl ?? s.imageUrl,
          }
        : s,
    )
    const updated = await updateDialog(
      dialog.id,
      user.uid,
      {
        sections,
        characterBible: dialog.characterBible,
        visualScript,
      },
      profile,
    )
    const done = beatIndex + 1 >= beats.length
    res.json({
      dialog: updated,
      done,
      totalBeats: beats.length,
      currentBeat: beatIndex + 1,
      reason: beat.reason ?? `${beat.activeSpeaker} (${beat.mood})`,
    })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleImageAll(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as { dialogId?: string; sectionId?: string }
    if (!body.sectionId) {
      res.status(400).json({
        error: 'Bitte Bilder einzeln generieren (ein Abschnitt pro Anfrage).',
      })
      return
    }
    // Quota bereits oben verbraucht – restliche Logik wie handleImage ohne erneutes Gating
    const dialogId = dialogIdFromRequest(req, body)
    const sectionId = body.sectionId ?? (req.query.sectionId as string | undefined)
    if (!dialogId || !sectionId) {
      res.status(400).json({ error: 'dialogId und sectionId fehlen.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const section = dialog.sections.find((s) => s.id === sectionId)
    if (!section) {
      res.status(404).json({ error: 'Abschnitt nicht gefunden.' })
      return
    }
    const { updated, imageUrl, sectionId: sid } = await attachSectionImage(
      dialog,
      section,
      user.uid,
      profile,
    )
    res.json({ dialog: updated, imageUrl, sectionId: sid })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleImage(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as { dialogId?: string; sectionId?: string }
    const dialogId = dialogIdFromRequest(req, body)
    const sectionId = body.sectionId ?? (req.query.sectionId as string | undefined)
    if (!dialogId || !sectionId) {
      res.status(400).json({ error: 'dialogId und sectionId fehlen.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const section = dialog.sections.find((s) => s.id === sectionId)
    if (!section) {
      res.status(404).json({ error: 'Abschnitt nicht gefunden.' })
      return
    }
    const { updated, imageUrl, sectionId: sid } = await attachSectionImage(
      dialog,
      section,
      user.uid,
      profile,
    )
    res.json({ dialog: updated, imageUrl, sectionId: sid })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleVisualBrief(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    const body = req.body as {
      dialogId?: string
      answers?: Record<string, string>
      askQuestions?: boolean
    }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }

    const ask = body.askQuestions !== false
    const questions = ask ? neededVisualQuestions(dialog, body.answers) : []
    if (questions.length) {
      res.json({ dialog, questions, brief: null })
      return
    }

    await consumeQuota(profile, 'aiCalls')
    const brief = await buildVisualBrief(dialog, regieBrief, body.answers)
    const updated = await updateDialog(
      dialog.id,
      user.uid,
      {
        visualBrief: brief,
        characterBible: [],
        visualScript: null,
        referenceImageUrl: null,
        referenceImagePrompt: null,
      },
      profile,
    )
    res.json({ dialog: updated ?? { ...dialog, visualBrief: brief }, questions: [], brief })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleVisualTest(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as {
      dialogId?: string
      comment?: string
      approve?: boolean
    }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId) {
      res.status(400).json({ error: 'dialogId fehlt.' })
      return
    }
    let dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    if (!dialog.visualBrief) {
      const brief = await buildVisualBrief(dialog, regieBrief)
      const withBrief = await updateDialog(dialog.id, user.uid, { visualBrief: brief }, profile)
      dialog = withBrief ?? { ...dialog, visualBrief: brief }
    }

    if (body.approve) {
      const visualBrief = { ...dialog.visualBrief!, testApproved: true }
      const updated = await updateDialog(
        dialog.id,
        user.uid,
        {
          visualBrief,
          referenceImageUrl: visualBrief.testImageUrl,
          referenceImagePrompt: visualBrief.directorPromptEn,
        },
        profile,
      )
      res.json({ dialog: updated ?? { ...dialog, visualBrief } })
      return
    }

    dialog = await ensureCharacterBibleOnDialog(dialog, user.uid, profile)
    const extra = body.comment?.trim()
    const visualBrief = {
      ...dialog.visualBrief!,
      extraConstraintsEn: extra
        ? [dialog.visualBrief?.extraConstraintsEn, extra].filter(Boolean).join(' ')
        : dialog.visualBrief?.extraConstraintsEn,
      testApproved: false,
    }
    const bibleNote = dialog.characterBible
      ? formatCharacterBibleForPrompt(dialog.characterBible)
      : ''
    const prompt = testImagePrompt({ ...dialog, visualBrief }, bibleNote)
    const imageUrl = await generateUploadedImage(
      prompt,
      dialog.id,
      extra ? `visual-test-${Date.now()}` : 'visual-test',
      dialog.characterBible,
      undefined,
      undefined,
      undefined,
      visualBrief,
      dialog.paintStyleId,
    )
    visualBrief.testImageUrl = imageUrl
    const updated = await updateDialog(
      dialog.id,
      user.uid,
      {
        visualBrief,
        characterBible: dialog.characterBible,
        referenceImageUrl: imageUrl,
        referenceImagePrompt: prompt,
      },
      profile,
    )
    res.json({ dialog: updated ?? { ...dialog, visualBrief } })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleVisualCritic(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    await assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as {
      dialogId?: string
      sectionId?: string
      fromBeat?: number
      toBeat?: number
    }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId || !body.sectionId) {
      res.status(400).json({ error: 'dialogId und sectionId fehlen.' })
      return
    }
    let dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const fromBeat = Math.max(0, body.fromBeat ?? 0)
    const toBeat = body.toBeat ?? fromBeat
    const critic = await reviewRecentBeats(dialog, body.sectionId, fromBeat, toBeat)

    if (dialog.visualBrief && (critic.extraConstraintsEn || critic.notes)) {
      const visualBrief = {
        ...dialog.visualBrief,
        extraConstraintsEn: [dialog.visualBrief.extraConstraintsEn, critic.extraConstraintsEn]
          .filter(Boolean)
          .join(' ')
          .slice(0, 1200),
        criticNotesEn: critic.notes || dialog.visualBrief.criticNotesEn,
      }
      const updated = await updateDialog(dialog.id, user.uid, { visualBrief }, profile)
      dialog = updated ?? { ...dialog, visualBrief }
    }

    res.json({
      dialog,
      ok: critic.ok,
      notes: critic.notes,
      retryBeatIndexes: critic.retryBeatIndexes,
    })
  } catch (err) {
    sendError(res, err)
  }
}

export async function handleRewriteLine(req: VercelRequest, res: VercelResponse) {
  try {
    const user = await requireAuth(req)
    const profile = await requireProfile(user.uid)
    assertCanUseAi(profile)
    await consumeQuota(profile, 'aiCalls')
    const body = req.body as { dialogId?: string; lineId?: string; nativeText?: string }
    const dialogId = dialogIdFromRequest(req, body)
    if (!dialogId || !body.lineId || !body.nativeText?.trim()) {
      res.status(400).json({ error: 'dialogId, lineId und deutscher Text fehlen.' })
      return
    }
    const dialog = await getDialog(dialogId, user.uid, profile)
    if (!dialog) {
      res.status(404).json({ error: 'Dialog nicht gefunden.' })
      return
    }
    const found = findLineInDialog(dialog, body.lineId)
    if (!found) {
      res.status(404).json({ error: 'Zeile nicht gefunden.' })
      return
    }
    const nextLine = await rewriteLineFromNative(
      found.line,
      body.nativeText.trim(),
      dialog.targetLanguage,
      dialog.sourceLanguage || 'de',
    )
    const sections = dialog.sections.map((section, si) =>
      si === found.sectionIndex
        ? {
            ...section,
            lines: section.lines.map((line, li) => (li === found.lineIndex ? nextLine : line)),
          }
        : section,
    )
    const updated = await updateDialog(dialog.id, user.uid, { sections }, profile)
    res.json({ dialog: updated ?? { ...dialog, sections }, line: nextLine })
  } catch (err) {
    sendError(res, err)
  }
}

