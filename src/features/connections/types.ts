import type { ConnectionProblem, ConnectionProvider } from "@/lib/db/schema";

/** Lo que ve la pantalla. Nunca lleva claves. */

interface Money {
  amountCents: number;
  currency: string;
}

interface AssetName {
  assetId: string;
  name: string;
  symbol: string;
}

export interface RowView extends Money {
  date: string;
  /** null en los cobros. */
  units: number | null;
}

export type ReviewView =
  | ({ id: string; type: "duplicate"; kind: "buy" | "sell" | "income"; fresh: RowView; stored: RowView } & AssetName)
  | ({ id: string; type: "uncovered"; fresh: RowView } & AssetName)
  | ({ id: string; type: "missing"; units: number; date: string; cost: Money | null; currency: string } & AssetName)
  | ({ id: string; type: "surplus"; units: number; stored: boolean } & AssetName);

export interface ConnectionView {
  id: string;
  provider: ConnectionProvider;
  lastReadAt: number | null;
  problem: ConnectionProblem | null;
  /** Hay una lectura a medias. */
  reading: boolean;
  /** Movimientos de tipos que no se apuntan, en la última lectura. */
  skipped: number;
  operations: number;
  payments: number;
  reviews: ReviewView[];
}

/** Cómo va una lectura: si no ha acabado, hay que volver a pedir el siguiente paso pasado `waitMs`. */
export interface ReadStep {
  done: boolean;
  waitMs: number;
  /** Operaciones y cobros leídos hasta ahora. */
  read: number;
  connection: ConnectionView;
}

export type Decision =
  /** Repetida: es la que ya estaba. Venta sin compra: no se apunta. Diferencia de unidades: está bien así. */
  | { id: string; action: "keep" }
  /** Repetida: es otra, se apunta. */
  | { id: string; action: "add" }
  /** Unidades que faltan: se apuntan como una compra. */
  | { id: string; action: "open"; date: string; amountCents: number };

/** De qué archivo salen las operaciones importadas: va en sus ids. Los informes Flex llevan los mismos que la conexión. */
export const FILE_SOURCES = ["ibkr", "file-ibkr", "file-trading212", "file-bitvavo", "file-degiro", "file-traderepublic"] as const;
/** Operaciones y cobros por importación: los que caben en total. */
export const MAX_FILE_ENTRIES = 5_000;
/** Valores distintos por importación: cada uno se busca en la fuente de precios. */
export const MAX_FILE_INSTRUMENTS = 300;

export interface ImportPreview {
  /** Inversiones a las que se les apunta algo. */
  assets: { id: string; name: string; symbol: string; isNew: boolean; operations: number; payments: number }[];
  operations: number;
  payments: number;
  /** Las que se parecen a algo ya apuntado y las ventas sin sus compras. */
  reviews: ReviewView[];
  /** Las que ya estaban y no se repiten. */
  already: number;
  /** De un tipo que no se puede apuntar. */
  skipped: number;
  from: string | null;
  to: string | null;
}

export interface ImportSummary {
  id: string;
  broker: string;
  operations: number;
  payments: number;
  createdAt: number;
}
