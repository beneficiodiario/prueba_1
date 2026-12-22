import { beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { CHART_COLORS } from "@/components/charts/palette";
import { addDays, todayISO } from "@/lib/dates";
import { loadTransactions } from "@/server/transactions";
import { payRecurring, saveRecurring } from "@/features/recurring/service";
import { loadMovementsPage, NO_ACCOUNT } from "@/features/transactions/page-data";
import {
  createTransactionForUser,
  deleteTransactionForUser,
  restoreTransactionForUser,
  updateTransactionForUser,
} from "@/features/transactions/service";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));

import { buildLedger, computeBalances } from "./calc";
import { createTransfer, deleteAccount, deleteTransfer, getAccountsHistory, getAccountsOverview, listAccounts, saveAccount } from "./service";

beforeAll(async () => {
  await setupTestDb();
});

const today = todayISO();
const account = (name: string, balanceCents = 0, extra: object = {}) => ({
  name,
  kind: "bank",
  currency: "EUR",
  balanceCents,
  color: CHART_COLORS[0],
  ...extra,
});
const expense = (accountId: string | null, amountCents: number, extra: object = {}) => ({
  kind: "expense",
  amountCents,
  currency: "EUR",
  date: today,
  categoryId: "supermercado",
  accountId,
  ...extra,
});
const balancesOf = async (userId: string) =>
  Object.fromEntries((await getAccountsOverview(userId, "EUR")).accounts.map((a) => [a.name, a.balanceCents]));

describe("cálculo de saldos", () => {
  const txs = [
    { id: "1", createdAt: 1, accountId: "a", kind: "expense" as const, amountCents: 300, date: "2026-12-01" },
    { id: "2", createdAt: 2, accountId: "a", kind: "income" as const, amountCents: 1000, date: "2026-12-02" },
    { id: "3", createdAt: 3, accountId: null, kind: "expense" as const, amountCents: 999, date: "2026-12-02" },
    { id: "4", createdAt: 4, accountId: "a", kind: "expense" as const, amountCents: 50, date: "2026-12-31" },
  ];
  const transfers = [
    { id: "t", createdAt: 5, fromAccountId: "a", toAccountId: "b", amountCents: 200, receivedCents: 210, date: "2026-12-03" },
  ];

  it("suma movimientos y traspasos, y deja aparte lo que tiene fecha futura", () => {
    const out = computeBalances([{ id: "a", openingCents: 5000 }, { id: "b", openingCents: -100 }], txs, transfers, "2026-12-14");
    expect(out.get("a")).toEqual({ balanceCents: 5500, upcomingCents: -50 });
    expect(out.get("b")).toEqual({ balanceCents: 110, upcomingCents: 0 });
  });

  it("el extracto va del más reciente al más antiguo con el saldo tras cada apunte", () => {
    const ledger = buildLedger({ id: "a", openingCents: 5000 }, txs, transfers);
    expect(ledger.map((l) => [l.id, l.deltaCents, l.balanceCents])).toEqual([
      ["4", -50, 5450],
      ["t", -200, 5500],
      ["2", 1000, 5700],
      ["1", -300, 4700],
    ]);
  });
});

