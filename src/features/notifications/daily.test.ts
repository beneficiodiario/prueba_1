import { randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Category } from "@/lib/categories";
import { addDays } from "@/lib/dates";
import { DAILY_KEY, PUSH_STATE_KEY, userKey } from "@/lib/db";
import type { DailyState, PushDevice, PushState, RecurringExpense, Transaction } from "@/lib/db/schema";
import type { BudgetWithProgress } from "@/features/transactions/queries";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import type { PushMessage } from "./messages";

const { getFxRate } = vi.hoisted(() => ({ getFxRate: vi.fn() }));
vi.mock("@/server/market", () => ({ getFxRate }));
const flags = vi.hoisted(() => ({ daily: true }));
vi.mock("@/lib/site", async (original) => ({
  ...(await original<typeof import("@/lib/site")>()),
  get DAILY_ENABLED() {
    return flags.daily;
  },
}));
const sent: { userId: string; message: PushMessage }[] = [];
let failing: string | null = null;
vi.mock("./send", () => ({
  sendToDevices: vi.fn(async (userId: string, devices: PushDevice[], messageFor: (lang: "es" | "en") => PushMessage) => {
    if (userId === failing) throw new Error("caído");
    for (const device of devices) sent.push({ userId, message: messageFor(device.lang) });
    return { sent: devices.length, failed: 0 };
  }),
}));

import { budgetAlerts, dueConfirmations, dueReminder, pendingGoals, runDailyNotifications, secondsLeftToday } from "./daily";

const TODAY = "2026-12-22";
const at = (day: string) => new Date(`${day}T12:00:00+01:00`).getTime();
let ana: string;

async function addDevice(userId: string, createdAt = at(TODAY)) {
  const id = randomUUID().replaceAll("-", "");
  const device: PushDevice = { id, userId, channel: "android", token: id, label: "App", lang: "es", createdAt };
  await kv.atomic([tables.pushDevices.putOp(userId, device), { op: "sadd", key: "push:users", member: userId }]);
  return device;
}

const recurring = (name: string, chargeDay: number, extra: Partial<RecurringExpense> = {}) =>
  tables.recurring.put(ana, {
    id: randomUUID(), userId: ana, kind: "subscription", name, monthlyCents: 999, currency: "EUR", chargeDay, startDate: "2026-01-01",
    endDate: null, categoryId: "suscripciones", accountId: null, pendingCents: null, annualRate: null, lastPaidMonth: null, note: null, createdAt: 1, updatedAt: 1, ...extra,
  } as RecurringExpense);

const spend = (amountCents: number, date = TODAY, extra: Partial<Transaction> = {}) =>
  tables.transactions.put(ana, {
    id: randomUUID(), userId: ana, kind: "expense", amountCents, currency: "EUR", date, categoryId: "supermercado", merchant: null, note: null,
    paymentMethod: null, taxCents: null, receiptId: null, createdAt: at(date), updatedAt: at(date), ...extra,
  } as Transaction);

/** Como si la última revisión hubiera sido otro día, para poder repetirla. */
const setLastReview = (lastDay: string) => kv.set(userKey(ana, PUSH_STATE_KEY), { lastDay } satisfies PushState);

const titles = () => sent.map((s) => s.message.title);
const run = async (day = TODAY) => {
  sent.length = 0;
  return runDailyNotifications(day);
};

beforeEach(async () => {
  await setupTestDb();
  sent.length = 0;
  failing = null;
  flags.daily = true;
  getFxRate.mockReset().mockResolvedValue(1);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  ana = await createTestUser();
  await addDevice(ana);
});

