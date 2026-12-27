import { describe, expect, it } from "vitest";
import type { AccountSplit, SharePeriod, Transaction } from "@/lib/db/schema";
import { FULL_SHARE, OWNER, formatShare, groupBalance, minimalDebts, parseShare, shareText, sharesOf, splitCents, withShares, type Debt } from "./shares";

const sum = (values: Iterable<number>) => [...values].reduce((a, b) => a + b, 0);

describe("porcentajes", () => {
  it("lo que falta hasta el 100 % es del titular, y sin porcentajes no hay reparto", () => {
    expect(sharesOf([{ id: "a", shareBps: 4_000 }, { id: "b", shareBps: null }, { id: "c" }])).toEqual([
      { id: OWNER, bps: 6_000 },
      { id: "a", bps: 4_000 },
      { id: "b", bps: 0 },
      { id: "c", bps: 0 },
    ]);
    expect(sharesOf([])).toBeNull();
    expect(sharesOf([{ id: "a" }, { id: "b", shareBps: null }])).toBeNull();
  });

  it("reparte hasta el último céntimo, también en negativo, y nada a quien tiene un 0 %", () => {
    const shares = [{ id: OWNER, bps: 3_334 }, { id: "a", bps: 3_333 }, { id: "b", bps: 3_333 }, { id: "cero", bps: 0 }];
    for (const total of [0, 1, 2, 3, 100, 101, 9_999, 123_456_789, 900_719_925_474_099, -1, -100, -12_345]) {
      const parts = splitCents(total, shares);
      expect(sum(parts.values()), String(total)).toBe(total);
      expect(parts.get("cero")).toBe(0);
    }
    expect([...splitCents(100, shares).values()]).toEqual([34, 33, 33, 0]);
    expect([...splitCents(-101, [{ id: OWNER, bps: 5_000 }, { id: "a", bps: 5_000 }]).values()]).toEqual([-51, -50]);
  });

  it("entiende lo que se escribe, con coma o punto, y rechaza lo que no es un porcentaje", () => {
    expect(["33,33", "33.33", "40", " 12,5 % ", "100", "0,01"].map(parseShare)).toEqual([3_333, 3_333, 4_000, 1_250, FULL_SHARE, 1]);
    for (const bad of ["", "0", "0,00", "100,01", "101", "-5", "33,333", "1e2", "abc", "1.000,5"]) expect(parseShare(bad), bad).toBeNull();
    expect([shareText(3_333, "es-ES"), shareText(1_250, "en-GB"), shareText(4_000, "es-ES"), shareText(null, "es-ES")]).toEqual(["33,33", "12.5", "40", ""]);
    for (const bps of [1, 50, 1_250, 3_333, FULL_SHARE]) expect(parseShare(shareText(bps, "es-ES"))).toBe(bps);
    expect(formatShare(3_333, "es-ES").replace(/\s/g, " ")).toBe("33,33 %");
  });

  it("cambiar el reparto no toca los días anteriores, y rectificar el mismo día no deja restos", () => {
    const first = withShares([], "2026-12-01", { a: 4_000 });
    const second = withShares(first, "2026-12-10", { a: 5_000 });
    expect(second).toEqual([{ from: "2026-12-01", shares: { a: 4_000 } }, { from: "2026-12-10", shares: { a: 5_000 } }]);
    expect(withShares(second, "2026-12-10", { a: 4_000 })).toEqual(first);
    expect(withShares(first, "2026-12-01", {})).toEqual([]);
    expect(withShares(second, "2026-12-12", {}).at(-1)).toEqual({ from: "2026-12-12", shares: {} });
  });

  it("si alguien sale hoy, otro cambio del mismo día no le quita su parte de lo de hoy", () => {
    const both = withShares([], "2026-12-10", { a: 3_000, b: 3_000 });
    const left = withShares(both, "2026-12-11", { a: 3_000 });
    expect(withShares(left, "2026-12-10", { a: 5_000 })).toEqual([...both, { from: "2026-12-11", shares: { a: 5_000 } }]);
    // También si entra otra persona con lo que ha quedado libre, o si se queda como estaba.
    expect(withShares(left, "2026-12-10", { a: 3_000, c: 3_000 })).toEqual([...both, { from: "2026-12-11", shares: { a: 3_000, c: 3_000 } }]);
    expect(withShares(left, "2026-12-10", { a: 3_000, b: 3_000 })).toEqual(both);
  });
});

