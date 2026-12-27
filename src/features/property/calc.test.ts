import { describe, expect, it } from "vitest";
import type { Property, PropertyLoan, RecurringExpense } from "@/lib/db/schema";
import {
  buildPropertyView,
  indexRegion,
  isDebt,
  loanBalance,
  ownShare,
  propertyDebt,
  quarterEnd,
  quarterOf,
  recurringBalance,
  rentalSummary,
  valueAt,
  valueHistory,
  type IndexPoint,
} from "./calc";

const today = "2026-12-15";
const created = Date.parse("2026-09-20T10:00:00Z");

const property = (over: Partial<Property> = {}): Property => ({
  id: "p1",
  userId: "u1",
  name: "Mi casa",
  kind: "home",
  region: "MD",
  currency: "EUR",
  purchaseCents: 200_000_00,
  purchaseCostsCents: 20_000_00,
  purchaseDate: "2020-02-10",
  ownershipPercent: 100,
  autoValue: true,
  valuations: [],
  debt: null,
  rental: null,
  createdAt: created,
  updatedAt: created,
  ...over,
});

const mortgage = (over: Partial<RecurringExpense> = {}): RecurringExpense => ({
  id: "r1",
  userId: "u1",
  name: "Hipoteca",
  kind: "mortgage",
  monthlyCents: 600_00,
  currency: "EUR",
  chargeDay: 5,
  startDate: "2020-03-01",
  endDate: null,
  pendingCents: 120_000_00,
  annualRate: 0.024,
  categoryId: "vivienda",
  note: null,
  lastPaidMonth: null,
  createdAt: created,
  updatedAt: created,
  ...over,
});

const index: IndexPoint[] = [
  { quarter: "2020Q1", value: 80 },
  { quarter: "2020Q2", value: 82 },
  { quarter: "2026Q2", value: 108 },
  { quarter: "2026Q3", value: 112.4 },
];

describe("valor", () => {
  it("trimestres: de una fecha y su último día", () => {
    expect([quarterOf("2020-01-01"), quarterOf("2026-09-30"), quarterOf("2026-10-01")]).toEqual(["2020Q1", "2026Q3", "2026Q4"]);
    expect([quarterEnd("2026Q1"), quarterEnd("2026Q3"), quarterEnd("2026Q4")]).toEqual(["2026-03-31", "2026-09-30", "2026-12-31"]);
  });

  it("actualiza el precio de compra con el índice, redondeado a 100 €", () => {
    const { points, anchor, estimatedTo } = valueHistory(property(), index);
    // 200.000 × 112,4 ÷ 80 = 281.000
    expect(points.at(-1)).toEqual({ date: "2026-09-30", valueCents: 281_000_00 });
    expect(points[1].valueCents).toBe(205_000_00);
    expect(anchor.date).toBe("2020-02-10");
    expect(estimatedTo).toBe("2026Q3");
  });

  it("parte del último valor que ha puesto la persona, no de la compra", () => {
    const { points, estimatedTo } = valueHistory(property({ valuations: [{ date: "2026-05-02", cents: 300_000_00 }] }), index);
    expect(points.map((p) => p.date)).toEqual(["2020-02-10", "2026-05-02", "2026-09-30"]);
    expect(points.at(-1)?.valueCents).toBe(312_200_00);
    expect(estimatedTo).toBe("2026Q3");
  });

  it("no estima nada si se ha apagado, si no hay índice o si el valor es más nuevo que el índice", () => {
    for (const [p, i] of [
      [property({ autoValue: false }), index],
      [property(), null],
      [property({ valuations: [{ date: "2026-11-02", cents: 300_000_00 }] }), index],
      [property({ purchaseDate: "1998-02-10" }), index],
    ] as const) {
      const value = valueHistory(p, i);
      expect(value.estimatedTo).toBeNull();
      expect(value.points.at(-1)).toEqual(value.anchor);
    }
  });

  it("el índice solo sirve para viviendas en España y en euros", () => {
    expect(indexRegion(property())).toBe("MD");
    expect(indexRegion(property({ kind: "garage" }))).toBeNull();
    expect(indexRegion(property({ kind: "land" }))).toBeNull();
    expect(indexRegion(property({ region: null }))).toBeNull();
    expect(indexRegion(property({ region: "XX" }))).toBeNull();
    expect(indexRegion(property({ currency: "USD" }))).toBeNull();
    expect(valueHistory(property({ kind: "garage" }), index).estimatedTo).toBeNull();
  });

  it("entre dos valores reparte la diferencia día a día y fuera de ellos se queda quieto", () => {
    const points = [
      { date: "2026-01-01", valueCents: 100 },
      { date: "2026-01-11", valueCents: 200 },
    ];
    expect(["2025-06-01", "2026-01-01", "2026-01-06", "2026-01-11", "2026-12-01"].map((d) => valueAt(points, d))).toEqual([100, 100, 150, 200, 200]);
  });
});

