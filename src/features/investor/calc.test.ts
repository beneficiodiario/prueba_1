import { describe, expect, it } from "vitest";
import type { CalcOp } from "@/features/investments/calc";
import { ASSET_KINDS } from "@/features/investments/types";
import type { PriceAlert } from "@/lib/db/schema";
import { inTodayShares, parsePrice, reachedAlerts } from "./alerts";
import { simulateBenchmark } from "./benchmark";
import { expectedDividends, receivedDividends } from "./dividends";
import { checkRebuy, runFifo } from "./fifo";
import { alertsMessage, driftMessage, model721Message, planEndingMessage } from "./messages";
import { model721NoticesDue, model721Period, model721Status } from "./model721";
import { REBALANCE_KINDS, rebalance } from "./rebalance";

let n = 0;
const op = (side: "buy" | "sell", date: string, units: number, cents: number): CalcOp => ({
  id: `op${++n}`, side, date, units, amountCents: cents, baseAmountCents: cents, currency: "EUR", unitPrice: 1, fxRate: 1, feeCents: 0,
});

describe("FIFO", () => {
  it("vende primero lo más antiguo y reparte el coste sin perder céntimos", () => {
    const ops = [op("buy", "2024-01-10", 3, 100_00), op("buy", "2024-06-10", 3, 200_00), op("sell", "2025-02-01", 1, 50_00), op("sell", "2025-03-01", 4, 300_00), op("sell", "2025-04-01", 1, 80_00)];
    const { sales, open } = runFifo(ops);
    expect(sales.map((s) => s.costCents)).toEqual([33_33, 66_67 + 133_33, 66_67]);
    expect(sales.map((s) => s.gainCents)).toEqual([16_67, 100_00, 13_33]);
    expect(sales[1].lots.map((l) => [l.date, l.units])).toEqual([["2024-01-10", 2], ["2024-06-10", 2]]);
    expect(sales.reduce((s, x) => s + x.costCents, 0)).toBe(300_00);
    expect(open).toEqual([]);
  });

  it("no depende del orden en que se apuntan: el mismo día, las compras van antes", () => {
    const sell = op("sell", "2025-01-05", 2, 30_00);
    const buy = op("buy", "2025-01-05", 2, 20_00);
    expect(runFifo([sell, buy]).sales[0]).toMatchObject({ gainCents: 10_00, missingUnits: 0 });
  });

  it("señala las unidades vendidas que no salen de ninguna compra", () => {
    const { sales } = runFifo([op("buy", "2025-01-01", 1, 10_00), op("sell", "2025-02-01", 3, 60_00)]);
    expect(sales[0]).toMatchObject({ costCents: 10_00, missingUnits: 2 });
  });

  it("los restos de coma flotante no crean lotes fantasma con la fecha de otra compra", () => {
    const { sales, open } = runFifo([op("buy", "2020-01-01", 0.1, 10_00), op("buy", "2021-01-01", 0.2, 20_00), op("buy", "2025-01-01", 1, 100_00), op("sell", "2025-02-01", 0.3, 1), op("sell", "2025-03-01", 1, 1)]);
    expect(sales.map((s) => s.lots.map((l) => l.date))).toEqual([["2020-01-01", "2021-01-01"], ["2025-01-01"]]);
    expect(sales.map((s) => s.costCents)).toEqual([30_00, 100_00]);
    expect(open).toEqual([]);
  });

  it("lo que queda suma lo que costó", () => {
    const { open } = runFifo([op("buy", "2025-01-01", 3, 100_00), op("sell", "2025-02-01", 2, 90_00)]);
    expect(open).toMatchObject([{ units: 1, costCents: 33_33 }]);
  });
});

