import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DailyState, Transaction } from "@/lib/db/schema";
import { DAILY_KEY, userKey } from "@/lib/db";
import { ApiError } from "@/server/api";
import { purgeUserData } from "@/server/purge";
import { createTransaction, updateTransaction, type TransactionInput } from "@/server/transactions";
import { updateUserSettings } from "@/server/settings";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { APP_TIME_ZONE } from "@/lib/dates";
import { getAccountsOverview } from "@/features/accounts/service";
import { updateProfile } from "@/features/profile/server/service";
import { loadMovementsData } from "@/features/transactions/queries";
import type { InProgress, ToClose } from "../types";
import { PIECES } from "../velora-goals";
import { PAIRS } from "../velora-pairs";
import { GOAL_STATS_KEY, choosePersonal, closeYesterday, getDailyView, readDailyState, swapVelora } from "./service";

const { getFxRate } = vi.hoisted(() => ({ getFxRate: vi.fn() }));
vi.mock("@/server/market", () => ({ getFxRate }));

const TUESDAY = "2026-12-15";
const WEDNESDAY = "2026-12-16";
const every = [1, 2, 3, 4, 5, 6, 7];
let ana: string;

/** Hora de Madrid (en invierno, UTC+1). */
const setNow = (date: string, time: string) => vi.setSystemTime(new Date(`${date}T${time}:00+01:00`));
const pair = (a: number, b: number) => PAIRS.findIndex(([x, y]) => (x === a && y === b) || (x === b && y === a));

const spend = (amountCents: number, extra: Partial<TransactionInput> = {}): Promise<Transaction> =>
  createTransaction(ana, { kind: "expense", amountCents, currency: "EUR", date: TUESDAY, categoryId: "compras", ...extra });

const state = () => readDailyState(ana) as Promise<DailyState>;
const patch = async (change: Partial<DailyState>) => kv.set(userKey(ana, DAILY_KEY), { ...(await state()), ...change });
/** Pone esa meta de Velora al día en curso. */
const giveVelora = async (index: number) => {
  const { days } = await state();
  await patch({ days: days.map((d, i) => (i === days.length - 1 ? { ...d, velora: index } : d)) });
};

const view = async () => {
  const movements = await loadMovementsData(ana);
  const { accounts, transfers } = await getAccountsOverview(ana, "EUR", movements.transactions);
  return getDailyView(ana, { ...movements, fxCache: new Map(), accounts, transfers, currency: "EUR", timeZone: APP_TIME_ZONE });
};
const close = (day: string) => closeYesterday(ana, day, APP_TIME_ZONE);

