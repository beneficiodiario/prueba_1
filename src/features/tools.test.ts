import { describe, expect, it } from "vitest";
import type { CollectionCard } from "@/lib/db/schema";
import { collectionTotals, valueOf } from "./collection/value";
import {
  PROTECTION_MS,
  SlotConflictError,
  applyPurchase,
  checkPurchase,
  currentSlot,
  normalizeLinkUrl,
  seasonEnd,
  takePrice,
} from "./links/slot";
import { chargeDateIn, nextCharge, paymentsToAmortize, remainingPayments, splitPayment, summarize } from "./recurring/calc";
import { balance, equalShares } from "./splits/calc";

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
});

describe("hueco de links", () => {
  const now = Date.UTC(2026, 5, 1);
  const empty = currentSlot(null, now);

  it("cuesta 1 € vacío y +1 € cada vez", () => {
    expect(takePrice(empty)).toBe(100);
    const a = applyPurchase(empty, { kind: "take", userId: "a", amountCents: 100, title: "A", url: "https://a.com/" }, now);
    expect(takePrice(a)).toBe(200);
    const b = applyPurchase(a, { kind: "take", userId: "b", amountCents: 200, title: "B", url: "https://b.com/" }, now);
    expect(b.holder?.userId).toBe("b");
    expect(b.takeovers).toBe(1);
    expect(takePrice(b)).toBe(300);
  });

  it("rechaza una compra cobrada a un precio que ya no vale", () => {
    const a = applyPurchase(empty, { kind: "take", userId: "a", amountCents: 100, title: "A", url: "https://a.com/" }, now);
    expect(() => applyPurchase(a, { kind: "take", userId: "b", amountCents: 100, title: "B", url: "https://b.com/" }, now)).toThrow(SlotConflictError);
  });

  it("la protección bloquea a los demás 30 días y no pasa del 31 de diciembre", () => {
    const a = applyPurchase(empty, { kind: "take", userId: "a", amountCents: 100, title: "A", url: "https://a.com/" }, now);
    expect(checkPurchase(a, "protect", "b", now).ok).toBe(false);
    const p = applyPurchase(a, { kind: "protect", userId: "a", amountCents: 700 }, now);
    expect(p.protectedUntil).toBe(now + PROTECTION_MS);
    expect(checkPurchase(p, "take", "b", now).ok).toBe(false);
    expect(checkPurchase(p, "take", "b", now + PROTECTION_MS + 1).ok).toBe(true);

    const lateNow = Date.UTC(2026, 11, 20);
    const late = applyPurchase(currentSlot(null, lateNow), { kind: "take", userId: "a", amountCents: 100, title: "A", url: "https://a.com/" }, lateNow);
    expect(applyPurchase(late, { kind: "protect", userId: "a", amountCents: 700 }, lateNow).protectedUntil).toBe(seasonEnd(2026));
  });

  it("se vacía al cambiar de año", () => {
    const a = applyPurchase(empty, { kind: "take", userId: "a", amountCents: 900, title: "A", url: "https://a.com/" }, now);
    const nextYear = currentSlot(a, Date.UTC(2027, 0, 1, 12));
    expect(nextYear.holder).toBeNull();
    expect(takePrice(nextYear)).toBe(100);
  });

  it("solo acepta enlaces https con dominio", () => {
    expect(normalizeLinkUrl("https://ejemplo.com/x")).toBe("https://ejemplo.com/x");
    expect(normalizeLinkUrl("http://ejemplo.com")).toBeNull();
    expect(normalizeLinkUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeLinkUrl("https://user:pw@ejemplo.com")).toBeNull();
    expect(normalizeLinkUrl("https://192.168.1.1")).toBeNull();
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
