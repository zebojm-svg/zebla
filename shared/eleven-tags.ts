/**
 * Regie einer Zeile («flüstert verlegen», «lachend») → Zeichen für ElevenLabs v3 wie [whispers].
 * v3 liest die Zeichen als Spielanweisung, spricht sie nicht aus. Nur bekannte Wörter, höchstens zwei.
 * Das ältere Modell (multilingual_v2) würde sie vorlesen — darum nur für eleven_v3.
 */
const TAGS: [RegExp, string][] = [
  [/flüster|fluester|wispert|tuschel|gebet|murmel/i, 'whispers'],
  [/schreit|schrei |brüll|bruell|kreisch/i, 'shouts'],
  [/seufz/i, 'sighs'],
  [/lach|kicher|grinsend/i, 'laughs'],
  [/räusper|raeusper/i, 'clears throat'],
  [/sarkast|ironisch|spöttisch|spoettisch/i, 'sarcastic'],
  [/lustlos|gelangweilt|halbherzig/i, 'unenthusiastic'],
  [/verlegen|peinlich|beschämt|beschaemt/i, 'embarrassed'],
  [/begeistert|aufgeregt|energisch|euphorisch|freut sich/i, 'excited'],
  [/neugierig/i, 'curious'],
  [/zöger|zoeger|stockend|unsicher|vorsichtig/i, 'hesitant'],
  [/weint|schluchz/i, 'crying'],
  [/traurig|bedrückt|bedrueckt/i, 'sad'],
  [/wütend|wuetend|ärgerlich|aergerlich|gereizt|genervt/i, 'annoyed'],
  [/stolz/i, 'proudly'],
  [/erleichtert/i, 'relieved'],
  [/erstaunt|überrascht|ueberrascht|staunend/i, 'surprised'],
  [/nervös|nervoes|ängstlich|aengstlich/i, 'nervous'],
  [/fröhlich|froehlich|freudig|glücklich|gluecklich/i, 'happily'],
  [/hoffnungsvoll/i, 'hopeful'],
  [/geheimnisvoll/i, 'mysteriously'],
  [/belehrend|dozierend/i, 'lecturing'],
  [/werblich|werbesprecher|werbestimme/i, 'announcer voice'],
]

export function elevenAudioTags(direction?: string): string {
  // «mässig begeistert» ist lustlos, nicht begeistert.
  const cue = (direction || '').replace(/m(ä|ae|a)(ß|ss)ig begeistert/gi, 'lustlos')
  const tags: string[] = []
  for (const [re, tag] of TAGS) {
    if (tags.length >= 2) break
    if (re.test(cue) && !tags.includes(tag)) tags.push(tag)
  }
  return tags.map((t) => `[${t}]`).join('')
}

/** Gedanken: [softly] oder [whispers], nicht die normale Regie. */
export function elevenThoughtTags(direction?: string): string {
  if (/flüster|fluester|wispert|tuschel/i.test(direction || '')) return '[whispers]'
  return '[softly]'
}

export function elevenLineTags(direction?: string, thought?: boolean): string {
  if (thought) return elevenThoughtTags(direction)
  return elevenAudioTags(direction)
}
