import { randomUUID } from "node:crypto";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { addDays, todayISO } from "@/lib/dates";
import type { KV } from "@/lib/kv";
import type { MarketDataRequest, Quote } from "@/server/market";
import { withLang } from "@/server/i18n";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import type { ShareChange, ShareSettings } from "../share";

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
const { addProduct } = await import("@/features/investments/products-service");
const { createTransfer, deleteAccount, saveAccount } = await import("@/features/accounts/service");
const { createTransaction } = await import("@/server/transactions");
const { getMarketData, getQuotes } = await import("@/server/market");
const { clearPublicCaches } = await import("./public-cache");
const { profileKey } = await import("./keys");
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
  wallet: string;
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
  await createTransaction(id, { kind: "expense", amountCents: 1_234, date: today, categoryId: "ocio", merchant: "Bizum de Lucía", note: "Nota íntima", time: "03:33", accountId: bank });
  await createTransaction(id, { kind: "expense", amountCents: 6_060_606, date: addDays(today, 5), categoryId: "ocio", merchant: "Previsto", accountId: bank });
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
  return { id, handle, bank, savings, wallet: walletId };
}

/** Deja encendido solo lo que se pasa (la pantalla manda de uno en uno los interruptores que se tocan). */
async function share(o: Owner, { accounts = [], investments = [], wallets = [], ...flags }: Partial<ShareSettings>) {
  const before = (await getProfileOverview(o.id, session)).profile.share;
  const switches = <T extends string>(was: T[], now: T[]) =>
    Object.fromEntries([...was.map((id) => [id, false]), ...now.map((id) => [id, true])]) as Record<T, boolean>;
  return updateProfile(o.id, session, {
    share: {
      concepts: false,
      operations: false,
      ...flags,
      accounts: switches(before.accounts, accounts),
      investments: switches(before.investments, investments),
      wallets: switches(before.wallets, wallets),
    },
  });
}

/** Diez participaciones de un ETF a 100 €. Sin cotización en las pruebas: vale lo que costó. */
const buyEtf = (o: Owner) =>
  addOperation(o.id, {
    asset: { provider: "yahoo", providerId: "VWCE.DE", kind: "etf", symbol: "VWCE", name: "Fondo Mundial", currency: "EUR" },
    side: "buy",
    date: today,
    currency: "EUR",
    units: 10,
    unitPrice: 100,
  });

async function connectBitcoin(o: Owner): Promise<string> {
  const id = randomUUID();
  const now = Date.now() + 1;
  await tables.wallets.put(o.id, { id, userId: o.id, chain: "bitcoin", address: "bc1qotra", label: "Fría", source: "ledger", lastSyncedAt: now, lastError: null, createdAt: now });
  await tables.walletBalances.put(o.id, { id: randomUUID(), walletId: id, userId: o.id, symbol: "BTC", name: "Bitcoin", amount: 0.1, coingeckoId: "bitcoin", contract: null, logoUrl: null, usdPrice: null, updatedAt: now });
  return id;
}

