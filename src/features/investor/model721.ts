/**
 * Modelo 721: declaración informativa de criptomonedas en el extranjero. Puro.
 *
 * Obliga a quien a 31 de diciembre tenga más de 50.000 € en criptomonedas guardadas por plataformas de
 * fuera de España. Se presenta del 1 de enero al 31 de marzo siguientes, y en años sucesivos solo si el
 * valor sube más de 20.000 € respecto a la última declaración (o si se deja de tener lo declarado).
 * https://www.boe.es/buscar/doc.php?id=BOE-A-2023-17429
 */

import type { ISODate } from "@/lib/dates";

export const THRESHOLD_CENTS = 50_000_00;
export const INCREASE_CENTS = 20_000_00;

export interface Model721Period {
  /** Ejercicio que se declara. */
  year: number;
  /** Día en que se mira el valor. */
  valuedOn: ISODate;
  deadline: ISODate;
  /** El plazo está abierto. Si no, el año aún no ha acabado y el valor es el de hoy. */
  open: boolean;
}

/** De enero a marzo toca el año anterior; el resto del año, cómo va el actual. */
export function model721Period(today: ISODate): Model721Period {
  const current = Number(today.slice(0, 4));
  const open = today.slice(5) <= "03-31";
  const year = open ? current - 1 : current;
  return { year, valuedOn: open ? `${year}-12-31` : today, deadline: `${year + 1}-03-31`, open };
}

export type Model721Status = "below" | "file" | "unchanged" | "gone" | "unknown";

export interface Model721Holdings {
  valueCents: number;
  lastDeclaredCents: number | null;
  /** Queda algo de lo guardado fuera. */
  holds: boolean;
  /** Falta el precio de alguna: el valor real es mayor. */
  incomplete: boolean;
}

/**
 * Qué toca con lo que hay fuera. `unchanged`: ya se declaró y no ha subido lo bastante para repetirlo.
 * `gone`: se declaró y ya no queda nada, y eso también se comunica. `unknown`: sin todos los precios no
 * se puede asegurar que no toque.
 */
export function model721Status({ valueCents, lastDeclaredCents, holds, incomplete }: Model721Holdings): Model721Status {
  if (lastDeclaredCents !== null && !holds) return "gone";
  if (lastDeclaredCents !== null ? valueCents - lastDeclaredCents > INCREASE_CENTS : valueCents > THRESHOLD_CENTS) return "file";
  if (incomplete) return "unknown";
  return lastDeclaredCents !== null ? "unchanged" : "below";
}

/** Avisos con el plazo abierto: uno al empezar y otro en marzo, por si se dejó para el final. */
export function model721NoticesDue(today: ISODate): number {
  return today.slice(5) > "03-31" ? 0 : today.slice(5) >= "03-10" ? 2 : 1;
}
