import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { deleteAccount, getAccountsOverview, saveAccount } from "@/features/accounts/service";
import { buildExportJson } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { addDays, todayISO } from "@/lib/dates";
import { purgeUserData } from "@/server/purge";
import { createTestUser, setupTestDb, tables } from "@/test/db";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async (from: string) => (from === "USD" ? 0.5 : null)) }));

import {
  addContribution,
  archiveGoal,
  deleteContribution,
  deleteGoal,
  getGoalDetail,
  getGoalsOverview,
  getNearestGoal,
  listGoalAccounts,
  markGoalCelebrated,
  restoreGoal,
  saveGoal,
} from "./service";

beforeAll(async () => {
  await setupTestDb();
});

const today = todayISO();
const goal = (name: string, extra: object = {}) => ({ name, icon: "plane", color: CHART_COLORS[0], targetCents: 100_000, currency: "EUR", deadline: null, accountId: null, ...extra });
const account = (name: string, balanceCents: number, extra: object = {}) => ({ name, kind: "savings", currency: "EUR", balanceCents, color: CHART_COLORS[0], ...extra });
const add = (amountCents: number, extra: object = {}) => ({ kind: "add", amountCents, date: today, ...extra });
const withdraw = (amountCents: number) => ({ kind: "withdraw", amountCents, date: today });
const savedOf = async (userId: string, id: string) => (await getGoalDetail(userId, id))?.goal.progress?.savedCents;

