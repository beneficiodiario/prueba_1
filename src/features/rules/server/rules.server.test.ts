import { beforeAll, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { createInvite, acceptInvite, createSharedTransaction, getSharedAccount, updateSharedTransaction } from "@/features/accounts/sharing";
import { saveAccount } from "@/features/accounts/service";
import { buildExportJson, buildTransactionsCsv } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { loadMovementsPage } from "@/features/transactions/page-data";
import {
  createCategoryForUser,
  createTransactionForUser,
  deleteCategoryForUser,
  deleteTransactionForUser,
  restoreTransactionForUser,
  updateTransactionForUser,
} from "@/features/transactions/service";
import { withUserLock } from "@/lib/db";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));

import { MAX_TAGS_PER_TRANSACTION } from "../limits";
import {
  applyRuleToExistingForUser,
  deleteRuleForUser,
  getLastRuleRun,
  listRules,
  loadRulesPage,
  moveRuleForUser,
  previewRuleForUser,
  saveRuleForUser,
  setRuleEnabledForUser,
  undoRuleRunForUser,
  type RuleInput,
} from "./rules";
import { createTagForUser, deleteTagForUser, listTags, mergeTagForUser, tagTransactionsForUser, updateTagForUser } from "./tags";

beforeAll(async () => {
  await setupTestDb();
});

const expense = (merchant: string | null, extra: object = {}) => ({ kind: "expense", amountCents: 1_000, currency: "EUR", date: "2026-12-10", merchant, ...extra });
const other = { categoryId: "otros-gastos" };
const ruleInput = (value: string, actions: Partial<RuleInput["actions"]>, extra: Partial<RuleInput> = {}): RuleInput => ({
  match: "all",
  conditions: [{ field: "merchant", operator: "contains", value }],
  actions: { categoryId: null, tagIds: [], merchant: null, ...actions },
  ...extra,
});
const get = async (userId: string, id: string) => {
  const row = await tables.transactions.get(userId, id);
  if (!row) throw new Error("No existe");
  return row;
};
const tag = (userId: string, name: string) => createTagForUser(userId, { name });

