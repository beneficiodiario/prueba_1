import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecurringExpense } from "@/lib/db/schema";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { occurrenceTxId } from "./calc";
import { runRecurringTasks } from "./daily";
import { MAX_POSTS_PER_RUN, catchUpRecurring, confirmCharge, deleteRecurring, dismissSuggestion, pauseRecurring, saveRecurring, skipCharge, undoCharge } from "./service";
import { readRecurringState } from "./state";
import { AUTO_USERS_KEY } from "./traces";

const at = (iso: string) => vi.setSystemTime(new Date(iso));
const TODAY = "2026-12-20";
const noon = (date: string) => at(`${date}T12:00:00Z`);

let u: string;
beforeEach(async () => {
  await setupTestDb();
  vi.useFakeTimers({ toFake: ["Date"] });
  noon(TODAY);
  u = await createTestUser();
});
afterEach(() => void vi.useRealTimers());

const input = (extra: Record<string, unknown> = {}) => ({ name: "Netflix", kind: "subscription", amountCents: 1299, chargeDay: 5, startDate: "2026-01-05", mode: "auto", ...extra });
const movements = async (userId = u) => (await tables.transactions.all(userId)).sort((a, b) => a.date.localeCompare(b.date));
const reload = async (id: string) => (await tables.recurring.get(u, id)) as RecurringExpense;
/** Como quedó guardado uno de antes de estos cambios. */
const legacy = (extra: Partial<RecurringExpense> = {}): RecurringExpense => ({
  id: "viejo", userId: u, name: "Hipoteca", kind: "mortgage", monthlyCents: 60_000, currency: "EUR", chargeDay: 1, startDate: "2020-01-01", endDate: null,
  pendingCents: 10_000_000, annualRate: 0.03, categoryId: "vivienda", note: null, lastPaidMonth: "2026-11", createdAt: 0, updatedAt: 0, ...extra,
});

