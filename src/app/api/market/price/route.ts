import { z } from "zod";
import { isISODate } from "@/lib/dates";
import { toCents } from "@/lib/money";
import { amountFromUnits, InvestmentCalcError, isNotFutureDate, unitsFromAmount } from "@/features/investments/calc";
import type { PricePreview } from "@/features/investments/types";
import { ApiError, handleApi, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { fxKey, getHistoricalPrice, getMarketData, isValidProviderId, refKey, type AssetRef } from "@/server/market";
import { assertRateLimit } from "@/server/rate-limit";
import { requireApiUser } from "@/server/session";

const querySchema = z
  .object({
    provider: z.enum(["coingecko", "yahoo"], { error: () => tr("Proveedor no válido.", "Invalid provider.") }),
    id: z.string().trim().min(1).max(80),
    date: z
      .string()
      .refine(isISODate, { error: () => tr("Fecha no válida.", "Invalid date.") })
      .refine((d) => isNotFutureDate(d), { error: () => tr("La fecha no puede ser futura.", "The date can’t be in the future.") }),
    amount: z.coerce.number().int().positive().max(1e13).optional(),
    units: z.coerce.number().positive().finite().optional(),
    fee: z.coerce.number().int().min(0).max(1e12).default(0),
    side: z.enum(["buy", "sell"]).default("buy"),
    currency: z
      .string()
      .default("EUR")
      .transform((s) => s.toUpperCase())
      .pipe(z.string().regex(/^[A-Z]{3}$/, { error: () => tr("Moneda no válida.", "Invalid currency.") })),
  })
  .refine((v) => isValidProviderId(v.provider, v.id), { error: () => tr("Activo no válido.", "Invalid asset."), path: ["id"] });

/** Un precio histórico en frío puede encadenar respaldos de varios proveedores. */
export const maxDuration = 30;

/**
 * GET /api/market/price?provider=&id=&date=&amount=<céntimos>&currency=EUR[&fee=][&units=]
 * Precio del activo ese día, unidades que corresponden al importe y lo que valdrían hoy.
 * Coste en Redis: 1 lectura del histórico + 1 MGET (cotización y cambios) + escrituras de lo refrescado.
 */
export const GET = handleApi(async (req) => {
  const user = await requireApiUser();
  await assertRateLimit(`market-price:${user.id}`, { limit: 90, windowMs: 60_000, shared: false });
  const sp = new URL(req.url).searchParams;
  const q = parseOrThrow(querySchema, {
    provider: sp.get("provider"),
    id: sp.get("id"),
    date: sp.get("date"),
    amount: sp.get("amount") || undefined,
    units: sp.get("units") || undefined,
    fee: sp.get("fee") || undefined,
    side: sp.get("side") || undefined,
    currency: sp.get("currency") || undefined,
  });
  const ref: AssetRef = { provider: q.provider, providerId: q.id };

  const hist = await getHistoricalPrice(ref, q.date);
  if (!hist) {
    throw new ApiError(
      404,
      tr("No hay precio de mercado para esa fecha. Puedes escribirlo a mano.", "There’s no market price for that date. You can enter it yourself."),
    );
  }

  // Cotización actual y los dos cambios en una sola lectura de la caché.
  const market = await getMarketData({
    quotes: [ref],
    fx: [
      { from: q.currency, to: hist.currency, date: q.date },
      { from: hist.currency, to: q.currency },
    ],
  });
  const fxRate = market.fx[fxKey(q.currency, hist.currency, q.date)] ?? null;
  const fxNow = market.fx[fxKey(hist.currency, q.currency)] ?? null;
  const current = market.quotes[refKey(ref)] ?? null;

  let units: number | null = null;
  let amountCents: number | null = q.amount ?? null;
  if (fxRate) {
    try {
      if (q.amount !== undefined) {
        units = unitsFromAmount({ side: q.side, amountCents: q.amount, feeCents: q.fee, currency: q.currency, unitPrice: hist.price, fxRate }, currentLang());
      } else if (q.units !== undefined) {
        units = q.units;
        amountCents = amountFromUnits({ side: q.side, units, feeCents: q.fee, currency: q.currency, unitPrice: hist.price, fxRate }, currentLang());
      }
    } catch (error) {
      if (error instanceof InvestmentCalcError) {
        throw new ApiError(400, error.message, error.field ? { [error.field]: error.message } : undefined);
      }
      throw error;
    }
  }

  let currentValueCents: number | null = null;
  let changeRatio: number | null = null;
  if (units !== null && current && fxNow) {
    const priceInQuote = current.currency === hist.currency ? current.price : null;
    if (priceInQuote !== null) {
      currentValueCents = toCents(units * priceInQuote * fxNow, q.currency);
      if (amountCents) changeRatio = currentValueCents / amountCents - 1;
    }
  }

  const preview: PricePreview = {
    date: hist.date,
    unitPrice: hist.price,
    priceCurrency: hist.currency,
    currency: q.currency,
    fxRate,
    units,
    currentPrice: current?.price ?? null,
    currentValueCents,
    amountCents,
    changeRatio,
  };
  return preview;
});
