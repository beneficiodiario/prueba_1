import type { LoggerMessage, Worker } from "tesseract.js";
import { todayISO } from "@/lib/dates";
import { grayToPngBlob, prepareReceiptImage, ReceiptImageError } from "./browser-image";
import { OCR_ASSET_PATHS, OCR_LANGS, OCR_OEM } from "./ocr-config";
import { recognizeReceipt, type OcrOutcome } from "./ocr-pipeline";

/**
 * Motor de OCR en el dispositivo (navegador). Un único worker de tesseract.js que se
 * mantiene "caliente" entre escaneos; todos los recursos se sirven desde nuestro
 * origen (`/tesseract/*`), sin CDN. La foto nunca sale del dispositivo aquí.
 */

export type ScanStage = "prepare" | "load" | "read" | "reread" | "interpret";

export interface ScanProgress {
  stage: ScanStage;
  /** 0–100 */
  percent: number;
}

export interface ScanResult extends OcrOutcome {
  storeBlob: Blob;
}

let workerPromise: Promise<Worker> | null = null;
let listener: ((m: LoggerMessage) => void) | null = null;

const absolute = (p: string) => new URL(p, window.location.origin).href;

function getWorker(): Promise<Worker> {
  workerPromise ??= (async () => {
    const { createWorker } = await import("tesseract.js");
    return createWorker([...OCR_LANGS], OCR_OEM, {
      workerPath: absolute(OCR_ASSET_PATHS.worker),
      corePath: absolute(OCR_ASSET_PATHS.core),
      langPath: absolute(OCR_ASSET_PATHS.lang),
      // Worker same-origin directo (sin blob: + importScripts) para cumplir la CSP.
      workerBlobURL: false,
      gzip: true,
      logger: (m) => listener?.(m),
    });
  })();
  workerPromise.catch(() => {
    workerPromise = null;
  });
  return workerPromise;
}

/** Empieza a descargar el motor y los modelos (p. ej. al abrir la cámara). */
export function warmUpOcr(): void {
  void getWorker().catch(() => undefined);
}

/** Libera el worker (al salir de la pantalla). */
export async function terminateOcr(): Promise<void> {
  const pending = workerPromise;
  workerPromise = null;
  listener = null;
  if (pending) {
    try {
      await (await pending).terminate();
    } catch {
      // Ya estaba cerrado.
    }
  }
}

/** Foto → texto → datos del gasto, informando del progreso. */
export async function scanReceiptFile(file: File, onProgress: (p: ScanProgress) => void): Promise<ScanResult> {
  onProgress({ stage: "prepare", percent: 3 });
  const prepared = await prepareReceiptImage(file);
  onProgress({ stage: "prepare", percent: 12 });

  let stage: ScanStage = "load";
  let pass = 1;
  // Pasada principal: 25→85 %. Pasadas de rescate (solo si faltan datos): tramos cortos hasta 97 %.
  const range = (n: number): [number, number] => (n === 1 ? [25, 85] : [Math.min(85 + (n - 2) * 4, 93), Math.min(89 + (n - 2) * 4, 97)]);
  const myListener = (m: LoggerMessage) => {
    if (m.status === "recognizing text") {
      const p = Math.max(0, Math.min(1, m.progress));
      stage = pass === 1 ? "read" : "reread";
      const [from, to] = range(pass);
      onProgress({ stage, percent: from + p * (to - from) });
    } else if (stage === "load") {
      onProgress({ stage, percent: 12 + Math.max(0, Math.min(1, m.progress)) * 12 });
    }
  };
  listener = myListener;
  try {
    onProgress({ stage: "load", percent: 14 });
    // Un fallo al cargar (sin conexión, recurso 404) es del lector, no de la foto: se dice así.
    const mine = getWorker();
    const loading = mine.catch(() => {
      throw new ReceiptImageError(...LOAD_TIMEOUT_MESSAGE);
    });
    // Al vencer el plazo solo se cierra ESTE worker (no uno nuevo creado al volver a la pantalla).
    const release = () => {
      if (workerPromise === mine) void terminateOcr();
    };
    const worker = await withTimeout(loading, LOAD_TIMEOUT_MS, LOAD_TIMEOUT_MESSAGE, release);
    onProgress({ stage: "read", percent: 25 });
    const outcome = await withTimeout(
      recognizeReceipt(worker, prepared.gray, prepared.width, prepared.height, grayToPngBlob, {
        today: todayISO(),
        onPass: (n) => {
          pass = n;
          onProgress({ stage: n === 1 ? "read" : "reread", percent: range(n)[0] });
        },
      }),
      READ_TIMEOUT_MS,
      READ_TIMEOUT_MESSAGE,
      release,
    );
    onProgress({ stage: "interpret", percent: 100 });
    return { ...outcome, storeBlob: prepared.storeBlob };
  } finally {
    if (listener === myListener) listener = null;
  }
}

/** La primera vez se descargan ~9 MB (motor + modelos): margen amplio para redes lentas. */
const LOAD_TIMEOUT_MS = 120_000;
const READ_TIMEOUT_MS = 120_000;
/** Textos [español, inglés] para `ReceiptImageError`. */
type ErrorText = ConstructorParameters<typeof ReceiptImageError>;
const LOAD_TIMEOUT_MESSAGE: ErrorText = [
  "No hemos podido preparar el lector de tickets. Comprueba tu conexión (la primera vez descarga unos 9 MB) e inténtalo de nuevo, o añade el gasto a mano en Movimientos.",
  "We couldn’t get the receipt reader ready. Check your connection (it downloads about 9 MB the first time) and try again, or add the expense by hand in Transactions.",
];
const READ_TIMEOUT_MESSAGE: ErrorText = [
  "La lectura está tardando demasiado en este dispositivo. Inténtalo de nuevo o añade el gasto a mano en Movimientos.",
  "Reading is taking too long on this device. Try again or add the expense by hand in Transactions.",
];

/**
 * Si el worker no responde (recursos que no cargan, sin conexión, móvil sin memoria), no
 * dejamos la pantalla girando para siempre: se cierra el worker y se avisa con un mensaje claro.
 */
function withTimeout<T>(promise: Promise<T>, ms: number, message: ErrorText, onTimeout: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      onTimeout();
      reject(new ReceiptImageError(...message));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
