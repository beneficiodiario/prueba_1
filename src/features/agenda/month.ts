import { addMonths, monthKey, type ISODate } from "@/lib/dates";
import type { AccountForecast } from "./forecast";
import type { AgendaEvent } from "./types";

/** Lo que enseña la agenda de un mes. Puro: sin servidor. */

/** Hasta dónde se puede mirar desde el mes en curso. */
export const MONTHS_BACK = 24;
export const MONTHS_AHEAD = 24;

export interface Agenda {
  /** Lo del mes, por orden. */
  events: AgendaEvent[];
  /** Todo lo que espera confirmación, sea del mes que sea. */
  pending: AgendaEvent[];
  /** Lo del mes en la moneda principal, sin contar lo saltado. */
  totals: { incomeCents: number; expenseCents: number; approximate: boolean };
  /** null en un mes que ya pasó o si no hay cuentas. */
  forecast: { accounts: AccountForecast[]; unassigned: number; until: ISODate } | null;
  hasAccounts: boolean;
  /** Alguna fuente ha fallado: puede faltar algo. */
  incomplete: boolean;
}

/** Orden de la agenda. */
export const byDate = (a: AgendaEvent, b: AgendaEvent) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title);

/** Mes pedido en la dirección, o el de hoy si falta, no vale o queda demasiado lejos. */
export function agendaMonth(requested: string | null, today: ISODate): { month: string; min: string; max: string } {
  const min = monthKey(addMonths(today, -MONTHS_BACK));
  const max = monthKey(addMonths(today, MONTHS_AHEAD));
  const valid = requested !== null && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested) && requested >= min && requested <= max;
  return { month: valid ? requested : monthKey(today), min, max };
}
