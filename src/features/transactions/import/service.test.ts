import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { getAccountsOverview, saveAccount } from "@/features/accounts/service";
import { createTagForUser } from "@/features/rules/server/tags";
import { buildExportJson } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { addDays, todayISO } from "@/lib/dates";
import { UpstashKV } from "@/lib/kv/upstash";
import { MAX_TRANSACTIONS_PER_USER, listTransactions } from "@/server/transactions";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { createCategoryForUser, createTransactionForUser, deleteTransactionForUser, restoreTransactionForUser } from "../service";
import { MAX_IMPORT_ROWS } from "./limits";
import { getLastImport, importTransactionsForUser, loadImportPage, undoLastImportForUser, type ImportInput } from "./service";

vi.mock("@/server/market", () => ({ getFxRate: vi.fn(async () => 1) }));

type Row = ImportInput["rows"][number];
const today = todayISO();

const row = (over: Partial<Row> = {}): Row => ({ kind: "expense", amountCents: 1000, currency: "EUR", date: "2026-12-01", categoryId: "otros-gastos", merchant: "Tienda inventada", ...over });
const batch = (rows: Row[], over: Partial<ImportInput> = {}): ImportInput => ({ id: randomUUID(), accountId: null, includedUntil: null, previousId: null, rows, ...over });

const newAccount = (userId: string, name = "Banco", balanceCents = 100_000) =>
  saveAccount(userId, null, { name, kind: "bank", currency: "EUR", balanceCents, color: CHART_COLORS[0], isDefault: false });
const balanceOf = async (userId: string, id: string) => (await getAccountsOverview(userId, "EUR")).accounts.find((a) => a.id === id)?.balanceCents;

beforeAll(async () => {
  await setupTestDb();
});

