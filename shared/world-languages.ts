/**
 * Länder und ihre Sprachen für die Weltkugel. Gerundete Richtwerte (Anteil der Bevölkerung mit
 * dieser Erstsprache bzw. Hauptsprache im Alltag); keine amtliche Statistik.
 * Schlüssel: ISO-3166-Zahlencode, so wie ihn die Weltkarte (world-atlas) liefert.
 */
export type CountryLanguages = {
  /** ISO-3166 Alpha-2, für Flagge und Ländername. */
  a2: string
  /** Bevölkerung in Millionen. */
  pop: number
  /** Sprachcode und Anteil in Prozent, häufigste zuerst. */
  langs: Array<[string, number]>
}

export const WORLD_COUNTRIES: Record<string, CountryLanguages> = {
  '756': { a2: 'CH', pop: 8.9, langs: [['de', 62], ['fr', 23], ['it', 8], ['rm', 0.5]] },
  '276': { a2: 'DE', pop: 84, langs: [['de', 95], ['tr', 3]] },
  '040': { a2: 'AT', pop: 9.1, langs: [['de', 89], ['tr', 2]] },
  '250': { a2: 'FR', pop: 68, langs: [['fr', 95], ['ar', 4]] },
  '056': { a2: 'BE', pop: 11.8, langs: [['nl', 55], ['fr', 39], ['de', 1]] },
  '442': { a2: 'LU', pop: 0.66, langs: [['lb', 70], ['fr', 15], ['de', 10]] },
  '528': { a2: 'NL', pop: 17.9, langs: [['nl', 95]] },
  '826': { a2: 'GB', pop: 68, langs: [['en', 95]] },
  '372': { a2: 'IE', pop: 5.2, langs: [['en', 95], ['ga', 2]] },
  '840': { a2: 'US', pop: 335, langs: [['en', 78], ['es', 13], ['zh', 1]] },
  '124': { a2: 'CA', pop: 40, langs: [['en', 56], ['fr', 21]] },
  '484': { a2: 'MX', pop: 129, langs: [['es', 94]] },
  '320': { a2: 'GT', pop: 18, langs: [['es', 70]] },
  '192': { a2: 'CU', pop: 11, langs: [['es', 99]] },
  '170': { a2: 'CO', pop: 52, langs: [['es', 99]] },
  '862': { a2: 'VE', pop: 28, langs: [['es', 97]] },
  '604': { a2: 'PE', pop: 34, langs: [['es', 83], ['qu', 13]] },
  '218': { a2: 'EC', pop: 18, langs: [['es', 93]] },
  '068': { a2: 'BO', pop: 12, langs: [['es', 60], ['qu', 21]] },
  '152': { a2: 'CL', pop: 19.6, langs: [['es', 99]] },
  '032': { a2: 'AR', pop: 46, langs: [['es', 97]] },
  '858': { a2: 'UY', pop: 3.4, langs: [['es', 98]] },
  '600': { a2: 'PY', pop: 6.9, langs: [['gn', 50], ['es', 45]] },
  '076': { a2: 'BR', pop: 216, langs: [['pt', 98]] },
  '620': { a2: 'PT', pop: 10.4, langs: [['pt', 98]] },
  '724': { a2: 'ES', pop: 48, langs: [['es', 74], ['ca', 17], ['gl', 5], ['eu', 2]] },
  '380': { a2: 'IT', pop: 59, langs: [['it', 93], ['de', 0.5]] },
  '300': { a2: 'GR', pop: 10.4, langs: [['el', 99]] },
  '616': { a2: 'PL', pop: 37, langs: [['pl', 98]] },
  '203': { a2: 'CZ', pop: 10.9, langs: [['cs', 95]] },
  '703': { a2: 'SK', pop: 5.4, langs: [['sk', 79], ['hu', 9]] },
  '348': { a2: 'HU', pop: 9.6, langs: [['hu', 98]] },
  '642': { a2: 'RO', pop: 19, langs: [['ro', 91], ['hu', 6]] },
  '100': { a2: 'BG', pop: 6.4, langs: [['bg', 85], ['tr', 9]] },
  '688': { a2: 'RS', pop: 6.7, langs: [['sr', 88], ['hu', 3]] },
  '191': { a2: 'HR', pop: 3.9, langs: [['hr', 95]] },
  '705': { a2: 'SI', pop: 2.1, langs: [['sl', 91]] },
  '070': { a2: 'BA', pop: 3.2, langs: [['bs', 52], ['sr', 31], ['hr', 15]] },
  '008': { a2: 'AL', pop: 2.8, langs: [['sq', 98]] },
  '807': { a2: 'MK', pop: 1.8, langs: [['mk', 66], ['sq', 25]] },
  '804': { a2: 'UA', pop: 37, langs: [['uk', 68], ['ru', 30]] },
  '112': { a2: 'BY', pop: 9.2, langs: [['ru', 70], ['be', 23]] },
  '643': { a2: 'RU', pop: 144, langs: [['ru', 86], ['tt', 3]] },
  '498': { a2: 'MD', pop: 2.5, langs: [['ro', 80], ['ru', 10]] },
  '440': { a2: 'LT', pop: 2.8, langs: [['lt', 86], ['ru', 7]] },
  '428': { a2: 'LV', pop: 1.9, langs: [['lv', 62], ['ru', 34]] },
  '233': { a2: 'EE', pop: 1.3, langs: [['et', 70], ['ru', 28]] },
  '246': { a2: 'FI', pop: 5.6, langs: [['fi', 86], ['sv', 5]] },
  '752': { a2: 'SE', pop: 10.5, langs: [['sv', 87], ['ar', 2], ['fi', 2]] },
  '578': { a2: 'NO', pop: 5.5, langs: [['no', 93]] },
  '208': { a2: 'DK', pop: 5.9, langs: [['da', 95]] },
  '352': { a2: 'IS', pop: 0.38, langs: [['is', 93]] },
  '792': { a2: 'TR', pop: 85, langs: [['tr', 85], ['ku', 12]] },
  '760': { a2: 'SY', pop: 23, langs: [['ar', 90], ['ku', 9]] },
  '368': { a2: 'IQ', pop: 45, langs: [['ar', 75], ['ku', 20]] },
  '364': { a2: 'IR', pop: 89, langs: [['fa', 60], ['az', 15], ['ku', 9]] },
  '004': { a2: 'AF', pop: 41, langs: [['fa-AF', 50], ['ps', 45]] },
  '586': { a2: 'PK', pop: 240, langs: [['pa', 39], ['ps', 18], ['sd', 15], ['ur', 8]] },
  '356': { a2: 'IN', pop: 1430, langs: [['hi', 44], ['bn', 8], ['mr', 7], ['te', 7], ['ta', 6], ['ur', 4]] },
  '050': { a2: 'BD', pop: 173, langs: [['bn', 98]] },
  '524': { a2: 'NP', pop: 30, langs: [['ne', 45]] },
  '144': { a2: 'LK', pop: 22, langs: [['si', 74], ['ta', 18]] },
  '156': { a2: 'CN', pop: 1410, langs: [['zh', 92], ['ug', 1]] },
  '158': { a2: 'TW', pop: 23, langs: [['zh', 95]] },
  '392': { a2: 'JP', pop: 124, langs: [['ja', 99]] },
  '410': { a2: 'KR', pop: 51.7, langs: [['ko', 99]] },
  '408': { a2: 'KP', pop: 26, langs: [['ko', 99]] },
  '496': { a2: 'MN', pop: 3.4, langs: [['mn', 90]] },
  '704': { a2: 'VN', pop: 99, langs: [['vi', 86]] },
  '764': { a2: 'TH', pop: 71, langs: [['th', 90]] },
  '116': { a2: 'KH', pop: 17, langs: [['km', 95]] },
  '418': { a2: 'LA', pop: 7.6, langs: [['lo', 85]] },
  '104': { a2: 'MM', pop: 54, langs: [['my', 68]] },
  '458': { a2: 'MY', pop: 34, langs: [['ms', 50], ['zh', 23], ['ta', 7]] },
  '360': { a2: 'ID', pop: 278, langs: [['jv', 30], ['id', 20], ['su', 15]] },
  '608': { a2: 'PH', pop: 117, langs: [['fil', 28], ['ceb', 20]] },
  '036': { a2: 'AU', pop: 26.6, langs: [['en', 73], ['zh', 3]] },
  '554': { a2: 'NZ', pop: 5.2, langs: [['en', 95], ['mi', 4]] },
  '682': { a2: 'SA', pop: 36, langs: [['ar', 95]] },
  '887': { a2: 'YE', pop: 34, langs: [['ar', 99]] },
  '512': { a2: 'OM', pop: 4.6, langs: [['ar', 80]] },
  '784': { a2: 'AE', pop: 9.4, langs: [['ar', 30], ['hi', 10], ['ur', 9]] },
  '400': { a2: 'JO', pop: 11, langs: [['ar', 97]] },
  '376': { a2: 'IL', pop: 9.8, langs: [['he', 50], ['ar', 20], ['ru', 12]] },
  '422': { a2: 'LB', pop: 5.5, langs: [['ar', 95]] },
  '818': { a2: 'EG', pop: 112, langs: [['ar', 99]] },
  '434': { a2: 'LY', pop: 6.9, langs: [['ar', 96]] },
  '788': { a2: 'TN', pop: 12, langs: [['ar', 98]] },
  '012': { a2: 'DZ', pop: 45, langs: [['ar', 72], ['ber', 27]] },
  '504': { a2: 'MA', pop: 37, langs: [['ar', 65], ['ber', 35]] },
  '729': { a2: 'SD', pop: 48, langs: [['ar', 70]] },
  '232': { a2: 'ER', pop: 3.7, langs: [['ti', 55], ['tig', 30]] },
  '231': { a2: 'ET', pop: 126, langs: [['om', 34], ['am', 29], ['so', 6], ['ti', 6]] },
  '706': { a2: 'SO', pop: 18, langs: [['so', 92]] },
  '262': { a2: 'DJ', pop: 1.1, langs: [['so', 60], ['aa', 35]] },
  '404': { a2: 'KE', pop: 55, langs: [['sw', 15], ['so', 6]] },
  '834': { a2: 'TZ', pop: 67, langs: [['sw', 15]] },
  '800': { a2: 'UG', pop: 48, langs: [['lg', 16]] },
  '566': { a2: 'NG', pop: 224, langs: [['ha', 30], ['yo', 21], ['ig', 18]] },
  '288': { a2: 'GH', pop: 34, langs: [['ak', 47], ['ee', 13]] },
  '384': { a2: 'CI', pop: 29, langs: [['fr', 30]] },
  '686': { a2: 'SN', pop: 18, langs: [['wo', 40], ['fr', 2]] },
  '120': { a2: 'CM', pop: 28, langs: [['fr', 30], ['en', 20]] },
  '180': { a2: 'CD', pop: 102, langs: [['ln', 30], ['sw', 20], ['fr', 10]] },
  '710': { a2: 'ZA', pop: 62, langs: [['zu', 24], ['xh', 16], ['af', 12], ['en', 9]] },
  '024': { a2: 'AO', pop: 36, langs: [['pt', 71]] },
  '508': { a2: 'MZ', pop: 33, langs: [['pt', 17]] },
  '450': { a2: 'MG', pop: 30, langs: [['mg', 98]] },
  '716': { a2: 'ZW', pop: 16, langs: [['sn', 70], ['nd', 20]] },
  '646': { a2: 'RW', pop: 14, langs: [['rw', 98]] },
}

