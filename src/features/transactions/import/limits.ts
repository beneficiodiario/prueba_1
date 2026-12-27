/** Movimientos por importación: cabe en una petición y en una sola operación atómica de Redis. */
export const MAX_IMPORT_ROWS = 2_000;
/** Filas que se leen de un archivo. Sobra: el tope por persona es de 5.000 movimientos. */
export const MAX_FILE_ROWS = 10_000;
/** Columnas que se miran de un archivo. */
export const MAX_COLUMNS = 60;

const MB = 1024 * 1024;
/** Un extracto de varios años ronda 1 MB: por encima no es una descarga del banco. */
export const MAX_FILE_BYTES = 5 * MB;
/** Un PDF lleva además logotipos y tipos de letra. */
export const MAX_PDF_BYTES = 15 * MB;
/** Lo que puede ocupar un Excel una vez descomprimido. 10.000 filas rondan 10 MB. */
export const MAX_UNZIPPED_BYTES = 60 * MB;
/** Un Excel de un banco tiene una decena de ficheros dentro. */
export const MAX_ZIP_ENTRIES = 1_000;
export const MAX_SHEETS = 40;
/** El extracto de un año de una cuenta con mucho movimiento no llega a la mitad. */
export const MAX_PDF_PAGES = 100;
/** Trozos de texto de un PDF: 100 páginas llenas rondan 100.000. */
export const MAX_PDF_WORDS = 300_000;
/** Pasado este tiempo se deja de leer el archivo. Incluye descargar el lector la primera vez. */
export const MAX_READ_MS = 60_000;