describe("apuntar solo", () => {
  it("apunta lo que toca, una vez, y se pone al día si faltaron revisiones", async () => {
    const r = await saveRecurring(u, null, input(), { today: TODAY });
    expect(await movements()).toEqual([]);
    noon("2027-03-06");
    expect((await catchUpRecurring(u)).posted.map((p) => p.date)).toEqual(["2027-01-05", "2027-02-05", "2027-03-05"]);
    expect((await catchUpRecurring(u)).posted).toEqual([]);
    const rows = await movements();
    expect(rows.map((tx) => [tx.id, tx.date, tx.kind, tx.amountCents, tx.categoryId])).toEqual(
      ["2027-01-05", "2027-02-05", "2027-03-05"].map((d) => [occurrenceTxId(r.id, d), d, "expense", 1299, "suscripciones"]),
    );
    expect((await reload(r.id)).log).toHaveLength(3);
  });

  it("si coinciden la tarea y la aplicación, no duplica", async () => {
    await saveRecurring(u, null, input(), { today: TODAY });
    await saveRecurring(u, null, input({ name: "Nómina", kind: "salary", amountCents: 200_000 }), { today: TODAY });
    noon("2027-01-05");
    await Promise.all([catchUpRecurring(u), catchUpRecurring(u, "Europe/Madrid"), runRecurringTasks()]);
    expect((await movements()).map((tx) => tx.kind).sort()).toEqual(["expense", "income"]);
  });

  it("si se cortó entre el movimiento y el recurrente, el siguiente intento termina el trabajo sin repetirlo", async () => {
    const r = await saveRecurring(u, null, input({ kind: "loan", amountCents: 10_000, pendingCents: 100_000, annualRate: 0.12 }), { today: TODAY });
    noon("2027-01-05");
    await catchUpRecurring(u);
    const after = await reload(r.id);
    expect(after.pendingCents).toBe(91_000);
    // Como si el proceso hubiera muerto antes de guardar el recurrente.
    await tables.recurring.put(u, r);
    await catchUpRecurring(u);
    expect(await reload(r.id)).toMatchObject({ pendingCents: 91_000, log: after.log });
    expect(await movements()).toHaveLength(1);
  });

  it("uno que ya existía no empieza a apuntarse solo, ni al cambiarle otra cosa", async () => {
    await tables.recurring.put(u, legacy());
    await catchUpRecurring(u);
    expect((await runRecurringTasks()).users).toBe(0);
    const { name, kind, monthlyCents, chargeDay, startDate, annualRate } = legacy();
    const saved = await saveRecurring(u, "viejo", { name: `${name} piso`, kind, monthlyCents, chargeDay, startDate, annualRate }, { today: TODAY });
    expect(saved).toMatchObject({ name: "Hipoteca piso", pendingCents: 10_000_000, lastPaidMonth: "2026-11" });
    expect(saved.mode).toBeUndefined();
    await catchUpRecurring(u);
    expect(await movements()).toEqual([]);
  });

  it("al pasar uno a automático, lo atrasado se pregunta y lo de hoy se apunta ya", async () => {
    await tables.recurring.put(u, legacy({ lastPaidMonth: null }));
    const base = { name: "Hipoteca", kind: "mortgage", monthlyCents: 60_000, chargeDay: 1, startDate: "2020-01-01", annualRate: 0.03, mode: "auto" };
    await saveRecurring(u, "viejo", base, { today: TODAY });
    expect(await movements()).toEqual([]);
    await saveRecurring(u, null, input({ chargeDay: 20 }), { today: TODAY });
    expect((await movements()).map((tx) => tx.date)).toEqual([TODAY]);
    noon("2027-01-01");
    expect((await catchUpRecurring(u)).posted).toEqual([{ name: "Hipoteca", date: "2027-01-01" }]);
  });

  it("es el día de la persona, no el del servidor", async () => {
    const r = await saveRecurring(u, null, input({ chargeDay: 21 }), { today: TODAY, timeZone: "Pacific/Auckland" });
    // En Auckland ya es 21; en Madrid y en Honolulu, no.
    at("2026-12-20T14:00:00Z");
    expect((await catchUpRecurring(u, "Pacific/Honolulu")).posted).toEqual([]);
    expect((await readRecurringState(u)).timeZone).toBe("Pacific/Honolulu");
    await runRecurringTasks();
    expect(await movements()).toEqual([]);
    expect((await catchUpRecurring(u, "Pacific/Auckland")).posted).toEqual([{ name: "Netflix", date: "2026-12-21" }]);
    expect((await reload(r.id)).log).toMatchObject([{ date: "2026-12-21", auto: true }]);
    // Un huso inventado se ignora.
    await catchUpRecurring(u, "Marte/Olimpo");
    expect((await readRecurringState(u)).timeZone).toBe("Pacific/Auckland");
  });

  it("el cambio de hora no salta ni repite un día", async () => {
    await saveRecurring(u, null, input({ frequency: { unit: "week", every: 1 }, startDate: "2027-03-28" }), { today: TODAY, timeZone: "Europe/Madrid" });
    // La noche del 27 al 28 de marzo de 2027 dura una hora menos en Madrid.
    for (const time of ["2027-03-27T22:59:00Z", "2027-03-27T23:01:00Z", "2027-03-28T21:59:00Z", "2027-03-28T22:01:00Z"]) {
      at(time);
      await catchUpRecurring(u);
    }
    expect((await movements()).map((tx) => tx.date)).toEqual(["2027-03-28"]);
  });

  it("una pasada tiene tope y la siguiente sigue donde se quedó", async () => {
    for (let i = 0; i < 6; i++) await saveRecurring(u, null, input({ name: `S${i}`, frequency: { unit: "week", every: 1 }, startDate: "2026-12-21" }), { today: TODAY });
    noon("2027-03-20");
    const first = await catchUpRecurring(u);
    expect(first).toMatchObject({ more: true });
    expect(first.posted).toHaveLength(MAX_POSTS_PER_RUN);
    expect(await catchUpRecurring(u)).toMatchObject({ more: false });
    expect(await movements()).toHaveLength(6 * 13);
  });

  it("si la cuenta o la categoría ya no están, se apunta sin ellas", async () => {
    await tables.recurring.put(u, { ...legacy({ mode: "auto", autoFrom: TODAY, since: TODAY, pendingCents: null }), chargeDay: 20, categoryId: "borrada", accountId: "borrada", lastPaidMonth: null });
    await catchUpRecurring(u);
    expect(await movements()).toMatchObject([{ categoryId: "otros-gastos", accountId: null }]);
  });
});

