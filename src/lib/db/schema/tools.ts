/**
 * Filas de las herramientas: gastos recurrentes, gastos compartidos y colección de cartas.
 * Importes en céntimos; fechas civiles "YYYY-MM-DD"; marcas de tiempo en milisegundos.
 */

export type RecurringKind = "mortgage" | "loan" | "insurance" | "rent" | "subscription" | "utility" | "other";

/** Gasto que se repite cada mes (hipoteca, préstamo, seguro, suscripción…). */
export interface RecurringExpense {
  id: string;
  userId: string;
  name: string;
  kind: RecurringKind;
  /** Cuota mensual. */
  monthlyCents: number;
  currency: string;
  /** Día del mes en que se carga (1-31; en meses más cortos, el último día). */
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
  /** Último mes ("YYYY-MM") cuyo cargo ya se apuntó como movimiento. */
  lastPaidMonth: string | null;
  createdAt: number;
  updatedAt: number;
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
