import "server-only";
import { z } from "zod";
import { LockTimeoutError, tables, withUserLock } from "@/lib/db";
import type { Asset } from "@/lib/db/schema/investments";
import { isISODate } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/money";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import { getFxRate } from "@/server/market";
import { getUserSettings } from "@/server/settings";
import { isNotFutureDate } from "./calc";

/** Piezas comunes a las inversiones, los tipos con campos propios y los cobros: cerrojo, validación y conversión. */

const LOCK_SCOPE = "inversiones";

/**
 * Lee, valida y escribe sin que otra petición del mismo usuario se cuele en medio
 * (sustituye a la transacción SQL). Dentro solo hay órdenes a Redis, nunca red.
 */
export async function locked<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await withUserLock(userId, LOCK_SCOPE, fn, { ttlMs: 30_000 });
  } catch (error) {
    if (error instanceof LockTimeoutError) throw new ApiError(409, tr(error.message, "Another operation is in progress. Try again in a few seconds."));
    throw error;
  }
}

export const isoDate = z
  .string({ error: () => tr("Indica la fecha.", "Enter the date.") })
  .refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn’t valid.") })
  .refine((d) => isNotFutureDate(d), { error: () => tr("La fecha no puede ser futura.", "The date can’t be in the future.") });

export const currencyCode = z
  .string()
  .transform((s) => s.trim().toUpperCase())
  .pipe(z.string().regex(/^[A-Z]{3}$/, { error: () => tr("Moneda no válida.", "Invalid currency.") }));

export const money = z.number({ error: () => tr("Indica un importe.", "Enter an amount.") }).int().positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") }).max(1e13);
export const positive = z.number().finite().positive({ error: () => tr("Debe ser mayor que cero.", "Must be greater than zero.") }).max(1e15);
export const fee = z.number().int().min(0, { error: () => tr("La comisión no puede ser negativa.", "The fee can’t be negative.") }).max(1e12);

export const notFoundAsset = () => new ApiError(404, tr("No encontramos esa inversión.", "We couldn’t find that investment."));

export async function getOwnedAsset(userId: string, assetId: string): Promise<Asset> {
  const asset = await tables.assets.get(userId, assetId);
  if (!asset) throw notFoundAsset();
  return asset;
}

export async function baseCurrencyOf(userId: string): Promise<string> {
  try {
    return (await getUserSettings(userId)).baseCurrency || "EUR";
  } catch {
    return "EUR";
  }
}

/** Cambio del día; si no hay histórico, el último conocido. */
export async function rateOn(from: string, to: string, date: string): Promise<number | null> {
  if (from === to) return 1;
  return (await getFxRate(from, to, date)) ?? (await getFxRate(from, to));
}

export const cannotConvert = (from: string, to: string) =>
  new ApiError(
    503,
    tr(`No hemos podido convertir ${from} a ${to}. Inténtalo en unos minutos.`, `We couldn’t convert ${from} to ${to}. Try again in a few minutes.`),
  );

/** Importe en moneda base con el tipo del día; si no hay tipo histórico, el último conocido. */
export async function toBaseCents(amountCents: number, currency: string, base: string, date: string): Promise<number | null> {
  if (currency === base) return amountCents;
  const rate = await rateOn(currency, base, date);
  return rate ? toCents(fromCents(amountCents, currency) * rate, base) : null;
}
