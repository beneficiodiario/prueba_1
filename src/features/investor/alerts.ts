/** Cuándo salta una alerta de precio. Puro. */

import type { PriceAlert } from "@/lib/db/schema";
import { splitFactor } from "@/features/investments/calc";
import { dateInTimeZone } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { refKey, type Quote, type SplitEvent } from "@/server/market/types";

export const MAX_ALERTS = 50;

/**
 * Precio escrito a mano: "50.000", "1.234,56" o "0,0042"; en inglés, "50,000" y "0.0042". El separador que
 * no es el decimal del idioma vale como miles si va de tres en tres y, si no, como decimal ("12.5").
 */
export function parsePrice(text: string, lang: Lang): number | null {
  const s = text.replace(/\s/g, "");
  const [decimal, group] = lang === "en" ? [".", ","] : [",", "."];
  const plain = (value: string) => (/^(\d+\.?\d*|\.\d+)$/.test(value) && Number(value) > 0 ? Number(value) : null);
  if (!s.includes(group)) return plain(s.replace(decimal, "."));
  const [whole, fraction, ...rest] = s.split(decimal);
  if (rest.length > 0) return null;
  const groups = whole.split(group);
  if (/^[1-9]\d{0,2}$/.test(groups[0]) && groups.slice(1).every((g) => /^\d{3}$/.test(g))) return plain(`${groups.join("")}.${fraction ?? ""}`);
  return fraction === undefined ? plain(s.replace(group, ".")) : null;
}

export const isReached = (alert: Pick<PriceAlert, "direction" | "price">, price: number): boolean =>
  alert.direction === "above" ? price >= alert.price : price <= alert.price;

/**
 * La alerta con sus precios en acciones de hoy: tras un split de 10 por 1, «baja a 1.000» es «baja a 100».
 * Lo guardado no se toca, como en las operaciones.
 */
export function inTodayShares(alert: PriceAlert, splits: readonly SplitEvent[]): PriceAlert {
  const factorSince = (time: number) => {
    const date = dateInTimeZone(new Date(time));
    return splitFactor(splits, { date, recordedOn: date });
  };
  const { price, createdAt, triggeredPrice, triggeredAt } = alert;
  return {
    ...alert,
    price: price / factorSince(createdAt),
    triggeredPrice: triggeredPrice !== null && triggeredAt !== null ? triggeredPrice / factorSince(triggeredAt) : triggeredPrice,
  };
}

/**
 * Alertas encendidas cuyo precio, ya en acciones de hoy, se ha alcanzado. Un precio caducado (el proveedor no responde) o en
 * otra moneda no cuenta: mejor avisar mañana que avisar de algo que quizá no ha pasado.
 */
export function reachedAlerts(alerts: readonly PriceAlert[], quotes: Record<string, Quote | null>): { alert: PriceAlert; price: number }[] {
  return alerts.flatMap((alert) => {
    const quote = quotes[refKey(alert)] ?? null;
    if (alert.triggeredAt !== null || !quote || quote.stale || quote.currency !== alert.currency) return [];
    return isReached(alert, quote.price) ? [{ alert, price: quote.price }] : [];
  });
}
