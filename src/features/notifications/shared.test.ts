import { beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { saveAccount } from "@/features/accounts/service";
import { acceptInvite, createInvite, createSharedTransaction } from "@/features/accounts/sharing";
import { createTransactionForUser } from "@/features/transactions/service";
import { todayISO } from "@/lib/dates";
import type { NotificationType } from "@/lib/db/schema";
import { createTestUser, setupTestDb } from "@/test/db";
import type { PushMessage } from "./messages";

const notices: { userId: string; type: NotificationType; message: PushMessage }[] = [];
const pending: Promise<unknown>[] = [];
vi.mock("./send", () => ({
  notifyLater: (task: () => Promise<unknown>) => void pending.push(task()),
  notifyUser: vi.fn(async (userId: string, type: NotificationType, messageFor: (lang: "es") => PushMessage) => {
    notices.push({ userId, type, message: messageFor("es") });
  }),
}));

import { notifyJoined, notifyMemberMovement } from "./shared";

const settled = async () => {
  await Promise.all(pending.splice(0));
  return notices.splice(0).map((n) => ({ userId: n.userId, title: n.message.title, url: n.message.url }));
};
const expense = (accountId: string | null) => ({ kind: "expense", amountCents: 1234, currency: "EUR", date: todayISO(), categoryId: "supermercado", merchant: "Mercado", accountId });

let ana: string;
let casa: string;
const join = async (name: string) => {
  const userId = await createTestUser({ name });
  const shareId = await acceptInvite(userId, (await createInvite(ana, "Ana", casa)).token, name);
  return { userId, shareId };
};

beforeEach(async () => {
  await setupTestDb();
  notices.length = 0;
  ana = await createTestUser({ name: "Ana" });
  casa = (await saveAccount(ana, null, { name: "Casa", kind: "bank", currency: "EUR", balanceCents: 0, color: CHART_COLORS[0] })).id;
});

describe("avisos de cuentas compartidas", () => {
  it("lo que apunta el titular lo saben las demás personas, no el titular", async () => {
    const luis = await join("Luis");
    const eva = await join("Eva");
    await createTransactionForUser(ana, expense(casa));
    const sent = await settled();
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(expect.arrayContaining([
      { userId: luis.userId, title: "Ana ha apuntado un gasto", url: `/app/cuentas/compartida/${luis.shareId}` },
      { userId: eva.userId, title: "Ana ha apuntado un gasto", url: `/app/cuentas/compartida/${eva.shareId}` },
    ]));
  });

  it("lo que apunta una persona invitada lo saben el titular y las demás, cada cual con su enlace", async () => {
    const luis = await join("Luis");
    const eva = await join("Eva");
    const tx = await createSharedTransaction(luis.userId, luis.shareId, expense(null));
    notifyMemberMovement(luis.userId, luis.shareId, tx);
    const sent = await settled();
    expect(sent).toHaveLength(2);
    expect(sent).toEqual(expect.arrayContaining([
      { userId: ana, title: "Luis ha apuntado un gasto", url: `/app/cuentas/${casa}` },
      { userId: eva.userId, title: "Luis ha apuntado un gasto", url: `/app/cuentas/compartida/${eva.shareId}` },
    ]));
  });

  it("sin cuenta, o en una que no se comparte, no avisa a nadie", async () => {
    await createTransactionForUser(ana, expense(null));
    await createTransactionForUser(ana, expense(casa));
    expect(await settled()).toEqual([]);
  });

  it("al unirse alguien lo sabe el titular; repetir el enlace no vuelve a avisar", async () => {
    const before = Date.now();
    const luis = await join("Luis");
    notifyJoined(luis.userId, luis.shareId, before);
    expect(await settled()).toEqual([{ userId: ana, title: "Luis se ha unido a «Casa»", url: `/app/cuentas/${casa}` }]);
    notifyJoined(luis.userId, luis.shareId, Date.now() + 1);
    expect(await settled()).toEqual([]);
  });

  it("ningún aviso lleva el importe", async () => {
    await join("Luis");
    await createTransactionForUser(ana, expense(casa));
    await Promise.all(pending.splice(0));
    expect(JSON.stringify(notices.map((n) => [n.message.title, n.message.body]))).not.toMatch(/12[.,]34|1234|€/);
  });
});
