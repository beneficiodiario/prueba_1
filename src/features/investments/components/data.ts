"use client";

import useSWR, { type SWRConfiguration } from "swr";
import { useReader } from "@/components/host/host";
import type { AssetSearchResult } from "@/server/market/types";
import type { ChartRange, Portfolio, PricePreview, SeriesResponse } from "../types";

/** Error de API con el mensaje (ya en su idioma) que devuelve el servidor; vacío si no trae ninguno. */
export class FetchError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

export async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { Accept: "application/json" }, cache: "no-store" });
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    const b = (body ?? {}) as { error?: string; fieldErrors?: Record<string, string> };
    throw new FetchError(b.error ?? "", res.status, b.fieldErrors);
  }
  return body as T;
}

export const SUMMARY_URL = "/api/investments/summary";

/**
 * Cada cuánto se refresca la cartera en vivo. Cada consulta cuesta unas 4–5 órdenes de
 * Redis (más la sesión); con 2 minutos, una pestaña abierta 2 h al día son ~300 órdenes,
 * holgado frente al presupuesto de 500.000 al mes. Las cotizaciones caducan a los 60 s:
 * cada consulta trae precios nuevos.
 */
export const PORTFOLIO_REFRESH_MS = 120_000;

/** Cartera en vivo: se refresca cada 2 minutos y se pausa con la pestaña oculta. */
export function usePortfolio(initial: Portfolio) {
  return useSWR<Portfolio>(SUMMARY_URL, useReader(fetchJson), {
    fallbackData: initial,
    refreshInterval: PORTFOLIO_REFRESH_MS,
    dedupingInterval: 10_000,
    refreshWhenHidden: false,
    revalidateOnFocus: true,
    revalidateOnMount: false,
    keepPreviousData: true,
  });
}

export function useValueSeries(range: ChartRange, assetId?: string, config?: SWRConfiguration<SeriesResponse>) {
  const url = `/api/investments/series?range=${range}${assetId ? `&assetId=${encodeURIComponent(assetId)}` : ""}`;
  return useSWR<SeriesResponse>(url, useReader(fetchJson), {
    keepPreviousData: true,
    revalidateOnFocus: false,
    refreshInterval: 10 * 60_000,
    refreshWhenHidden: false,
    ...config,
  });
}

export type SearchGroup = "crypto" | "stock" | "funds" | "other";

export function searchUrl(group: Exclude<SearchGroup, "other">, q: string): string {
  return `/api/market/search?kind=${group}&q=${encodeURIComponent(q)}`;
}

export function useAssetSearch(group: SearchGroup, q: string) {
  const key = group === "other" ? null : searchUrl(group, q);
  return useSWR<AssetSearchResult[]>(key, useReader(fetchJson), { keepPreviousData: true, revalidateOnFocus: false, dedupingInterval: 60_000 });
}

export function pricePreviewUrl(p: {
  asset: Pick<AssetSearchResult, "provider" | "providerId">;
  date: string;
  currency: string;
  amountCents?: number | null;
  units?: number | null;
  feeCents?: number | null;
  side?: "buy" | "sell";
}): string {
  const sp = new URLSearchParams({ provider: p.asset.provider, id: p.asset.providerId, date: p.date, currency: p.currency });
  if (p.amountCents) sp.set("amount", String(p.amountCents));
  else if (p.units) sp.set("units", String(p.units));
  if (p.feeCents) sp.set("fee", String(p.feeCents));
  if (p.side === "sell") sp.set("side", "sell");
  return `/api/market/price?${sp.toString()}`;
}

export function usePricePreview(url: string | null) {
  return useSWR<PricePreview, FetchError>(url, useReader(fetchJson), { keepPreviousData: true, revalidateOnFocus: false, shouldRetryOnError: false });
}
