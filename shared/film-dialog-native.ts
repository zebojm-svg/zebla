/**
 * Dialog zuerst in der Muttersprache, Zielsprache erst auf Knopf.
 * text = Zielsprache (leer bis «Zielsprache machen»).
 * nativeText = Muttersprache (meist Deutsch).
 * Regie-Notizen bleiben Deutsch.
 */

import {
  inferDialogLineKind,
  isRtlLanguage,
  needsRomanization,
  type Dialog,
  type DialogLine,
  type DialogSection,
} from './types.js'
import type { BirkenbihlWord } from './types.js'

export function lineStoryText(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'kind' | 'speaker' | 'cueImage'>,
): string {
  const kind = inferDialogLineKind(line)
  if (kind === 'action') return (line.text || line.nativeText || '').trim()
  return (line.nativeText || line.text || '').trim()
}

export function lineHasTargetSpeech(
  line: Pick<DialogLine, 'text' | 'kind' | 'speaker' | 'cueImage'>,
): boolean {
  if (inferDialogLineKind(line) === 'action') return false
  return Boolean(line.text?.trim())
}

const GERMAN_WORD_RE =
  /\b(der|die|das|den|dem|des|und|ist|hat|ein|eine|einen|einem|einer|nicht|ich|du|er|sie|es|wir|ihr|sich|auf|mit|von|zu|im|am|ins|ans|dass|wie|auch|nach|bei|aus|oder|aber|wenn|weil|als|noch|nur|schon|bitte|willkommen|eingeladen|freunde|setz|setzt|dich|euch|kessel|tee|ramo|willkommen)\b/i

/** Spanische Wörter. «es» ist dort «ist», nicht das deutsche «es». */
const SPANISH_WORD = new Set([
  'el',
  'la',
  'los',
  'las',
  'un',
  'una',
  'que',
  'para',
  'con',
  'por',
  'del',
  'al',
  'esta',
  'está',
  'esto',
  'aqui',
  'aquí',
  'muy',
  'nuestro',
  'nuestra',
  'nuestros',
  'nuestras',
  'es',
  'en',
  'lo',
  'hay',
  'pero',
  'como',
  'este',
  'ese',
  'esa',
  'donde',
  'cuando',
])

/** Französische Wörter. «es» und «du» sind dort Verb und Artikel, nicht das deutsche «es» und «du». */
const FRENCH_WORD = new Set([
  'le',
  'la',
  'les',
  'un',
  'une',
  'des',
  'du',
  'de',
  'je',
  'tu',
  'il',
  'elle',
  'on',
  'nous',
  'vous',
  'est',
  'sont',
  'oui',
  'non',
  'allo',
  'allô',
  'chez',
  'pour',
  'avec',
  'dans',
  'que',
  'qui',
  'pas',
  'ne',
  'mon',
  'ma',
  'ce',
  'et',
  'au',
  'aux',
  'en',
  'deja',
  'déjà',
  'quoi',
  'chere',
  'chère',
  'route',
  'maison',
  'voisin',
  'voisine',
  'salut',
  'bonjour',
  'moi',
  'vers',
])

/** Stehen in beiden Sprachen. «Ja», «hallo» und … sind kein Beweis für Deutsch. «ans»: quinze ans. */
const FRENCH_SHARED = new Set(['es', 'du', 'des', 'ans'])

function letterWords(text: string): string[] {
  return text.toLowerCase().match(/\p{L}+/gu) ?? []
}

/**
 * «K.», «14», «…»: nur einzelne Buchstaben, Zahlen, Satzzeichen.
 * Übersetzt sieht das gleich aus wie das Original und ist trotzdem fertig.
 */
export function isLanguageNeutralText(text: string): boolean {
  const t = text.trim()
  if (!t) return false
  return letterWords(t).every((word) => word.length === 1)
}

/** Ganzes Wort, nicht Wortteil: in «insère» oder «accrochées» steckt kein deutsches «ins» oder «es». */
const GERMAN_WORD_EXACT = new RegExp(`^(?:${GERMAN_WORD_RE.source.slice(3, -3)})$`, "i")

function isGermanWord(word: string): boolean {
  return GERMAN_WORD_EXACT.test(word)
}

