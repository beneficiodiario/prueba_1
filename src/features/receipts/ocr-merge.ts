import type { ParsedReceipt } from "@/lib/db/schema/receipts";
import { scoreConfidence, vatFromTable, type Certainty, type ReceiptAnalysis } from "./parser";

/**
 * Combina los análisis de varias pasadas de OCR campo a campo:
 * - total: el de mayor certeza; a igualdad, el que más pasadas coinciden; luego el primero;
 * - fecha y comercio: el valor en que más pasadas coinciden (a igualdad, el primero
 *   encontrado; para el comercio, una cadena conocida gana a un nombre genérico);
 * - hora: la que más se repite entre las pasadas que leyeron esa fecha;
 * - IVA, moneda y forma de pago: de la pasada que dio el total si los tiene, si no la primera que los tenga;
 * - líneas de producto: unión sin duplicados.
 * Función pura: se prueba en `ocr-merge.test.ts`.
 */

const RANK: Record<Certainty, number> = { high: 2, low: 1, none: 0 };

interface Vote<T> {
  value: T;
  certainty: Certainty;
  votes: number;
  first: number;
}

function pick<T>(entries: { value: T | null; certainty: Certainty }[]): { value: T | null; certainty: Certainty } {
  const votes = new Map<string, Vote<T>>();
  entries.forEach((e, i) => {
    if (e.value === null) return;
    const key = JSON.stringify(e.value);
    const v = votes.get(key);
    if (v) {
      v.votes += 1;
      if (RANK[e.certainty] > RANK[v.certainty]) v.certainty = e.certainty;
    } else {
      votes.set(key, { value: e.value, certainty: e.certainty, votes: 1, first: i });
    }
  });
  let best: Vote<T> | null = null;
  for (const v of votes.values()) {
    if (
      !best ||
      RANK[v.certainty] > RANK[best.certainty] ||
      (RANK[v.certainty] === RANK[best.certainty] && (v.votes > best.votes || (v.votes === best.votes && v.first < best.first)))
    ) {
      best = v;
    }
  }
  return best ? { value: best.value, certainty: best.certainty } : { value: null, certainty: "none" };
}

const itemKey = (d: string) => d.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function mergeAnalyses(analyses: ReceiptAnalysis[]): ReceiptAnalysis {
  if (analyses.length === 0) throw new Error("mergeAnalyses: sin análisis");
  if (analyses.length === 1) return analyses[0];

  const total = pick(analyses.map((a) => ({ value: a.parsed.totalCents, certainty: a.certainty.total })));
  // Fecha: todas las fechas válidas cuentan igual ("high"); deciden los votos y el orden.
  const date = pick(analyses.map((a) => ({ value: a.parsed.date, certainty: a.certainty.date })));
  const time = pick(analyses.filter((a) => a.parsed.date === date.value).map((a) => ({ value: a.parsed.time ?? null, certainty: "high" as Certainty })));
  const merchant = pick(analyses.map((a) => ({ value: a.parsed.merchant, certainty: a.certainty.merchant })));
  const merchantSource = analyses.find((a) => a.parsed.merchant === merchant.value && a.certainty.merchant === merchant.certainty);
  const category =
    merchantSource && merchantSource.certainty.category === "high"
      ? { value: merchantSource.parsed.categoryId, certainty: "high" as Certainty }
      : pick(analyses.map((a) => ({ value: a.parsed.categoryId, certainty: a.certainty.category })));

  // Entre las pasadas que dieron ese total, la más segura de él.
  const totalSource =
    analyses
      .filter((a) => a.parsed.totalCents === total.value)
      .sort((a, b) => RANK[b.certainty.total] - RANK[a.certainty.total])[0] ?? analyses[0];
  const firstWith = <K extends keyof ParsedReceipt>(key: K): ParsedReceipt[K] | null => {
    if (totalSource.parsed[key] !== null) return totalSource.parsed[key];
    return analyses.find((a) => a.parsed[key] !== null)?.parsed[key] ?? null;
  };
  let taxCents = firstWith("taxCents");
  if (taxCents !== null && total.value !== null && taxCents >= total.value) taxCents = null;
  // La base del cuadro de IVA puede venir de otra pasada que no leyó bien el total (y al revés).
  const vatBaseCents = pick(analyses.map((a) => ({ value: a.vatBaseCents, certainty: "high" as Certainty }))).value;
  taxCents = vatFromTable(total.value, vatBaseCents, taxCents);
  const baseCents = totalSource.baseCents ?? analyses.find((a) => a.baseCents !== null)?.baseCents ?? null;

  // Unión sin duplicados ENTRE pasadas, pero respetando las repeticiones reales dentro de una
  // misma pasada (dos "CAFE 1,50" en el ticket son dos líneas): se cuenta la n-ésima aparición.
  const seen = new Set<string>();
  const items: ParsedReceipt["items"] = [];
  for (const a of analyses) {
    const occurrences = new Map<string, number>();
    for (const item of a.parsed.items) {
      const base = itemKey(item.description);
      if (!base) continue;
      const n = (occurrences.get(base) ?? 0) + 1;
      occurrences.set(base, n);
      const key = `${base}#${n}`;
      if (seen.has(key)) continue;
      seen.add(key);
      items.push(item);
    }
  }

  const certainty: ReceiptAnalysis["certainty"] = {
    total: total.certainty,
    date: date.value ? "high" : "none",
    merchant: merchant.certainty,
    category: category.value ? category.certainty : "none",
  };
  const paymentMethod = firstWith("paymentMethod");
  const parsed: ParsedReceipt = {
    merchant: merchant.value,
    date: date.value,
    time: time.value,
    totalCents: total.value,
    taxCents,
    currency: firstWith("currency") ?? "EUR",
    categoryId: category.value,
    paymentMethod,
    items: items.slice(0, 60),
    confidence: 0,
  };
  parsed.confidence = scoreConfidence(certainty, parsed);
  return { parsed, certainty, baseCents, vatBaseCents };
}

/**
 * ¿Merece otra pasada? Solo si falta un dato clave: total fiable, fecha o comercio.
 * (Un nombre de comercio genérico no fuerza más pasadas: la mayoría de bares y
 * tiendas no son cadenas y alargaría la lectura sin necesidad.)
 */
export function needsAnotherPass(a: ReceiptAnalysis): boolean {
  return a.certainty.total !== "high" || a.parsed.date === null || a.parsed.merchant === null;
}