async function errorOf(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.then(() => null, (e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

beforeEach(async () => {
  await setupTestDb();
  getFxRate.mockReset().mockResolvedValue(1);
  vi.useFakeTimers({ toFake: ["Date"] });
  setNow(TUESDAY, "08:00");
  ana = await createTestUser();
});
afterEach(() => vi.useRealTimers());

describe("empezar", () => {
  it("da 10, saca la meta de Velora y no juzga el día anterior", async () => {
    await spend(500, { date: "2026-12-14" });
    expect(await view()).toMatchObject({ phase: "new", gain: 10 });
    expect(await close(TUESDAY)).toEqual({ gained: 10, level: 1, leveledUp: false, frames: [], revoked: [] });
    const open = (await view()) as InProgress;
    expect(open).toMatchObject({ phase: "open", streak: 1, level: 1, xpToNext: 50, personal: null, plan: null });
    expect(open.velora).toMatchObject({ xp: 15, broken: false, canSwap: true });
    expect(open.velora?.parts).toHaveLength(2);
    expect(await kv.hgetall(GOAL_STATS_KEY)).toEqual({});
  });
});

describe("cerrar el día de ayer", () => {
  beforeEach(async () => {
    await close(TUESDAY);
    // 5: nada después de las 20:00 · 13: no más de tres compras.
    await giveVelora(pair(5, 13));
    await choosePersonal(ana, { goal: "nada-antes-12", weekdays: every }, APP_TIME_ZONE);
  });

  it("las dos conseguidas: 10 + 15 + 10", async () => {
    await spend(900, { time: "18:00" });
    setNow(WEDNESDAY, "09:00");
    expect(await view()).toMatchObject({ phase: "close", gain: 35, streak: 1, velora: { outcome: "met", xp: 15 }, personal: { outcome: "met", xp: 10 } });
    expect(await close(WEDNESDAY)).toMatchObject({ gained: 35 });
    const after = await state();
    expect(after).toMatchObject({ xp: 45, streak: 2, lastDay: WEDNESDAY });
    expect(after.days.map((d) => [d.date, d.entered, d.veloraMet, d.personal?.met])).toEqual([
      [TUESDAY, true, true, true],
      [WEDNESDAY, true, undefined, undefined],
    ]);
    expect(await kv.hgetall(GOAL_STATS_KEY)).toEqual({ [`v${pair(5, 13)}:ok`]: 1, "p:nada-antes-12:ok": 1 });
  });

  it("un ticket de las 11:20 escaneado por la tarde rompe la suya; fallar da 5", async () => {
    setNow(TUESDAY, "13:00");
    await spend(400, { time: "11:20" });
    expect((await view()) as InProgress).toMatchObject({ personal: { broken: true, brokenAt: "11:20", xp: 5 }, velora: { broken: false } });
    setNow(WEDNESDAY, "09:00");
    expect(await close(WEDNESDAY)).toMatchObject({ gained: 30 });
  });

  it("sin hora no se da por buena, y se pide solo cuando decide algo", async () => {
    const book = await spend(1200);
    await spend(6000, { categoryId: "suministros" });
    setNow(WEDNESDAY, "09:00");
    const before = (await view()) as ToClose;
    expect(before).toMatchObject({ gain: 30, personal: { outcome: "time", xp: 5 } });
    expect(before.expenses.map((e) => [e.transaction.categoryId, e.counts, e.needsTime])).toEqual([
      ["compras", true, true],
      ["suministros", false, false],
    ]);
    await updateTransaction(ana, book.id, { kind: "expense", amountCents: 1200, currency: "EUR", date: TUESDAY, categoryId: "compras", time: "17:30" });
    expect(await view()).toMatchObject({ gain: 35, personal: { outcome: "met" } });
  });

  it("pulsar dos veces no suma dos veces, ni a la vez", async () => {
    setNow(WEDNESDAY, "09:00");
    const both = await Promise.all([close(WEDNESDAY), close(WEDNESDAY)]);
    expect(both.map((r) => r.gained).sort()).toEqual([0, 35]);
    expect(await close(WEDNESDAY)).toMatchObject({ gained: 0, frames: [] });
    expect((await state()).xp).toBe(45);
    expect(Object.values(await kv.hgetall<number>(GOAL_STATS_KEY))).toEqual([1, 1]);
  });

  it("con la pantalla abierta desde ayer no cierra otro día", async () => {
    setNow(WEDNESDAY, "00:05");
    for (const day of [TUESDAY, "2026-12-17", null, 3]) expect((await errorOf(close(day as string))).status).toBe(409);
    expect((await state()).lastDay).toBe(TUESDAY);
  });

  it("si faltó un día, cobra ese día la suya pero no hay meta de Velora que cobrar", async () => {
    setNow("2026-12-17", "09:00");
    const seen = (await view()) as ToClose;
    expect(seen).toMatchObject({ yesterday: WEDNESDAY, velora: null, gain: 20, streak: 1 });
    expect(await close("2026-12-17")).toMatchObject({ gained: 20 });
    expect(await state()).toMatchObject({ streak: 2 });
    expect(((await view()) as InProgress).week.map((d) => d.entered)).toEqual([false, true, false, true, false, false, false]);
  });

  it("lo que apunta otra persona en una cuenta compartida no cuenta", async () => {
    await createTransaction(ana, { kind: "expense", amountCents: 500, currency: "EUR", date: TUESDAY, categoryId: "compras", time: "10:00" }, { createdBy: "miembro" });
    setNow(WEDNESDAY, "09:00");
    const before = (await view()) as ToClose;
    expect(before.expenses).toEqual([]);
    expect(before.gain).toBe(35);
  });
});

describe("un gasto que aparece después", () => {
  const spendLate = (time: string) => spend(700, { time });

  beforeEach(async () => {
    await close(TUESDAY);
    await giveVelora(pair(5, 13));
    await choosePersonal(ana, { goal: "nada-antes-12", weekdays: every }, APP_TIME_ZONE);
    setNow(WEDNESDAY, "09:00");
    await close(WEDNESDAY);
    await giveVelora(pair(5, 13));
  });

  it("si rompe una meta ya cobrada, se queda en 5, una sola vez", async () => {
    setNow(WEDNESDAY, "19:00");
    await spendLate("11:00");
    setNow("2026-12-17", "09:00");
    const closed = await close("2026-12-17");
    expect(closed.revoked).toEqual([{ date: TUESDAY, xp: 5 }]);
    expect(closed.gained).toBe(35);
    expect((await state()).xp).toBe(45 - 5 + 35);
    expect((await state()).days[0]).toMatchObject({ date: TUESDAY, veloraMet: true, personal: { met: false } });
    setNow("2026-12-18", "09:00");
    expect((await close("2026-12-18")).revoked).toEqual([]);
  });

  it("si no la rompe, no cambia nada", async () => {
    setNow(WEDNESDAY, "19:00");
    await spendLate("17:00");
    setNow("2026-12-17", "09:00");
    expect((await close("2026-12-17")).revoked).toEqual([]);
  });
});

describe("niveles", () => {
  it("al llegar al 5 se lleva el marco, y no se le quita", async () => {
    await close(TUESDAY);
    await patch({ xp: 415 });
    setNow(WEDNESDAY, "09:00");
    expect(await close(WEDNESDAY)).toMatchObject({ level: 5, leveledUp: true, frames: ["marea"] });
    const profile = await updateProfile(ana, { name: "Ana", email: "ana@example.test" }, { frameId: "marea" });
    expect(profile.frameId).toBe("marea");
  });

  it("subir sin marco también se cuenta", async () => {
    await close(TUESDAY);
    await patch({ xp: 55 });
    setNow(WEDNESDAY, "09:00");
    expect(await close(WEDNESDAY)).toMatchObject({ level: 2, leveledUp: true, frames: [] });
  });
});

describe("cambiar la meta de Velora", () => {
  it("una vez al día, y sale otra distinta", async () => {
    expect((await errorOf(swapVelora(ana, APP_TIME_ZONE))).status).toBe(409);
    await close(TUESDAY);
    const [first] = (await state()).days.slice(-1);
    await swapVelora(ana, APP_TIME_ZONE);
    const [second] = (await state()).days.slice(-1);
    expect(second.velora).not.toBe(first.velora);
    expect(((await view()) as InProgress).velora?.canSwap).toBe(false);
    expect((await errorOf(swapVelora(ana, APP_TIME_ZONE))).message).toContain("Ya la has cambiado hoy");
    setNow(WEDNESDAY, "09:00");
    expect((await errorOf(swapVelora(ana, APP_TIME_ZONE))).message).toContain("Cierra antes");
    await close(WEDNESDAY);
    await swapVelora(ana, APP_TIME_ZONE);
  });

  it("no sirve para librarse de una ya rota", async () => {
    await close(TUESDAY);
    await giveVelora(pair(5, 13));
    setNow(TUESDAY, "21:00");
    await spend(300, { time: "20:30" });
    expect(((await view()) as InProgress).velora).toMatchObject({ broken: true, canSwap: false, brokenAt: "20:30" });
    expect((await errorOf(swapVelora(ana, APP_TIME_ZONE))).message).toContain("ya no ha salido");
  });
});

describe("elegir la meta propia", () => {
  beforeEach(async () => {
    await close(TUESDAY);
  });

  it("empieza hoy si aún se puede; si ha pasado su hora, mañana", async () => {
    expect(await choosePersonal(ana, { goal: "nada-antes-12", weekdays: [2, 2, 1] }, APP_TIME_ZONE)).toEqual({ startsTomorrow: false });
    expect(((await view()) as InProgress).plan).toMatchObject({ goal: "nada-antes-12", weekdays: [1, 2], startsTomorrow: false });
    // Hoy ya cuenta una: la nueva espera.
    expect(await choosePersonal(ana, { goal: "cafe-uno", weekdays: every }, APP_TIME_ZONE)).toEqual({ startsTomorrow: true });
    const open = (await view()) as InProgress;
    expect(open.personal?.parts[0].text).toBe("No gastar nada antes de las 12:00");
    expect(open.plan).toMatchObject({ goal: "cafe-uno", startsTomorrow: true });
  });

  it("a las 13:00 «nada antes de las 12:00» ya no se puede empezar hoy", async () => {
    setNow(TUESDAY, "13:00");
    expect(await choosePersonal(ana, { goal: "nada-antes-12", weekdays: every }, APP_TIME_ZONE)).toEqual({ startsTomorrow: true });
    expect(((await view()) as InProgress).personal).toBeNull();
  });

  it("descansa los días sin marcar", async () => {
    await choosePersonal(ana, { goal: "nada-antes-12", weekdays: [1] }, APP_TIME_ZONE);
    const open = (await view()) as InProgress;
    expect(open.personal).toBeNull();
    expect(open.plan).toMatchObject({ goal: "nada-antes-12", startsTomorrow: false });
    setNow(WEDNESDAY, "09:00");
    expect(await view()).toMatchObject({ phase: "close", personal: null });
  });

  it("solo vale una de la lista, con algún día; quitarla vale siempre", async () => {
    for (const bad of [{ goal: "gastar-mucho", weekdays: every }, { goal: "cafe-uno", weekdays: [] }, { goal: "cafe-uno", weekdays: [8] }, { goal: "cafe-uno" }, null]) {
      expect((await errorOf(choosePersonal(ana, bad, APP_TIME_ZONE))).status).toBe(400);
    }
    await choosePersonal(ana, { goal: null, weekdays: [] }, APP_TIME_ZONE);
    expect(((await view()) as InProgress).plan).toBeNull();
  });
});

describe("lo que se ve durante el día", () => {
  it("propone la acción que falta: escanear, anotar o poner la hora", async () => {
    await close(TUESDAY);
    const note = PAIRS.findIndex((p) => p.some((i) => PIECES[i].rule.type === "biggest" && PIECES[i].text.es.includes("nota")));
    await giveVelora(note);
    setNow(TUESDAY, "10:00");
    const tx = await spend(900, { time: "09:30" });
    const parts = ((await view()) as InProgress).velora!.parts;
    expect(parts.map((p) => p.action)).toContainEqual(expect.objectContaining({ type: "edit", missing: "note", transaction: expect.objectContaining({ id: tx.id }) }));
  });

  it("con una mitad rota, la otra deja de pedir nada", async () => {
    await close(TUESDAY);
    const gap = PIECES.findIndex((p) => p.rule.type === "gap");
    const morning = PIECES.findIndex((p, i) => p.topic === "hours" && "to" in p.rule && pair(i, gap) >= 0);
    await giveVelora(pair(morning, gap));
    setNow(TUESDAY, "10:00");
    await spend(900);
    await spend(300, { time: "09:30" });
    const { velora } = (await view()) as InProgress;
    expect(velora).toMatchObject({ broken: true, brokenAt: "09:30", xp: 5 });
    expect(velora?.parts.map((p) => [p.state, p.action])).toEqual(expect.arrayContaining([["broken", null], ["idle", null]]));
  });

  it("a quien tiene otra moneda le salen los importes en la suya", async () => {
    await updateUserSettings(ana, { baseCurrency: "MXN" });
    await close(TUESDAY);
    await choosePersonal(ana, { goal: "menos-10-antes-12", weekdays: every }, APP_TIME_ZONE);
    // 150 pesos no llegan a los 200 de «menos de 10».
    await spend(15_000, { currency: "MXN", time: "09:00" });
    setNow(WEDNESDAY, "09:00");
    await close(WEDNESDAY);
    expect((await state()).days[0].personal).toEqual({ goal: "menos-10-antes-12", met: true });
  });

  it("en Canarias son una hora menos: a las 11:30 de allí aún se puede empezar «antes de las 12:00»", async () => {
    await close(TUESDAY);
    setNow(TUESDAY, "12:30");
    expect(await choosePersonal(ana, { goal: "nada-antes-12", weekdays: every }, "Atlantic/Canary")).toEqual({ startsTomorrow: false });
  });
});

it("solo se guardan los 14 últimos días, y al borrar la cuenta no queda nada", async () => {
  for (let i = 1; i <= 20; i++) {
    const date = `2027-01-${String(i).padStart(2, "0")}`;
    setNow(date, "09:00");
    await close(date);
  }
  const { days, streak, seen } = await state();
  expect(days).toHaveLength(14);
  expect(days.at(-1)?.date).toBe("2027-01-20");
  expect(streak).toBe(20);
  expect(new Set(seen).size).toBe(20);
  await purgeUserData(ana);
  expect(await readDailyState(ana)).toBeNull();
  expect(await tables.transactions.count(ana)).toBe(0);
});
