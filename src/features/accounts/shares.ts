import type { AccountMember, AccountSplit, SharePeriod, Transaction } from "@/lib/db/schema";

/**
 * Porcentajes de una cuenta compartida y balance entre sus personas. Cálculos puros: se usan en el
 * servidor, en las pantallas y en los tests.
 */

/** El 100 %. Los porcentajes se guardan en centésimas de punto para que 33,33 % sea un entero. */
export const FULL_SHARE = 10_000;

/** Identifica a la persona titular entre las de su cuenta. Las demás van por el id de su acceso. */
export const OWNER = "owner";

export interface Share {
  id: string;
  bps: number;
}

type ShareRow = Pick<AccountMember, "id" | "shareBps">;

export const takenBps = (rows: readonly Pick<ShareRow, "shareBps">[]): number => rows.reduce((sum, r) => sum + (r.shareBps ?? 0), 0);

/** Titular y personas con su parte, que suman el 100 %. null si nadie tiene porcentaje: la cuenta es entera del titular. */
export function sharesOf(members: readonly ShareRow[]): Share[] | null {
  const taken = takenBps(members);
  if (taken === 0) return null;
  return [{ id: OWNER, bps: Math.max(0, FULL_SHARE - taken) }, ...members.map((m) => ({ id: m.id, bps: m.shareBps ?? 0 }))];
}

/**
 * Reparte un importe según los porcentajes sin perder ni un céntimo: los que sobran al redondear van a
 * quien más cerca se quedaba del siguiente, y nunca a quien tiene un 0 %.
 */
export function splitCents(totalCents: number, shares: readonly Share[]): Map<string, number> {
  const total = Math.abs(totalCents);
  // Separado en dos para no pasar de los enteros exactos con importes muy grandes.
  const blocks = Math.floor(total / FULL_SHARE);
  const tail = total % FULL_SHARE;
  const parts = shares.map(({ id, bps }) => ({ id, cents: blocks * bps + Math.floor((tail * bps) / FULL_SHARE), rest: (tail * bps) % FULL_SHARE }));
  let left = total - parts.reduce((sum, p) => sum + p.cents, 0);
  for (const part of [...parts].sort((a, b) => b.rest - a.rest)) {
    if (left <= 0) break;
    part.cents += 1;
    left -= 1;
  }
  return new Map(parts.map((p) => [p.id, totalCents < 0 ? -p.cents || 0 : p.cents]));
}

/** 3333 → "33,33 %"; 5000 → "50 %". */
export function formatShare(bps: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(bps / FULL_SHARE);
}

/** Lo que se escribe en el campo ("33,33", "40") → centésimas de punto. null si no es un porcentaje entre 0,01 y 100. */
export function parseShare(text: string): number | null {
  const match = /^(\d{1,3})(?:[.,](\d{1,2}))?$/.exec(text.replace(/[\s%]/g, ""));
  if (!match) return null;
  const bps = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bps >= 1 && bps <= FULL_SHARE ? bps : null;
}

/** 3333 → "33,33": el texto del campo, sin el símbolo. */
export function shareText(bps: number | null, locale: string): string {
  return bps === null ? "" : new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bps / 100);
}

// ───────────────────────── Porcentajes en el tiempo ─────────────────────────

const sameShares = (a: SharePeriod["shares"], b: SharePeriod["shares"]) =>
  Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([id, bps]) => b[id] === bps);

/**
 * Pone unos porcentajes a partir de un día. Lo anterior no cambia: los gastos viejos se quedan como se
 * repartieron. Si ya hay un cambio apuntado para después (alguien ha salido hoy y su parte cuenta hasta
 * esta noche), el nuevo empieza con él: repartir hoy otra vez borraría lo que debe quien ha salido.
 */
export function withShares(periods: readonly SharePeriod[], from: string, shares: SharePeriod["shares"]): SharePeriod[] {
  const pending = periods.at(-1)?.from ?? from;
  const start = pending > from ? pending : from;
  const kept = periods.filter((p) => p.from < start);
  const last = kept.at(-1)?.shares ?? {};
  return sameShares(last, shares) ? kept : [...kept, { from: start, shares }];
}

// ───────────────────────── Balance ─────────────────────────

export interface PersonBalance {
  id: string;
  /** Gastos que ha apuntado. */
  paidCents: number;
  /** Lo que le tocaba según su porcentaje. */
  owedCents: number;
  /** Positivo: se le debe. Negativo: debe. Ya descontado lo que se han devuelto. */
  netCents: number;
}

export interface Debt {
  fromId: string;
  toId: string;
  amountCents: number;
}

export interface GroupBalance {
  /** Primero las personas de `people`, en su orden; después, quien ya no está y tiene algo pendiente. */
  people: PersonBalance[];
  debts: Debt[];
  /** Gastos repartidos. */
  totalCents: number;
}

type BalanceExpense = Pick<Transaction, "kind" | "date" | "amountCents" | "createdBy">;

