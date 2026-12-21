/** Client-Wartezeit für normale API-Aufrufe. */
export const DEFAULT_API_TIMEOUT_MS = 55_000

/**
 * Lange Film-Planung (Dialog aus Prompt, Storyboard-JSON).
 * Vercel maxDuration ist 180 s — etwas darunter bleiben, damit die Antwort noch ankommt.
 */
export const FILM_PLAN_TIMEOUT_MS = 118_000

/**
 * Ein einzelnes Bild. Die Funktion darf 180 s laufen; die Seite wartet etwas länger,
 * damit sie nie aufgibt, während der Server noch malt und danach speichert (sonst überschreibt er spätere Änderungen).
 */
export const IMAGE_CLIENT_TIMEOUT_MS = 188_000

/** Vorbereitung, Plan, Regie schaut an: nach 120 s Abbruch, damit «Anhalten» und Fehler nicht ewig warten. */
export const FILM_STEP_CLIENT_TIMEOUT_MS = 120_000

/** Übersetzen / Birkenbihl: ein längerer Text, eine KI-Antwort. */
export const TEXT_AI_TIMEOUT_MS = FILM_PLAN_TIMEOUT_MS

const FILM_STEP_PATHS = new Set([
  '/film-storyboard-prepare',
  '/film-storyboard-plan',
  '/film-storyboard-judge',
  '/film-scene-review',
])

const IMAGE_GEN_PATHS = new Set([
  '/image',
  '/image-all',
  '/image-lines',
  '/visual-test',
  '/story-generate-scene',
  '/story-generate-character',
  '/story-generate-environment',
  '/film-storyboard-sketch',
  '/film-storyboard-still',
  '/film-stage-beautify',
  '/film-stage-scene-beautify',
  '/film-stage-shoulder',
  '/film-stage-mimic',
  '/film-stage-living',
  '/film-stage-view',
  '/film-drehbuch-write',
  '/film-stage-room',
  '/film-stage-figure',
  '/film-stage-figure-pose',
  '/film-konfig-paint',
  '/film-konfig-review',
])

const KONFIG_CHAT_PATHS = new Set(['/film-konfig-chat'])

export function apiPathOnly(path: string): string {
  const q = path.indexOf('?')
  return q >= 0 ? path.slice(0, q) : path
}

export function isImageGenPath(path: string): boolean {
  return IMAGE_GEN_PATHS.has(apiPathOnly(path))
}

const TEXT_AI_PATHS = new Set([
  '/film-stage-views-plan',
  '/film-drehbuch-fix',
  '/translate',
  '/birkenbihl',
  '/fill-source',
  '/word-phonetic',
  '/split',
  '/film-stage-poses',
  '/film-stage-looks',
  '/film-stage-places-suggest',
  '/film-stage-scene-people',
  '/film-stage-shot',
  '/film-regie',
  '/film-regie-vision',
])

export function isTextAiPath(path: string): boolean {
  return TEXT_AI_PATHS.has(apiPathOnly(path))
}

const BOARD_PLAN_PATHS = new Set(['/film-storyboard', '/film-storyboard-reset'])

export function isBoardPlanPath(path: string): boolean {
  return BOARD_PLAN_PATHS.has(apiPathOnly(path))
}

const STILL_EDIT_PLAN_PATHS = new Set(['/film-storyboard-still-plan'])

export function isStillEditPlanPath(path: string): boolean {
  return STILL_EDIT_PLAN_PATHS.has(apiPathOnly(path))
}

export function isFilmStepPath(path: string): boolean {
  return FILM_STEP_PATHS.has(apiPathOnly(path))
}

export function isKonfigChatPath(path: string): boolean {
  return KONFIG_CHAT_PATHS.has(apiPathOnly(path))
}

export function clientTimeoutMessage(path: string, reason: 'abort' | 'server'): string {
  if (isKonfigChatPath(path)) {
    return reason === 'server'
      ? 'Die Regie hat auf dem Server zu lange gebraucht. Kurz warten und noch einmal schreiben.'
      : 'Die Regie braucht bis zu zwei Minuten. Noch einmal versuchen.'
  }
  if (isFilmStepPath(path)) {
    return reason === 'server'
      ? 'Der Schritt hat auf dem Server zu lange gedauert (mehr als zwei Minuten). Bitte «Anhalten» oder Seite neu laden — fertige Bilder bleiben. Noch einmal «Szene weiter erzeugen».'
      : 'Der Schritt hat länger als zwei Minuten gedauert. Bitte «Anhalten» oder warten bis der laufende Schritt fertig ist — dann «Szene weiter erzeugen».'
  }
  if (isStillEditPlanPath(path)) {
    return 'Die Drehbuch-KI hat den Packzettel nicht geliefert (Zeitlimit). Bitte noch einmal «Bild ändern».'
  }
  if (apiPathOnly(path) === '/image-all') {
    return reason === 'server'
      ? 'Server-Zeitlimit. Bitte die Bilder einzeln erzeugen.'
      : 'Zeitlimit. Bitte die Bilder einzeln erzeugen.'
  }
  if (isImageGenPath(path)) {
    return reason === 'server'
      ? 'Das Bild hat auf dem Server zu lange gebraucht. Bitte noch einmal versuchen.'
      : 'Das Bild hat zu lange gebraucht. Bitte noch einmal versuchen.'
  }
  if (isBoardPlanPath(path)) {
    return reason === 'server'
      ? 'Server-Zeitlimit. Bitte noch einmal «Bilder planen» — der Plan ohne extra KI sollte sofort da sein.'
      : 'Zeitlimit. Bitte noch einmal «Bilder planen» — der Plan ohne extra KI sollte sofort da sein.'
  }
  if (isTextAiPath(path)) {
    const translate = apiPathOnly(path) === '/translate'
    if (translate) {
      return reason === 'server'
        ? 'Die Zielsprache hat auf dem Server zu lange gedauert. Die fertigen Zeilen bleiben. Noch einmal «Zielsprache machen» — es macht nur die fehlenden Zeilen.'
        : 'Zeitlimit. Die fertigen Zeilen bleiben. Noch einmal «Zielsprache machen» — es macht nur die fehlenden Zeilen.'
    }
    return reason === 'server'
      ? 'Die Übersetzung hat auf dem Server zu lange gedauert. Bitte noch einmal versuchen (kann bis zu zwei Minuten brauchen).'
      : 'Zeitlimit. Bitte noch einmal auf «Deutsch unter die Zeilen» klicken — wir warten bis zu zwei Minuten.'
  }
  return reason === 'server'
    ? 'Server-Zeitlimit überschritten. Bitte noch einmal versuchen.'
    : 'Zeitlimit überschritten. Bitte noch einmal versuchen.'
}
