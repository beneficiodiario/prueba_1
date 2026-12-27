import { getDocument, Util, type PDFDocumentProxy } from "pdfjs-dist/legacy/build/pdf.min.mjs";
import * as pdfjsWorker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs";
import type { FileRecord } from "./csv";
import { FileError } from "./file-kind";
import { MAX_PDF_PAGES, MAX_PDF_WORDS } from "./limits";
import { MissingYearError, pdfTables, type PdfWord } from "./pdf-table";

/**
 * Saca el texto de un PDF con pdf.js. Solo se carga en `reader.worker.ts`: como ya corre en su propio
 * hilo, pdf.js usa este en lugar de abrir otro, y al cortar la lectura se corta todo.
 */
(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfjsWorker;

type TextItem = { str: string; transform: number[]; width: number };

/** Las palabras de un trozo de texto. Su sitio dentro del trozo se calcula por el número de letras. */
function wordsOf({ str, transform, width }: TextItem, viewport: readonly number[]): PdfWord[] {
  const [a, b, c, d, x, y] = Util.transform(viewport as number[], transform) as number[];
  const size = Math.hypot(c, d);
  // El texto girado de los márgenes no forma parte de ninguna tabla.
  if (Math.abs(b) > Math.abs(a) || size === 0) return [];
  return Array.from(str.matchAll(/\S+/g), ({ 0: text, index }) => ({
    text,
    x1: x + (width * index) / str.length,
    x2: x + (width * (index + text.length)) / str.length,
    y,
    size,
  }));
}

/** Une los trozos de una misma palabra: pdf.js los separa al cambiar de letra o de espaciado. */
function glue(words: readonly PdfWord[]): PdfWord[] {
  const result: PdfWord[] = [];
  for (const word of words) {
    const last = result.at(-1);
    const gap = last ? word.x1 - last.x2 : Infinity;
    if (last && Math.abs(last.y - word.y) < 0.5 && Math.abs(gap) < word.size * 0.12) Object.assign(last, { text: last.text + word.text, x2: word.x2 });
    else result.push({ ...word });
  }
  return result;
}

async function readPages(pdf: PDFDocumentProxy): Promise<PdfWord[][]> {
  if (pdf.numPages > MAX_PDF_PAGES) throw new FileError("too-many-pages");
  const pages: PdfWord[][] = [];
  let count = 0;
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const { transform } = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    const words = glue(items.flatMap((item) => ("str" in item ? wordsOf(item as TextItem, transform) : [])));
    page.cleanup();
    count += words.length;
    if (count > MAX_PDF_WORDS) throw new FileError("too-heavy");
    pages.push(words);
  }
  return pages;
}

export async function readPdf(bytes: Uint8Array): Promise<FileRecord[][]> {
  const task = getDocument({ data: bytes, disableFontFace: true, useSystemFonts: false, isOffscreenCanvasSupported: false, useWasm: false, verbosity: 0 });
  try {
    const pages = await readPages(await task.promise);
    if (pages.every((words) => words.length === 0)) throw new FileError("scanned");
    return pdfTables(pages);
  } catch (error) {
    if (error instanceof MissingYearError) throw new FileError("no-year");
    if (error instanceof Error && error.name === "PasswordException") throw new FileError("protected");
    throw error;
  } finally {
    await task.destroy();
  }
}
