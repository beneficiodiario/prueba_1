import { useMemo } from "react";
import { useHost, type AppHost } from "@/components/host/host";
import { useI18n } from "@/components/i18n/provider";
import { translator, type Lang } from "@/lib/i18n";
import type { AddWalletResponse, WalletsOverview } from "./types";

export const WALLETS_KEY = "/api/wallets";

export class ClientApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

async function request<T>(lang: Lang, url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const t = translator(lang);
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ClientApiError(t("Sin conexión. Comprueba tu red e inténtalo de nuevo.", "You’re offline. Check your connection and try again."), 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // sin cuerpo JSON
  }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; fieldErrors?: Record<string, string> };
    throw new ClientApiError(j.error ?? t("Algo ha fallado. Inténtalo de nuevo.", "Something went wrong. Please try again."), res.status, j.fieldErrors);
  }
  return json as T;
}

export type SyncedOverview = WalletsOverview & { sync?: { ok: boolean; error?: string } | { synced: number; failed: number } };

const build = (lang: Lang) => ({
  list: () => request<WalletsOverview>(lang, WALLETS_KEY),
  add: (body: { chain: string; address: string; label?: string; source: string }) =>
    request<AddWalletResponse>(lang, WALLETS_KEY, { method: "POST", body }),
  sync: (id: string) => request<SyncedOverview>(lang, `${WALLETS_KEY}/${encodeURIComponent(id)}/sync`, { method: "POST" }),
  syncAll: (staleOnly: boolean) => request<SyncedOverview>(lang, `${WALLETS_KEY}/sync`, { method: "POST", body: { staleOnly } }),
  rename: (id: string, label: string) => request<WalletsOverview>(lang, `${WALLETS_KEY}/${encodeURIComponent(id)}`, { method: "PATCH", body: { label } }),
  remove: (id: string) => request<WalletsOverview>(lang, `${WALLETS_KEY}/${encodeURIComponent(id)}`, { method: "DELETE" }),
});

const APIS = { es: build("es"), en: build("en") };

type WalletsApi = (typeof APIS)[Lang];

/** Si alguien aloja la pantalla (`src/components/host`), se pueden ver, pero no leer la cadena ni cambiarlas. */
function hostedApi(host: AppHost): WalletsApi {
  const refuse = () => Promise.reject(new ClientApiError(host.unavailable, 0));
  return { list: () => host.read(WALLETS_KEY) as Promise<WalletsOverview>, add: refuse, sync: refuse, syncAll: refuse, rename: refuse, remove: refuse };
}

/** Cliente de /api/wallets con los errores en el idioma activo (misma instancia por idioma). */
export function useWalletsApi(): WalletsApi {
  const { lang } = useI18n();
  const host = useHost();
  return useMemo(() => (host ? hostedApi(host) : APIS[lang]), [host, lang]);
}