describe("regla de los dos meses", () => {
  const check = (kind: "stock" | "crypto", ops: CalcOp[], today = "2026-01-01") => checkRebuy(kind, runFifo(ops).sales[0], ops, today);

  it("avisa si se recompró dentro de dos meses, solo en valores cotizados y con pérdidas", () => {
    const loss = [op("buy", "2025-01-01", 10, 100_00), op("sell", "2025-06-01", 10, 50_00), op("buy", "2025-07-15", 10, 45_00)];
    expect(check("stock", loss)).toEqual({ rebought: true, openUntil: null });
    expect(check("crypto", loss).rebought).toBe(false);
    const gain = [op("buy", "2025-01-01", 10, 10_00), op("sell", "2025-06-01", 10, 50_00), op("buy", "2025-07-15", 10, 45_00)];
    expect(check("stock", gain).rebought).toBe(false);
    expect(check("stock", [op("buy", "2025-01-01", 10, 100_00), op("sell", "2025-06-01", 10, 50_00), op("buy", "2025-08-02", 10, 45_00)]).rebought).toBe(false);
  });

  it("lo comprado poco antes solo cuenta si sigue en cartera", () => {
    expect(check("stock", [op("buy", "2025-05-01", 10, 100_00), op("sell", "2025-06-01", 10, 50_00)]).rebought).toBe(false);
    expect(check("stock", [op("buy", "2025-01-01", 10, 100_00), op("buy", "2025-05-01", 5, 40_00), op("sell", "2025-06-01", 10, 50_00)]).rebought).toBe(true);
  });

  it("lo recomprado y vendido dentro del mismo año no aplaza la pérdida; lo que pasa de año, sí", () => {
    const sold = [op("buy", "2025-05-01", 10, 100_00), op("sell", "2025-05-20", 5, 30_00), op("sell", "2025-06-05", 5, 30_00)];
    expect(runFifo(sold).sales.map((s) => checkRebuy("stock", s, sold, "2026-06-01").rebought)).toEqual([false, false]);
    const later = [op("buy", "2025-01-01", 10, 100_00), op("sell", "2025-12-20", 10, 50_00), op("buy", "2026-01-10", 10, 45_00), op("sell", "2026-01-20", 10, 46_00)];
    expect(check("stock", later, "2026-06-01").rebought).toBe(true);
  });

  it("dice hasta cuándo recomprar haría que no contara", () => {
    expect(check("stock", [op("buy", "2025-01-01", 1, 100_00), op("sell", "2025-12-20", 1, 50_00)]).openUntil).toBe("2026-02-20");
  });
});

describe("índice", () => {
  const prices = [{ date: "2025-01-01", price: 10 }, { date: "2025-02-01", price: 20 }, { date: "2025-03-01", price: 40 }];
  const dates = ["2025-01-01", "2025-02-15", "2025-03-01"];

  it("mete y saca lo mismo los mismos días", () => {
    const flows = [{ date: "2025-01-01", cents: 100_00 }, { date: "2025-02-01", cents: 100_00 }, { date: "2025-03-01", cents: -200_00 }];
    expect(simulateBenchmark(dates, 0, flows, prices, "EUR")).toEqual({ values: [100_00, 300_00, 400_00], exhaustedOn: null });
  });

  it("parte de lo que valía la cartera y no baja de cero", () => {
    const result = simulateBenchmark(dates, 50_00, [{ date: "2025-02-10", cents: -500_00 }], prices, "EUR");
    expect(result).toEqual({ values: [50_00, 0, 0], exhaustedOn: "2025-02-10" });
  });

  it("sin precio el primer día no hay comparación", () => {
    expect(simulateBenchmark(["2024-12-01"], 100_00, [], prices, "EUR")).toBeNull();
  });
});

describe("dividendos", () => {
  const events = [{ date: "2025-03-10", amount: 0.5 }, { date: "2025-09-10", amount: 0.6 }, { date: "2026-03-10", amount: 0.7 }];
  const ops = [op("buy", "2025-03-10", 10, 1), op("buy", "2025-08-01", 10, 1), op("sell", "2025-09-10", 5, 1)];

  it("cobra quien la tenía el día antes de la fecha ex", () => {
    expect(receivedDividends(ops, events, "2026-06-01")).toEqual([
      { date: "2025-09-10", units: 20, perUnit: 0.6 },
      { date: "2026-03-10", units: 15, perUnit: 0.7 },
    ]);
  });

  it("estima el año que viene con los pagos del último y las unidades de hoy", () => {
    expect(expectedDividends(ops, events, "2026-06-01")).toEqual([
      { date: "2026-09-10", units: 15, perUnit: 0.6 },
      { date: "2027-03-10", units: 15, perUnit: 0.7 },
    ]);
    expect(expectedDividends([...ops, op("sell", "2026-05-01", 15, 1)], events, "2026-06-01")).toEqual([]);
  });

  it("si la fecha se mueve unos días de un año a otro, no sobra ni falta un pago", () => {
    const held = [op("buy", "2024-01-01", 1, 1)];
    const quarterly = ["2025-12-18", "2026-03-19", "2026-06-18", "2026-09-17"].map((date) => ({ date, amount: 1 }));
    const paid = [...quarterly, { date: "2026-12-17", amount: 1 }];
    expect(expectedDividends(held, paid, "2026-12-17").map((d) => d.date)).toEqual(["2027-03-19", "2027-06-18", "2027-09-17", "2027-12-17"]);
    // El de diciembre aún no ha llegado y ya ha pasado un año: se sigue esperando.
    expect(expectedDividends(held, quarterly, "2026-12-20").map((d) => d.date)).toEqual(["2026-12-21", "2027-03-19", "2027-06-18", "2027-09-17"]);
  });
});

