import "server-only";
import sharp from "sharp";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { MAX_STORED_FILE_BYTES } from "@/server/storage";

/** Tamaño máximo de la foto subida (Vercel rechaza cuerpos de más de 4,5 MB). */
export const MAX_RECEIPT_BYTES = 4 * 1024 * 1024;
export const tooBigMessage = () => tr("La foto pesa más de 4 MB. Prueba con otra más ligera.", "The photo is over 4 MB. Try a smaller one.");
/** Lado largo máximo de la imagen guardada. */
export const STORED_LONG_EDGE = 1400;
/** Calidad JPEG (mozjpeg) de partida: un ticket queda en unos 100–300 KB (tope: 400 KB). */
export const STORED_QUALITY = 72;
/**
 * Objetivo de tamaño: si la primera pasada lo supera, se baja la calidad y después el tamaño
 * hasta quedar por debajo. Si ningún escalón llega, vale el más pequeño siempre que quepa en
 * `MAX_STORED_FILE_BYTES` (400 KB); solo si ni así cabe, se rechaza la foto.
 */
export const STORED_SOFT_LIMIT_BYTES = 300 * 1024;
/** Escalones: primero calidad (al tamaño completo), después lado largo (con la calidad más baja). */
const QUALITY_STEPS = [STORED_QUALITY, 62, 52] as const;
const EDGE_STEPS = [1200, 1000, 800] as const;
/** Último recurso antes de rechazar: 800 px con calidad 40 (un ticket sigue leyéndose). */
const LAST_RESORT = { quality: 40, edge: 800 } as const;

export type ImageKind = "jpeg" | "png" | "webp" | "heic" | "avif";

/** Tipo real de la imagen por sus "magic bytes" (no nos fiamos del Content-Type ni de la extensión). */
export function detectImageType(buf: Uint8Array): ImageKind | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "mif1", "msf1"].includes(brand)) return "heic";
    if (brand === "avif" || brand === "avis") return "avif";
  }
  return null;
}

/** Límite de píxeles de entrada (≈ 80 MP): corta las "bombas" de descompresión antes de decodificar. */
export const MAX_INPUT_PIXELS = 80_000_000;

/**
 * Re-codificar una foto grande ocupa varios núcleos y ~100 MB de memoria: como mucho
 * `MAX_ACTIVE` a la vez en todo el proceso y una cola corta; el resto recibe 503.
 */
const MAX_ACTIVE = 2;
const MAX_QUEUED = 16;
let active = 0;
const waiting: (() => void)[] = [];

async function withImageSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_ACTIVE) {
    if (waiting.length >= MAX_QUEUED) {
      throw new ApiError(503, tr(
        "Ahora mismo estamos procesando muchas fotos. Inténtalo de nuevo en unos segundos.",
        "We’re processing a lot of photos right now. Try again in a few seconds.",
      ));
    }
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    active += 1;
  }
  try {
    return await fn();
  } finally {
    const next = waiting.shift();
    // El hueco pasa directamente al siguiente de la cola (sin bajar y subir el contador).
    if (next) next();
    else active -= 1;
  }
}

export interface NormalizedImage {
  data: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
}

const tooDetailed = () =>
  tr(
    "La foto tiene demasiado detalle para guardarla. Prueba a hacerla de nuevo, más cerca del ticket.",
    "The photo has too much detail to save. Try taking it again, closer to the receipt.",
  );

/** Píxeles ya girados, reducidos y sin transparencia (sRGB de 8 bits, 3 canales). */
interface RawImage {
  data: Buffer;
  width: number;
  height: number;
}

function encodeJpeg(raw: RawImage, quality: number, longEdge?: number): Promise<Buffer> {
  let pipeline = sharp(raw.data, { raw: { width: raw.width, height: raw.height, channels: 3 } });
  if (longEdge) pipeline = pipeline.resize({ width: longEdge, height: longEdge, fit: "inside", withoutEnlargement: true });
  return pipeline.jpeg({ quality, mozjpeg: true }).toBuffer();
}

/**
 * Codifica con la calidad de partida; si pesa más de `STORED_SOFT_LIMIT_BYTES` baja la
 * calidad y, si aún no basta, el tamaño. Nunca devuelve más de `MAX_STORED_FILE_BYTES`.
 */
async function encodeWithinBudget(raw: RawImage): Promise<NormalizedImage> {
  const attempts: { quality: number; edge?: number }[] = [
    ...QUALITY_STEPS.map((quality) => ({ quality })),
    ...EDGE_STEPS.map((edge) => ({ quality: QUALITY_STEPS[QUALITY_STEPS.length - 1], edge })),
  ];
  let best: Buffer | null = null;
  for (const attempt of attempts) {
    const data = await encodeJpeg(raw, attempt.quality, attempt.edge);
    if (!best || data.length < best.length) best = data;
    if (data.length <= STORED_SOFT_LIMIT_BYTES) break;
  }
  if (best && best.length > MAX_STORED_FILE_BYTES) {
    const data = await encodeJpeg(raw, LAST_RESORT.quality, LAST_RESORT.edge);
    if (data.length < best.length) best = data;
  }
  if (!best || best.length > MAX_STORED_FILE_BYTES) throw new ApiError(413, tooDetailed());
  const meta = await sharp(best).metadata();
  return { data: best, width: meta.width ?? raw.width, height: meta.height ?? raw.height, sizeBytes: best.length };
}

/**
 * Valida y re-codifica la foto del ticket:
 * - tamaño ≤ 4 MB y tipo real de imagen (magic bytes);
 * - rota según EXIF, reduce a 1400 px de lado largo y la guarda como JPEG (mozjpeg, ~72),
 *   bajando calidad o tamaño si hace falta para que quede en unos cientos de KB;
 * - elimina TODOS los metadatos (EXIF, GPS, modelo de móvil, perfil ICC…): privacidad.
 */
export async function normalizeReceiptImage(input: Uint8Array): Promise<NormalizedImage> {
  if (input.length === 0) throw new ApiError(400, tr("No hemos recibido ninguna foto.", "We didn’t receive a photo."));
  if (input.length > MAX_RECEIPT_BYTES) throw new ApiError(413, tooBigMessage());
  const kind = detectImageType(input);
  if (!kind) throw new ApiError(415, tr("El archivo no es una imagen válida. Usa una foto JPG, PNG o WebP.", "The file isn’t a valid image. Use a JPG, PNG or WebP photo."));
  try {
    return await withImageSlot(async () => {
      // failOn "error": rechaza ficheros truncados o corruptos; animated=false: solo el primer fotograma.
      const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error", animated: false })
        .rotate()
        .resize({ width: STORED_LONG_EDGE, height: STORED_LONG_EDGE, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .toColourspace("srgb")
        .removeAlpha()
        .raw({ depth: "uchar" })
        .toBuffer({ resolveWithObject: true });
      if (info.channels !== 3) throw new ApiError(415, tr("No hemos podido leer la imagen. Prueba a hacer la foto de nuevo.", "We couldn’t read the image. Try taking the photo again."));
      return encodeWithinBudget({ data, width: info.width, height: info.height });
    });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (kind === "heic") {
      throw new ApiError(415, tr(
        "No podemos leer fotos HEIC en el servidor. Cambia la cámara a «Más compatible» o elige la foto de nuevo.",
        "We can’t read HEIC photos on the server. Set your camera to “Most Compatible” or choose the photo again.",
      ));
    }
    throw new ApiError(415, tr(
      "No hemos podido leer la imagen. Prueba a hacer la foto de nuevo.",
      "We couldn’t read the image. Try taking the photo again.",
    ));
  }
}
