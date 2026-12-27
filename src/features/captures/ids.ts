import type { CaptureSource } from "@/lib/db/schema";

/** Módulo puro: lo usan el servidor, la pantalla y la importación de extractos. */

const CARD_PREFIX = "pago-";

/**
 * Id del movimiento que sale de un pago capturado. Es siempre el mismo: confirmarlo dos veces no crea dos.
 * El de un pago con la cartera se distingue del dictado, que puede ser en efectivo y no salir en el banco.
 */
export const capturedTxId = (payment: { id: string; source: CaptureSource }): string => `${payment.source === "card" ? CARD_PREFIX : "voz-"}${payment.id}`;

/** ¿Es un movimiento que salió de un pago con la cartera del móvil? */
export const isCardCaptureTx = (txId: string): boolean => txId.startsWith(CARD_PREFIX);
