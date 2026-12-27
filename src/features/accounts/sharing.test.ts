import { beforeAll, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { collectUserData } from "@/features/settings/export-data";
import { buildExportJson } from "@/features/settings/export";
import { createCategoryForUser, createTransactionForUser, deleteTransactionForUser, restoreTransactionForUser } from "@/features/transactions/service";
import { todayISO } from "@/lib/dates";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 0.5) }));

import { createTransfer, deleteAccount, getAccountsOverview, saveAccount } from "./service";
import {
  INVITE_DAYS,
  MAX_MEMBERS,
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
  updateSharedTransaction,
} from "./sharing";

beforeAll(async () => {
  await setupTestDb();
});

const today = todayISO();
const account = (name: string, balanceCents = 0, extra: object = {}) => ({ name, kind: "bank", currency: "EUR", balanceCents, color: CHART_COLORS[0], ...extra });
const expense = (amountCents: number, extra: object = {}) => ({ kind: "expense", amountCents, currency: "EUR", date: today, categoryId: "supermercado", ...extra });

/** Ana comparte «Casa» con Luis y se guarda «Secreta» para ella. */
async function shared(terms?: object) {
  const ana = await createTestUser({ name: "Ana" });
  const luis = await createTestUser({ name: "Luis" });
  const casa = await saveAccount(ana, null, account("Casa", 100_000));
  const secret = await saveAccount(ana, null, account("Secreta", 777_777));
  const { token } = await createInvite(ana, "Ana", casa.id, terms);
  const shareId = await acceptInvite(luis, token, "Luis");
  return { ana, luis, casa, secret, token, shareId };
}

describe("invitación", () => {
  it("el enlace se ve sin gastarse, da acceso una sola vez y después deja de valer", async () => {
    const ana = await createTestUser();
    const [luis, eva] = [await createTestUser(), await createTestUser()];
    const casa = await saveAccount(ana, null, account("Casa"));
    const { token, expiresAt } = await createInvite(ana, "Ana", casa.id);
    expect(expiresAt - Date.now()).toBeGreaterThan((INVITE_DAYS - 1) * 86_400_000);
    for (let i = 0; i < 3; i++) {
      expect(await previewInvite(token, null)).toEqual({
        ownerName: "Ana",
        account: { name: "Casa", kind: "bank", color: CHART_COLORS[0] },
        isOwner: false,
        joinedId: null,
        permission: "add",
        shareBps: null,
      });
    }
    const id = await acceptInvite(luis, token, " Luis ");
    expect((await loadSharing(ana)).get(casa.id)).toEqual({
      members: [{ id, name: "Luis", createdAt: expect.any(Number), permission: "add", shareBps: null }],
      invite: null,
    });
    expect(await previewInvite(token, eva)).toBeNull();
    await expect(acceptInvite(eva, token, "Eva")).rejects.toMatchObject({ status: 404 });
    expect(await kv.keys("share:*")).toEqual([]);
  });

  it("dos personas a la vez con el mismo enlace: entra una", async () => {
    const ana = await createTestUser();
    const casa = await saveAccount(ana, null, account("Casa"));
    const { token } = await createInvite(ana, "Ana", casa.id);
    const people = [await createTestUser(), await createTestUser(), await createTestUser()];
    const results = await Promise.allSettled(people.map((p) => acceptInvite(p, token, "X")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await tables.accountMembers.count(ana)).toBe(1);
  });

  it("no guarda el código en claro y el enlace nuevo anula el anterior", async () => {
    const ana = await createTestUser();
    const casa = await saveAccount(ana, null, account("Casa"));
    const first = await createInvite(ana, "Ana", casa.id);
    const second = await createInvite(ana, "Ana", casa.id);
    expect(JSON.stringify(await tables.accountInvites.all(ana))).not.toContain(second.token);
    expect((await kv.keys("share:*")).some((k) => k.includes(second.token))).toBe(false);
    expect(await previewInvite(first.token, null)).toBeNull();
    expect(await previewInvite(second.token, null)).not.toBeNull();
    await revokeInvite(ana, casa.id);
    expect(await previewInvite(second.token, null)).toBeNull();
    expect(await tables.accountInvites.count(ana)).toBe(0);
  });

  it("caduca, rechaza códigos inventados y no vale para quien lo creó", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    const casa = await saveAccount(ana, null, account("Casa"));
    const { token } = await createInvite(ana, "Ana", casa.id);
    expect((await previewInvite(token, ana))?.isOwner).toBe(true);
    await expect(acceptInvite(ana, token, "Ana")).rejects.toMatchObject({ status: 400 });
    await expect(acceptInvite(luis, token, "  ")).rejects.toMatchObject({ status: 400, fieldErrors: { name: expect.any(String) } });
    for (const bad of ["", "x", "../../etc", "a".repeat(32), null, { $ne: 1 }]) expect(await previewInvite(bad, luis)).toBeNull();
    const [invite] = await tables.accountInvites.all(ana);
    await tables.accountInvites.put(ana, { ...invite, expiresAt: Date.now() - 1 });
    await expect(acceptInvite(luis, token, "Luis")).rejects.toMatchObject({ status: 404 });
    expect((await loadSharing(ana)).size).toBe(0);
  });

  it("solo invita quien es titular, y con tope de personas", async () => {
    const { ana, luis, casa, shareId } = await shared();
    await expect(createInvite(luis, "Luis", casa.id)).rejects.toMatchObject({ status: 404 });
    await expect(createInvite(luis, "Luis", shareId)).rejects.toMatchObject({ status: 404 });
    for (let i = 1; i < MAX_MEMBERS; i++) {
      await acceptInvite(await createTestUser(), (await createInvite(ana, "Ana", casa.id)).token, `P${i}`);
    }
    await expect(createInvite(ana, "Ana", casa.id)).rejects.toMatchObject({ status: 409 });
  });

  it("volver a abrir un enlace estando dentro no duplica el acceso ni lo gasta", async () => {
    const { ana, luis, casa, shareId } = await shared();
    const { token } = await createInvite(ana, "Ana", casa.id);
    expect((await previewInvite(token, luis))?.joinedId).toBe(shareId);
    expect(await acceptInvite(luis, token, "Luis")).toBe(shareId);
    expect(await tables.accountMembers.count(ana)).toBe(1);
    expect(await previewInvite(token, null)).not.toBeNull();
  });
});