/** Cifras de una respuesta serializada, para comprobar que no viaja ninguna. */
const SECRETS = ["Hucha Secreta", "777777", "Nota íntima", "03:33", "Para el viaje", "Consejo de Juan", WALLET_ADDRESS, "Ledger del cajón", "Previsto", "6060606", session.email];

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
    await share(o, { accounts: [o.bank], concepts: true, investments: ["crypto"], operations: true, wallets: [o.wallet] });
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
    await share(o, { accounts: [o.bank], investments: ["crypto"], wallets: [o.wallet] });
    const viewer = await createTestUser();
    const numbers = await getSharedNumbers(viewer, o.handle);
    expect(numbers).not.toBeNull();
    const text = JSON.stringify(numbers);
    for (const secret of [...SECRETS, "Bizum de Lucía", "Empresa Privada", "Suelto", o.id, o.bank, o.savings]) expect(text, secret).not.toContain(secret);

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
    expect(numbers?.wallets?.tokens).toEqual([{ name: "Ether", symbol: "ETH", logoUrl: null, amount: 1.235, valueCents: 247_000, chains: ["Ethereum"] }]);
    expect(text).not.toContain("1.2345");
    expect(numbers?.totalCents).toBe((bank.balanceCents ?? 0) + 2_500_000 + 247_000);
    // El resumen de la portada del perfil no lleva los movimientos.
    expect(JSON.stringify(numbers && toOverview(numbers))).not.toContain("Traspaso");
  });

  it("el comercio y las compras, solo si se encienden; la nota, nunca", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], concepts: true, investments: ["crypto"], operations: true });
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

  it("de una cuenta repartida, solo su parte y sin los movimientos, que son también de otras personas", async () => {
    const o = await owner();
    await tables.accountMembers.put(o.id, { id: randomUUID(), userId: o.id, accountId: o.bank, memberId: "otra", name: "Luis Compañero", shareBps: 2_500, createdAt: Date.now() });
    await share(o, { accounts: [o.bank, o.savings], concepts: true });
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    const bank = numbers?.accounts.find((a) => a.name === "Banco Azul");
    const savings = numbers?.accounts.find((a) => a.name === "Hucha Secreta");
    const whole = 100_000 + 200_000 - 1_234 - 5_000;
    expect(bank).toMatchObject({ split: true, balanceCents: Math.round(whole * 0.75), rows: [], total: 0 });
    expect(bank?.months.at(-1)).toMatchObject({ incomeCents: 150_000, expenseCents: 926 });
    expect(bank?.categories).toEqual([expect.objectContaining({ cents: 926 })]);
    // La otra cuenta no está repartida: sale entera.
    expect(savings).toMatchObject({ split: false, balanceCents: 777_777 + 5_000, total: 1 });
    expect(numbers?.totalCents).toBe((bank?.balanceCents ?? 0) + (savings?.balanceCents ?? 0));
    const text = JSON.stringify(numbers);
    for (const secret of [String(whole), "Bizum de Lucía", "Luis Compañero"]) expect(text, secret).not.toContain(secret);
  });

  it("los movimientos sin cuenta van aparte y sin saldo", async () => {
    const o = await owner();
    await share(o, { accounts: [LOOSE_ACCOUNT_ID] });
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    expect(numbers?.accounts).toEqual([expect.objectContaining({ name: "Otros movimientos", balanceCents: null, total: 1 })]);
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

describe("elegir por tipo y por wallet", () => {
  it("cada tipo de inversión va aparte, y ni el total ni los pesos delatan el resto", async () => {
    const o = await owner();
    await buyEtf(o);
    expect((await getProfileOverview(o.id, session)).shareable.investments).toEqual(["crypto", "etf"]);
    await share(o, { investments: ["etf"], operations: true });
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    expect(numbers?.totalCents).toBe(100_000);
    expect(numbers?.investments).toMatchObject({ valueCents: 100_000, investedCents: 100_000, pnlCents: 0, pnlRatio: 0 });
    expect(numbers?.investments?.positions).toEqual([expect.objectContaining({ symbol: "VWCE", weight: 1 })]);
    expect(numbers?.investments?.operations).toEqual([expect.objectContaining({ symbol: "VWCE" })]);
    expect(JSON.stringify(numbers)).not.toMatch(/Bitcoin|BTC/);
    expect((await getSharedOutline(o.handle))?.assets.map((a) => a.symbol)).toEqual(["VWCE"]);

    await share(o, { investments: ["etf", "crypto"] });
    const both = (await getSharedNumbers("quien-mira", o.handle))?.investments;
    expect(both).toMatchObject({ valueCents: 2_600_000, investedCents: 2_100_000, pnlCents: 500_000 });
    expect(both?.positions.reduce((sum, p) => sum + p.weight, 0)).toBeCloseTo(1);
  });

  it("cada wallet va aparte, y una nueva empieza apagada", async () => {
    const o = await owner();
    await share(o, { wallets: [o.wallet] });
    const cold = await connectBitcoin(o);
    expect((await getProfileOverview(o.id, session)).shareable.wallets.map((w) => w.label)).toEqual(["Ledger del cajón", "Fría"]);
    const symbols = async () => {
      clearSharedViews();
      return (await getSharedNumbers("quien-mira", o.handle))?.wallets?.tokens.map((token) => token.symbol);
    };
    expect(await symbols()).toEqual(["ETH"]);
    await share(o, { wallets: [cold] });
    expect(await symbols()).toEqual(["BTC"]);
    await share(o, { wallets: [o.wallet, cold] });
    expect(await symbols()).toEqual(["BTC", "ETH"]);
  });

  it("no vale la wallet de otra persona ni un tipo inventado", async () => {
    const o = await owner();
    const other = await owner();
    expect((await share(o, { wallets: [other.wallet, "inventada"] })).share.wallets).toEqual([]);
    const invented = { investments: { casas: true } } as unknown as ShareChange;
    await expect(updateProfile(o.id, session, { share: invented })).rejects.toThrow();
  });

  it("quien lo encendió cuando iba en bloque sigue enseñando lo mismo, y puede quitar una", async () => {
    const o = await owner();
    await buyEtf(o);
    const cold = await connectBitcoin(o);
    const stored = await kv.get<Record<string, unknown>>(profileKey(o.id));
    await kv.set(profileKey(o.id), { ...stored, share: { accounts: [], concepts: false, investments: true, operations: false, wallets: true } });
    clearPublicCaches();
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    expect(numbers?.investments?.positions).toHaveLength(2);
    expect(numbers?.wallets?.tokens).toHaveLength(2);
    const saved = await updateProfile(o.id, session, { share: { wallets: { [cold]: false }, investments: { crypto: false } } });
    expect(saved.share.wallets).toEqual([o.wallet]);
    const after = await getSharedNumbers("quien-mira", o.handle);
    expect(after?.wallets?.tokens.map((token) => token.symbol)).toEqual(["ETH"]);
    expect(after?.investments?.positions.map((p) => p.symbol)).toEqual(["VWCE"]);
  });
});

describe("tipos de inversión nuevos", () => {
  const addDeposit = (o: Owner) => addProduct(o.id, { kind: "fixed", type: "deposit", name: "Depósito Reservado", currency: "EUR", date: today, amountCents: 123_456 });
  const addOption = (o: Owner) => addProduct(o.id, { kind: "option", underlying: "ZZZ", type: "put", position: "short", strike: 77, expiry: addDays(today, 30), contracts: 1, multiplier: 100, premium: 3, currency: "EUR", date: today });

  it("nacen apagados, también para quien lo encendió todo en bloque", async () => {
    const o = await owner();
    await addDeposit(o);
    await share(o, { investments: ["crypto"], operations: true });
    expect(JSON.stringify(await getSharedNumbers("quien-mira", o.handle))).not.toContain("Depósito Reservado");

    const stored = await kv.get<Record<string, unknown>>(profileKey(o.id));
    await kv.set(profileKey(o.id), { ...stored, share: { accounts: [], concepts: false, investments: true, operations: true, wallets: false } });
    clearPublicCaches();
    clearSharedViews();
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    expect(numbers?.investments?.positions.map((p) => p.symbol)).toEqual(["BTC"]);
    expect(JSON.stringify(numbers)).not.toContain("Depósito Reservado");
    expect((await getProfileOverview(o.id, session)).profile.share.investments).not.toContain("fixed");
  });

  it("cada uno con su interruptor, y lo prestado no sale como compra", async () => {
    const o = await owner();
    await addDeposit(o);
    await addProduct(o.id, { kind: "pension", name: "Plan Reservado", currency: "EUR", date: today, amountCents: 50_000 });
    await share(o, { investments: ["fixed"], operations: true });
    const numbers = await getSharedNumbers("quien-mira", o.handle);
    expect(numbers?.investments?.positions).toMatchObject([{ kind: "fixed", name: "Depósito Reservado", valueCents: 123_456, units: null, price: null }]);
    expect(JSON.stringify(numbers)).not.toContain("Bitcoin");
    expect(JSON.stringify(numbers)).not.toContain("Plan Reservado");
    expect(numbers?.investments?.operations).toEqual([]);

    await share(o, { investments: ["pension"], operations: true });
    clearSharedViews();
    const pension = await getSharedNumbers("quien-mira", o.handle);
    expect(pension?.investments?.positions).toMatchObject([{ kind: "pension", valueCents: 50_000, units: null, price: null }]);
    expect(pension?.investments?.operations).toEqual([]);
  });

  it("las opciones no se comparten nunca", async () => {
    const o = await owner();
    await addOption(o);
    await expect(updateProfile(o.id, session, { share: { investments: { option: true } } })).rejects.toThrow();
    const stored = await kv.get<Record<string, unknown>>(profileKey(o.id));
    await kv.set(profileKey(o.id), { ...stored, share: { accounts: [], concepts: false, investments: ["option", "crypto"], operations: true, wallets: [] } });
    clearPublicCaches();
    expect(JSON.stringify(await getSharedNumbers("quien-mira", o.handle))).not.toContain("ZZZ");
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
    await share(o, { accounts: [o.bank], wallets: [o.wallet] });
    expect((await getSharedNumbers("quien-mira", o.handle))?.wallets).not.toBeNull();
    await share(o, { accounts: [o.bank] });
    expect((await getSharedNumbers("quien-mira", o.handle))?.wallets).toBeNull();
    await updateProfile(o.id, session, { isPublic: false });
    expect(await getSharedNumbers("quien-mira", o.handle)).toBeNull();
    expect(await getSharedOutline(o.handle)).toBeNull();
    // Lo elegido se conserva para cuando vuelva a hacerlo público.
    expect((await getProfileOverview(o.id, session)).profile.share.accounts).toEqual([o.bank]);
  });

  it("una pestaña vieja solo cambia lo que se toca en ella", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank, o.savings] });
    await share(o, {});
    const saved = await updateProfile(o.id, session, { share: { wallets: { [o.wallet]: true } } });
    expect(saved.share).toEqual({ ...NOTHING_SHARED, wallets: [o.wallet] });
  });

  it("borrar una cuenta no hace públicos sus movimientos", async () => {
    const o = await owner();
    await share(o, { accounts: [o.savings, LOOSE_ACCOUNT_ID], concepts: true });
    expect(await deleteAccount(o.id, o.bank)).toEqual({ unlinked: 3, stoppedSharing: true });
    expect((await getProfileOverview(o.id, session)).profile.share.accounts).toEqual([o.savings]);
    expect(JSON.stringify(await getSharedNumbers("quien-mira", o.handle))).not.toContain("Bizum de Lucía");
    // Sin movimientos que soltar, o sin compartirlos, no hay nada que avisar.
    expect(await deleteAccount(o.id, o.savings)).toEqual({ unlinked: 0, stoppedSharing: false });
  });

  it("si otra instancia apaga un dato mientras aquí queda en memoria lo anterior, no sale", async () => {
    const o = await owner();
    await share(o, { accounts: [LOOSE_ACCOUNT_ID] });
    await getPublicShare(o.handle);
    // Como lo escribiría otra instancia: sin olvidar la memoria de esta.
    const stored = await kv.get<Record<string, unknown>>(profileKey(o.id));
    await kv.set(profileKey(o.id), { ...stored, share: NOTHING_SHARED });
    expect(await getSharedNumbers("quien-mira", o.handle)).toBeNull();
    expect((await getPublicShare(o.handle))?.share).toEqual(NOTHING_SHARED);
  });

  it("si lo único que compartía ya no existe, no promete números", async () => {
    const o = await owner();
    await share(o, { accounts: [o.savings] });
    expect(await getSharedOutline(o.handle)).not.toBeNull();
    await deleteAccount(o.id, o.savings);
    clearSharedViews();
    expect(await getSharedOutline(o.handle)).toBeNull();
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

describe("precios", () => {
  it("el valor de un token no deja calcular la cantidad exacta", async () => {
    const o = await owner();
    await share(o, { wallets: [o.wallet] });
    const values: number[] = [];
    for (const price of [1_999.87, 2_345.67, 3_210.98]) {
      vi.mocked(getQuotes).mockResolvedValueOnce({ "coingecko:ethereum": { price, currency: "EUR", change24h: null, asOf: Date.now() } });
      clearSharedViews();
      const [eth] = (await getSharedNumbers("quien-mira", o.handle))?.wallets?.tokens ?? [];
      expect(eth.valueCents).toBe(Math.round(1.235 * price * 100));
      values.push(eth.valueCents ?? 0);
    }
    expect(new Set(values).size).toBe(3);
  });

  it("si faltan precios lo dice, y lo vuelve a intentar antes de cinco minutos", async () => {
    const o = await owner();
    await share(o, { wallets: [o.wallet] });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });
    try {
      vi.mocked(getQuotes).mockRejectedValueOnce(new Error("proveedor caído"));
      const down = await getSharedNumbers("quien-mira", o.handle);
      expect(down).toMatchObject({ stale: true, wallets: { tokens: [{ symbol: "ETH", valueCents: null }] } });
      vi.setSystemTime(Date.now() + 40_000);
      expect(await getSharedNumbers("quien-mira", o.handle)).toMatchObject({ stale: false, wallets: { tokens: [{ valueCents: 247_000 }] } });
    } finally {
      vi.useRealTimers();
    }
  });

  it("las compras anteriores a un split salen en acciones de hoy, como la posición", async () => {
    const o = await owner();
    const before = addDays(today, -30);
    await addOperation(o.id, {
      asset: { provider: "yahoo", providerId: "ACME", kind: "stock", symbol: "ACME", name: "Acme", currency: "EUR" },
      side: "buy",
      date: before,
      currency: "EUR",
      units: 10,
      unitPrice: 100,
    });
    // Se apuntó entonces, antes del split.
    const op = (await tables.investmentOps.all(o.id)).find((row) => row.date === before);
    if (!op) throw new Error("falta la compra");
    await tables.investmentOps.put(o.id, { ...op, createdAt: Date.parse(before) });
    const original = vi.mocked(getMarketData).getMockImplementation();
    if (!original) throw new Error("falta el mercado de prueba");
    vi.mocked(getMarketData).mockImplementation(async (req) => ({ ...(await original(req)), splits: { "yahoo:ACME": [{ date: addDays(today, -10), ratio: 4 }] } }));
    try {
      await share(o, { investments: ["stock"], operations: true });
      const investments = (await getSharedNumbers("quien-mira", o.handle))?.investments;
      expect(investments?.positions.find((p) => p.symbol === "ACME")?.units).toBe(40);
      expect(investments?.operations?.find((row) => row.symbol === "ACME")).toMatchObject({ units: 40, unitPrice: 25, amountCents: 100_000 });
    } finally {
      vi.mocked(getMarketData).mockImplementation(original);
    }
  });
});