/** Lateinischer Satz, der noch Deutsch ist — nicht die Zielsprache. */
export function looksLikeGerman(text: string, targetLanguage?: string): boolean {
  const t = text.trim()
  if (!t) return false
  if (/[^\u0000-\u024F]/.test(t)) return false
  const tgt = (targetLanguage || '').slice(0, 2).toLowerCase()
  if (tgt === 'es') {
    const words = letterWords(t)
    const germanHits = words.filter((word) => word !== 'es' && isGermanWord(word))
    const umlauts = words.filter((word) => /[äöüß]/.test(word))
    const marks = words.filter((word) => SPANISH_WORD.has(word)).length
    if (marks >= 1 && germanHits.length === 0 && umlauts.length <= 1) return false
    if (umlauts.length > 0) return true
    return germanHits.length > 0
  }
  if (tgt === 'fr') {
    const words = letterWords(t)
    const germanHits = words.filter((word) => !FRENCH_SHARED.has(word) && isGermanWord(word))
    const umlauts = words.filter((word) => /[äöüß]/.test(word))
    const marks = words.filter((word) => FRENCH_WORD.has(word)).length
    if (marks >= 1 && germanHits.length === 0 && umlauts.length <= 1) return false
    if (umlauts.length > 0 && marks === 0) return true
    return germanHits.length > 0
  }
  if (/[äöüÄÖÜß]/.test(t)) return true
  return letterWords(t).some(isGermanWord)
}

/**
 * Gesprochener Slot sieht noch nach Muttersprache aus (Deutsch in `text`,
 * oder Latein obwohl die Zielsprache Persisch/Arabisch/… braucht).
 */
export function spokenLooksLikeSourceLanguage(
  spoken: string,
  sourceLanguage?: string,
  targetLanguage?: string,
): boolean {
  const text = spoken.trim()
  if (!text) return false
  if (isLanguageNeutralText(text)) return false
  const src = (sourceLanguage || 'de').slice(0, 2).toLowerCase()
  const tgt = (targetLanguage || '').slice(0, 2).toLowerCase()
  if (tgt && src === tgt) return false
  const hasNonLatin = /[^\u0000-\u024F]/.test(text)
  if (tgt && (isRtlLanguage(tgt) || needsRomanization(tgt)) && !hasNonLatin) return true
  if (src === 'de') return looksLikeGerman(text, tgt)
  return false
}

function langPairIsSame(sourceLanguage?: string, targetLanguage?: string): boolean {
  const src = (sourceLanguage || 'de').slice(0, 2).toLowerCase()
  const tgt = (targetLanguage || '').slice(0, 2).toLowerCase()
  return Boolean(tgt) && src === tgt
}

/** Normale Muttersprache — nie die Birkenbihl-Wortfolge. */
export function lineGermanText(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'kind' | 'speaker' | 'cueImage' | 'birkenbihl'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): string {
  if (inferDialogLineKind(line) === 'action') return (line.nativeText || line.text || '').trim()
  const native = line.nativeText?.trim()
  if (native) return native
  const spoken = (line.text || '').trim()
  if (!spoken) return ''
  if (lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage)) return spoken
  return ''
}

/** Zielsprache (z. B. Persisch) — leer bis «Zielsprache machen», Handlung nie. */
export function lineTargetText(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): string {
  if (inferDialogLineKind(line) === 'action') return ''
  if (lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage)) return ''
  return (line.text || '').trim()
}

export function lineBirkenbihlWords(
  line: Pick<DialogLine, 'birkenbihl'>,
): BirkenbihlWord[] {
  return line.birkenbihl?.length ? line.birkenbihl : []
}

export function lineRomanizationText(line: Pick<DialogLine, 'birkenbihl'>): string {
  return lineBirkenbihlWords(line)
    .map((w) => w.romanization?.trim())
    .filter(Boolean)
    .join(' ')
}

/** Deutscher Satz, aus dem «Zielsprache machen» übersetzt (nativeText oder noch text). */
export function lineNativeSourceForTarget(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'kind' | 'speaker' | 'cueImage'>,
): string {
  if (inferDialogLineKind(line) === 'action') return ''
  return (line.nativeText || line.text || '').trim()
}