describe("aportaciones a mano", () => {
  it("apartar y retirar cambia el avance, pero no crea movimientos ni toca cuentas ni patrimonio", async () => {
    const u = await createTestUser();
    await saveAccount(u, null, account("Banco", 500_000));
    const { id } = await saveGoal(u, null, goal("Viaje"));
    await addContribution(u, id, add(40_000, { note: " Paga extra " }));
    await addContribution(u, id, withdraw(15_000));
    expect(await savedOf(u, id)).toBe(25_000);
    expect((await getGoalDetail(u, id))?.contributions.map((c) => [c.amountCents, c.note])).toEqual([[-15_000, null], [40_000, "Paga extra"]]);
    expect(await tables.transactions.count(u)).toBe(0);
    expect((await getAccountsOverview(u, "EUR")).totalCents).toBe(500_000);
  });

  it("no deja retirar más de lo que hay, ni a la vez ni borrando la aportación", async () => {
    const u = await createTestUser();
    const { id } = await saveGoal(u, null, goal("Viaje"));
    await addContribution(u, id, add(10_000));
    await expect(addContribution(u, id, withdraw(10_001))).rejects.toMatchObject({ status: 400, fieldErrors: { amountCents: expect.stringContaining("100,00") } });
    const both = await Promise.allSettled([addContribution(u, id, withdraw(8_000)), addContribution(u, id, withdraw(8_000))]);
    expect(both.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const deposit = (await getGoalDetail(u, id))?.contributions.find((c) => c.amountCents > 0);
    await expect(deleteContribution(u, id, deposit?.id)).rejects.toMatchObject({ status: 400 });
    expect(await savedOf(u, id)).toBe(2_000);
  });

  it("rechaza importes y fechas que no valen", async () => {
    const u = await createTestUser();
    const { id } = await saveGoal(u, null, goal("Viaje"));
    for (const bad of [add(0), add(-5), add(1.5), add(100, { date: addDays(today, 1) }), add(100, { date: "2026-02-31" }), add(100, { kind: "otra" })]) {
      await expect(addContribution(u, id, bad)).rejects.toMatchObject({ status: 400 });
    }
    expect(await savedOf(u, id)).toBe(0);
  });
});

describe("crear y editar", () => {
  it("valida los campos y no acepta una fecha pasada, salvo la que ya tenía", async () => {
    const u = await createTestUser();
    for (const bad of [goal(" "), goal("x", { targetCents: 0 }), goal("x", { icon: "nada" }), goal("x", { color: "red" }), goal("x", { currency: "ZZZ" }), goal("x", { deadline: addDays(today, -1) })]) {
      await expect(saveGoal(u, null, bad)).rejects.toMatchObject({ status: 400 });
    }
    expect(await tables.goals.count(u)).toBe(0);

    const row = await saveGoal(u, null, goal("Viaje", { deadline: today }));
    await tables.goals.put(u, { ...row, deadline: addDays(today, -10) });
    expect(await saveGoal(u, row.id, goal("Viaje a Oporto", { deadline: addDays(today, -10) }))).toMatchObject({ name: "Viaje a Oporto" });
    await expect(saveGoal(u, row.id, goal("Viaje", { deadline: addDays(today, -9) }))).rejects.toMatchObject({ fieldErrors: { deadline: expect.any(String) } });
  });

  it("con cuenta, la moneda es la suya; con aportaciones, ya no cambia", async () => {
    const u = await createTestUser();
    const usd = await saveAccount(u, null, account("Dólares", 50_000, { currency: "USD" }));
    await expect(saveGoal(u, null, goal("Coche", { accountId: usd.id }))).rejects.toMatchObject({ fieldErrors: { accountId: expect.any(String) } });
    await saveGoal(u, null, goal("Coche", { accountId: usd.id, currency: "USD" }));

    const { id } = await saveGoal(u, null, goal("Viaje"));
    await addContribution(u, id, add(100));
    await expect(saveGoal(u, id, goal("Viaje", { currency: "USD" }))).rejects.toMatchObject({ fieldErrors: { currency: expect.any(String) } });
    await expect(saveGoal(u, id, goal("Viaje", { currency: "USD", accountId: usd.id }))).rejects.toMatchObject({ fieldErrors: { accountId: expect.any(String) } });
  });

  it("al vincular una cuenta manda su saldo, y al volver a mano reaparecen las aportaciones", async () => {
    const u = await createTestUser();
    const bank = await saveAccount(u, null, account("Ahorro", 70_000));
    const { id } = await saveGoal(u, null, goal("Viaje"));
    await addContribution(u, id, add(10_000));
    await saveGoal(u, id, goal("Viaje", { accountId: bank.id }));
    expect(await savedOf(u, id)).toBe(70_000);
    await expect(addContribution(u, id, add(100))).rejects.toMatchObject({ status: 409 });
    await saveGoal(u, id, goal("Viaje"));
    expect(await savedOf(u, id)).toBe(10_000);
  });
});

describe("celebración", () => {
  it("se celebra una vez, y otra si se sube el importe", async () => {
    const u = await createTestUser();
    const { id } = await saveGoal(u, null, goal("Viaje"));
    const celebrate = async () => (await getGoalDetail(u, id))?.goal.celebrate;
    expect(await celebrate()).toBe(false);
    await addContribution(u, id, add(120_000));
    expect(await celebrate()).toBe(true);
    await markGoalCelebrated(u, id);
    expect(await celebrate()).toBe(false);
    await saveGoal(u, id, goal("Viaje largo"));
    expect(await celebrate()).toBe(false);
    await saveGoal(u, id, goal("Viaje largo", { targetCents: 150_000 }));
    expect(await celebrate()).toBe(false);
    await addContribution(u, id, add(30_000));
    expect(await celebrate()).toBe(true);
  });
});

describe("cuentas vinculadas", () => {
  let u: string;
  let bankId: string;
  beforeEach(async () => {
    u = await createTestUser();
    bankId = (await saveAccount(u, null, account("Ahorro", 50_000))).id;
  });

  it("el saldo se reparte y archivar un objetivo libera su parte; recuperarlo la vuelve a pedir", async () => {
    const first = await saveGoal(u, null, goal("Primero", { targetCents: 30_000, accountId: bankId, deadline: addDays(today, 60) }));
    const second = await saveGoal(u, null, goal("Segundo", { targetCents: 40_000, accountId: bankId }));
    expect([await savedOf(u, first.id), await savedOf(u, second.id)]).toEqual([30_000, 20_000]);
    expect((await getGoalDetail(u, second.id))?.queue.map((g) => g.name)).toEqual(["Primero", "Segundo"]);
    expect(await getGoalsOverview(u, "EUR")).toMatchObject({ savedCents: 50_000, targetCents: 70_000, approximate: false });
    expect((await listGoalAccounts(u))[0].goals.map((g) => g.name)).toEqual(["Primero", "Segundo"]);

    await archiveGoal(u, first.id);
    expect([await savedOf(u, first.id), await savedOf(u, second.id)]).toEqual([30_000, 40_000]);
    await expect(saveGoal(u, first.id, goal("Primero"))).rejects.toMatchObject({ status: 409 });
    expect((await getGoalsOverview(u, "EUR")).archived.map((g) => g.name)).toEqual(["Primero"]);
    await restoreGoal(u, first.id);
    expect(await savedOf(u, second.id)).toBe(20_000);
  });

  it("al eliminar la cuenta el objetivo sigue ahí, sin avance inventado, y se puede vincular otra", async () => {
    const { id } = await saveGoal(u, null, goal("Coche", { accountId: bankId }));
    await deleteAccount(u, bankId);
    expect((await getGoalDetail(u, id))?.goal).toMatchObject({ source: { kind: "missing-account" }, progress: null });
    expect(await getGoalsOverview(u, "EUR")).toMatchObject({ savedCents: 0, targetCents: 0 });
    const other = await saveAccount(u, null, account("Otra", 5_000));
    await saveGoal(u, id, goal("Coche", { accountId: other.id }));
    expect(await savedOf(u, id)).toBe(5_000);
  });
});

describe("totales y el más cercano", () => {
  it("suman en la moneda base, y avisan si falta un cambio", async () => {
    const u = await createTestUser();
    const eur = await saveGoal(u, null, goal("Euros"));
    const usd = await saveGoal(u, null, goal("Dólares", { currency: "USD" }));
    await addContribution(u, eur.id, add(1_000));
    await addContribution(u, usd.id, add(1_000));
    expect(await getGoalsOverview(u, "EUR")).toMatchObject({ savedCents: 1_500, targetCents: 150_000, approximate: false });
    await saveGoal(u, null, goal("Francos", { currency: "XAF" }));
    expect((await getGoalsOverview(u, "EUR")).approximate).toBe(true);
  });

  it("el inicio recibe el de la fecha más próxima, y null si no hay ninguno en marcha", async () => {
    const u = await createTestUser();
    expect(await getNearestGoal(u)).toBeNull();
    await saveGoal(u, null, goal("Lejos", { deadline: addDays(today, 300) }));
    const near = await saveGoal(u, null, goal("Cerca", { deadline: addDays(today, 90) }));
    expect((await getNearestGoal(u))?.name).toBe("Cerca");
    await archiveGoal(u, near.id);
    expect((await getNearestGoal(u))?.name).toBe("Lejos");
  });

  it("el inicio solo pide cuentas y movimientos si algún objetivo en marcha tiene cuenta", async () => {
    const u = await createTestUser();
    const own = await saveAccount(u, null, account("Ahorro", 40_000));
    const money = vi.fn(async () => ({ accounts: [own], transactions: [], transfers: [] }));
    await saveGoal(u, null, goal("A mano"));
    await getNearestGoal(u, money);
    expect(money).not.toHaveBeenCalled();
    await saveGoal(u, null, goal("Con cuenta", { accountId: own.id, deadline: addDays(today, 90) }));
    expect((await getNearestGoal(u, money))?.progress?.percent).toBe(40);
    expect(money).toHaveBeenCalledOnce();
  });
});

describe("permisos", () => {
  it("nadie lee, cambia ni borra el objetivo de otra persona", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const { id } = await saveGoal(ana, null, goal("De Ana"));
    await addContribution(ana, id, add(5_000));
    const before = await tables.goals.get(ana, id);
    const contributionId = before?.contributions[0].id;

    expect(await getGoalDetail(luis, id)).toBeNull();
    expect((await getGoalsOverview(luis, "EUR")).active).toEqual([]);
    const attempts = [
      () => saveGoal(luis, id, goal("De Luis")),
      () => addContribution(luis, id, add(100)),
      () => deleteContribution(luis, id, contributionId),
      () => archiveGoal(luis, id),
      () => restoreGoal(luis, id),
      () => markGoalCelebrated(luis, id),
      () => deleteGoal(luis, id),
    ];
    for (const attempt of attempts) await expect(attempt()).rejects.toMatchObject({ status: 404 });
    expect(await tables.goals.get(ana, id)).toEqual(before);
    expect(await tables.goals.count(luis)).toBe(0);
  });

  it("no se puede vincular la cuenta de otra persona ni ver su saldo", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const hers = await saveAccount(ana, null, account("De Ana", 999_900));
    await expect(saveGoal(luis, null, goal("Espía", { accountId: hers.id }))).rejects.toMatchObject({ status: 400 });
    // Aunque el dato llegara a guardarse, el avance solo mira las cuentas propias.
    const row = await saveGoal(luis, null, goal("Espía"));
    await tables.goals.put(luis, { ...row, accountId: hers.id });
    expect((await getGoalDetail(luis, row.id))?.goal.progress).toBeNull();
    expect(await listGoalAccounts(luis)).toEqual([]);
  });

  it("los campos de más no se guardan: no se puede colar dueño, aportaciones ni archivado", async () => {
    const u = await createTestUser();
    const row = await saveGoal(u, null, { ...goal("Viaje"), userId: "otro", id: "elegido", contributions: [{ amountCents: 1 }], archived: { at: 1, savedCents: 1 } });
    expect(row).toMatchObject({ userId: u, contributions: [], archived: null });
    expect(row.id).not.toBe("elegido");
  });
});

describe("tus datos", () => {
  it("salen en la exportación y se borran con la cuenta", async () => {
    const u = await createTestUser();
    const { id } = await saveGoal(u, null, goal("Viaje", { deadline: addDays(today, 90) }));
    await addContribution(u, id, add(12_345, { note: "Hucha" }));
    const json = buildExportJson(await collectUserData(u), { generatedAt: new Date(), baseUrl: "http://localhost", appName: "Velora" });
    expect(json.goals).toEqual([
      expect.objectContaining({ id, name: "Viaje", targetCents: 100_000, contributions: [expect.objectContaining({ amountCents: 12_345, note: "Hucha", createdAt: expect.stringMatching(/Z$/) })] }),
    ]);
    expect(JSON.stringify(json.goals)).not.toContain("userId");
    await purgeUserData(u);
    expect(await tables.goals.count(u)).toBe(0);
  });
});