describe("etiquetas", () => {
  it("crea con un color de la paleta y no admite dos con el mismo nombre", async () => {
    const u = await createTestUser();
    const viaje = await tag(u, " Viaje ");
    expect(viaje).toMatchObject({ name: "Viaje", color: CHART_COLORS[0] });
    expect((await tag(u, "Coche")).color).toBe(CHART_COLORS[1]);
    await expect(tag(u, "VIÁJE")).rejects.toMatchObject({ status: 400, fieldErrors: { name: expect.any(String) } });
    await expect(tag(u, "  ")).rejects.toMatchObject({ status: 400 });
    await expect(createTagForUser(u, { name: "Otra", color: "red" })).rejects.toMatchObject({ status: 400 });
    // Cambiar solo mayúsculas de la propia sí se puede.
    expect(await updateTagForUser(u, { id: viaje.id, name: "VIAJE", color: CHART_COLORS[3] })).toMatchObject({ name: "VIAJE", color: CHART_COLORS[3] });
    await expect(updateTagForUser(u, { id: viaje.id, name: "coche", color: CHART_COLORS[3] })).rejects.toMatchObject({ status: 400 });
    expect((await listTags(u)).map((x) => x.name)).toEqual(["Coche", "VIAJE"]);
  });

  it("se ponen al crear y al editar, y sin enviarlas no se tocan", async () => {
    const u = await createTestUser();
    const [a, b] = [await tag(u, "A"), await tag(u, "B")];
    const tx = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [a.id, a.id, b.id] }));
    expect(tx.tagIds).toEqual([a.id, b.id]);
    expect((await updateTransactionForUser(u, tx.id, { amountCents: 2_000 })).tagIds).toEqual([a.id, b.id]);
    expect((await updateTransactionForUser(u, tx.id, { tagIds: [b.id] })).tagIds).toEqual([b.id]);
    expect((await updateTransactionForUser(u, tx.id, { tagIds: [] })).tagIds).toEqual([]);
    expect(await get(u, tx.id)).not.toHaveProperty("tagIds");
    await expect(updateTransactionForUser(u, tx.id, { tagIds: Array.from({ length: MAX_TAGS_PER_TRANSACTION + 1 }, (_, i) => `t${i}`) })).rejects.toMatchObject({ status: 400 });
  });

  it("borrar una etiqueta la quita de movimientos y reglas sin borrarlos", async () => {
    const u = await createTestUser();
    const [a, b] = [await tag(u, "A"), await tag(u, "B")];
    const both = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [a.id, b.id] }));
    const only = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [a.id] }));
    const onlyTag = await saveRuleForUser(u, null, ruleInput("bar", { tagIds: [a.id] }));
    const withCategory = await saveRuleForUser(u, null, ruleInput("bar", { tagIds: [a.id, b.id], categoryId: "ocio" }));
    expect(await deleteTagForUser(u, a.id)).toEqual({ changed: 2 });
    expect((await get(u, both.id)).tagIds).toEqual([b.id]);
    expect(await get(u, only.id)).not.toHaveProperty("tagIds");
    expect(await tables.transactions.count(u)).toBe(2);
    // La que solo ponía esa etiqueta se queda en pausa, y no se puede activar hasta editarla.
    expect(await tables.rules.get(u, onlyTag.id)).toMatchObject({ enabled: false, actions: { tagIds: [] } });
    await expect(setRuleEnabledForUser(u, onlyTag.id, true)).rejects.toMatchObject({ status: 400 });
    expect(await tables.rules.get(u, withCategory.id)).toMatchObject({ enabled: true, actions: { tagIds: [b.id], categoryId: "ocio" } });
    await expect(deleteTagForUser(u, a.id)).rejects.toMatchObject({ status: 404 });
  });

  it("fusionar pasa movimientos y reglas a la otra, sin repetirla", async () => {
    const u = await createTestUser();
    const [a, b] = [await tag(u, "A"), await tag(u, "B")];
    const both = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [a.id, b.id] }));
    const only = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [a.id] }));
    const rule = await saveRuleForUser(u, null, ruleInput("bar", { tagIds: [a.id, b.id] }));
    await expect(mergeTagForUser(u, { id: a.id, intoId: a.id })).rejects.toMatchObject({ status: 400 });
    expect(await mergeTagForUser(u, { id: a.id, intoId: b.id })).toEqual({ changed: 2 });
    for (const id of [both.id, only.id]) expect((await get(u, id)).tagIds).toEqual([b.id]);
    expect((await tables.rules.get(u, rule.id))?.actions.tagIds).toEqual([b.id]);
    expect((await listTags(u)).map((x) => x.id)).toEqual([b.id]);
  });

  it("etiqueta varios a la vez y avisa de los que van llenos", async () => {
    const u = await createTestUser();
    const [a, b] = [await tag(u, "A"), await tag(u, "B")];
    const x = await createTransactionForUser(u, expense("X", { ...other, tagIds: [a.id] }));
    const y = await createTransactionForUser(u, expense("Y", other));
    const full = await createTransactionForUser(u, expense("Z", other));
    const filler = Array.from({ length: MAX_TAGS_PER_TRANSACTION }, (_, i) => `lleno-${i}`);
    await tables.transactions.put(u, { ...(await get(u, full.id)), tagIds: filler });
    expect(await tagTransactionsForUser(u, { ids: [x.id, y.id, full.id, "no-existe"], add: [b.id], remove: [a.id] })).toEqual({ changed: 2, full: 1 });
    expect((await get(u, x.id)).tagIds).toEqual([b.id]);
    expect((await get(u, y.id)).tagIds).toEqual([b.id]);
    expect((await get(u, full.id)).tagIds).toEqual(filler);
    await expect(tagTransactionsForUser(u, { ids: ["no-existe"], add: [b.id] })).rejects.toMatchObject({ status: 404 });
    await expect(tagTransactionsForUser(u, { ids: [] })).rejects.toMatchObject({ status: 400 });
  });

  it("deshacer un borrado recupera las etiquetas que sigan existiendo", async () => {
    const u = await createTestUser();
    const [a, b] = [await tag(u, "A"), await tag(u, "B")];
    const tx = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [a.id, b.id] }));
    const snapshot = await deleteTransactionForUser(u, tx.id);
    await deleteTagForUser(u, a.id);
    expect((await restoreTransactionForUser(u, snapshot)).tagIds).toEqual([b.id]);
  });

  it("la página filtra y suma por etiqueta", async () => {
    const u = await createTestUser();
    const [a, b] = [await tag(u, "A"), await tag(u, "B")];
    await createTransactionForUser(u, expense("Uno", { ...other, tagIds: [a.id, b.id] }));
    await createTransactionForUser(u, expense("Dos", { ...other, tagIds: [a.id], currency: "USD" }));
    await createTransactionForUser(u, expense("Tres", other));
    await createTransactionForUser(u, { ...expense("Venta"), kind: "income", categoryId: "otros-ingresos", tagIds: [b.id] });
    const load = (rawTag: string | null) =>
      loadMovementsPage(u, { today: "2026-12-15", period: { from: "2026-12-01", to: "2026-12-31" }, rawCategory: null, rawTag, q: "", limit: 50 });
    const all = await load(null);
    expect(all.total).toBe(4);
    expect(all.tagTotals).toEqual([
      { tagId: a.id, expenseCents: 1_500, incomeCents: 0, count: 2 },
      { tagId: b.id, expenseCents: 1_000, incomeCents: 1_000, count: 2 },
    ]);
    const onlyA = await load(a.id);
    expect(onlyA.rows.map((r) => r.merchant).sort()).toEqual(["Dos", "Uno"]);
    expect(onlyA.summary.expenseCents).toBe(1_500);
    // Las sumas no se quedan solo con la elegida: hay que poder cambiar a otra.
    expect(onlyA.tagTotals).toHaveLength(2);
    expect((await load("ninguna")).rows.map((r) => r.merchant)).toEqual(["Tres"]);
    expect((await load("inventada")).tagFilter).toBeNull();
  });
});