describe("confirmar, saltar y deshacer", () => {
  it("se confirma con otro importe y otra fecha, y dos toques no apuntan dos veces", async () => {
    const r = await saveRecurring(u, null, input({ mode: "ask", chargeDay: 20 }), { today: TODAY });
    expect(await movements()).toEqual([]);
    const charge = { date: TODAY, amountCents: 1500, paidOn: "2026-12-22" };
    const results = await Promise.allSettled([confirmCharge(u, r.id, charge, TODAY), confirmCharge(u, r.id, charge, TODAY)]);
    expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await movements()).toMatchObject([{ id: occurrenceTxId(r.id, TODAY), date: "2026-12-22", amountCents: 1500 }]);
    // El importe de esa vez no cambia el recurrente.
    expect(await reload(r.id)).toMatchObject({ monthlyCents: 1299, log: [{ date: TODAY, status: "posted", amountCents: 1500 }] });
  });

  it("no deja apuntar una fecha que no es suya", async () => {
    const r = await saveRecurring(u, null, input({ mode: "ask" }), { today: TODAY });
    await expect(confirmCharge(u, r.id, { date: "2027-01-06" }, TODAY)).rejects.toMatchObject({ status: 409 });
    await expect(confirmCharge(u, r.id, { date: "2027-01-05", amountCents: 0 }, TODAY)).rejects.toMatchObject({ status: 400 });
  });

  it("saltar no apunta nada y se puede deshacer", async () => {
    const r = await saveRecurring(u, null, input(), { today: TODAY });
    await skipCharge(u, r.id, { date: "2027-01-05" }, TODAY);
    noon("2027-01-06");
    await catchUpRecurring(u);
    expect(await movements()).toEqual([]);
    await undoCharge(u, r.id, { date: "2027-01-05" }, "2027-01-06");
    // Vuelve a estar pendiente, pero ya no se apunta solo: lo decide la persona.
    await catchUpRecurring(u);
    expect(await movements()).toEqual([]);
    await confirmCharge(u, r.id, { date: "2027-01-05" }, "2027-01-06");
    expect(await movements()).toHaveLength(1);
  });

  it("una cuota baja el capital y deshacerla lo devuelve, aunque el movimiento ya se hubiera borrado", async () => {
    await tables.recurring.put(u, legacy());
    const { recurring, transactionId } = await confirmCharge(u, "viejo", { date: "2026-12-01" }, TODAY);
    // 100.000 € al 3 %: 250 € de intereses y 350 € de capital.
    expect(recurring.pendingCents).toBe(9_965_000);
    expect(await undoCharge(u, "viejo", { date: "2026-12-01" }, TODAY)).toMatchObject({ pendingCents: 10_000_000 });
    expect(await tables.transactions.get(u, transactionId)).toBeNull();
    await expect(undoCharge(u, "viejo", { date: "2026-12-01" }, TODAY)).rejects.toMatchObject({ status: 409 });

    // Con más importe del habitual, la diferencia va entera a capital.
    const extra = await confirmCharge(u, "viejo", { date: "2026-12-01", amountCents: 160_000 }, TODAY);
    expect(extra.recurring.pendingCents).toBe(9_865_000);
    await tables.transactions.delete(u, extra.transactionId);
    expect(await undoCharge(u, "viejo", { date: "2026-12-01" }, TODAY)).toMatchObject({ pendingCents: 10_000_000 });
  });

  it("la última cuota no cobra de más y deja la deuda a cero", async () => {
    await tables.recurring.put(u, legacy({ kind: "loan", monthlyCents: 10_000, pendingCents: 4_000, annualRate: 0 }));
    const { recurring, transactionId } = await confirmCharge(u, "viejo", { date: "2026-12-01" }, TODAY);
    expect(recurring.pendingCents).toBe(0);
    expect((await tables.transactions.get(u, transactionId))?.amountCents).toBe(4_000);
    await expect(confirmCharge(u, "viejo", { date: "2027-01-01" }, TODAY)).rejects.toMatchObject({ status: 409 });
  });

  it("adelantar una y deshacerla la deja como si nada", async () => {
    const r = await saveRecurring(u, null, input(), { today: TODAY });
    await confirmCharge(u, r.id, { date: "2027-01-05" }, TODAY);
    expect((await undoCharge(u, r.id, { date: "2027-01-05" }, TODAY)).log).toEqual([]);
    noon("2027-01-05");
    expect((await catchUpRecurring(u)).posted).toHaveLength(1);
  });

  it("en pausa no apunta, y al reanudar no reclama lo de la pausa", async () => {
    const r = await saveRecurring(u, null, input(), { today: TODAY });
    await pauseRecurring(u, r.id, true, { today: TODAY });
    expect(await kv.smembers(AUTO_USERS_KEY)).toEqual([]);
    noon("2027-03-01");
    await catchUpRecurring(u);
    await pauseRecurring(u, r.id, false, { today: "2027-03-01" });
    expect(await movements()).toEqual([]);
    noon("2027-03-05");
    expect((await catchUpRecurring(u)).posted).toEqual([{ name: "Netflix", date: "2027-03-05" }]);
  });

  it("nadie toca los de otra persona", async () => {
    const r = await saveRecurring(u, null, input(), { today: TODAY });
    const other = await createTestUser();
    const tries = [
      () => saveRecurring(other, r.id, input(), { today: TODAY }),
      () => confirmCharge(other, r.id, { date: "2027-01-05" }, TODAY),
      () => skipCharge(other, r.id, { date: "2027-01-05" }, TODAY),
      () => undoCharge(other, r.id, { date: "2027-01-05" }, TODAY),
      () => pauseRecurring(other, r.id, true),
      () => deleteRecurring(other, r.id),
    ];
    for (const attempt of tries) await expect(attempt()).rejects.toMatchObject({ status: 404 });
    expect(await reload(r.id)).toMatchObject({ name: "Netflix" });
    expect(await movements(other)).toEqual([]);
  });
});

