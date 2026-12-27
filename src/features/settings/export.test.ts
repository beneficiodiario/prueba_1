import { beforeAll, describe, expect, it } from "vitest";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { emptyState } from "@/features/connections/plan";
import { DAILY_KEY, LAST_BROKER_IMPORT_KEY, userKey } from "@/lib/db";
import type { BrokerImport, DailyState, Property, Transaction } from "@/lib/db/schema";
import { updateUserSettings } from "@/server/settings";
import { createTransaction } from "@/server/transactions";
import { site } from "@/lib/site";
import {
  buildExportJson,
  buildTransactionsCsv,
  CSV_BOM,
  CSV_HEADERS,
  csvCell,
  decimalComma,
  exportFilename,
  iso,
  neutralizeFormula,
} from "./export";
import { collectUserData } from "./export-data";
import { parseUserAgent } from "./user-agent";

function tx(partial: Partial<Transaction>): Transaction {
  const now = Date.parse("2026-11-30T10:00:00Z");
  return {
    id: "t1",
    userId: "u1",
    kind: "expense",
    amountCents: 4590,
    currency: "EUR",
    date: "2026-11-30",
    categoryId: "supermercado",
    merchant: null,
    note: null,
    paymentMethod: null,
    taxCents: null,
    receiptId: null,
    createdAt: now,
    updatedAt: now,
    ...partial,
  };
}

/** Divide el CSV en filas y celdas (entiende comillas). */
function parseCsv(csv: string): string[][] {
  const text = csv.startsWith(CSV_BOM) ? csv.slice(1) : csv;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ";") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i += 1;
    } else cell += ch;
  }
  return rows;
}

describe("CSV: escapado y fórmulas", () => {
  it("neutraliza celdas que empiezan por = + - @ tab o CR", () => {
    expect(neutralizeFormula("=HYPERLINK(\"http://x\")")).toBe("'=HYPERLINK(\"http://x\")");
    expect(neutralizeFormula("+34 600")).toBe("'+34 600");
    expect(neutralizeFormula("-1+1")).toBe("'-1+1");
    expect(neutralizeFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizeFormula("\tcmd")).toBe("'\tcmd");
    expect(neutralizeFormula("\rcmd")).toBe("'\rcmd");
    expect(neutralizeFormula("Mercadona")).toBe("Mercadona");
    expect(neutralizeFormula("a=b")).toBe("a=b");
  });

  it("entrecomilla separadores, comillas y saltos de línea", () => {
    expect(csvCell("Bar; Pepe")).toBe('"Bar; Pepe"');
    expect(csvCell('Dijo "hola"')).toBe('"Dijo ""hola"""');
    expect(csvCell("línea 1\nlínea 2")).toBe('"línea 1\nlínea 2"');
    expect(csvCell("=1;2")).toBe("\"'=1;2\"");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
    expect(csvCell("Café, té")).toBe("Café, té");
  });

  it("usa coma decimal sin separador de miles y respeta monedas sin decimales", () => {
    expect(decimalComma(4590, "EUR")).toBe("45,90");
    expect(decimalComma(5, "EUR")).toBe("0,05");
    expect(decimalComma(123456789, "EUR")).toBe("1234567,89");
    expect(decimalComma(-250, "USD")).toBe("-2,50");
    expect(decimalComma(1500, "JPY")).toBe("1500");
  });

  it("construye el CSV completo con BOM, cabecera, ; y CRLF", () => {
    const csv = buildTransactionsCsv(
      [
        tx({ merchant: "=cmd|' /C calc'!A0", note: 'Compra "semanal"; frutas', paymentMethod: "card", taxCents: 417, accountId: "acc-1", time: "09:05", tagIds: ["e2", "e1", "borrada"] }),
        tx({ id: "t2", kind: "income", amountCents: 200000, categoryId: "nomina", merchant: "@Empresa", date: "2026-11-28" }),
        tx({ id: "t3", categoryId: "cat-propia", merchant: "-10", paymentMethod: "bizum" }),
        tx({ id: "t4", categoryId: "ya-no-existe", note: "+ multilínea\r\nsegunda" }),
      ],
      [
        {
          id: "cat-propia",
          userId: "u1",
          kind: "expense",
          name: "Gimnasio",
          icon: "dumbbell",
          color: "#fff",
          createdAt: Date.now(),
        },
      ],
      [{ id: "acc-1", name: "Nómina" }],
      "es",
      [
        { id: "e1", name: "Casa" },
        { id: "e2", name: "Viaje" },
      ],
    );
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("fecha;tipo;importe;moneda;categoría;comercio;nota;método de pago;IVA;cuenta;hora;etiquetas");

    const rows = parseCsv(csv);
    expect(rows[0]).toEqual([...CSV_HEADERS]);
    expect(rows[1]).toEqual([
      "2026-11-30",
      "Gasto",
      "45,90",
      "EUR",
      "Supermercado",
      "'=cmd|' /C calc'!A0",
      'Compra "semanal"; frutas',
      "Tarjeta",
      "4,17",
      "Nómina",
      "09:05",
      "Casa, Viaje",
    ]);
    expect(rows[2]).toEqual(["2026-11-28", "Ingreso", "2000,00", "EUR", "Nómina", "'@Empresa", "", "", "", "", "", ""]);
    expect(rows[3][4]).toBe("Gimnasio");
    expect(rows[3][5]).toBe("'-10");
    expect(rows[3][7]).toBe("Bizum");
    expect(rows[4][4]).toBe("Otros gastos");
    expect(rows[4][6]).toBe("'+ multilínea\r\nsegunda");
    // Ninguna celda deja una fórmula activa.
    for (const row of rows.slice(1)) {
      for (const cell of row) expect(/^[=+@\t\r]/.test(cell) || /^-[^0-9]/.test(cell)).toBe(false);
    }
  });

  it("en inglés usa coma, punto decimal y textos en inglés", () => {
    const csv = buildTransactionsCsv([tx({ merchant: "Bar, Pepe", paymentMethod: "card", taxCents: 417 })], [], [], "en");
    const [header, row] = csv.slice(1).split("\r\n");
    expect(header).toBe("date,type,amount,currency,category,merchant,note,payment method,VAT,account,time,tags");
    expect(row).toMatch(/^2026-11-30,Expense,45\.90,EUR,Groceries,"Bar, Pepe",/);
    expect(row).toContain(",Card,4.17,");
  });

  it("genera el nombre de fichero a partir del nombre de la app", () => {
    expect(exportFilename(site.name, "datos", "2026-12-02", "json")).toBe("velora-datos-2026-12-02.json");
    expect(exportFilename("Mi Aplicación", "movimientos", "2026-01-05", "csv")).toBe("mi-aplicacion-movimientos-2026-01-05.csv");
  });
});

