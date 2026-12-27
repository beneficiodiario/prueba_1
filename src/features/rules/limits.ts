/**
 * Topes técnicos (no dependen del plan): cada movimiento lleva los ids de sus etiquetas y cada
 * pantalla de movimientos lee todas las etiquetas y reglas de la persona.
 */
export const MAX_TAGS = 200;
export const MAX_RULES = 200;
export const MAX_TAGS_PER_TRANSACTION = 10;
export const MAX_CONDITIONS = 10;
/** Movimientos que se pueden etiquetar de una vez (los que como mucho enseña la lista). */
export const MAX_BULK_TRANSACTIONS = 1_000;
