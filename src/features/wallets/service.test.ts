import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { KV } from "@/lib/kv";
import type { TokenBalance } from "@/server/chains";
import type { Quote } from "@/server/market";
import { createTestUser, setupTestDb, tables } from "@/test/db";

const mocks = vi.hoisted(() => ({
  fetchBalances: vi.fn<(chain: string, address: string) => Promise<TokenBalance[]>>(),
  getQuotes: vi.fn<(refs: { provider: string; providerId: string }[]) => Promise<Record<string, Quote | null>>>(),
  getFxRate: vi.fn<(from: string, to: string) => Promise<number | null>>(),
}));

vi.mock("@/server/chains", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/chains")>();
  return {
    ...actual,
    getAdapter: (chain: string) => {
      const real = actual.getAdapter(chain);
      if (!real) return undefined;
      return { ...real, fetchBalances: (address: string) => mocks.fetchBalances(chain, address) };
    },
  };
});

vi.mock("@/server/market", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/server/market")>();
  return { ...actual, getQuotes: mocks.getQuotes, getFxRate: mocks.getFxRate };
});

const service = await import("./service");
const { ApiError } = await import("@/server/api");
const { EVM_CHAIN_IDS, PartialReadError } = await import("@/server/chains");

const BTC_ADDR = "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";
const BTC_ADDR_2 = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
const EVM_ADDR = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const MNEMONIC = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";

const native = (symbol: string, amount: number, coingeckoId: string, usdPrice: number | null = null): TokenBalance => ({
  symbol,
  name: symbol,
  amount,
  coingeckoId,
  contract: null,
  logoUrl: null,
  usdPrice,
});

const token = (i: number, amount = 1): TokenBalance => ({
  symbol: `T${i}`,
  name: `Token ${i}`,
  amount,
  coingeckoId: "usd-coin",
  contract: `0x${i.toString(16).padStart(40, "0")}`,
  logoUrl: null,
  usdPrice: null,
});

const quote = (price: number, currency = "USD"): Quote => ({ price, currency, change24h: null, asOf: Date.now() });

/** Cuenta las órdenes que llegan al almacén (y cuántas escrituras lleva cada `atomic`). */
function countKv() {
  const holder = globalThis as unknown as { __caudalKV: { kv: KV } };
  const inner = holder.__caudalKV.kv as unknown as Record<string, unknown>;
  const calls: string[] = [];
  const atomicOps: number[] = [];
  const originals = new Map<string, unknown>();
  for (const [name, fn] of Object.entries(inner)) {
    if (typeof fn !== "function") continue;
    originals.set(name, fn);
    inner[name] = (...args: unknown[]) => {
      calls.push(name);
      if (name === "atomic") atomicOps.push((args[0] as unknown[]).length);
      return (fn as (...a: unknown[]) => unknown)(...args);
    };
  }
  return {
    calls,
    atomicOps,
    restore() {
      for (const [name, fn] of originals) inner[name] = fn;
    },
  };
}

beforeAll(async () => {
  await setupTestDb();
});

