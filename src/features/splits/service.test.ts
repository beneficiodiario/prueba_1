import { beforeAll, describe, expect, it, vi } from "vitest";
import { saveAccount } from "@/features/accounts/service";
import { deleteTransactionForUser, updateTransactionForUser } from "@/features/transactions/service";
import type { SplitExpense } from "@/lib/db/schema";
import { todayISO } from "@/lib/dates";
import { createTestUser, setupTestDb, tables } from "@/test/db";

vi.mock("@/server/market", () => ({
  getFxRate: vi.fn(async () => {
    throw new Error("market.getFxRate: sin implementar");
  }),
}));

import { deleteSplit, listSplits, recordSplit, saveSplit, setParticipantPaid } from "./service";

beforeAll(async () => {
  await setupTestDb();
});

const people = [{ name: "Ana" }, { name: "Luis" }, { name: "Eva" }];
const dinner = { title: "Cena", totalCents: 100_00, date: "2026-12-10", mode: "equal", people };

const idOf = (split: SplitExpense, name: string) => split.participants.find((p) => p.name === name)!.id;
/** Los mismos participantes, tal y como los reenvía el formulario al editar. */
const samePeople = (split: SplitExpense) => split.participants.filter((p) => !p.isMe).map(({ id, name }) => ({ id, name }));
const pay = (userId: string, split: SplitExpense, name: string, paid = true) =>
  setParticipantPaid(userId, { splitId: split.id, participantId: idOf(split, name), paid });

async function movements(userId: string) {
  const all = await tables.transactions.all(userId);
  return { expenses: all.filter((t) => t.kind === "expense"), incomes: all.filter((t) => t.kind === "income") };
}

