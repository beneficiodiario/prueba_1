import type { TransactionDTO } from "@/features/transactions/types";
import type { CaptureDevice, CapturedPayment, CapturePlatform } from "@/lib/db/schema";

export type CaptureDeviceDTO = Pick<CaptureDevice, "id" | "name" | "platform" | "createdAt" | "lastUsedAt">;

export interface NewDeviceInput {
  name: string;
  platform: CapturePlatform;
  timeZone: string;
}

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

/** Un gasto dictado puede haberse pagado de cualquier forma. */
export const paymentMethodOf = ({ source }: Pick<CapturedPayment, "source">) => (source === "card" ? "card" : null);

/** El movimiento que se propone para un pago. `categoryId`: la que haya elegido la persona. */
export const proposedMovement = (p: PendingPayment, categoryId = p.categoryId): Omit<TransactionDTO, "id" | "receiptId" | "createdBy"> => ({
  kind: "expense",
  amountCents: p.amountCents,
  currency: p.currency,
  date: p.date,
  time: p.time,
  categoryId,
  merchant: p.merchant,
  note: null,
  paymentMethod: paymentMethodOf(p),
  taxCents: null,
  accountId: p.accountId,
  tagIds: p.tagIds,
});