describe("balance", () => {
  const TODAY = "2026-12-20";
  const tx = (amountCents: number, createdBy: string | null, extra: Partial<Transaction> = {}) => ({ kind: "expense" as const, date: "2026-12-05", amountCents, createdBy, ...extra });
  const split = (extra: Partial<AccountSplit> = {}) => ({ since: "2026-12-01", periods: [{ from: "2026-12-01", shares: { luis: 4_000 } }], settlements: [], ...extra });
  const settlement = (fromId: string | null, toId: string | null, amountCents: number, date = "2026-12-06") => ({ id: "s", fromId, toId, amountCents, date, since: "2026-12-01", createdBy: null, createdAt: 1 });

  it("cuánto ha apuntado cada persona, cuánto le tocaba y quién debe a quién", () => {
    const out = groupBalance(split(), [tx(10_000, null), tx(2_000, "luis")], [OWNER, "luis"], TODAY);
    expect(out).toEqual({
      totalCents: 12_000,
      people: [
        { id: OWNER, paidCents: 10_000, owedCents: 7_200, netCents: 2_800 },
        { id: "luis", paidCents: 2_000, owedCents: 4_800, netCents: -2_800 },
      ],
      debts: [{ fromId: "luis", toId: OWNER, amountCents: 2_800 }],
    });
  });

  it("no cuenta ingresos, gastos futuros ni los de antes de la fecha de inicio", () => {
    const rows = [tx(5_000, "luis", { kind: "income" }), tx(5_000, null, { date: "2026-12-21" }), tx(5_000, null, { date: "2026-11-30" })];
    expect(groupBalance(split(), rows, [OWNER, "luis"], TODAY)).toMatchObject({ totalCents: 0, debts: [] });
  });

  it("cada gasto se reparte con los porcentajes de su día; antes de los primeros valen esos", () => {
    const periods: SharePeriod[] = [{ from: "2026-12-01", shares: { luis: 4_000 } }, { from: "2026-12-10", shares: { luis: 1_000 } }, { from: "2026-12-15", shares: {} }];
    const rows = [tx(1_000, null, { date: "2026-11-20" }), tx(1_000, null, { date: "2026-12-09" }), tx(1_000, null, { date: "2026-12-10" }), tx(1_000, null, { date: "2026-12-16" })];
    expect(groupBalance(split({ since: "2026-11-01", periods }), rows, [OWNER, "luis"], TODAY)).toMatchObject({
      totalCents: 3_000,
      debts: [{ fromId: "luis", toId: OWNER, amountCents: 400 + 400 + 100 }],
    });
  });

  it("muchos gastos pequeños no cargan los céntimos sueltos siempre a la misma persona", () => {
    const periods = [{ from: "2026-12-01", shares: { a: 3_333, b: 3_333 } }];
    const rows = Array.from({ length: 300 }, () => tx(1, null));
    const { people } = groupBalance(split({ periods }), rows, [OWNER, "a", "b"], TODAY);
    expect(people.map((p) => p.owedCents)).toEqual([100, 100, 100]);
  });

  it("un pago marcado salda la deuda, y uno de antes de la fecha de inicio no cuenta", () => {
    const rows = [tx(10_000, null)];
    expect(groupBalance(split({ settlements: [settlement("luis", null, 4_000)] }), rows, [OWNER, "luis"], TODAY)).toMatchObject({
      people: [{ id: OWNER, paidCents: 10_000, owedCents: 6_000, netCents: 0 }, { id: "luis", paidCents: 0, owedCents: 4_000, netCents: 0 }],
      debts: [],
    });
    expect(groupBalance(split({ settlements: [settlement("luis", null, 4_000, "2026-11-30")] }), rows, [OWNER, "luis"], TODAY).debts).toHaveLength(1);
  });

  it("quien ya no está sigue en el balance solo mientras quede algo pendiente", () => {
    const rows = [tx(10_000, null)];
    const pending = groupBalance(split(), rows, [OWNER], TODAY);
    expect(pending.people.map((p) => p.id)).toEqual([OWNER, "luis"]);
    expect(pending.debts).toEqual([{ fromId: "luis", toId: OWNER, amountCents: 4_000 }]);
    expect(groupBalance(split({ settlements: [settlement("luis", null, 4_000)] }), rows, [OWNER], TODAY).people.map((p) => p.id)).toEqual([OWNER]);
  });
});

describe("liquidación mínima", () => {
  const nets = (values: Record<string, number>) => Object.entries(values).map(([id, netCents]) => ({ id, netCents }));
  const apply = (values: Record<string, number>, debts: Debt[]) => {
    const left = { ...values };
    for (const d of debts) {
      left[d.fromId] += d.amountCents;
      left[d.toId] -= d.amountCents;
    }
    return Object.values(left);
  };

  it("no mezcla a quienes ya cuadran entre sí", () => {
    // Pagando siempre el que más debe al que más se le debe saldrían 4 pagos.
    const values = { a: 600, b: 400, c: -400, d: -300, e: -300 };
    const debts = minimalDebts(nets(values));
    expect(debts).toHaveLength(3);
    expect(apply(values, debts)).toEqual([0, 0, 0, 0, 0]);
  });

  it("siempre deja a todos a cero, con importes positivos y n − 1 pagos como mucho", () => {
    let seed = 7;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    for (let i = 0; i < 200; i++) {
      const count = 2 + Math.floor(random() * 5);
      const values = Object.fromEntries(Array.from({ length: count }, (_, k) => [`p${k}`, Math.round((random() - 0.5) * 2_000)]));
      values.p0 -= sum(Object.values(values));
      const debts = minimalDebts(nets(values));
      expect(apply(values, debts).every((v) => v === 0)).toBe(true);
      expect(debts.every((d) => d.amountCents > 0 && d.fromId !== d.toId)).toBe(true);
      expect(debts.length).toBeLessThan(count);
    }
  });

  it("con mucha gente pendiente a la vez sigue cuadrando", () => {
    const values = Object.fromEntries(Array.from({ length: 14 }, (_, k) => [`p${k}`, k % 2 ? -100 * k : 100 * (k + 1)]));
    const debts = minimalDebts(nets(values));
    expect(sum(Object.values(values))).toBe(0);
    expect(apply(values, debts).every((v) => v === 0)).toBe(true);
  });

  it("sin deudas no hay pagos", () => {
    expect(minimalDebts(nets({ a: 0, b: 0 }))).toEqual([]);
  });
});
