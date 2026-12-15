import { translator, type Lang } from "@/lib/i18n";
import { fitWithin, grayToRgba, OCR_LONG_EDGE, rgbaToGray, STORE_LONG_EDGE } from "./preprocess";

/** Máximo que aceptamos del móvil antes de reducir (las fotos originales pesan 3–15 MB). */
export const MAX_SOURCE_BYTES = 40 * 1024 * 1024;

/** Error para mostrar a la persona: lleva el texto en los dos idiomas. */
export class ReceiptImageError extends Error {
  constructor(
    es: string,
    private readonly en: string,
  ) {
    super(es);
    this.name = "ReceiptImageError";
  }

  text(lang: Lang): string {
    return translator(lang)(this.message, this.en);
  }
}

const isHeic = (file: File) => /hei[cf]$/i.test(file.type) || /\.(hei[cf])$/i.test(file.name);

/** Comprueba que el archivo parece una foto utilizable (antes de decodificarlo). */
export function validateSourceFile(file: File): void {
  const looksLikeImage = file.type.startsWith("image/") || isHeic(file) || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
  if (!looksLikeImage) throw new ReceiptImageError("Ese archivo no es una foto. Elige una imagen JPG, PNG o HEIC.", "That file isn’t a photo. Choose a JPG, PNG or HEIC image.");
  if (file.size === 0) throw new ReceiptImageError("La foto está vacía. Prueba a hacerla de nuevo.", "The photo is empty. Try taking it again.");
  if (file.size > MAX_SOURCE_BYTES) throw new ReceiptImageError("La foto pesa más de 40 MB. Prueba con otra más ligera.", "The photo is over 40 MB. Try a smaller one.");
}

type Drawable = ImageBitmap | HTMLImageElement;

/** Decodifica respetando la orientación EXIF (imprescindible con fotos verticales del móvil). */
async function decode(file: File): Promise<{ image: Drawable; width: number; height: number; release: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { image: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
    } catch {
      // Algunos navegadores no aceptan opciones o el formato: probamos con <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    // Los navegadores actuales aplican la orientación EXIF a <img> por defecto (image-orientation: from-image).
    return { image: img, width: img.naturalWidth, height: img.naturalHeight, release: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    if (isHeic(file)) {
      throw new ReceiptImageError(
        "Este navegador no puede abrir fotos HEIC. En el iPhone, ve a Ajustes › Cámara › Formatos y elige «Más compatible», o haz la foto desde aquí.",
        "This browser can’t open HEIC photos. On your iPhone, go to Settings › Camera › Formats and choose “Most Compatible”, or take the photo from here.",
      );
    }
    throw new ReceiptImageError("No hemos podido abrir la foto. Prueba a hacerla de nuevo.", "We couldn’t open the photo. Try taking it again.");
  }
}

function canvas(width: number, height: number): { el: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const el = document.createElement("canvas");
  el.width = width;
  el.height = height;
  const ctx = el.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new ReceiptImageError("Tu navegador no permite procesar la foto.", "Your browser can’t process the photo.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return { el, ctx };
}

function toBlob(el: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    el.toBlob((blob) => (blob ? resolve(blob) : reject(new ReceiptImageError("No hemos podido preparar la foto.", "We couldn’t prepare the photo."))), type, quality);
  });
}

/**
 * Tope de la foto que se sube. El servidor admite 4 MB (Vercel corta a 4,5 MB) y la vuelve a
 * comprimir; con 1400 px y calidad 0,8 una foto real pesa 200–600 KB, pero una muy detallada
 * podría crecer: se baja la calidad y, si hace falta, el tamaño, hasta quedar muy por debajo.
 */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const UPLOAD_QUALITIES = [0.8, 0.65, 0.5] as const;

async function encodeForUpload(el: HTMLCanvasElement): Promise<Blob> {
  let source = el;
  for (let round = 0; round < 3; round++) {
    for (const quality of UPLOAD_QUALITIES) {
      const blob = await toBlob(source, "image/jpeg", quality);
      if (blob.size <= MAX_UPLOAD_BYTES) {
        if (source !== el) releaseCanvas(source);
        return blob;
      }
    }
    // Aún pesa demasiado: misma imagen al 70 % de tamaño.
    const smaller = canvas(Math.max(1, Math.round(source.width * 0.7)), Math.max(1, Math.round(source.height * 0.7)));
    smaller.ctx.drawImage(source, 0, 0, smaller.el.width, smaller.el.height);
    if (source !== el) releaseCanvas(source);
    source = smaller.el;
  }
  if (source !== el) releaseCanvas(source);
  throw new ReceiptImageError("La foto tiene demasiado detalle para enviarla. Prueba a hacerla de nuevo, más cerca del ticket.", "The photo has too much detail to send. Try taking it again, closer to the receipt.");
}

export interface PreparedReceiptImage {
  /** Píxeles en gris para el OCR (lado largo ≈ 2200 px). */
  gray: Uint8Array;
  width: number;
  height: number;
  /** Copia en color (JPEG, lado largo ≤ 1400 px, ≤ 2 MB) para subir y previsualizar. */
  storeBlob: Blob;
}

/** Decodifica, orienta y genera la versión para OCR y la versión para guardar. */
export async function prepareReceiptImage(file: File): Promise<PreparedReceiptImage> {
  validateSourceFile(file);
  const decoded = await decode(file);
  try {
    if (decoded.width < 200 || decoded.height < 200) {
      throw new ReceiptImageError("La foto es demasiado pequeña para leerla. Acércate un poco más al ticket.", "The photo is too small to read. Move a little closer to the receipt.");
    }
    const ocrSize = fitWithin(decoded.width, decoded.height, OCR_LONG_EDGE, true);
    const ocr = canvas(ocrSize.width, ocrSize.height);
    ocr.ctx.drawImage(decoded.image, 0, 0, ocrSize.width, ocrSize.height);
    const rgba = ocr.ctx.getImageData(0, 0, ocrSize.width, ocrSize.height).data;
    const gray = rgbaToGray(rgba, ocrSize.width, ocrSize.height);
    releaseCanvas(ocr.el);

    const storeSize = fitWithin(decoded.width, decoded.height, STORE_LONG_EDGE);
    const store = canvas(storeSize.width, storeSize.height);
    store.ctx.fillStyle = "#ffffff";
    store.ctx.fillRect(0, 0, storeSize.width, storeSize.height);
    store.ctx.drawImage(decoded.image, 0, 0, storeSize.width, storeSize.height);
    const storeBlob = await encodeForUpload(store.el);
    releaseCanvas(store.el);
    return { gray, width: ocrSize.width, height: ocrSize.height, storeBlob };
  } finally {
    decoded.release();
  }
}

/** Píxeles en gris → PNG (lo que recibe Tesseract). */
export async function grayToPngBlob(pixels: Uint8Array, width: number, height: number): Promise<Blob> {
  const { el, ctx } = canvas(width, height);
  const data = ctx.createImageData(width, height);
  grayToRgba(pixels, data.data);
  ctx.putImageData(data, 0, 0);
  try {
    return await toBlob(el, "image/png");
  } finally {
    releaseCanvas(el);
  }
}

/**
 * Safari (iOS) libera la memoria de un canvas tarde y tiene un tope global de memoria de
 * canvas: tras varias pasadas puede fallar con "Total canvas memory use exceeds the maximum limit".
 * Reducirlo a 0×0 en cuanto ya no hace falta la devuelve al momento.
 */
function releaseCanvas(el: HTMLCanvasElement): void {
  el.width = 0;
  el.height = 0;
}