beforeEach(() => {
  mocks.fetchBalances.mockReset();
  mocks.getQuotes.mockReset();
  mocks.getFxRate.mockReset();
  mocks.getQuotes.mockImplementation(async (refs) =>
    Object.fromEntries(
      refs.map((r) => [
        `${r.provider}:${r.providerId}`,
        ({ bitcoin: quote(50_000), ethereum: quote(2_000), "usd-coin": quote(1) } as Record<string, Quote>)[r.providerId] ?? null,
      ]),
    ),
  );
  mocks.getFxRate.mockImplementation(async (from, to) => (from === to ? 1 : from === "USD" && to === "EUR" ? 0.9 : null));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("alta, sincronización y valoración", () => {
  it("añade una wallet, lee su saldo y la valora en la moneda base", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 0.5, "bitcoin")]);
    const { wallet, sync } = await service.addWallet(userId, { chain: "bitcoin", address: ` ${BTC_ADDR.toUpperCase()} `, source: "ledger" });
    expect(sync.ok).toBe(true);
    expect(wallet.address).toBe(BTC_ADDR);
    expect(wallet.label).toBe("Ledger · Bitcoin");
    expect(typeof wallet.createdAt).toBe("number");
    expect(mocks.fetchBalances).toHaveBeenCalledWith("bitcoin", BTC_ADDR);

    const overview = await service.getWallets(userId, "EUR");
    expect(overview.currency).toBe("EUR");
    expect(overview.pricesAvailable).toBe(true);
    expect(overview.wallets).toHaveLength(1);
    const w = overview.wallets[0];
    expect(w.lastSyncedAt).toBeGreaterThan(0);
    expect(w.lastError).toBeNull();
    expect(w.kind).toBe("address");
    expect(w.createdAt).toBe(wallet.createdAt);
    expect(w.balances[0]).toMatchObject({ symbol: "BTC", amount: 0.5, native: true, unitPrice: 45_000, valueCents: 2_250_000 });
    expect(w.valueCents).toBe(2_250_000);
    expect(overview.totalCents).toBe(2_250_000);
  });

  it("no duplica la misma wallet (aunque cambie el formato de la dirección)", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("ETH", 1, "ethereum")]);
    await service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR.toLowerCase(), label: "Principal" });
    await expect(service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR })).rejects.toMatchObject({ status: 409 });
    // La comprobación previa evita consultar la cadena en vano.
    expect(mocks.fetchBalances).toHaveBeenCalledTimes(1);
    // La misma dirección en otra red sí es otra wallet.
    await service.addWallet(userId, { chain: "base", address: EVM_ADDR });
    expect((await service.getWallets(userId, "USD")).wallets.map((w) => w.chain)).toEqual(["ethereum", "base"]);
  });

  it("rechaza frases semilla y claves privadas sin guardarlas ni enviarlas", async () => {
    const userId = await createTestUser();
    for (const secret of [MNEMONIC, "0x4c0883a69102937d6231471b5dbb6204fe5129617082792ae468d01a3f362318", "KwdMAjGmerYanjeui5SHS7JkmpZvVipYvB2LJGU1ZxJwYvP98617"]) {
      const error = await service.addWallet(userId, { chain: "bitcoin", address: secret }).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as InstanceType<typeof ApiError>).status).toBe(400);
      expect((error as Error).message).toMatch(/Nunca la escribas/);
      expect((error as Error).message).not.toContain(secret);
    }
    const allEvm = await service.addWalletAllEvm(userId, { address: MNEMONIC }).catch((e: unknown) => e);
    expect(allEvm).toBeInstanceOf(ApiError);
    expect(mocks.fetchBalances).not.toHaveBeenCalled();
    expect(await tables.wallets.all(userId)).toHaveLength(0);
  });

  it("valida red y dirección", async () => {
    const userId = await createTestUser();
    await expect(service.addWallet(userId, { chain: "dogecoin", address: BTC_ADDR })).rejects.toMatchObject({ status: 400 });
    await expect(service.addWallet(userId, { chain: "monero", address: BTC_ADDR })).rejects.toMatchObject({ status: 400 });
    await expect(service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR, source: "hacker" })).rejects.toMatchObject({ status: 400 });
  });

  it("si la lectura falla guarda el error y conserva el último saldo conocido", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    const { ChainReadError } = await import("@/server/chains");
    mocks.fetchBalances.mockRejectedValueOnce(new ChainReadError("mempool.space no responde ahora mismo. Inténtalo más tarde."));
    const result = await service.syncWallet(userId, wallet.id);
    expect(result).toEqual({ ok: false, error: "mempool.space no responde ahora mismo. Inténtalo más tarde." });
    const w = (await service.getWallets(userId, "USD")).wallets[0];
    expect(w.lastError).toMatch(/no responde/);
    expect(w.balances[0].amount).toBe(1);

    // Un error inesperado no filtra detalles internos.
    mocks.fetchBalances.mockRejectedValueOnce(new Error("ECONNRESET 10.0.0.1"));
    const r2 = await service.syncWallet(userId, wallet.id);
    expect(r2.error).not.toMatch(/ECONNRESET/);

    // Al recuperarse, se limpia el error y se sustituyen los saldos.
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 2, "bitcoin")]);
    expect(await service.syncWallet(userId, wallet.id)).toEqual({ ok: true });
    const after = (await service.getWallets(userId, "USD")).wallets[0];
    expect(after.lastError).toBeNull();
    expect(after.balances).toHaveLength(1);
    expect(after.balances[0].amount).toBe(2);
  });

  it("si el alta no puede leer la cadena, la wallet queda guardada con el error y sin saldo", async () => {
    const userId = await createTestUser();
    const { ChainReadError } = await import("@/server/chains");
    mocks.fetchBalances.mockRejectedValueOnce(new ChainReadError("mempool.space no responde ahora mismo. Inténtalo más tarde."));
    const { wallet, sync } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    expect(sync).toEqual({ ok: false, error: "mempool.space no responde ahora mismo. Inténtalo más tarde." });
    const [row] = await tables.wallets.all(userId);
    expect(row).toMatchObject({ id: wallet.id, lastSyncedAt: null, lastError: expect.stringMatching(/no responde/) });
    expect(await tables.walletBalances.all(userId)).toHaveLength(0);
  });

  it("una sincronización sustituye los saldos: borra los tokens que ya no están y conserva los de otras wallets", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 1, "ethereum"), token(1), token(2)]);
    const { wallet } = await service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR });
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    const other = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });

    mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 3, "ethereum"), token(2, 5), token(3)]);
    expect((await service.syncWallet(userId, wallet.id)).ok).toBe(true);
    const rows = await tables.walletBalances.all(userId);
    const mine = rows.filter((b) => b.walletId === wallet.id);
    expect(mine.map((b) => [b.symbol, b.amount]).sort()).toEqual([
      ["ETH", 3],
      ["T2", 5],
      ["T3", 1],
    ]);
    expect(rows.filter((b) => b.walletId === other.wallet.id)).toHaveLength(1);
    expect(rows.every((b) => b.userId === userId && typeof b.updatedAt === "number")).toBe(true);
  });

  it("separa tokens con precio de los dudosos y usa el precio de la fuente si no hay id", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([
      native("ETH", 1, "ethereum"),
      { symbol: "USDC", name: "USD Coin", amount: 100, coingeckoId: "usd-coin", contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", logoUrl: null, usdPrice: null },
      { symbol: "SER", name: "Serio", amount: 10, coingeckoId: null, contract: "0x1111111111111111111111111111111111111111", logoUrl: null, usdPrice: 3 },
      { symbol: "SPAM", name: "Spam", amount: 1e9, coingeckoId: null, contract: "0x2222222222222222222222222222222222222222", logoUrl: null, usdPrice: null },
    ]);
    await service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR });
    const w = (await service.getWallets(userId, "USD")).wallets[0];
    expect(w.balances.map((b) => b.symbol)).toEqual(["ETH", "USDC", "SER"]);
    expect(w.unpricedBalances.map((b) => b.symbol)).toEqual(["SPAM"]);
    expect(w.valueCents).toBe(200_000 + 10_000 + 3_000);
  });

  it("un token del catálogo sin precio se enseña sin valorar y avisa, no se esconde como posible spam", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([
      native("HYPE", 0, "hyperliquid"),
      { ...token(1, 100), symbol: "USDC" },
      { ...token(2, 3), symbol: "kHYPE", coingeckoId: "kinetic-staked-hype" },
    ]);
    await service.addWallet(userId, { chain: "hyperevm", address: EVM_ADDR });
    const w = (await service.getWallets(userId, "USD")).wallets[0];
    expect(w.balances.find((b) => b.symbol === "kHYPE")).toMatchObject({ amount: 3, unitPrice: null, valueCents: null });
    expect(w.unpricedBalances).toHaveLength(0);
    expect(w.valueCents).toBe(10_000);
    expect(await service.getWalletsSummary(userId, "USD")).toMatchObject({ needsAttention: true });
  });

  it("avisa en las redes donde solo se leen los tokens del catálogo", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("X", 1, "ethereum")]);
    for (const chain of ["bsc", "ethereum"]) await service.addWallet(userId, { chain, address: EVM_ADDR });
    await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    const { wallets } = await service.getWallets(userId, "USD");
    expect(Object.fromEntries(wallets.map((w) => [w.chain, w.catalogOnly]))).toEqual({ bsc: true, ethereum: false, bitcoin: false });
  });

  it("un préstamo (saldo negativo) resta del valor de la wallet", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([
      native("HYPE", 0, "hyperliquid"),
      { ...token(1, 1), symbol: "UBTC", coingeckoId: "bitcoin", contract: "hypercore:spot:197" },
      { ...token(2, -20_000), symbol: "USDC", contract: "hypercore:spot:0" },
    ]);
    await service.addWallet(userId, { chain: "hyperevm", address: EVM_ADDR });
    const overview = await service.getWallets(userId, "USD");
    expect(overview.wallets[0].balances.map((b) => [b.symbol, b.valueCents])).toEqual([["UBTC", 5_000_000], ["HYPE", null], ["USDC", -2_000_000]]);
    expect(overview.totalCents).toBe(3_000_000);
  });

  it("lectura a medias: actualiza lo leído con su aviso y `lastSyncedAt` sigue en la última completa", async () => {
    const partial = (amount: number) => new PartialReadError("Blockscout no responde", [native("ETH", amount, "ethereum")], () => true);
    const userId = await createTestUser();
    mocks.fetchBalances.mockRejectedValueOnce(partial(1));
    const { wallet, sync } = await service.addWallet(userId, { chain: "hyperevm", address: EVM_ADDR });
    expect(sync).toMatchObject({ ok: false, error: "Blockscout no responde" });
    const read = async () => (await service.getWallets(userId, "USD")).wallets[0];
    expect(await read()).toMatchObject({ valueCents: 200_000, lastSyncedAt: null, lastError: "Blockscout no responde" });

    mocks.fetchBalances.mockRejectedValueOnce(partial(2));
    await service.syncWallet(userId, wallet.id);
    expect(await read()).toMatchObject({ valueCents: 400_000, lastSyncedAt: null });

    mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 3, "ethereum"), token(1, 500)]);
    await service.syncWallet(userId, wallet.id);
    const complete = await read();
    expect(complete).toMatchObject({ valueCents: 650_000, lastSyncedAt: expect.any(Number), lastError: null });

    // La moneda nativa se actualiza y el token que no se ha podido leer se queda como estaba.
    mocks.fetchBalances.mockRejectedValueOnce(partial(4));
    await service.syncWallet(userId, wallet.id);
    expect(await read()).toMatchObject({ valueCents: 850_000, lastSyncedAt: complete.lastSyncedAt, lastError: "Blockscout no responde" });
  });

  describe("qué se conserva cuando una fuente no responde", () => {
    /** Alta con una lectura completa y, después, una lectura a medias; devuelve lo que se ve. */
    async function afterPartial(chain: string, full: TokenBalance[], partial: TokenBalance[], isUnread: (contract: string) => boolean) {
      const userId = await createTestUser();
      mocks.fetchBalances.mockResolvedValueOnce(full);
      const { wallet } = await service.addWallet(userId, { chain, address: EVM_ADDR });
      mocks.fetchBalances.mockRejectedValueOnce(new PartialReadError("a medias", partial, isUnread));
      await service.syncWallet(userId, wallet.id);
      const view = (await service.getWallets(userId, "USD")).wallets[0];
      expect(view.lastError).toBe("a medias");
      return [...view.balances, ...view.unpricedBalances].map((b) => [b.symbol, b.amount, b.logoUrl]);
    }

    it("Blockscout caído: un token vendido desaparece y uno fuera del catálogo se conserva", async () => {
      const kept = { ...token(1, 50), logoUrl: "https://example.com/t1.png" };
      const sold = token(2, 300);
      const offCatalog = { ...token(3, 7), coingeckoId: null };
      const catalog = [kept.contract, sold.contract];
      const shown = await afterPartial(
        "base",
        [native("ETH", 1, "ethereum"), kept, sold, offCatalog],
        [native("ETH", 2, "ethereum"), { ...kept, amount: 60, logoUrl: null }],
        (contract) => !catalog.includes(contract),
      );
      // El logo solo lo daba Blockscout: tampoco se pierde.
      expect(shown).toEqual([["ETH", 2, null], ["T1", 60, "https://example.com/t1.png"], ["T3", 7, null]]);
    });

    it("HyperCore caído: se actualiza HyperEVM y se conserva lo del exchange, préstamos incluidos", async () => {
      const core = (i: number, amount: number): TokenBalance => ({ ...token(i, amount), contract: `hypercore:spot:${i}` });
      const shown = await afterPartial(
        "hyperevm",
        [native("HYPE", 1, "ethereum"), token(1, 50), token(2, 300), core(3, 900), core(4, -100)],
        [native("HYPE", 2, "ethereum"), token(1, 60)],
        (contract) => contract.startsWith("hypercore:"),
      );
      expect(shown).toEqual([["HYPE", 2, null], ["T3", 900, null], ["T1", 60, null], ["T4", -100, null]]);
    });

    it("la siguiente lectura completa vuelve a mandar y borra lo conservado", async () => {
      const userId = await createTestUser();
      mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 1, "ethereum"), token(1, 50)]);
      const { wallet } = await service.addWallet(userId, { chain: "base", address: EVM_ADDR });
      mocks.fetchBalances.mockRejectedValueOnce(new PartialReadError("a medias", [native("ETH", 1, "ethereum")], () => true));
      await service.syncWallet(userId, wallet.id);
      mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 1, "ethereum")]);
      await service.syncWallet(userId, wallet.id);
      const view = (await service.getWallets(userId, "USD")).wallets[0];
      expect(view).toMatchObject({ lastError: null, unpricedBalances: [] });
      expect(view.balances.map((b) => b.symbol)).toEqual(["ETH"]);
    });
  });

  it("respeta el límite de wallets por usuario", async () => {
    const userId = await createTestUser();
    const now = Date.now();
    await tables.wallets.putMany(
      userId,
      Array.from({ length: service.MAX_WALLETS_PER_USER }, (_, i) => ({
        id: `w${i}`,
        userId,
        chain: "bitcoin",
        address: `addr${i}`,
        label: `W${i}`,
        source: "other",
        lastSyncedAt: now,
        lastError: null,
        createdAt: now + i,
      })),
    );
    await expect(service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR })).rejects.toMatchObject({ status: 400 });
    await expect(service.addWalletAllEvm(userId, { address: EVM_ADDR })).rejects.toMatchObject({ status: 400 });
    expect(mocks.fetchBalances).not.toHaveBeenCalled();
    expect(await tables.wallets.count(userId)).toBe(service.MAX_WALLETS_PER_USER);
  });
});

