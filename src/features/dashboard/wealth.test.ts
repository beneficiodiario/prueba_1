import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Property, RecurringExpense } from "@/lib/db/schema";
import { getHousePriceIndexes } from "@/features/property/house-price-index";
import type { RegionId } from "@/features/property/regions";
import { historyDates, monthChange, netWorthSeries, type HistoryPoint } from "./net-worth";
import { getWealth } from "./wealth";
import { hasBreakdown } from "./wealth-breakdown";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));
vi.mock("@/features/property/house-price-index", () => ({ getHousePriceIndexes: vi.fn(async () => new Map()) }));

const today = "2026-12-15";
const lastMonth = "2026-11-30";
const createdAt = Date.parse("2026-09-20T10:00:00Z");

const property = (over: Partial<Property> = {}): Property => ({
  id: "p1",
  userId: "u1",
  name: "Mi casa",
  kind: "home",
  region: "MD",
  currency: "EUR",
  purchaseCents: 200_000_00,
  purchaseCostsCents: 0,
  purchaseDate: "2020-02-10",
  ownershipPercent: 100,
  autoValue: true,
  valuations: [],
  debt: null,
  rental: null,
  createdAt,
  updatedAt: createdAt,
  ...over,
});

const recurring = (over: Partial<RecurringExpense> = {}): RecurringExpense => ({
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
  annualRate: null,
  categoryId: "vivienda",
  note: null,
  lastPaidMonth: null,
  createdAt,
  updatedAt: createdAt,
  ...over,
});

const linked = (over: Partial<Property> = {}, shared = false) => property({ debt: { type: "recurring", recurringId: "r1", shared }, ...over });

const wealthOf = (input: Partial<Parameters<typeof getWealth>[0]>) => getWealth({ properties: [], recurring: [], accounts: [], currency: "EUR", today, ...input });

beforeEach(() => vi.mocked(getHousePriceIndexes).mockResolvedValue(new Map()));

describe("lo que tiene y lo que debe", () => {
  it("sin inmuebles ni deudas no suma, no resta y el inicio no enseña nada nuevo", async () => {
    const seguro = recurring({ kind: "insurance", pendingCents: null });
    const wealth = await wealthOf({ recurring: [seguro], accounts: [{ currency: "EUR", balanceCents: 500_00 }, { currency: "EUR", balanceCents: -80_00 }] });
    expect(wealth).toMatchObject({ propertiesCents: 0, mortgagesCents: 0, loansCents: 0, netCents: 0, firstDates: [], approximate: false, mortgageWithoutProperty: false });
    expect(hasBreakdown(wealth)).toBe(false);
  });

  it("una hipoteca vinculada resta una sola vez", async () => {
    const wealth = await wealthOf({ properties: [linked()], recurring: [recurring()] });
    expect(wealth).toMatchObject({ propertiesCents: 200_000_00, mortgagesCents: 120_000_00, netCents: 80_000_00, mortgageWithoutProperty: false });
    // Vincularla no cambia el patrimonio: ya restaba.
    expect((await wealthOf({ properties: [property()], recurring: [recurring()] })).netCents).toBe(80_000_00);
  });

  it("suma aparte la hipoteca apuntada en el inmueble, los préstamos y otra hipoteca", async () => {
    const loan = { type: "loan", shared: false, pendingCents: 30_000_00, asOf: "2026-12-01", monthlyCents: null, annualRate: null, endDate: null } as const;
    const wealth = await wealthOf({ properties: [property({ debt: loan })], recurring: [recurring({ id: "coche", kind: "loan", pendingCents: 9_000_00 }), recurring()] });
    expect(wealth).toMatchObject({ mortgagesCents: 150_000_00, loansCents: 9_000_00, netCents: 41_000_00 });
  });

  it("en copropiedad cuenta su parte del valor, y la deuda entera o a medias según se diga", async () => {
    const mine = await wealthOf({ properties: [linked({ ownershipPercent: 50 })], recurring: [recurring({ pendingCents: 60_000_00 })] });
    expect(mine).toMatchObject({ propertiesCents: 100_000_00, mortgagesCents: 60_000_00, netCents: 40_000_00 });
    const everyones = await wealthOf({ properties: [linked({ ownershipPercent: 50 }, true)], recurring: [recurring()] });
    expect(everyones).toMatchObject({ propertiesCents: 100_000_00, mortgagesCents: 60_000_00, netCents: 40_000_00 });
  });

  it("convierte lo que está en otra moneda y avisa si falta el cambio", async () => {
    const properties = [property({ currency: "USD", region: null })];
    expect(await wealthOf({ properties, recurring: [recurring({ currency: "USD", pendingCents: 50_000_00 })] })).toMatchObject({ propertiesCents: 100_000_00, mortgagesCents: 25_000_00, netCents: 75_000_00, approximate: false });
    const { getFxRate } = await import("@/server/market");
    vi.mocked(getFxRate).mockRejectedValueOnce(new Error("sin cambio"));
    expect((await wealthOf({ properties })).approximate).toBe(true);
  });

  it("si debe más de lo que vale, el patrimonio sale negativo", async () => {
    expect((await wealthOf({ properties: [linked({ purchaseCents: 90_000_00 })], recurring: [recurring()] })).netCents).toBe(-30_000_00);
  });

  it("una cuenta en negativo sale en lo que debe pero no se resta otra vez", async () => {
    const wealth = await wealthOf({ properties: [property()], accounts: [{ currency: "EUR", balanceCents: 1_000_00 }, { currency: "USD", balanceCents: -200_00 }] });
    expect(wealth).toMatchObject({ overdrawnCents: 100_00, netCents: 200_000_00 });
    // De una compartida, solo su parte.
    expect((await wealthOf({ accounts: [{ currency: "EUR", balanceCents: -200_00, partCents: -50_00 }] })).overdrawnCents).toBe(50_00);
  });

  it("no cuenta una hipoteca terminada y avisa de la que no tiene casa", async () => {
    expect(await wealthOf({ recurring: [recurring({ endDate: "2026-11-30" })] })).toMatchObject({ mortgagesCents: 0, mortgageWithoutProperty: false });
    expect(await wealthOf({ recurring: [recurring()] })).toMatchObject({ mortgagesCents: 120_000_00, mortgageWithoutProperty: true });
  });
});

