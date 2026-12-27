import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { collectUserData } from "@/features/settings/export-data";
import { buildExportJson } from "@/features/settings/export";
import type { SplitExpense } from "@/lib/db/schema";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";

vi.mock("@/server/market", () => ({
  getFxRate: vi.fn(async () => {
    throw new Error("market.getFxRate: sin implementar");
  }),
}));

import { SPLIT_LINK_DAYS, pendingClaims, toSplitView } from "./calc";
import { deleteSplit, resolveClaim, saveSplit, setParticipantPaid } from "./service";
import { claimPaid, createSplitLink, openSplitLink, revokeSplitLink } from "./share";

beforeAll(async () => {
  await setupTestDb();
});
afterEach(() => {
  vi.useRealTimers();
});

const dinner = {
  title: "Cena de Navidad",
  totalCents: 100_00,
  date: "2026-12-10",
  mode: "custom",
  myShareCents: 40_00,
  people: [
    { name: "Ana", shareCents: 25_01 },
    { name: "Luis", shareCents: 34_99 },
  ],
  categoryId: "restaurantes",
  note: "Nota privada",
};

const UNKNOWN = "A".repeat(32);
const idOf = (split: SplitExpense, name: string) => split.participants.find((p) => p.name === name)!.id;
const incomes = async (userId: string) => (await tables.transactions.all(userId)).filter((t) => t.kind === "income");
const personOf = async (userId: string, split: SplitExpense, name: string) => (await tables.splits.get(userId, split.id))!.participants.find((p) => p.name === name)!;

/** Quien pagó la cena, su reparto y un enlace recién creado. */
async function shared(input: object = {}) {
  const userId = await createTestUser({ name: "Marta Ruiz", email: `marta.${Math.random().toString(36).slice(2)}@example.test` });
  const split = await saveSplit(userId, null, { ...dinner, ...input });
  const { token, expiresAt } = await createSplitLink(userId, { splitId: split.id, payerName: " Marta ", note: "Por Bizum" });
  const claim = (name: string) => claimPaid(token, idOf(split, name));
  const resolve = (name: string, accept: boolean) => resolveClaim(userId, { splitId: split.id, participantId: idOf(split, name), accept });
  return { userId, split, token, expiresAt, claim, resolve };
}

describe("lo que enseña el enlace", () => {
  it("antes de elegir, solo el gasto y los nombres; después, la parte de esa persona", async () => {
    const { split, token } = await shared();
    const [ana, luis] = [idOf(split, "Ana"), idOf(split, "Luis")];
    const base = { title: "Cena de Navidad", date: "2026-12-10", payerName: "Marta", note: "Por Bizum", people: [{ id: ana, name: "Ana" }, { id: luis, name: "Luis" }] };
    expect(await openSplitLink(token)).toEqual({ ...base, person: null });
    expect(await openSplitLink(token, ana)).toEqual({ ...base, person: { id: ana, name: "Ana", shareCents: 25_01, currency: "EUR", status: "owed" } });
    // Ni un nombre inventado ni el de quien pagó («me») enseñan nada más.
    for (const id of ["nadie", "me", ["a", "b"], null]) expect(await openSplitLink(token, id)).toEqual({ ...base, person: null });
  });

  it("con una sola persona no hay nada que elegir", async () => {
    const { token } = await shared({ mode: "equal", people: [{ name: "Ana" }] });
    expect((await openSplitLink(token))?.person).toMatchObject({ name: "Ana", shareCents: 50_00 });
  });

  it("nunca salen el total, las otras partes, la nota privada, la categoría, la cuenta, el id de usuario ni otros repartos", async () => {
    const { userId, split, token } = await shared();
    const other = await saveSplit(userId, null, { ...dinner, title: "Regalo secreto" });
    await setParticipantPaid(userId, { splitId: split.id, participantId: idOf(split, "Luis"), paid: true });
    const row = (await tables.splits.get(userId, split.id))!;
    const [transaction] = await incomes(userId);
    const seen = JSON.stringify([await openSplitLink(token), await openSplitLink(token, idOf(split, "Ana"))]);
    // Los importes, como valor (`:3499`): sueltos podrían aparecer por azar dentro de un id.
    for (const secret of [":10000", ":4000", ":3499", "Nota privada", "restaurantes", "Ruiz", "example.test", userId, split.id, other.id, "Regalo secreto", row.link!.tokenHash, row.expenseTxId!, transaction.id, "paid"]) {
      expect(seen, secret).not.toContain(secret);
    }
  });
});

