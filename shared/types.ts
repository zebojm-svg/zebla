import type { StageFigureCard } from './film-figure-card.js'
import type { StageFigurePosePlan, StageFigureSheet } from './film-figure-sheet.js'
import type { FilmPlan, FilmStoryboard } from './film-storyboard.js'
import type { RegieReport } from './film-regie-aufsicht.js'
import type { SpeechDelivery } from './speech-delivery.js'

export type DialogLength = 'short' | 'medium' | 'long'

export type CreateMode = 'chat' | 'topic' | 'dictate'

/** Wie die KI den Film-Prompt lesen soll. */
export type FilmDraftMode = 'embellish' | 'ask' | 'lucky'

export interface BirkenbihlWord {
  text: string
  translation: string
  /** Lateinische Umschrift (z. B. Persisch: salām) – optional, nach Birkenbihl-Neuanwendung. */
  romanization?: string
}

/** Gesprochene Zeile, stille Handlung, oder Erzähler dazwischen. */
export type DialogLineKind = 'speech' | 'action' | 'narrator'

const STAGE_SPEAKER_RE =
  /^(handlung|action|regie|bild|erzähler|erzaehler|erzahler|narrator|off|zwischenbild)$/i

const NARRATOR_SPEAKER_RE = /^(erzähler|erzaehler|erzahler|narrator|off)$/i

/** Handlung / Erzähler — keine Figur mit Stimme. */
export function isStageSpeaker(name?: string): boolean {
  return STAGE_SPEAKER_RE.test((name || '').trim())
}

const GROUP_SPEAKER_RE =
  /^(alle|alle zusammen|alle gemeinsam|alle drei|alle vier|alle fünf|beide|beide zusammen|zusammen|chor|tous|tous ensemble|toutes|ensemble|les deux|all|all together|everyone|together|both|todos|todos juntos|tutti|tutti insieme|insieme|همه|همه با هم|هر دو)$/i

/** «Alle zusammen», «Beide», «Tous» … — mehrere sprechen. Wird gesprochen, ist aber keine eigene Figur. */
export function isGroupSpeaker(name?: string): boolean {
  return GROUP_SPEAKER_RE.test((name || '').trim())
}

/** Off / Erzähler — wird gesprochen, auch wenn die KI «Handlung» geschrieben hat. */
export function isNarratorName(name?: string): boolean {
  return NARRATOR_SPEAKER_RE.test((name || '').trim())
}

