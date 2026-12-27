import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmCharge, saveRecurring, skipCharge, undoCharge } from "@/features/recurring/service";
import { createFxConverter } from "@/features/transactions/queries";
import type { MoneyAccount, MoneyTransfer, RecurringExpense, Transaction } from "@/lib/db/schema";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { dayAfterKey, monthWeeks } from "./calendar";
import { forecastAccounts } from "./forecast";
import { agendaMonth, loadAgenda } from "./service";
import type { AgendaEvent, AgendaSource } from "./types";

const TODAY = "2026-12-20";

describe("calendario", () => {
  it("las semanas van de lunes a domingo y no enseñan días de otros meses", () => {
    const december = monthWeeks("2026-12");
    expect(december).toHaveLength(5);
    expect(december[0]).toEqual([null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(december[4]).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null, null]);
  });

  it("febrero: justo cuatro semanas si empieza en lunes, y 29 días en bisiesto", () => {
    expect(monthWeeks("2027-02")).toHaveLength(4);
    expect(monthWeeks("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });

  it("ningún día se pierde ni se repite en los meses de cambio de hora", () => {
    for (const [month, days] of [["2026-03", 31], ["2026-10", 31]] as const) {
      const dates = monthWeeks(month).flat().filter(Boolean);
      expect(new Set(dates).size).toBe(days);
      expect(dates).toHaveLength(days);
    }
  });

  it("las flechas no salen del mes", () => {
    expect(dayAfterKey("2026-12-10", "ArrowDown")).toBe("2026-12-17");
    expect(dayAfterKey("2026-12-31", "ArrowRight")).toBe("2026-12-31");
    expect(dayAfterKey("2026-12-03", "ArrowUp")).toBe("2026-12-03");
    expect(dayAfterKey("2026-12-02", "Home")).toBe("2026-12-01");
    expect(dayAfterKey("2026-12-30", "End")).toBe("2026-12-31");
    expect(dayAfterKey("2026-12-10", "a")).toBeNull();
  });

  it("un mes que no vale o queda muy lejos lleva al de hoy", () => {
    expect(agendaMonth("2027-02", TODAY).month).toBe("2027-02");
    for (const bad of [null, "2026-13", "x", "2040-01", "1999-01"]) expect(agendaMonth(bad, TODAY).month).toBe("2026-12");
  });
});

describe("saldo previsto", () => {
  const account = (id: string, openingCents: number, currency = "EUR") => ({ id, name: id, currency, openingCents });
  const event = (date: string, kind: AgendaEvent["kind"], amountCents: number | null, extra: Partial<AgendaEvent> = {}): AgendaEvent => ({
    id: `${date}-${kind}-${amountCents}`, date, title: "x", kind, amountCents, currency: "EUR", status: "planned", accountId: "a", ...extra,
  });
  const tx = (date: string, amountCents: number) => ({ id: date, accountId: "a", kind: "expense", amountCents, date }) as Transaction;
  const run = (events: AgendaEvent[], transactions: Transaction[] = [], transfers: MoneyTransfer[] = [], accounts = [account("a", 100_000)]) =>
    forecastAccounts(accounts, transactions, transfers, events, TODAY, "2026-12-31");

  it("suma lo previsto y dice cuándo toca el punto más bajo", () => {
    const { accounts } = run([event("2026-12-28", "income", 50_000), event("2026-12-22", "expense", 120_000)]);
    expect(accounts[0]).toMatchObject({ todayCents: 100_000, endCents: 30_000, lowestCents: -20_000, lowestDate: "2026-12-22" });
  });

  it("dentro del mismo día no avisa por el orden: solo cuenta cómo acaba", () => {
    expect(run([event("2026-12-22", "expense", 120_000), event("2026-12-22", "income", 50_000)]).accounts[0]).toMatchObject({ lowestCents: 30_000, endCents: 30_000 });
  });

  it("lo apuntado no cuenta dos veces, lo saltado no cuenta y lo atrasado cuenta hoy", () => {
    const { accounts } = run(
      [event("2026-12-10", "expense", 7_000, { status: "done" }), event("2026-12-24", "expense", 9_000, { status: "done" }), event("2026-12-23", "expense", 5_000, { status: "skipped" }), event("2026-11-05", "expense", 1_000, { status: "pending" })],
      [tx("2026-12-10", 7_000), tx("2026-12-24", 9_000)],
    );
    expect(accounts[0]).toMatchObject({ todayCents: 93_000, endCents: 83_000 });
  });

  it("cuenta los traspasos con fecha futura en las dos cuentas", () => {
    const transfer = { id: "t", fromAccountId: "a", toAccountId: "b", amountCents: 40_000, receivedCents: 40_000, date: "2026-12-26" } as MoneyTransfer;
    const { accounts } = run([], [], [transfer], [account("a", 100_000), account("b", 0)]);
    expect(accounts.map((a) => a.endCents)).toEqual([60_000, 40_000]);
  });

  it("sin cuenta o en otra moneda no se inventa a qué saldo va: lo avisa", () => {
    const { accounts, unassigned } = run([event("2026-12-22", "expense", 1_000, { accountId: null }), event("2026-12-22", "expense", 1_000, { currency: "USD" }), event("2026-12-23", "info", null)]);
    expect(accounts[0].endCents).toBe(100_000);
    expect(unassigned).toBe(2);
  });
});

describe("agenda", () => {
  let u: string;
  let account: MoneyAccount;
  beforeEach(async () => {
    await setupTestDb();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${TODAY}T12:00:00Z`));
    u = await createTestUser();
    account = { id: "cta", userId: u, name: "Nómina", kind: "bank", currency: "EUR", openingCents: 100_000, color: "#000000", isDefault: true, createdAt: 0, updatedAt: 0 };
    await tables.accounts.put(u, account);
  });
  afterEach(() => void vi.useRealTimers());

  const load = (month: string, today = TODAY, sources?: readonly AgendaSource[]) => loadAgenda(u, { month, today, accounts: [account], fx: createFxConverter("EUR") }, sources);
  const create = (extra: Record<string, unknown> = {}) =>
    saveRecurring(u, null, { name: "Alquiler", kind: "rent", amountCents: 60_000, chargeDay: 28, startDate: "2026-01-28", accountId: account.id, ...extra }, { today: TODAY });
  const brief = (events: AgendaEvent[]) => events.map((e) => [e.date, e.title, e.status, e.amountCents]);

  it("enseña cobros y pagos del mes, sus totales y el saldo al que se llega", async () => {
    await create();
    await create({ name: "Nómina", kind: "salary", amountCents: 150_000, chargeDay: 31, startDate: "2026-01-31" });
    const agenda = await load("2026-12");
    expect(brief(agenda.events)).toEqual([["2026-12-28", "Alquiler", "planned", 60_000], ["2026-12-31", "Nómina", "planned", 150_000]]);
    expect(agenda.totals).toMatchObject({ incomeCents: 150_000, expenseCents: 60_000 });
    expect(agenda.forecast?.accounts[0]).toMatchObject({ todayCents: 100_000, endCents: 190_000, lowestCents: 40_000, lowestDate: "2026-12-28" });
    // En febrero el 31 es el 28, y se llega con todo lo de en medio.
    const february = await load("2027-02");
    expect(brief(february.events)).toEqual([["2027-02-28", "Alquiler", "planned", 60_000], ["2027-02-28", "Nómina", "planned", 150_000]]);
    expect(february.forecast?.accounts[0].endCents).toBe(100_000 + 3 * 90_000);
  });

  it("lo que ya tocaba espera confirmación; al confirmarlo, saltarlo o deshacerlo la agenda cambia y el saldo cuadra", async () => {
    const r = await create();
    const later = "2027-01-02";
    vi.setSystemTime(new Date(`${later}T12:00:00Z`));
    let agenda = await load("2027-01", later);
    expect(brief(agenda.pending)).toEqual([["2026-12-28", "Alquiler", "pending", 60_000]]);
    expect(agenda.forecast?.accounts[0].endCents).toBe(100_000 - 2 * 60_000);

    // Se pagó otro día y con otro importe: manda lo que pasó.
    await confirmCharge(u, r.id, { date: "2026-12-28", amountCents: 61_000, paidOn: later }, later);
    agenda = await load("2027-01", later);
    expect(agenda.pending).toEqual([]);
    expect(brief(agenda.events)[0]).toEqual([later, "Alquiler", "done", 61_000]);
    expect(agenda.events[0].charge).toMatchObject({ date: "2026-12-28", paidOn: later, status: "posted" });
    expect(agenda.forecast?.accounts[0]).toMatchObject({ todayCents: 39_000, endCents: -21_000 });

    await undoCharge(u, r.id, { date: "2026-12-28" }, later);
    await skipCharge(u, r.id, { date: "2026-12-28" }, later);
    agenda = await load("2027-01", later);
    expect(agenda.pending).toEqual([]);
    expect(agenda.forecast?.accounts[0].todayCents).toBe(100_000);
    expect(brief((await load("2026-12", later)).events)).toEqual([["2026-12-28", "Alquiler", "skipped", 60_000]]);
  });

  it("lo que se apunta solo no pide confirmación aunque la tarea de hoy no haya pasado", async () => {
    await create({ mode: "auto" });
    const day = "2026-12-28";
    vi.setSystemTime(new Date(`${day}T00:30:00Z`));
    const agenda = await load("2026-12", day);
    expect(agenda.pending).toEqual([]);
    expect(agenda.events[0].status).toBe("planned");
    expect(agenda.forecast?.accounts[0].endCents).toBe(40_000);
  });

  it("si se borra el movimiento en Movimientos, esa vez no cuenta como pagada", async () => {
    const r = await create();
    await confirmCharge(u, r.id, { date: "2026-12-28" }, "2026-12-28");
    const [posted] = await tables.transactions.all(u);
    await tables.transactions.delete(u, posted.id);
    expect((await load("2026-12")).events[0].status).toBe("skipped");
  });

  it("uno guardado antes de estos cambios sale con su último mes apuntado", async () => {
    await tables.recurring.put(u, {
      id: "viejo", userId: u, name: "Hipoteca", kind: "mortgage", monthlyCents: 60_000, currency: "EUR", chargeDay: 31, startDate: "2020-01-31", endDate: null,
      pendingCents: null, annualRate: null, categoryId: "vivienda", note: null, lastPaidMonth: "2026-11", createdAt: 0, updatedAt: 0,
    } satisfies RecurringExpense);
    expect(brief((await load("2026-11")).events)).toEqual([["2026-11-30", "Hipoteca", "done", 60_000]]);
    expect(brief((await load("2026-12")).events)).toEqual([["2026-12-31", "Hipoteca", "planned", 60_000]]);
  });

  it("un mes pasado no tiene saldo previsto, y una fuente que falla no tira las demás", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const good: AgendaSource = { id: "dividendos", load: async () => [{ id: "dividendos:1", date: "2026-11-15", title: "Dividendo", kind: "income", amountCents: 500, currency: "EUR", status: "planned", accountId: null }] };
    const bad: AgendaSource = { id: "rota", load: async () => Promise.reject(new Error("no")) };
    const agenda = await load("2026-11", TODAY, [bad, good]);
    expect(agenda.incomplete).toBe(true);
    expect(agenda.forecast).toBeNull();
    expect(brief(agenda.events)).toEqual([["2026-11-15", "Dividendo", "planned", 500]]);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