describe("todas las redes EVM", () => {
  it("añade solo las redes con saldo", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockImplementation(async (chain) => {
      if (chain === "ethereum") return [native("ETH", 0.5, "ethereum")];
      if (chain === "base") return [native("ETH", 0, "ethereum"), { symbol: "USDC", name: "USD Coin", amount: 5, coingeckoId: "usd-coin", contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", logoUrl: null }];
      if (chain === "bsc") throw new Error("caído");
      return [native("X", 0, "ethereum")];
    });
    const r = await service.addWalletAllEvm(userId, { address: EVM_ADDR, label: "MetaMask", source: "metamask" });
    expect(r.added).toHaveLength(2);
    expect(r.failed).toEqual(["bsc"]);
    expect([...r.skipped].sort()).toEqual(EVM_CHAIN_IDS.filter((c) => !["ethereum", "base", "bsc"].includes(c)).sort());
    const overview = await service.getWallets(userId, "USD");
    expect(overview.wallets.map((w) => [w.chain, w.label])).toEqual([
      ["ethereum", "MetaMask · Ethereum"],
      ["base", "MetaMask · Base"],
    ]);
    // Leídas en el alta: no hace falta volver a consultar.
    expect(overview.wallets.every((w) => w.lastSyncedAt !== null)).toBe(true);
    // Repetir: BNB Chain sigue caída → aviso de reintentar; cuando responde sin saldo → nada nuevo que añadir.
    await expect(service.addWalletAllEvm(userId, { address: EVM_ADDR })).rejects.toMatchObject({ status: 502 });
    mocks.fetchBalances.mockImplementation(async () => [native("X", 0, "ethereum")]);
    await expect(service.addWalletAllEvm(userId, { address: EVM_ADDR })).rejects.toMatchObject({ status: 400 });
  });

  it("una red leída a medias se añade con su aviso si ya se ve saldo y, si no, cuenta como fallida", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockImplementation(async (chain) => {
      if (chain === "hyperevm") throw new PartialReadError("a medias", [native("ETH", 1, "ethereum")], () => true);
      if (chain === "base") throw new PartialReadError("a medias", [native("ETH", 0, "ethereum")], () => true);
      return [native("X", 0, "ethereum")];
    });
    const r = await service.addWalletAllEvm(userId, { address: EVM_ADDR });
    expect(r.failed).toEqual(["base"]);
    expect((await service.getWallets(userId, "USD")).wallets).toMatchObject([{ chain: "hyperevm", valueCents: 200_000, lastSyncedAt: null, lastError: "a medias" }]);
  });

  it("sin saldo en ninguna red la sigue en Ethereum", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockImplementation(async () => [native("ETH", 0, "ethereum")]);
    const r = await service.addWalletAllEvm(userId, { address: EVM_ADDR });
    expect(r.added).toHaveLength(1);
    expect((await service.getWallets(userId, "USD")).wallets[0].chain).toBe("ethereum");
  });

  it("una red que no responde a tiempo cuenta como fallida y se guarda lo que respondió", async () => {
    const userId = await createTestUser();
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.fetchBalances.mockImplementation((chain) => {
      if (chain === "polygon") return new Promise<TokenBalance[]>(() => undefined);
      return Promise.resolve(chain === "ethereum" ? [native("ETH", 1, "ethereum")] : [native("X", 0, "ethereum")]);
    });
    const pending = service.addWalletAllEvm(userId, { address: EVM_ADDR });
    await vi.advanceTimersByTimeAsync(service.EVM_FANOUT_BUDGET_MS);
    const r = await pending;
    expect(r.failed).toEqual(["polygon"]);
    expect(r.added).toHaveLength(1);
    expect((await tables.wallets.all(userId)).map((w) => w.chain)).toEqual(["ethereum"]);
  });
});

