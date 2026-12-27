/**
 * Inmueble de la persona: lo que vale, lo que se debe y lo que renta (`src/features/property`).
 * Importes en céntimos y del inmueble entero (el 100 %); fechas civiles "YYYY-MM-DD"; marcas de
 * tiempo en milisegundos. No se guarda la dirección: con la comunidad autónoma basta.
 */

export type PropertyKind = "home" | "rental" | "second" | "commercial" | "garage" | "land";

/** Lo que valía el inmueble un día, según la persona. */
export interface PropertyValuation {
  date: string;
  cents: number;
}

/** Hipoteca apuntada en el propio inmueble, sin gasto recurrente. */
export interface PropertyLoan {
  /** Capital pendiente el día `asOf`. Desde ahí baja solo con la cuota y el interés. */
  pendingCents: number;
  asOf: string;
  monthlyCents: number | null;
  /** Interés nominal anual en tanto por uno (0.025 = 2,5 %). */
  annualRate: number | null;
  endDate: string | null;
}

/** De dónde sale la deuda del inmueble: de un gasto recurrente que ya existe o de lo apuntado aquí. */
export type PropertyDebt = {
  /** El importe es de todos los propietarios: solo cuenta la parte de la persona. */
  shared: boolean;
} & ({ type: "recurring"; recurringId: string } | ({ type: "loan" } & PropertyLoan));

/** Lo que entra y lo que se va con el alquiler. */
export interface PropertyRental {
  monthlyRentCents: number;
  communityMonthlyCents: number;
  ibiYearlyCents: number;
  insuranceYearlyCents: number;
  /** Derramas y reparaciones. */
  repairsYearlyCents: number;
}

export interface Property {
  id: string;
  userId: string;
  name: string;
  kind: PropertyKind;
  /** Comunidad o ciudad autónoma (`REGIONS`). null = sin indicar o fuera de España. */
  region: string | null;
  /** No se puede cambiar: todos los importes del inmueble están en esta moneda. */
  currency: string;
  purchaseCents: number;
  /** Impuestos, notaría, registro, gestoría… */
  purchaseCostsCents: number;
  purchaseDate: string;
  /** Parte que es de la persona, en tanto por ciento (100 = todo). */
  ownershipPercent: number;
  /** Actualizar el último valor conocido con el índice de precios del INE, si se puede. */
  autoValue: boolean;
  /** Valores que ha puesto la persona, por fecha y como mucho uno al día. */
  valuations: PropertyValuation[];
  debt: PropertyDebt | null;
  rental: PropertyRental | null;
  createdAt: number;
  updatedAt: number;
}
