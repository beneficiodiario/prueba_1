import { MAX_FILE_BYTES, MAX_PDF_BYTES } from "./limits";

/** Reconoce qué es un archivo por sus primeros bytes, aunque el nombre diga otra cosa. Módulo puro. */

export type FileKind = "csv" | "zip" | "ole" | "markup" | "pdf";

/** Por qué no se puede leer un archivo. Cada motivo tiene su mensaje en `import-view.tsx`. */
export type FileProblem =
  | "empty"
  | "too-big"
  /** Al descomprimirlo ocupa demasiado. */
  | "too-heavy"
  | "too-many-pages"
  | "too-slow"
  | "protected"
  | "damaged"
  /** PDF sin texto: una foto o un escaneo. */
  | "scanned"
  /** PDF con fechas sin año que no dice de qué periodo es. */
  | "no-year"
  | "no-movements"
  /** No se ha podido descargar la parte de la app que lee Excel y PDF. */
  | "no-reader";

/** Error con un motivo que se puede explicar. Cualquier otro que lance un lector es un archivo dañado. */
export class FileError extends Error {
  constructor(readonly problem: FileProblem) {
    super(problem);
    this.name = "FileError";
  }
}

const startsWith = (bytes: Uint8Array, signature: readonly number[]) => signature.every((byte, i) => bytes[i] === byte);

/** Texto de los primeros bytes, sin BOM ni los ceros de UTF-16: basta para reconocer una etiqueta. */
const headText = (bytes: Uint8Array) =>
  new TextDecoder("windows-1252")
    .decode(bytes.subarray(0, 1024))
    .replaceAll("\0", "")
    .replace(/^(ï»¿|ÿþ|þÿ)/, "");

export function fileKind(bytes: Uint8Array): FileKind {
  // ZIP: .xlsx y .ods. El contenedor antiguo de Office: .xls y también un .xlsx con contraseña.
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04])) return "zip";
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return "ole";
  const head = headText(bytes);
  if (head.includes("%PDF-")) return "pdf";
  // Algunos bancos descargan una tabla HTML o XML con extensión .xls.
  return /^\s*<[a-z!?]/i.test(head) ? "markup" : "csv";
}

/** Lo que se sabe sin abrirlo: vacío o demasiado grande. */
export function sizeProblem(bytes: Uint8Array): FileProblem | null {
  if (bytes.length === 0) return "empty";
  return bytes.length > (fileKind(bytes) === "pdf" ? MAX_PDF_BYTES : MAX_FILE_BYTES) ? "too-big" : null;
}
