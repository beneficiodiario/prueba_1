import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { deleteReceipt, getReceiptImage } from "@/features/receipts/server/service";
import { collectUserData } from "@/features/settings/export-data";
import { buildExportJson } from "@/features/settings/export";
import { importTransactionsForUser, undoLastImportForUser } from "@/features/transactions/import/service";
import {
  createTransactionForUser,
  deleteTransactionForUser,
  restoreTransactionForUser,
  updateTransactionForUser,
} from "@/features/transactions/service";
import { addDays, todayISO } from "@/lib/dates";
import type { AccountPermission, AccountTerms } from "@/lib/db/schema";
import { purgeUserData } from "@/server/purge";
import { saveFile, storageKey } from "@/server/storage";
import { loadTransactions } from "@/server/transactions";
import { withUserLock } from "@/lib/db";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";

const session = vi.hoisted(() => ({ userId: "" }));
vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));
vi.mock("@/server/session", () => ({
  requireUser: vi.fn(async () => {
    if (!session.userId) throw new Error("sin sesión");
    return { id: session.userId, name: "Quien llama", email: "x@example.test" };
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { createTransfer, deleteAccount, deleteTransfer, getAccountsHistory, getAccountsOverview, saveAccount } from "./service";
import {
  acceptInvite,
  createInvite,
  createSharedTransaction,
  deleteSharedTransaction,
  getSharedAccount,
  leaveSharedAccount,
  listSharedAccounts,
  loadSharing,
  previewInvite,
  removeMember,
  revokeInvite,
  setInTotal,
  updateMember,
  updateSharedTransaction,
} from "./sharing";
import * as actions from "./sharing-actions";
import { MAX_SETTLEMENTS, getOwnBalance, setBalanceSince, settleDebt, undoSettlement } from "./sharing-balance";
import { OWNER } from "./shares";

beforeAll(async () => {
  await setupTestDb();
});
beforeEach(() => {
  session.userId = "";
});

const today = todayISO();
const account = (name: string, balanceCents = 0, extra: object = {}) => ({ name, kind: "bank", currency: "EUR", balanceCents, color: CHART_COLORS[0], ...extra });
const expense = (amountCents: number, extra: object = {}) => ({ kind: "expense", amountCents, currency: "EUR", date: today, categoryId: "supermercado", ...extra });
const PNG = Buffer.from("foto de prueba");

/** Ana comparte «Casa» (1.000 €) con Luis en las condiciones dadas. Ana y Eva, también dentro, ya han apuntado algo. */
async function joined(permission: AccountPermission, shareBps: number | null = null) {
  const [ana, luis, eva] = [await createTestUser({ name: "Ana" }), await createTestUser({ name: "Luis" }), await createTestUser({ name: "Eva" })];
  const casa = await saveAccount(ana, null, account("Casa", 100_000));
  const secret = await saveAccount(ana, null, account("Secreta", 777_777));
  const evaId = await acceptInvite(eva, (await createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: null })).token, "Eva");
  const shareId = await acceptInvite(luis, (await createInvite(ana, "Ana", casa.id, { permission, shareBps })).token, "Luis");
  const anas = await createTransactionForUser(ana, expense(1_000, { accountId: casa.id, merchant: "De Ana" }));
  const evas = await createSharedTransaction(eva, evaId, expense(2_000, { merchant: "De Eva" }));
  return { ana, luis, eva, casa, secret, evaId, shareId, anas, evas };
}
/** La fila tal y como se guardaba antes de que hubiera permisos y porcentajes. */
const legacyOf = <T extends AccountTerms>(row: T): T => ({ ...row, permission: undefined, shareBps: undefined });
const amounts = async (userId: string) => (await loadTransactions(userId)).map((tx) => tx.amountCents).sort((a, b) => a - b);

describe("lo que puede hacer cada permiso", () => {
  it("solo ver: lo ve todo y no escribe nada", async () => {
    const { ana, luis, shareId, anas, evas } = await joined("view");
    const detail = await getSharedAccount(luis, shareId);
    expect(detail?.account).toMatchObject({ permission: "view", balanceCents: 97_000 });
    expect(detail?.ledger).toHaveLength(2);
    await expect(createSharedTransaction(luis, shareId, expense(1))).rejects.toMatchObject({ status: 403 });
    for (const { id } of [anas, evas]) {
      await expect(updateSharedTransaction(luis, shareId, id, expense(1))).rejects.toMatchObject({ status: 403 });
      await expect(deleteSharedTransaction(luis, shareId, id)).rejects.toMatchObject({ status: 403 });
    }
    expect(await amounts(ana)).toEqual([1_000, 2_000]);
  });

  it("ver y apuntar: cambia lo suyo, y lo de los demás no", async () => {
    const { ana, luis, shareId, anas, evas } = await joined("add");
    const own = await createSharedTransaction(luis, shareId, expense(500));
    await updateSharedTransaction(luis, shareId, own.id, expense(600));
    for (const { id } of [anas, evas]) {
      await expect(updateSharedTransaction(luis, shareId, id, expense(1))).rejects.toMatchObject({ status: 403 });
      await expect(deleteSharedTransaction(luis, shareId, id)).rejects.toMatchObject({ status: 403 });
    }
    expect(await amounts(ana)).toEqual([600, 1_000, 2_000]);
    await deleteSharedTransaction(luis, shareId, own.id);
    expect(await amounts(ana)).toEqual([1_000, 2_000]);
  });

  it("gestionar: edita y borra lo de los demás, sin cambiar quién lo apuntó", async () => {
    const { ana, luis, evaId, shareId, anas, evas } = await joined("manage");
    await updateSharedTransaction(luis, shareId, evas.id, expense(2_500));
    expect(await tables.transactions.get(ana, evas.id)).toMatchObject({ amountCents: 2_500, createdBy: evaId });
    await updateSharedTransaction(luis, shareId, anas.id, expense(1_500));
    expect((await tables.transactions.get(ana, anas.id))?.createdBy).toBeFalsy();
    await deleteSharedTransaction(luis, shareId, evas.id);
    await deleteSharedTransaction(luis, shareId, anas.id);
    expect(await amounts(ana)).toEqual([]);
  });

  it("quien ya estaba unido antes de los permisos conserva lo que podía hacer, y un permiso desconocido no da nada", async () => {
    const { ana, luis, shareId, anas, evas } = await joined("view");
    const member = await tables.accountMembers.get(ana, shareId);
    if (!member) throw new Error("falta la persona");
    const legacy = legacyOf(member);
    await tables.accountMembers.put(ana, legacy);
    expect((await getSharedAccount(luis, shareId))?.account).toMatchObject({ permission: "manage", shareBps: null, partCents: null });
    await createSharedTransaction(luis, shareId, expense(300));
    await updateSharedTransaction(luis, shareId, anas.id, expense(1_100));
    await deleteSharedTransaction(luis, shareId, evas.id);

    await tables.accountMembers.put(ana, { ...legacy, permission: "todo" as AccountPermission });
    expect((await getSharedAccount(luis, shareId))?.account.permission).toBe("view");
    await expect(createSharedTransaction(luis, shareId, expense(1))).rejects.toMatchObject({ status: 403 });
  });

  it("una invitación creada antes de los permisos da lo que daba entonces", async () => {
    const { ana, casa } = await joined("view");
    const { token } = await createInvite(ana, "Ana", casa.id);
    const [invite] = await tables.accountInvites.all(ana);
    await tables.accountInvites.put(ana, legacyOf(invite));
    const leo = await createTestUser();
    expect(await previewInvite(token, leo)).toMatchObject({ permission: "manage", shareBps: null });
    const id = await acceptInvite(leo, token, "Leo");
    expect((await tables.accountMembers.get(ana, id))?.permission).toBe("manage");
  });

  it("cambiar el permiso vale para la siguiente escritura, con lo que hubiera abierto", async () => {
    const { ana, luis, shareId, anas } = await joined("manage");
    const own = await createSharedTransaction(luis, shareId, expense(500));
    await updateMember(ana, shareId, { permission: "add", shareBps: null });
    await expect(deleteSharedTransaction(luis, shareId, anas.id)).rejects.toMatchObject({ status: 403 });
    await updateSharedTransaction(luis, shareId, own.id, expense(501));
    await updateMember(ana, shareId, { permission: "view", shareBps: null });
    await expect(updateSharedTransaction(luis, shareId, own.id, expense(1))).rejects.toMatchObject({ status: 403 });
    await expect(deleteSharedTransaction(luis, shareId, own.id)).rejects.toMatchObject({ status: 403 });
    expect((await getSharedAccount(luis, shareId))?.account.permission).toBe("view");
    await updateMember(ana, shareId, { permission: "manage", shareBps: null });
    await deleteSharedTransaction(luis, shareId, anas.id);
  });

  it("con el permiso justo tampoco se llega a otra cuenta del titular, y no se dice que existe", async () => {
    for (const permission of ["view", "add", "manage"] as const) {
      const { ana, luis, secret, shareId } = await joined(permission);
      const hidden = await createTransactionForUser(ana, expense(4_242, { accountId: secret.id }));
      await expect(updateSharedTransaction(luis, shareId, hidden.id, expense(1))).rejects.toMatchObject({ status: 404 });
      await expect(deleteSharedTransaction(luis, shareId, hidden.id)).rejects.toMatchObject({ status: 404 });
    }
  });
});

describe.each(["view", "add", "manage"] as const)("con «%s» no se puede hacer lo que es del titular", (permission) => {
  it("ni invitar, ni quitar, ni cambiar permisos, porcentajes o fechas, ni tocar la cuenta", async () => {
    const { ana, luis, casa, evaId, shareId, evas } = await joined(permission, 3_000);
    await createInvite(ana, "Ana", casa.id);
    const before = JSON.stringify([await loadSharing(ana), await tables.accounts.all(ana), await tables.accountSplits.all(ana)]);
    // Con el id de la cuenta (que no conoce) y con el de su acceso.
    for (const id of [casa.id, shareId]) {
      await expect(createInvite(luis, "Luis", id, { permission: "manage", shareBps: null })).rejects.toMatchObject({ status: 404 });
      await revokeInvite(luis, id);
      await expect(setBalanceSince(luis, id, today)).rejects.toMatchObject({ status: 404 });
      await expect(saveAccount(luis, id, account("Mía", 1))).rejects.toMatchObject({ status: 404 });
      await deleteAccount(luis, id).catch(() => undefined);
    }
    for (const id of [evaId, shareId]) {
      await expect(updateMember(luis, id, { permission: "manage", shareBps: 9_000 })).rejects.toMatchObject({ status: 404 });
      await expect(removeMember(luis, id)).rejects.toMatchObject({ status: 404 });
    }
    expect(JSON.stringify([await loadSharing(ana), await tables.accounts.all(ana), await tables.accountSplits.all(ana)])).toBe(before);
    expect(await tables.accountInvites.count(ana)).toBe(1);
    expect(await tables.transactions.get(ana, evas.id)).not.toBeNull();
  });

  it("ni entrar por las funciones normales: movimientos, traspasos, importación, tickets o exportación", async () => {
    const { ana, luis, casa, secret, shareId, anas } = await joined(permission);
    const mine = await saveAccount(luis, null, account("De Luis", 5_000));
    for (const accountId of [casa.id, shareId]) {
      await expect(createTransactionForUser(luis, expense(1, { accountId }))).rejects.toMatchObject({ status: 400 });
      await expect(createTransfer(luis, { fromAccountId: accountId, toAccountId: mine.id, amountCents: 1, date: today })).rejects.toMatchObject({ status: expect.any(Number) });
      await expect(
        importTransactionsForUser(luis, {
          id: crypto.randomUUID(),
          accountId,
          includedUntil: null,
          previousId: null,
          rows: [{ kind: "expense", amountCents: 1, currency: "EUR", date: today, categoryId: "supermercado", merchant: "x" }],
        }),
      ).rejects.toMatchObject({ status: 400 });
    }
    await expect(updateTransactionForUser(luis, anas.id, expense(1))).rejects.toMatchObject({ status: 404 });
    await expect(deleteTransactionForUser(luis, anas.id)).rejects.toMatchObject({ status: 404 });
    // «Deshacer» con el movimiento de otra persona lo crea en lo suyo, sin tocar la cuenta ajena.
    await restoreTransactionForUser(luis, { ...anas, id: crypto.randomUUID(), merchant: "Copia" }).catch(() => undefined);
    expect((await loadTransactions(luis)).every((tx) => tx.accountId !== casa.id)).toBe(true);
    const transfer = await createTransfer(ana, { fromAccountId: secret.id, toAccountId: casa.id, amountCents: 10, date: today });
    await expect(deleteTransfer(luis, transfer.id)).rejects.toMatchObject({ status: 404 });
    await expect(undoLastImportForUser(luis, crypto.randomUUID())).rejects.toMatchObject({ status: expect.any(Number) });

    const receiptId = crypto.randomUUID();
    await saveFile(storageKey(ana, receiptId, "jpg"), PNG);
    expect(await getReceiptImage(ana, receiptId)).not.toBeNull();
    expect(await getReceiptImage(luis, receiptId)).toBeNull();
    await expect(deleteReceipt(luis, receiptId)).rejects.toMatchObject({ status: 404 });

    expect(await amounts(ana)).toEqual([1_000, 2_000]);
    const sent = JSON.stringify(buildExportJson(await collectUserData(luis), { generatedAt: new Date(), baseUrl: "http://localhost:3000", appName: "Velora" }));
    for (const leak of [ana, casa.id, secret.id, "Casa", "Secreta", "De Ana", "De Eva", "Eva"]) expect(sent, leak).not.toContain(leak);
  });

  it("ni llamando directamente a las acciones", async () => {
    const { ana, luis, casa, evaId, shareId, anas } = await joined(permission, 3_000);
    session.userId = luis;
    const terms = { permission: "manage", shareBps: 9_000 };
    const denied = await Promise.all([
      actions.createInviteAction(casa.id, terms),
      actions.createInviteAction(shareId, terms),
      actions.updateMemberAction(shareId, terms),
      actions.updateMemberAction(evaId, terms),
      actions.removeMemberAction(evaId),
      actions.setBalanceSinceAction(casa.id, "2020-01-01"),
      actions.setBalanceSinceAction(shareId, "2020-01-01"),
    ]);
    expect(denied.map((r) => r.ok)).toEqual(denied.map(() => false));
    const create = await actions.createSharedTransactionAction(shareId, expense(77));
    const edit = await actions.updateSharedTransactionAction(shareId, anas.id, expense(88));
    const remove = await actions.deleteSharedTransactionAction(shareId, anas.id);
    expect([create.ok, edit.ok, remove.ok]).toEqual([permission !== "view", permission === "manage", permission === "manage"]);
    const members = new Map((await loadSharing(ana)).get(casa.id)?.members.map((m) => [m.id, m]));
    expect(members.get(evaId)).toMatchObject({ permission: "add", shareBps: null });
    expect(members.get(shareId)).toMatchObject({ permission, shareBps: 3_000 });
    session.userId = "";
    await expect(actions.updateMemberAction(shareId, terms)).resolves.toMatchObject({ ok: false });
  });
});

describe("invitación con permiso y porcentaje", () => {
  it("enseña lo que ofrece antes de aceptar, y es lo que se recibe", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const casa = await saveAccount(ana, null, account("Casa"));
    const { token } = await createInvite(ana, "Ana", casa.id, { permission: "view", shareBps: 3_333 });
    expect(await previewInvite(token, null)).toMatchObject({ permission: "view", shareBps: 3_333 });
    expect((await loadSharing(ana)).get(casa.id)?.invite).toMatchObject({ permission: "view", shareBps: 3_333 });
    const id = await acceptInvite(luis, token, "Luis");
    expect((await getSharedAccount(luis, id))?.account).toMatchObject({ permission: "view", shareBps: 3_333, inTotal: false });
    // Sin decir nada se ofrece ver y apuntar, sin porcentaje.
    const next = await createInvite(ana, "Ana", casa.id);
    expect(await previewInvite(next.token, null)).toMatchObject({ permission: "add", shareBps: null });
  });

  it("rechaza permisos y porcentajes inventados", async () => {
    const { ana, casa, shareId } = await joined("add");
    const bad = [
      { permission: "owner", shareBps: null },
      { permission: "add", shareBps: 0 },
      { permission: "add", shareBps: -1 },
      { permission: "add", shareBps: 10_001 },
      { permission: "add", shareBps: 12.5 },
      { permission: "add", shareBps: Number.NaN },
      { permission: "add", shareBps: "40" },
      { permission: "add" },
      { shareBps: 1_000 },
      null,
    ];
    for (const terms of bad) {
      await expect(createInvite(ana, "Ana", casa.id, terms), JSON.stringify(terms)).rejects.toMatchObject({ status: 400 });
      await expect(updateMember(ana, shareId, terms), JSON.stringify(terms)).rejects.toMatchObject({ status: 400 });
    }
    expect(await tables.accountInvites.count(ana)).toBe(0);
  });

  it("entre todos, con la invitación pendiente, no pasan del 100 %", async () => {
    const { ana, casa, evaId, shareId } = await joined("add", 6_000);
    await expect(createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: 4_001 })).rejects.toMatchObject({ status: 400, fieldErrors: { shareBps: expect.any(String) } });
    await createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: 3_000 });
    await expect(updateMember(ana, evaId, { permission: "add", shareBps: 1_001 })).rejects.toMatchObject({ status: 400 });
    await updateMember(ana, evaId, { permission: "add", shareBps: 1_000 });
    await expect(updateMember(ana, shareId, { permission: "add", shareBps: 6_001 })).rejects.toMatchObject({ status: 400 });
    // Un enlace nuevo sustituye al anterior: su parte vuelve a estar libre.
    await createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: 3_000 });
    await revokeInvite(ana, casa.id);
    await updateMember(ana, shareId, { permission: "add", shareBps: 9_000 });
  });

  it("dos cambios a la vez tampoco pasan del 100 %", async () => {
    const { ana, casa, evaId, shareId } = await joined("add");
    const results = await Promise.allSettled([evaId, shareId].map((id) => updateMember(ana, id, { permission: "add", shareBps: 6_000 })));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const members = (await loadSharing(ana)).get(casa.id)?.members ?? [];
    expect(members.reduce((sum, m) => sum + (m.shareBps ?? 0), 0)).toBe(6_000);
  });
});

