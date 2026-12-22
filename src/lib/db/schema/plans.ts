/** Planes de pago y lo que guardan las herramientas de Investor. */

import type { AssetKind, PriceProvider } from "./investments";

/** Un pago de 12 meses de Investor. Las fechas que cubre salen de `planPeriods`: así, devolver uno no descuadra los demás. */
export interface PlanPayment {
  id: string;
  /** Identificador del cobro en Stripe, para reconocer una devolución. */
  paymentIntent: string | null;
  amountCents: number;
  paidAt: number;
}

/** Un informe de la renta comprado. */
export interface TaxReportPayment extends PlanPayment {
  /** Ejercicio que cubre (2026). */
  year: number;
}

/** Lo que ha pagado una persona (`u:<userId>:plan`). Sin fila: plan gratis. */
export interface PlanRecord {
  payments: PlanPayment[];
  taxReports: TaxReportPayment[];
  /** Idioma en el que compró: el de los correos sobre su plan. */
  lang?: "es" | "en";
  /** Último día de plan del que ya se ha avisado que se acaba. */
  remindedFor?: string;
}

export type AlertDirection = "above" | "below";

/** Alerta de precio: avisa una vez y queda apagada hasta que se vuelve a encender. */
export interface PriceAlert {
  id: string;
  userId: string;
  provider: Exclude<PriceProvider, "manual">;
  providerId: string;
  kind: AssetKind;
  symbol: string;
  name: string;
  logoUrl: string | null;
  direction: AlertDirection;
  /** Precio que la dispara, en `currency` (la moneda en la que cotiza). */
  price: number;
  currency: string;
  /** Cuándo saltó y a qué precio, o null si sigue vigilando. */
  triggeredAt: number | null;
  triggeredPrice: number | null;
  createdAt: number;
  updatedAt: number;
}

/** Ajustes de las herramientas de Investor (`u:<userId>:investor`). */
export interface InvestorSettings {
  /** Reparto que quiere la persona, en % enteros que suman 100. null: sin definir. */
  targets: Partial<Record<AssetKind, number>> | null;
  /** Puntos que puede desviarse cada tipo antes de avisar. */
  bandPoints: number;
  /** Ya se ha avisado de la desviación actual; vuelve a false al entrar en la banda. */
  driftNotified: boolean;
  /** Criptos que guarda una plataforma de fuera de España (ids de activo), para el modelo 721. */
  foreignAssetIds: string[];
  /** Valor en euros (céntimos) de la última declaración 721 presentada, o null si nunca. */
  lastDeclared721Cents: number | null;
  /** Avisos del 721 enviados para un ejercicio. */
  notified721?: { year: number; count: number };
  updatedAt: number;
}