/**
 * Gesprochene Zeile hat Deutsch, aber noch keine echte Zielsprache.
 * Deutsch darf in nativeText ODER in text stehen — text === Deutsch zählt nicht als Ziel.
 * Alte Filme mit Persisch/Arabisch in text und ohne Deutsch: nicht hier, sondern «Deutsch unter die Zeilen».
 */
export function lineNeedsTargetTranslation(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): boolean {
  if (inferDialogLineKind(line) === 'action') return false
  if (langPairIsSame(sourceLanguage, targetLanguage)) return false
  const native = (line.nativeText || '').trim()
  const spoken = (line.text || '').trim()
  const source = native || spoken
  if (!source) return false
  if (spoken && spoken === source && isLanguageNeutralText(spoken)) return false
  if (
    spoken &&
    spoken !== native &&
    spoken !== source &&
    !spokenLooksLikeSourceLanguage(spoken, sourceLanguage, targetLanguage)
  ) {
    return false
  }
  if (!spoken || spoken === native || spokenLooksLikeSourceLanguage(spoken, sourceLanguage, targetLanguage)) {
    return true
  }
  return false
}

export function dialogNeedsTargetTranslation(
  dialog: Pick<Dialog, 'sections'> & { targetLanguage?: string; sourceLanguage?: string },
): boolean {
  return dialog.sections.some((s) =>
    s.lines.some((l) =>
      lineNeedsTargetTranslation(l, dialog.targetLanguage, dialog.sourceLanguage),
    ),
  )
}

export function countFilledTargetSpeech(
  lines: Array<Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>>,
  targetLanguage?: string,
  sourceLanguage?: string,
): number {
  return lines.filter(
    (l) => Boolean(lineTargetText(l, targetLanguage, sourceLanguage)),
  ).length
}

/** Pro Vercel-Aufruf so wenige Zeilen, dass Übersetzen + Birkenbihl unter dem Zeitlimit bleiben. */
export const TARGET_TRANSLATE_CHUNK = 8

/**
 * Zielsprache steht schon, Deutsch auch — nur Birkenbihl fehlt (nach Zeitlimit in der Runde).
 * Fehlt Deutsch, ist das «Deutsch unter die Zeilen», nicht dieser Knopf.
 */
export function lineNeedsTargetBirkenbihl(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): boolean {
  if (inferDialogLineKind(line) === 'action') return false
  if (lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage)) return false
  if (!lineHasTargetSpeech(line)) return false
  if (!lineGermanText(line, targetLanguage, sourceLanguage)) return false
  return lineBirkenbihlWords(line).length === 0
}

export function lineNeedsTargetWork(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): boolean {
  return (
    lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage) ||
    lineNeedsTargetBirkenbihl(line, targetLanguage, sourceLanguage)
  )
}

export function countRemainingTargetWork(
  dialog: Pick<Dialog, 'sections'> & { targetLanguage?: string; sourceLanguage?: string },
): number {
  return dialog.sections.reduce(
    (n, s) =>
      n +
      s.lines.filter((l) =>
        lineNeedsTargetWork(l, dialog.targetLanguage, dialog.sourceLanguage),
      ).length,
    0,
  )
}

function pickNeedingLines(
  sections: DialogSection[],
  pred: (line: DialogLine) => boolean,
  limit: number,
): DialogLine[] {
  const picked: DialogLine[] = []
  for (const sec of sections) {
    const need = sec.lines.filter(pred)
    if (need.length === 0) continue
    for (const line of need) {
      picked.push(line)
      if (picked.length >= limit) return picked
    }
    return picked
  }
  return picked
}

/** Nächster Abschnitt, höchstens ~8 gesprochene Zeilen ohne Zielsprache. */
export function pickTargetTranslateChunk(
  sections: DialogSection[],
  targetLanguage?: string,
  sourceLanguage?: string,
  limit = TARGET_TRANSLATE_CHUNK,
): DialogLine[] {
  return pickNeedingLines(
    sections,
    (l) => lineNeedsTargetTranslation(l, targetLanguage, sourceLanguage),
    limit,
  )
}

