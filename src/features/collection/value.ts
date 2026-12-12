import type { CollectionCard } from "@/lib/db/schema";

/** Valoración pura de la colección (sin servidor: se usa en la página y en los tests). */

export interface PriceLike {
  floor: number | null;
  avg: number | null;
  trend: number | null;
  avg30: number | null;
  updatedAt: string | null;
}

export interface CollectionRow {
  card: Omit<CollectionCard, "userId">;
  /** Precios por unidad en céntimos de euro; null = sin dato. */
  floorCents: number | null;
  avgCents: number | null;
  trendCents: number | null;
  totalFloorCents: number | null;
  totalAvgCents: number | null;
  /** Ganancia frente a lo pagado (a precio medio). */
  gainCents: number | null;
  priceUpdatedAt: string | null;
  /** El precio es de la otra variante porque la elegida no tiene datos. */
  fallbackFinish: boolean;
}

const toCents = (eur: number | null) => (eur === null ? null : Math.round(eur * 100));

export function valueOf(
  card: CollectionCard,
  prices: { normal: PriceLike | null; holo: PriceLike | null } | null,
): CollectionRow {
  const preferred = card.finish === "holo" ? prices?.holo : prices?.normal;
  const other = card.finish === "holo" ? prices?.normal : prices?.holo;
  const p = preferred ?? other ?? null;
  const floorCents = toCents(p?.floor ?? null);
  // Sin media se usa la tendencia (cartas con pocas ventas).
  const avgCents = toCents(p?.avg ?? p?.trend ?? null);
  const rest: Omit<CollectionCard, "userId"> & { userId?: string } = { ...card };
  delete rest.userId;
  return {
    card: rest,
    floorCents,
    avgCents,
    trendCents: toCents(p?.trend ?? null),
    totalFloorCents: floorCents === null ? null : floorCents * card.quantity,
    totalAvgCents: avgCents === null ? null : avgCents * card.quantity,
    gainCents: avgCents === null || card.purchaseCents === null ? null : (avgCents - card.purchaseCents) * card.quantity,
    priceUpdatedAt: p?.updatedAt ?? null,
    fallbackFinish: !preferred && Boolean(other),
  };
}

export function collectionTotals(rows: CollectionRow[]) {
  let floorCents = 0;
  let avgCents = 0;
  let paidCents = 0;
  let count = 0;
  let unpriced = 0;
  for (const r of rows) {
    count += r.card.quantity;
    if (r.totalAvgCents === null) unpriced++;
    floorCents += r.totalFloorCents ?? 0;
    avgCents += r.totalAvgCents ?? 0;
    paidCents += (r.card.purchaseCents ?? 0) * r.card.quantity;
  }
  return { floorCents, avgCents, paidCents, count, distinct: rows.length, unpriced };
}
