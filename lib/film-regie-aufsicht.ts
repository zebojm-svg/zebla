/**
 * Aufsicht-Regie: nach dem Dialog, vor teuren Bildern, und kurz vor den Stimmen.
 */

import { chatJsonWithImages, regieJson, regieJsonWithModel } from './ai.js'
import { getDialog, updateDialog, type UserProfile } from './firestore.js'
import { downloadImageByUrl } from './image-storage.js'
import { TEXT_AI_TIMEOUT_MS } from '../shared/api-timeout.js'
import { inferDialogLineKind, languageName, type Dialog, type DialogLineKind } from '../shared/types.js'
import { isFilmStoryboard, normalizeFilmStoryboard, type FilmStoryboard } from '../shared/film-storyboard.js'
import { sceneBaseUrl, stageSceneGroups } from '../shared/film-stage-scene.js'
import {
  REGIE_MAX_ROUNDS,
  REGIE_ROUND_RAPPEN,
  REGIE_VISION_RAPPEN,
  REGIE_VOICE_LOOK_RAPPEN,
  addRegieCost,
  applyRegieById,
  applyRegieCorrections,
  autorLineIds,
  emptyRegieReport,
  isRegieReport,
  parseRegieAnswer,
  paintBriefsForRegie,
  regieBrief,
  regieSystemPrompt,
  revertRegieById,
  type RegieCorrection,
  type RegieInspectMode,
  type RegieReport,
  type RegieVisionNote,
} from '../shared/film-regie-aufsicht.js'

const ASK = { temperature: 0.2, timeoutMs: TEXT_AI_TIMEOUT_MS }

function boardOf(dialog: Dialog): FilmStoryboard | null {
  if (!isFilmStoryboard(dialog.filmStoryboard)) return null
  return normalizeFilmStoryboard(dialog.filmStoryboard)
}

async function saveRegie(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  patch: Partial<Pick<Dialog, 'sections' | 'filmInventory' | 'stageLooks' | 'stagePlaces' | 'stageScenePlan' | 'stageShotPlan' | 'speakerVoices' | 'regieReport' | 'regieVisionOn'>>,
): Promise<Dialog> {
  const updated = await updateDialog(dialogId, userId, patch, profile)
  if (!updated) throw new Error('Die Regie konnte nicht gespeichert werden.')
  return updated
}

async function askRegie(
  dialog: Dialog,
  mode: RegieInspectMode,
  round: number,
): Promise<{ items: RegieCorrection[]; model?: string }> {
  const { value, model } = await regieJsonWithModel<{ korrekturen?: unknown; corrections?: unknown }>(
    regieSystemPrompt(mode),
    regieBrief(dialog, mode),
    [],
    ASK,
  )
  return { items: parseRegieAnswer(value, dialog, round), model }
}

async function rewriteAutorLines(dialog: Dialog, items: RegieCorrection[]): Promise<Dialog> {
  const ids = autorLineIds(items)
  if (!ids.length) return dialog
  const lang = languageName(dialog.sourceLanguage || 'de')
  const wanted = items.filter((item) => item.kind === 'autor' && item.applied && item.lineId)
  const payload = dialog.sections.flatMap((section) =>
    section.lines
      .filter((line) => ids.includes(line.id))
      .map((line) => {
        const note = wanted.find((item) => item.lineId === line.id)
        return {
          id: line.id,
          speaker: line.speaker,
          kind: inferDialogLineKind(line),
          text: (line.nativeText || line.text || '').trim(),
          warum: note?.warum ?? '',
          vorschlag: note?.text ?? '',
        }
      }),
  )
  if (!payload.length) return dialog
  try {
    const result = await regieJson<{
      zeilen?: Array<{ id?: string; speaker?: string; kind?: string; text?: string; cueSpeech?: string }>
    }>(
      `Du bist der Drehbuchautor. Schreibe NUR diese Zeilen neu, Sprache ${lang}.
Die Regie sagt warum. Behalte Namen. Keine neuen Szenen.
JSON: {"zeilen":[{"id":"…","kind":"speech|narrator|action","speaker":"…","text":"…","cueSpeech":"optional"}]}`,
      JSON.stringify({ auftrag: (dialog.filmPrompt || '').slice(0, 4000), zeilen: payload }),
      [],
      { temperature: 0.5, timeoutMs: TEXT_AI_TIMEOUT_MS },
    )
    const byId = new Map(
      (result.zeilen ?? [])
        .filter((row) => row.id && row.text?.trim())
        .map((row) => [row.id as string, row]),
    )
    if (!byId.size) return dialog
    return {
      ...dialog,
      sections: dialog.sections.map((section) => ({
        ...section,
        lines: section.lines.map((line) => {
          const next = byId.get(line.id)
          if (!next?.text?.trim()) return line
          const kind = (['speech', 'narrator', 'action'] as DialogLineKind[]).includes(next.kind as DialogLineKind)
            ? (next.kind as DialogLineKind)
            : inferDialogLineKind(line)
          const speaker =
            next.speaker?.trim() ||
            (kind === 'narrator' ? 'Erzähler' : kind === 'action' ? 'Handlung' : line.speaker)
          return {
            ...line,
            kind,
            speaker,
            nativeText: kind === 'action' ? undefined : next.text.trim(),
            text: kind === 'action' ? next.text.trim() : line.text,
            cueSpeech: next.cueSpeech?.trim() || line.cueSpeech,
          }
        }),
      })),
    }
  } catch {
    return dialog
  }
}

