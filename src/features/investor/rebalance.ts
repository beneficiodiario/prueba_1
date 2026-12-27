/** Reparto por tipo de inversión frente al que quiere la persona. Puro: compara números suyos, no aconseja. */

import { ASSET_KINDS } from "@/features/investments/types";
import type { AssetKind } from "@/lib/db/schema";

/** Tipos que entran en el reparto. Las opciones no: lo que valen no dice cuánto arriesgan, y vendidas restan. */
export const REBALANCE_KINDS = ASSET_KINDS.filter((kind) => kind !== "option");

export type Targets = Partial<Record<AssetKind, number>>;

export const DEFAULT_BAND_POINTS = 5;

export interface RebalanceRow {
  kind: AssetKind;
  valueCents: number;
  /** Peso actual y objetivo, en % (0–100). */
  current: number;
  target: number;
  /** Puntos de diferencia: positivo si pesa de más. */
  drift: number;
  out: boolean;
  /** Lo que falta (positivo) o sobra (negativo) para volver al objetivo sin meter ni sacar dinero. */
  moveCents: number;
}

export interface Rebalance {
  rows: RebalanceRow[];
  /** Algún tipo se ha salido del margen. */
  drifted: boolean;
  /** Dinero nuevo que haría falta para volver al objetivo sin vender nada, o null si no es posible. */
  topUpCents: number | null;
}

export const targetsTotal = (targets: Targets): number => Object.values(targets).reduce((n, v) => n + (v ?? 0), 0);

export function rebalance(values: Partial<Record<AssetKind, number>>, targets: Targets, bandPoints: number): Rebalance {
  const total = Object.values(values).reduce((n, v) => n + (v ?? 0), 0);
  const kinds = [...new Set([...Object.keys(targets), ...Object.keys(values)])] as AssetKind[];
  const rows = kinds
    .map((kind): RebalanceRow => {
      const valueCents = values[kind] ?? 0;
      const target = targets[kind] ?? 0;
      const current = total > 0 ? (valueCents / total) * 100 : 0;
      const drift = current - target;
      return { kind, valueCents, current, target, drift, out: total > 0 && Math.abs(drift) > bandPoints, moveCents: Math.round((total * target) / 100) - valueCents };
    })
    .filter((r) => r.valueCents > 0 || r.target > 0)
    .sort((a, b) => b.target - a.target || b.valueCents - a.valueCents);

  // Sin vender, el tipo que más se pasa marca el tamaño que tendría que alcanzar la cartera.
  const unreachable = rows.some((r) => r.target === 0 && r.valueCents > 0);
  const needed = Math.max(total, ...rows.map((r) => (r.target > 0 ? (r.valueCents * 100) / r.target : 0)));
  return { rows, drifted: rows.some((r) => r.out), topUpCents: total === 0 || unreachable ? null : Math.round(needed - total) };
}
