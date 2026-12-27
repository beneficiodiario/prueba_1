import { describe, expect, it } from "vitest";
import type { Asset, InvestmentOp } from "@/lib/db/schema";
import { planRows, reconcile, unitsToday, type Book } from "./plan";

const op = (id: string, patch: Partial<InvestmentOp> = {}): InvestmentOp => ({
  id,
  userId: "u",
  assetId: "a",
  side: "buy",
  date: "2026-03-02",
  amountCents: 100_00,
  currency: "EUR",
  units: 10,
  unitPrice: 10,
  fxRate: 1,
  feeCents: 0,
  baseCurrency: "EUR",
  baseAmountCents: 100_00,
  note: null,
  createdAt: Date.parse("2026-12-01T10:00:00Z"),
  ...patch,
});
const asset = { id: "a", kind: "stock" } as Asset;
const book = (ops: InvestmentOp[] = []): Book => ({ assets: [asset], ops, payments: [] });
const splitsOf = () => [];
/** Nunca se vende más de lo que hay, en orden de fecha. */
const isValid = (_: string, rows: InvestmentOp[]) => {
  let units = 0;
  return [...rows].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt)).every((r) => (units += r.side === "buy" ? r.units : -r.units) >= -1e-9);
};
const plan = (fresh: InvestmentOp[], rest: Partial<Parameters<typeof planRows>[0]> = {}) => planRows({ fresh: { ops: fresh, payments: [] }, book: book(), splitsOf, isValid, ...rest });
const ids = (rows: { id: string }[]) => rows.map((r) => r.id);

describe("qué se apunta de lo leído", () => {
  it("lo guardado, lo ya tratado y lo que viene dos veces no entra otra vez", () => {
    const result = plan([op("guardada"), op("borrada"), op("nueva"), op("nueva")], { book: book([op("guardada")]), seen: new Set(["guardada", "borrada"]) });
    expect(ids(result.ops)).toEqual(["nueva"]);
  });

  it("pregunta por lo que se parece a algo apuntado a mano: por unidades o por importe, con unos días de margen", () => {
    const byHand = [op("mia", { date: "2026-03-03", units: 10.05, amountCents: 130_00, baseAmountCents: 130_00 }), op("otra", { date: "2026-04-01", units: 9, amountCents: 100_00 })];
    const result = plan([op("x"), op("y", { date: "2026-04-02", units: 9.4, amountCents: 100_50 }), op("z", { date: "2026-05-02" })], { book: book(byHand) });
    expect([...result.duplicates.matches]).toEqual([["x", "mia"], ["y", "otra"]]);
    expect(ids(result.ops)).toEqual(["z"]);
  });

  it("una apuntada a mano solo vale para una de las leídas, la más cercana en fecha", () => {
    const result = plan([op("x"), op("y")], { book: book([op("mia")]) });
    expect(ids(result.duplicates.ops)).toEqual(["x"]);
    expect(ids(result.ops)).toEqual(["y"]);
  });

  it("no confunde una compra con una venta ni vuelve a preguntar por lo decidido", () => {
    const stored = [op("previa", { date: "2025-01-01", units: 50, amountCents: 1 }), op("mia", { side: "sell" })];
    expect(plan([op("x")], { book: book(stored) }).duplicates.ops).toEqual([]);
    expect(ids(plan([op("x")], { book: book([op("mia")]), confirmed: new Set(["x"]) }).ops)).toEqual(["x"]);
    expect(ids(plan([op("x")], { book: book([op("mia")]), taken: new Set(["mia"]) }).ops)).toEqual(["x"]);
  });

  it("la misma leída por conexión y por archivo no se pregunta: ya está", () => {
    const stored = [op("file-x-1"), op("mia", { date: "2026-03-03" })];
    const isTwin = (id: string) => id.startsWith("file-x-");
    const result = plan([op("x-1"), op("x-2", { units: 10.001 })], { book: book(stored), isTwin });
    expect([...result.twins]).toEqual([["x-1", "file-x-1"]]);
    // La otra sí se parece a la que apuntó la persona.
    expect([...result.duplicates.matches]).toEqual([["x-2", "mia"]]);
    expect(result.ops).toEqual([]);
  });

  it("aparta solo las ventas que no caben", () => {
    const result = plan([
      op("sin-compra", { side: "sell", date: "2026-01-01" }),
      op("compra"),
      op("vende-6", { side: "sell", date: "2026-04-01", units: 6 }),
      op("vende-5", { side: "sell", date: "2026-05-01", units: 5 }),
      op("vende-4", { side: "sell", date: "2026-06-01", units: 4 }),
    ]);
    expect(ids(result.ops)).toEqual(["compra", "vende-6", "vende-4"]);
    expect(ids(result.uncovered)).toEqual(["sin-compra", "vende-5"]);
  });
});

describe("cuadrar con lo que dice el bróker", () => {
  const check = (units: number, ops: InvestmentOp[], rest: Partial<Parameters<typeof reconcile>[0]> = {}) =>
    reconcile({ holdings: [{ assetId: "a", units, cost: 8, currency: "EUR" }], ops, uncovered: [], own: new Set(["leida"]), accepted: {}, isCrypto: () => false, splitsOf, today: "2026-12-20", ...rest });

  it("no dice nada si cuadra, aunque haya redondeos", () => {
    expect(check(10, [op("leida")])).toEqual([]);
    expect(check(10.02, [op("leida")])).toEqual([]);
  });

  it("propone las unidades que faltan, antes de la primera operación y a lo que costaron", () => {
    expect(check(15, [op("leida")])).toEqual([{ id: "missing:a", type: "missing", assetId: "a", units: 5, date: "2026-03-01", cost: { amountCents: 40_00, currency: "EUR" } }]);
    // Lo apuntado a mano también cuenta: no se pide lo que ya está.
    expect(check(15, [op("leida"), op("mia", { units: 5 })])).toEqual([]);
    // Una venta sin compra también delata unidades que faltan.
    expect(check(0, [], { uncovered: [op("v", { side: "sell" })] })).toMatchObject([{ type: "missing", units: 10 }]);
  });

  it("avisa si sobran, y no insiste con lo que se dio por bueno", () => {
    expect(check(10, [op("leida"), op("mia")])).toEqual([{ id: "surplus:a", type: "surplus", assetId: "a", units: 10 }]);
    expect(check(10, [op("leida"), op("mia")], { accepted: { a: -10 } })).toEqual([]);
    expect(check(15, [op("leida")], { accepted: { a: 5 } })).toEqual([]);
    expect(check(20, [op("leida")], { accepted: { a: 5 } })).toMatchObject([{ type: "missing", units: 10 }]);
  });

  it("sacar criptomonedas a una wallet propia es normal", () => {
    expect(check(2, [op("leida")], { isCrypto: () => true })).toEqual([]);
    expect(check(2, [op("leida")])).toMatchObject([{ type: "surplus", units: 8 }]);
    // Si además hay algo apuntado a mano, puede ser lo mismo dos veces: se pregunta una vez.
    expect(check(10, [op("leida"), op("mia")], { isCrypto: () => true })).toMatchObject([{ type: "surplus", units: 10 }]);
    expect(check(1, [op("leida"), op("mia")], { isCrypto: () => true, accepted: { a: -10 } })).toEqual([]);
  });

  it("cuenta en acciones de hoy", () => {
    const split = [{ date: "2026-12-10", ratio: 4 }];
    expect(unitsToday(op("leida"), split)).toBe(40);
    expect(check(40, [op("leida")], { splitsOf: () => split })).toEqual([]);
  });
});