/** Menschen weltweit, die die Sprache sprechen (Erst- und Zweitsprache, Millionen, gerundet). */
export const WORLD_SPEAKERS: Record<string, number> = {
  en: 1500, zh: 1180, hi: 610, es: 560, ar: 380, fr: 310, bn: 285, pt: 265, ru: 255, ur: 245, id: 250,
  de: 135, ja: 125, pa: 150, mr: 99, te: 96, tr: 90, ta: 87, vi: 86, ko: 82, fa: 80, sw: 80, it: 68,
  th: 61, ha: 94, jv: 68, am: 60, yo: 47, my: 43, pl: 40, uk: 39, ro: 26, nl: 25, ps: 50, ku: 26,
  az: 24, ig: 31, om: 45, so: 22, 'fa-AF': 25, el: 13, hu: 13, cs: 11, sv: 13, he: 10, da: 6, no: 5.3,
  fi: 5.8, ti: 10, fil: 83, ms: 80,
}

export type LanguagePlace = { id: string; a2: string; millions: number; share: number }

/** Wo die Sprache gesprochen wird, nach Anzahl Menschen, aus den Länderdaten oben. */
export function placesOfLanguage(lang: string): LanguagePlace[] {
  const out: LanguagePlace[] = []
  for (const [id, c] of Object.entries(WORLD_COUNTRIES)) {
    const hit = c.langs.find(([code]) => code === lang)
    if (hit) out.push({ id, a2: c.a2, millions: (c.pop * hit[1]) / 100, share: hit[1] })
  }
  return out.sort((a, b) => b.millions - a.millions)
}

export function worldSpeakers(lang: string): number {
  return WORLD_SPEAKERS[lang] ?? placesOfLanguage(lang).reduce((sum, p) => sum + p.millions, 0)
}
