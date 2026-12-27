/**
 * Filas de las herramientas: recurrentes, gastos compartidos y colección de cartas.
 * Importes en céntimos; fechas civiles "YYYY-MM-DD"; marcas de tiempo en milisegundos.
 */

/** Los de ingreso son los cuatro últimos: `isIncome` (`src/features/recurring/calc.ts`) los distingue. "rent" es el alquiler que se paga. */
export type RecurringKind =
  | "mortgage" | "loan" | "insurance" | "rent" | "subscription" | "utility" | "other"
  | "salary" | "rental-income" | "pension" | "other-income";

/** Cada cuántas semanas o meses se repite. Un año son 12 meses. */
export interface RecurringFrequency {
  unit: "week" | "month";
  every: number;
}

/**
 * Una vez ya decidida, por su fecha prevista: apuntada, saltada o deshecha ("reopened": vuelve a estar
 * pendiente y no se apunta sola). El movimiento de una apuntada tiene por id `rec-<recurrente>-<fecha>`.
 */
export interface RecurringEntry {
  date: string;
  status: "posted" | "skipped" | "reopened";
  /** Importe con el que se apuntó. */
  amountCents?: number;
  /** Capital que bajó de la deuda: es lo que devuelve deshacerla. */
  principalCents?: number;
  /** La apuntó la aplicación, no la persona. */
  auto?: true;
}

/** Gasto o ingreso que se repite (hipoteca, seguro, suscripción, nómina…). */
export interface RecurringExpense {
  id: string;
  userId: string;
  name: string;
  kind: RecurringKind;
  /** Cuota mensual. Si no se repite cada mes, lo que supone al mes. */
  monthlyCents: number;
  /** Importe de cada vez. Solo si no se repite cada mes. */
  amountCents?: number;
  /** Falta en los de cada mes y en los anteriores a poder elegirla. */
  frequency?: RecurringFrequency;
  currency: string;
  /** Día del mes en que se carga (1-31; en meses más cortos, el último día). Por semanas no se usa: cuentan desde `startDate`. */
  chargeDay: number;
  startDate: string;
  /** Último cargo previsto. null = sin fin (seguro, suscripción). */
  endDate: string | null;
  /** Capital o saldo pendiente (hipotecas, préstamos). null = no aplica. */
  pendingCents: number | null;
  /** Interés nominal anual en tanto por uno (0.025 = 2,5 %). Sirve para separar intereses y capital. */
  annualRate: number | null;
  /** Categoría con la que se apunta el movimiento al marcar el cargo. */
  categoryId: string;
  /** Cuenta en la que se apunta el cargo. Si se borró, el cargo se apunta sin cuenta. */
  accountId?: string | null;
  note: string | null;
  /** Último mes ("YYYY-MM") apuntado antes de que existiera `log`. Ya no se escribe. */
  lastPaidMonth: string | null;
  /** "auto" = se apunta solo; "ask" = pide confirmación. Falta en los anteriores a poder elegirlo, que nunca se apuntan solos. */
  mode?: "auto" | "ask";
  /** Con "auto", primer día que se apunta solo: lo anterior pide confirmación. */
  autoFrom?: string;
  /** Lo previsto antes de este día se da por resuelto. Falta en los anteriores a `mode`: solo cuentan desde el mes en curso. */
  since?: string;
  /** Día en que se pausó. */
  pausedOn?: string | null;
  /** Veces ya decididas, de la más antigua a la más reciente. */
  log?: RecurringEntry[];
  createdAt: number;
  updatedAt: number;
}

/** Lo que los recurrentes recuerdan de cada persona, aparte de cada uno. */
export interface RecurringState {
  /** Huso IANA de su dispositivo: decide si ya es el día. Solo se guarda si algo se apunta solo. */
  timeZone?: string;
  /** Propuestas descartadas (`Suggestion.key`). */
  dismissed?: string[];
}

/**
 * Lo que alguien ha dicho desde el enlace público: que ya ha pagado su parte. Es un aviso, no un hecho:
 * solo cuenta como pagada (`paid`) cuando lo confirma quien creó el reparto.
 */
export interface SplitClaim {
  status: "pending" | "rejected";
  at: number;
}

export interface SplitParticipant {
  id: string;
  name: string;
  shareCents: number;
  /** Ya ha pagado su parte (o es la propia persona usuaria). */
  paid: boolean;
  paidAt: number | null;
  isMe: boolean;
  /** Ingreso apuntado en Movimientos al marcar que pagó. Puede apuntar a uno que ya se borró allí. */
  paymentTxId?: string | null;
  claim?: SplitClaim | null;
}

/** Enlace público de un reparto (`src/features/splits/share.ts`). Solo hay uno a la vez. */
export interface SplitLink {
  /** SHA-256 del código. El código en claro solo lo tiene quien recibe el enlace. */
  tokenHash: string;
  /** Con qué nombre sale quien pagó, el que haya querido poner. "" si ninguno. */
  payerName: string;
  /** Cómo pagarle. La ve cualquiera que tenga el enlace. */
  note: string | null;
  createdAt: number;
  expiresAt: number;
}

/** Gasto compartido: una cena, un viaje… y quién ha pagado ya su parte. */
export interface SplitExpense {
  id: string;
  userId: string;
  title: string;
  totalCents: number;
  currency: string;
  date: string;
  mode: "equal" | "custom";
  participants: SplitParticipant[];
  note: string | null;
  /** Categoría y cuenta del gasto en Movimientos. Faltan en los repartos anteriores a que se apuntaran. */
  categoryId?: string;
  accountId?: string | null;
  /** Gasto apuntado en Movimientos por el total. Puede apuntar a uno que ya se borró allí. */
  expenseTxId?: string | null;
  link?: SplitLink | null;
  createdAt: number;
  updatedAt: number;
}

export type CardGame = "pokemon";

/** Carta de la colección. Los precios no se guardan aquí: se leen (con caché) al mostrarla. */
export interface CollectionCard {
  id: string;
  userId: string;
  game: CardGame;
  /** Id de la carta en TCGdex ("swsh3-136"). */
  externalId: string;
  name: string;
  setName: string;
  number: string;
  rarity: string | null;
  /** URL base de la imagen en TCGdex (sin calidad ni extensión). */
  imageBase: string | null;
  quantity: number;
  /** Variante para el precio: normal o holo/reverse. */
  finish: "normal" | "holo";
  /** Lo que pagaste por unidad (opcional), para ver la ganancia. */
  purchaseCents: number | null;
  createdAt: number;
  updatedAt: number;
}