describe("QA: secretos en el nombre, carreras y resúmenes honestos", () => {
  const XRP_SEED = "snoPBrXtMeMyMHUVTgbuqAfg1SUTb";

  it("un secreto en el nombre (alta y renombrado) se rechaza sin guardarse ni repetirse", async () => {
    const userId = await createTestUser();
    const e1 = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR, label: XRP_SEED }).catch((e: unknown) => e);
    expect(e1).toBeInstanceOf(ApiError);
    expect((e1 as Error).message).not.toContain(XRP_SEED);
    const e2 = await service.addWalletAllEvm(userId, { address: EVM_ADDR, label: XRP_SEED }).catch((e: unknown) => e);
    expect(e2).toBeInstanceOf(ApiError);
    expect(mocks.fetchBalances).not.toHaveBeenCalled();
    expect(await tables.wallets.all(userId)).toHaveLength(0);

    mocks.fetchBalances.mockResolvedValue([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR, label: "Ledger Nano X cuenta 1" });
    expect(wallet.label).toBe("Ledger Nano X cuenta 1");
    await expect(service.renameWallet(userId, wallet.id, XRP_SEED)).rejects.toMatchObject({ status: 400 });
    expect((await tables.wallets.get(userId, wallet.id))?.label).toBe("Ledger Nano X cuenta 1");
  });

  it("dos altas simultáneas de la misma wallet: exactamente una guardada y un 409 limpio sin la dirección en logs", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("BTC", 1, "bitcoin")]);
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const results = await Promise.allSettled([
        service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR }),
        service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR }),
      ]);
      const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
      expect(rejected).toHaveLength(1);
      expect(rejected[0].reason).toBeInstanceOf(ApiError);
      expect(rejected[0].reason).toMatchObject({ status: 409 });
      expect(String(rejected[0].reason.message)).not.toContain(BTC_ADDR);
      expect(JSON.stringify(spy.mock.calls)).not.toContain(BTC_ADDR);
      expect(await tables.wallets.all(userId)).toHaveLength(1);
      expect(await tables.walletBalances.all(userId)).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("dos altas simultáneas de la misma dirección EVM con distinto formato: una sola wallet", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("ETH", 1, "ethereum")]);
    const results = await Promise.allSettled([
      service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR }),
      service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR.toLowerCase() }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await tables.wallets.all(userId)).toHaveLength(1);
  });

  it("una sincronización que termina después de borrar la wallet no la resucita", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    let release: (v: TokenBalance[]) => void = () => undefined;
    mocks.fetchBalances.mockReturnValueOnce(new Promise<TokenBalance[]>((resolve) => (release = resolve)));
    const sync = service.syncWallet(userId, wallet.id);
    await service.removeWallet(userId, wallet.id);
    release([native("BTC", 9, "bitcoin")]);
    expect((await sync).ok).toBe(false);
    expect(await tables.wallets.all(userId)).toHaveLength(0);
    expect(await tables.walletBalances.all(userId)).toHaveLength(0);
  });

  it("todas las EVM: una red caída no impide seguir una dirección sin saldo en Ethereum", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockImplementation(async (chain) => {
      if (chain === "bsc") throw new Error("caído");
      return [native("ETH", 0, "ethereum")];
    });
    const r = await service.addWalletAllEvm(userId, { address: EVM_ADDR });
    expect(r.added).toHaveLength(1);
    expect(r.failed).toEqual(["bsc"]);
    expect(r.skipped).not.toContain("ethereum");
  });

  it("el resumen se marca desactualizado si falta el precio de la moneda nativa o la última lectura falló", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([
      native("ETH", 1, "ethereum"),
      { symbol: "USDC", name: "USD Coin", amount: 100, coingeckoId: "usd-coin", contract: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", logoUrl: null, usdPrice: null },
    ]);
    const { wallet } = await service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR });
    const fresh = await service.getWalletsSummary(userId, "USD");
    expect(fresh.stale).toBe(false);
    expect(fresh.needsAttention).toBe(false);

    // El mercado no devuelve ETH (pero sí USDC): el total (100 $) se queda corto → stale.
    mocks.getQuotes.mockImplementation(async (refs) => Object.fromEntries(refs.map((x) => [`${x.provider}:${x.providerId}`, x.providerId === "usd-coin" ? quote(1) : null])));
    const partial = await service.getWalletsSummary(userId, "USD");
    expect(partial.totalCents).toBe(10_000);
    expect(partial.stale).toBe(true);
    expect(partial.needsAttention).toBe(true);

    mocks.getQuotes.mockImplementation(async (refs) => Object.fromEntries(refs.map((x) => [`${x.provider}:${x.providerId}`, quote(1)])));
    const { ChainReadError } = await import("@/server/chains");
    mocks.fetchBalances.mockRejectedValueOnce(new ChainReadError("Blockscout no responde ahora mismo. Inténtalo más tarde."));
    await service.syncWallet(userId, wallet.id);
    const failed = await service.getWalletsSummary(userId, "USD");
    expect(failed.stale).toBe(true);
    expect(failed.needsAttention).toBe(true);
  });

  it("un saldo antiguo pero correcto es stale sin necesitar atención", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    await tables.wallets.update(userId, wallet.id, { lastSyncedAt: Date.now() - 2 * 60 * 60_000 });
    const s = await service.getWalletsSummary(userId, "USD");
    expect(s).toMatchObject({ stale: true, needsAttention: false });
  });
});

