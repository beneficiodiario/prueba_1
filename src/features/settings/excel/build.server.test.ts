import { strFromU8, unzipSync } from "fflate";
import { SSF, read, type CellObject } from "@e965/xlsx";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import type { AssetRef, MarketData, MarketDataRequest } from "@/server/market";
import type { InvestmentOp, Property, Transaction } from "@/lib/db/schema";
import { i18nFor, type Lang } from "@/lib/i18n";
import { createTestUser, setupTestDb, tables } from "@/test/db";

const market = vi.hoisted(() => ({ down: false }));

vi.mock("@/server/market", async () => {
  const types = await import("@/server/market/types");
  const { fxKey, refKey } = types;
  const rate = (from: string, to: string) => (from === to ? 1 : from === "USD" && to === "EUR" ? 0.5 : null);
  return {
    ...types,
    getFxRate: async (from: string, to: string) => rate(from, to),
    getMarketData: async (req: MarketDataRequest): Promise<MarketData> => {
      if (market.down) throw new Error("sin red");
      return {
        quotes: {},
        fx: Object.fromEntries((req.fx ?? []).map((f) => [fxKey(f.from, f.to, f.date), rate(f.from, f.to)])),
        splits: Object.fromEntries((req.splits ?? []).map((ref: AssetRef) => [refKey(ref), ref.providerId === "ACME" ? [{ date: "2026-06-01", ratio: 2 }] : []])),
        series: {},
      };
    },
  };
});

const { getAccountsOverview, saveAccount, createTransfer } = await import("@/features/accounts/service");
const { acceptInvite, createInvite, createSharedTransaction } = await import("@/features/accounts/sharing");
const { getPortfolio } = await import("@/features/investments/service");
const { readRecords } = await import("@/features/transactions/import/detect");
const { buildRows } = await import("@/features/transactions/import/rows");
const { readSheets } = await import("@/features/transactions/import/spreadsheet");
const { readMovementsParams } = await import("@/features/transactions/filters");
const { getCashflowSummary } = await import("@/features/transactions/queries");
const { mergeCategories } = await import("@/lib/categories");
const { todayISO } = await import("@/lib/dates");
const { updateUserSettings } = await import("@/server/settings");
const { buildFullWorkbook, buildMovementsWorkbook } = await import("./build");

const COLOR = CHART_COLORS[0];
const TODAY = todayISO();
const NOW = new Date(Date.UTC(2026, 11, 31, 23, 30));
const at = { createdAt: Date.UTC(2026, 0, 1, 12), updatedAt: Date.UTC(2026, 0, 1, 12) };

type Row = Record<string, CellObject | undefined>;

/** El archivo, leído de vuelta: cada hoja como filas por título de columna, con la celda entera. */
function open(bytes: Uint8Array) {
  const book = read(bytes, { type: "array", cellNF: true, cellFormula: true, dense: true });
  // Las filas vacías llegan como huecos.
  const grid = (name: string) => Array.from((book.Sheets[name]?.["!data"] ?? []) as ((CellObject | undefined)[] | undefined)[], (row) => Array.from(row ?? []));
  const rows = (name: string): Row[] => {
    const [header = [], ...body] = grid(name);
    return body.map((row) => Object.fromEntries(header.map((title, i) => [String(title?.v), row[i]])));
  };
  return {
    names: book.SheetNames,
    grid,
    rows,
    /** Solo los valores: [["Fecha", "Importe"], …] */
    values: (name: string, ...titles: string[]) => rows(name).map((row) => titles.map((title) => row[title]?.v ?? null)),
    cells: () => book.SheetNames.flatMap((name) => grid(name).flat().filter((cell) => cell !== undefined)),
    xml: Object.fromEntries(Object.entries(unzipSync(bytes)).map(([path, file]) => [path, strFromU8(file)])),
  };
}

const shown = (cell: CellObject | undefined) => (cell ? SSF.format(cell.z ?? "General", cell.v) : "");
const full = async (userId: string, period: { from: string; to: string } | null = null, lang: Lang = "es") => open(await buildFullWorkbook(userId, period, { i18n: i18nFor(lang), now: NOW }));
const onlyMovements = async (userId: string, query: Record<string, string>) =>
  open(await buildMovementsWorkbook(userId, readMovementsParams((name) => query[name], TODAY, "es"), { i18n: i18nFor("es"), now: NOW }));

