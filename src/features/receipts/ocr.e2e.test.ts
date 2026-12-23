import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { createWorker, type Worker } from "tesseract.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { OCR_ASSETS_VERSION, OCR_LANGS, OCR_OEM } from "./ocr-config";
import { recognizeReceipt } from "./ocr-pipeline";
import { fitWithin, OCR_LONG_EDGE } from "./preprocess";
import { MIXED_CASES, UNIFORM_CASES, type OcrCase } from "./test-utils/receipt-cases";
import { renderMixedReceipt, renderReceipt } from "./test-utils/synth-receipt";

/**
 * OCR real de extremo a extremo en Node: genera fotos sintéticas de tickets con
 * `sharp` (desenfoque, ruido, sombra, giro, JPEG, mesa oscura, baja resolución y
 * tamaños de letra mezclados) y las pasa por EXACTAMENTE la misma cadena que el navegador:
 * pre-procesado → pasadas de Tesseract (mismos parámetros y modelos de `public/tesseract/lang`)
 * → analizador → combinación de campos. Sin red: los modelos se leen del disco.
 */

const ROOT = path.resolve(import.meta.dirname, "../../..");
const LANG_DIR = path.join(ROOT, "public", "tesseract", OCR_ASSETS_VERSION, "lang");
const TODAY = "2026-12-02";

/** Equivalente en Node de lo que hace `browser-image.ts` con un canvas. */
async function toGray(image: Buffer): Promise<{ gray: Uint8Array; width: number; height: number }> {
  const meta = await sharp(image).rotate().metadata();
  const size = fitWithin(meta.width ?? 0, meta.height ?? 0, OCR_LONG_EDGE, true);
  const { data, info } = await sharp(image)
    .rotate()
    .resize(size.width, size.height)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { gray: new Uint8Array(data.buffer, data.byteOffset, data.length), width: info.width, height: info.height };
}

const encodePng = (pixels: Uint8Array, width: number, height: number) =>
  sharp(Buffer.from(pixels), { raw: { width, height, channels: 1 } }).png().toBuffer();

describe("OCR en el dispositivo — de la foto al gasto (tesseract.js real)", () => {
  let worker: Worker;
  const results: string[] = [];

  beforeAll(async () => {
    if (!existsSync(path.join(LANG_DIR, "spa.traineddata.gz"))) {
      execFileSync(process.execPath, [path.join(ROOT, "scripts", "tesseract-assets.mjs")], { stdio: "ignore" });
    }
    worker = await createWorker([...OCR_LANGS], OCR_OEM, { langPath: LANG_DIR, cacheMethod: "none" });
  }, 120_000);

  afterAll(async () => {
    await worker?.terminate();
    console.info(`[ocr.e2e]\n${results.join("\n")}`);
  });

  const run = (c: OcrCase) =>
    it(c.name, async () => {
      const t0 = Date.now();
      const image = c.mixed ? await renderMixedReceipt(c.mixed, c.d) : await renderReceipt(c.lines ?? [], c.d);
      const { gray, width, height } = await toGray(image);
      const outcome = await recognizeReceipt(worker, gray, width, height, encodePng, { today: TODAY });
      const p = outcome.analysis.parsed;
      results.push(
        `${c.name}: total=${p.totalCents} fecha=${p.date} hora=${p.time} comercio=${p.merchant} ocr=${Math.round(outcome.ocrConfidence)}% pasadas=${outcome.passes} ${Date.now() - t0}ms`,
      );
      expect(p.totalCents).toBe(c.expect.totalCents);
      expect(p.date).toBe(c.expect.date);
      expect(p.time).toBe(c.expect.time);
      expect(p.merchant).toBe(c.expect.merchant);
      if (c.expect.taxCents !== undefined) expect(p.taxCents).toBe(c.expect.taxCents);
      if (c.expect.categoryId) expect(p.categoryId).toBe(c.expect.categoryId);
      if (c.expect.paymentMethod) expect(p.paymentMethod).toBe(c.expect.paymentMethod);
    }, 120_000);

  describe("tamaño de letra uniforme", () => UNIFORM_CASES.forEach(run));
  describe("tamaños de letra mezclados (cabecera pequeña con la fecha)", () => MIXED_CASES.forEach(run));
});