describe("aislamiento entre usuarios", () => {
  it("nadie ve, sincroniza, renombra ni borra wallets ajenas", async () => {
    const ana = await createTestUser();
    const luis = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(ana, { chain: "bitcoin", address: BTC_ADDR });
    // Luis puede añadir la misma dirección por su cuenta.
    await service.addWallet(luis, { chain: "bitcoin", address: BTC_ADDR });

    expect((await service.getWallets(luis, "USD")).wallets.map((w) => w.id)).not.toContain(wallet.id);
    await expect(service.syncWallet(luis, wallet.id)).rejects.toMatchObject({ status: 404 });
    await expect(service.renameWallet(luis, wallet.id, "Mía")).rejects.toMatchObject({ status: 404 });
    await expect(service.removeWallet(luis, wallet.id)).rejects.toMatchObject({ status: 404 });

    const renamed = await service.renameWallet(ana, wallet.id, "  Hucha  ");
    expect(renamed.label).toBe("Hucha");
    await expect(service.renameWallet(ana, wallet.id, "")).rejects.toMatchObject({ status: 400 });

    await service.removeWallet(ana, wallet.id);
    expect((await service.getWallets(ana, "USD")).wallets).toHaveLength(0);
    expect((await tables.walletBalances.all(ana)).filter((b) => b.walletId === wallet.id)).toHaveLength(0);
    expect((await service.getWallets(luis, "USD")).wallets).toHaveLength(1);
    expect(await tables.walletBalances.all(luis)).toHaveLength(1);
  });
});