let count = 0;
const tx = (userId: string, over: Partial<Transaction>): Transaction => ({
  id: `t${++count}`,
  userId,
  kind: "expense",
  amountCents: 1000,
  currency: "EUR",
  date: "2026-05-10",
  categoryId: "supermercado",
  merchant: null,
  note: null,
  paymentMethod: null,
  taxCents: null,
  receiptId: null,
  ...at,
  createdAt: at.createdAt + count,
  ...over,
});

const op = (userId: string, assetId: string, over: Partial<InvestmentOp>): InvestmentOp => ({
  id: `o${++count}`,
  userId,
  assetId,
  side: "buy",
  date: "2026-02-01",
  amountCents: 100_00,
  currency: "EUR",
  units: 1,
  unitPrice: 100,
  fxRate: 1,
  feeCents: 0,
  baseCurrency: "EUR",
  baseAmountCents: 100_00,
  note: null,
  createdAt: Date.UTC(2026, 1, 1, 12) + count,
  ...over,
});

const property = (userId: string, over: Partial<Property>): Property => ({
  id: "p1",
  userId,
  name: "Piso",
  kind: "rental",
  region: null,
  currency: "EUR",
  purchaseCents: 100_000_00,
  purchaseCostsCents: 10_000_00,
  purchaseDate: "2020-01-15",
  ownershipPercent: 50,
  autoValue: false,
  valuations: [{ date: "2025-06-01", cents: 140_000_00 }],
  debt: { type: "loan", shared: true, pendingCents: 60_000_00, asOf: TODAY, monthlyCents: null, annualRate: null, endDate: null },
  rental: { monthlyRentCents: 700_00, communityMonthlyCents: 50_00, ibiYearlyCents: 300_00, insuranceYearlyCents: 200_00, repairsYearlyCents: 100_00 },
  ...at,
  ...over,
});

beforeAll(async () => {
  await setupTestDb();
});