describe("dividendos previstos que ya se han apuntado", () => {
  const held = [op("buy", "2024-01-01", 1, 1)];
  const quarterly = ["2025-12-18", "2026-03-19", "2026-06-18", "2026-09-17"].map((date) => ({ date, amount: 1 }));
  const expected = (paidOn: string[], today = "2026-12-20", events = quarterly) => expectedDividends(held, events, today, paidOn).map((d) => d.date);

  it("el que ya se ha cobrado deja de esperarse, y solo ese", () => {
    expect(expected([])).toEqual(["2026-12-21", "2027-03-19", "2027-06-18", "2027-09-17"]);
    expect(expected(["2026-12-19"])).toEqual(["2027-03-19", "2027-06-18", "2027-09-17"]);
    // Los de fechas anteriores ya estaban fuera de lo previsto: no descuentan nada.
    expect(expected(["2026-10-02", "2026-07-01"])).toHaveLength(4);
  });

  it("llega semanas después de la fecha ex, también con pagos mensuales", () => {
    const monthly = Array.from({ length: 12 }, (_, i) => ({ date: `2026-${String(i + 1).padStart(2, "0")}-05`, amount: 1 }));
    // Los cobros de noviembre y diciembre corresponden a pagos que ya se conocen: no tachan los de enero en adelante.
    expect(expected(["2026-11-25", "2026-12-20"], "2026-12-20", monthly)).toHaveLength(12);
    expect(expected(["2027-01-08"], "2027-01-08", monthly)[0]).toBe("2027-02-05");
  });

  it("un cobro no descuenta más de un pago ni los de dentro de meses", () => {
    expect(expected(["2026-12-19", "2026-12-19"])).toEqual(["2027-03-19", "2027-06-18", "2027-09-17"]);
  });
});

describe("reparto", () => {
  it("las opciones no se pueden repartir; el resto de tipos, sí", () => {
    expect(REBALANCE_KINDS).not.toContain("option");
    expect(REBALANCE_KINDS).toHaveLength(ASSET_KINDS.length - 1);
  });

  it("mide la desviación, lo que habría que mover y cuánto añadir sin vender", () => {
    const r = rebalance({ etf: 600_00, crypto: 400_00 }, { etf: 80, crypto: 20 }, 5);
    expect(r.rows).toMatchObject([
      { kind: "etf", current: 60, drift: -20, out: true, moveCents: 200_00 },
      { kind: "crypto", current: 40, drift: 20, out: true, moveCents: -200_00 },
    ]);
    expect(r).toMatchObject({ drifted: true, topUpCents: 1000_00 });
  });

  it("dentro del margen no avisa; con algo fuera del objetivo no basta con añadir", () => {
    expect(rebalance({ etf: 78, crypto: 22 }, { etf: 80, crypto: 20 }, 5).drifted).toBe(false);
    expect(rebalance({ etf: 50, stock: 50 }, { etf: 100 }, 5).topUpCents).toBeNull();
    expect(rebalance({}, { etf: 100 }, 5)).toMatchObject({ drifted: false, topUpCents: null });
  });
});

describe("modelo 721", () => {
  const status = (valueCents: number, lastDeclaredCents: number | null, over: { holds?: boolean; incomplete?: boolean } = {}) =>
    model721Status({ valueCents, lastDeclaredCents, holds: true, incomplete: false, ...over });

  it("hasta marzo toca el año anterior; después, cómo va el actual", () => {
    expect(model721Period("2027-03-31")).toEqual({ year: 2026, valuedOn: "2026-12-31", deadline: "2027-03-31", open: true });
    expect(model721Period("2026-04-01")).toEqual({ year: 2026, valuedOn: "2026-04-01", deadline: "2027-03-31", open: false });
  });

  it("obliga por encima de 50.000 € y, ya declarado, solo si sube más de 20.000 €", () => {
    expect(status(50_000_00, null)).toBe("below");
    expect(status(50_000_01, null)).toBe("file");
    expect(status(80_000_00, 60_000_00)).toBe("unchanged");
    expect(status(80_000_01, 60_000_00)).toBe("file");
  });

  it("sin todos los precios no dice que no toca; si ya no queda nada de lo declarado, toca comunicarlo", () => {
    expect(status(0, null, { incomplete: true })).toBe("unknown");
    expect(status(60_000_00, null, { incomplete: true })).toBe("file");
    expect(status(60_000_00, 60_000_00, { incomplete: true })).toBe("unknown");
    expect(status(0, 80_000_00, { holds: false })).toBe("gone");
    expect(status(0, null, { holds: false })).toBe("below");
  });

  it("avisa al abrirse el plazo y otra vez en marzo", () => {
    expect(["2027-01-01", "2027-03-10", "2027-04-01"].map(model721NoticesDue)).toEqual([1, 2, 0]);
  });
});