describe("sincronización de desactualizadas", () => {
  it("solo relee las wallets antiguas", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("BTC", 1, "bitcoin")]);
    const a = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR_2 });
    await tables.wallets.update(userId, a.wallet.id, { lastSyncedAt: Date.now() - 60 * 60_000 });
    mocks.fetchBalances.mockClear();
    const r = await service.syncStaleWallets(userId, 10 * 60_000);
    expect(r).toEqual({ synced: 1, failed: 0 });
    expect(mocks.fetchBalances).toHaveBeenCalledTimes(1);
    expect(mocks.fetchBalances).toHaveBeenCalledWith("bitcoin", BTC_ADDR);
  });

  it("la sincronización automática corre como mucho una vez por ventana; la explícita no se frena", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("BTC", 1, "bitcoin")]);
    await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    mocks.fetchBalances.mockClear();
    expect(await service.syncStaleWallets(userId, 0)).toEqual({ synced: 1, failed: 0 });
    expect(await service.syncStaleWallets(userId, 0)).toEqual({ synced: 0, failed: 0 });
    expect(mocks.fetchBalances).toHaveBeenCalledTimes(1);
    expect(await service.syncStaleWallets(userId, 0, { throttle: false })).toEqual({ synced: 1, failed: 0 });
  });

  it("respeta el presupuesto de tiempo: lo que no da tiempo a leer queda como estaba, sin error", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValue([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.fetchBalances.mockImplementation(() => new Promise<TokenBalance[]>(() => undefined));
    const pending = service.syncStaleWallets(userId, 0, { throttle: false, budgetMs: 10_000 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await pending).toEqual({ synced: 0, failed: 0 });
    expect((await tables.wallets.get(userId, wallet.id))?.lastError).toBeNull();
    expect(await tables.walletBalances.all(userId)).toHaveLength(1);
  });

  it("una lectura que no responde se corta a los 45 s y conserva el último saldo", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mocks.fetchBalances.mockImplementation(() => new Promise<TokenBalance[]>(() => undefined));
    const pending = service.syncWallet(userId, wallet.id);
    await vi.advanceTimersByTimeAsync(service.CHAIN_READ_TIMEOUT_MS);
    const r = await pending;
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/tardado demasiado/);
    const w = (await service.getWallets(userId, "USD")).wallets[0];
    expect(w.lastError).toMatch(/tardado demasiado/);
    expect(w.balances[0].amount).toBe(1);
  });
});