describe("la gráfica y el cambio del mes", () => {
  /** La serie que pinta el inicio, con 1.000 € parados en cuentas. */
  async function series(input: Partial<Parameters<typeof getWealth>[0]>): Promise<HistoryPoint[]> {
    const wealth = await wealthOf(input);
    const dates = historyDates(wealth.firstDates, today);
    return netWorthSeries({
      accounts: dates.map((date) => ({ date, valueCents: 1_000_00 })),
      investments: [],
      estate: await wealth.history(dates),
      walletsCents: 0,
      totalCents: 1_000_00 + wealth.netCents,
    });
  }

  it("añadir hoy una casa y su hipoteca no parece una ganancia ni una pérdida", async () => {
    const now = Date.parse(`${today}T10:00:00Z`);
    const points = await series({ properties: [linked({ createdAt: now })], recurring: [recurring({ createdAt: now })] });
    expect(new Set(points.map((p) => p.valueCents))).toEqual(new Set([81_000_00]));
    expect(monthChange(points, today).cents).toBe(0);
  });

  it("ni comprarla este mes", async () => {
    const points = await series({ properties: [property({ purchaseDate: "2026-12-03" })] });
    expect(monthChange(points, today).cents).toBe(0);
  });

  it("un valor nuevo se reparte desde el anterior en vez de saltar hoy", async () => {
    const valuations = [
      { date: "2025-12-15", cents: 200_000_00 },
      { date: today, cents: 236_500_00 },
    ];
    const points = await series({ properties: [property({ valuations })] });
    // 36.500 € en 365 días: 100 € al día, y 15 días de diciembre.
    expect(monthChange(points, today).cents).toBe(1_500_00);
    expect(points[0].valueCents).toBe(201_000_00);
  });

  it("cada cargo marcado baja la deuda en su fecha", async () => {
    const points = await series({ recurring: [recurring({ lastPaidMonth: "2026-12" })] });
    const at = (date: string) => points.find((p) => p.date === date)?.valueCents;
    expect(at(lastMonth)).toBe(1_000_00 - 120_600_00);
    expect(monthChange(points, today)).toEqual({ cents: 600_00, ratio: null });
  });

  it("sigue el índice de precios y termina en la cifra de hoy", async () => {
    vi.mocked(getHousePriceIndexes).mockResolvedValue(
      new Map([["MD" as RegionId, { points: [{ quarter: "2020Q1", value: 80 }, { quarter: "2026Q2", value: 100 }, { quarter: "2026Q3", value: 104 }], fetchedAt: 1 }]]),
    );
    const points = await series({ properties: [property()] });
    expect(points.at(-1)?.valueCents).toBe(261_000_00);
    expect(points.find((p) => p.date === lastMonth)?.valueCents).toBe(261_000_00);
    expect(points[0].valueCents).toBeLessThan(251_000_00);
    expect(vi.mocked(getHousePriceIndexes).mock.lastCall?.[0]).toEqual(["MD"]);
  });

  it("sin inmuebles ni deudas la serie es idéntica a la de antes", async () => {
    const accounts = historyDates([], today).map((date, i) => ({ date, valueCents: 1_000_00 + i }));
    const input = { accounts, investments: [{ date: lastMonth, valueCents: 50 }], walletsCents: 7, totalCents: 2_000_00 };
    const wealth = await wealthOf({});
    expect(netWorthSeries({ ...input, estate: await wealth.history(accounts.map((a) => a.date)) })).toEqual(netWorthSeries(input));
  });
});