describe("movimientos", () => {
  let ana: string;
  let banco: string;
  beforeAll(async () => {
    ana = await createTestUser();
    banco = (await saveAccount(ana, null, { name: "Banco", kind: "bank", currency: "EUR", balanceCents: 0, color: COLOR })).id;
    await tables.tags.put(ana, { id: "viaje", userId: ana, name: "Viaje", color: COLOR, ...at });
    await tables.categories.put(ana, { id: "propia", userId: ana, kind: "expense", name: "=Gimnasio", icon: "dumbbell", color: COLOR, createdAt: 1 });
    await tables.transactions.putMany(ana, [
      tx(ana, { id: "a", amountCents: 1234_56, date: "2026-05-10", time: "09:05", merchant: "=CMD()", note: "@todos", accountId: banco, tagIds: ["viaje"], taxCents: 200_00, paymentMethod: "bizum" }),
      tx(ana, { id: "b", kind: "income", amountCents: 2000_00, date: "2025-12-31", categoryId: "nomina", merchant: "Empresa" }),
      tx(ana, { id: "c", amountCents: 1500, currency: "JPY", date: "2026-01-01", categoryId: "propia", merchant: "-Oferta" }),
    ]);
  });

  it("fechas, importes y nombres salen con su tipo", async () => {
    const book = await full(ana);
    expect(book.names.slice(0, 3)).toEqual(["Resumen", "Movimientos", "Cuentas"]);
    const [a, c, b] = book.rows("Movimientos");
    expect(a.Fecha).toMatchObject({ t: "n", z: "dd/mm/yyyy" });
    expect([a, c, b].map((row) => shown(row.Fecha))).toEqual(["10/05/2026", "01/01/2026", "31/12/2025"]);
    expect(a.Importe).toMatchObject({ t: "n", v: -1234.56, z: "#,##0.00" });
    expect(b.Importe).toMatchObject({ t: "n", v: 2000 });
    expect(c.Importe).toMatchObject({ t: "n", v: -1500, z: "#,##0" });
    expect(shown(a.Hora)).toBe("09:05");
    expect(book.values("Movimientos", "Tipo", "Moneda", "Categoría", "Comercio", "Nota", "Método de pago", "IVA", "Cuenta", "Etiquetas")).toEqual([
      ["Gasto", "EUR", "Supermercado", "=CMD()", "@todos", "Bizum", 200, "Banco", "Viaje"],
      ["Gasto", "JPY", "=Gimnasio", "-Oferta", null, null, null, null, null],
      ["Ingreso", "EUR", "Nómina", "Empresa", null, null, null, null, null],
    ]);
  });

  it("ningún texto se convierte en fórmula", async () => {
    const book = await full(ana);
    expect(book.cells().filter((cell) => cell.f !== undefined)).toEqual([]);
    for (const [path, xml] of Object.entries(book.xml)) if (path.startsWith("xl/worksheets/")) expect(xml).not.toMatch(/<f[ >]/);
    const risky = book.cells().filter((cell) => /^[=+\-@]/.test(String(cell.v)) && typeof cell.v === "string");
    expect(risky.length).toBeGreaterThan(0);
    expect(risky.every((cell) => cell.t === "s" && cell.z === "@")).toBe(true);
  });

  it("la cabecera va fija, en negrita y con filtro", async () => {
    const { xml } = await full(ana);
    const sheet = xml["xl/worksheets/sheet2.xml"];
    expect(sheet).toContain('<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>');
    expect(sheet).toMatch(/<autoFilter ref="A1:L4"/);
    const style = Number(/<c r="A1" s="(\d+)"/.exec(sheet)?.[1]);
    const formats = [...(/<cellXfs[^>]*>([\s\S]*?)<\/cellXfs>/.exec(xml["xl/styles.xml"])?.[1] ?? "").matchAll(/<xf /g)];
    expect(formats).toHaveLength(style + 1);
    expect(xml["xl/styles.xml"]).toContain("<b/>");
    // El resumen no es una tabla.
    expect(xml["xl/worksheets/sheet1.xml"]).not.toMatch(/<pane|<autoFilter/);
  });

  it("el resumen dice qué cubre, cuándo se hizo y lo mismo que suma la app", async () => {
    const book = await full(ana);
    const lines = book.grid("Resumen").map((row) => row.map(shown));
    expect(lines).toContainEqual(["Periodo", "Todo el historial"]);
    // 23:30 UTC del 31 ya es día 1 en España.
    expect(lines).toContainEqual(["Generado", "01/01/2027 00:30"]);
    const row = (label: string) => book.grid("Resumen").find((cells) => cells[0]?.v === label)?.map((cell) => cell?.v);
    expect(row("EUR")).toEqual(["EUR", 2000, 1234.56, 765.44, "EUR", 2]);
    expect(row("JPY")).toEqual(["JPY", 0, 1500, -1500, "JPY", 1]);
    const app = await getCashflowSummary(ana, { from: "1970-01-01", to: "2999-12-31" }, "EUR");
    expect(app.approximate).toBe(true);
    expect(row("Todo junto, aproximado")).toEqual(["Todo junto, aproximado", app.incomeCents / 100, app.expenseCents / 100, app.netCents / 100, "EUR", app.count]);
    expect(row("Movimientos")).toBeDefined();
    expect(lines).toContainEqual(["Movimientos", "3", "Todo"]);
  });

  it("un año solo trae sus movimientos y lo que no tiene fecha sigue entero", async () => {
    const book = await full(ana, { from: "2025-01-01", to: "2025-12-31" });
    expect(book.values("Movimientos", "Comercio")).toEqual([["Empresa"]]);
    expect(book.values("Cuentas", "Cuenta", "Saldo hoy")).toEqual([["Banco", -1234.56]]);
    const lines = book.grid("Resumen").map((row) => row.map(shown));
    expect(lines).toContainEqual(["Periodo", "Año 2025"]);
    expect(lines).toContainEqual(["Desde", "01/01/2025"]);
    expect(lines).toContainEqual(["Movimientos", "1", "Lo del periodo"]);
    expect(lines).toContainEqual(["Cuentas", "1", "Todo"]);
    // Los dos días de los extremos entran.
    expect((await full(ana, { from: "2025-12-31", to: "2026-01-01" })).values("Movimientos", "Comercio")).toEqual([["-Oferta"], ["Empresa"]]);
    // Y sin nada en el periodo, la hoja no sale.
    expect((await full(ana, { from: "2001-01-01", to: "2001-12-31" })).names).not.toContain("Movimientos");
  });

  it("en inglés, todo en inglés", async () => {
    const book = await full(ana, null, "en");
    expect(book.names.slice(0, 3)).toEqual(["Summary", "Transactions", "Accounts"]);
    expect(book.values("Transactions", "Type", "Category", "Payment method")[0]).toEqual(["Expense", "Groceries", "Bizum"]);
  });

  it("desde Movimientos salen los que cumplen los filtros, y se dice cuáles son", async () => {
    const book = await onlyMovements(ana, { periodo: "todo", tipo: "gastos", cuenta: banco, etiqueta: "viaje", q: "cmd" });
    expect(book.names).toEqual(["Resumen", "Movimientos"]);
    expect(book.values("Movimientos", "Comercio")).toEqual([["=CMD()"]]);
    const lines = book.grid("Resumen").map((row) => row.map(shown));
    for (const line of [["Tipo", "Solo gastos"], ["Cuenta", "Banco"], ["Etiqueta", "Viaje"], ["Buscando", "cmd"]]) expect(lines).toContainEqual(line);

    expect((await onlyMovements(ana, { mes: "2025-12" })).values("Movimientos", "Comercio")).toEqual([["Empresa"]]);
    expect((await onlyMovements(ana, { periodo: "todo", cuenta: "ninguna" })).rows("Movimientos")).toHaveLength(2);
    expect((await onlyMovements(ana, { periodo: "todo", categoria: "propia" })).rows("Movimientos")).toHaveLength(1);
    // Una cuenta que no es suya no filtra por ella, como en la pantalla.
    expect((await onlyMovements(ana, { periodo: "todo", cuenta: "de-otra-persona" })).rows("Movimientos")).toHaveLength(3);
    expect((await onlyMovements(ana, { mes: "2001-01" })).names).toEqual(["Resumen"]);
  });

  it.each(["es", "en"] as const)("la hoja se puede volver a importar sin perder nada (%s)", async (lang) => {
    const bytes = await buildFullWorkbook(ana, null, { i18n: i18nFor(lang) });
    const sheet = readSheets(bytes, "zip")[1];
    const table = readRecords(sheet.records, { sheet: sheet.name });
    if (!table) throw new Error("No se ha reconocido la hoja.");
    const custom = await tables.categories.all(ana);
    const { rows, issues } = buildRows(table.table, table.format, { currency: "EUR", categories: mergeCategories(custom), tags: await tables.tags.all(ana) });
    expect(issues).toEqual([]);
    const original = (await tables.transactions.all(ana)).sort((a, b) => b.date.localeCompare(a.date));
    expect(rows.map(({ kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, account, tagIds }) => ({ kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, account, tagIds }))).toEqual(
      original.map(({ kind, amountCents, currency, date, time = null, categoryId, merchant, note, paymentMethod, taxCents, accountId, tagIds = [] }) => ({ kind, amountCents, currency, date, time, categoryId, merchant, note, paymentMethod, taxCents, account: accountId ? "Banco" : "", tagIds })),
    );
  });
});

