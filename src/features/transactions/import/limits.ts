/** Movimientos por importación: cabe en una petición y en una sola operación atómica de Redis. */
export const MAX_IMPORT_ROWS = 2_000;
/** Filas que se leen de un archivo. Sobra: el tope por persona es de 5.000 movimientos. */
export const MAX_FILE_ROWS = 10_000;
/** Columnas que se miran de un archivo. */
export const MAX_COLUMNS = 60;