describe("alertas", () => {
  const alert = (over: Partial<PriceAlert>): PriceAlert => ({
    id: "a", userId: "u", provider: "yahoo", providerId: "AAPL", kind: "stock", symbol: "AAPL", name: "Apple", logoUrl: null,
    direction: "above", price: 200, currency: "USD", triggeredAt: null, triggeredPrice: null, createdAt: 0, updatedAt: 0, ...over,
  });
  const quote = { price: 200, currency: "USD", change24h: null, asOf: 0 };
  const reached = (a: PriceAlert, q: object = {}) => reachedAlerts([a], { "yahoo:AAPL": { ...quote, ...q } }).length === 1;

  it("salta al llegar al precio, en los dos sentidos", () => {
    expect(reached(alert({}))).toBe(true);
    expect(reached(alert({ price: 201 }))).toBe(false);
    expect(reached(alert({ direction: "below" }))).toBe(true);
    expect(reached(alert({ direction: "below", price: 199 }))).toBe(false);
  });

  it("tras un split, sus precios van en acciones de hoy", () => {
    const created = Date.UTC(2026, 0, 10, 12);
    const splits = [{ date: "2025-06-01", ratio: 4 }, { date: "2026-03-01", ratio: 10 }];
    expect(inTodayShares(alert({ price: 1_000, createdAt: created }), splits).price).toBe(100);
    // Saltó antes del split: lo que valía entonces también se pasa a acciones de hoy.
    expect(inTodayShares(alert({ price: 1_000, createdAt: created, triggeredAt: Date.UTC(2026, 1, 1), triggeredPrice: 990 }), splits)).toMatchObject({ price: 100, triggeredPrice: 99 });
    expect(inTodayShares(alert({ price: 100, createdAt: Date.UTC(2026, 4, 1) }), splits).price).toBe(100);
  });

  it("no salta con precios caducados, en otra moneda, sin precio o si ya saltó", () => {
    expect(reached(alert({}), { stale: true })).toBe(false);
    expect(reached(alert({}), { currency: "EUR" })).toBe(false);
    expect(reached(alert({ triggeredAt: 1 }))).toBe(false);
    expect(reachedAlerts([alert({})], {})).toEqual([]);
  });

  it("ningún aviso lleva importes", () => {
    for (const lang of ["es", "en"] as const) {
      const messages = [
        alertsMessage([alert({})], lang),
        alertsMessage([alert({}), alert({ name: "Bitcoin", direction: "below" })], lang),
        driftMessage(lang),
        model721Message(2026, "2027-03-31", lang),
        planEndingMessage("2027-01-10", lang),
      ];
      for (const m of messages) {
        expect(`${m.title} ${m.body}`).not.toMatch(/[€$%]|EUR|USD|200/);
        expect(m.url).toMatch(/^\/app\//);
      }
    }
  });
});

describe("parsePrice", () => {
  it.each([
    ["50.000", 50000],
    ["1.234.567", 1234567],
    ["1.234,56", 1234.56],
    ["0,0042", 0.0042],
    ["12.5", 12.5],
    ["0.125", 0.125],
    [" 98 000 ", 98000],
  ])("en español, %s", (text, value) => expect(parsePrice(text, "es")).toBe(value));

  it.each([
    ["50,000", 50000],
    ["1,234.56", 1234.56],
    ["0.0042", 0.0042],
    ["12,5", 12.5],
  ])("en inglés, %s", (text, value) => expect(parsePrice(text, "en")).toBe(value));

  it.each(["", "0", "-5", "abc", "1e5", "1.23,4", "1,2,3", "."])("no acepta «%s»", (text) => expect(parsePrice(text, "es")).toBeNull());
});
