import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { OCR_ASSET_PATHS, OCR_ASSETS_VERSION } from "./ocr-config";

/** Ejecuta scripts/tesseract-assets.mjs contra carpetas temporales (no toca public/ ni src/). */
const ROOT = path.resolve(import.meta.dirname, "../../..");
const SCRIPT = path.join(ROOT, "scripts", "tesseract-assets.mjs");
const tmp = mkdtempSync(path.join(os.tmpdir(), "caudal tesseract "));
const out = path.join(tmp, "public dir", "tesseract");
const moduleFile = path.join(tmp, "gen", "ocr-assets.generated.ts");

const run = () =>
  execFileSync(process.execPath, [SCRIPT], {
    env: { ...process.env, TESSERACT_ASSETS_OUT: out, TESSERACT_ASSETS_MODULE: moduleFile },
    encoding: "utf8",
  });

afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("scripts/tesseract-assets.mjs", () => {
  it("copia a una carpeta versionada, borra versiones antiguas y es idempotente", () => {
    // Restos de una instalación anterior: formato sin versión y otra versión.
    mkdirSync(path.join(out, "v-000000000000", "lang"), { recursive: true });
    writeFileSync(path.join(out, "v-000000000000", "lang", "spa.traineddata.gz"), "viejo");
    writeFileSync(path.join(out, "worker.min.js"), "viejo");

    const first = run();
    const generated = readFileSync(moduleFile, "utf8");
    const version = /OCR_ASSETS_VERSION = "(v-[0-9a-f]{12})"/.exec(generated)?.[1];
    expect(version).toBeDefined();
    // Determinista: la misma que usa la app con los paquetes instalados.
    expect(version).toBe(OCR_ASSETS_VERSION);
    expect(readdirSync(out)).toEqual([version]);
    for (const f of ["worker.min.js", "core/tesseract-core-simd-lstm.wasm.js", "lang/spa.traineddata.gz", "lang/eng.traineddata.gz"]) {
      expect(existsSync(path.join(out, version as string, f))).toBe(true);
    }
    expect(first).toContain("6 copiados");

    const second = run();
    expect(second).toContain("0 copiados");
    expect(readFileSync(moduleFile, "utf8")).toBe(generated);
  }, 60_000);

  it("las rutas del cliente apuntan a la carpeta versionada", () => {
    expect(OCR_ASSET_PATHS.worker).toBe(`/tesseract/${OCR_ASSETS_VERSION}/worker.min.js`);
    expect(OCR_ASSET_PATHS.lang).toBe(`/tesseract/${OCR_ASSETS_VERSION}/lang`);
    expect(OCR_ASSETS_VERSION).toMatch(/^v-[0-9a-f]{12}$/);
  });
});
