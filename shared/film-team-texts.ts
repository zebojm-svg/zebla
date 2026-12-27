/**
 * Alle Texte des Produktionsteams auf Deutsch. Die anderen Sprachen stehen in film-team-i18n.ts
 * (einmal von der KI übersetzt, scripts/translate-team-texts.ts). Fehlt ein Text, gilt Deutsch.
 */
import { TEAM_I18N } from './film-team-i18n.js'

export const TEAM_LANGS = ['de', 'en', 'fr', 'it', 'es', 'tr', 'uk', 'ru', 'ar', 'fa', 'so', 'ti', 'ko'] as const
export type TeamLang = (typeof TEAM_LANGS)[number]

export const TEAM_LANG_NAMES: Record<TeamLang, string> = {
  de: 'Deutsch',
  en: 'English',
  fr: 'Français',
  it: 'Italiano',
  es: 'Español',
  tr: 'Türkçe',
  uk: 'Українська',
  ru: 'Русский',
  ar: 'العربية',
  fa: 'فارسی',
  so: 'Soomaali',
  ti: 'ትግርኛ',
  ko: '한국어',
}

/** Diese Sprachen hat ElevenLabs für die Vorstellung einmal gesprochen. */
export const TEAM_VOICE_LANGS: TeamLang[] = ['de', 'en', 'fr', 'it', 'ru', 'fa', 'ko']