describe("cargos recurrentes", () => {
  it("avisa la víspera, una vez, y no de lo ya apuntado ni de lo terminado", async () => {
    await recurring("Alquiler", 23);
    await recurring("Luz", 24);
    await recurring("Pagado", 23, { lastPaidMonth: "2026-12" });
    await recurring("Terminado", 23, { endDate: "2026-12-10" });
    await recurring("Futuro", 23, { startDate: "2027-01-01" });
    expect(await run()).toEqual({ users: 1, sent: 1, failed: 0, pending: 0 });
    expect(titles()).toEqual(["Mañana se cobra Alquiler"]);
    expect(await run()).toMatchObject({ sent: 0 });
  });

  it("«mañana se cobra» no se entrega al día siguiente: caduca a medianoche en Madrid", async () => {
    expect(secondsLeftToday(new Date("2026-12-22T08:00:00Z"))).toBe(15 * 3600);
    expect(secondsLeftToday(new Date("2026-07-22T08:00:00Z"))).toBe(14 * 3600);
    expect(secondsLeftToday(new Date("2026-12-22T23:00:00Z"))).toBe(24 * 3600);
    await recurring("Alquiler", 23);
    await run();
    expect(sent[0].message.ttl).toBeLessThanOrEqual(24 * 3600);
  });

  it("si un día no hubo revisión, avisa también de los de hoy", async () => {
    await run("2026-12-20");
    await recurring("Alquiler", 22);
    await recurring("Luz", 23);
    await run("2026-12-22");
    expect(titles()).toEqual(["2 cargos entre hoy y mañana"]);
  });

  it("el cargo del 31 avisa el 29 de un mes de 30 días, y el del día 1 avisa el mes anterior", async () => {
    await recurring("Alquiler", 31);
    await recurring("Gimnasio", 1);
    await run("2026-11-29");
    expect(titles()).toEqual(["Mañana se cobra Alquiler"]);
    await run("2026-11-30");
    expect(titles()).toEqual(["Mañana se cobra Gimnasio"]);
  });
});

describe("recurrentes por confirmar", () => {
  const DUE_TODAY = 22;

  it("avisa el día que toca, una vez, sin importes, y solo de los que piden confirmación", async () => {
    await recurring("Nómina", DUE_TODAY, { kind: "salary", mode: "ask", since: "2026-12-01" });
    await recurring("De siempre", DUE_TODAY);
    await runDailyNotifications(TODAY);
    await runDailyNotifications(TODAY);
    const confirm = sent.filter((s) => s.message.tag === "recurring-confirm");
    expect(confirm.map((s) => [s.message.title, s.message.url])).toEqual([["Confirma Nómina", "/app/agenda"]]);
    expect(confirm[0].message.body).not.toMatch(/\d/);
  });

  it("los ingresos no avisan la víspera", async () => {
    await recurring("Nómina", 23, { kind: "salary", mode: "ask", since: "2026-12-01" });
    await run();
    expect(sent).toEqual([]);
  });

  it("si un día no hubo revisión, avisa de lo de en medio y no repite lo ya avisado", () => {
    const row = { id: "r", kind: "subscription", name: "Gimnasio", monthlyCents: 999, chargeDay: 20, startDate: "2026-01-20", endDate: null, pendingCents: null, annualRate: null, lastPaidMonth: null, mode: "ask", since: "2026-12-01" } as RecurringExpense;
    expect(dueConfirmations([row], "2026-12-22", "2026-12-19")).toEqual(["Gimnasio"]);
    expect(dueConfirmations([row], "2026-12-22", "2026-12-20")).toEqual([]);
    expect(dueConfirmations([{ ...row, log: [{ date: "2026-12-20", status: "skipped" }] }], "2026-12-22", "2026-12-19")).toEqual([]);
  });
});

