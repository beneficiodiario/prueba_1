import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { addDays, todayISO } from "@/lib/dates";
import type { KV } from "@/lib/kv";
import type { MarketDataRequest, Quote } from "@/server/market";
import { withLang } from "@/server/i18n";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import type { ShareSettings } from "../share";

vi.mock("@/server/market", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/market")>();
  const quote = (price: number): Quote => ({ price, currency: "EUR", change24h: null, asOf: Date.now() });
  const quotesOf = (refs: readonly { provider: string; providerId: string }[]) =>
    Object.fromEntries(refs.map((r) => [`${r.provider}:${r.providerId}`, r.providerId === "bitcoin" ? quote(50_000) : r.providerId === "ethereum" ? quote(2_000) : null]));
  return {
    ...actual,
    getQuotes: vi.fn(async (refs: Parameters<typeof quotesOf>[0]) => quotesOf(refs)),
    getFxRate: vi.fn(async (from: string, to: string) => (from === to ? 1 : null)),
    getHistoricalPrice: vi.fn(async () => null),
    getSplits: vi.fn(async () => []),
    rememberAssetSymbol: vi.fn(async () => undefined),
    getMarketData: vi.fn(async (req: MarketDataRequest) => ({
      quotes: quotesOf(req.quotes ?? []),
      fx: Object.fromEntries((req.fx ?? []).map((f) => [actual.fxKey(f.from, f.to, f.date), f.from === f.to ? 1 : null])),
      splits: {},
      series: {},
    })),
  };
});

const { addOperation } = await import("@/features/investments/service");
const { createTransfer, saveAccount } = await import("@/features/accounts/service");
const { createTransaction } = await import("@/server/transactions");
const { clearPublicCaches } = await import("./public-cache");
const { getProfileOverview, getPublicShare, updateProfile } = await import("./service");
const { clearSharedViews, getSharedNumbers, getSharedOutline, isOwnProfile } = await import("./shared-view");
const { LOOSE_ACCOUNT_ID, NOTHING_SHARED, toOverview } = await import("../share");

const session = { name: "Ana Pérez", email: "ana@example.test" };
const WALLET_ADDRESS = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const today = todayISO();

interface Owner {
  id: string;
  handle: string;
  bank: string;
  savings: string;
}

let seq = 0;

/** Persona con dos cuentas, movimientos con nota y comercio, una inversión y una wallet. Nada compartido. */
async function owner(): Promise<Owner> {
  const id = await createTestUser({ name: session.name });
  const handle = `duena-${++seq}`;
  const account = { currency: "EUR", color: CHART_COLORS[0] };
  const bank = (await saveAccount(id, null, { ...account, name: "Banco Azul", kind: "bank", balanceCents: 100_000, isDefault: true })).id;
  const savings = (await saveAccount(id, null, { ...account, name: "Hucha Secreta", kind: "savings", balanceCents: 777_777 })).id;
  await createTransaction(id, { kind: "income", amountCents: 200_000, date: today, categoryId: "nomina", merchant: "Empresa Privada", accountId: bank });
  await createTransaction(id, { kind: "expense", amountCents: 1_234, date: today, categoryId: "ocio", merchant: "Bizum de Lucía", note: "Nota íntima", accountId: bank });
  await createTransaction(id, { kind: "expense", amountCents: 9_876, date: addDays(today, 5), categoryId: "ocio", merchant: "Previsto", accountId: bank });
  await createTransaction(id, { kind: "expense", amountCents: 4_321, date: today, categoryId: "ocio", merchant: "Suelto" });
  await createTransfer(id, { fromAccountId: bank, toAccountId: savings, amountCents: 5_000, date: today, note: "Para el viaje" });
  await addOperation(id, {
    asset: { provider: "coingecko", providerId: "bitcoin", kind: "crypto", symbol: "BTC", name: "Bitcoin" },
    side: "buy",
    date: today,
    currency: "EUR",
    units: 0.5,
    unitPrice: 40_000,
    note: "Consejo de Juan",
  });
  const walletId = randomUUID();
  const now = Date.now();
  await tables.wallets.put(id, { id: walletId, userId: id, chain: "ethereum", address: WALLET_ADDRESS, label: "Ledger del cajón", source: "ledger", lastSyncedAt: now, lastError: null, createdAt: now });
  await tables.walletBalances.put(id, { id: randomUUID(), walletId, userId: id, symbol: "ETH", name: "Ether", amount: 1.23456789, coingeckoId: "ethereum", contract: null, logoUrl: null, usdPrice: null, updatedAt: now });
  await getProfileOverview(id, session);
  await updateProfile(id, session, { displayName: "Ana", handle, isPublic: true });
  return { id, handle, bank, savings };
}