describe("deudas", () => {
  const loan: PropertyLoan = { pendingCents: 10_000_00, asOf: "2026-10-31", monthlyCents: 1_000_00, annualRate: 0.12, endDate: null };

  it("la hipoteca apuntada en el inmueble baja con su cuota y su interés", () => {
    expect(loanBalance(loan, "2026-01-01")).toBe(10_000_00);
    // La cuota del 31 de octubre cae el 30 de noviembre: 1 % de intereses y el resto de capital.
    expect(loanBalance(loan, "2026-11-29")).toBe(10_000_00);
    expect(loanBalance(loan, "2026-11-30")).toBe(9_100_00);
    expect(loanBalance({ ...loan, monthlyCents: null }, today)).toBe(10_000_00);
    expect(loanBalance({ ...loan, endDate: "2026-12-01" }, today)).toBe(0);
    expect(loanBalance(loan, "2040-01-01")).toBe(0);
  });

  it("deshace los cargos marcados para saber lo que se debía antes, y no pasa del alta", () => {
    // Quedan 120.000 tras pagar octubre, noviembre y diciembre.
    const row = mortgage({ lastPaidMonth: "2026-12" });
    const before = recurringBalance(row, "2026-12-04");
    expect(recurringBalance(row, "2026-12-05")).toBe(120_000_00);
    // Con el saldo de antes, pagar la cuota lleva justo al de ahora.
    expect(before - (600_00 - Math.round((before * 0.024) / 12))).toBe(120_000_00);
    expect(recurringBalance(row, "2026-11-04")).toBeGreaterThan(before);
    expect(recurringBalance(row, "2020-01-01")).toBe(recurringBalance(row, "2026-09-04"));
    expect(recurringBalance(mortgage(), "2026-01-01")).toBe(120_000_00);
  });

  it("si cada cargo guarda el capital que quitó, usa ese dato", () => {
    const log = [
      { date: "2026-11-05", status: "posted", principalCents: 300_00 },
      { date: "2026-12-05", status: "posted", principalCents: 400_00 },
      { date: "2026-12-10", status: "skipped" },
    ];
    const at = (date: string) => recurringBalance({ ...mortgage(), log }, date);
    expect([at("2026-12-05"), at("2026-12-04"), at("2026-11-01")]).toEqual([120_000_00, 120_400_00, 120_700_00]);
  });

  it("solo es deuda lo que tiene saldo y no ha terminado", () => {
    expect(isDebt(mortgage(), today)).toBe(true);
    expect(isDebt(mortgage({ pendingCents: null }), today)).toBe(false);
    expect(isDebt(mortgage({ endDate: "2026-11-30" }), today)).toBe(false);
  });

  it("vinculada: cuota, reparto, fin calculado y parte de la persona", () => {
    const p = property({ ownershipPercent: 50, debt: { type: "recurring", recurringId: "r1", shared: true } });
    const debt = propertyDebt(p, [mortgage()], today);
    expect(debt).toMatchObject({ source: "recurring", name: "Hipoteca", pendingCents: 120_000_00, ownCents: 60_000_00, monthlyCents: 600_00, endEstimated: true, neverEnds: false, unknown: false });
    expect(debt?.nextPayment).toEqual({ interestCents: 240_00, principalCents: 360_00 });
    // −ln(1 − 0,002 × 120.000 ÷ 600) ÷ ln(1,002) = 255,7 → 256 cuotas, la primera el 5 de diciembre.
    expect(debt?.endDate).toBe("2048-03-05");
    expect(propertyDebt({ ...p, debt: { type: "recurring", recurringId: "r1", shared: false } }, [mortgage()], today)?.ownCents).toBe(120_000_00);
    expect(propertyDebt(p, [], today)).toBeNull();
  });

  it("avisa si la cuota no cubre los intereses o si no se sabe lo que queda", () => {
    const p = property({ debt: { type: "recurring", recurringId: "r1", shared: false } });
    expect(propertyDebt(p, [mortgage({ monthlyCents: 200_00 })], today)).toMatchObject({ neverEnds: true, endDate: null });
    expect(propertyDebt(p, [mortgage({ pendingCents: null })], today)).toMatchObject({ unknown: true, pendingCents: 0 });
  });
});

describe("ficha", () => {
  const view = (p: Property) => buildPropertyView(p, { recurring: [mortgage()], index: { points: index, fetchedAt: 1 }, today });

  it("lo que ya es suyo es su parte del valor menos su deuda, aunque salga negativo", () => {
    const debt = { type: "recurring", recurringId: "r1", shared: false } as const;
    expect(view(property({ debt }))).toMatchObject({ valueCents: 281_000_00, ownValueCents: 281_000_00, equityCents: 161_000_00, debtMissing: false });
    expect(view(property({ debt, ownershipPercent: 40 }))).toMatchObject({ ownValueCents: 112_400_00, equityCents: -7_600_00 });
    expect(ownShare(100_01, 33.33)).toBe(33_33);
  });

  it("un vínculo roto no resta y se avisa", () => {
    expect(view(property({ debt: { type: "recurring", recurringId: "otro", shared: false } }))).toMatchObject({ debt: null, debtMissing: true, equityCents: 281_000_00 });
  });

  it("rentabilidad bruta sobre el precio y neta sobre todo lo que costó", () => {
    const rental = { monthlyRentCents: 1_000_00, communityMonthlyCents: 50_00, ibiYearlyCents: 400_00, insuranceYearlyCents: 200_00, repairsYearlyCents: 0 };
    const r = rentalSummary(rental, property());
    expect(r).toMatchObject({ yearlyIncomeCents: 12_000_00, yearlyExpensesCents: 1_200_00, yearlyNetCents: 10_800_00 });
    expect(r.grossRatio).toBeCloseTo(0.06, 10);
    expect(r.netRatio).toBeCloseTo(10_800 / 220_000, 10);
  });
});