describe("reglas en movimientos nuevos", () => {
  it("rellenan lo que falta sin pisar lo elegido a mano", async () => {
    const u = await createTestUser();
    const [casa, viaje] = [await tag(u, "Casa"), await tag(u, "Viaje")];
    await saveRuleForUser(u, null, ruleInput("mercadona", { categoryId: "supermercado", tagIds: [casa.id], merchant: "Mercadona" }));
    expect(await createTransactionForUser(u, expense("MERCADONA S.A."))).toMatchObject({ categoryId: "supermercado", tagIds: [casa.id], merchant: "MERCADONA S.A." });
    expect(await createTransactionForUser(u, expense("Mercadona", { categoryId: "ocio" }))).toMatchObject({ categoryId: "ocio", tagIds: [casa.id] });
    expect(await createTransactionForUser(u, expense("Mercadona", { tagIds: [] }))).toMatchObject({ categoryId: "supermercado", tagIds: [] });
    expect(await createTransactionForUser(u, expense("Mercadona", { categoryId: "ocio", tagIds: [viaje.id] }))).toMatchObject({ categoryId: "ocio", tagIds: [viaje.id] });
    await expect(createTransactionForUser(u, expense("Lidl"))).rejects.toMatchObject({ status: 400, fieldErrors: { categoryId: "Elige una categoría." } });
  });

  it("editar no vuelve a pasar las reglas", async () => {
    const u = await createTestUser();
    const tx = await createTransactionForUser(u, expense("Bar", { categoryId: "ocio" }));
    await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "restaurantes" }));
    expect((await updateTransactionForUser(u, tx.id, { amountCents: 5 })).categoryId).toBe("ocio");
  });

  it("mandan por orden, y se pueden mover y pausar", async () => {
    const u = await createTestUser();
    const first = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "ocio" }));
    const second = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "restaurantes" }));
    const order = async () => (await listRules(u)).map((r) => r.id);
    const category = async () => (await createTransactionForUser(u, expense("Bar"))).categoryId;
    // La última que se crea va la primera.
    expect(await order()).toEqual([second.id, first.id]);
    expect(await category()).toBe("restaurantes");
    await moveRuleForUser(u, first.id, "up");
    expect(await order()).toEqual([first.id, second.id]);
    expect(await category()).toBe("ocio");
    await moveRuleForUser(u, first.id, "up");
    expect(await order()).toEqual([first.id, second.id]);
    await setRuleEnabledForUser(u, first.id, false);
    expect(await category()).toBe("restaurantes");
    await deleteRuleForUser(u, second.id);
    await expect(category()).rejects.toMatchObject({ status: 400 });
  });

  it("borrar una categoría la quita de las reglas", async () => {
    const u = await createTestUser();
    const own = await createCategoryForUser(u, { kind: "expense", name: "Pádel", icon: "tag", color: CHART_COLORS[0] });
    const rule = await saveRuleForUser(u, null, ruleInput("club", { categoryId: own.id }));
    expect(rule.actions.categoryKind).toBe("expense");
    expect((await createTransactionForUser(u, expense("Club"))).categoryId).toBe(own.id);
    await deleteCategoryForUser(u, own.id);
    expect(await tables.rules.get(u, rule.id)).toMatchObject({ enabled: false, actions: { categoryId: null, categoryKind: null } });
  });

  it("valida lo que se guarda", async () => {
    const u = await createTestUser();
    const bad = (input: unknown) => expect(saveRuleForUser(u, null, input)).rejects.toMatchObject({ status: 400 });
    await bad(ruleInput("bar", {}));
    await bad(ruleInput(" *** ", { categoryId: "ocio" }));
    await bad(ruleInput("bar", { categoryId: "ocio" }, { conditions: [] }));
    await bad(ruleInput("bar", { categoryId: "no-existe" }));
    await bad(ruleInput("bar", { categoryId: "ocio" }, { conditions: [{ field: "amount", minCents: 10, maxCents: 5, currency: "EUR" }] }));
    await bad(ruleInput("bar", { categoryId: "ocio" }, { conditions: [{ field: "amount", minCents: null, maxCents: null, currency: "EUR" }] }));
    await bad(null);
    expect(await tables.rules.count(u)).toBe(0);
  });
});

