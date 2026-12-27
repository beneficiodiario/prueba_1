import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startDashboardMovements } from "@/features/dashboard/movements";
import { resolvePeriod } from "@/features/transactions/period";
import { loadMovementsPage } from "@/features/transactions/page-data";
import type { AccountMember, MoneyAccount, MoneyTransfer, RecurringExpense, SavingsGoal, SplitExpense, Transaction } from "@/lib/db/schema";
import type { KV } from "@/lib/kv";
import { createTestUser, setupTestDb, tables } from "@/test/db";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));
vi.mock("@/features/daily/server/time-zone", () => ({ requestTimeZone: vi.fn(async () => "Europe/Madrid") }));

import { getMonthReview } from "./service";

const TODAY = "2026-12-20";
let ana: string;
let n = 0;

const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const tx = (date: string, amountCents: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, userId: ana, kind: "expense", amountCents, currency: "EUR", date, categoryId: "supermercado", merchant: null, note: null, paymentMethod: null, taxCents: null, receiptId: null, accountId: null, createdAt: at(date), updatedAt: at(date), ...extra,
});
const income = (date: string, amountCents: number, extra: Partial<Transaction> = {}) => tx(date, amountCents, { kind: "income", categoryId: "nomina", ...extra });
const save = (...list: Transaction[]) => tables.transactions.putMany(ana, list);
const account = (id: string, extra: Partial<MoneyAccount> = {}) =>
  tables.accounts.put(ana, { id, userId: ana, name: id, kind: "bank", currency: "EUR", openingCents: 100_000, color: "#00b4d8", isDefault: false, createdAt: at("2026-09-01"), updatedAt: 1, ...extra } as MoneyAccount);
const transfer = (date: string, from: string, to: string, cents: number) =>
  tables.transfers.put(ana, { id: `x${n++}`, userId: ana, fromAccountId: from, toAccountId: to, fromCents: cents, toCents: cents, date, note: null, createdAt: 1, updatedAt: 1 } as unknown as MoneyTransfer);
const recurring = (extra: Partial<RecurringExpense>) =>
  tables.recurring.put(ana, { id: `r${n++}`, userId: ana, kind: "subscription", name: "Música", monthlyCents: 999, currency: "EUR", chargeDay: 5, startDate: "2026-01-05", since: "2026-01-05", mode: "ask", endDate: null, categoryId: "suscripciones", accountId: null, pendingCents: null, annualRate: null, lastPaidMonth: null, note: null, createdAt: at("2026-01-05"), updatedAt: 1, ...extra } as RecurringExpense);
const goal = (extra: Partial<SavingsGoal>) =>
  tables.goals.put(ana, { id: `g${n++}`, userId: ana, name: "Viaje", icon: "plane", color: "#00b4d8", targetCents: 100_000, currency: "EUR", deadline: null, accountId: null, contributions: [], archived: null, celebratedAt: null, createdAt: at("2026-09-01"), updatedAt: 1, ...extra } as SavingsGoal);
const review = (month?: string) => getMonthReview(ana, "EUR", month);

beforeEach(async () => {
  await setupTestDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
  ana = await createTestUser();
});
afterEach(() => void vi.useRealTimers());