/**
 * Quién ha pagado de más y de menos. Cada gasto cuenta como pagado por quien lo apuntó y se reparte con
 * los porcentajes que valían ese día. Los ingresos no entran (no se sabe de quién era el dinero) ni lo
 * que tiene fecha futura.
 */
export function groupBalance(
  { since, periods, settlements }: Pick<AccountSplit, "since" | "periods" | "settlements">,
  transactions: readonly BalanceExpense[],
  people: readonly string[],
  today: string,
): GroupBalance {
  const rows = new Map<string, PersonBalance>();
  const row = (id: string) => {
    const found = rows.get(id) ?? { id, paidCents: 0, owedCents: 0, netCents: 0 };
    rows.set(id, found);
    return found;
  };
  people.forEach(row);

  // Se suma por periodo y se reparte una vez: repartir gasto a gasto acumularía los céntimos sueltos en la misma persona.
  const totals = new Map<SharePeriod, number>();
  for (const tx of transactions) {
    if (tx.kind !== "expense" || tx.date < since || tx.date > today) continue;
    // Antes del primer periodo valen los primeros porcentajes: el titular ha pedido contar desde más atrás.
    const period = periods.findLast((p) => p.from <= tx.date) ?? periods[0];
    if (!period || Object.keys(period.shares).length === 0) continue;
    row(tx.createdBy ?? OWNER).paidCents += tx.amountCents;
    totals.set(period, (totals.get(period) ?? 0) + tx.amountCents);
  }
  let totalCents = 0;
  for (const [{ shares }, cents] of totals) {
    totalCents += cents;
    const split = sharesOf(Object.entries(shares).map(([id, shareBps]) => ({ id, shareBps })));
    for (const [id, part] of splitCents(cents, split ?? [])) row(id).owedCents += part;
  }
  for (const r of rows.values()) r.netCents = r.paidCents - r.owedCents;
  for (const s of settlements) {
    if (s.date < since) continue;
    row(s.fromId ?? OWNER).netCents += s.amountCents;
    row(s.toId ?? OWNER).netCents -= s.amountCents;
  }

  const present = new Set(people);
  const gone = [...rows.values()].filter((r) => !present.has(r.id) && r.netCents !== 0).sort((a, b) => a.id.localeCompare(b.id));
  const all = [...people.map(row), ...gone];
  return { people: all, debts: minimalDebts(all), totalCents };
}

/** Con más personas a deber a la vez se deja de buscar el mínimo exacto (crece como 2^n). */
const MAX_EXACT = 12;

/**
 * Los pagos, los menos posibles, que dejan a todos a cero. Un grupo que cuadra entre sí no necesita
 * mezclarse con los demás, y cada grupo de n personas se salda con n − 1 pagos: cuantos más grupos,
 * menos pagos.
 */
export function minimalDebts(people: readonly Pick<PersonBalance, "id" | "netCents">[]): Debt[] {
  const open = people.filter((p) => p.netCents !== 0);
  return (open.length > MAX_EXACT ? [open] : zeroSumGroups(open)).flatMap(settleGroup);
}

type Net = Pick<PersonBalance, "id" | "netCents">;

/** Divide a las personas en el mayor número de grupos que suman cero. */
function zeroSumGroups(people: readonly Net[]): Net[][] {
  const size = 1 << people.length;
  const sums = new Array<number>(size).fill(0);
  /** Grupos a cero que caben en cada conjunto y la última persona añadida para conseguirlo. */
  const groups = new Array<number>(size).fill(0);
  const last = new Array<number>(size).fill(0);
  for (let set = 1; set < size; set++) {
    const low = 31 - Math.clz32(set & -set);
    sums[set] = sums[set & (set - 1)] + people[low].netCents;
    let best = -1;
    for (let i = 0; i < people.length; i++) {
      if (set & (1 << i) && groups[set ^ (1 << i)] > best) {
        best = groups[set ^ (1 << i)];
        last[set] = i;
      }
    }
    groups[set] = best + (sums[set] === 0 ? 1 : 0);
  }
  const out: Net[][] = [];
  let group: Net[] = [];
  for (let set = size - 1; set > 0; set ^= 1 << last[set]) {
    if (sums[set] === 0) {
      group = [];
      out.push(group);
    }
    group.push(people[last[set]]);
  }
  return out;
}

/** El que más debe paga al que más se le debe, hasta que no queda nada. */
function settleGroup(group: readonly Net[]): Debt[] {
  const bySize = (sign: 1 | -1) =>
    group
      .filter((p) => p.netCents * sign > 0)
      .map((p) => ({ id: p.id, cents: Math.abs(p.netCents) }))
      .sort((a, b) => b.cents - a.cents);
  const debtors = bySize(-1);
  const creditors = bySize(1);
  const out: Debt[] = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amountCents = Math.min(debtors[d].cents, creditors[c].cents);
    out.push({ fromId: debtors[d].id, toId: creditors[c].id, amountCents });
    debtors[d].cents -= amountCents;
    creditors[c].cents -= amountCents;
    if (debtors[d].cents === 0) d++;
    if (creditors[c].cents === 0) c++;
  }
  return out;
}
