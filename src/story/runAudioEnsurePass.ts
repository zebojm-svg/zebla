import { api } from '../api/client'
import type { Dialog } from '../types'
import { audioEnsureCallCap, audioStopMessage, nextAudioBatch } from '../../shared/tts-batch'

export type AudioEnsureOutcome = {
  dialog: Dialog
  calls: number
  capped: boolean
  open: number
  done: number
  message: string
}

function newPassId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `pass-${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 12)}`
}

/**
 * Spricht die genannten Zeilen neu, jede nur einmal.
 * Hört auf, wenn die Obergrenze der Aufrufe erreicht ist.
 */
export async function runAudioEnsurePass(args: {
  dialog: Dialog
  rate?: number
  force: boolean
  lineIds: string[]
  onDialog: (dialog: Dialog) => void
}): Promise<AudioEnsureOutcome> {
  const wanted = [...new Set(args.lineIds.filter(Boolean))]
  const cap = audioEnsureCallCap(wanted.length)
  const passId = newPassId()
  const done = new Set<string>()
  const gaveUp = new Set<string>()
  const fails = new Map<string, number>()
  let current = args.dialog
  let calls = 0
  let followUp = false

  const noteStamp = (item: Dialog) => {
    for (const section of item.sections) {
      for (const line of section.lines) {
        if (line.audioRegenPass === passId) done.add(line.id)
      }
    }
  }

  const blocked = () => {
    const ids = new Set(done)
    for (const id of gaveUp) ids.add(id)
    return ids
  }

  const openCount = () => wanted.filter((id) => !done.has(id)).length

  while (calls < cap) {
    const batch = nextAudioBatch(wanted, blocked())
    if (batch.length === 0) break
    calls += 1
    const billed = followUp
    followUp = true
    try {
      const result = await api.tts.ensureAll(current.id, args.rate, {
        force: args.force,
        lineIds: batch,
        followUp: billed,
        passId,
        callIndex: calls,
      })
      current = result.dialog
      args.onDialog(current)
      noteStamp(current)
      if (result.capped) {
        const open = openCount()
        return {
          dialog: current,
          calls,
          capped: true,
          open,
          done: done.size,
          message: audioStopMessage(open),
        }
      }
      const failed = new Set(result.failedIds ?? [])
      const fresh = new Set(result.freshIds ?? [])
      // Nicht mehr drangekommen (Chor braucht mehrere Stimmen): im nächsten Aufruf, kein Fehler.
      const left = new Set(result.leftIds ?? [])
      for (const id of batch) {
        if (left.has(id) && !fresh.has(id)) continue
        if (fresh.has(id) || !failed.has(id)) {
          done.add(id)
          continue
        }
        const n = (fails.get(id) ?? 0) + 1
        fails.set(id, n)
        if (n >= 2) gaveUp.add(id)
      }
    } catch {
      try {
        current = (await api.dialogs.get(current.id)).dialog
        args.onDialog(current)
      } catch {
        /* der letzte Stand bleibt */
      }
      noteStamp(current)
    }
  }

  const open = openCount()
  const capped = calls >= cap && open > 0
  const zeilen = open === 1 ? '1 Zeile' : `${open} Zeilen`
  return {
    dialog: current,
    calls,
    capped,
    open,
    done: done.size,
    message: capped ? audioStopMessage(open) : open > 0 ? `${zeilen} noch nicht neu.` : '',
  }
}