describe("coste", () => {
  it("muchas visitas a la vez hacen un solo cálculo, y las siguientes solo miran si hay un bloqueo", async () => {
    const o = await owner();
    await share(o, { accounts: [o.bank], investments: ["crypto"], operations: true, wallets: [o.wallet] });
    const target = (globalThis as unknown as { __caudalKV: { kv: KV } }).__caudalKV.kv as unknown as Record<string, unknown>;
    let calls = 0;
    const originals = Object.entries(target).filter(([, fn]) => typeof fn === "function");
    for (const [name, fn] of originals) target[name] = (...args: unknown[]) => (calls++, (fn as (...a: unknown[]) => unknown)(...args));
    try {
      const first = await getSharedNumbers("quien-mira", o.handle);
      const cost = calls;
      // Los bloqueos no pasan por la memoria: valen desde el momento.
      const blockReads = 2;
      expect(cost).toBeLessThanOrEqual(15 + blockReads);
      const again = await Promise.all(Array.from({ length: 30 }, (_, i) => getSharedNumbers(`visita-${i}`, o.handle)));
      expect(calls).toBe(cost + 30 * blockReads);
      expect(again.every((n) => n === first)).toBe(true);
      clearSharedViews();
      calls = 0;
      await Promise.all(Array.from({ length: 30 }, () => getSharedOutline(o.handle)));
      expect(calls).toBeLessThanOrEqual(13);
    } finally {
      for (const [name, fn] of originals) target[name] = fn;
    }
  });
});