describe("«ya he pagado» es un aviso, no un hecho", () => {
  it("queda pendiente sin apuntar nada, y al confirmarlo se marca y se apunta el ingreso", async () => {
    const { userId, split, token, claim, resolve } = await shared();
    const ana = idOf(split, "Ana");
    expect(await claim("Ana")).toEqual({ ownerId: userId, splitId: split.id, title: "Cena de Navidad", person: { id: ana, name: "Ana" } });
    expect((await openSplitLink(token, ana))?.person?.status).toBe("claimed");
    expect(await personOf(userId, split, "Ana")).toMatchObject({ paid: false, claim: { status: "pending" } });
    expect(pendingClaims(await tables.splits.all(userId))).toBe(1);
    expect(await incomes(userId)).toEqual([]);

    await resolve("Ana", true);
    expect(await incomes(userId)).toMatchObject([{ merchant: "Ana", amountCents: 25_01, categoryId: "reembolsos" }]);
    expect(await personOf(userId, split, "Ana")).toMatchObject({ paid: true, claim: null });
    expect((await openSplitLink(token, ana))?.person?.status).toBe("paid");
    expect(pendingClaims(await tables.splits.all(userId))).toBe(0);
  });

  it("al rechazarlo no se apunta nada, lo ve quien avisó y puede volver a avisar", async () => {
    const { userId, split, token, claim, resolve } = await shared();
    await claim("Ana");
    await resolve("Ana", false);
    expect((await openSplitLink(token, idOf(split, "Ana")))?.person?.status).toBe("rejected");
    expect(await claim("Ana")).not.toBeNull();
    await resolve("Ana", true);
    expect(await incomes(userId)).toHaveLength(1);
  });

  it("avisar muchas veces a la vez solo avisa una", async () => {
    const { claim } = await shared();
    const results = await Promise.all(Array.from({ length: 6 }, () => claim("Ana")));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it("dos personas que avisan a la vez no se pisan", async () => {
    const { userId, split, claim } = await shared();
    await Promise.all([claim("Ana"), claim("Luis")]);
    for (const name of ["Ana", "Luis"]) expect(await personOf(userId, split, name)).toMatchObject({ claim: { status: "pending" } });
  });

  it("confirmar varias veces a la vez apunta un solo ingreso, también si se marca a mano a la vez", async () => {
    const { userId, split, claim, resolve } = await shared();
    await claim("Ana");
    const byHand = () => setParticipantPaid(userId, { splitId: split.id, participantId: idOf(split, "Ana"), paid: true });
    await Promise.all([resolve("Ana", true), resolve("Ana", true), byHand(), resolve("Ana", true)]);
    expect(await incomes(userId)).toHaveLength(1);
  });

  it("confirmar y rechazar a la vez: gana una y lo guardado cuadra con el ingreso", async () => {
    const { userId, split, claim, resolve } = await shared();
    await claim("Ana");
    const results = await Promise.allSettled([resolve("Ana", true), resolve("Ana", false)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });
    const { paid } = await personOf(userId, split, "Ana");
    expect(await incomes(userId)).toHaveLength(paid ? 1 : 0);
  });

  it("sin aviso no hay nada que responder, y quien ya consta pagado o no debe nada no puede avisar", async () => {
    const { userId, split, claim, resolve } = await shared({ myShareCents: 74_99, people: [{ name: "Ana", shareCents: 25_01 }, { name: "Luis", shareCents: 0 }] });
    await expect(resolve("Ana", true)).rejects.toMatchObject({ status: 409 });
    await expect(resolve("Ana", false)).rejects.toMatchObject({ status: 409 });
    await setParticipantPaid(userId, { splitId: split.id, participantId: idOf(split, "Ana"), paid: true });
    expect(await claim("Ana")).toBeNull();
    expect(await claim("Luis")).toBeNull();
    expect(await incomes(userId)).toHaveLength(1);
  });

  it("si al editar cambia su parte, el aviso era de otra cantidad y se olvida; si no cambia, sigue", async () => {
    const { userId, split, token, claim } = await shared();
    await claim("Ana");
    await claim("Luis");
    const people = [{ id: idOf(split, "Ana"), name: "Ana", shareCents: 30_00 }, { id: idOf(split, "Luis"), name: "Luis", shareCents: 34_99 }];
    await saveSplit(userId, split.id, { ...dinner, myShareCents: 35_01, people });
    expect((await personOf(userId, split, "Ana")).claim).toBeNull();
    expect((await personOf(userId, split, "Luis")).claim).toMatchObject({ status: "pending" });
    // El enlace sigue valiendo y enseña la parte nueva.
    expect((await openSplitLink(token, idOf(split, "Ana")))?.person).toMatchObject({ shareCents: 30_00, status: "owed" });
  });
});

describe("quién puede hacer qué", () => {
  it("nadie gestiona el enlace ni los avisos de otra persona", async () => {
    const { userId, split, token, claim } = await shared();
    await claim("Ana");
    const intruder = await createTestUser();
    const participantId = idOf(split, "Ana");
    await expect(createSplitLink(intruder, { splitId: split.id })).rejects.toMatchObject({ status: 404 });
    await expect(revokeSplitLink(intruder, split.id)).rejects.toMatchObject({ status: 404 });
    await expect(resolveClaim(intruder, { splitId: split.id, participantId, accept: true })).rejects.toMatchObject({ status: 404 });
    expect(await openSplitLink(token)).not.toBeNull();
    expect(await personOf(userId, split, "Ana")).toMatchObject({ paid: false, claim: { status: "pending" } });
  });

  it("un código inventado, uno mal escrito y un nombre que no está responden exactamente lo mismo", async () => {
    const { split, token } = await shared();
    const ana = idOf(split, "Ana");
    const errors = await Promise.all([[UNKNOWN, ana], ["../../x", ana], [null, ana], [token, "nadie"], [token, "me"], [token, { $ne: 1 }]].map(([t, p]) => claimPaid(t, p).catch((e: Error) => [e.name, e.message, (e as { status?: number }).status])));
    expect(new Set(errors.map((e) => JSON.stringify(e))).size).toBe(1);
    expect(errors[0]).toEqual(["ApiError", expect.stringContaining("ya no vale"), 404]);
    for (const t of [UNKNOWN, "corto", "", undefined, 7]) expect(await openSplitLink(t, ana)).toBeNull();
  });

  it("valida lo que se escribe en el enlace", async () => {
    const { userId, split } = await shared();
    await expect(createSplitLink(userId, { splitId: split.id, payerName: "x".repeat(41) })).rejects.toMatchObject({ status: 400, fieldErrors: { payerName: expect.any(String) } });
    await expect(createSplitLink(userId, { splitId: split.id, note: "x".repeat(201) })).rejects.toMatchObject({ status: 400, fieldErrors: { note: expect.any(String) } });
    const { token } = await createSplitLink(userId, { splitId: split.id });
    expect(await openSplitLink(token)).toMatchObject({ payerName: "", note: null });
  });
});

describe("cuándo deja de valer", () => {
  const gone = async (token: string, personId: string) => {
    expect(await openSplitLink(token, personId)).toBeNull();
    await expect(claimPaid(token, personId)).rejects.toMatchObject({ status: 404 });
  };

  it("el código no se guarda en claro, y uno nuevo anula el anterior sin dejar restos", async () => {
    const { userId, split, token } = await shared();
    const second = await createSplitLink(userId, { splitId: split.id, payerName: "Marta" });
    await gone(token, idOf(split, "Ana"));
    expect(await openSplitLink(second.token)).not.toBeNull();
    const row = await tables.splits.get(userId, split.id);
    const keys = await kv.keys("splitlink:*");
    expect(keys.filter((k) => k.includes(row!.link!.tokenHash))).toHaveLength(1);
    for (const secret of [token, second.token]) expect(JSON.stringify([row, keys])).not.toContain(secret);
    // Tampoco el hash llega a la pantalla.
    expect(JSON.stringify(toSplitView(row!))).not.toContain(row!.link!.tokenHash);
  });

  it("al anularlo; los avisos que ya habían llegado se pueden responder igual", async () => {
    const { userId, split, token, claim, resolve } = await shared();
    await claim("Ana");
    await revokeSplitLink(userId, split.id);
    await gone(token, idOf(split, "Luis"));
    await resolve("Ana", true);
    expect(await incomes(userId)).toHaveLength(1);
  });

  it("al caducar", async () => {
    const { userId, split, token, expiresAt } = await shared();
    expect(expiresAt - Date.now()).toBeGreaterThan((SPLIT_LINK_DAYS - 1) * 86_400_000);
    const row = (await tables.splits.get(userId, split.id))!;
    vi.useFakeTimers({ now: expiresAt - 1000, toFake: ["Date"] });
    expect(await openSplitLink(token)).not.toBeNull();
    vi.setSystemTime(expiresAt + 1);
    expect(toSplitView(row).link).toMatchObject({ live: false });
    await gone(token, idOf(split, "Ana"));
  });

  it("manda lo que dice el reparto: si ahí ha caducado, no vale aunque el puntero siga en el almacén", async () => {
    const { userId, split, token } = await shared();
    const row = (await tables.splits.get(userId, split.id))!;
    await tables.splits.put(userId, { ...row, link: { ...row.link!, expiresAt: Date.now() - 1 } });
    expect(await kv.keys(`splitlink:${row.link!.tokenHash}`)).toHaveLength(1);
    await gone(token, idOf(split, "Ana"));
  });

  it("al borrar el reparto o la cuenta, sin dejar claves sueltas", async () => {
    const before = (await kv.keys("splitlink:*")).length;
    const first = await shared();
    await deleteSplit(first.userId, first.split.id);
    await gone(first.token, idOf(first.split, "Ana"));
    const second = await shared();
    await purgeUserData(second.userId);
    await gone(second.token, idOf(second.split, "Ana"));
    expect(await kv.keys("splitlink:*")).toHaveLength(before);
    expect(await kv.keys(`u:${second.userId}:*`)).toEqual([]);
  });

  it("un aviso que llega mientras se borra el reparto no lo resucita", async () => {
    const { userId, split, claim } = await shared();
    await Promise.allSettled([deleteSplit(userId, split.id), claim("Ana"), claim("Luis")]);
    expect(await tables.splits.get(userId, split.id)).toBeNull();
  });
});

it("la exportación lleva el enlace sin su hash", async () => {
  const { userId, split } = await shared();
  const row = (await tables.splits.get(userId, split.id))!;
  const json = buildExportJson(await collectUserData(userId), { generatedAt: new Date(), baseUrl: "https://example.test", appName: "Velora" });
  expect(json.splits[0]).toMatchObject({ title: "Cena de Navidad", link: { payerName: "Marta", note: "Por Bizum", expiresAt: new Date(row.link!.expiresAt).toISOString() } });
  expect(JSON.stringify(json)).not.toContain(row.link!.tokenHash);
});