const share = (o: Owner, settings: Partial<ShareSettings>) => updateProfile(o.id, session, { share: { ...NOTHING_SHARED, ...settings } });

/** Cifras de una respuesta serializada, para comprobar que no viaja ninguna. */
const SECRETS = ["Hucha Secreta", "777777", "Nota íntima", "Para el viaje", "Consejo de Juan", WALLET_ADDRESS, "Ledger del cajón", "Previsto", "9876", session.email];

beforeAll(async () => {
  await setupTestDb();
});

beforeEach(() => {
  clearPublicCaches();
  clearSharedViews();
});

describe("qué se enseña", () => {
  it("nada mientras no se elija, aunque el perfil sea público", async () => {
    const o = await owner();
    expect((await getPublicShare(o.handle))?.share).toEqual(NOTHING_SHARED);
    expect(await getSharedOutline(o.handle)).toBeNull();
    expect(await getSharedNumbers("otra", o.handle)).toBeNull();
  });

  it("sin cuenta: solo nombres, ni una cifra", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], concepts: true, investments: true, operations: true, wallets: true });
    const outline = await getSharedOutline(o.handle);
    expect(outline).toEqual({
      accounts: [{ name: "Banco Azul", kind: "bank", color: expect.any(String), categories: ["Ocio y cultura"] }],
      assets: [{ name: "Bitcoin", symbol: "BTC", kind: "crypto", logoUrl: null }],
      tokens: [{ name: "Ether", symbol: "ETH", logoUrl: null }],
    });
    const numbersInside: unknown[] = [];
    JSON.stringify(outline, (_key, value: unknown) => {
      if (typeof value === "number") numbersInside.push(value);
      return value;
    });
    expect(numbersInside).toEqual([]);
    for (const secret of [...SECRETS, "Bizum de Lucía", o.id, o.bank]) expect(JSON.stringify(outline)).not.toContain(secret);
  });

  it("con cuenta: los números de lo elegido y de nada más", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], investments: true, wallets: true });
    const viewer = await createTestUser();
    const numbers = await getSharedNumbers(viewer, o.handle);
    expect(numbers).not.toBeNull();
    const text = JSON.stringify(numbers);
    for (const secret of [...SECRETS, "Bizum de Lucía", "Empresa Privada", "Suelto", o.id, o.savings]) expect(text, secret).not.toContain(secret);

    expect(numbers?.accounts).toHaveLength(1);
    const [bank] = numbers?.accounts ?? [];
    expect(bank).toMatchObject({ name: "Banco Azul", balanceCents: 100_000 + 200_000 - 1_234 - 5_000, currency: "EUR", total: 3 });
    expect(bank.months).toHaveLength(6);
    expect(bank.months.at(-1)).toEqual({ month: today.slice(0, 7), incomeCents: 200_000, expenseCents: 1_234 });
    expect(bank.categories).toEqual([expect.objectContaining({ name: "Ocio y cultura", cents: 1_234 })]);
    expect(bank.rows.map((r) => r.title).sort()).toEqual(["Nómina", "Ocio y cultura", "Traspaso a otra cuenta"]);
    expect(bank.rows.every((r) => r.subtitle === null && r.author === null)).toBe(true);
    expect(bank.rows.map((r) => r.id)).toEqual(["0", "1", "2"]);

    expect(numbers?.investments).toMatchObject({ valueCents: 2_500_000, investedCents: 2_000_000, pnlCents: 500_000, operations: null });
    expect(numbers?.investments?.positions).toEqual([expect.objectContaining({ name: "Bitcoin", units: 0.5, valueCents: 2_500_000, weight: 1 })]);

    // La cantidad exacta permitiría buscar la dirección en la cadena.
    expect(numbers?.wallets?.tokens).toEqual([{ name: "Ether", symbol: "ETH", logoUrl: null, amount: 1.235, valueCents: 246_900, chains: ["Ethereum"] }]);
    expect(text).not.toContain("1.2345");
    expect(numbers?.totalCents).toBe((bank.balanceCents ?? 0) + 2_500_000 + 246_900);
    // El resumen de la portada del perfil no lleva los movimientos.
    expect(JSON.stringify(numbers && toOverview(numbers))).not.toContain("Traspaso");
  });

  it("el comercio y las compras, solo si se encienden; la nota, nunca", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], concepts: true, investments: true, operations: true });
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    const titles = numbers?.accounts[0]?.rows.map((r) => r.title);
    expect(titles).toContain("Bizum de Lucía");
    expect(numbers?.investments?.operations).toEqual([
      { side: "buy", date: today, asset: "Bitcoin", symbol: "BTC", units: 0.5, unitPrice: 40_000, amountCents: 2_000_000, currency: "EUR" },
    ]);
    const text = JSON.stringify(numbers);
    expect(text).not.toContain("Nota íntima");
    expect(text).not.toContain("Consejo de Juan");
  });

  it("los movimientos sin cuenta van aparte y sin saldo", async () => {
    const o = await owner();
    await share(o, { accounts: [LOOSE_ACCOUNT_ID] });
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    expect(numbers?.accounts).toEqual([expect.objectContaining({ id: LOOSE_ACCOUNT_ID, name: "Otros movimientos", balanceCents: null, total: 1 })]);
    expect(numbers?.totalCents).toBe(0);
  });

  it("en el idioma de quien mira, aunque ya se haya calculado en otro", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank] });
    expect((await getSharedOutline(o.handle))?.accounts[0]?.categories).toEqual(["Ocio y cultura"]);
    const english = await withLang("en", () => getSharedNumbers("quien-mira", o.handle));
    expect(english?.accounts[0]?.rows.map((r) => r.title)).toContain("Transfer to another account");
  });
});