describe("dividir gastos y Movimientos", () => {
  it("apunta el total como gasto y cada pago como ingreso", async () => {
    const u = await createTestUser();
    const split = await saveSplit(u, null, { ...dinner, categoryId: "restaurantes" });
    let m = await movements(u);
    expect(m.incomes).toHaveLength(0);
    expect(m.expenses).toHaveLength(1);
    expect(m.expenses[0]).toMatchObject({ amountCents: 100_00, date: "2026-12-10", merchant: "Cena", categoryId: "restaurantes" });

    await pay(u, split, "Ana");
    await pay(u, split, "Luis");
    m = await movements(u);
    expect(m.expenses).toHaveLength(1);
    expect(m.incomes.map((t) => t.merchant).sort()).toEqual(["Ana", "Luis"]);
    expect(m.incomes[0]).toMatchObject({ amountCents: 25_00, date: todayISO(), categoryId: "reembolsos" });
  });

  it("marcar dos veces no duplica el ingreso, y desmarcar lo borra", async () => {
    const u = await createTestUser();
    const split = await saveSplit(u, null, dinner);
    await Promise.all([pay(u, split, "Ana"), pay(u, split, "Ana")]);
    expect((await movements(u)).incomes).toHaveLength(1);
    await pay(u, split, "Ana", false);
    expect(await movements(u)).toMatchObject({ incomes: [], expenses: [{ amountCents: 100_00 }] });
  });

  it("usa la cuenta elegida para el gasto y para los pagos", async () => {
    const u = await createTestUser();
    const account = await saveAccount(u, null, { name: "Banco", kind: "bank", currency: "EUR", balanceCents: 500_00, color: "#00B4D8" });
    const split = await saveSplit(u, null, { ...dinner, accountId: account.id });
    await pay(u, split, "Ana");
    const m = await movements(u);
    expect([...m.expenses, ...m.incomes].map((t) => t.accountId)).toEqual([account.id, account.id]);
    await expect(saveSplit(u, null, { ...dinner, accountId: "no-existe" })).rejects.toThrow("no existe");
    expect(await listSplits(u)).toHaveLength(1);
  });

  it("al editar cambia sus movimientos y respeta lo retocado a mano", async () => {
    const u = await createTestUser();
    const split = await saveSplit(u, null, dinner);
    await pay(u, split, "Ana");
    await updateTransactionForUser(u, split.expenseTxId!, { categoryId: "ocio" });

    await saveSplit(u, split.id, { ...dinner, title: "Cena de Navidad", people: samePeople(split) });
    let m = await movements(u);
    expect(m.expenses).toMatchObject([{ merchant: "Cena de Navidad", categoryId: "ocio", amountCents: 100_00 }]);
    expect(m.incomes).toMatchObject([{ merchant: "Ana", note: "Su parte de Cena de Navidad", amountCents: 25_00 }]);

    // Si cambian las partes se pierde la marca de pagado y, con ella, el ingreso.
    const edited = await saveSplit(u, split.id, { ...dinner, totalCents: 120_00, people: samePeople(split) });
    m = await movements(u);
    expect(m.expenses).toMatchObject([{ amountCents: 120_00 }]);
    expect(m.incomes).toHaveLength(0);
    expect(edited.participants.filter((p) => !p.isMe && p.paid)).toHaveLength(0);
  });

  it("quitar a quien pagó borra su ingreso", async () => {
    const u = await createTestUser();
    const custom = { ...dinner, mode: "custom", myShareCents: 50_00, people: [{ name: "Ana", shareCents: 25_00 }, { name: "Luis", shareCents: 25_00 }] };
    const split = await saveSplit(u, null, custom);
    await pay(u, split, "Ana");
    await pay(u, split, "Luis");
    await saveSplit(u, split.id, { ...custom, myShareCents: 75_00, people: [{ id: idOf(split, "Luis"), name: "Luis", shareCents: 25_00 }] });
    expect((await movements(u)).incomes.map((t) => t.merchant)).toEqual(["Luis"]);
  });

  it("una parte de 0 € se puede marcar sin apuntar nada", async () => {
    const u = await createTestUser();
    const split = await saveSplit(u, null, { ...dinner, mode: "custom", myShareCents: 100_00, people: [{ name: "Ana", shareCents: 0 }] });
    await pay(u, split, "Ana");
    expect((await movements(u)).incomes).toHaveLength(0);
  });

  it("eliminar el reparto borra sus movimientos y ninguno más", async () => {
    const u = await createTestUser();
    const other = await saveSplit(u, null, { ...dinner, title: "Regalo" });
    const split = await saveSplit(u, null, dinner);
    await pay(u, split, "Ana");
    await deleteSplit(u, split.id);
    const m = await movements(u);
    expect(m.expenses.map((t) => t.id)).toEqual([other.expenseTxId]);
    expect(m.incomes).toHaveLength(0);
  });

  it("un reparto anterior no apunta nada hasta que se pide, y luego todo una sola vez", async () => {
    const u = await createTestUser();
    const now = Date.now();
    const person = (id: string, name: string, paid: boolean) => ({ id, name, shareCents: 25_00, paid, paidAt: paid && id !== "me" ? Date.parse("2026-11-02T12:00:00Z") : null, isMe: id === "me" });
    const old: SplitExpense = {
      id: "viejo", userId: u, title: "Viaje", totalCents: 100_00, currency: "EUR", date: "2026-11-01", mode: "equal", note: null, createdAt: now, updatedAt: now,
      participants: [person("me", "Yo", true), person("a", "Ana", true), person("b", "Luis", false), person("c", "Eva", false)],
    };
    await tables.splits.put(u, old);
    await pay(u, old, "Luis");
    expect(await tables.transactions.count(u)).toBe(0);

    await recordSplit(u, old.id);
    await recordSplit(u, old.id);
    const m = await movements(u);
    expect(m.expenses).toMatchObject([{ amountCents: 100_00, date: "2026-11-01" }]);
    expect(m.incomes.map((t) => [t.merchant, t.date]).sort()).toEqual([["Ana", "2026-11-02"], ["Luis", todayISO()]]);
  });

  it("si el gasto se borra en Movimientos, el reparto lo sabe y se puede volver a apuntar", async () => {
    const u = await createTestUser();
    const split = await saveSplit(u, null, dinner);
    await pay(u, split, "Ana");
    await deleteTransactionForUser(u, split.expenseTxId!);
    expect((await listSplits(u))[0].expenseTxId).toBeNull();
    await recordSplit(u, split.id);
    const m = await movements(u);
    expect(m.expenses).toHaveLength(1);
    expect(m.incomes).toHaveLength(1);
  });

  it("no toca repartos de otra persona", async () => {
    const [u, other] = await Promise.all([createTestUser(), createTestUser()]);
    const split = await saveSplit(u, null, dinner);
    await expect(pay(other, split, "Ana")).rejects.toThrow();
    await expect(deleteSplit(other, split.id)).rejects.toThrow();
    await expect(recordSplit(other, split.id)).rejects.toThrow();
    expect((await movements(u)).expenses).toHaveLength(1);
  });
});