describe("getWalletsSummary", () => {
  it("valora con saldos guardados y no consulta cadenas", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 0.1, "bitcoin")]);
    const { wallet } = await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR, label: "Frío" });
    mocks.fetchBalances.mockClear();
    const s = await service.getWalletsSummary(userId, "EUR");
    expect(mocks.fetchBalances).not.toHaveBeenCalled();
    expect(s.totalCents).toBe(450_000);
    expect(s.wallets).toEqual([{ id: wallet.id, label: "Frío", chain: "bitcoin", valueCents: 450_000, lastSyncedAt: expect.any(Number) }]);
    expect(s.stale).toBe(false);
    expect(s.asOf).toBeGreaterThan(0);
  });

  it("si el mercado está caído usa el precio de la fuente o deja el valor en null, sin lanzar", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 2, "ethereum", 1_500)]);
    await service.addWallet(userId, { chain: "ethereum", address: EVM_ADDR });
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });

    mocks.getQuotes.mockRejectedValue(new Error("market.getQuotes: sin implementar"));
    const s = await service.getWalletsSummary(userId, "EUR");
    expect(s.stale).toBe(true);
    const byChain = Object.fromEntries(s.wallets.map((w) => [w.chain, w.valueCents]));
    expect(byChain.ethereum).toBe(270_000); // 2 × 1.500 $ × 0,9
    expect(byChain.bitcoin).toBeNull();
    expect(s.totalCents).toBe(270_000);

    mocks.getFxRate.mockRejectedValue(new Error("fx caído"));
    const s2 = await service.getWalletsSummary(userId, "EUR");
    expect(s2.totalCents).toBe(0);
    expect(s2.wallets.every((w) => w.valueCents === null)).toBe(true);
    expect(s2.stale).toBe(true);
  });

  it("un usuario sin wallets obtiene un resumen vacío", async () => {
    const userId = await createTestUser();
    const s = await service.getWalletsSummary(userId, "EUR");
    expect(s).toMatchObject({ totalCents: 0, wallets: [], stale: false });
    expect(mocks.getQuotes).not.toHaveBeenCalled();
  });

  it("si la base de datos falla devuelve un resumen vacío marcado, sin lanzar ni registrar datos", async () => {
    const userId = await createTestUser();
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const all = vi.spyOn(tables.wallets, "all").mockRejectedValueOnce(new Error(`fallo con ${BTC_ADDR}`));
    try {
      const s = await service.getWalletsSummary(userId, "EUR");
      expect(s).toMatchObject({ totalCents: 0, wallets: [], stale: true });
      expect(JSON.stringify(spy.mock.calls)).not.toContain(BTC_ADDR);
    } finally {
      all.mockRestore();
      spy.mockRestore();
    }
  });
});

