/**
 * Recorta en cuadrado y reduce una foto EN EL NAVEGADOR antes de subirla (menos datos móviles y
 * subidas más rápidas). El servidor la vuelve a validar y recodificar: esto es solo una ayuda.
 */
import { translator, type Lang } from "@/lib/i18n";
import { MAX_AVATAR_UPLOAD_BYTES } from "../types";
import { squareCrop } from "../ui-logic";

/** Error para mostrar a la persona: lleva el texto en los dos idiomas. */
export class PhotoError extends Error {
  constructor(
    es: string,
    private readonly en: string,
  ) {
    super(es);
  }

  text(lang: Lang): string {
    return translator(lang)(this.message, this.en);
  }
}

async function decode(file: File): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if (typeof createImageBitmap === "function") {
    try {
      // `imageOrientation: "from-image"` respeta la rotación EXIF de las fotos de móvil.
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Algunos navegadores no aceptan opciones o el formato: se intenta con <img>.
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new PhotoError(
      "No hemos podido abrir esa imagen. Prueba con una foto JPG, PNG o WebP.",
      "We couldn’t open that image. Try a JPG, PNG or WebP photo.",
    );
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Devuelve la foto cuadrada (máx. 512 px) lista para subir. Si no se puede procesar y cabe, devuelve la original. */
export async function prepareAvatarUpload(file: File): Promise<Blob> {
  let decoded: Awaited<ReturnType<typeof decode>>;
  try {
    decoded = await decode(file);
  } catch (error) {
    // Formatos que el navegador no sabe pintar (p. ej. HEIC en escritorio): que decida el servidor.
    if (file.size <= MAX_AVATAR_UPLOAD_BYTES) return file;
    throw error;
  }
  try {
    const { sx, sy, side, target } = squareCrop(decoded.width, decoded.height);
    const canvas = document.createElement("canvas");
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(decoded.source, sx, sy, side, side, 0, 0, target, target);
    const blob = (await toBlob(canvas, "image/webp", 0.9)) ?? (await toBlob(canvas, "image/jpeg", 0.9));
    if (!blob) return file;
    // Safari antiguo ignora WebP y devuelve PNG: si pesa demasiado, JPEG.
    if (blob.size > MAX_AVATAR_UPLOAD_BYTES) {
      const jpeg = await toBlob(canvas, "image/jpeg", 0.85);
      if (jpeg && jpeg.size <= MAX_AVATAR_UPLOAD_BYTES) return jpeg;
      throw new PhotoError("La foto sigue siendo demasiado grande. Prueba con otra.", "The photo is still too large. Try another one.");
    }
    return blob;
  } finally {
    decoded.close();
  }
}