describe("presupuestos", () => {
  beforeEach(() => tables.budgets.put(ana, { id: "b1", userId: ana, categoryId: "supermercado", monthlyLimitCents: 10_000, currency: "EUR", createdAt: 1, updatedAt: 1 }));

  it("avisa al llegar al 85 % y al pasarse, una vez cada uno, y vuelve a empezar cada mes", async () => {
    await spend(8_400);
    await run("2026-12-22");
    expect(titles()).toEqual([]);
    await spend(200);
    await run("2026-12-23");
    expect(titles()).toEqual([expect.stringMatching(/^Te queda poco presupuesto en /)]);
    await run("2026-12-24");
    expect(titles()).toEqual([]);
    await spend(5_000);
    await run("2026-12-25");
    expect(titles()).toEqual([expect.stringMatching(/^Te has pasado del presupuesto en /)]);
    await run("2026-12-26");
    expect(titles()).toEqual([]);
    await spend(9_000, "2027-01-04");
    await run("2027-01-05");
    expect(titles()).toEqual([expect.stringMatching(/^Te queda poco presupuesto en /)]);
  });

  it("sin cambio de divisa fiable no da por pasado un presupuesto", () => {
    const row = (ratio: number, approximate: boolean) => ({ budget: { categoryId: "ocio" }, category: {} as Category, ratio, approximate }) as BudgetWithProgress;
    expect(budgetAlerts([row(2, true)], "2026-12", undefined)).toEqual({ over: [], near: [], state: { month: "2026-12", levels: {} } });
    expect(budgetAlerts([row(2, false)], "2026-12", { month: "2026-12", levels: { ocio: 1 } }).over).toHaveLength(1);
    // Tras borrar un gasto baja del límite: el nivel anotado no baja, para no avisar dos veces de lo mismo.
    expect(budgetAlerts([row(0.9, false)], "2026-12", { month: "2026-12", levels: { ocio: 2 } })).toMatchObject({ over: [], near: [] });
  });
});

describe("resumen del mes", () => {
  it("sale el día 1 con lo apuntado el mes anterior, y hasta el 3 si falló", async () => {
    await spend(100, "2026-11-10");
    await spend(100, "2026-11-20");
    await run("2026-12-02");
    expect(titles()).toEqual(["Tu resumen de noviembre está listo"]);
    expect(sent[0].message.url).toBe("/app/movimientos?mes=2026-11");
    await run("2026-12-03");
    expect(titles()).toEqual([]);
  });

  it("no sale sin movimientos ni pasado el día 3", async () => {
    await run("2026-12-01");
    expect(titles()).toEqual([]);
    // Apuntado el día 3: así tampoco toca el recordatorio.
    await spend(100, "2026-12-10", { createdAt: at("2027-01-03") });
    await run("2027-01-04");
    expect(titles()).toEqual([]);
  });
});

describe("recordatorio", () => {
  const device = (createdAt: number) => ({ createdAt }) as PushDevice;
  const tx = (createdAt: number, createdBy?: string) => ({ createdAt, createdBy }) as Transaction;
  const plan = (last: string, today: string, previous?: PushState["reminders"]) => dueReminder([tx(at(last))], [device(at("2026-12-01"))], today, previous);

  it("a los 7 días sin apuntar, otro a los 14 y ninguno más hasta que se apunte algo", () => {
    expect(plan("2026-12-10", "2026-12-16")).toBeNull();
    expect(plan("2026-12-10", "2026-12-17")).toEqual({ since: "2026-12-10", count: 1, sentOn: "2026-12-17" });
    expect(plan("2026-12-10", "2026-12-18", { since: "2026-12-10", count: 1, sentOn: "2026-12-17" })).toBeNull();
    expect(plan("2026-12-10", "2026-12-24", { since: "2026-12-10", count: 1, sentOn: "2026-12-17" })).toEqual({ since: "2026-12-10", count: 2, sentOn: "2026-12-24" });
    expect(plan("2026-12-10", "2027-03-01", { since: "2026-12-10", count: 2, sentOn: "2026-12-24" })).toBeNull();
    expect(plan("2026-12-25", "2027-01-01", { since: "2026-12-10", count: 2, sentOn: "2026-12-24" })).toEqual({ since: "2026-12-25", count: 1, sentOn: "2027-01-01" });
  });

  it("nunca dos en la misma semana, aunque haga mucho que no se apunta nada", () => {
    const first = plan("2026-12-02", "2026-12-22");
    expect(first).toEqual({ since: "2026-12-02", count: 1, sentOn: "2026-12-22" });
    expect(plan("2026-12-02", "2026-12-23", first!)).toBeNull();
    expect(plan("2026-12-02", "2026-12-29", first!)).toMatchObject({ count: 2 });
  });

  it("borrar un movimiento o cambiar de dispositivo no vuelve a empezar la cuenta", () => {
    const done = { since: "2026-12-10", count: 2, sentOn: "2026-12-24" };
    expect(plan("2026-12-05", "2027-01-20", done)).toBeNull();
    expect(dueReminder([], [device(at("2027-01-01"))], "2027-01-20", done)).toBeNull();
  });

  it("quien acaba de activar los avisos no lo recibe por lo que no apuntó antes, y lo que apunta otra persona no cuenta", () => {
    expect(dueReminder([], [device(at("2026-12-20"))], TODAY, undefined)).toBeNull();
    expect(dueReminder([tx(at("2026-12-21"), "miembro")], [device(at("2026-12-10"))], TODAY, undefined)).toMatchObject({ since: "2026-12-10", count: 1 });
  });

  it("no molesta a quien apunta en la cuenta de otra persona", async () => {
    await run(addDays(TODAY, 7));
    expect(titles()).toEqual(["¿Algún gasto por apuntar?"]);
    await kv.del(`u:${ana}:pushed`);
    await tables.sharedWithMe.put(ana, { id: "s1", ownerId: "x", accountId: "y", ownerName: "Luis", createdAt: 1 } as never);
    await run(addDays(TODAY, 7));
    expect(titles()).toEqual([]);
  });
});