describe("economía de órdenes a Redis", () => {
  async function seed(userId: string, wallets: number, tokensPerWallet: number) {
    for (let i = 0; i < wallets; i++) {
      mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 1, "ethereum"), ...Array.from({ length: tokensPerWallet }, (_, t) => token(t + 1))]);
      await service.addWallet(userId, { chain: ["ethereum", "base", "arbitrum", "optimism", "polygon", "bsc"][i], address: EVM_ADDR });
    }
  }

  it("el resumen del panel cuesta 2 órdenes sin importar cuántas wallets o tokens haya (1 si no hay wallets)", async () => {
    const small = await createTestUser();
    const big = await createTestUser();
    const empty = await createTestUser();
    await seed(small, 1, 1);
    await seed(big, 6, 40);
    for (const [userId, expected] of [
      [small, 2],
      [big, 2],
      [empty, 1],
    ] as const) {
      const counter = countKv();
      try {
        await service.getWalletsSummary(userId, "EUR");
        await service.getWallets(userId, "EUR");
      } finally {
        counter.restore();
      }
      expect(counter.calls).toEqual(Array(expected * 2).fill("hvals"));
    }
  });

  it("sincronizar una wallet: 6 órdenes y un único grupo atómico que solo escribe lo que cambió", async () => {
    const userId = await createTestUser();
    await seed(userId, 1, 30);
    const [wallet] = await tables.wallets.all(userId);

    // Mismos saldos: solo se actualiza la fila de la wallet.
    mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 1, "ethereum"), ...Array.from({ length: 30 }, (_, t) => token(t + 1))]);
    let counter = countKv();
    try {
      expect((await service.syncWallet(userId, wallet.id)).ok).toBe(true);
    } finally {
      counter.restore();
    }
    expect(counter.calls).toHaveLength(6);
    expect([...counter.calls].sort()).toEqual(["atomic", "compareAndDelete", "hget", "hget", "hvals", "set"]);
    expect(counter.atomicOps).toEqual([1]);

    // Cambia un token y desaparece otro: wallet + 1 escritura + 1 borrado.
    mocks.fetchBalances.mockResolvedValueOnce([native("ETH", 1, "ethereum"), token(1, 7), ...Array.from({ length: 28 }, (_, t) => token(t + 2))]);
    counter = countKv();
    try {
      expect((await service.syncWallet(userId, wallet.id)).ok).toBe(true);
    } finally {
      counter.restore();
    }
    expect(counter.calls).toHaveLength(6);
    expect(counter.atomicOps).toEqual([3]);
    expect((await tables.walletBalances.all(userId)).filter((b) => b.walletId === wallet.id)).toHaveLength(30);
  });

  it("añadir una wallet: 5 órdenes (comprobación, cerrojo, recomprobación, grupo atómico, soltar)", async () => {
    const userId = await createTestUser();
    mocks.fetchBalances.mockResolvedValueOnce([native("BTC", 1, "bitcoin")]);
    const counter = countKv();
    try {
      await service.addWallet(userId, { chain: "bitcoin", address: BTC_ADDR });
    } finally {
      counter.restore();
    }
    expect(counter.calls).toEqual(["hvals", "set", "hvals", "atomic", "compareAndDelete"]);
    expect(counter.atomicOps).toEqual([2]);
  });

  it("borrar una wallet: la fila y sus saldos en un solo grupo atómico", async () => {
    const userId = await createTestUser();
    await seed(userId, 1, 3);
    const [wallet] = await tables.wallets.all(userId);
    const counter = countKv();
    try {
      await service.removeWallet(userId, wallet.id);
    } finally {
      counter.restore();
    }
    expect(counter.calls).toHaveLength(5);
    expect(counter.calls.filter((c) => c === "atomic")).toHaveLength(1);
    expect(counter.atomicOps).toEqual([5]);
    expect(await tables.walletBalances.all(userId)).toHaveLength(0);
  });
});
