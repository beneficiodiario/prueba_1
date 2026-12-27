import { decodeCsv } from "./csv";
import { readCsv } from "./detect";
import { FileError, fileKind, sizeProblem, type FileKind, type FileProblem } from "./file-kind";
import { MAX_PDF_BYTES, MAX_READ_MS } from "./limits";
import type { NamedTable } from "./read-tables";

/** Lee el archivo elegido sin salir del navegador. */

export interface ReadFile {
  source: "csv" | "sheet" | "pdf";
  /** Las tablas con movimientos: casi siempre una. La primera es la que más filas tiene. */
  tables: NamedTable[];
}

export interface ReaderRequest {
  bytes: Uint8Array<ArrayBuffer>;
  kind: FileKind;
}

export type ReaderReply<T extends object = { tables: NamedTable[] }> = T | { problem: FileProblem };

/** Lanza `FileError` con el motivo si no se puede leer. */
export async function readFile(file: File): Promise<ReadFile> {
  if (file.size > MAX_PDF_BYTES) throw new FileError("too-big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = sizeProblem(bytes);
  if (problem) throw new FileError(problem);
  const kind = fileKind(bytes);
  if (kind !== "csv") {
    const worker = new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" });
    const { tables } = await runReader<{ tables: NamedTable[] }>(worker, { bytes, kind });
    return { source: kind === "pdf" ? "pdf" : "sheet", tables };
  }
  const read = readCsv(decodeCsv(bytes).text);
  if (!read) throw new FileError("no-movements");
  return { source: "csv", tables: [{ ...read, name: null }] };
}

/**
 * Excel y PDF se leen en otro hilo: la pantalla no se congela y, si el archivo está hecho para
 * atascar la lectura, se corta el hilo entero y su memoria con él. La respuesta llega por un canal
 * propio porque pdf.js, al cargarse dentro de un hilo, manda sus mensajes por el común.
 */
export function runReader<T extends object>(worker: Worker, request: ReaderRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    const { port1: answer, port2: port } = new MessageChannel();
    const fail = (problem: FileProblem) => {
      stop();
      reject(new FileError(problem));
    };
    const timer = setTimeout(() => fail("too-slow"), MAX_READ_MS);
    const stop = () => {
      clearTimeout(timer);
      answer.close();
      worker.terminate();
    };
    answer.onmessage = ({ data }: MessageEvent<ReaderReply<T>>) => {
      if ("problem" in data) return fail(data.problem);
      stop();
      resolve(data);
    };
    worker.onerror = () => fail("no-reader");
    worker.postMessage(request, [request.bytes.buffer, port]);
  });
}