describe("aplicar a lo que ya hay y deshacer", () => {
  it("enseña a cuántos afecta sin tocarlos, los cambia y los deja como estaban", async () => {
    const u = await createTestUser();
    const [casa, vieja] = [await tag(u, "Casa"), await tag(u, "Vieja")];
    const a = await createTransactionForUser(u, expense("MERCADONA 123", { ...other, tagIds: [vieja.id] }));
    const b = await createTransactionForUser(u, expense("Mercadona", { categoryId: "supermercado" }));
    const c = await createTransactionForUser(u, expense("Lidl", other));
    const original = await tables.transactions.all(u);
    const rule = await saveRuleForUser(u, null, ruleInput("mercadona", { categoryId: "supermercado", merchant: "Mercadona", tagIds: [casa.id] }));

    const preview = await previewRuleForUser(u, rule.id);
    expect(preview).toMatchObject({ count: 2, outranked: 0 });
    expect(preview.samples.find((s) => s.id === b.id)?.changes).toEqual({ tagIds: [casa.id] });
    expect(await tables.transactions.all(u)).toEqual(original);

    const run = await applyRuleToExistingForUser(u, rule.id);
    expect(run).toMatchObject({ count: 2, ruleName: "mercadona → Supermercado, Casa, «Mercadona»" });
    expect(await get(u, a.id)).toMatchObject({ categoryId: "supermercado", merchant: "Mercadona", tagIds: [vieja.id, casa.id] });
    expect(await get(u, c.id)).toMatchObject({ categoryId: "otros-gastos" });
    expect((await previewRuleForUser(u, rule.id)).count).toBe(0);
    await expect(applyRuleToExistingForUser(u, rule.id)).rejects.toMatchObject({ status: 409 });

    expect(await undoRuleRunForUser(u, run.id)).toEqual({ restored: 2 });
    const strip = (rows: Awaited<ReturnType<typeof tables.transactions.all>>) => rows.map((r) => ({ ...r, updatedAt: 0 })).sort((x, y) => (x.id < y.id ? -1 : 1));
    expect(strip(await tables.transactions.all(u))).toEqual(strip(original));
    expect(await getLastRuleRun(u)).toBeNull();
    await expect(undoRuleRunForUser(u, run.id)).rejects.toMatchObject({ status: 404 });
    // La regla sigue ahí para lo nuevo.
    expect((await listRules(u))[0].enabled).toBe(true);
  });

  it("lo que se borra o se edita mientras se aplica espera a que termine: ni vuelve ni se pierde", async () => {
    const u = await createTestUser();
    const gone = await createTransactionForUser(u, expense("Bar", other));
    const edited = await createTransactionForUser(u, expense("Bar", other));
    let pending: Promise<unknown>[] = [];
    await withUserLock(u, "movimientos", async () => {
      // Lo mismo que hace una regla: lee todo y reescribe las filas enteras.
      const rows = await tables.transactions.all(u);
      pending = [deleteTransactionForUser(u, gone.id), updateTransactionForUser(u, edited.id, { amountCents: 5 })];
      await new Promise((resolve) => setTimeout(resolve, 40));
      await tables.transactions.putMany(u, rows);
    });
    await Promise.all(pending);
    expect(await tables.transactions.get(u, gone.id)).toBeNull();
    expect((await get(u, edited.id)).amountCents).toBe(5);
  });

  it("al deshacer respeta lo que se haya cambiado, borrado o quitado después", async () => {
    const u = await createTestUser();
    const own = await createCategoryForUser(u, { kind: "expense", name: "Antigua", icon: "tag", color: CHART_COLORS[0] });
    const edited = await createTransactionForUser(u, expense("Bar", other));
    const removed = await createTransactionForUser(u, expense("Bar", other));
    const orphan = await createTransactionForUser(u, expense("Bar", { categoryId: own.id }));
    const rule = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "restaurantes" }));
    const run = await applyRuleToExistingForUser(u, rule.id);
    await updateTransactionForUser(u, edited.id, { categoryId: "ocio" });
    await deleteTransactionForUser(u, removed.id);
    await deleteCategoryForUser(u, own.id);
    expect(await undoRuleRunForUser(u, run.id)).toEqual({ restored: 1 });
    expect((await get(u, edited.id)).categoryId).toBe("ocio");
    expect(await tables.transactions.get(u, removed.id)).toBeNull();
    // Su categoría ya no existe: vuelve a la genérica.
    expect((await get(u, orphan.id)).categoryId).toBe("otros-gastos");
  });

  it("no pisa lo que pone una regla que va antes, y lo dice", async () => {
    const u = await createTestUser();
    const tx = await createTransactionForUser(u, expense("Bar Pepe", other));
    const low = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "ocio" }));
    await saveRuleForUser(u, null, ruleInput("pepe", { categoryId: "restaurantes" }));
    expect(await previewRuleForUser(u, low.id)).toEqual({ count: 0, outranked: 1, samples: [] });
    await expect(applyRuleToExistingForUser(u, low.id)).rejects.toMatchObject({ status: 409 });
    expect((await get(u, tx.id)).categoryId).toBe("otros-gastos");
  });

  it("con más movimientos de los que caben en una tanda", async () => {
    const u = await createTestUser();
    const tx = await createTransactionForUser(u, expense("Bar", other));
    const row = await get(u, tx.id);
    await tables.transactions.putMany(u, Array.from({ length: 1_200 }, (_, i) => ({ ...row, id: `m${i}` })));
    const rule = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "restaurantes" }));
    const run = await applyRuleToExistingForUser(u, rule.id);
    expect(run).toMatchObject({ count: 1_201, parts: 3 });
    expect((await tables.transactions.all(u)).every((t) => t.categoryId === "restaurantes")).toBe(true);
    expect(await undoRuleRunForUser(u, run.id)).toEqual({ restored: 1_201 });
    expect((await tables.transactions.all(u)).every((t) => t.categoryId === "otros-gastos")).toBe(true);
  });

  it("solo se deshace la última", async () => {
    const u = await createTestUser();
    await createTransactionForUser(u, expense("Bar", other));
    const one = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "restaurantes" }));
    const first = await applyRuleToExistingForUser(u, one.id);
    const two = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "ocio" }));
    const second = await applyRuleToExistingForUser(u, two.id);
    await expect(undoRuleRunForUser(u, first.id)).rejects.toMatchObject({ status: 404 });
    expect(await undoRuleRunForUser(u, second.id)).toEqual({ restored: 1 });
    expect((await tables.transactions.all(u))[0].categoryId).toBe("restaurantes");
  });
});