describe("cuentas", () => {
  it("un gasto baja solo el saldo de su cuenta; moverlo, editarlo o borrarlo lo recalcula", async () => {
    const u = await createTestUser();
    const bank = await saveAccount(u, null, account("Banco", 100_000));
    const cash = await saveAccount(u, null, account("Efectivo", 5_000, { kind: "cash" }));
    const tx = await createTransactionForUser(u, expense(bank.id, 2_500));
    expect(tx.accountId).toBe(bank.id);
    expect(await balancesOf(u)).toEqual({ Banco: 97_500, Efectivo: 5_000 });

    await updateTransactionForUser(u, tx.id, { accountId: cash.id });
    expect(await balancesOf(u)).toEqual({ Banco: 100_000, Efectivo: 2_500 });
    await updateTransactionForUser(u, tx.id, { amountCents: 1_000 });
    expect(await balancesOf(u)).toEqual({ Banco: 100_000, Efectivo: 4_000 });

    const deleted = await deleteTransactionForUser(u, tx.id);
    expect(await balancesOf(u)).toEqual({ Banco: 100_000, Efectivo: 5_000 });
    await restoreTransactionForUser(u, deleted);
    expect(await balancesOf(u)).toEqual({ Banco: 100_000, Efectivo: 4_000 });
  });

  it("rechaza cuentas ajenas, inexistentes o en otra moneda", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const foreign = await saveAccount(other, null, account("Ajena"));
    const usd = await saveAccount(u, null, account("Dólares", 0, { currency: "USD" }));
    await expect(createTransactionForUser(u, expense(foreign.id, 100))).rejects.toMatchObject({ status: 400 });
    await expect(createTransactionForUser(u, expense(usd.id, 100))).rejects.toMatchObject({ fieldErrors: { accountId: expect.any(String) } });
    const tx = await createTransactionForUser(u, expense(usd.id, 100, { currency: "USD" }));
    // Cambiar solo la moneda de un movimiento con cuenta también descuadraría el saldo.
    await expect(updateTransactionForUser(u, tx.id, { currency: "EUR" })).rejects.toMatchObject({ status: 400 });
    expect(await tables.transactions.count(u)).toBe(1);
  });

  it("siempre hay exactamente una principal", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("A"));
    const b = await saveAccount(u, null, account("B"));
    const main = async () => (await listAccounts(u)).filter((x) => x.isDefault).map((x) => x.name);
    expect(await main()).toEqual(["A"]);
    await saveAccount(u, b.id, account("B", 0, { isDefault: true }));
    expect(await main()).toEqual(["B"]);
    await saveAccount(u, b.id, account("B", 0, { isDefault: false }));
    expect(await main()).toEqual(["B"]);
    await deleteAccount(u, b.id);
    expect(await main()).toEqual(["A"]);
    await expect(saveAccount(u, null, account("a"))).rejects.toMatchObject({ fieldErrors: { name: expect.any(String) } });
    await deleteAccount(u, a.id);
    expect(await listAccounts(u)).toEqual([]);
  });

  it("ajustar el saldo lo deja en lo indicado; sin saldo no lo toca, y la moneda no cambia", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("Banco", 10_000));
    await createTransactionForUser(u, expense(a.id, 3_000));
    await createTransactionForUser(u, expense(a.id, 500, { date: addDays(today, 10) }));
    await saveAccount(u, a.id, account("Banco", -1_234));
    expect(await balancesOf(u)).toEqual({ Banco: -1_234 });
    const renamed = await saveAccount(u, a.id, account("Otro", undefined, { balanceCents: undefined, currency: "USD" }));
    expect(renamed.currency).toBe("EUR");
    expect(await balancesOf(u)).toEqual({ Otro: -1_234 });
  });

  it("el total convierte a la moneda base", async () => {
    const u = await createTestUser();
    await saveAccount(u, null, account("Euros", 1_000));
    await saveAccount(u, null, account("Dólares", 4_000, { currency: "USD" }));
    expect((await getAccountsOverview(u, "EUR")).totalCents).toBe(3_000);
  });
});

describe("traspasos", () => {
  it("mueven saldo sin contar como gasto y se deshacen al borrarlos", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("A", 10_000));
    const b = await saveAccount(u, null, account("B"));
    const t = await createTransfer(u, { fromAccountId: a.id, toAccountId: b.id, amountCents: 4_000, date: today });
    expect(await balancesOf(u)).toEqual({ A: 6_000, B: 4_000 });
    expect(await tables.transactions.count(u)).toBe(0);
    await deleteTransfer(u, t.id);
    expect(await balancesOf(u)).toEqual({ A: 10_000, B: 0 });
    await expect(createTransfer(u, { fromAccountId: a.id, toAccountId: a.id, amountCents: 1, date: today })).rejects.toMatchObject({ status: 400 });
  });

  it("entre monedas distintas exige lo que llega", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("A", 10_000));
    const b = await saveAccount(u, null, account("B", 0, { currency: "USD" }));
    const input = { fromAccountId: a.id, toAccountId: b.id, amountCents: 1_000, date: today };
    await expect(createTransfer(u, input)).rejects.toMatchObject({ fieldErrors: { receivedCents: expect.any(String) } });
    await createTransfer(u, { ...input, receivedCents: 1_100 });
    expect(await balancesOf(u)).toEqual({ A: 9_000, B: 1_100 });
  });
});

