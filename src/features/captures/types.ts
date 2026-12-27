import type { CaptureDevice, CapturedPayment } from "@/lib/db/schema";

export type CaptureDeviceDTO = Pick<CaptureDevice, "id" | "name" | "platform" | "createdAt" | "lastUsedAt">;

/** Pago por confirmar, con lo que se propone para su movimiento. */
export interface PendingPayment extends Pick<CapturedPayment, "id" | "source" | "amountCents" | "currency" | "merchant" | "date" | "time" | "notices"> {
  /** Móvil del que llegó, o null si ya se ha retirado. */
  deviceName: string | null;
  categoryId: string;
  /** Quién propone la categoría; null = es la de «otros». */
  suggestedBy: "rule" | "history" | null;
  accountId: string | null;
  tagIds: string[];
  /** Fecha del movimiento ya apuntado al que se parece, o null. */
  repeatedOn: string | null;
}