describe("quién manda", () => {
  it("nadie comparte cuentas ajenas ni inventadas", async () => {
    const o = await owner();
    const other = await owner();
    const saved = await share(o, { accounts: [other.bank, "inventada", o.bank, o.bank] });
    expect(saved.share.accounts).toEqual([o.bank]);
  });

  it("apagar un dato en el mismo milisegundo en que se encendió también cuenta", async () => {
    const o = await owner();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    try {
      await share(o, { accounts: [o.bank], concepts: true });
      expect(JSON.stringify(await getSharedNumbers("quien-mira", o.handle))).toContain("Bizum de Lucía");
      await share(o, { accounts: [o.bank] });
      expect(JSON.stringify(await getSharedNumbers("quien-mira", o.handle))).not.toContain("Bizum de Lucía");
    } finally {
      vi.useRealTimers();
    }
  });

  it("al apagar un dato, hacer privado el perfil o borrar la cuenta deja de verse en el momento", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], wallets: true });
    expect((await getSharedNumbers("quien-mira", o.handle))?.wallets).not.toBeNull();
    await share(o, { accounts: [o.bank] });
    expect((await getSharedNumbers("quien-mira", o.handle))?.wallets).toBeNull();
    await updateProfile(o.id, session, { isPublic: false });
    expect(await getSharedNumbers("quien-mira", o.handle)).toBeNull();
    expect(await getSharedOutline(o.handle)).toBeNull();
    // Lo elegido se conserva para cuando vuelva a hacerlo público.
    expect((await getProfileOverview(o.id, session)).profile.share.accounts).toEqual([o.bank]);
  });

  it("sabe si el perfil es de quien lo mira", async () => {
    const o = await owner();
    expect(await isOwnProfile(o.id, o.handle)).toBe(true);
    expect(await isOwnProfile("otra", o.handle)).toBe(false);
  });

  it("sin id de quien mira no hay números", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank] });
    expect(await getSharedNumbers("", o.handle)).toBeNull();
  });
});

describe("coste", () => {
  it("muchas visitas a la vez hacen un solo cálculo, y las siguientes no tocan Redis", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], investments: true, operations: true, wallets: true });
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv as unknown as Record<string, unknown>;
    let calls = 0;
    const originals = Object.entries(target).filter(([, fn]) => typeof fn === "function");
    for (const [name, fn] of originals) target[name] = (...args: unknown[]) => (calls++, (fn as (...a: unknown[]) => unknown)(...args));
    try {
      const first = await getSharedNumbers("quien-mira", o.handle);
      const cost = calls;
      expect(cost).toBeLessThanOrEqual(13);
      const again = await Promise.all(Array.from({ length: 30 }, (_, i) => getSharedNumbers(`visita-${i}`, o.handle)));
      expect(calls).toBe(cost);
      expect(again.every((n) => n === first)).toBe(true);
      clearSharedViews();
      calls = 0;
      await Promise.all(Array.from({ length: 30 }, () => getSharedOutline(o.handle)));
      expect(calls).toBeLessThanOrEqual(11);
    } finally {
      for (const [name, fn] of originals) target[name] = fn;
    }
  });
});
