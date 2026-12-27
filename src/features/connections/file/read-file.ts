import { decodeCsv, parseCsv, SEPARATORS, takeSeparatorHint } from "@/features/transactions/import/csv";
import { FileError, fileKind, sizeProblem } from "@/features/transactions/import/file-kind";
import { MAX_FILE_BYTES } from "@/features/transactions/import/limits";
import { runReader } from "@/features/transactions/import/read-file";
import { parseFlex } from "../flex";
import { mergeReading } from "../model";
import { readBroker } from "./index";
import type { BrokerFile } from "./table";

/** Lee el archivo de un bróker sin salir del navegador: al servidor solo van las operaciones que se han entendido. */

export function readBrokerText(text: string): BrokerFile | null {
  if (/^\s*</.test(text)) {
    const reading = parseFlex(text);
    return reading && { broker: "ibkr", source: "ibkr", reading: { ...reading, holdings: null } };
  }
  const hint = takeSeparatorHint(text);
  for (const separator of hint.separator ? [hint.separator] : SEPARATORS) {
    const file = readBroker(parseCsv(hint.text, separator));
    if (file) return file;
  }
  return null;
}

/** Lanza `FileError` con el motivo si no se puede leer. */
export async function readBrokerFile(file: File): Promise<BrokerFile> {
  if (file.size > MAX_FILE_BYTES) throw new FileError("too-big");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const problem = sizeProblem(bytes);
  if (problem) throw new FileError(problem);
  const kind = fileKind(bytes);
  if (kind === "pdf") throw new FileError("no-movements");
  if (kind === "csv" || kind === "markup") {
    const read = readBrokerText(decodeCsv(bytes).text);
    if (read) return read;
    if (kind === "csv") throw new FileError("no-movements");
  }
  return runReader<BrokerFile>(new Worker(new URL("./reader.worker.ts", import.meta.url), { type: "module" }), { bytes, kind });
}

/** Varios archivos del mismo bróker, como uno: por años, o las operaciones y los dividendos aparte. */
export function joinFiles(files: readonly BrokerFile[]): BrokerFile | null {
  const [first, ...rest] = files;
  if (!first || rest.some((f) => f.source !== first.source)) return null;
  const parts = new Set(files.map((f) => f.part));
  return { ...first, reading: files.map((f) => f.reading).reduce(mergeReading), part: parts.size === 1 ? first.part : undefined };
}