describe("iso", () => {
  it("convierte milisegundos, Date y texto a ISO; nulos e inválidos a null", () => {
    expect(iso(Date.UTC(2026, 11, 2, 9))).toBe("2026-12-02T09:00:00.000Z");
    expect(iso(new Date("2026-12-02T09:00:00Z"))).toBe("2026-12-02T09:00:00.000Z");
    expect(iso("2026-12-02T09:00:00.000Z")).toBe("2026-12-02T09:00:00.000Z");
    expect(iso(null)).toBeNull();
    expect(iso(undefined)).toBeNull();
    expect(iso("no es una fecha")).toBeNull();
    expect(iso(Number.NaN)).toBeNull();
  });
});

describe("parseUserAgent", () => {
  it("describe navegador y sistema", () => {
    expect(
      parseUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toMatchObject({ label: "Safari en iPhone", kind: "mobile" });
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36",
      ),
    ).toMatchObject({ label: "Chrome en Android", kind: "mobile" });
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0",
      ),
    ).toMatchObject({ label: "Edge en Windows", kind: "desktop" });
    expect(parseUserAgent("Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:133.0) Gecko/20100101 Firefox/133.0")).toMatchObject({
      label: "Firefox en macOS",
    });
    expect(parseUserAgent(null)).toMatchObject({ label: "Dispositivo desconocido", kind: "unknown" });
    expect(parseUserAgent("curl/8.0").label).toBe("Dispositivo desconocido");
  });
});