describe("importar", () => {
  it("guarda los movimientos en la cuenta elegida, en el orden del archivo, y cambia su saldo", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    const result = await importTransactionsForUser(
      u,
      batch(
        [
          row({ merchant: "Tercera", amountCents: 300, date: "2026-12-02", taxCents: 50, paymentMethod: "bizum", note: " nota ", time: "21:40" }),
          row({ merchant: "Segunda", kind: "income", categoryId: "nomina", amountCents: 5000 }),
          row({ merchant: "Primera", amountCents: 200 }),
        ],
        { accountId: account.id },
      ),
    );
    expect(result).toMatchObject({ count: 3, accountId: account.id, openingDeltaCents: 0 });
    const saved = await listTransactions(u);
    expect(saved.map((t) => t.merchant)).toEqual(["Tercera", "Segunda", "Primera"]);
    expect(saved[0]).toMatchObject({ userId: u, amountCents: 300, taxCents: 50, paymentMethod: "bizum", note: "nota", time: "21:40", accountId: account.id, receiptId: null });
    expect(saved[1].time).toBeNull();
    expect(await balanceOf(u, account.id)).toBe(100_000 - 300 + 5000 - 200);
  });

  it("guarda las etiquetas propias y deja fuera las que no lo son", async () => {
    const [u, other] = [await createTestUser(), await createTestUser()];
    const mine = await createTagForUser(u, { name: "Trabajo" });
    const theirs = await createTagForUser(other, { name: "Ajena" });
    await importTransactionsForUser(u, batch([row({ merchant: "A", tagIds: [mine.id, theirs.id] }), row({ merchant: "B", tagIds: [theirs.id] }), row({ merchant: "C" })]));
    const saved = await tables.transactions.all(u);
    expect(Object.fromEntries(saved.map((tx) => [tx.merchant, tx.tagIds]))).toEqual({ A: [mine.id], B: undefined, C: undefined });
  });

  it("de más antiguo a más reciente también respeta el orden", async () => {
    const u = await createTestUser();
    await importTransactionsForUser(u, batch([row({ merchant: "A" }), row({ merchant: "B" }), row({ merchant: "C", date: "2026-12-05" })]));
    expect((await listTransactions(u)).map((t) => t.merchant)).toEqual(["C", "B", "A"]);
  });

  it("si el extracto cruza el día en que se creó la cuenta, solo cambia el saldo lo posterior", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    const input = batch([row({ amountCents: 5000, date: addDays(today, -2) }), row({ amountCents: 30_000, date: addDays(today, -20) })], {
      accountId: account.id,
      includedUntil: addDays(today, -7),
    });
    expect((await importTransactionsForUser(u, input)).openingDeltaCents).toBe(30_000);
    expect(await balanceOf(u, account.id)).toBe(95_000);
    await undoLastImportForUser(u, input.id);
    expect((await tables.accounts.get(u, account.id))?.openingCents).toBe(100_000);
  });

  it("puede mantener el saldo de hoy; lo de fecha futura no se compensa", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    const input = batch([row({ amountCents: 4000 }), row({ amountCents: 700, date: addDays(today, 5) })], { accountId: account.id, includedUntil: addDays(today, 30) });
    expect((await importTransactionsForUser(u, input)).openingDeltaCents).toBe(4000);
    expect(await balanceOf(u, account.id)).toBe(100_000);
    await undoLastImportForUser(u, input.id);
    expect(await balanceOf(u, account.id)).toBe(100_000);
    expect((await tables.accounts.get(u, account.id))?.openingCents).toBe(100_000);
  });

  it("repetir el mismo envío no duplica nada", async () => {
    const u = await createTestUser();
    const input = batch([row(), row()]);
    const first = await importTransactionsForUser(u, input);
    expect(await importTransactionsForUser(u, input)).toEqual(first);
    expect(await tables.transactions.count(u)).toBe(2);
  });

  it("si el reintento lleva otros datos, avisa en vez de dar por buenos los de antes", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    const input = batch([row(), row()]);
    await importTransactionsForUser(u, input);
    const changed: Partial<ImportInput>[] = [{ rows: [row()] }, { rows: [row(), row({ categoryId: "ocio" })] }, { accountId: account.id }, { includedUntil: today }];
    for (const over of changed) {
      await expect(importTransactionsForUser(u, { ...input, ...over })).rejects.toMatchObject({ status: 409, message: expect.stringContaining("primer intento") });
    }
    expect(await tables.transactions.count(u)).toBe(2);
    expect(await balanceOf(u, account.id)).toBe(100_000);
  });

  it("reintentar una importación con otra posterior no la aplica dos veces, ni aunque esa se deshaga", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    const a = batch([row({ amountCents: 5000 })], { accountId: account.id, includedUntil: today });
    await importTransactionsForUser(u, a);
    const b = batch([row({ amountCents: 700 })], { previousId: a.id });
    await importTransactionsForUser(u, b);

    const retry = () => expect(importTransactionsForUser(u, a)).rejects.toMatchObject({ status: 409, message: expect.stringContaining("Recárgala") });
    await retry();
    await undoLastImportForUser(u, b.id);
    await retry();
    expect(await balanceOf(u, account.id)).toBe(100_000);
    expect(await tables.transactions.count(u)).toBe(1);
  });

  it("dos pestañas con el mismo archivo: solo entra la primera, y tras recargar se puede seguir", async () => {
    const u = await createTestUser();
    const { previousId } = await loadImportPage(u);
    const results = await Promise.allSettled([1, 2].map(() => importTransactionsForUser(u, batch([row(), row()], { previousId }))));
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await tables.transactions.count(u)).toBe(2);
    await importTransactionsForUser(u, batch([row()], { previousId: (await loadImportPage(u)).previousId }));
    expect(await tables.transactions.count(u)).toBe(3);
  });

  it("valida cada fila: si una está mal, no se guarda ninguna", async () => {
    const u = await createTestUser();
    const other = await createTestUser();
    const foreign = await newAccount(other);
    const mine = await newAccount(u);
    const custom = await createCategoryForUser(other, { kind: "expense", name: "Ajena", icon: "coffee", color: "#f59e0b" });
    const bad: ImportInput[] = [
      batch([]),
      batch([row(), row({ amountCents: 0 })]),
      batch([row(), row({ amountCents: 1.5 })]),
      batch([row(), row({ date: "2026-02-30" })]),
      batch([row(), row({ taxCents: 1001 })]),
      batch([row(), row({ merchant: "x".repeat(121) })]),
      batch([row(), row({ categoryId: "nomina" })]),
      batch([row(), row({ categoryId: custom.id })]),
      batch([row()], { accountId: foreign.id }),
      batch([row(), row({ currency: "USD" })], { accountId: mine.id }),
      batch([row()], { id: "no-es-un-uuid" }),
      batch([row()], { includedUntil: "2026-02-30" }),
      batch(Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => row())),
    ];
    for (const input of bad) await expect(importTransactionsForUser(u, input)).rejects.toMatchObject({ status: 400 });
    expect(await tables.transactions.count(u)).toBe(0);
    expect(await getLastImport(u)).toBeNull();
  });

  it("no pasa del tope de movimientos por usuario", async () => {
    const u = await createTestUser();
    const now = Date.now();
    await kv.hset(
      `u:${u}:tx`,
      Object.fromEntries(Array.from({ length: MAX_TRANSACTIONS_PER_USER - 1 }, (_, i) => [`t${i}`, { ...row(), id: `t${i}`, userId: u, createdAt: now, updatedAt: now }])),
    );
    await expect(importTransactionsForUser(u, batch([row(), row()]))).rejects.toMatchObject({ status: 409, message: expect.stringContaining("te caben 1 más") });
    expect((await importTransactionsForUser(u, batch([row()]))).count).toBe(1);
  });

  it("el lote máximo son pocas órdenes: una por cada 50 filas, en una sola petición", async () => {
    const bodies: unknown[][][] = [];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const commands = JSON.parse(String(init?.body)) as unknown[][];
      bodies.push(commands);
      return Response.json(commands.map(() => ({ result: 1 })));
    });
    try {
      const upstash = new UpstashKV("https://ejemplo.upstash.test", "t");
      const rows = Array.from({ length: MAX_IMPORT_ROWS }, (_, i) => ({ ...row({ note: "n".repeat(500), merchant: "m".repeat(120) }), id: `id-${i}`, userId: "u", receiptId: null, accountId: null, paymentMethod: null, taxCents: null, createdAt: 1, updatedAt: 1 }) as never);
      await upstash.atomic([tables.transactions.putManyOp("u", rows), { op: "set", key: "k", value: 1 }]);
    } finally {
      fetchMock.mockRestore();
    }
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toHaveLength(MAX_IMPORT_ROWS / 50 + 1);
    expect(bodies[0][0].slice(0, 2)).toEqual(["HSET", "u:u:tx"]);
    expect(bodies[0].at(-1)).toEqual(["SET", "k", "1"]);
  });
});