/** Geschichte zum Vorlesen — nicht Tee/Klopfen und nicht deutsche Handlungsnotizen. */
export function looksLikeSpokenNarration(text?: string): boolean {
  const t = (text || '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!t) return false
  if (
    /^(wasser läuft|kessel pfeift|der teekessel pfeift|tee plätschert|da klopft|klopfen an)/.test(t)
  ) {
    return false
  }
  const story = /eingeladen|freunde zum tee|hat ein paar freunde|eines tages/.test(t)
  if (
    /bereitet tee|füllt wasser|stellt den kessel|an der spüle|da klopft/.test(t) &&
    !story
  ) {
    return false
  }
  if (story) return true
  return false
}

export function inferDialogLineKind(
  line: Pick<DialogLine, 'kind' | 'speaker' | 'text' | 'cueImage'>,
): DialogLineKind {
  const speaker = (line.speaker || '').trim()
  if (isNarratorName(speaker)) return 'narrator'
  if (line.kind === 'narrator') return 'narrator'
  if (line.kind === 'speech') return 'speech'
  if (looksLikeSpokenNarration(line.text)) return 'narrator'
  if (line.kind === 'action') return 'action'
  if (isStageSpeaker(speaker)) return 'action'
  const blob = `${line.text} ${line.cueImage || ''}`.toLowerCase()
  if (
    !speaker &&
    /bereitet|klopft|klingelt|öffnet|steht auf|setzt sich|eingeladen|zwischenbild/.test(blob)
  ) {
    return 'action'
  }
  return 'speech'
}

export interface DialogLine {
  id: string
  speaker: string
  /** speech = Dialog, action = stilles Zwischenbild, narrator = Erzähler. */
  kind?: DialogLineKind
  /** Zielsprache (leer, bis «Zielsprache machen»). Handlung bleibt auf Deutsch hier. */
  text: string
  /** Muttersprache (meist Deutsch) — zuerst geschrieben, bleibt die Vorlage. */
  nativeText?: string
  birkenbihl?: BirkenbihlWord[]
  imageUrl?: string
  imagePrompt?: string
  /** Gespeicherte Cloud-TTS-Audiodatei (wird nur einmal generiert). */
  audioUrl?: string
  /** Stimme, mit der audioUrl gemacht wurde. Fehlt sie, ist es die alte Stimme. */
  audioVoice?: {
    voiceName: string
    promptHash: string
    /** google oder elevenlabs. */
    engine?: 'google' | 'elevenlabs'
    /** Modellname, zum Beispiel eleven_v3 oder gemini-2.5-pro-tts. */
    model?: string
    /** Name der Stimme, so wie man ihn liest. */
    voiceLabel?: string
    /** Schon langsam gesprochen: Der Film bremst nur noch wenig (0.85 statt 0.70). */
    slow?: boolean
  }
  /** Länge der gespeicherten Sprachdatei in Sekunden. */
  audioDurationSec?: number
  /** ok = normales Tempo. slow = die Zeile klingt zu lang, auch nach einem zweiten Versuch. */
  audioPace?: 'ok' | 'slow'
  /** Startzeit je Wort in der Sprachdatei, in Sekunden. */
  wordTimes?: number[]
  /** Nur gedacht, nicht laut gesagt. Dieselbe Stimme, weicher, mit Gedankenblase. */
  thought?: boolean
  /** Gedanke ist ins Bild gemalt (z. B. Blase mit Zeichnung): keine Text-Blase darüber. */
  thoughtBubbleOff?: boolean
  /** Sprechweise aus der Sprech-Regie («murmelt beiläufig»), wird zu Stimmeinstellungen. */
  speechDelivery?: SpeechDelivery
  /**
   * Chor: jede Person der Szene spricht denselben Satz mit ihrer Stimme.
   * audioUrl und wordTimes bleiben die der ersten Stimme.
   */
  chorusAudio?: Array<{
    speaker: string
    audioUrl: string
    audioDurationSec?: number
  }>
  /** Dieser Lauf hat die Zeile schon neu gesprochen. Dieselbe Kennung spricht sie nicht noch einmal. */
  audioRegenPass?: string
  /** Zeitpunkt der letzten Neu-Aufnahme, in Millisekunden. */
  audioRegenAt?: number
  /** Hörprobe: eine KI hat die Aufnahme angehört und mit der Zeile verglichen. */
  audioCheck?: import('./hoerprobe').AudioCheck
  /** Regie Bild (Pose, Ort, wo die Figur steht). */
  cueImage?: string
  /** Regie Ton (Geräusch, Musik, Stille). */
  cueSound?: string
  /** Regie Sprache (laut, flüstern, Pause). */
  cueSpeech?: string
  /** Wiederkehrende Gegenstände aus dem Inventar (gleiche id über Szenen: Blumen, Kanne, Mantel, …). */
  propIds?: string[]
  /** Eingefügtes Drehbuch: hier beginnt ein neues Bild (Bild-Marke). Was man sieht, steht in cueImage. */
  newPicture?: boolean
  /** Eingefügtes Drehbuch: Text auf einem Bildschirm (Handy). Der Erzähler liest ihn vor. */
  onScreen?: boolean
}

export interface LineImageBeat {
  id: string
  lineIndices: number[]
  reason: string
  prompt: string
  imageUrl?: string
}

export type SpeakerMood =
  | 'neutral'
  | 'happy'
  | 'surprised'
  | 'laughing'
  | 'sad'
  | 'crying'
  | 'sobbing'

export type PortraitFraming = 'bust' | 'three_quarter' | 'full_body'

/** Wohin der Sprecher schaut – nie direkt in die Kamera. */
export type PortraitGaze = 'at_partner' | 'aside' | 'down' | 'away'

/** Bild eines Sprechers aus Zuschauerperspektive neben dem Gegenüber. */
export interface SpeakerPortrait {
  id: string
  speaker: string
  mood: SpeakerMood
  gaze: PortraitGaze
  /** Gesprächspartner, den der Sprecher ansieht (off-camera). */
  addressee?: string
  /** Zeilen-Indizes (0-basiert im Abschnitt), die dieses Bild nutzen. */
  lineIndices: number[]
  framing: PortraitFraming
  prompt: string
  imageUrl?: string
  /** Kurz warum diese Mimik (Anzeige / Debug). */
  reason?: string
}

export interface DialogSection {
  id: string
  title: string
  lines: DialogLine[]
  imageUrl?: string
  imagePrompt?: string
  lineImageBeats?: LineImageBeat[]
  /** Bilder pro Sprecher/Mimik – wechseln in der Diashow beim Sprecher. */
  speakerPortraits?: SpeakerPortrait[]
}

/** Feste Figuren-Beschreibung für konsistente KI-Bilder (englisch, für Bild-Prompts). */
export interface CharacterVisual {
  name: string
  description: string
  /** Für unterschiedliche TTS-Stimmen pro Sprecher. */
  gender?: 'male' | 'female'
  /** Fest zugewiesene Cloud-TTS-Stimme – bleibt für diesen Sprecher konstant. */
  voiceName?: string
  /** Individuelles Portrait (Bild 0 pro Figur) – Vorlage für alle Szenenbilder. */
  portraitUrl?: string
  portraitPrompt?: string
}

/** Feste Szene (Ort, Hintergrund) – bleibt für mehrere Panels gleich. */
export interface VisualScene {
  id: string
  title: string
  settingEn: string
  backgroundEn: string
  lightingEn: string
  /**
   * Feste 3D-Geografie der Szene (Sitze links/rechts, Blickachsen, was hinter wem liegt).
   * Wird für Reverse-Shots / 180°-Regel in jedem Beat wiederholt.
   */
  spatialEn?: string
  /**
   * locked = Sitzgespräch, Hintergrund darf sich nicht ändern.
   * gradual = Spaziergang o.ä., Hintergrund darf sich langsam verschieben.
   */
  continuity?: 'locked' | 'gradual'
}

export type VisualArtStyle = 'photoreal' | 'illustration' | 'comic' | 'watercolor'

export type VisualCameraLanguage = 'picture_story' | 'dialog_coverage'

export type VisualShotType = 'two_shot' | 'insert' | 'speaker' | 'wide'

export interface VisualQuestion {
  id: string
  question: string
  options: { id: string; label: string }[]
}

/** Zwischen-Prompt: aus den Nutzer-Hinweisen wird eine feste Bild-Regie. */
export interface VisualBrief {
  version: 1
  artStyle: VisualArtStyle
  cameraLanguage: VisualCameraLanguage
  /** Englischer Stil-Lock für jedes Bild. */
  stylePromptEn: string
  ageEn: string
  settingEn: string
  castLockEn: string
  mustShowEn: string[]
  insertPlan: { globalLineIndex: number; whatEn: string }[]
  /** Der eigentliche Zwischen-Prompt für die Bild-KI. */
  directorPromptEn: string
  answers?: Record<string, string>
  testImageUrl?: string
  testApproved?: boolean
  extraConstraintsEn?: string
  criticNotesEn?: string
}

/** Ein Panel im Dialog-Comic – konsistente Figuren, wechselnde Mimik. */
export interface VisualScriptBeat {
  id: string
  sectionId: string
  lineIndices: number[]
  sceneId: string
  activeSpeaker: string
  addressee: string
  mood: SpeakerMood
  gaze: PortraitGaze
  framing: PortraitFraming
  /** Neues Setup (Szene/Person/Kamera) vs. nur Mimik-Variante. */
  newSetup: boolean
  cameraEn: string
  expressionEn: string
  prompt: string
  imageUrl?: string
  reason?: string
  shotType?: VisualShotType
  mustShowEn?: string
}

/** Bilderskript für den ganzen Dialog (wie Comic ohne Sprechblasen). */
export interface DialogVisualScript {
  version: 1
  scenes: VisualScene[]
  beats: VisualScriptBeat[]
}

export interface Dialog {
  id: string
  userId: string
  title: string
  sourceLanguage: string
  targetLanguage: string
  length: DialogLength
  sections: DialogSection[]
  folderId?: string | null
  /** Gesetzt wenn Dialog im Klassenbereich liegt (für Klassenmitglieder lesbar). */
  classId?: string | null
  shareToken?: string | null
  /** Film veröffentlichen: none, Antrag oder live (nur Abspielen). */
  filmPublish?: 'none' | 'pending' | 'live'
  /** Projekt veröffentlichen: Dialog, Regie, Bilder, Szenenplan lesbar. */
  projectPublish?: 'none' | 'pending' | 'live'
  /** Kopie eines offenen Projekts. */
  forkedFromId?: string | null
  forkedFromTitle?: string | null
  /** Wer schon eine Kopie hat: Benutzer-Id → Dialog-Id. */
  forks?: Record<string, string>
  /** Nur in der Antwort, wenn diese Änderung eine eigene Kopie angelegt hat. */
  forked?: boolean
  /** Wie der Dialog erstellt wurde: topic | dictate | chat */
  creationMode?: CreateMode
  /** Ursprüngliche Eingabe (Thema, Diktat, …). */
  creationPrompt?: string
  /** Vollständiger Chat-Verlauf bei KI-Gespräch. */
  creationChat?: ChatMessage[]
  /** Ein Prompt für Handlung, Bild, Ton und Sprache — die Film-Vorstellung. */
  filmPrompt?: string
  /** Meta-Hinweise für Bilder (Setting, Emotionen wie Lachen/Weinen, Figuren). */
  imageDirection?: string
  /** Regie für Ton (Geräusche, Musik) — gilt fürs ganze Projekt, Zeilen können überschreiben. */
  soundDirection?: string
  /** Regie für Sprache (laut, Tempo, Pausen). */
  speechDirection?: string
  /** Vorspann und Abspann. Fehlt das Feld, sind sie an. */
  filmBookends?: boolean
  /** Wer die Zielsprache spricht. Fehlt das Feld, ist es ElevenLabs, sonst Google. */
  speechEngine?: 'google' | 'elevenlabs'
  /** Billiges Film-Storyboard: Bibliothek zuerst, fehlende Posen merken. */
  filmStoryboard?: FilmStoryboard | null
  /** Film-Schritt: Stil pro Szene, Zielsprache, Timeline-Notizen. */
  filmPlan?: FilmPlan | null
  /** Personen und Räume aus dem Katalog, die diese Geschichte nehmen soll. */
  catalogCast?: { personIds: string[]; placeIds: string[] } | null
  /** Zeichenstil für neue Dialogbilder und Szenen. */
  paintStyleId?: string | null
  /** Satz, wie diese Geschichte gezeichnet wird. Gilt vor der Stil-Kachel. */
  stageStyleSentence?: string | null
  /** Beispielbild nur für die Zeichenart, nicht für den Ort. */
  stageStyleImageUrl?: string | null
  /** Leeres Bild je Ort. Hintergrund der Bühne. */
  stageRooms?: { key: string; label: string; imageUrl: string; stammUrl?: string }[] | null
  /** Orte dieser Geschichte. Frei benannt. Leer heisst: ein Ort je Abschnitt. */
  stagePlaces?: { key: string; label: string }[] | null
  /** Figurenbogen je Person (alt): ein Blatt und die ausgeschnittenen Posen. Fallback, wenn keine Karte. */
  stageFigures?: StageFigureSheet[] | null
  /** Figurenkarte je Person: ein Bild, aus der Bibliothek oder für diese Geschichte. */
  stageFigureCards?: StageFigureCard[] | null
  /** Posen, die diese Geschichte für die Figur braucht. Stehen und Sitzen sind immer dabei. */
  stageFigurePoses?: StageFigurePosePlan[] | null
  /** Aussehen je Person. Geht in den Figurenbogen und in die Personenbeschreibung. */
  stageLooks?: { name: string; appearance: string }[] | null
  /** Szenenplan: pro Bild Ort, wer da ist, Pose und Handlung. Regel oder einmal gelesen. */
  stageScenePlan?: {
    source: 'regel' | 'gelesen'
    rows: Array<{
      panelId: string
      placeKey: string
      people: Array<{ name: string; pose: 'steht' | 'sitzt'; action: string }>
    }>
  } | null
  /** Kamera-Regie: eine Einstellung pro Zeile. Fehlt das Feld, gilt die heutige Regel. */
  stageShotPlan?: {
    source: 'regie' | 'hand'
    updatedAt: string
    lines: Record<
      string,
      {
        kind: 'totale' | 'halbnah' | 'nah' | 'ding' | 'mimik' | 'schwenk' | 'zoom'
        a?: string
        b?: string
        thing?: string
        mood?: 'spricht' | 'hoert' | 'denkt'
        von?: string
        nach?: string
        auf?: string
        richtung?: 'rein' | 'raus'
        hand?: boolean
      }
    >
    faces: Array<{ szene: string; name: string; mood: 'spricht' | 'hoert' | 'denkt' }>
  } | null
  /** Aufsicht-Regie: letzter Bericht (Korrekturen, Kosten, Fragen). */
  regieReport?: RegieReport | null
  /** Nach dem Malen jedes Grundbild mit Flash anschauen. */
  regieVisionOn?: boolean
  /** Lebendig (Blinzeln, Mund) für diese Folge ausgeschaltet. Die gemalten Fassungen bleiben gespeichert. */
  livingOff?: boolean
  /** Bild 0: Cast-Referenz (intern, nicht in Diashow) – Standard für alle weiteren Bilder. */
  referenceImageUrl?: string
  referenceImagePrompt?: string
  /** Geschlecht pro Sprecher (wenn nicht aus Namen erkennbar). */
  speakerProfiles?: Record<
    string,
    {
      gender?: 'male' | 'female'
      voiceName?: string
      voicePrompt?: string
      /** Von Hand gewählte ElevenLabs-Stimme (Bibliotheks-id). Fehlt sie, wählt Zebla selbst. */
      elevenVoiceId?: string
      /** Name dieser Stimme, nur zum Anzeigen. */
      elevenVoiceName?: string
    }
  >
  /** Einmalig aus dem ganzen Dialog geplant – gleiche Personen auf allen Bildern. */
  characterBible?: CharacterVisual[]
  /** Fest zugewiesene Stimmen pro Sprechername. */
  speakerVoices?: Record<
    string,
    { gender: 'male' | 'female'; voiceName: string; voicePrompt?: string }
  >
  /** Comic-artiges Bilderskript: Szenen, Kamera, Mimik pro Zeile. */
  visualScript?: DialogVisualScript
  /** Bild-Regie aus Nutzer-Hinweis + Rückfragen (unsichtbarer Zwischen-Prompt). */
  visualBrief?: VisualBrief | null
  /** Ein Blatt für die ganze Geschichte: Cast, Räume, Stimmen, Blick. */
  storyMeta?: StoryMeta | null
  /** Figuren, Orte, Requisiten aus dem Drehbuch — gleiche Kanne behält dieselbe id. */
  filmInventory?: FilmInventory | null
  /** Weitere Zielsprachen (Sprachfassungen). Die Hauptfassung ist targetLanguage. Inhalt in filmFassungen. */
  fassungen?: string[] | null
  /** Weitere eigene Sprachen für Untertitel und Birkenbihl. Die Hauptsprache ist sourceLanguage. */
  eigeneSprachen?: string[] | null
  /** Filmtitel je Zielsprache, für den Vorspann (lib/film-titles.ts). */
  filmTitles?: Record<string, string> | null
  createdAt: string
  updatedAt: string
}

export interface FilmInventoryPerson {
  name: string
}

export interface FilmInventoryPlace {
  key: string
  labelDe: string
}

/** Ein wiederkehrender Gegenstand aus der Geschichte — id und Name kommen aus dem Stoff, keine feste Liste. */
export interface FilmInventoryProp {
  id: string
  nameDe: string
  firstSeenLineHint?: string
}

/** Was die Drehbuch-KI über die Welt weiss — nicht nur Dialog. */
export interface FilmInventory {
  people: FilmInventoryPerson[]
  places: FilmInventoryPlace[]
  props: FilmInventoryProp[]
}

/** Welche Inventar-Teile dieses Einzelbild als Foto braucht. */
export interface FilmRefNeeds {
  people: string[]
  places: string[]
  propIds: string[]
}

/** Wer, wo, wie — damit Szenen nicht auseinanderlaufen. */
export interface StoryMeta {
  /** Niveau für «Meine Geschichten»: A1 … C2 oder «Kinder». Leer = keins. */
  level?: string
  castNote?: string
  roomsNote?: string
  voicesNote?: string
  lookNote?: string
}

export type UserRole = 'master' | 'teacher' | 'student'

export type SubscriptionStatus = 'none' | 'active' | 'past_due' | 'canceled'

/** Gewöhnlicher Ordner oder eine Geschichte (Dialog + Storyboard + Film). */
export type FolderKind = 'folder' | 'story'

export interface DialogFolder {
  id: string
  userId: string
  name: string
  parentId: string | null
  /** Persönlicher Ordner oder gemeinsamer Klassenordner. */
  scope: 'personal' | 'class'
  classId?: string | null
  /** Geschichte = ein Projektordner, kein Sammelordner. */
  kind: FolderKind
  /** Titelbild eines Sammelordners (z. B. einer Serie). Leer: das erste Bild der ersten Folge. */
  coverUrl?: string | null
  createdAt: string
  updatedAt: string
}

export interface ClassRoom {
  id: string
  name: string
  teacherId: string
  classCode: string
  rootFolderId: string
  createdAt: string
  updatedAt: string
}

export interface StudentCodeInfo {
  code: string
  classId: string
  label?: string
  userId?: string | null
  createdAt: string
}

export interface UsageQuota {
  dialogCreates: number
  aiCalls: number
  slideshowPreps: number
}

export interface User {
  id: string
  name: string
  email?: string
  authType: 'google' | 'student'
  role: UserRole
  /** true, wenn dieser Benutzer Freigaben sieht. Kommt aus Firestore, nicht aus einer E-Mail. */
  publishAdmin?: boolean
  /** Klasse(n) des Schülers bzw. Lehrer-Klassen (IDs). */
  classIds: string[]
  subscriptionStatus: SubscriptionStatus
  /** True wenn Pro-Zugriff (Master immer, Lehrer mit Abo). */
  proActive: boolean
  /** Verbleibendes Kontingent im aktuellen Monat (Server-Sicht). */
  quota?: UsageQuota
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

export const LENGTH_LABELS: Record<DialogLength, string> = {
  short: 'Kurz (4–6 Zeilen)',
  medium: 'Mittel (8–12 Zeilen)',
  long: 'Lang (14–20 Zeilen)',
}

export const LANGUAGES = [
  { code: 'de', name: 'Deutsch' },
  { code: 'en', name: 'Englisch' },
  { code: 'fr', name: 'Französisch' },
  { code: 'es', name: 'Spanisch' },
  { code: 'it', name: 'Italienisch' },
  { code: 'pt', name: 'Portugiesisch' },
  { code: 'nl', name: 'Niederländisch' },
  { code: 'pl', name: 'Polnisch' },
  { code: 'tr', name: 'Türkisch' },
  { code: 'ja', name: 'Japanisch' },
  { code: 'zh', name: 'Chinesisch' },
  { code: 'ar', name: 'Arabisch' },
  { code: 'fa', name: 'Persisch (Iran)' },
  { code: 'fa-AF', name: 'Dari (Afghanistan)' },
  { code: 'ru', name: 'Russisch' },
  { code: 'sv', name: 'Schwedisch' },
  { code: 'da', name: 'Dänisch' },
  { code: 'no', name: 'Norwegisch' },
  { code: 'el', name: 'Griechisch' },
  { code: 'cs', name: 'Tschechisch' },
  { code: 'hu', name: 'Ungarisch' },
  { code: 'ko', name: 'Koreanisch' },
  { code: 'uk', name: 'Ukrainisch' },
  { code: 'ti', name: 'Tigrinisch' },
  { code: 'so', name: 'Somali' },
] as const

export const RTL_LANGUAGES = new Set(['ar', 'fa'])

export function isRtlLanguage(code: string): boolean {
  const key = code.slice(0, 2).toLowerCase()
  return RTL_LANGUAGES.has(key) || RTL_LANGUAGES.has(code)
}

/** Zielsprachen, für die Birkenbihl eine lateinische Aussprache-Hilfe liefert. */
export const ROMANIZATION_LANGUAGES = new Set([
  'fa',
  'ar',
  'ja',
  'zh',
  'ko',
  'ru',
  'el',
  'he',
  'th',
  'hi',
  'uk',
  'ti',
])

export function needsRomanization(code: string): boolean {
  return ROMANIZATION_LANGUAGES.has(code.slice(0, 2).toLowerCase())
}

export function languageName(code: string): string {
  return LANGUAGES.find((l) => l.code === code)?.name ?? code
}

/** Name in der eigenen Schrift, für die Sprachwahl. */
const LANGUAGE_ENDOYNYM: Record<string, string> = {
  de: 'Deutsch',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  it: 'Italiano',
  pt: 'Português',
  nl: 'Nederlands',
  pl: 'Polski',
  tr: 'Türkçe',
  ja: '日本語',
  zh: '中文',
  ar: 'العربية',
  fa: 'فارسی',
  ru: 'Русский',
  sv: 'Svenska',
  da: 'Dansk',
  no: 'Norsk',
  el: 'Ελληνικά',
  cs: 'Čeština',
  hu: 'Magyar',
  ko: '한국어',
  uk: 'Українська',
  ti: 'ትግርኛ',
  so: 'Soomaali',
}

export function languageLabel(code: string): string {
  if (code.toLowerCase() === 'fa-af') return 'دری'
  const key = code.slice(0, 2).toLowerCase()
  return LANGUAGE_ENDOYNYM[key] ?? languageName(code)
}

const QUIET_MUSIC: Record<string, string> = {
  de: 'deutsche',
  en: 'englische',
  fr: 'französische',
  es: 'spanische',
  it: 'italienische',
  pt: 'portugiesische',
  nl: 'niederländische',
  pl: 'polnische',
  tr: 'türkische',
  ja: 'japanische',
  zh: 'chinesische',
  ar: 'arabische',
  fa: 'persische',
  'fa-af': 'dari',
  ru: 'russische',
  sv: 'schwedische',
  da: 'dänische',
  no: 'norwegische',
  el: 'griechische',
  cs: 'tschechische',
  hu: 'ungarische',
  ko: 'koreanische',
  uk: 'ukrainische',
  ti: 'tigrinische',
  so: 'somalische',
}

/** Knopf für die leise Musik, benannt nach der Zielsprache. */
export function quietMusicLabel(code: string | undefined): string {
  const full = (code || '').toLowerCase()
  const word = QUIET_MUSIC[full] ?? QUIET_MUSIC[full.slice(0, 2)]
  return word ? `Leise ${word} Musik` : 'Leise Musik'
}

/**
 * ISO-Sprachcode → ISO-3166-1 alpha-2 Ländercode für Flaggen-Bilder (flagcdn.com).
 * Hinweis: Auf Windows rendern Emoji-Flaggen oft nur als Buchstaben (FR, RU …) —
 * deshalb PNG-Flags nutzen, nicht `languageFlag()`-Emojis allein.
 */
const LANGUAGE_COUNTRY_CODES: Record<string, string> = {
  de: 'de',
  en: 'gb',
  fr: 'fr',
  es: 'es',
  it: 'it',
  pt: 'pt',
  nl: 'nl',
  pl: 'pl',
  tr: 'tr',
  ja: 'jp',
  zh: 'cn',
  ar: 'sa',
  fa: 'ir',
  ru: 'ru',
  sv: 'se',
  da: 'dk',
  no: 'no',
  el: 'gr',
  cs: 'cz',
  hu: 'hu',
  ko: 'kr',
  kr: 'kr',
  ch: 'ch',
  he: 'il',
  th: 'th',
  hi: 'in',
  uk: 'ua',
  ti: 'er',
  so: 'so',
}

/** Ländercode für Flaggen-CDN (z. B. flagcdn.com/w40/{code}.png). */
export function languageCountryCode(code: string): string {
  if (code.toLowerCase() === 'fa-af') return 'af'
  const key = code.slice(0, 2).toLowerCase()
  return LANGUAGE_COUNTRY_CODES[key] ?? 'un'
}

/** @deprecated Auf Windows oft nur Buchstaben — lieber LanguageFlag / PNG nutzen. */
export function languageFlag(code: string): string {
  const country = languageCountryCode(code).toUpperCase()
  if (country === 'UN') return '🏳️'
  // Regional-Indicator-Emojis (Fallback wo sie funktionieren)
  const a = 0x1f1e6 - 65
  return String.fromCodePoint(a + country.charCodeAt(0), a + country.charCodeAt(1))
}