describe("cuenta conjunta", () => {
  it("los dos apuntan en el mismo saldo y se sabe quién apuntó qué", async () => {
    const { ana, luis, casa, shareId } = await shared();
    const mine = await createTransactionForUser(ana, expense(1_000, { accountId: casa.id }));
    const his = await createSharedTransaction(luis, shareId, expense(2_500));
    await createSharedTransaction(luis, shareId, { ...expense(50_000), kind: "income", categoryId: "nomina" });

    const balance = 100_000 - 1_000 - 2_500 + 50_000;
    expect((await getAccountsOverview(ana, "EUR")).accounts.find((a) => a.id === casa.id)?.balanceCents).toBe(balance);
    expect(await listSharedAccounts(luis)).toMatchObject([{ id: shareId, name: "Casa", ownerName: "Ana", balanceCents: balance }]);
    expect((await tables.transactions.get(ana, mine.id))?.createdBy).toBeUndefined();
    expect((await tables.transactions.get(ana, his.id))?.createdBy).toBe(shareId);
    // No se mezcla con lo de Luis.
    expect(await tables.transactions.count(luis)).toBe(0);
    expect((await getAccountsOverview(luis, "EUR")).totalCents).toBe(0);
  });

  it("quien gestiona puede editar y borrar cualquier movimiento de la cuenta", async () => {
    const { ana, luis, casa, shareId } = await shared({ permission: "manage", shareBps: null });
    const tx = await createTransactionForUser(ana, expense(1_000, { accountId: casa.id }));
    await updateSharedTransaction(luis, shareId, tx.id, expense(3_000, { merchant: "Lidl", time: "11:20" }));
    expect(await tables.transactions.get(ana, tx.id)).toMatchObject({ amountCents: 3_000, merchant: "Lidl", time: "11:20", accountId: casa.id, userId: ana });
    await deleteSharedTransaction(luis, shareId, tx.id);
    expect(await tables.transactions.get(ana, tx.id)).toBeNull();
  });

  it("cuenta y moneda las pone el servidor, diga lo que diga la petición", async () => {
    const { ana, luis, casa, secret, shareId } = await shared();
    const tx = await createSharedTransaction(luis, shareId, expense(100, { accountId: secret.id, currency: "USD", receiptId: "r1", userId: luis, createdBy: "otro" }));
    const stored = await tables.transactions.get(ana, tx.id);
    expect(stored).toMatchObject({ accountId: casa.id, currency: "EUR", receiptId: null, createdBy: shareId, userId: ana });
    await updateSharedTransaction(luis, shareId, tx.id, expense(200, { accountId: secret.id, currency: "USD", receiptId: "r1" }));
    expect(await tables.transactions.get(ana, tx.id)).toMatchObject({ amountCents: 200, accountId: casa.id, currency: "EUR", receiptId: null });
  });

  it("al deshacer un borrado, el titular conserva quién lo apuntó", async () => {
    const { ana, luis, shareId } = await shared();
    const tx = await createSharedTransaction(luis, shareId, expense(900));
    const snapshot = await deleteTransactionForUser(ana, tx.id);
    expect((await restoreTransactionForUser(ana, snapshot)).createdBy).toBe(shareId);
    await deleteTransactionForUser(ana, tx.id);
    expect((await restoreTransactionForUser(ana, { ...snapshot, createdBy: "inventado" })).createdBy).toBeNull();
  });
});

