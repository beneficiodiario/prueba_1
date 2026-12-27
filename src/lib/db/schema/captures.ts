export type CapturePlatform = "android" | "iphone";

/** Móvil o atajo que apunta los pagos. Se guarda el hash de su código, nunca el código. */
export interface CaptureDevice {
  id: string;
  userId: string;
  name: string;
  platform: CapturePlatform;
  tokenHash: string;
  /** Huso del móvil al conectarlo: dice qué día es en un pago que llega sin fecha (los de Atajos). */
  timeZone: string;
  createdAt: number;
  /** Último pago recibido. */
  lastUsedAt: number | null;
}

/** `card`: pago con la cartera del móvil. `voice`: gasto dictado con el atajo de voz. */
export type CaptureSource = "card" | "voice";

/** Un pago resuelto se guarda un tiempo para reconocer su aviso si se repite. */
export type CaptureStatus = "pending" | "confirmed" | "discarded";

/** Pago que ha llegado del móvil. No es un movimiento hasta que la persona lo confirma. */
export interface CapturedPayment {
  id: string;
  userId: string;
  deviceId: string;
  source: CaptureSource;
  status: CaptureStatus;
  amountCents: number;
  currency: string;
  merchant: string | null;
  /** Fecha y hora en el huso del móvil. */
  date: string;
  time: string;
  /** Instante del pago. */
  paidAt: number;
  /** Ids que pone el móvil a cada aviso: un reintento lleva el mismo. */
  noticeIds: string[];
  /** Avisos distintos que hablan de este pago. */
  notices: number;
  createdAt: number;
  updatedAt: number;
}