describe("eliminar una cuenta", () => {
  it("conserva los movimientos sin cuenta y no descuadra las demás", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("A", 10_000));
    const b = await saveAccount(u, null, account("B"));
    const tx = await createTransactionForUser(u, expense(a.id, 500));
    await createTransfer(u, { fromAccountId: a.id, toAccountId: b.id, amountCents: 2_000, date: today });
    const recurring = await saveRecurring(u, null, {
      name: "Alquiler",
      kind: "rent",
      monthlyCents: 700,
      chargeDay: 1,
      startDate: today,
      accountId: a.id,
    });
    const snapshot = await deleteTransactionForUser(u, (await createTransactionForUser(u, expense(a.id, 1))).id);

    expect(await deleteAccount(u, a.id)).toEqual({ unlinked: 1, stoppedSharing: false });
    expect(await balancesOf(u)).toEqual({ B: 2_000 });
    expect((await tables.transactions.get(u, tx.id))?.accountId).toBeNull();
    expect((await restoreTransactionForUser(u, snapshot)).accountId).toBeNull();
    // Un recurrente que apuntaba a la cuenta borrada se sigue pudiendo cobrar.
    const paid = await payRecurring(u, recurring.id);
    expect((await tables.transactions.get(u, paid.transactionId))?.accountId).toBeNull();

    await deleteAccount(u, b.id);
    expect(await tables.transfers.count(u)).toBe(0);
  });
});

describe("recurrentes y filtro de movimientos", () => {
  it("el cargo recurrente sale de su cuenta", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("A", 1_000));
    const r = await saveRecurring(u, null, { name: "Luz", kind: "utility", monthlyCents: 300, chargeDay: 1, startDate: today, accountId: a.id });
    await payRecurring(u, r.id);
    const [row] = (await getAccountsOverview(u, "EUR")).accounts;
    expect(row.balanceCents + row.upcomingCents).toBe(700);
  });

  it("filtra por cuenta (también los que no tienen) sin tocar los presupuestos", async () => {
    const u = await createTestUser();
    const a = await saveAccount(u, null, account("A"));
    await createTransactionForUser(u, expense(a.id, 100));
    await createTransactionForUser(u, expense(null, 40));
    const query = { today, period: { from: today, to: today }, rawCategory: null, q: "", limit: 50 };
    const load = async (rawAccount: string | null) => {
      const page = await loadMovementsPage(u, { ...query, rawAccount });
      return [page.accountFilter, page.total, page.summary.expenseCents];
    };
    expect(await load(a.id)).toEqual([a.id, 1, 100]);
    expect(await load(NO_ACCOUNT)).toEqual([NO_ACCOUNT, 1, 40]);
    expect(await load("no-existe")).toEqual([null, 2, 140]);
  });
});

describe("historial de saldos", () => {
  it("parte del saldo inicial, aplica cada movimiento en su fecha y acaba en el saldo de hoy", async () => {
    const userId = await createTestUser();
    const main = await saveAccount(userId, null, account("Principal", 1_000));
    const usd = await saveAccount(userId, null, account("Dólares", 400, { currency: "USD" }));
    await createTransactionForUser(userId, expense(main.id, 300, { date: addDays(today, -10) }));
    await createTransactionForUser(userId, expense(null, 999, { date: addDays(today, -10) }));
    const overview = await getAccountsOverview(userId, "EUR");
    const history = await getAccountsHistory(overview, await loadTransactions(userId), "EUR", [addDays(today, -11), addDays(today, -10), today]);
    // 0,5 € por dólar: 200 de la cuenta en USD en todas las fechas.
    expect(usd.currency).toBe("USD");
    expect(history.map((p) => p.valueCents)).toEqual([1_200, 900, 900]);
    expect(history.at(-1)?.valueCents).toBe(overview.totalCents);
  });
});
