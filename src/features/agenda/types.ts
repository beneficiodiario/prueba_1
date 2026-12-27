import type { Transaction, TransactionKind } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import type { ChargeRef } from "@/features/recurring/components/charge-sheet";

/** Algo con fecha: un pago, un cobro o un aviso sin dinero (un vencimiento…). */
export interface AgendaEvent {
  /** Único en toda la agenda: empieza por el id de su fuente. */
  id: string;
  date: ISODate;
  title: string;
  kind: TransactionKind | "info";
  /** null si no se sabe o no hay dinero de por medio. */
  amountCents: number | null;
  currency: string;
  /**
   * "planned": está por venir. "pending": ya tocaba y espera confirmación. "done": ya está en
   * Movimientos, así que no vuelve a contar en el saldo previsto. "skipped": esta vez no.
   */
  status: "planned" | "pending" | "done" | "skipped";
  /** Cuenta a la que afecta. Sin ella no entra en el saldo previsto. */
  accountId: string | null;
  /** Pantalla que abre. */
  href?: string;
  /** Solo recurrentes: abre la hoja para confirmar, saltar o deshacer. */
  charge?: ChargeRef;
}

export interface AgendaContext {
  userId: string;
  /** Qué día es para la persona. */
  today: ISODate;
  /** Días que se piden, los dos incluidos. Lo que espera confirmación se da aunque sea de antes. */
  from: ISODate;
  to: ISODate;
  /** Todos los movimientos de la persona, ya leídos. */
  transactions: readonly Transaction[];
}

/** De dónde salen fechas para la agenda. Las que haya se listan en `sources.ts`. */
export interface AgendaSource {
  id: string;
  load(context: AgendaContext): Promise<AgendaEvent[]>;
}
