/** Móvil o atajo que apunta los pagos. Se guarda el hash de su código, nunca el código. */
export interface CaptureDevice {
  id: string;
  userId: string;
  name: string;
  tokenHash: string;
  createdAt: number;
}

/** Pago que ha llegado del móvil. */
export interface CapturedPayment {
  id: string;
  userId: string;
  deviceId: string;
  amountCents: number;
  currency: string;
  createdAt: number;
}