describe("solo se ve esa cuenta", () => {
  it("no hay forma de leer, editar ni borrar un movimiento de otra cuenta del titular", async () => {
    const { ana, luis, secret, shareId } = await shared();
    const hidden = await createTransactionForUser(ana, expense(4_242, { accountId: secret.id, merchant: "Joyería" }));
    const loose = await createTransactionForUser(ana, expense(99, { merchant: "Sin cuenta" }));
    for (const { id } of [hidden, loose]) {
      await expect(updateSharedTransaction(luis, shareId, id, expense(1))).rejects.toMatchObject({ status: 404 });
      await expect(deleteSharedTransaction(luis, shareId, id)).rejects.toMatchObject({ status: 404 });
    }
    expect(await tables.transactions.get(ana, hidden.id)).toMatchObject({ amountCents: 4_242 });
    expect((await getSharedAccount(luis, shareId))?.ledger).toEqual([]);
  });

  it("lo que recibe no contiene nada de las otras cuentas, ni categorías, tickets o ids ajenos", async () => {
    const { ana, luis, casa, secret, shareId } = await shared();
    const gift = await createCategoryForUser(ana, { kind: "expense", name: "Regalo sorpresa Luis", icon: "tag", color: CHART_COLORS[1] });
    const home = await createCategoryForUser(ana, { kind: "expense", name: "Reformas", icon: "tag", color: CHART_COLORS[2] });
    await createTransactionForUser(ana, expense(1_111, { accountId: secret.id, merchant: "Joyería", categoryId: gift.id }));
    await createTransactionForUser(ana, expense(2_222, { accountId: casa.id, merchant: "Leroy", categoryId: home.id }));
    await createTransfer(ana, { fromAccountId: secret.id, toAccountId: casa.id, amountCents: 5_000, date: today, note: "desde la cuenta Secreta" });
    const [row] = (await tables.transactions.all(ana)).filter((t) => t.accountId === casa.id);
    await tables.transactions.put(ana, { ...row, receiptId: "ticket-de-ana" });

    const detail = await getSharedAccount(luis, shareId);
    expect(detail?.ledger.map((l) => [l.type, l.deltaCents]).sort()).toEqual([["transaction", -2_222], ["transfer", 5_000]]);
    expect(detail?.account.balanceCents).toBe(100_000 - 2_222 + 5_000);
    const sent = JSON.stringify([detail, await listSharedAccounts(luis)]);
    for (const leak of ["Secreta", "Joyería", "sorpresa", "ticket-de-ana", secret.id, casa.id, gift.id, ana, luis, "777777"]) {
      expect(sent, leak).not.toContain(leak);
    }
    expect(detail?.categories.some((c) => c.id === home.id)).toBe(true);
    // Tampoco puede usar una categoría que no ve.
    await expect(createSharedTransaction(luis, shareId, expense(1, { categoryId: gift.id }))).rejects.toMatchObject({ status: 400 });
    await createSharedTransaction(luis, shareId, expense(1, { categoryId: home.id }));
  });

  it("conocer el id del acceso de otra persona, o fabricar el puntero, no abre nada", async () => {
    const { ana, casa, shareId } = await shared();
    const eva = await createTestUser();
    expect(await getSharedAccount(eva, shareId)).toBeNull();
    await tables.sharedWithMe.put(eva, { id: shareId, userId: eva, ownerId: ana, accountId: casa.id, ownerName: "Ana", createdAt: 1 });
    expect(await getSharedAccount(eva, shareId)).toBeNull();
    expect(await listSharedAccounts(eva)).toEqual([]);
    await expect(createSharedTransaction(eva, shareId, expense(1))).rejects.toMatchObject({ status: 404 });
    expect(await tables.transactions.count(ana)).toBe(0);
  });
});

