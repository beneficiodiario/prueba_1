/**
 * Tipos de las filas que guarda la aplicación (Upstash Redis).
 * Cada usuario tiene sus propias "tablas": un hash por tabla, con el id de la fila
 * como campo y la fila en JSON como valor (ver `src/lib/db/index.ts`).
 * Las marcas de tiempo son números (milisegundos desde 1970), no objetos Date.
 */

/** Preferencias por usuario (una por usuario; se crea al primer acceso). */
export interface UserSettings {
  userId: string;
  /** Moneda en la que se muestran totales y patrimonio. */
  baseCurrency: string;
  locale: string;
  /** Consentimiento para enviar la imagen del ticket a un servicio de IA (si está configurado). */
  aiOcrConsent: boolean;
  onboardingDone: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TransactionKind = "expense" | "income";
export type PaymentMethod = "card" | "cash" | "transfer" | "bizum" | "direct_debit" | "other";

/** Gasto o ingreso. Importes en unidades menores (céntimos), siempre positivos. */
export interface Transaction {
  id: string;
  userId: string;
  kind: TransactionKind;
  amountCents: number;
  currency: string;
  /** Fecha civil "YYYY-MM-DD". */
  date: string;
  /** Hora de la compra, "HH:MM" (no la de apuntarla). Null si no se sabe; falta en los movimientos anteriores a guardarla. */
  time?: string | null;
  /** Id de categoría: slug de `DEFAULT_CATEGORIES` o id de una categoría personalizada. */
  categoryId: string;
  merchant: string | null;
  note: string | null;
  paymentMethod: PaymentMethod | null;
  /** IVA u otro impuesto incluido en el importe (céntimos). */
  taxCents: number | null;
  /** Ticket del que se extrajo. */
  receiptId: string | null;
  /** Cuenta de la que sale o en la que entra el dinero. Falta en los movimientos anteriores a las cuentas. */
  accountId?: string | null;
  /**
   * Quién lo apuntó en una cuenta compartida: id de su `AccountMember`. Falta (o null) si fue
   * la persona titular. No es un id de usuario: cuando esa persona sale de la cuenta, no señala a nadie.
   */
  createdBy?: string | null;
  /** Etiquetas (`Tag.id`) de la persona titular. Falta si no lleva ninguna. */
  tagIds?: string[];
  createdAt: number;
  updatedAt: number;
}

/** Última importación de un CSV: lo justo para deshacerla. Sus movimientos tienen por id `<id>-<n>`. */
export interface ImportBatch {
  id: string;
  /** Movimientos que creó. */
  count: number;
  accountId: string | null;
  /** Lo que se sumó al saldo inicial de la cuenta por los movimientos que ya incluía (0 si ninguno). */
  openingDeltaCents: number;
  /** Huella de lo enviado: dice si un reintento pide lo mismo. */
  digest: string;
  /** Ya deshecha. Se conserva para que una pantalla abierta de antes no la repita. */
  undone?: true;
  createdAt: number;
}

/** Categoría creada por el usuario (las predefinidas viven en `src/lib/categories.ts`). */
export interface CustomCategory {
  id: string;
  userId: string;
  kind: TransactionKind;
  name: string;
  /** Clave de icono (ver `CATEGORY_ICON_KEYS`). */
  icon: string;
  color: string;
  createdAt: number;
}

/** Presupuesto mensual por categoría (uno por usuario y categoría). */
export interface Budget {
  id: string;
  userId: string;
  categoryId: string;
  monthlyLimitCents: number;
  currency: string;
  createdAt: number;
  updatedAt: number;
}