describe("el resto de hojas", () => {
  let ana: string;
  beforeAll(async () => {
    ana = await createTestUser();
    const banco = (await saveAccount(ana, null, { name: "Banco", kind: "bank", currency: "EUR", balanceCents: 1000_00, color: COLOR })).id;
    const hucha = (await saveAccount(ana, null, { name: "Hucha", kind: "savings", currency: "EUR", balanceCents: 0, color: COLOR })).id;
    await createTransfer(ana, { fromAccountId: banco, toAccountId: hucha, amountCents: 250_00, date: TODAY, note: "Ahorro" });
    await tables.recurring.putMany(ana, [
      { id: "r1", userId: ana, name: "Alquiler", kind: "rent", monthlyCents: 800_00, currency: "EUR", chargeDay: 1, startDate: "2026-01-01", endDate: null, pendingCents: null, annualRate: null, categoryId: "vivienda", accountId: banco, note: null, lastPaidMonth: null, mode: "auto", ...at },
      { id: "r2", userId: ana, name: "Préstamo", kind: "loan", monthlyCents: 100_00, currency: "EUR", chargeDay: 5, startDate: "2026-01-05", endDate: null, pendingCents: 3000_00, annualRate: 0.0725, categoryId: "otros-gastos", note: null, lastPaidMonth: null, pausedOn: "2026-03-01", ...at },
    ]);
    await tables.goals.put(ana, {
      id: "g1", userId: ana, name: "Viaje", icon: "plane", color: COLOR, targetCents: 400_00, currency: "EUR", deadline: "2027-06-01", accountId: null, archived: null, celebratedAt: null, ...at,
      contributions: [{ id: "c1", amountCents: 150_00, date: "2026-03-01", note: null, createdAt: 1 }, { id: "c2", amountCents: -50_00, date: "2025-03-01", note: "Imprevisto", createdAt: 2 }],
    });
    await tables.properties.put(ana, property(ana, {}));
    await tables.assets.putMany(ana, [
      { id: "btc", userId: ana, kind: "crypto", provider: "coingecko", providerId: "bitcoin", symbol: "BTC", name: "Bitcoin", quoteCurrency: "EUR", manualPrice: null, logoUrl: null, createdAt: 1 },
      { id: "acme", userId: ana, kind: "stock", provider: "yahoo", providerId: "ACME", symbol: "ACME", name: "Acme", quoteCurrency: "USD", manualPrice: null, logoUrl: null, createdAt: 2 },
    ]);
    await tables.investmentOps.putMany(ana, [
      op(ana, "btc", { units: 0.00000001, unitPrice: 60_000.123, amountCents: 1, baseAmountCents: 1 }),
      op(ana, "acme", { units: 10, unitPrice: 20, amountCents: 200_00, currency: "USD", baseCurrency: "USD", baseAmountCents: 200_00 }),
      op(ana, "acme", { side: "sell", date: "2026-07-01", units: 5, unitPrice: 15, amountCents: 75_00, currency: "USD", baseCurrency: "USD", baseAmountCents: 75_00, createdAt: Date.UTC(2026, 6, 1, 12) }),
    ]);
    await tables.dividends.put(ana, { id: "d1", userId: ana, assetId: "acme", type: "dividend", date: "2026-08-01", grossCents: 10_00, originTaxCents: 1_50, spainTaxCents: 1_61, currency: "USD", baseCurrency: "EUR", baseRate: 0.5, accountId: banco, transactionId: null, receivedCents: 3_44, note: null, ...at });
    await tables.wallets.putMany(ana, [
      { id: "w1", userId: ana, chain: "ethereum", address: "0x000000000000000000000000000000000000dEaD", label: "Principal", source: "metamask", lastSyncedAt: null, lastError: null, createdAt: 1 },
      { id: "w2", userId: ana, chain: "bitcoin", address: "bc1qexample", label: "Vacía", source: "manual", lastSyncedAt: null, lastError: null, createdAt: 2 },
    ]);
    await tables.walletBalances.put(ana, { id: "wb1", userId: ana, walletId: "w1", symbol: "ETH", name: "Ether", amount: 1.234567890123, contract: null, updatedAt: 1 } as never);
    await tables.splits.put(ana, {
      id: "s1", userId: ana, title: "Cena", totalCents: 90_00, currency: "EUR", date: "2026-04-01", mode: "equal", note: null, ...at,
      participants: [
        { id: "me", name: "Ana", shareCents: 30_00, paid: true, paidAt: null, isMe: true },
        { id: "p2", name: "Luis", shareCents: 30_00, paid: true, paidAt: Date.UTC(2026, 3, 2, 10), isMe: false },
        { id: "p3", name: "Eva", shareCents: 30_00, paid: false, paidAt: null, isMe: false },
      ],
      link: { tokenHash: "SECRETO-reparto", payerName: "Ana", note: "Mi IBAN", createdAt: 1, expiresAt: 2 },
    });
    await tables.budgets.put(ana, { id: "b1", userId: ana, categoryId: "supermercado", monthlyLimitCents: 300_00, currency: "EUR", ...at } as never);
    await tables.rules.put(ana, {
      id: "ru1", userId: ana, name: "", enabled: false, position: 0, match: "all", ...at,
      conditions: [{ field: "merchant", operator: "contains", value: "mercado" }],
      actions: { categoryId: "supermercado", categoryKind: "expense", tagIds: [], merchant: null },
    });
    await tables.priceAlerts.put(ana, { id: "pa1", userId: ana, provider: "coingecko", providerId: "bitcoin", kind: "crypto", symbol: "BTC", name: "Bitcoin", logoUrl: null, direction: "above", price: 100_000, currency: "EUR", triggeredAt: null, triggeredPrice: null, ...at });
    await tables.cards.put(ana, { id: "k1", userId: ana, game: "pokemon", externalId: "x-1", name: "Carta de prueba", setName: "Base", number: "1/100", rarity: null, imageBase: null, quantity: 2, finish: "holo", purchaseCents: 12_50, ...at });
    // Lo que nunca debe salir.
    await tables.accountInvites.put(ana, { id: banco, userId: ana, accountId: banco, tokenHash: "SECRETO-cuenta", ownerName: "Ana", createdAt: 1, expiresAt: 2 });
    await tables.captureDevices.put(ana, { id: "cd1", userId: ana, name: "Móvil", platform: "android", tokenHash: "SECRETO-movil", timeZone: "Europe/Madrid", createdAt: 1, lastUsedAt: null });
    await tables.connections.put(ana, { id: "co1", userId: ana, provider: "bitvavo", secret: "SECRETO-broker", lastReadAt: null, lastTryAt: null, problem: null, busyUntil: null, skipped: 0, ...at });
    await tables.pushDevices.put(ana, { id: "pd1", userId: ana, endpoint: "https://push.example.test/SECRETO-aviso", p256dh: "SECRETO-p256dh", auth: "SECRETO-auth" } as never);
  });

  it("cada cosa en su hoja, en orden y solo las que tienen datos", async () => {
    expect((await full(ana)).names).toEqual([
      "Resumen", "Cuentas", "Traspasos", "Recurrentes", "Objetivos", "Aportaciones", "Inmuebles y deudas", "Valor de los inmuebles", "Activos", "Operaciones", "Dividendos",
      "Alertas de precio", "Carteras", "Gastos divididos", "Partes de cada persona", "Presupuestos", "Reglas", "Colección",
    ]);
    expect((await full(await createTestUser())).names).toEqual(["Resumen"]);
  });

  it("las cuentas cuadran con su pantalla", async () => {
    const book = await full(ana);
    const { accounts } = await getAccountsOverview(ana, "EUR");
    expect(book.values("Cuentas", "Cuenta", "Tipo", "Saldo hoy", "Moneda", "Principal")).toEqual([["Banco", "Banco", 750, "EUR", "Sí"], ["Hucha", "Ahorro", 250, "EUR", null]]);
    expect(book.values("Cuentas", "Saldo hoy").flat()).toEqual(accounts.map((a) => a.balanceCents / 100));
    expect(book.values("Traspasos", "Desde", "A", "Sale", "Llega", "Nota")).toEqual([["Banco", "Hucha", 250, 250, "Ahorro"]]);
  });

  it("recurrentes, objetivos e inmuebles", async () => {
    const book = await full(ana);
    expect(book.values("Recurrentes", "Nombre", "Importe", "Queda por pagar", "Interés anual", "Estado", "Cuenta", "Se apunta solo")).toEqual([
      ["Alquiler", -800, null, null, "Activo", "Banco", "Sí"],
      ["Préstamo", -100, 3000, 0.0725, "En pausa", null, "No"],
    ]);
    expect(shown(book.rows("Recurrentes")[1]["Interés anual"])).toBe("7.25%");
    expect(book.values("Objetivos", "Objetivo", "Quieres juntar", "Ahorrado hoy", "Falta", "Conseguido", "Estado")).toEqual([["Viaje", 400, 100, 300, 0.25, "En marcha"]]);
    expect(book.values("Aportaciones", "Importe", "Nota")).toEqual([[150, null], [-50, "Imprevisto"]]);
    expect(book.values("Inmuebles y deudas", "Valor hoy", "Tu parte del valor", "Deuda pendiente", "Tu parte de la deuda", "Tuyo ya", "Alquiler al mes")).toEqual([[140_000, 70_000, 60_000, 30_000, 40_000, 700]]);
    expect(book.values("Valor de los inmuebles", "Valor", "Tu parte")).toEqual([[100_000, 50_000], [140_000, 70_000]]);
    // El periodo también recorta las aportaciones, no el objetivo.
    const year = await full(ana, { from: "2025-01-01", to: "2025-12-31" });
    expect(year.values("Aportaciones", "Importe")).toEqual([[-50]]);
    expect(year.values("Objetivos", "Ahorrado hoy")).toEqual([[100]]);
    expect(year.names).not.toContain("Traspasos");
  });

  it("las inversiones cuadran con la cartera y no pierden decimales", async () => {
    const book = await full(ana);
    const { positions } = await getPortfolio(ana, "EUR");
    const inApp = (id: string) => positions.find((p) => p.assetId === id)!;
    const [btc, acme] = book.rows("Activos");
    expect(btc.Unidades).toMatchObject({ t: "n", v: 0.00000001 });
    expect(shown(btc.Unidades)).toBe("0.00000001");
    // 10 acciones antes de un split de 2 a 1 son 20; vendidas 5, quedan 15.
    expect(acme.Unidades?.v).toBe(15);
    expect([acme.Invertido?.v, acme["Ganado en ventas"]?.v]).toEqual([inApp("acme").investedCents / 100, inApp("acme").realizedCents / 100]);
    expect(acme["Precio medio"]?.v).toBe(inApp("acme").avgPrice);
    expect(book.values("Operaciones", "Símbolo", "Operación", "Unidades", "Precio", "Importe", "Moneda")).toEqual([
      ["ACME", "Venta", 5, 15, 75, "USD"],
      ["ACME", "Compra", 20, 10, 200, "USD"],
      ["BTC", "Compra", 0.00000001, 60_000.123, 0.01, "EUR"],
    ]);
    expect(book.values("Dividendos", "Activo", "Bruto", "Neto", "Moneda", "Cuenta", "Llegó a la cuenta", "Moneda de la cuenta")).toEqual([["Acme", 10, 6.89, "USD", "Banco", 3.44, "EUR"]]);
    expect(book.values("Carteras", "Cartera", "Red", "Moneda", "Cantidad")).toEqual([["Principal", "Ethereum", "ETH", 1.234567890123], ["Vacía", "Bitcoin", null, null]]);
  });

  it("sin mercado sale lo guardado, y lo que no se puede convertir se queda vacío y se avisa", async () => {
    market.down = true;
    const book = await full(ana);
    market.down = false;
    expect(book.values("Activos", "Símbolo", "Unidades", "Invertido")).toEqual([["BTC", 0.00000001, 0.01], ["ACME", 5, null]]);
    expect(book.grid("Resumen").flat().map((cell) => cell?.v)).toContain("Falta lo invertido en algún activo: no hemos podido pasarlo a EUR.");
  });

  it("gastos divididos, reglas, presupuestos, alertas y colección", async () => {
    const book = await full(ana);
    expect(book.values("Gastos divididos", "Gasto", "Total", "Tu parte", "Te han pagado", "Te deben")).toEqual([["Cena", 90, 30, 30, 30]]);
    expect(book.values("Partes de cada persona", "Persona", "Su parte", "Pagado")).toEqual([["Tú", 30, "Sí"], ["Luis", 30, "Sí"], ["Eva", 30, "No"]]);
    expect(book.values("Presupuestos", "Categoría", "Límite al mes")).toEqual([["Supermercado", 300]]);
    expect(book.values("Reglas", "Orden", "Encendida")).toEqual([[1, "No"]]);
    expect(String(book.rows("Reglas")[0]["Cuándo"]?.v)).toContain("mercado");
    expect(String(book.rows("Reglas")[0]["Qué pone"]?.v)).toContain("Supermercado");
    expect(book.values("Alertas de precio", "Símbolo", "Avisar si", "Precio")).toEqual([["BTC", "Sube de", 100_000]]);
    expect(book.values("Colección", "Carta", "Cantidad", "Pagado por unidad", "Moneda")).toEqual([["Carta de prueba", 2, 12.5, "EUR"]]);
  });

  it("no lleva claves, códigos ni identificadores", async () => {
    const all = Object.values((await full(ana)).xml).join("\n");
    expect(all).not.toMatch(/SECRETO|Mi IBAN/);
    expect(all).not.toContain(ana);
  });

  it("con otra moneda base, lo invertido va en ella", async () => {
    const eva = await createTestUser();
    await updateUserSettings(eva, { baseCurrency: "EUR" });
    await tables.assets.put(eva, { id: "x", userId: eva, kind: "stock", provider: "yahoo", providerId: "X", symbol: "X", name: "X", quoteCurrency: "USD", manualPrice: null, logoUrl: null, createdAt: 1 });
    await tables.investmentOps.put(eva, op(eva, "x", { amountCents: 100_00, currency: "USD", baseCurrency: null, baseAmountCents: null }));
    expect((await full(eva)).values("Activos", "Invertido", "Moneda")).toEqual([[50, "EUR"]]);
  });
});