describe("exportación JSON (con base de datos)", () => {
  beforeAll(async () => {
    await setupTestDb();
  });

  it("incluye todas las secciones del usuario y nada de otro usuario", async () => {
    const ana = await createTestUser({ name: "Ana" });
    const luis = await createTestUser({ name: "Luis" });

    await createTransaction(ana, {
      kind: "expense",
      amountCents: 4590,
      date: "2026-11-30",
      categoryId: "supermercado",
      merchant: "Mercadona",
      taxCents: 417,
      paymentMethod: "card",
    });
    await createTransaction(luis, { kind: "expense", amountCents: 100, date: "2026-11-30", categoryId: "ocio", merchant: "SECRETO-LUIS" });
    await updateUserSettings(ana, { baseCurrency: "USD" });
    const t0 = Date.parse("2026-11-01T08:00:00Z");
    await tables.categories.put(ana, { id: "cat-ana", userId: ana, kind: "expense", name: "Gimnasio", icon: "dumbbell", color: "#0ea5e9", createdAt: t0 });
    await tables.budgets.put(ana, { id: "bud-ana", userId: ana, categoryId: "supermercado", monthlyLimitCents: 30000, currency: "EUR", createdAt: t0, updatedAt: t0 });
    const receipt = { storageKey: "", mime: "image/jpeg", sizeBytes: 10, width: null, height: null, engine: "tesseract" as const, parsed: null, status: "parsed" as const, transactionId: null, createdAt: t0 };
    await tables.receipts.put(ana, { ...receipt, id: "rec-ana", userId: ana, storageKey: `${ana}/rec-ana.jpg`, ocrText: "TOTAL 45,90" });
    await tables.receipts.put(luis, { ...receipt, id: "rec-luis", userId: luis, storageKey: `${luis}/rec-luis.jpg`, ocrText: null });
    await tables.assets.put(ana, {
      id: "asset-ana",
      userId: ana,
      kind: "crypto",
      provider: "coingecko",
      providerId: "bitcoin",
      symbol: "BTC",
      name: "Bitcoin",
      quoteCurrency: "USD",
      manualPrice: null,
      logoUrl: null,
      createdAt: t0,
    });
    await tables.investmentOps.put(ana, {
      id: "op-ana",
      userId: ana,
      assetId: "asset-ana",
      side: "buy",
      date: "2026-10-01",
      amountCents: 10000,
      currency: "EUR",
      units: 0.001,
      unitPrice: 100000,
      fxRate: 1,
      feeCents: 0,
      baseCurrency: "EUR",
      baseAmountCents: 10000,
      note: null,
      createdAt: t0,
    });
    const maturityDate = "2027-10-01";
    await tables.assets.put(ana, {
      id: "fixed-ana",
      userId: ana,
      kind: "fixed",
      provider: "manual",
      providerId: "fixed-ana",
      symbol: "",
      name: "Depósito",
      quoteCurrency: "EUR",
      manualPrice: 1,
      logoUrl: null,
      details: { kind: "fixed", type: "deposit", annualRate: 0.03, maturityDate, payout: "maturity" },
      createdAt: t0,
    });
    const interest = { type: "interest" as const, date: "2026-11-20", currency: "EUR", baseCurrency: "EUR", baseRate: 1, accountId: null, transactionId: null, receivedCents: null, createdAt: t0, updatedAt: t0 };
    await tables.dividends.put(ana, { ...interest, id: "pay-ana", userId: ana, assetId: "fixed-ana", grossCents: 1000, originTaxCents: 0, spainTaxCents: 190, note: "Cupón" });
    await tables.dividends.put(luis, { ...interest, id: "pay-luis", userId: luis, assetId: "x", grossCents: 1, originTaxCents: 0, spainTaxCents: 0, note: "SECRETO-LUIS" });
    await tables.wallets.put(ana, { id: "w-ana", userId: ana, chain: "bitcoin", address: "bc1qana", label: "Ledger", source: "ledger", lastSyncedAt: null, lastError: null, createdAt: t0 });
    await tables.walletBalances.put(ana, {
      id: "wb-ana",
      walletId: "w-ana",
      userId: ana,
      symbol: "BTC",
      name: "Bitcoin",
      amount: 0.5,
      coingeckoId: "bitcoin",
      contract: null,
      logoUrl: null,
      usdPrice: null,
      updatedAt: Date.UTC(2026, 10, 30),
    });

    const data = await collectUserData(ana);
    const json = buildExportJson(data, {
      generatedAt: new Date("2026-12-02T09:00:00Z"),
      baseUrl: "https://caudal.example/",
      appName: site.name,
    });

    expect(json.format).toBe("velora-export");
    expect(json.generatedAt).toBe("2026-12-02T09:00:00.000Z");
    expect(json.account).toMatchObject({ id: ana, name: "Ana" });
    // Las marcas de tiempo (números en la base de datos) se exportan como texto ISO.
    expect(json.account.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(json.customCategories[0].createdAt).toBe("2026-11-01T08:00:00.000Z");
    expect(json.transactions[0].createdAt).toMatch(/Z$/);
    expect(json.settings?.baseCurrency).toBe("USD");
    expect(json.transactions).toHaveLength(1);
    expect(json.transactions[0]).toMatchObject({ amountCents: 4590, amount: 45.9, tax: 4.17, merchant: "Mercadona" });
    expect(json.customCategories.map((c) => c.name)).toEqual(["Gimnasio"]);
    expect(json.budgets[0]).toMatchObject({ monthlyLimitCents: 30000, monthlyLimit: 300 });
    expect(json.receipts).toHaveLength(1);
    expect(json.receipts[0].imageUrl).toBe("https://caudal.example/api/receipts/rec-ana/image");
    expect(json.receipts[0]).not.toHaveProperty("storageKey");
    expect(json.investments.assets.map((a) => a.symbol)).toEqual(["BTC", ""]);
    expect(json.investments.assets[1].details).toMatchObject({ kind: "fixed", annualRate: 0.03, maturityDate });
    expect(json.investments.income).toEqual([expect.objectContaining({ id: "pay-ana", grossCents: 1000, spainTaxCents: 190, note: "Cupón", createdAt: "2026-11-01T08:00:00.000Z" })]);
    expect(json.investments.income[0]).not.toHaveProperty("userId");
    expect(json.investments.operations).toHaveLength(1);
    expect(json.wallets).toHaveLength(1);
    expect(json.wallets[0].balances[0]).toMatchObject({ symbol: "BTC", amount: 0.5, updatedAt: "2026-11-30T00:00:00.000Z" });

    const text = JSON.stringify(json);
    expect(text).not.toContain("SECRETO-LUIS");
    expect(text).not.toContain("rec-luis");
    expect(text).not.toContain(luis);
    // Nunca se exportan secretos de autenticación.
    expect(text).not.toMatch(/"password"|"token"|accessToken|refreshToken/);

    const csv = buildTransactionsCsv(data.transactions, data.categories);
    expect(csv).toContain("Mercadona");
    expect(csv).not.toContain("SECRETO-LUIS");
  });

  it("los asistentes conectados salen con sus permisos, sin identificadores ni nada que sirva para entrar", async () => {
    const leo = await createTestUser({ name: "Leo" });
    const at = Date.UTC(2026, 11, 1, 8);
    const grant = { id: "permiso-interno", userId: leo, name: "Claude", clientId: "programa-interno", host: "claude.ai", scopes: ["summary:read"], createdAt: at, lastUsedAt: null, expiresAt: at + 1000 };
    await tables.assistantGrants.put(leo, grant);
    await tables.assistantGrants.put("otra-persona", { ...grant, userId: "otra-persona", name: "Ajeno" });
    const json = buildExportJson(await collectUserData(leo), { generatedAt: new Date(at), baseUrl: "https://caudal.example/", appName: site.name });
    expect(json.assistants).toEqual([
      { name: "Claude", address: "claude.ai", permissions: ["summary:read"], connectedAt: "2026-12-01T08:00:00.000Z", lastUsedAt: null, expiresAt: "2026-12-01T08:00:01.000Z" },
    ]);
  });

  it("los inmuebles salen con sus valoraciones, su deuda y su alquiler, y solo los propios", async () => {
    const eva = await createTestUser({ name: "Eva" });
    const at = Date.UTC(2026, 11, 1, 8);
    const property: Property = {
      id: "piso-eva",
      userId: eva,
      name: "Piso",
      kind: "rental",
      region: "CT",
      currency: "EUR",
      purchaseCents: 150_000_00,
      purchaseCostsCents: 15_000_00,
      purchaseDate: "2019-05-01",
      ownershipPercent: 50,
      autoValue: true,
      valuations: [{ date: "2026-01-01", cents: 190_000_00 }],
      debt: { type: "recurring", recurringId: "hipoteca", shared: true },
      rental: { monthlyRentCents: 900_00, communityMonthlyCents: 0, ibiYearlyCents: 0, insuranceYearlyCents: 0, repairsYearlyCents: 0 },
      createdAt: at,
      updatedAt: at,
    };
    await tables.properties.put(eva, property);
    await tables.properties.put("otra-persona", { ...property, id: "piso-ajeno", userId: "otra-persona" });
    const { properties } = buildExportJson(await collectUserData(eva), { generatedAt: new Date(at), baseUrl: "https://caudal.example/", appName: site.name });
    expect(properties).toHaveLength(1);
    expect(properties[0]).toMatchObject({ id: "piso-eva", valuations: property.valuations, debt: property.debt, rental: property.rental, createdAt: "2026-12-01T08:00:00.000Z" });
  });

  it("las conexiones con brókers salen sin la clave", async () => {
    const eva = await createTestUser({ name: "Eva" });
    const at = Date.UTC(2026, 11, 1, 8);
    await tables.connections.put(eva, { id: "con-eva", userId: eva, provider: "bitvavo", secret: "CLAVE-CIFRADA", lastReadAt: at, lastTryAt: at, problem: null, busyUntil: null, skipped: 0, createdAt: at, updatedAt: at });
    await tables.connectionStates.put(eva, { ...emptyState("con-eva"), seen: ["bitvavo-1"], holdings: [{ assetId: "x", units: 2, cost: null, currency: "EUR" }], staged: "LECTURA-A-MEDIAS" });
    await kv.set(userKey(eva, LAST_BROKER_IMPORT_KEY), { id: "i", digest: "RESUMEN", broker: "degiro", opIds: ["a", "b"], paymentIds: [], createdAt: at } satisfies BrokerImport);
    const json = buildExportJson(await collectUserData(eva), { generatedAt: new Date(at), baseUrl: "https://caudal.example/", appName: site.name });
    expect(json.investments.connections).toEqual([
      expect.objectContaining({ provider: "bitvavo", lastReadAt: "2026-12-01T08:00:00.000Z", read: 1, holdings: [{ assetId: "x", asset: null, units: 2, unitCost: null, currency: "EUR" }] }),
    ]);
    expect(json.investments.lastBrokerImport).toEqual({ broker: "degiro", operations: 2, payments: 0, createdAt: "2026-12-01T08:00:00.000Z" });
    expect(JSON.stringify(json)).not.toMatch(/CLAVE-CIFRADA|LECTURA-A-MEDIAS|RESUMEN|secret/);
  });

  it("las metas diarias salen con su texto, en el idioma y la moneda de la persona", async () => {
    const eva = await createTestUser({ name: "Eva" });
    await updateUserSettings(eva, { baseCurrency: "EUR" });
    const source = await collectUserData(eva);
    const options = { generatedAt: new Date("2026-12-02T09:00:00Z"), baseUrl: "https://caudal.example", appName: site.name };
    expect(buildExportJson(source, options).daily).toBeNull();

    const at = Date.UTC(2026, 11, 1, 8);
    await kv.set(userKey(eva, DAILY_KEY), {
      xp: 45,
      lastDay: "2026-12-02",
      streak: 2,
      seed: 9,
      seen: [0],
      personal: [{ goal: "menos-10-antes-12", weekdays: [1, 2], from: "2026-12-01" }],
      days: [
        { date: "2026-12-01", entered: true, velora: 0, closedAt: at, veloraMet: true, personal: { goal: "menos-10-antes-12", met: false } },
        { date: "2026-12-02", entered: true, velora: null },
      ],
      createdAt: at,
      updatedAt: at,
    } satisfies DailyState);

    const { daily } = buildExportJson(await collectUserData(eva), { ...options, lang: "es" });
    expect(daily).toMatchObject({ experience: 45, level: 1, streak: 2, createdAt: "2026-12-01T08:00:00.000Z" });
    expect(daily?.personalGoals[0].text).toMatch(/^Menos de 10\s€ antes de las 12:00$/);
    expect(daily?.days[0]).toMatchObject({ veloraGoalMet: true, personalGoalMet: false, closedAt: "2026-12-01T08:00:00.000Z" });
    expect(daily?.days[0].veloraGoal).toMatch(/^No pases de 12\s€ después de las 17:00 y no hagas más de una compra$/);
    expect(daily?.days[1]).toMatchObject({ veloraGoal: null, veloraGoalMet: null, closedAt: null });
    expect(buildExportJson(await collectUserData(eva), { ...options, lang: "en" }).daily?.pastVeloraGoals[0]).toContain(" and make no more than one purchase");
  });
});