export const TEAM_TEXT_DE = {
  'role.daron': 'Produktion',
  'role.sara': 'Serienbibel',
  'role.lina': 'Drehbuch',
  'role.kira': 'Bild',
  'role.noah': 'Ton',
  'role.maya': 'Sprachen',
  'role.leo': 'Abnahme und Üben',
  'intro.daron':
    'Hallo, ich bin Daron, dein Produktionsassistent. Zusammen mit meinem Team helfe ich dir, einen Film zu machen, mit dem deine Klasse eine Sprache lernt. Darf ich dir das Team vorstellen?',
  'intro.sara':
    'Hallo, ich bin Sara. Mit dir schreibe ich die Serienbibel: wer die Figuren sind, wo die Geschichte spielt und welches Geheimnis dahintersteckt. So passt jede Folge zur vorherigen.',
  'intro.lina':
    'Ich bin Lina. Ich schreibe mit dir das Drehbuch: Szenen, Erzähler und Dialog. Du kannst mir eine Idee geben oder ein fertiges Drehbuch einfügen.',
  'intro.kira':
    'Ich bin Kira. Ich zeichne die Figuren und Räume, dann die Szenenbilder und die Nahaufnahmen mit Gesichtsausdruck. Bevor etwas Geld kostet, frage ich dich.',
  'intro.noah':
    'Ich bin Noah. Ich gebe jeder Figur eine eigene Stimme, lasse alles sprechen und höre nach, ob jedes Wort richtig klingt.',
  'intro.maya':
    'Ich bin Maya. Ich übersetze den Film in die Sprache, die deine Klasse lernt, und mache die Wort-für-Wort-Untertitel, damit man jedes Wort versteht.',
  'intro.leo':
    'Ich bin Leo. Am Schluss schaue ich den ganzen Film an und sage dir, was noch nicht stimmt. Und ich mache aus dem Film Übungen für deine Klasse.',
  'intro.outro':
    'Wir arbeiten alle zusammen. Meine Aufgabe ist es, das Team in deinem Sinn zu führen, damit alles zusammenpasst. Unten rechts findest du mich jederzeit, wenn du eine Frage hast. Womit möchtest du anfangen?',
  'ui.teamLabel': 'Das Produktionsteam',
  'ui.next': 'Weiter',
  'ui.back': 'Zurück',
  'ui.skip': 'Überspringen',
  'ui.language': 'Sprache',
  'ui.sound': 'Ton',
  'ui.choiceIdea': 'Neuer Film aus einer Idee',
  'ui.choiceIdeaSub': 'Lina macht aus ein paar Sätzen Szenen und Dialog.',
  'ui.choiceScript': 'Ich habe schon ein Drehbuch',
  'ui.choiceScriptSub': 'Du fügst es ein, Lina teilt es in Szenen und Zeilen.',
  'ui.choiceSeries': 'Neue Serie beginnen',
  'ui.choiceSeriesSub': 'Sara schreibt mit dir die Serienbibel, dann kommen die Folgen.',
  'ui.choiceLook': 'Erst umschauen',
  'ui.choiceLookSub': 'Daron bleibt unten rechts, wenn du Fragen hast.',
  'ui.seriesAsk': 'Wie heisst die Serie?',
  'ui.seriesPlaceholder': 'z. B. Raum 14',
  'ui.seriesStart': 'Serie anlegen und mit Sara beginnen',
  'ui.seriesError': 'Der Ordner konnte nicht angelegt werden.',
  'ui.daronAsk': 'Daron fragen',
  'ui.daronChat': 'Chat mit Daron',
  'ui.daronClose': 'Chat schliessen',
  'ui.helloFilm': 'Hallo! Frag mich, was als Nächstes kommt oder wie etwas geht.',
  'ui.helloHelper': 'In diesem Tab hilft dir {name} ({role}).',
  'ui.helloHome': 'Hallo! Frag mich, wie du einen Film anfängst oder wie etwas in Zebla geht.',
  'ui.quickNext': 'Was kommt als Nächstes?',
  'ui.quickTeam': 'Team vorstellen',
  'ui.clear': 'Neuer Chat',
  'tip.title': 'Daron hat einen Tipp',
  'tip.new': 'Neu hier? Soll ich dir in einer Minute zeigen, wie bei uns ein Film entsteht?',
  'tip.newBtn': 'Ja, zeig es mir',
  'tip.stale': 'Bei Zeile {lines} hat sich der Text geändert. Passen die Bilder dort noch? Dann reicht ein Klick, und alles ist wieder grün.',
  'tip.retry': 'Dieses Bild hat schon {n} Versuche nicht geklappt. Statt es nochmals ändern zu lassen: Schreib genau, was man sehen soll, und dazu «neu malen». Dann malt die Regie es neu, statt das alte Bild anzupassen.',
  'tip.living': 'Tipp aus Erfahrung: «Lebendig» ist teuer und wackelt oft. Nahaufnahmen mit verschwommenem Hintergrund wirken ruhiger und kosten pro Folge etwa einen bis zwei Franken.',
  'tip.next': 'Als Nächstes: {label}. Ich zeige dir, wo.',
  'tip.done': 'Der Film ist fertig. Schau ihn dir an, oder lass Leo ihn abnehmen.',
  'tip.show': 'Zeig mir wo',
  'tip.later': 'Später',
  'ui.orderHint': 'Auftrag an {name}: Bild {n}',
  'ui.orderCheck': 'Regie: Bild {from} bis {to} prüfen',
  'ui.orderClose': 'Kira: Nahaufnahmen malen',
  'ui.orderLivingOn': 'Lebendig einschalten',
  'ui.orderLivingOff': 'Lebendig ausschalten',
  'ui.orderDone': 'Erledigt.',
  'ui.orderProd': 'Daron: Film fertig machen',
  'ui.orderText': 'Auftrag an Lina: Zeile {n}',
  'ui.orderViews': 'Kira: Blickwinkel malen',
  'ui.linaWorking': 'Lina schreibt die Zeilen neu …',
  'ui.linaNothing': 'Lina hat keine Änderung vorgeschlagen. Sag es mir nochmals anders.',
  'ui.linaApply': 'Übernehmen und neu sprechen',
  'ui.linaDiscard': 'Verwerfen',
  'ui.linaApplying': 'Übernehme und spreche neu …',
  'ui.linaDone': 'Übernommen und neu gesprochen.',
  'ui.linaDiscarded': 'Verworfen.',
  'ui.quickProd': 'Film fertig machen lassen',
  'prod.title': 'Daron macht den Film fertig',
  'prod.noScript': 'Zuerst braucht der Film ein Drehbuch mit Zeilen. Danach kann das Team den Rest selbst machen.',
  'prod.step.translate': 'Übersetzung und Birkenbihl',
  'prod.step.prepare': 'Orte, Figuren und Plan',
  'prod.step.paint': 'Grundbilder',
  'prod.step.closeups': 'Nahaufnahmen',
  'prod.step.audio': 'Stimmen',
  'prod.step.review': 'Abnahme',
  'prod.money': 'Ausgegeben {spent} von {budget} Fr. · noch offen etwa {open} Fr.',
  'prod.budget': 'Kontingent',
  'prod.start': 'Los, Daron',
  'prod.resume': 'Weitermachen',
  'prod.stop': 'Anhalten',
  'prod.toReview': 'Zur Abnahme',
  'prod.reset': 'Neu beginnen',
  'prod.hint': 'Daron teilt das Kontingent selbst auf und fragt nicht bei jedem Schritt. Reicht es nicht, hält er an. Der Tab muss offen bleiben; nach dem Neuladen geht es mit «Weitermachen» weiter.',
  'ui.orderError': 'Das hat nicht geklappt.',
  'ui.placeholder': 'Frag Daron …',
  'ui.send': 'Senden',
  'ui.cost': 'etwa {n} Rappen pro Frage',
  'ui.open': '→ {tab} öffnen',
  'ui.failed': 'Das hat nicht geklappt: {msg}',
  'ui.voiceOn': 'Daron spricht laut (ausschalten)',
  'ui.voiceOff': 'Daron still (laut sprechen lassen)',
  'ui.guideSmall': 'Hinweis klein machen',
  'ui.guideShow': 'Hinweis zeigen',
  'tab.story': 'Geschichte',
  'tab.dialog': 'Dialog',
  'tab.cast': 'Figuren',
  'tab.pictures': 'Bilder',
  'tab.mimic': 'Mimik',
  'tab.translate': 'Übersetzung',
  'tab.audio': 'Audio',
  'tab.review': 'Abnahme',
  'tab.practice': 'Üben',
  'hint.stale': 'Davor hat sich etwas geändert. Was hier mit ↻ markiert ist, sollte neu gemacht werden.',
  'hint.error': 'Hier ist etwas schiefgelaufen. Versuch es noch einmal oder frag Daron unten rechts.',
  'hint.running': 'Ich bin gerade daran. Du kannst solange weiterarbeiten.',
  'hint.storyDone': 'Die Geschichte steht. Änderst du hier etwas, passe ich Dialog und Bilder danach an.',
  'hint.storyOpen': 'Erzähl mir deine Idee in ein paar Sätzen, oder füge ein fertiges Drehbuch ein.',
  'hint.dialogDone': 'Hier kannst du jede Zeile lesen und ändern. Ein Klick auf ▶ liest sie dir vor.',
  'hint.dialogOpen': 'Hier erscheint der Dialog, sobald die Geschichte steht.',
  'hint.cast': 'Hier stehen Figuren und Räume. Sie sind die Vorlage für alle Bilder, also lohnt es sich, sie zuerst gut zu machen.',
  'hint.picturesDone': 'Die Szenenbilder sind fertig. Gefällt dir eines nicht, schreib rechts bei der Regie, was anders sein soll.',
  'hint.picturesOpen': 'Ich zeichne pro Szene ein Grundbild aus Figuren und Raum. Vorher siehst du, was es kostet.',
  'hint.mimicDone': 'Die Nahaufnahmen sind fertig. Gefällt dir ein Gesicht nicht, verwirf es oder lass die Szene neu planen.',
  'hint.mimicOpen': 'Spricht eine Figur, zeige ich sie nah, mit einem deutlichen Gesichtsausdruck. Pro Szene siehst du vorher die Kosten.',
  'hint.translateDone': 'Die Übersetzung ist fertig. Passt ein Wort nicht, schreib es rechts bei der Regie.',
  'hint.translateOpen': 'Ich übersetze alle Zeilen in die Lernsprache und mache die Wort-für-Wort-Untertitel.',
  'hint.audioDone': 'Alle Zeilen sind gesprochen. Die Hörprobe prüft, ob jedes Wort richtig klingt.',
  'hint.audioOpen': 'Wähle für jede Figur eine Stimme. Dann lasse ich alle Zeilen sprechen.',
  'hint.review': 'Ich schaue den ganzen Film an und sage dir, was noch nicht stimmt. Du entscheidest bei jedem Punkt.',
  'hint.practice': 'Aus dem Film mache ich Übungen für deine Klasse: Wörter, Sätze und Hören.',
  'hint.bibleDone': 'Hier steht, was für alle Folgen gilt. Nach jeder fertigen Folge schlage ich unten vor, was neu dazukommt.',
  'hint.bibleOpen': 'Erzähl mir deine Idee für die Serie. Ich schreibe daraus eine erste Bibel, die du danach anpassen kannst.',
} as const

export type TeamTextKey = keyof typeof TEAM_TEXT_DE

export function isTeamLang(value: string | undefined | null): value is TeamLang {
  return Boolean(value) && (TEAM_LANGS as readonly string[]).includes(value as string)
}

/** Ein Text des Teams in dieser Sprache, mit {platzhaltern}. */
export function teamText(lang: string, key: TeamTextKey, vars?: Record<string, string>): string {
  const code = (lang || 'de').slice(0, 2)
  const table = isTeamLang(code) && code !== 'de' ? TEAM_I18N[code] : undefined
  let text: string = table?.[key] || TEAM_TEXT_DE[key]
  for (const [name, value] of Object.entries(vars ?? {})) text = text.split(`{${name}}`).join(value)
  return text
}
