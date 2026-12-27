import { describe, expect, it } from "vitest";
import type { CollectionCard } from "@/lib/db/schema";
import { collectionTotals, valueOf } from "./collection/value";
import type { RecurringExpense } from "@/lib/db/schema";
import { recurringTotals } from "./recurring/service";
import { chargeDateIn, nextCharge, paymentsToAmortize, remainingPayments, splitPayment, summarize } from "./recurring/calc";
import { balance, equalShares, summarizeSplits } from "./splits/calc";

/** Un dólar son 0,90 €; del resto no hay cambio. */
const toEuros = () => {
  const fx = {
    approximate: false,
    convert: async (cents: number, currency: string) => {
      if (currency !== "EUR" && currency !== "USD") fx.approximate = true;
      return currency === "USD" ? Math.round(cents * 0.9) : cents;
    },
  };
  return fx;
};

describe("dividir gastos", () => {
  it("reparte al céntimo y la suma es el total", () => {
    expect(equalShares(10000, 4)).toEqual([2500, 2500, 2500, 2500]);
    expect(equalShares(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(equalShares(10000, 3).reduce((a, b) => a + b)).toBe(10000);
  });

  it("calcula lo que te deben según los checks", () => {
    const split = {
      totalCents: 10000,
      participants: [
        { id: "me", name: "Yo", shareCents: 2500, paid: true, paidAt: null, isMe: true },
        { id: "a", name: "Ana", shareCents: 2500, paid: true, paidAt: 1, isMe: false },
        { id: "b", name: "Luis", shareCents: 2500, paid: false, paidAt: null, isMe: false },
        { id: "c", name: "Eva", shareCents: 2500, paid: false, paidAt: null, isMe: false },
      ],
    };
    expect(balance(split)).toMatchObject({ owedCents: 5000, collectedCents: 2500, pendingCount: 2, settled: false });
  });

  it("el total pasa cada reparto a la moneda principal y no cuenta los saldados", async () => {
    const split = (currency: string, paid: boolean) => ({
      currency,
      totalCents: 2000,
      participants: [
        { id: "me", name: "Yo", shareCents: 1000, paid: true, paidAt: null, isMe: true },
        { id: "a", name: "Ana", shareCents: 1000, paid, paidAt: null, isMe: false },
      ],
    });
    expect(await summarizeSplits([split("EUR", false), split("USD", false), split("USD", true)], toEuros().convert)).toEqual({ owedCents: 1900, openCount: 2 });
  });
});

describe("gastos recurrentes", () => {
  const base = {
    monthlyCents: 50000,
    chargeDay: 31,
    startDate: "2026-01-01",
    endDate: "2026-12-31",
    pendingCents: null,
    annualRate: null,
    lastPaidMonth: null,
  };

  it("ajusta el día de cargo a meses cortos", () => {
    expect(chargeDateIn("2026-02", 31)).toBe("2026-02-28");
    expect(chargeDateIn("2028-02", 30)).toBe("2028-02-29");
  });

  it("el próximo cargo salta al mes siguiente una vez apuntado", () => {
    expect(nextCharge(base, "2026-11-10")).toBe("2026-11-30");
    expect(nextCharge({ ...base, lastPaidMonth: "2026-11" }, "2026-11-10")).toBe("2026-12-31");
    expect(nextCharge({ ...base, lastPaidMonth: "2026-12" }, "2026-12-31")).toBeNull();
    expect(remainingPayments(base, "2026-11-10")).toBe(2);
  });

  it("separa intereses y capital y amortiza", () => {
    // 100.000 € al 3 % → 250 € de intereses el primer mes.
    expect(splitPayment(10_000_000, 60_000, 0.03)).toEqual({ interestCents: 25_000, principalCents: 35_000, pendingAfterCents: 9_965_000 });
    expect(paymentsToAmortize(120_000, 10_000, 0)).toBe(12);
    expect(paymentsToAmortize(10_000_000, 20_000, 0.03)).toBe(Number.POSITIVE_INFINITY);
  });

  it("resume la carga mensual sin contar los terminados", () => {
    const done = { ...base, endDate: "2025-12-31" };
    expect(summarize([base, done], "2026-11-10")).toMatchObject({ activeCount: 1, monthlyCents: 50000, yearlyCents: 600000 });
  });

  it("el total pasa cada gasto a la moneda principal, y avisa si falta un cambio", async () => {
    const row = (currency: string) => ({ ...base, currency, kind: "loan", pendingCents: 100000 }) as RecurringExpense;
    expect(await recurringTotals([row("EUR"), row("USD")], "2026-11-10", toEuros())).toMatchObject({ monthlyCents: 95000, debtCents: 190000, approximate: false });
    expect(await recurringTotals([row("XAF")], "2026-11-10", toEuros())).toMatchObject({ approximate: true });
    // Uno ya terminado no suma, así que su cambio tampoco importa.
    const finished = { ...row("XAF"), endDate: "2026-10-31" };
    expect(await recurringTotals([row("EUR"), finished], "2026-11-10", toEuros())).toMatchObject({ activeCount: 1, monthlyCents: 50000, approximate: false });
  });
});

describe("colección", () => {
  const card: CollectionCard = {
    id: "1",
    userId: "u",
    game: "pokemon",
    externalId: "swsh3-136",
    name: "Furret",
    setName: "Darkness Ablaze",
    number: "136",
    rarity: null,
    imageBase: null,
    quantity: 3,
    finish: "holo",
    purchaseCents: 10,
    createdAt: 0,
    updatedAt: 0,
  };
  const prices = {
    normal: { floor: 0.02, avg: 0.1, trend: 0.11, avg30: 0.09, updatedAt: null },
    holo: { floor: 0.08, avg: 0.35, trend: 0.34, avg30: 0.28, updatedAt: null },
  };

  it("usa el precio de la variante elegida y multiplica por la cantidad", () => {
    const row = valueOf(card, prices);
    expect(row).toMatchObject({ floorCents: 8, avgCents: 35, totalAvgCents: 105, gainCents: 75, fallbackFinish: false });
    expect("userId" in row.card).toBe(false);
  });

  it("cae a la otra variante si la elegida no tiene precio", () => {
    expect(valueOf(card, { ...prices, holo: null })).toMatchObject({ avgCents: 10, fallbackFinish: true });
    expect(collectionTotals([valueOf(card, null)])).toMatchObject({ avgCents: 0, unpriced: 1, count: 3 });
  });
});