describe("los totales son los del inicio y los de Movimientos", () => {
  beforeEach(async () => {
    await account("banco");
    await account("ahorro");
    await transfer("2026-11-10", "banco", "ahorro", 30_000);
    await tables.accountMembers.put(ana, { id: "m1", userId: ana, accountId: "banco", memberId: "u_otra", name: "Luis", shareBps: 4_000, createdAt: 1 } as AccountMember);
    await save(
      income("2026-10-01", 180_000), tx("2026-10-12", 40_000),
      income("2026-11-01", 200_000, { accountId: "banco" }),
      tx("2026-11-05", 50_000, { accountId: "banco" }),
      tx("2026-11-30", 10_000, { currency: "USD", categoryId: "viajes" }),
      income("2026-11-20", 2_500, { categoryId: "reembolsos" }),
      tx("2026-12-01", 7_000), tx("2026-12-20", 1_000), tx("2026-12-28", 9_000), income("2026-12-29", 5_000),
    );
  });

  const movements = async (month: string) => (await loadMovementsPage(ana, { today: TODAY, period: resolvePeriod({ mes: month }, TODAY), rawCategory: null, q: "", limit: 50, editar: undefined })).summary;

  it("en un mes terminado: sin traspasos, con devoluciones, divisas y cuentas repartidas", async () => {
    const { totals, refundsCents, hasShared, open, futureCount, previous } = await review("2026-11");
    expect(totals).toMatchObject({ incomeCents: 202_500, expenseCents: 55_000, netCents: 147_500 });
    expect({ refundsCents, hasShared, open, futureCount }).toEqual({ refundsCents: 2_500, hasShared: true, open: false, futureCount: 0 });
    expect(totals).toEqual(await movements("2026-11"));
    const monthly = await startDashboardMovements(ana)("EUR", TODAY).monthly;
    expect(monthly.find((p) => p.month === "2026-11")).toMatchObject({ incomeCents: totals.incomeCents, expenseCents: totals.expenseCents });
    expect(monthly.find((p) => p.month === "2026-10")).toMatchObject({ incomeCents: previous?.incomeCents, expenseCents: previous?.expenseCents });
  });

  it("en el mes en curso, movimientos futuros incluidos", async () => {
    const { totals, open, futureCount, previous, changes, comparison, average } = await review("2026-12");
    expect(totals).toEqual(await startDashboardMovements(ana)("EUR", TODAY).cashflow);
    expect(totals).toEqual(await movements("2026-12"));
    expect({ open, futureCount }).toEqual({ open: true, futureCount: 2 });
    // Sin terminar, no se compara con nada.
    expect({ previous, changes, average, kind: comparison.kind }).toEqual({ previous: null, changes: null, average: null, kind: "open" });
  });
});

describe("comparaciones", () => {
  it("la media es de los meses anteriores con datos y dice cuántos son", async () => {
    await save(tx("2026-07-01", 10_000), tx("2026-09-10", 20_000), tx("2026-10-10", 30_000), tx("2026-11-10", 60_000));
    const { average, previous, month } = await review();
    expect(month).toBe("2026-11");
    expect(average).toEqual({ months: 3, incomeCents: 0, expenseCents: 20_000, netCents: -20_000 });
    expect(previous).toEqual({ incomeCents: 0, expenseCents: 30_000, netCents: -30_000 });
  });

  it("con un solo mes no compara, y sin nada apuntado tampoco falla", async () => {
    expect(await review()).toMatchObject({ month: "2026-11", firstDate: null, totals: { count: 0 }, previous: null, average: null, changes: null, goals: [], wealth: null });
    await save(tx("2026-11-10", 60_000));
    expect(await review()).toMatchObject({ comparison: { kind: "first" }, previous: null, average: null, changes: null });
  });
});

describe("por revisar", () => {
  it("lo que está sin clasificar, lo previsto sin confirmar y lo dividido sin saldar", async () => {
    await save(tx("2026-01-10", 100), tx("2026-11-03", 500, { categoryId: "otros-gastos" }), tx("2026-11-04", 700, { categoryId: "otros-gastos" }), tx("2026-11-07", 999, { merchant: "MUSICA.COM" }));
    await recurring({ since: "2026-11-01", startDate: "2026-11-05" });
    await recurring({ name: "Nómina extra", kind: "salary", chargeDay: 25, since: "2026-11-01", startDate: "2026-11-25", categoryId: "nomina" });
    const person = (id: string, shareCents: number, paid: boolean, isMe = false) => ({ id, name: id, shareCents, paid, paidAt: null, isMe });
    const split = (id: string, date: string, paid: boolean) =>
      tables.splits.put(ana, { id, userId: ana, title: id, totalCents: 4_000, currency: "EUR", date, mode: "equal", participants: [person("yo", 2_000, true, true), person("luis", 2_000, paid)], note: null, createdAt: 1, updatedAt: 1 } as SplitExpense);
    await split("cena", "2026-11-12", false);
    await split("cine", "2026-11-13", true);
    await split("futuro", "2026-12-10", false);
    const { pending } = await review("2026-11");
    expect(pending.unsorted).toEqual([{ kind: "expense", categoryId: "otros-gastos", count: 2 }]);
    expect(pending.missing).toMatchObject([
      { name: "Música", income: false, date: "2026-11-05", similarDate: "2026-11-07" },
      { name: "Nómina extra", income: true, date: "2026-11-25", similarDate: null },
    ]);
    expect(pending.splits).toEqual({ count: 1, owedCents: 2_000, claims: 0 });
  });

  it("cuenta el día de la persona para decir que un recurrente no llegó", async () => {
    await save(tx("2026-11-10", 100));
    await recurring({ chargeDay: 20, since: "2026-12-01", startDate: "2026-12-20" });
    vi.setSystemTime(new Date("2026-12-19T23:30:00Z"));
    expect((await review("2026-12")).pending.missing).toHaveLength(1);
    vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
    expect((await review("2026-12")).pending.missing).toEqual([]);
  });
});

