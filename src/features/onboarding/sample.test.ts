import { describe, expect, it } from "vitest";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import { startOfMonth } from "@/lib/dates";
import { buildSample } from "./sample";

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);

describe("buildSample", () => {
  it.each(["2026-12-22", "2027-01-01", "2028-02-29", "2027-03-03"])("con fecha %s todo cae en el mes en curso y nada en el futuro", (today) => {
    const { transactions, months } = buildSample(today, "es");
    for (const tx of transactions) {
      expect(tx.date >= startOfMonth(today)).toBe(true);
      expect(tx.date <= today).toBe(true);
    }
    expect(months).toHaveLength(6);
    expect(new Set(months.map((m) => m.label)).size).toBe(6);
  });

  it("los totales son la suma de lo que se enseña", () => {
    const s = buildSample("2026-12-22", "es");
    const of = (kind: string) => sum(s.transactions.filter((tx) => tx.kind === kind).map((tx) => tx.amountCents));
    expect(s.expenseCents).toBe(of("expense"));
    expect(s.incomeCents).toBe(of("income"));
    expect(sum(s.categories.map((c) => c.value))).toBe(s.expenseCents);
    expect(new Set(s.categories.map((c) => c.id)).size).toBe(s.categories.length);
    expect(s.months.at(-1)).toMatchObject({ incomeCents: s.incomeCents, expenseCents: s.expenseCents });
    expect(s.investmentsCents).toBe(sum(s.positions.map((p) => p.valueCents)));
    expect(s.pnlCents).toBe(sum(s.positions.map((p) => p.pnlCents)));
    expect(s.walletsCents).toBe(sum(s.wallets.map((w) => w.valueCents)));
    for (const p of s.properties) expect(p.equityCents).toBe(((p.valueCents - p.pendingCents) * p.ownershipPercent) / 100);
    expect(s.accountsCents).toBe(sum(s.accounts.map((a) => a.partCents)));
    expect(s.owedCents).toBe(sum(s.splits.map((split) => split.owedCents)));
    expect(s.netWorthCents).toBe(
      s.accountsCents + s.investmentsCents + s.walletsCents + s.wealth.propertiesCents - s.wealth.mortgagesCents - s.wealth.loansCents,
    );
  });

  it("usa categorías que existen y enseña también una inversión en pérdidas", () => {
    const s = buildSample("2026-12-22", "es");
    const known = new Set(DEFAULT_CATEGORIES.map((c) => c.id));
    expect(s.transactions.every((tx) => known.has(tx.categoryId))).toBe(true);
    expect(s.positions.some((p) => p.pnlCents < 0)).toBe(true);
  });

  it("los objetivos enseñan uno conseguido y otros en marcha, con fecha estimada", () => {
    const { goals } = buildSample("2026-12-22", "es");
    expect(goals.map((g) => g.progress?.percent)).toEqual([60, 40, 100]);
    expect(goals.map((g) => g.progress?.forecast.kind)).toEqual(["date", "date", "reached"]);
    expect(goals.some((g) => g.celebrate)).toBe(false);
  });

  it("en inglés no quedan textos en español y los importes son los mismos", () => {
    const es = buildSample("2026-12-22", "es");
    const en = buildSample("2026-12-22", "en");
    expect(en.transactions.map((tx) => tx.amountCents)).toEqual(es.transactions.map((tx) => tx.amountCents));
    en.transactions.forEach((tx, i) => expect(tx.merchant).not.toBe(es.transactions[i].merchant));
    expect(en.transactions.map((tx) => tx.merchant)).toContain("Weekly shop");
    en.goals.forEach((goal, i) => expect(goal.name).not.toBe(es.goals[i].name));
  });
});