describe("dejar de compartir", () => {
  it("quitar a alguien corta el acceso al momento y conserva lo que apuntó", async () => {
    const { ana, luis, shareId } = await shared();
    const tx = await createSharedTransaction(luis, shareId, expense(700));
    const eva = await createTestUser();
    await expect(removeMember(eva, shareId)).rejects.toMatchObject({ status: 404 });
    await removeMember(ana, shareId);
    expect(await getSharedAccount(luis, shareId)).toBeNull();
    expect(await tables.sharedWithMe.count(luis)).toBe(0);
    await expect(createSharedTransaction(luis, shareId, expense(1))).rejects.toMatchObject({ status: 404 });
    await expect(deleteSharedTransaction(luis, shareId, tx.id)).rejects.toMatchObject({ status: 404 });
    expect(await tables.transactions.get(ana, tx.id)).not.toBeNull();
  });

  it("salir por tu cuenta no toca la cuenta", async () => {
    const { ana, luis, casa, shareId } = await shared();
    await createSharedTransaction(luis, shareId, expense(700));
    await leaveSharedAccount(luis, shareId);
    expect(await listSharedAccounts(luis)).toEqual([]);
    expect((await loadSharing(ana)).has(casa.id)).toBe(false);
    expect(await tables.transactions.count(ana)).toBe(1);
  });

  it("borrar la cuenta quita el acceso y anula el enlace pendiente", async () => {
    const { ana, luis, casa, shareId } = await shared();
    const { token } = await createInvite(ana, "Ana", casa.id);
    await deleteAccount(ana, casa.id);
    expect(await getSharedAccount(luis, shareId)).toBeNull();
    expect(await tables.sharedWithMe.count(luis)).toBe(0);
    expect(await previewInvite(token, null)).toBeNull();
    expect([await tables.accountMembers.count(ana), await tables.accountInvites.count(ana)]).toEqual([0, 0]);
  });

  it("la baja del titular o de la persona invitada no deja rastro en la otra", async () => {
    const a = await shared();
    const { token } = await createInvite(a.ana, "Ana", a.casa.id);
    await purgeUserData(a.ana);
    expect(await tables.sharedWithMe.count(a.luis)).toBe(0);
    expect(await previewInvite(token, null)).toBeNull();

    const b = await shared();
    await createSharedTransaction(b.luis, b.shareId, expense(700));
    await purgeUserData(b.luis);
    expect(await tables.accountMembers.count(b.ana)).toBe(0);
    expect(await tables.transactions.count(b.ana)).toBe(1);
    expect(JSON.stringify(await kv.hgetall(`u:${b.ana}:tx`))).not.toContain(b.luis);
  });

  it("la exportación dice con quién se comparte, sin ids ajenos ni el hash del enlace", async () => {
    const { ana, luis, casa, shareId } = await shared();
    await createInvite(ana, "Ana", casa.id);
    const [{ tokenHash }] = await tables.accountInvites.all(ana);
    const opts = { generatedAt: new Date(), baseUrl: "http://localhost:3000", appName: "Velora" };
    const mine = buildExportJson(await collectUserData(ana), opts);
    expect(mine.sharedAccounts.members).toMatchObject([{ id: shareId, accountId: casa.id, name: "Luis" }]);
    expect(mine.sharedAccounts.pendingInvites).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toContain(luis);
    expect(JSON.stringify(mine)).not.toContain(tokenHash);
    const his = buildExportJson(await collectUserData(luis), opts);
    expect(his.sharedAccounts.joined).toMatchObject([{ ownerName: "Ana" }]);
    expect(JSON.stringify(his)).not.toContain(ana);
  });
});