describe("tu parte en el total", () => {
  const total = async (userId: string) => (await getAccountsOverview(userId, "EUR")).totalCents;

  it("sin porcentajes todo sigue igual: cuenta entera para el titular y nada para quien se une", async () => {
    const { ana, luis, casa } = await joined("manage");
    const overview = await getAccountsOverview(ana, "EUR");
    expect(overview.totalCents).toBe(97_000 + 777_777);
    expect(overview.accounts.find((a) => a.id === casa.id)).toMatchObject({ balanceCents: 97_000, partCents: 97_000, shares: null });
    expect(await total(luis)).toBe(0);
    expect(await getOwnBalance(ana, casa.id, await loadTransactions(ana))).toBeNull();
  });

  it("con porcentajes el titular suma solo lo suyo, viendo el saldo entero, y al quitarlos vuelve atrás", async () => {
    const { ana, casa, shareId } = await joined("add", 4_000);
    const row = async () => (await getAccountsOverview(ana, "EUR")).accounts.find((a) => a.id === casa.id);
    expect(await row()).toMatchObject({ balanceCents: 97_000, partCents: 58_200 });
    expect(await total(ana)).toBe(58_200 + 777_777);
    await updateMember(ana, shareId, { permission: "add", shareBps: null });
    expect(await row()).toMatchObject({ balanceCents: 97_000, partCents: 97_000, shares: null });
    expect(await total(ana)).toBe(97_000 + 777_777);
  });

  it("quien se une suma su parte solo si lo elige, y puede dejar de hacerlo", async () => {
    const { ana, luis, shareId } = await joined("view", 4_000);
    expect(await listSharedAccounts(luis)).toMatchObject([{ balanceCents: 97_000, shareBps: 4_000, partCents: 38_800, inTotal: false }]);
    expect(await total(luis)).toBe(0);
    await setInTotal(luis, shareId, true);
    expect(await listSharedAccounts(luis)).toMatchObject([{ inTotal: true }]);
    expect(await total(luis)).toBe(38_800);
    // El porcentaje es siempre el de la fila del titular.
    await updateMember(ana, shareId, { permission: "view", shareBps: 1_000 });
    expect(await total(luis)).toBe(9_700);
    await updateMember(ana, shareId, { permission: "view", shareBps: null });
    expect(await total(luis)).toBe(0);
    await expect(setInTotal(luis, shareId, true)).rejects.toMatchObject({ status: 409 });
    await updateMember(ana, shareId, { permission: "view", shareBps: 1_000 });
    await setInTotal(luis, shareId, false);
    expect(await total(luis)).toBe(0);
    await setInTotal(luis, shareId, true);
    await removeMember(ana, shareId);
    expect(await total(luis)).toBe(0);
  });

  it("nadie activa la suma en el acceso de otra persona", async () => {
    const { eva, luis, shareId } = await joined("add", 4_000);
    await expect(setInTotal(eva, shareId, true)).rejects.toMatchObject({ status: 404 });
    expect(await listSharedAccounts(luis)).toMatchObject([{ inTotal: false }]);
  });

  it("titular y personas suman exactamente el saldo, y el histórico acaba en el total de hoy", async () => {
    const { ana, luis, eva, casa, evaId, shareId } = await joined("add", 3_333);
    await updateMember(ana, evaId, { permission: "add", shareBps: 3_333 });
    await createTransactionForUser(ana, expense(1, { accountId: casa.id, date: addDays(today, -3) }));
    await setInTotal(luis, shareId, true);
    await setInTotal(eva, evaId, true);
    const own = (await getAccountsOverview(ana, "EUR")).accounts.find((a) => a.id === casa.id);
    expect((own?.partCents ?? 0) + (await total(luis)) + (await total(eva))).toBe(96_999);

    const overview = await getAccountsOverview(luis, "EUR");
    expect(overview.joined).toMatchObject([{ id: shareId, currency: "EUR", firstDate: addDays(today, -3) }]);
    const history = await getAccountsHistory(overview, await loadTransactions(luis), "EUR", [addDays(today, -4), today]);
    expect(history.map((p) => p.valueCents)).toEqual([33_330, overview.totalCents]);
    const anas = await getAccountsOverview(ana, "EUR");
    expect((await getAccountsHistory(anas, await loadTransactions(ana), "EUR", [today])).at(-1)?.valueCents).toBe(anas.totalCents);
  });
});