describe("objetivos y patrimonio", () => {
  it("lo aportado en el mes y lo que ha cambiado la cuenta vinculada", async () => {
    await account("ahorro");
    await save(income("2026-11-10", 15_000, { accountId: "ahorro" }), income("2026-12-05", 90_000, { accountId: "ahorro" }));
    const paid = (date: string, amountCents: number) => ({ id: date, amountCents, date, note: null, createdAt: 1 });
    await goal({ name: "Viaje", contributions: [paid("2026-10-02", 10_000), paid("2026-11-15", 5_000), paid("2026-12-03", 70_000)] });
    await goal({ name: "Coche", accountId: "ahorro", targetCents: 200_000 });
    await goal({ name: "Archivado", archived: { at: 1, savedCents: 0 } });
    const { goals } = await review("2026-11");
    expect(goals.map((g) => [g.goal.name, g.deltaCents, g.goal.progress?.savedCents])).toEqual([["Coche", 15_000, 115_000], ["Viaje", 5_000, 15_000]]);
  });

  it("el patrimonio sale de saldos y deudas con fecha, y no de lo que se dio de alta después", async () => {
    await account("banco");
    await save(tx("2026-10-10", 10_000, { accountId: "banco" }), income("2026-11-10", 40_000, { accountId: "banco" }), income("2026-12-10", 99_000, { accountId: "banco" }));
    expect((await review("2026-11")).wealth).toEqual({ accounts: { beforeCents: 90_000, afterCents: 130_000 }, debts: null, deltaCents: 40_000 });
    // En agosto la cuenta no existía: no se inventa.
    await save(tx("2026-08-10", 500));
    expect((await review("2026-08")).wealth).toBeNull();
  });

  it("una deuda cuenta solo si hay pagos apuntados que la muevan", async () => {
    await save(tx("2026-10-10", 10_000), tx("2026-11-10", 10_000));
    const loan = { id: "prestamo", kind: "loan", name: "Préstamo", pendingCents: 500_000, createdAt: at("2026-09-01") } as const;
    await recurring(loan);
    expect((await review("2026-11")).wealth).toBeNull();
    const posted = (date: string, principalCents: number) => ({ date, status: "posted" as const, principalCents });
    await recurring({ ...loan, log: [posted("2026-11-05", 18_000), posted("2026-12-05", 19_000)] as RecurringExpense["log"] });
    expect((await review("2026-11")).wealth).toEqual({ accounts: null, debts: { beforeCents: 537_000, afterCents: 519_000 }, deltaCents: 18_000 });
  });

  it("sin cuentas, deudas ni objetivos no sale ninguna de las dos cosas", async () => {
    await save(tx("2026-10-10", 10_000), tx("2026-11-10", 10_000));
    expect(await review()).toMatchObject({ goals: [], wealth: null });
  });
});

describe("permisos y coste", () => {
  it("nadie ve en su cierre nada de otra persona", async () => {
    await save(tx("2026-10-10", 10_000), tx("2026-11-10", 10_000));
    await recurring({});
    await goal({});
    await account("banco");
    const luis = await createTestUser();
    expect(await getMonthReview(luis, "EUR", "2026-11")).toMatchObject({ firstDate: null, totals: { count: 0 }, pending: { unsorted: [], missing: [], splits: null }, goals: [], wealth: null });
  });

  it("11 lecturas como mucho, tenga los movimientos que tenga, y no escribe nada", async () => {
    await save(...Array.from({ length: 1_500 }, (_, i) => tx(`2026-${String(1 + (i % 12)).padStart(2, "0")}-10`, 100 + i, { merchant: `Comercio ${i}` })));
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv as unknown as Record<string, unknown>;
    const calls: string[] = [];
    const originals = Object.entries(target).filter(([, fn]) => typeof fn === "function");
    for (const [name, fn] of originals)
      target[name] = (...args: unknown[]) => {
        calls.push(name);
        return (fn as (...a: unknown[]) => unknown).apply(target, args);
      };
    await review("2026-11").finally(() => originals.forEach(([name, fn]) => (target[name] = fn)));
    expect([...new Set(calls)].sort()).toEqual(["get", "hvals"]);
    expect(calls.length).toBeLessThanOrEqual(11);
  });
});
