/**
 * Parámetros de Tesseract compartidos por el escáner del navegador y el test
 * end-to-end de Node (así se mide lo mismo que se ejecuta). Ajustados
 * empíricamente con `ocr.e2e.test.ts`.
 */

import { OCR_ASSETS_VERSION } from "./ocr-assets.generated";

/** Español primero (diccionario y acentos) + inglés (marcas, "TOTAL", "VISA"…). */
export const OCR_LANGS = ["spa", "eng"] as const;

/** OEM 1 = solo LSTM: el modelo más preciso y el único cuyo núcleo WASM servimos. */
export const OCR_OEM = 1;

export { OCR_ASSETS_VERSION };

/**
 * Rutas de los recursos autoalojados en `public/tesseract/<versión>/` (ver scripts/tesseract-assets.mjs).
 * La versión cambia con los paquetes instalados: la caché inmutable nunca sirve recursos viejos.
 */
export const OCR_ASSET_PATHS = {
  worker: `/tesseract/${OCR_ASSETS_VERSION}/worker.min.js`,
  core: `/tesseract/${OCR_ASSETS_VERSION}/core`,
  lang: `/tesseract/${OCR_ASSETS_VERSION}/lang`,
} as const;

/** Una pasada de reconocimiento: cómo se prepara la imagen y cómo se segmenta. */
export interface OcrPass {
  name: string;
  /** "binary": umbral adaptativo de Sauvola con sensibilidad `k`; "gray": solo contraste. */
  image: "binary" | "gray";
  k?: number;
  /** Modo de segmentación de página de Tesseract (PSM). */
  psm: "4" | "6" | "11";
}

/**
 * Pasadas en orden. La primera suele bastar; las siguientes solo se ejecutan si
 * aún falta algún dato clave (total fiable, fecha o comercio) y sus campos se
 * COMBINAN con los ya leídos (no se elige una pasada entera).
 *
 * Medido con `ocr.e2e.test.ts` (tickets con tamaños de letra mezclados):
 * - PSM 6 (bloque) mantiene juntas descripción e importe alineado a la derecha;
 *   PSM 4 (columna) perdía la columna de importes en tickets con mucho hueco.
 * - k = 0.2 conserva los trazos finos de la letra pequeña (dirección, NIF, FECHA);
 *   k = 0.4 los fragmenta en puntos, pero limpia mejor sombras fuertes → 2.ª pasada.
 * - PSM 11 (texto disperso) encuentra líneas sueltas muy grandes o muy pequeñas
 *   (p. ej. el nombre del comercio en grande sobre una cabecera diminuta).
 * - El gris sin umbral es el último recurso para tinta muy desvaída.
 */
export const OCR_PASSES: readonly OcrPass[] = [
  { name: "fino", image: "binary", k: 0.2, psm: "6" },
  { name: "disperso", image: "binary", k: 0.2, psm: "11" },
  { name: "contraste", image: "binary", k: 0.4, psm: "6" },
  { name: "gris", image: "gray", psm: "6" },
];

/**
 * Parámetros comunes:
 * - `preserve_interword_spaces`: conserva los huecos entre descripción e importe.
 * - `user_defined_dpi`: evita el aviso de 0 dpi y el reescalado interno a 70 dpi.
 */
export function ocrParams(pass: OcrPass): Record<string, string> {
  return { tessedit_pageseg_mode: pass.psm, preserve_interword_spaces: "1", user_defined_dpi: "300" };
}
