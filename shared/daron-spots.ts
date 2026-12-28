/**
 * Stellen auf der Seite, auf die Daron zeigen kann. Die Knöpfe tragen data-daron="<Schlüssel>".
 * Die Beschreibung bekommt auch Daron im Chat, damit er nur Stellen nennt, die es gibt.
 */
export const DARON_SPOTS = {
  'lina-drehbuch': 'Tab Geschichte einer neuen Folge: Knopf «Lina schreibt das Drehbuch» (aus der Serienbibel)',
  'sara-pruefen': 'Tab Geschichte: Knopf «Sara prüft» (Drehbuch im Feld gegen die Bibel prüfen)',
  'regie-feld': 'Feld «Was stimmt nicht?» der Regie beim gezeigten Bild (Dialog, Übersetzung, Bilder, Mimik, Audio)',
  'naechster-schritt': 'oben der Hinweis «Als Nächstes …» mit dem nächsten Schritt',
  'bilder-passen': 'Knopf «Bilder passen noch», wenn Zebla Bilder nach einer Textänderung für veraltet hält',
  'versionen': 'Knopf «Versionen» neben dem Titel: Stand sichern und zurückholen',
  'nahaufnahmen-alle': 'Tab Mimik: Knopf «Nahaufnahmen für alle Szenen»',
  'tab-story': 'Seitenmenü: Geschichte',
  'tab-dialog': 'Seitenmenü: Dialog',
  'tab-cast': 'Seitenmenü: Figuren & Räume',
  'tab-pictures': 'Seitenmenü: Bilder',
  'tab-mimic': 'Seitenmenü: Mimik',
  'tab-translate': 'Seitenmenü: Übersetzung',
  'tab-audio': 'Seitenmenü: Audio',
  'tab-review': 'Seitenmenü: Abnahme',
  'tab-practice': 'Seitenmenü: Üben',
  'abspielen': 'Seitenmenü: Abspielen',
} as const

export type DaronSpot = keyof typeof DARON_SPOTS

export function isDaronSpot(value: unknown): value is DaronSpot {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(DARON_SPOTS, value)
}
