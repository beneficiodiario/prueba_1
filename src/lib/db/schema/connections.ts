import type { DividendPayment } from "./dividends";
import type { Asset, InvestmentOp } from "./investments";

export const CONNECTION_PROVIDERS = ["ibkr", "trading212", "indexa", "bitvavo", "bit2me"] as const;
export type ConnectionProvider = (typeof CONNECTION_PROVIDERS)[number];

/** Por qué no se ha podido leer. Cada motivo tiene su texto en `features/connections/text.ts`. */
export type ConnectionProblem =
  /** La clave no vale: mal copiada, borrada o desactivada. */
  | "auth"
  | "expired"
  /** La clave solo funciona desde unas direcciones concretas. */
  | "ip"
  /** Le falta algún permiso de lectura. */
  | "permissions"
  /** Permite operar: se rechaza. */
  | "trading"
  /** El informe que se pide no existe o no trae lo necesario. */
  | "setup"
  /** Demasiadas peticiones: hay que esperar. */
  | "busy"
  | "down"
  /** El bróker ha contestado, pero no las fuentes de precios y cambios: no se puede apuntar lo leído. */
  | "market"
  /** Ha contestado algo que no entendemos. */
  | "format"
  /** No se puede descifrar la clave guardada: hay que volver a ponerla. */
  | "key"
  /** No caben más operaciones. */
  | "full";

/**
 * Conexión de solo lectura con un bróker o un exchange: una por proveedor. Lo que se manda al navegador
 * sale de `toConnectionView`, que no incluye `secret`.
 */
export interface Connection {
  id: string;
  userId: string;
  provider: ConnectionProvider;
  /** Claves de la persona, cifradas (`features/connections/server/vault.ts`). */
  secret: string;
  /** Última lectura completa. */
  lastReadAt: number | null;
  /** Último intento, acabara como acabara. */
  lastTryAt: number | null;
  problem: ConnectionProblem | null;
  /** Hasta cuándo puede durar la lectura en marcha, para no lanzar dos a la vez. */
  busyUntil: number | null;
  /** Operaciones de un tipo que no se puede apuntar (opciones, futuros…) en la última lectura completa. */
  skipped: number;
  createdAt: number;
  updatedAt: number;
}

/** Algo que la persona tiene que decidir. Los activos pueden estar aún sin crear (`ConnectionState.drafts`). */
export type ConnectionReview =
  /** Se parece a una operación o a un cobro que ya estaba. */
  | { id: string; type: "duplicate"; op: InvestmentOp; matchId: string }
  | { id: string; type: "duplicatePayment"; payment: DividendPayment; matchId: string }
  /** Venta de más unidades de las que constan. */
  | { id: string; type: "uncovered"; op: InvestmentOp }
  /** El proveedor dice que hay más unidades de las que constan. Lo que costaron es una propuesta. */
  | { id: string; type: "missing"; assetId: string; units: number; date: string; cost: { amountCents: number; currency: string } | null }
  /** Al revés: constan más de las que dice el proveedor. */
  | { id: string; type: "surplus"; assetId: string; units: number };

/** Lo que el proveedor dice que se tiene de un activo, en acciones de hoy. */
export interface ConnectionHolding {
  assetId: string;
  units: number;
  /** Lo que costó cada una. */
  cost: number | null;
  currency: string;
}

/** Lo que se recuerda de una conexión para no repetir ni volver a preguntar. El id es el de la conexión. */
export interface ConnectionState {
  id: string;
  /** Operaciones y cobros ya tratados. Si la persona borra uno, no vuelve a aparecer. */
  seen: string[];
  /** Lo que la persona ya tenía apuntado: id del proveedor → el suyo. */
  matched: Record<string, string>;
  /** Valor en el proveedor → activo de Velora. */
  links: Record<string, string>;
  /** Activos nuevos que solo aparecen en algo por decidir: se crean al apuntarlo. */
  drafts: Asset[];
  /** Lo que hay según la última lectura completa. null si el proveedor no lo dice. */
  holdings: ConnectionHolding[] | null;
  /** Diferencia de unidades (las del proveedor menos las que constan) que la persona ha dado por buena, por activo. */
  accepted: Record<string, number>;
  reviews: ConnectionReview[];
  /** Lectura a medias, comprimida: se sigue desde ahí. */
  staged: string | null;
}

/** Última importación desde un archivo de un bróker, para poder deshacerla. */
export interface BrokerImport {
  id: string;
  /** Resumen de lo que se envió: repetirlo no lo duplica. */
  digest: string;
  broker: string;
  opIds: string[];
  paymentIds: string[];
  createdAt: number;
  undone?: boolean;
}