describe("deshacer", () => {
  it("borra solo lo importado, aunque se haya editado o restaurado, y una sola vez", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    await createTransactionForUser(u, { kind: "expense", amountCents: 50, date: "2026-12-01", categoryId: "ocio", merchant: "A mano" });
    const input = batch(Array.from({ length: 450 }, (_, i) => row({ amountCents: i + 1 })), { accountId: account.id });
    await importTransactionsForUser(u, input);
    await restoreTransactionForUser(u, await deleteTransactionForUser(u, `${input.id}-3`));
    await deleteTransactionForUser(u, `${input.id}-7`);

    expect(await undoLastImportForUser(u, input.id)).toEqual({ deleted: 449 });
    expect((await listTransactions(u)).map((t) => t.merchant)).toEqual(["A mano"]);
    expect(await balanceOf(u, account.id)).toBe(100_000);
    expect(await getLastImport(u)).toBeNull();
    expect(await loadImportPage(u)).toMatchObject({ lastImport: null, previousId: input.id });
    await expect(undoLastImportForUser(u, input.id)).rejects.toMatchObject({ status: 404 });
  });

  it("solo la última: con otra más reciente, la anterior ya no se toca", async () => {
    const u = await createTestUser();
    const first = batch([row()]);
    const second = batch([row(), row()], { previousId: first.id });
    await importTransactionsForUser(u, first);
    await importTransactionsForUser(u, second);
    await expect(undoLastImportForUser(u, first.id)).rejects.toMatchObject({ status: 404 });
    await undoLastImportForUser(u, second.id);
    expect(await tables.transactions.count(u)).toBe(1);
  });

  it("nadie puede deshacer la importación de otra persona", async () => {
    const [u, other] = [await createTestUser(), await createTestUser()];
    const input = batch([row()]);
    await importTransactionsForUser(u, input);
    await expect(undoLastImportForUser(other, input.id)).rejects.toMatchObject({ status: 404 });
    expect(await tables.transactions.count(u)).toBe(1);
  });
});

describe("pantalla y copia de datos", () => {
  it("prepara saldos, historial y la última importación", async () => {
    const u = await createTestUser();
    const account = await newAccount(u);
    await createTransactionForUser(u, { kind: "expense", amountCents: 2500, date: "2026-12-01", categoryId: "supermercado", merchant: "Súper Ejemplo", accountId: account.id });
    const input = batch([row({ merchant: null })]);
    await importTransactionsForUser(u, input);
    const page = await loadImportPage(u);
    expect(page.accounts).toEqual([{ id: account.id, name: "Banco", currency: "EUR", isDefault: true, balanceCents: 97_500, createdOn: today }]);
    expect(page.history).toEqual([{ key: "super ejemplo", kind: "expense", categoryId: "supermercado" }]);
    expect(page.existing).toHaveLength(2);
    expect(page.room).toBe(MAX_TRANSACTIONS_PER_USER - 2);
    expect(page.lastImport?.id).toBe(input.id);
    expect(page.previousId).toBe(input.id);

    const json = buildExportJson(await collectUserData(u), { generatedAt: new Date(), baseUrl: "https://velora.test", appName: "Velora" });
    expect(json.lastImport).toMatchObject({ id: input.id, count: 1, accountId: null });
  });
});