describe("cuentas compartidas", () => {
  it("cada persona saca lo suyo y, de lo ajeno, solo lo que ya ve en Cuentas", async () => {
    const [ana, luis] = [await createTestUser({ name: "Ana" }), await createTestUser({ name: "Luis" })];
    const casa = await saveAccount(ana, null, { name: "Casa", kind: "bank", currency: "EUR", balanceCents: 1000_00, color: COLOR });
    await saveAccount(ana, null, { name: "Secreta", kind: "bank", currency: "EUR", balanceCents: 7777_00, color: COLOR });
    const { token } = await createInvite(ana, "Ana", casa.id, { permission: "add", shareBps: 4_000 });
    const shareId = await acceptInvite(luis, token, "Luis");
    await createSharedTransaction(luis, shareId, { kind: "expense", amountCents: 100_00, currency: "EUR", date: TODAY, categoryId: "supermercado", merchant: "Tienda de Luis" });
    await tables.transactions.put(ana, tx(ana, { merchant: "Cosa de Ana", accountId: casa.id, date: TODAY, amountCents: 50_00 }));
    await tables.accountSplits.put(ana, {
      id: casa.id, userId: ana, since: "2026-01-01", periods: [], ...at,
      settlements: [{ id: "x", fromId: shareId, toId: null, amountCents: 20_00, date: "2026-02-02", since: "2026-01-01", createdBy: null, createdAt: 1 }],
    });

    const hers = await full(ana);
    expect(hers.values("Movimientos", "Comercio", "Apuntado por").sort()).toEqual([["Cosa de Ana", null], ["Tienda de Luis", "Luis"]]);
    expect(hers.values("Cuentas", "Cuenta", "Saldo hoy", "Tu parte", "Tu porcentaje", "Titular")[0]).toEqual(["Casa", 850, 510, 0.6, "Tú"]);
    expect(String(hers.rows("Cuentas")[0]["Compartida con"]?.v)).toContain("Luis");
    expect(hers.values("Pagos entre personas", "Cuenta", "Paga", "Recibe", "Importe")).toEqual([["Casa", "Luis", "Tú", 20]]);

    const his = await full(luis);
    expect(his.names).toEqual(["Resumen", "Cuentas"]);
    expect(his.values("Cuentas", "Cuenta", "Saldo hoy", "Tu parte", "Tu porcentaje", "Titular", "Saldo inicial")).toEqual([["Casa", 850, 340, 0.4, "Ana", null]]);
    for (const [book, others] of [[hers, [luis]], [his, [ana, "Secreta", "Cosa de Ana"]]] as const) {
      const all = Object.values(book.xml).join("\n");
      for (const text of others) expect(all).not.toContain(text);
    }
  });
});