describe("permisos", () => {
  it("nadie ve ni usa las etiquetas y reglas de otra persona", async () => {
    const [ana, luis] = [await createTestUser(), await createTestUser()];
    const secreta = await tag(ana, "Secreta");
    const mia = await tag(luis, "Mía");
    const tx = await createTransactionForUser(ana, expense("Bar", { ...other, tagIds: [secreta.id] }));
    const rule = await saveRuleForUser(ana, null, ruleInput("bar", { tagIds: [secreta.id] }));
    const run = await applyRuleToExistingForUser(ana, (await saveRuleForUser(ana, null, ruleInput("bar", { categoryId: "ocio" }))).id);
    const own = await createTransactionForUser(luis, expense("Bar", other));
    const account = await saveAccount(ana, null, { name: "De Ana", kind: "bank", currency: "EUR", balanceCents: 0, color: CHART_COLORS[0] });
    const category = await createCategoryForUser(ana, { kind: "expense", name: "De Ana", icon: "tag", color: CHART_COLORS[0] });

    const denied = (promise: Promise<unknown>, status: number) => expect(promise).rejects.toMatchObject({ status });
    await denied(createTransactionForUser(luis, expense("Bar", { ...other, tagIds: [secreta.id] })), 400);
    await denied(updateTransactionForUser(luis, own.id, { tagIds: [secreta.id] }), 400);
    await denied(tagTransactionsForUser(luis, { ids: [own.id], add: [secreta.id] }), 400);
    await denied(tagTransactionsForUser(luis, { ids: [tx.id], add: [mia.id] }), 404);
    await denied(updateTagForUser(luis, { id: secreta.id, name: "Robada", color: CHART_COLORS[0] }), 404);
    await denied(deleteTagForUser(luis, secreta.id), 404);
    await denied(mergeTagForUser(luis, { id: mia.id, intoId: secreta.id }), 404);
    await denied(mergeTagForUser(luis, { id: secreta.id, intoId: mia.id }), 404);
    await denied(saveRuleForUser(luis, null, ruleInput("bar", { tagIds: [secreta.id] })), 400);
    await denied(saveRuleForUser(luis, null, ruleInput("bar", { categoryId: category.id })), 400);
    await denied(saveRuleForUser(luis, null, ruleInput("bar", { categoryId: "ocio" }, { conditions: [{ field: "account", value: account.id }] })), 400);
    await denied(saveRuleForUser(luis, rule.id, ruleInput("bar", { categoryId: "ocio" })), 404);
    await denied(setRuleEnabledForUser(luis, rule.id, false), 404);
    await denied(moveRuleForUser(luis, rule.id, "up"), 404);
    await denied(deleteRuleForUser(luis, rule.id), 404);
    await denied(previewRuleForUser(luis, rule.id), 404);
    await denied(applyRuleToExistingForUser(luis, rule.id), 404);
    await denied(undoRuleRunForUser(luis, run.id), 404);

    // Un movimiento restaurado con una etiqueta ajena se queda sin ella.
    expect((await restoreTransactionForUser(luis, { ...own, id: "nuevo", tagIds: [secreta.id, mia.id] })).tagIds).toEqual([mia.id]);
    expect(await loadRulesPage(luis, tx.id)).toMatchObject({ rules: [], lastRun: null, from: null, tags: [{ id: mia.id }] });
    expect((await get(ana, tx.id)).tagIds).toEqual([secreta.id]);
    expect((await listTags(ana)).map((x) => x.name)).toEqual(["Secreta"]);
  });

  it("en una cuenta compartida cada cual tiene las suyas", async () => {
    const ana = await createTestUser({ name: "Ana" });
    const luis = await createTestUser({ name: "Luis" });
    const casa = await saveAccount(ana, null, { name: "Casa", kind: "bank", currency: "EUR", balanceCents: 0, color: CHART_COLORS[0] });
    const { token } = await createInvite(ana, "Ana", casa.id);
    const shareId = await acceptInvite(luis, token, "Luis");
    const deAna = await tag(ana, "Etiqueta de Ana");
    const deLuis = await tag(luis, "Etiqueta de Luis");
    await saveRuleForUser(ana, null, ruleInput("mercadona", { categoryId: "supermercado", merchant: "Mercadona", tagIds: [deAna.id] }));
    await saveRuleForUser(luis, null, ruleInput("mercadona", { tagIds: [deLuis.id], categoryId: "regalos" }));

    // Luis no puede colar ids, ni ve los que ponen las reglas de Ana.
    const seen = await createSharedTransaction(luis, shareId, expense("MERCADONA 7", { categoryId: "ocio", tagIds: [deLuis.id] }));
    expect(seen).toMatchObject({ categoryId: "ocio", merchant: "MERCADONA 7", tagIds: [] });
    // En los datos de Ana quedan solo las suyas; la categoría y el comercio son los que escribió Luis.
    expect(await get(ana, seen.id)).toMatchObject({ categoryId: "ocio", merchant: "MERCADONA 7", tagIds: [deAna.id] });

    const edited = await updateSharedTransaction(luis, shareId, seen.id, expense("Mercadona", { categoryId: "ocio", tagIds: [] }));
    expect(edited.tagIds).toEqual([]);
    expect((await get(ana, seen.id)).tagIds).toEqual([deAna.id]);

    const detail = JSON.stringify(await getSharedAccount(luis, shareId));
    expect(detail).not.toContain(deAna.id);
    expect(detail).not.toContain("Etiqueta de Ana");
    // Las reglas de Luis no ven los movimientos de la cuenta de Ana.
    const [rule] = await listRules(luis);
    expect((await previewRuleForUser(luis, rule.id)).count).toBe(0);
  });
});