describe("guardar", () => {
  it("guarda la frecuencia y lo que supone al mes; los de cada mes quedan como siempre", async () => {
    const yearly = await saveRecurring(u, null, input({ mode: "ask", amountCents: 12_000, frequency: { unit: "month", every: 12 } }), { today: TODAY });
    expect(yearly).toMatchObject({ monthlyCents: 1_000, amountCents: 12_000, frequency: { unit: "month", every: 12 } });
    const plain = await saveRecurring(u, yearly.id, input({ mode: "ask", frequency: { unit: "month", every: 1 } }), { today: TODAY });
    expect(plain).toMatchObject({ monthlyCents: 1_299 });
    expect(await reload(yearly.id)).not.toHaveProperty("amountCents");
    expect(await reload(yearly.id)).not.toHaveProperty("frequency");
  });

  it("rechaza lo que no cuadra", async () => {
    const bad = [{ amountCents: undefined }, { frequency: { unit: "week", every: 53 } }, { frequency: { unit: "month", every: 0 } }, { endDate: "2025-01-01" }, { categoryId: "nomina" }, { kind: "otra" }, { mode: "siempre" }];
    for (const extra of bad) await expect(saveRecurring(u, null, input(extra), { today: TODAY })).rejects.toMatchObject({ status: 400 });
    expect(await tables.recurring.count(u)).toBe(0);
  });

  it("un ingreso o un gasto corriente no arrastran deuda", async () => {
    expect(await saveRecurring(u, null, input({ kind: "salary", pendingCents: 5, annualRate: 0.1 }), { today: TODAY })).toMatchObject({ pendingCents: null, annualRate: null, categoryId: "nomina" });
  });
});

describe("lo que se guarda aparte", () => {
  it("el huso solo se guarda si algo se apunta solo, y se olvida al dejar de hacerlo", async () => {
    const zone = { today: TODAY, timeZone: "Atlantic/Canary" };
    const r = await saveRecurring(u, null, input({ mode: "ask" }), zone);
    expect(await readRecurringState(u)).toEqual({});
    await dismissSuggestion(u, "expense|gimnasio|EUR");
    await saveRecurring(u, r.id, input(), zone);
    expect(await readRecurringState(u)).toEqual({ timeZone: "Atlantic/Canary", dismissed: ["expense|gimnasio|EUR"] });
    expect(await kv.smembers(AUTO_USERS_KEY)).toEqual([u]);
    await deleteRecurring(u, r.id);
    expect(await readRecurringState(u)).toEqual({ dismissed: ["expense|gimnasio|EUR"] });
    expect(await kv.smembers(AUTO_USERS_KEY)).toEqual([]);
  });

  it("al borrar la cuenta no queda nada", async () => {
    await saveRecurring(u, null, input(), { today: TODAY, timeZone: "Atlantic/Canary" });
    await purgeUserData(u);
    expect(await kv.smembers(AUTO_USERS_KEY)).toEqual([]);
    expect(await kv.keys(`u:${u}:*`)).toEqual([]);
  });
});
