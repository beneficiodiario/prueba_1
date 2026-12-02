/**
 * Pre-procesado de la foto del ticket antes del OCR (funciones puras sobre píxeles).
 *
 * Se usan tal cual en el navegador (sobre `ImageData` de un canvas) y en el test
 * end-to-end de Node (sobre los píxeles que devuelve `sharp`), de modo que lo que
 * se mide en los tests es exactamente lo que corre en el móvil.
 *
 *  1. Escala de grises (luma BT.601).
 *  2. Normalización de contraste por percentiles (estira el rango útil, ignora reflejos).
 *  3. Umbral adaptativo de Sauvola con imágenes integrales: separa la tinta del papel
 *     aunque haya sombras, degradados o papel térmico desvaído.
 */

/** Lado largo objetivo para el OCR (px). */
export const OCR_LONG_EDGE = 2200;
/** Lado largo de la copia en color que se sube, guarda y previsualiza (px). Igual que el servidor. */
export const STORE_LONG_EDGE = 1400;

/** Dimensiones escaladas para que el lado largo no supere `maxEdge` (nunca amplía más de ×2). */
export function fitWithin(width: number, height: number, maxEdge: number, allowUpscale = false): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= 0) return { width: 0, height: 0 };
  let scale = maxEdge / long;
  if (!allowUpscale) scale = Math.min(scale, 1);
  else scale = Math.min(scale, 2);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** RGBA (canvas) → gris de 8 bits. */
export function rgbaToGray(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Uint8Array {
  const n = width * height;
  const gray = new Uint8Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    gray[i] = (rgba[j] * 299 + rgba[j + 1] * 587 + rgba[j + 2] * 114 + 500) / 1000;
  }
  return gray;
}

/** Gris → RGBA opaco (para volver a pintarlo en un canvas). */
export function grayToRgba(gray: Uint8Array, out?: Uint8ClampedArray): Uint8ClampedArray {
  const rgba = out ?? new Uint8ClampedArray(gray.length * 4);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    rgba[j] = rgba[j + 1] = rgba[j + 2] = gray[i];
    rgba[j + 3] = 255;
  }
  return rgba;
}

/** Estira el histograma entre los percentiles `low`/`high` (en %). */
export function normalizeContrast(gray: Uint8Array, low = 1, high = 99): Uint8Array {
  const hist = new Uint32Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  const lowCount = (total * low) / 100;
  const highCount = (total * high) / 100;
  let acc = 0;
  let lo = 0;
  let hi = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowCount) {
      lo = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highCount) {
      hi = v;
      break;
    }
  }
  const out = new Uint8Array(gray.length);
  if (hi - lo < 16) {
    out.set(gray);
    return out;
  }
  const scale = 255 / (hi - lo);
  for (let i = 0; i < gray.length; i++) {
    const v = (gray[i] - lo) * scale;
    out[i] = v < 0 ? 0 : v > 255 ? 255 : v;
  }
  return out;
}

export interface SauvolaOptions {
  /** Lado de la ventana local en px (impar). Por defecto ≈ 1/24 del lado corto. */
  window?: number;
  /** Sensibilidad (0.1–0.5): más alto = más agresivo eliminando fondo. */
  k?: number;
}

/**
 * Binarización adaptativa de Sauvola: umbral T = m · (1 + k · (s / R − 1))
 * con media m y desviación s de una ventana local (calculadas en O(1) con imágenes integrales).
 */
export function sauvolaBinarize(gray: Uint8Array, width: number, height: number, opts: SauvolaOptions = {}): Uint8Array {
  const k = opts.k ?? 0.2;
  const R = 128;
  let win = opts.window ?? Math.max(15, Math.round(Math.min(width, height) / 24));
  if (win % 2 === 0) win += 1;
  const half = win >> 1;
  const w1 = width + 1;
  const sum = new Float64Array(w1 * (height + 1));
  const sq = new Float64Array(w1 * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    let rowSq = 0;
    for (let x = 0; x < width; x++) {
      const v = gray[y * width + x];
      rowSum += v;
      rowSq += v * v;
      const idx = (y + 1) * w1 + (x + 1);
      sum[idx] = sum[idx - w1] + rowSum;
      sq[idx] = sq[idx - w1] + rowSq;
    }
  }
  const out = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height, y + half + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width, x + half + 1);
      const area = (y1 - y0) * (x1 - x0);
      const a = y0 * w1 + x0;
      const b = y0 * w1 + x1;
      const c = y1 * w1 + x0;
      const d = y1 * w1 + x1;
      const s1 = sum[d] - sum[b] - sum[c] + sum[a];
      const s2 = sq[d] - sq[b] - sq[c] + sq[a];
      const mean = s1 / area;
      const variance = Math.max(0, s2 / area - mean * mean);
      const threshold = mean * (1 + k * (Math.sqrt(variance) / R - 1));
      out[y * width + x] = gray[y * width + x] > threshold ? 255 : 0;
    }
  }
  return out;
}

/** Elimina puntos negros aislados (ruido de sal y pimienta) que confunden al OCR. */
export function despeckle(bin: Uint8Array, width: number, height: number): Uint8Array {
  const out = new Uint8Array(bin);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      if (bin[i] !== 0) continue;
      let dark = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx !== 0 || dy !== 0) && bin[i + dy * width + dx] === 0) dark++;
        }
      }
      if (dark === 0) out[i] = 255;
    }
  }
  return out;
}

/** Cadena completa: gris → contraste → Sauvola → limpieza. Devuelve píxeles 0/255. */
export function prepareForOcr(gray: Uint8Array, width: number, height: number, opts: SauvolaOptions = {}): Uint8Array {
  const normalized = normalizeContrast(gray);
  const bin = sauvolaBinarize(normalized, width, height, opts);
  return despeckle(bin, width, height);
}
