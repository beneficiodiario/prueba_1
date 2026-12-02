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

async function request<T>(url: string, init?: { method?: string; body?: unknown }): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: init?.method ?? "GET",
      headers: init?.body !== undefined ? { "Content-Type": "application/json" } : undefined,
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ClientApiError("Sin conexión. Comprueba tu red e inténtalo de nuevo.", 0);
  }
  let json: unknown = null;
  try {
    json = await res.json();
  } catch {
    // sin cuerpo JSON
  }
  if (!res.ok) {
    const j = (json ?? {}) as { error?: string; fieldErrors?: Record<string, string> };
    throw new ClientApiError(j.error ?? "Algo ha fallado. Inténtalo de nuevo.", res.status, j.fieldErrors);
  }
  return json as T;
}

export type SyncedOverview = WalletsOverview & { sync?: { ok: boolean; error?: string } | { synced: number; failed: number } };

export const walletsApi = {
  list: () => request<WalletsOverview>(WALLETS_KEY),
  add: (body: { chain: string; address: string; label?: string; source: string }) =>
    request<AddWalletResponse>(WALLETS_KEY, { method: "POST", body }),
  sync: (id: string) => request<SyncedOverview>(`${WALLETS_KEY}/${encodeURIComponent(id)}/sync`, { method: "POST" }),
  syncAll: (staleOnly: boolean) => request<SyncedOverview>(`${WALLETS_KEY}/sync`, { method: "POST", body: { staleOnly } }),
  rename: (id: string, label: string) => request<WalletsOverview>(`${WALLETS_KEY}/${encodeURIComponent(id)}`, { method: "PATCH", body: { label } }),
  remove: (id: string) => request<WalletsOverview>(`${WALLETS_KEY}/${encodeURIComponent(id)}`, { method: "DELETE" }),
};