describe("balance y pagos", () => {
  const view = async (ana: string, accountId: string) => getOwnBalance(ana, accountId, await loadTransactions(ana));

  it("marcar un pago salda la deuda sin crear movimientos ni cambiar el saldo o el total", async () => {
    const { ana, luis, casa, shareId } = await joined("add", 5_000);
    // Hasta aquí, 3.000 en gastos: 1.000 de Ana y 2.000 de Eva, que no tiene porcentaje.
    const debts = (await view(ana, casa.id))?.debts ?? [];
    expect(debts.map((d) => [d.fromId, d.amountCents])).toEqual([[shareId, 1_500], [OWNER, 500]]);
    const before = [await amounts(ana), await amounts(luis), (await getAccountsOverview(ana, "EUR")).totalCents, await tables.transfers.count(ana)];
    const [debt] = debts;
    await settleDebt(luis, shareId, debt);
    expect([await amounts(ana), await amounts(luis), (await getAccountsOverview(ana, "EUR")).totalCents, await tables.transfers.count(ana)]).toEqual(before);
    const after = (await getSharedAccount(luis, shareId))?.balance;
    expect(after?.debts.map((d) => d.fromId)).toEqual([OWNER]);
    expect(after?.settlements).toMatchObject([{ fromId: shareId, amountCents: 1_500, canUndo: true }]);
    await undoSettlement(luis, shareId, after?.settlements[0]?.id ?? "");
    expect((await view(ana, casa.id))?.debts).toHaveLength(2);
  });

  it("solo se marca un pago que esté en el balance, y una sola vez aunque se pulse dos", async () => {
    const { ana, casa, evaId, shareId } = await joined("add", 5_000);
    const [debt] = (await view(ana, casa.id))?.debts ?? [];
    for (const fake of [{ ...debt, amountCents: 1 }, { ...debt, fromId: evaId }, { ...debt, toId: "nadie" }]) {
      await expect(settleDebt(ana, casa.id, fake)).rejects.toMatchObject({ status: 409 });
    }
    for (const bad of [{ ...debt, amountCents: -5 }, { ...debt, amountCents: 1.5 }, {}, null]) {
      await expect(settleDebt(ana, casa.id, bad)).rejects.toMatchObject({ status: 400 });
    }
    const twice = await Promise.allSettled([settleDebt(ana, casa.id, debt), settleDebt(ana, casa.id, debt)]);
    expect(twice.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await tables.accountSplits.get(ana, casa.id))?.settlements).toMatchObject([{ fromId: shareId, amountCents: 1_500 }]);
  });

  it("los pagos marcados tienen un tope: van todos en una fila", async () => {
    const { ana, casa } = await joined("add", 5_000);
    await settleDebt(ana, casa.id, ((await view(ana, casa.id))?.debts ?? [])[0]);
    const split = await tables.accountSplits.get(ana, casa.id);
    if (!split) throw new Error("Falta el reparto");
    // Un pago y su contrario no cambian el balance.
    const [one] = split.settlements;
    const settlements = Array.from({ length: MAX_SETTLEMENTS }, (_, i) => ({ ...one, id: `p${i}`, ...(i % 2 ? { fromId: one.toId, toId: one.fromId } : {}) }));
    await tables.accountSplits.put(ana, { ...split, settlements });
    const [debt] = (await view(ana, casa.id))?.debts ?? [];
    await expect(settleDebt(ana, casa.id, debt)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("demasiados") });
  });

  it("quien solo ve no marca ni deshace; quien apunta, solo lo suyo; quien gestiona, todo", async () => {
    const { ana, luis, eva, casa, evaId, shareId } = await joined("view", 5_000);
    const [his, anas] = (await view(ana, casa.id))?.debts ?? [];
    expect((await getSharedAccount(luis, shareId))?.balance?.debts.map((d) => d.canSettle)).toEqual([false, false]);
    await expect(settleDebt(luis, shareId, his)).rejects.toMatchObject({ status: 403 });
    session.userId = luis;
    expect((await actions.settleDebtAction(shareId, his)).ok).toBe(false);
    expect((await actions.settleDebtAction(casa.id, his)).ok).toBe(false);

    // Eva apunta: puede marcar los que cobra ella, y deshacer solo los que ha marcado ella.
    await settleDebt(ana, casa.id, his);
    const settled = (await view(ana, casa.id))?.settlements[0]?.id ?? "";
    await expect(undoSettlement(luis, shareId, settled)).rejects.toMatchObject({ status: 403 });
    await expect(undoSettlement(eva, evaId, settled)).rejects.toMatchObject({ status: 403 });
    await settleDebt(eva, evaId, anas);
    await undoSettlement(eva, evaId, (await view(ana, casa.id))?.settlements[0]?.id ?? "");

    await updateMember(ana, shareId, { permission: "manage", shareBps: 5_000 });
    await undoSettlement(luis, shareId, settled);
    expect((await getSharedAccount(luis, shareId))?.balance?.debts.map((d) => d.canSettle)).toEqual([true, true]);
    await settleDebt(luis, shareId, anas);
    await expect(settleDebt(await createTestUser(), shareId, his)).rejects.toMatchObject({ status: 404 });
  });

  it("quien apunta no marca un pago entre otras dos personas", async () => {
    const { ana, luis, casa, evaId, shareId } = await joined("add");
    await updateMember(ana, evaId, { permission: "add", shareBps: 9_000 });
    const [debt] = (await view(ana, casa.id))?.debts ?? [];
    expect(debt).toMatchObject({ fromId: evaId, toId: OWNER });
    expect((await getSharedAccount(luis, shareId))?.balance?.debts).toMatchObject([{ canSettle: false }]);
    await expect(settleDebt(luis, shareId, debt)).rejects.toMatchObject({ status: 403 });
  });

  it("cambiar los porcentajes no reescribe lo de días anteriores", async () => {
    const { ana, casa, shareId } = await joined("add", 5_000);
    const split = await tables.accountSplits.get(ana, casa.id);
    if (!split) throw new Error("falta el reparto");
    const yesterday = addDays(today, -1);
    await tables.accountSplits.put(ana, { ...split, since: yesterday, periods: [{ from: yesterday, shares: { [shareId]: 5_000 } }] });
    await createTransactionForUser(ana, expense(10_000, { accountId: casa.id, date: yesterday }));
    await updateMember(ana, shareId, { permission: "add", shareBps: 1_000 });
    const luis = (await view(ana, casa.id))?.people.find((p) => p.id === shareId);
    expect(luis?.owedCents).toBe(5_000 + 300);
  });

  it("contar desde antes aplica los primeros porcentajes, y solo hasta hoy", async () => {
    const { ana, casa, shareId } = await joined("add", 5_000);
    await createTransactionForUser(ana, expense(10_000, { accountId: casa.id, date: addDays(today, -20) }));
    expect((await view(ana, casa.id))?.totalCents).toBe(3_000);
    await setBalanceSince(ana, casa.id, addDays(today, -30));
    expect((await view(ana, casa.id))?.totalCents).toBe(13_000);
    expect((await view(ana, casa.id))?.people.find((p) => p.id === shareId)?.owedCents).toBe(6_500);
    for (const bad of [addDays(today, 1), "ayer", null]) await expect(setBalanceSince(ana, casa.id, bad)).rejects.toMatchObject({ status: 400 });
  });

  it("al salir, lo que debía sigue en el balance y lo nuevo ya no se le reparte", async () => {
    const { ana, luis, casa, shareId } = await joined("add", 5_000);
    await leaveSharedAccount(luis, shareId);
    const after = await view(ana, casa.id);
    expect(after?.debts.find((d) => d.fromId === shareId)).toMatchObject({ amountCents: 1_500, canSettle: true });
    const split = await tables.accountSplits.get(ana, casa.id);
    expect(split?.periods.at(-1)).toEqual({ from: addDays(today, 1), shares: {} });
    // Su parte del saldo vuelve al titular.
    expect((await getAccountsOverview(ana, "EUR")).accounts.find((a) => a.id === casa.id)).toMatchObject({ partCents: 97_000, shares: null });
    await settleDebt(ana, casa.id, after?.debts.find((d) => d.fromId === shareId));
  });

  it("quitar a alguien y cambiar otro porcentaje el mismo día no mueve su deuda a nadie", async () => {
    const { ana, casa, evaId, shareId } = await joined("add", 3_000);
    await updateMember(ana, evaId, { permission: "add", shareBps: 3_000 });
    await createTransactionForUser(ana, expense(7_000, { accountId: casa.id }));
    await removeMember(ana, shareId);
    const before = (await view(ana, casa.id))?.debts;
    expect(before?.find((d) => d.fromId === shareId)?.amountCents).toBe(3_000);
    await updateMember(ana, evaId, { permission: "add", shareBps: 5_000 });
    expect((await view(ana, casa.id))?.debts).toEqual(before);
    // Quien entra con lo que ha quedado libre tampoco paga lo de hoy.
    const newcomer = await createTestUser();
    await acceptInvite(newcomer, (await createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: 3_000 })).token, "Sol");
    expect((await view(ana, casa.id))?.debts).toEqual(before);
  });

  it("no se puede contar desde un día que deje un pago marcado sin los gastos que saldó", async () => {
    const { ana, casa } = await joined("add", 5_000);
    await createTransactionForUser(ana, expense(10_000, { accountId: casa.id, date: addDays(today, -10) }));
    await setBalanceSince(ana, casa.id, addDays(today, -20));
    for (const debt of (await view(ana, casa.id))?.debts ?? []) await settleDebt(ana, casa.id, debt);
    for (const later of [today, addDays(today, -5)]) await expect(setBalanceSince(ana, casa.id, later)).rejects.toMatchObject({ status: 409 });
    expect((await view(ana, casa.id))?.debts).toEqual([]);
    // Hacia atrás sí, y también más adelante una vez deshechos.
    await setBalanceSince(ana, casa.id, addDays(today, -30));
    for (const { id } of (await view(ana, casa.id))?.settlements ?? []) await undoSettlement(ana, casa.id, id);
    await setBalanceSince(ana, casa.id, today);
    expect((await view(ana, casa.id))?.totalCents).toBe(3_000);
  });

  it("deshacer el borrado de un gasto de quien ya salió no le da la vuelta a la deuda", async () => {
    const { ana, luis, casa, shareId } = await joined("add", 5_000);
    const his = await createSharedTransaction(luis, shareId, expense(10_000));
    await removeMember(ana, shareId);
    const before = await view(ana, casa.id);
    await restoreTransactionForUser(ana, await deleteTransactionForUser(ana, his.id));
    expect(await view(ana, casa.id)).toEqual(before);
  });

  it("un gasto que cambia de cuenta deja de ser de quien lo apuntó en la otra", async () => {
    const { ana, casa, secret, evaId, evas } = await joined("add", 5_000);
    const sol = await acceptInvite(await createTestUser(), (await createInvite(ana, "Ana", secret.id, { permission: "add", shareBps: 5_000 })).token, "Sol");
    await updateTransactionForUser(ana, evas.id, { merchant: "Otro nombre", accountId: casa.id });
    expect((await tables.transactions.get(ana, evas.id))?.createdBy).toBe(evaId);
    await updateTransactionForUser(ana, evas.id, { accountId: secret.id });
    expect((await view(ana, secret.id))?.debts).toMatchObject([{ fromId: sol, toId: OWNER, amountCents: 1_000 }]);
    expect((await view(ana, secret.id))?.people.map((p) => p.id)).toEqual([OWNER, sol]);
  });
});

