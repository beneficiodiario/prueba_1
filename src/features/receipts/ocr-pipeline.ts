import type { ImageLike, Worker, WorkerParams } from "tesseract.js";
import { OCR_PASSES, ocrParams, type OcrPass } from "./ocr-config";
import { mergeAnalyses, needsAnotherPass } from "./ocr-merge";
import { analyzeReceiptText, type ReceiptAnalysis } from "./parser";
import { normalizeContrast, sauvolaBinarize, despeckle } from "./preprocess";

/**
 * Reconocimiento + análisis de un ticket a partir de sus píxeles en gris.
 * Lo comparten el navegador (worker de tesseract.js en un Web Worker) y el test
 * end-to-end de Node: mismas pasadas, mismo pre-procesado, mismo analizador.
 *
 * Estrategia: una pasada principal y, SOLO si falta algún dato clave, pasadas de
 * rescate con otra preparación/segmentación cuyos campos se combinan con los ya leídos.
 */

export type OcrWorker = Pick<Worker, "setParameters" | "recognize">;

/** Convierte píxeles en gris (0–255) en algo que Tesseract acepte (PNG, canvas…). */
export type GrayEncoder = (pixels: Uint8Array, width: number, height: number) => Promise<ImageLike>;

export interface OcrOutcome {
  /** Texto de las pasadas usadas (separadas por una línea en blanco). */
  text: string;
  analysis: ReceiptAnalysis;
  /** Confianza media de Tesseract (0–100) en la primera pasada. */
  ocrConfidence: number;
  /** Número de pasadas ejecutadas (1 = bastó la principal). */
  passes: number;
}

const asParams = (p: Record<string, string>) => p as unknown as Partial<WorkerParams>;

export async function recognizeReceipt(
  worker: OcrWorker,
  gray: Uint8Array,
  width: number,
  height: number,
  encode: GrayEncoder,
  opts: { today?: string; onPass?: (pass: number, total: number) => void; passes?: readonly OcrPass[] } = {},
): Promise<OcrOutcome> {
  const passes = opts.passes ?? OCR_PASSES;
  // El contraste normalizado es común a todas las pasadas; cada umbral se calcula una sola vez.
  const normalized = normalizeContrast(gray);
  const prepared = new Map<string, Uint8Array>();
  const imageFor = (pass: OcrPass): Uint8Array => {
    if (pass.image === "gray") return normalized;
    const key = `k${pass.k ?? 0.2}`;
    let px = prepared.get(key);
    if (!px) {
      px = despeckle(sauvolaBinarize(normalized, width, height, { k: pass.k ?? 0.2 }), width, height);
      prepared.set(key, px);
    }
    return px;
  };

  const analyses: ReceiptAnalysis[] = [];
  const texts: string[] = [];
  let ocrConfidence = 0;
  let merged: ReceiptAnalysis | null = null;
  for (let i = 0; i < passes.length; i++) {
    const pass = passes[i];
    opts.onPass?.(i + 1, passes.length);
    await worker.setParameters(asParams(ocrParams(pass)));
    const { data } = await worker.recognize(await encode(imageFor(pass), width, height));
    if (i === 0) ocrConfidence = data.confidence;
    analyses.push(analyzeReceiptText(data.text, { today: opts.today }));
    if (!texts.includes(data.text)) texts.push(data.text);
    merged = mergeAnalyses(analyses);
    if (!needsAnotherPass(merged)) break;
  }
  return {
    text: texts.join("\n\n"),
    analysis: merged ?? analyzeReceiptText("", { today: opts.today }),
    ocrConfidence,
    passes: analyses.length,
  };
}