/** Nächster Abschnitt, höchstens ~8 Zeilen mit Zielsprache aber ohne Birkenbihl. */
export function pickTargetBirkenbihlChunk(
  sections: DialogSection[],
  targetLanguage?: string,
  sourceLanguage?: string,
  limit = TARGET_TRANSLATE_CHUNK,
): DialogLine[] {
  return pickNeedingLines(
    sections,
    (l) => lineNeedsTargetBirkenbihl(l, targetLanguage, sourceLanguage),
    limit,
  )
}

export function translateTimeoutHintDe(message: string): string {
  if (/zeitlimit|zu lange|timeout|FUNCTION_INVOCATION/i.test(message)) {
    return 'Das hat zu lange gedauert. Die fertigen Zeilen bleiben. Noch einmal «Zielsprache machen» — es macht nur die fehlenden Zeilen.'
  }
  return message
}

/** «Zeile 9 (Opa)». Zählung wie die Zeilen im Dialog, von oben. */
export function openTargetLineLabel(
  lines: Array<Pick<DialogLine, 'id' | 'speaker'>>,
  line: Pick<DialogLine, 'id' | 'speaker'>,
): string {
  const index = lines.findIndex((item) => item.id === line.id)
  const who = (line.speaker || '').trim() || 'Erzähler'
  return index >= 0 ? `Zeile ${index + 1} (${who})` : who
}

export function openTargetLinesMessage(labels: string[]): string {
  if (labels.length === 0) return ''
  if (labels.length === 1) return `${labels[0]} fehlt noch.`
  return `${labels.join(', ')} fehlen noch.`
}

export function zielspracheBusyLabel(remaining?: number | null): string {
  if (remaining != null && remaining > 0) return `noch ${remaining} Zeilen`
  return 'Zielsprache läuft …'
}

/** Deutsch sichern, Ziel-Slot leeren wenn dort noch die Muttersprache steht. Bilder/Regie bleiben. */
export function prepareLinesForTargetTranslation(
  lines: DialogLine[],
  targetLanguage?: string,
  sourceLanguage?: string,
): DialogLine[] {
  return lines.map((line) => {
    const kind = inferDialogLineKind(line)
    if (kind === 'action') {
      const native = lineStoryText(line)
      return applyNativeFirstDraftLine({ ...line, text: native, nativeText: native })
    }
    const native = lineNativeSourceForTarget(line)
    const spoken = (line.text || '').trim()
    const targetStillSource =
      !spoken ||
      (spoken === native && !isLanguageNeutralText(spoken)) ||
      spokenLooksLikeSourceLanguage(spoken, sourceLanguage, targetLanguage)
    return {
      ...line,
      kind,
      nativeText: native || undefined,
      text: targetStillSource ? '' : spoken,
      audioUrl: targetStillSource ? undefined : line.audioUrl,
    }
  })
}

/** KI-Übersetzungen in text schreiben — nativeText, Regie und Standbilder bleiben. */
export function mergeTranslatedTargetLines(
  lines: DialogLine[],
  translated: Array<{ text?: string } | undefined>,
  targetLanguage?: string,
  sourceLanguage?: string,
): DialogLine[] {
  let j = 0
  return lines.map((line) => {
    if (!lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage)) return line
    const target = translated[j++]?.text?.trim() || ''
    if (!target || spokenLooksLikeSourceLanguage(target, sourceLanguage, targetLanguage)) {
      return line
    }
    return applyTargetTranslationToLine(line, target)
  })
}

/** Alte Filme: Zielsprache steht, Deutsch oder Birkenbihl fehlt — «Deutsch unter die Zeilen». */
export function lineNeedsNativeFill(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): boolean {
  if (inferDialogLineKind(line) === 'action') return false
  if (lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage)) return false
  if (!lineHasTargetSpeech(line)) return false
  if (!lineGermanText(line, targetLanguage, sourceLanguage)) return true
  if (!lineBirkenbihlWords(line).length) return true
  return false
}

export function dialogNeedsNativeFill(
  dialog: Pick<Dialog, 'sections'> & { targetLanguage?: string; sourceLanguage?: string },
): boolean {
  return dialog.sections.some((s) =>
    s.lines.some((l) => lineNeedsNativeFill(l, dialog.targetLanguage, dialog.sourceLanguage)),
  )
}

/**
 * Alte Geschichte: die Zielsprache steht, der Satz in der Ursprungssprache fehlt.
 * Handlung zählt nicht. Steht die Ursprungssprache noch in text, ist das «Zielsprache machen».
 */