describe("rastro", () => {
  it("al navegador no llega ningún id de usuario, ni el de la cuenta a quien se une", async () => {
    const { ana, luis, eva, casa, shareId } = await joined("manage", 5_000);
    const [debt] = (await getSharedAccount(luis, shareId))?.balance?.debts ?? [];
    await settleDebt(luis, shareId, debt);
    const { token } = await createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: 1_000 });
    const toLuis = JSON.stringify([await getSharedAccount(luis, shareId), await listSharedAccounts(luis), await previewInvite(token, luis)]);
    for (const leak of [ana, luis, eva, casa.id]) expect(toLuis, leak).not.toContain(leak);
    const { joined: parts, ...own } = await getAccountsOverview(ana, "EUR");
    const toAna = JSON.stringify([own.accounts, [...(await loadSharing(ana)).values()], await getOwnBalance(ana, casa.id, await loadTransactions(ana))]);
    for (const leak of [luis, eva]) expect(toAna, leak).not.toContain(leak);
    expect(parts).toEqual([]);
  });

  it("la exportación lleva permisos, porcentajes y pagos, sin ids de otras personas", async () => {
    const { ana, luis, eva, casa, shareId } = await joined("view", 2_500);
    await setInTotal(luis, shareId, true);
    const [debt] = (await getOwnBalance(ana, casa.id, await loadTransactions(ana)))?.debts ?? [];
    await settleDebt(ana, casa.id, debt);
    const opts = { generatedAt: new Date(), baseUrl: "http://localhost:3000", appName: "Velora" };
    const mine = buildExportJson(await collectUserData(ana), opts);
    const people = Object.fromEntries(mine.sharedAccounts.members.map((m) => [m.name, m]));
    expect(people).toMatchObject({ Eva: { permission: "add", percent: null }, Luis: { id: shareId, permission: "view", percent: 25 } });
    expect(mine.sharedAccounts.splits).toMatchObject([
      { accountId: casa.id, percentages: [{ from: today, shares: [{ memberId: shareId, percent: 25 }] }], settlements: [{ from: debt.fromId === OWNER ? null : debt.fromId, amountCents: debt.amountCents, markedBy: null }] },
    ]);
    for (const leak of [luis, eva]) expect(JSON.stringify(mine)).not.toContain(leak);
    expect(buildExportJson(await collectUserData(luis), opts).sharedAccounts.joined).toMatchObject([{ countsInMyTotal: true }]);
  });

  it("borrar la cuenta o darse de baja no deja repartos huérfanos ni el rastro de la persona", async () => {
    const a = await joined("add", 5_000);
    await deleteAccount(a.ana, a.casa.id);
    expect(await tables.accountSplits.count(a.ana)).toBe(0);

    const b = await joined("add", 5_000);
    await purgeUserData(b.luis);
    expect((await tables.accountSplits.get(b.ana, b.casa.id))?.periods.at(-1)?.shares).toEqual({});
    expect(await tables.accountMembers.get(b.ana, b.shareId)).toBeNull();
    for (const key of await kv.keys(`u:${b.ana}:*`)) expect(JSON.stringify(await kv.hgetall(key).catch(() => null)), key).not.toContain(b.luis);
    await purgeUserData(b.ana);
    expect(await kv.keys(`u:${b.ana}:*`)).toEqual([]);
  });

  it("una baja con el titular escribiendo a la vez no deja volver la fila de la persona", async () => {
    const { ana, luis, shareId } = await joined("add", 5_000);
    // El titular ha leído la fila y tarda en escribirla más de lo que la baja espera la primera vez.
    const slow = withUserLock(ana, "movimientos", async () => {
      const row = await tables.accountMembers.get(ana, shareId);
      await new Promise((resolve) => setTimeout(resolve, 2_600));
      if (row) await tables.accountMembers.put(ana, row);
    });
    await purgeUserData(luis);
    await slow;
    expect(await tables.accountMembers.get(ana, shareId)).toBeNull();
    for (const key of await kv.keys(`u:${ana}:*`)) expect(JSON.stringify(await kv.hgetall(key).catch(() => null)), key).not.toContain(luis);
  }, 15_000);
});