export async function inspectRegieDialog(
  dialog: Dialog,
  mode: RegieInspectMode = 'full',
  round = 1,
): Promise<{ items: RegieCorrection[]; model?: string; brief: string }> {
  const { items, model } = await askRegie(dialog, mode, round)
  return { items, model, brief: regieBrief(dialog, mode) }
}

export async function runRegieOnDialog(
  dialog: Dialog,
  mode: RegieInspectMode = 'full',
): Promise<{ dialog: Dialog; report: RegieReport }> {
  const previous = isRegieReport(dialog.regieReport) ? dialog.regieReport : emptyRegieReport()
  let current = dialog
  const collected: RegieCorrection[] = mode === 'voice' ? [...previous.corrections] : []
  let rounds = 0
  let model: string | undefined
  let cost = 0
  const max = mode === 'voice' ? 1 : REGIE_MAX_ROUNDS
  for (let round = 1; round <= max; round += 1) {
    const asked = await askRegie(current, mode, round)
    model = asked.model ?? model
    rounds += 1
    cost += mode === 'voice' ? REGIE_VOICE_LOOK_RAPPEN : REGIE_ROUND_RAPPEN
    const applied = applyRegieCorrections(current, asked.items, 'sicher')
    current = applied.dialog
    collected.push(...applied.corrections)
    const autor = applied.corrections.filter((item) => item.kind === 'autor' && item.applied)
    if (autor.length) current = await rewriteAutorLines(current, autor)
    if (mode === 'voice' || !autor.length) break
  }
  const report = addRegieCost(
    {
      at: new Date().toISOString(),
      rounds: mode === 'voice' ? previous.rounds : rounds,
      corrections: collected,
      costRappen: previous.costRappen,
      model,
      voiceLookAt: mode === 'voice' ? new Date().toISOString() : previous.voiceLookAt,
      visionOn: current.regieVisionOn,
      vision: previous.vision,
    },
    cost,
  )
  current = { ...current, regieReport: report }
  return { dialog: current, report }
}

export async function runFilmRegie(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
  mode: RegieInspectMode = 'full',
): Promise<{ dialog: Dialog; board: FilmStoryboard | null; report: RegieReport }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  const ran = await runRegieOnDialog(dialog, mode)
  const saved = await saveRegie(dialogId, userId, profile, {
    sections: ran.dialog.sections,
    filmInventory: ran.dialog.filmInventory,
    stageLooks: ran.dialog.stageLooks,
    stagePlaces: ran.dialog.stagePlaces,
    stageScenePlan: ran.dialog.stageScenePlan,
    stageShotPlan: ran.dialog.stageShotPlan,
    speakerVoices: ran.dialog.speakerVoices,
    regieReport: ran.report,
  })
  return { dialog: saved, board: boardOf(saved), report: ran.report }
}