describe("datos de la persona", () => {
  it("salen en la exportación y se borran con la cuenta", async () => {
    const u = await createTestUser();
    const casa = await tag(u, "Casa");
    const tx = await createTransactionForUser(u, expense("Bar", { ...other, tagIds: [casa.id] }));
    const rule = await saveRuleForUser(u, null, ruleInput("bar", { categoryId: "restaurantes" }));
    await applyRuleToExistingForUser(u, rule.id);

    const data = await collectUserData(u);
    const json = buildExportJson(data, { generatedAt: new Date(), baseUrl: "https://example.test", appName: "Velora" });
    expect(json.tags).toMatchObject([{ id: casa.id, name: "Casa" }]);
    expect(json.rules).toMatchObject([{ id: rule.id, actions: { categoryId: "restaurantes" } }]);
    expect(json.lastRuleRun).toMatchObject({ ruleId: rule.id, count: 1 });
    expect(json.transactions).toMatchObject([{ id: tx.id, tagIds: [casa.id] }]);
    expect(JSON.stringify({ tags: json.tags, rules: json.rules })).not.toContain(u);
    expect(buildTransactionsCsv(data.transactions, [], [], "es", data.tags)).toContain(";Casa\r\n");

    await purgeUserData(u);
    expect(await kv.keys(`u:${u}:*`)).toEqual([]);
  });
});
