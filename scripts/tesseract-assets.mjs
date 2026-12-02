#!/usr/bin/env node
/**
 * Copia los recursos del OCR en el dispositivo (tesseract.js) a `public/tesseract/<versión>/`
 * para servirlos desde nuestro propio origen (la CSP no permite CDN).
 *
 *   public/tesseract/<v>/worker.min.js                          ← tesseract.js/dist
 *   public/tesseract/<v>/core/tesseract-core-*-lstm.wasm.js     ← tesseract.js-core (WASM incrustado)
 *   public/tesseract/<v>/lang/{spa,eng}.traineddata.gz          ← @tesseract.js-data/* (4.0.0_best_int)
 *
 * `<v>` se deriva de las versiones instaladas de los cuatro paquetes: como `/tesseract/*` se
 * sirve con caché inmutable de un año (y el service worker lo guarda para siempre), al
 * actualizar cualquiera de ellos cambia la URL y nadie se queda con un worker, núcleo o
 * modelo antiguos (o mezclados). La versión se escribe también en
 * `src/features/receipts/ocr-assets.generated.ts`, que lee el cliente (sin módulos de Node).
 *
 * Solo se copian las variantes LSTM del núcleo: el escáner usa OEM 1 (LSTM_ONLY),
 * y tesseract.js elige entre relaxed-SIMD, SIMD o básico según el dispositivo.
 * Idempotente: solo reescribe un fichero si falta o cambia su tamaño, y el módulo generado
 * solo si cambia su contenido. Borra las carpetas de versiones anteriores.
 * Falla con código 1 (y un mensaje claro) si falta cualquier recurso.
 *
 * Variables (solo para tests): TESSERACT_ASSETS_OUT, TESSERACT_ASSETS_MODULE.
 */
import { createHash } from "node:crypto";
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.resolve(process.env.TESSERACT_ASSETS_OUT || path.join(root, "public", "tesseract"));
const moduleFile = path.resolve(
  process.env.TESSERACT_ASSETS_MODULE || path.join(root, "src", "features", "receipts", "ocr-assets.generated.ts"),
);

const CORE_FILES = [
  "tesseract-core-lstm.wasm.js",
  "tesseract-core-simd-lstm.wasm.js",
  "tesseract-core-relaxedsimd-lstm.wasm.js",
];
const LANGS = ["spa", "eng"];
/** Solo letras, números, punto y guion: segura en URL y como nombre de carpeta en cualquier SO. */
const VERSION_RE = /^v-[0-9a-f]{12}$/;

async function main() {
  const rootRequire = createRequire(path.join(root, "package.json"));
  const resolvePkg = (req, name) => {
    try {
      return path.dirname(req.resolve(`${name}/package.json`));
    } catch {
      throw new Error(`Falta el paquete ${name}. Ejecuta "npm install".`);
    }
  };
  const tjsDir = resolvePkg(rootRequire, "tesseract.js");
  // tesseract.js-core es dependencia de tesseract.js: se resuelve desde él (funciona aunque no esté elevado).
  const coreDir = resolvePkg(createRequire(path.join(tjsDir, "package.json")), "tesseract.js-core");
  const langDirs = Object.fromEntries(LANGS.map((l) => [l, resolvePkg(rootRequire, `@tesseract.js-data/${l}`)]));

  const versionOf = async (dir) => JSON.parse(await readFile(path.join(dir, "package.json"), "utf8")).version;
  const fingerprint = [
    `tesseract.js@${await versionOf(tjsDir)}`,
    `tesseract.js-core@${await versionOf(coreDir)}`,
    ...(await Promise.all(LANGS.map(async (l) => `@tesseract.js-data/${l}@${await versionOf(langDirs[l])}`))),
    `files:${CORE_FILES.join(",")}`,
  ].join("|");
  const version = `v-${createHash("sha256").update(fingerprint).digest("hex").slice(0, 12)}`;
  if (!VERSION_RE.test(version)) throw new Error(`Versión de recursos no válida: ${version}`);
  const target = path.join(out, version);

  const jobs = [
    { from: path.join(tjsDir, "dist", "worker.min.js"), to: path.join(target, "worker.min.js") },
    ...CORE_FILES.map((f) => ({ from: path.join(coreDir, f), to: path.join(target, "core", f) })),
    ...LANGS.map((lang) => ({
      from: path.join(langDirs[lang], "4.0.0_best_int", `${lang}.traineddata.gz`),
      to: path.join(target, "lang", `${lang}.traineddata.gz`),
    })),
  ];

  const sizeOf = async (file) => {
    try {
      return (await stat(file)).size;
    } catch {
      return -1;
    }
  };

  // Comprueba TODO antes de tocar nada.
  let total = 0;
  for (const { from } of jobs) {
    const size = await sizeOf(from);
    if (size <= 0) throw new Error(`Falta el recurso de OCR: ${path.relative(root, from)}`);
    total += size;
  }

  let copied = 0;
  for (const { from, to } of jobs) {
    if ((await sizeOf(to)) === (await sizeOf(from))) continue;
    await mkdir(path.dirname(to), { recursive: true });
    await copyFile(from, to);
    copied += 1;
  }

  // Limpia versiones anteriores y restos del formato sin versión (worker.min.js, core/, lang/ sueltos).
  let removed = 0;
  for (const entry of await readdir(out, { withFileTypes: true })) {
    if (entry.name === version) continue;
    await rm(path.join(out, entry.name), { recursive: true, force: true });
    removed += 1;
  }
  // Y ficheros sobrantes dentro de la versión actual.
  const expected = new Set(jobs.map((j) => path.resolve(j.to)));
  for (const dir of [target, path.join(target, "core"), path.join(target, "lang")]) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.resolve(dir, entry.name);
      if (entry.isFile() && !expected.has(full)) await rm(full, { force: true });
    }
  }

  const source =
    "// Generado por scripts/tesseract-assets.mjs (postinstall / prebuild). No editar a mano.\n" +
    "/** Carpeta versionada de los recursos del OCR en `public/tesseract/`. */\n" +
    `export const OCR_ASSETS_VERSION = ${JSON.stringify(version)};\n`;
  let current = null;
  try {
    current = await readFile(moduleFile, "utf8");
  } catch {
    current = null;
  }
  if (current !== source) {
    await mkdir(path.dirname(moduleFile), { recursive: true });
    await writeFile(moduleFile, source, "utf8");
  }

  console.log(
    `[tesseract-assets] ${jobs.length} ficheros listos en public/tesseract/${version} ` +
      `(${copied} copiados, ${removed} restos borrados, ${(total / 1048576).toFixed(1)} MB)`,
  );
}

main().catch((error) => {
  console.error("[tesseract-assets]", error instanceof Error ? error.message : error);
  process.exit(1);
});
