/**
 * Modelo 721 para quien no tiene cuenta: qué importes cuentan, si toca presentarlo y por qué. El criterio
 * es el de `model721Status`; aquí se añade lo que aclara la Agencia Tributaria sobre las monedas que se
 * dejan de tener. Puro.
 * https://www.boe.es/buscar/act.php?id=BOE-A-2007-15984 (artículo 42 quater)
 */

import { INCREASE_CENTS, model721Status, THRESHOLD_CENTS } from "@/features/investor/model721";

export interface Form721Input {
  /** Criptomonedas guardadas por plataformas de fuera de España, a 31 de diciembre. */
  abroadCents: number;
  /** Valor de la última declaración; null si nunca se ha presentado. */
  lastDeclaredCents: number | null;
  /** Ya no tiene alguna moneda que declaró, y no reinvirtió todo en otras que también estén fuera. */
  gaveUpDeclared: boolean;
}

/** `threshold`: supera el límite por primera vez. `increase`: ha subido lo bastante. `gone`: dejó de tener algo declarado. */
export type Form721Reason = "threshold" | "increase" | "gone";

export interface Form721Result {
  reasons: Form721Reason[];
  /** Se compara con la última declaración y no con el límite general. */
  repeat: boolean;
  /** Valor a partir del cual tocaría (hay que superarlo, no basta con llegar). */
  limitCents: number;
  /** Lo que falta para llegar a ese valor; 0 si ya se supera. */
  marginCents: number;
}

export function form721Result({ abroadCents, lastDeclaredCents, gaveUpDeclared }: Form721Input): Form721Result {
  // Una declaración que no pasaba del límite no era obligatoria: se vuelve a mirar como la primera vez.
  const declared = lastDeclaredCents !== null && lastDeclaredCents > THRESHOLD_CENTS ? lastDeclaredCents : null;
  const repeat = declared !== null;
  const status = model721Status({ valueCents: abroadCents, lastDeclaredCents: declared, holds: true, incomplete: false });
  const reasons: Form721Reason[] = status === "file" ? [repeat ? "increase" : "threshold"] : [];
  if (repeat && (gaveUpDeclared || abroadCents === 0)) reasons.push("gone");
  const limitCents = declared === null ? THRESHOLD_CENTS : declared + INCREASE_CENTS;
  return { reasons, repeat, limitCents, marginCents: Math.max(0, limitCents - abroadCents) };
}