export async function revertFilmRegie(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  correctionId: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard | null }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  const next = revertRegieById(dialog, correctionId)
  const saved = await saveRegie(dialogId, userId, profile, {
    sections: next.sections,
    filmInventory: next.filmInventory,
    stageLooks: next.stageLooks,
    stagePlaces: next.stagePlaces,
    stageScenePlan: next.stageScenePlan,
    stageShotPlan: next.stageShotPlan,
    speakerVoices: next.speakerVoices,
    regieReport: next.regieReport,
  })
  return { dialog: saved, board: boardOf(saved) }
}

export async function applyFilmRegie(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  correctionId: string,
): Promise<{ dialog: Dialog; board: FilmStoryboard | null }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  const next = applyRegieById(dialog, correctionId)
  const saved = await saveRegie(dialogId, userId, profile, {
    sections: next.sections,
    filmInventory: next.filmInventory,
    stageLooks: next.stageLooks,
    stagePlaces: next.stagePlaces,
    stageScenePlan: next.stageScenePlan,
    stageShotPlan: next.stageShotPlan,
    speakerVoices: next.speakerVoices,
    regieReport: next.regieReport,
  })
  return { dialog: saved, board: boardOf(saved) }
}

export async function saveRegieVisionFlag(
  dialogId: string,
  userId: string,
  profile: UserProfile | null | undefined,
  on: boolean,
): Promise<Dialog> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  const report = isRegieReport(dialog.regieReport) ? { ...dialog.regieReport, visionOn: on } : undefined
  return saveRegie(dialogId, userId, profile, { regieVisionOn: on, ...(report ? { regieReport: report } : {}) })
}

function mimeFromUrl(url: string): string {
  if (url.includes('.jpg') || url.includes('jpeg')) return 'image/jpeg'
  if (url.includes('.webp')) return 'image/webp'
  return 'image/png'
}

export async function runRegieVision(
  dialogId: string,
  userId: string,
  profile?: UserProfile | null,
): Promise<{ dialog: Dialog; board: FilmStoryboard | null; notes: RegieVisionNote[] }> {
  const dialog = await getDialog(dialogId, userId, profile)
  if (!dialog) throw new Error('Geschichte nicht gefunden.')
  const board = boardOf(dialog)
  if (!board) return { dialog, board: null, notes: [] }
  const notes: RegieVisionNote[] = []
  const groups = stageSceneGroups(dialog, board)
  const briefs = paintBriefsForRegie(dialog)
  for (let i = 0; i < groups.length; i += 1) {
    const panelId = groups[i]?.panelIds[0]
    if (!panelId) continue
    const url = sceneBaseUrl(dialog, board, panelId)
    if (!url) continue
    let image: { mimeType: string; data: string } | undefined
    try {
      const { buffer, contentType } = await downloadImageByUrl(url)
      const data = buffer.toString('base64')
      if (data.length > 6_000_000) continue
      image = { mimeType: contentType || mimeFromUrl(url), data }
    } catch {
      notes.push({ panelId, ok: true, note: 'Bild nicht prüfbar.' })
      continue
    }
    try {
      const parsed = await chatJsonWithImages<{ ok?: boolean; note?: string }>(
        'Du prüfst ein Grundbild. Nur melden, nicht neu malen. JSON: {"ok":true,"note":"ein Satz Deutsch"}',
        `Auftrag:\n${briefs[i] ?? ''}\nPasst das Bild zu Personen, Ort, Requisiten? Kommt jemand doppelt vor, der nicht da sein soll?`,
        [image],
        { temperature: 0.1, timeoutMs: TEXT_AI_TIMEOUT_MS },
      )
      notes.push({
        panelId,
        ok: parsed.ok !== false,
        note: (parsed.note ?? '').trim().slice(0, 280) || (parsed.ok === false ? 'Passt nicht zum Auftrag.' : 'Passt.'),
      })
    } catch {
      notes.push({ panelId, ok: true, note: 'Blick unlesbar.' })
    }
  }
  const previous = isRegieReport(dialog.regieReport) ? dialog.regieReport : emptyRegieReport()
  const report = addRegieCost(
    { ...previous, at: previous.at || new Date().toISOString(), vision: notes, visionOn: true },
    notes.length * REGIE_VISION_RAPPEN,
  )
  const saved = await saveRegie(dialogId, userId, profile, { regieReport: report })
  return { dialog: saved, board: boardOf(saved), notes }
}
