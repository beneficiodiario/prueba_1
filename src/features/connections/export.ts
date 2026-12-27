import type { BrokerImport, Connection, ConnectionProblem, ConnectionProvider, ConnectionReview, ConnectionState } from "@/lib/db/schema";

/**
 * Las conexiones en la exportación de datos: qué hay conectado y lo que se recuerda de cada una. La clave no sale: ni
 * siquiera llega a `ExportSource`.
 */
export interface ConnectionExport {
  id: string;
  provider: ConnectionProvider;
  lastReadAt: string | null;
  lastTryAt: string | null;
  problem: ConnectionProblem | null;
  /** Operaciones y cobros traídos (los que quedan están en `investments`). */
  read: number;
  /** Unidades que el proveedor dice que hay. */
  holdings: { assetId: string; asset: string | null; units: number; unitCost: number | null; currency: string }[];
  /** Lo que falta por decidir. */
  pending: ConnectionReview[];
  createdAt: string | null;
}

export interface BrokerImportExport {
  broker: string;
  operations: number;
  payments: number;
  createdAt: string | null;
}

const iso = (ms: number | null) => (ms ? new Date(ms).toISOString() : null);

export function exportConnections(connections: readonly Connection[], states: readonly ConnectionState[], assets: readonly { id: string; name: string }[]): ConnectionExport[] {
  return [...connections]
    .sort((a, b) => a.createdAt - b.createdAt)
    .map(({ id, provider, lastReadAt, lastTryAt, problem, createdAt }) => {
      const state = states.find((s) => s.id === id);
      const names = new Map([...(state?.drafts ?? []), ...assets].map((a) => [a.id, a.name]));
      return {
        id,
        provider,
        lastReadAt: iso(lastReadAt),
        lastTryAt: iso(lastTryAt),
        problem,
        read: state?.seen.length ?? 0,
        holdings: (state?.holdings ?? []).map((h) => ({ assetId: h.assetId, asset: names.get(h.assetId) ?? null, units: h.units, unitCost: h.cost, currency: h.currency })),
        pending: state?.reviews ?? [],
        createdAt: iso(createdAt),
      };
    });
}

export const exportBrokerImport = (last: BrokerImport | null): BrokerImportExport | null =>
  last && !last.undone ? { broker: last.broker, operations: last.opIds.length, payments: last.paymentIds.length, createdAt: iso(last.createdAt) } : null;