export function lineMissingSourceText(
  line: Pick<DialogLine, 'text' | 'nativeText' | 'birkenbihl' | 'kind' | 'speaker' | 'cueImage'>,
  targetLanguage?: string,
  sourceLanguage?: string,
): boolean {
  if (inferDialogLineKind(line) === 'action') return false
  if ((line.nativeText || '').trim()) return false
  if (!(line.text || '').trim()) return false
  if (lineNeedsTargetTranslation(line, targetLanguage, sourceLanguage)) return false
  return true
}

export function countMissingSourceText(
  dialog: Pick<Dialog, 'sections'> & { targetLanguage?: string; sourceLanguage?: string },
): number {
  let n = 0
  for (const section of dialog.sections) {
    for (const line of section.lines) {
      if (lineMissingSourceText(line, dialog.targetLanguage, dialog.sourceLanguage)) n += 1
    }
  }
  return n
}

/** Gesprochene Zeile in die Muttersprache legen, Zielsprache leeren. Handlung bleibt Deutsch. */
export function applyNativeFirstDraftLine(line: DialogLine): DialogLine {
  const kind = inferDialogLineKind(line)
  const spoken = (line.nativeText || line.text || '').trim()
  const cues = {
    cueImage: line.cueImage,
    cueSound: line.cueSound,
    cueSpeech: line.cueSpeech,
  }
  if (kind === 'action') {
    return {
      ...line,
      kind,
      text: spoken,
      nativeText: spoken || line.nativeText,
      birkenbihl: undefined,
      ...cues,
    }
  }
  return {
    ...line,
    kind,
    nativeText: spoken || undefined,
    text: '',
    birkenbihl: undefined,
    audioUrl: undefined,
    ...cues,
  }
}

export function applyNativeFirstDraftSections(sections: DialogSection[]): DialogSection[] {
  return sections.map((sec) => ({
    ...sec,
    lines: sec.lines.map(applyNativeFirstDraftLine).filter((l) => lineStoryText(l)),
  }))
}

/** Zielsprache eintragen — Muttersprache und Regie bleiben. */
export function applyTargetTranslationToLine(
  line: DialogLine,
  targetText: string,
  birkenbihl?: BirkenbihlWord[],
): DialogLine {
  const kind = inferDialogLineKind(line)
  const native = (line.nativeText || line.text || '').trim()
  if (kind === 'action') {
    return {
      ...line,
      text: native,
      nativeText: native || undefined,
      cueImage: line.cueImage,
      cueSound: line.cueSound,
      cueSpeech: line.cueSpeech,
    }
  }
  const spoken = targetText.trim()
  return {
    ...line,
    nativeText: native || undefined,
    text: spoken,
    birkenbihl: birkenbihl?.length ? birkenbihl : undefined,
    audioUrl: undefined,
    cueImage: line.cueImage,
    cueSound: line.cueSound,
    cueSpeech: line.cueSpeech,
  }
}

export function directorNotesStayGerman(line: Pick<DialogLine, 'cueImage' | 'cueSound' | 'cueSpeech'>): {
  cueImage?: string
  cueSound?: string
  cueSpeech?: string
} {
  return {
    cueImage: line.cueImage,
    cueSound: line.cueSound,
    cueSpeech: line.cueSpeech,
  }
}

export function alignCueImageWithStillFix(cueImage: string | undefined, correction?: string): string {
  const cue = (cueImage || '').trim()
  const fix = (correction || '').trim()
  if (!fix) return cue
  if (!cue) return fix
  if (cue.toLowerCase().includes(fix.toLowerCase())) return cue
  return `${cue}. Geändert: ${fix}`
}

export function alignDialogLineCueAfterStill(
  sections: DialogSection[],
  lineId: string | undefined,
  correction?: string,
): DialogSection[] {
  const id = lineId?.trim()
  const fix = (correction || '').trim()
  if (!id || !fix) return sections
  return sections.map((sec) => ({
    ...sec,
    lines: sec.lines.map((line) =>
      line.id === id ? { ...line, cueImage: alignCueImageWithStillFix(line.cueImage, fix) } : line,
    ),
  }))
}
