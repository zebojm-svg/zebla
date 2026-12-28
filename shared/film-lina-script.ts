import { PRICE_RAPPEN } from './price-table.js'

/** Lina schreibt ein ganzes Drehbuch: ein langer Auftrag an das starke Text-Modell. */
export const LINA_SCRIPT_RAPPEN = PRICE_RAPPEN.textPro * 2

/** Sara prüft das Drehbuch gegen Bibel und fertige Folgen (ein Pro-Aufruf). */
export const SARA_SCRIPT_RAPPEN = PRICE_RAPPEN.textPro

/** Ein Punkt aus Saras Prüfung. */
export type SaraPoint = { stelle: string; problem: string; vorschlag: string }