describe("cerrar el día de ayer", () => {
  const daily = (lastDay: string, personal: DailyState["personal"] = []) =>
    kv.set(userKey(ana, DAILY_KEY), { xp: 10, lastDay, streak: 1, seed: 1, seen: [], personal, days: [], createdAt: 1, updatedAt: 1 } satisfies DailyState);

  it("avisa a quien usa las metas y aún no ha entrado hoy; los demás no reciben nada", async () => {
    await run();
    expect(titles()).toEqual([]);
    await setLastReview("2026-12-20");
    await daily(TODAY);
    await run();
    expect(titles()).toEqual([]);
    await setLastReview("2026-12-20");
    await daily("2026-12-21");
    await run();
    expect(sent.map((s) => s.message)).toMatchObject([{ title: "Cierra el día de ayer", body: "Tienes una meta nueva esperándote.", url: "/app", tag: "daily" }]);
  });

  it("con las metas diarias ocultas no avisa a nadie", async () => {
    flags.daily = false;
    await daily("2026-12-21");
    await run();
    expect(titles()).toEqual([]);
  });

  it("cuenta también la suya, si ese día no descansa", () => {
    const state = (weekdays: number[]) => ({ lastDay: "2026-12-21", personal: [{ goal: "cafe-uno", weekdays, from: "2026-12-01" }] }) as unknown as DailyState;
    // 2026-12-22 es martes.
    expect(pendingGoals(state([2]), TODAY)).toBe(2);
    expect(pendingGoals(state([1, 3]), TODAY)).toBe(1);
    expect(pendingGoals(null, TODAY)).toBeNull();
  });

  it("tres seguidos sin entrar y se calla", async () => {
    await daily("2026-12-22");
    const received: string[][] = [];
    for (const day of ["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]) {
      await run(day);
      received.push(titles().filter((t) => t === "Cierra el día de ayer"));
    }
    expect(received.map((r) => r.length)).toEqual([1, 1, 1, 0, 0]);
  });
});

describe("la revisión", () => {
  it("si una cuenta falla, las demás se revisan, y no se repite lo que se dio por enviado", async () => {
    const luis = await createTestUser();
    await addDevice(luis);
    await recurring("Alquiler", 23);
    await tables.recurring.put(luis, { ...(await tables.recurring.all(ana))[0], userId: luis });
    failing = ana;
    expect(await run()).toEqual({ users: 2, sent: 1, failed: 0, pending: 1 });
    failing = null;
    expect(await run()).toMatchObject({ sent: 0, pending: 0 });
  });

});
