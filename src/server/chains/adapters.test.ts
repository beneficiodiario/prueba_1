import { afterEach, describe, expect, it, vi } from "vitest";
import { PartialReadError, getAdapter } from "./index";
import { MAX_RESPONSE_BYTES, resetCircuitBreakers } from "./http";
import { balanceOfData, isSuspiciousToken, parseBlockscoutTokenBalances } from "./evm";
import { parseSplTokenAccounts } from "./solana";
import { EVM_TOKENS } from "./tokens";
import { parseBlockchairAddress, parseBlockcypherBalance, parseEsploraAddress } from "./utxo";
import { parseTronAccount, parseXrpAccountInfo } from "./xrp-tron";

type Handler = (url: string, body: unknown) => { status?: number; json?: unknown; text?: string } | undefined;

/** Sustituye fetch por un enrutador de respuestas falsas y registra las URLs pedidas. */
function mockFetch(handler: Handler) {
  const calls: { url: string; body: unknown; ua: string | null }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      const headers = new Headers(init?.headers);
      calls.push({ url, body, ua: headers.get("User-Agent") });
      expect(init?.signal).toBeDefined(); // siempre con timeout
      const r = handler(url, body) ?? { status: 404, json: { message: "Not found" } };
      return new Response(r.text ?? JSON.stringify(r.json ?? null), { status: r.status ?? 200 });
    }),
  );
  return calls;
}

afterEach(() => {
  vi.unstubAllGlobals();
  resetCircuitBreakers();
});

const VITALIK = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

describe("parsers", () => {
  it("Esplora suma confirmado y mempool", () => {
    expect(
      parseEsploraAddress({
        chain_stats: { funded_txo_sum: 5_000, spent_txo_sum: 1_000, tx_count: 3 },
        mempool_stats: { funded_txo_sum: 200, spent_txo_sum: 0, tx_count: 1 },
      }),
    ).toEqual({ balance: 4_200, txCount: 4 });
    expect(() => parseEsploraAddress({ foo: 1 })).toThrow();
    expect(() => parseEsploraAddress(null)).toThrow();
  });

  it("BlockCypher y Blockchair", () => {
    expect(parseBlockcypherBalance({ final_balance: 6223538467666, final_n_tx: 1488 })).toEqual({ balance: 6223538467666, txCount: 1488 });
    expect(() => parseBlockcypherBalance({ error: "x" })).toThrow();
    expect(parseBlockchairAddress({ data: { Dabc: { address: { balance: 42, transaction_count: 2 } } } }, "Dabc")).toEqual({ balance: 42, txCount: 2 });
    expect(() => parseBlockchairAddress({ data: {} }, "Dabc")).toThrow();
  });

  it("XRP: cuenta no activada = 0; drops → XRP", () => {
    expect(parseXrpAccountInfo({ result: { account_data: { Balance: "18762188113" }, status: "success" } })).toBeCloseTo(18762.188113, 6);
    expect(parseXrpAccountInfo({ result: { error: "actNotFound", status: "error" } })).toBe(0);
    expect(() => parseXrpAccountInfo({ result: { error: "tooBusy" } })).toThrow();
  });

  it("Tron: TRX + solo TRC-20 catalogados", () => {
    const out = parseTronAccount({
      success: true,
      data: [
        {
          balance: 14527676250,
          trc20: [{ TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: "1500000" }, { TGWd7Z4nPCG4dorjyQ7exDxoi2PCLEeuA1: "91552000000000000000000" }],
        },
      ],
    });
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ symbol: "TRX", amount: 14527.67625, coingeckoId: "tron", contract: null });
    expect(out[1]).toMatchObject({ symbol: "USDT", amount: 1.5, coingeckoId: "tether" });
    // Cuenta sin activar
    expect(parseTronAccount({ success: true, data: [] })[0].amount).toBe(0);
  });

  it("SPL: agrupa por mint e ignora saldos a cero", () => {
    const acc = (mint: string, ui: string, decimals = 6) => ({
      account: { data: { parsed: { info: { mint, tokenAmount: { amount: "0", decimals, uiAmountString: ui } } } } },
    });
    const m = parseSplTokenAccounts({
      value: [acc("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "10.5"), acc("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "1"), acc("Zero", "0")],
    });
    expect([...m.keys()]).toEqual(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"]);
    expect(m.get("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")?.amount).toBe(11.5);
  });

  it("balanceOf se codifica bien", () => {
    expect(balanceOfData(VITALIK)).toBe("0x70a08231000000000000000000000000d8da6bf26964af9d7eed9e03e53415d37aa96045");
  });
});

describe("filtro de spam de tokens EVM", () => {
  const tok = (over: Record<string, unknown>, value: string) => ({
    token: {
      address_hash: "0x1111111111111111111111111111111111111111",
      circulating_market_cap: "50000000",
      decimals: "18",
      exchange_rate: "2",
      holders_count: "50000",
      icon_url: "https://assets.example/logo.png",
      name: "Token Serio",
      symbol: "SER",
      type: "ERC-20",
      volume_24h: "900000",
      reputation: "ok",
      ...over,
    },
    value,
  });

  it("marca nombres sospechosos", () => {
    expect(isSuspiciousToken("USDC", "USD Coin")).toBe(false);
    expect(isSuspiciousToken("USD₮0", "USDT0")).toBe(false);
    expect(isSuspiciousToken("CLAIM", "Visit www.free-eth.com to claim")).toBe(true);
    expect(isSuspiciousToken("$ ETH", "ETH Rewards")).toBe(true);
    expect(isSuspiciousToken("Ｕ​SDC", "USD Coin")).toBe(true);
  });

  it("filtra spam, conserva curados y desconfía de precios de airdrops masivos", () => {
    const usdc = EVM_TOKENS.ethereum[0];
    const out = parseBlockscoutTokenBalances(
      [
        tok({ address_hash: usdc.contract, symbol: "USDC", name: "USD Coin", decimals: "6", exchange_rate: "1" }, "2500000000"), // 2500 USDC
        tok({}, "10000000000000000000"), // 10 SER (precio fiable)
        tok({ address_hash: "0x2222222222222222222222222222222222222222", symbol: "VISIT", name: "Claim at evil.xyz" }, "1000000000000000000"),
        tok({ address_hash: "0x3333333333333333333333333333333333333333", symbol: "SCAM", reputation: "scam" }, "1000000000000000000"),
        tok({ address_hash: "0x4444444444444444444444444444444444444444", symbol: "NOPRICE", exchange_rate: null }, "5000000000000000000"),
        tok({ address_hash: "0x5555555555555555555555555555555555555555", symbol: "THIN", circulating_market_cap: "0.0" }, "1000000000000000000"),
        // 40 M unidades a 0,004 $ = 160.000 $ con capitalización de 2,7 M: airdrop, precio descartado.
        tok({ address_hash: "0x6666666666666666666666666666666666666666", symbol: "SNOWMOON", exchange_rate: "0.004", circulating_market_cap: "2728073" }, "40000000000000000000000000"),
        tok({ address_hash: "0x7777777777777777777777777777777777777777", symbol: "NFT", type: "ERC-721" }, "1"),
        tok({ address_hash: "0x8888888888888888888888888888888888888888", symbol: "ZERO" }, "0"),
      ],
      EVM_TOKENS.ethereum,
    );
    const bySymbol = Object.fromEntries(out.map((b) => [b.symbol, b]));
    expect(Object.keys(bySymbol).sort()).toEqual(["NOPRICE", "SER", "SNOWMOON", "THIN", "USDC"]);
    expect(bySymbol.USDC).toMatchObject({ amount: 2500, coingeckoId: "usd-coin", usdPrice: 1 });
    expect(bySymbol.SER).toMatchObject({ amount: 10, coingeckoId: null, usdPrice: 2 });
    expect(bySymbol.NOPRICE.usdPrice).toBeNull();
    expect(bySymbol.THIN.usdPrice).toBeNull();
    expect(bySymbol.SNOWMOON.usdPrice).toBeNull();
    // Ordenado por valor: USDC (2500 $) antes que SER (20 $)
    expect(out[0].symbol).toBe("USDC");
    expect(out[1].symbol).toBe("SER");
  });

  it("rechaza respuestas que no son una lista", () => {
    expect(() => parseBlockscoutTokenBalances({ items: [] }, [])).toThrow();
  });
});

describe("adaptadores con fetch simulado", () => {
  it("Bitcoin: si mempool.space falla usa blockstream.info, con User-Agent genérico", async () => {
    const calls = mockFetch((url) => {
      if (url.startsWith("https://mempool.space")) return { status: 503, text: "down" };
      if (url.startsWith("https://blockstream.info/api/address/1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")) {
        return { json: { chain_stats: { funded_txo_sum: 5772250389, spent_txo_sum: 0, tx_count: 1 }, mempool_stats: {} } };
      }
    });
    const out = await getAdapter("bitcoin")!.fetchBalances("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
    expect(out).toEqual([{ symbol: "BTC", name: "Bitcoin", amount: 57.72250389, coingeckoId: "bitcoin", contract: null, logoUrl: null }]);
    expect(calls.map((c) => new URL(c.url).host)).toEqual(["mempool.space", "blockstream.info"]);
    expect(calls.every((c) => c.ua && !/caudal/i.test(c.ua))).toBe(true);
  });

  it("Bitcoin: tras un fallo, la fuente caída pasa al final durante un rato (sin esperar timeouts en cada dirección)", async () => {
    const calls = mockFetch((url) => {
      if (url.startsWith("https://mempool.space")) return { status: 503, text: "down" };
      return { json: { chain_stats: { funded_txo_sum: 1, spent_txo_sum: 0, tx_count: 1 }, mempool_stats: {} } };
    });
    const btc = getAdapter("bitcoin")!;
    await btc.fetchBalances("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa");
    await btc.fetchBalances("3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy");
    expect(calls.map((c) => new URL(c.url).host)).toEqual(["mempool.space", "blockstream.info", "blockstream.info"]);
  });

  it("Bitcoin: si todas las fuentes fallan da un error en español", async () => {
    mockFetch(() => ({ status: 429, text: "slow down" }));
    await expect(getAdapter("bitcoin")!.fetchBalances("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).rejects.toThrow(/limitando las consultas/);
  });

  it("Bitcoin: JSON mal formado no rompe, pasa al respaldo", async () => {
    mockFetch((url) => {
      if (url.startsWith("https://mempool.space")) return { text: "<html>oops" };
      return { json: { chain_stats: { funded_txo_sum: 10, spent_txo_sum: 0, tx_count: 1 }, mempool_stats: {} } };
    });
    const [btc] = await getAdapter("bitcoin")!.fetchBalances("bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4");
    expect(btc.amount).toBe(1e-7);
  });

  it("EVM: saldo nativo por RPC, tokens por Blockscout y precio nativo", async () => {
    mockFetch((url, body) => {
      if (url === "https://ethereum-rpc.publicnode.com") {
        const b = body as { method: string };
        if (b.method === "eth_getBalance") return { json: { jsonrpc: "2.0", id: 1, result: "0x5083639f65894ddc" } };
      }
      if (url === `https://eth.blockscout.com/api/v2/addresses/${VITALIK}`) return { json: { exchange_rate: "1660.83", coin_balance: "1" } };
      if (url === `https://eth.blockscout.com/api/v2/addresses/${VITALIK}/token-balances`) {
        return {
          json: [
            {
              token: { address_hash: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: "6", exchange_rate: "0.999", symbol: "USDT", name: "Tether USD", type: "ERC-20" },
              value: "336241912",
            },
          ],
        };
      }
    });
    const out = await getAdapter("ethereum")!.fetchBalances(VITALIK.toLowerCase());
    expect(out[0]).toMatchObject({ symbol: "ETH", coingeckoId: "ethereum", contract: null, usdPrice: 1660.83 });
    expect(out[0].amount).toBeCloseTo(5.801590281237778, 12);
    expect(out[1]).toMatchObject({ symbol: "USDT", coingeckoId: "tether", amount: 336.241912 });
  });

  it("EVM: con Blockscout caído lee los tokens principales vía RPC (lotes, con respaldo) y avisa de que la lectura es parcial", async () => {
    const calls = mockFetch((url, body) => {
      if (url.includes("blockscout")) return { status: 503, text: "down" };
      if (url === "https://base-rpc.publicnode.com") return { status: 500, text: "error" };
      if (url === "https://mainnet.base.org") {
        if (Array.isArray(body)) {
          return {
            json: (body as { id: number; params: [{ to: string }] }[]).map((c) => ({
              jsonrpc: "2.0",
              id: c.id,
              // 81,816625 USDC; el resto a cero
              result: c.params[0].to === "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" ? "0x0000000000000000000000000000000000000000000000000000000004e06c31" : "0x0",
            })),
          };
        }
        return { json: { jsonrpc: "2.0", id: 1, result: "0x2b6c785ef5f3cd68" } };
      }
    });
    const error = await getAdapter("base")!.fetchBalances(VITALIK).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PartialReadError);
    expect((error as PartialReadError).message).toMatch(/^Blockscout no responde: puede haber saldos sin leer/);
    const out = (error as PartialReadError).balances;
    expect(out[0]).toMatchObject({ symbol: "ETH", usdPrice: null });
    expect(out[0].amount).toBeCloseTo(3.129, 3);
    expect(out.slice(1)).toEqual([
      { symbol: "USDC", name: "USD Coin", amount: 81.816625, coingeckoId: "usd-coin", contract: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", logoUrl: null, usdPrice: null },
    ]);
    expect(calls.some((c) => Array.isArray(c.body))).toBe(true);
  });

  it("EVM: con Blockscout caído distingue un token a cero de uno que no se ha podido leer", async () => {
    const [usdc, reverted, ...others] = EVM_TOKENS.base;
    mockFetch((url, body) => {
      if (url.includes("blockscout")) return { status: 403, text: "challenge" };
      if (!Array.isArray(body)) return { json: { jsonrpc: "2.0", id: 1, result: "0x0" } };
      return {
        json: (body as { id: number; params: [{ to: string }] }[]).map((c) => ({
          jsonrpc: "2.0",
          id: c.id,
          ...(c.params[0].to === reverted.contract ? { error: { code: 3, message: "execution reverted" } } : { result: c.params[0].to === usdc.contract ? "0xf4240" : "0x0" }),
        })),
      };
    });
    const error = await getAdapter("base")!.fetchBalances(VITALIK).catch((e: unknown) => e);
    if (!(error instanceof PartialReadError)) throw new Error("se esperaba una lectura a medias");
    expect(error.balances.map((b) => b.symbol)).toEqual(["ETH", usdc.symbol]);
    expect(others.length).toBeGreaterThan(0);
    for (const read of [usdc, ...others]) expect(error.isUnread(read.contract.toLowerCase()), read.symbol).toBe(false);
    expect(error.isUnread(reverted.contract)).toBe(true);
    expect(error.isUnread("0x000000000000000000000000000000000000dEaD")).toBe(true);
  });

  describe("lotes JSON-RPC a medias", () => {
    const AVAX_USDC = "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E";
    const AVAX_USDT = "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7";
    type Call = { id: number; params: [{ to: string }] };
    const answer = (body: unknown, reply: (to: string) => object | null) =>
      Array.isArray(body)
        ? { json: (body as Call[]).flatMap((c) => (reply(c.params[0].to) ? [{ jsonrpc: "2.0", id: c.id, ...reply(c.params[0].to) }] : [])) }
        : { json: { jsonrpc: "2.0", id: 1, result: "0x0" } };
    const good = (to: string) => ({ result: to === AVAX_USDC ? "0xf4240" : to === AVAX_USDT ? "0x1e8480" : "0x0" });

    it.each([
      ["límite de peticiones en una llamada", (to: string) => (to === AVAX_USDC ? { error: { code: -32005, message: "rate limited" } } : good(to))],
      ["una llamada sin respuesta", (to: string) => (to === AVAX_USDC ? null : good(to))],
    ])("%s: no se da por cero, se repite en el siguiente nodo", async (_case, broken) => {
      mockFetch((url, body) => answer(body, url.includes("publicnode") ? broken : good));
      const out = await getAdapter("avalanche")!.fetchBalances(VITALIK);
      expect(out.map((b) => [b.symbol, b.amount])).toEqual([["AVAX", 0], ["USDC", 1], ["USDT", 2]]);
    });

    it("si ningún nodo responde a todo, la lectura falla en vez de perder saldos en silencio", async () => {
      mockFetch((_url, body) => answer(body, (to) => (to === AVAX_USDC ? { error: { code: -32005, message: "rate limited" } } : good(to))));
      await expect(getAdapter("avalanche")!.fetchBalances(VITALIK)).rejects.toThrow(/No hemos podido leer/);
    });

    it("un contrato que rechaza la llamada no tumba la lectura de los demás", async () => {
      mockFetch((_url, body) => answer(body, (to) => (to === AVAX_USDC ? { error: { code: 3, message: "execution reverted" } } : good(to))));
      const out = await getAdapter("avalanche")!.fetchBalances(VITALIK);
      expect(out.map((b) => [b.symbol, b.amount])).toEqual([["AVAX", 0], ["USDT", 2]]);
    });
  });

  it("Solana: SOL + SPL de ambos programas; mints desconocidos sin precio", async () => {
    mockFetch((url, body) => {
      const b = body as { method: string; params: [string, { programId?: string }] };
      if (b.method === "getBalance") return { json: { jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value: 1354504516409 } } };
      if (b.method === "getTokenAccountsByOwner") {
        const program = b.params[1].programId;
        const info = (mint: string, ui: string) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { decimals: 6, uiAmountString: ui } } } } } });
        const value =
          program === "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
            ? [info("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "561.398"), info("4UAKiJ5pqdaSzUXbGETtjJ8s1HisznLZN2boCfBbNbUT", "100")]
            : [info("2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo", "12")];
        return { json: { jsonrpc: "2.0", id: 1, result: { context: { slot: 1 }, value } } };
      }
    });
    const out = await getAdapter("solana")!.fetchBalances("86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY");
    expect(out[0]).toMatchObject({ symbol: "SOL", amount: 1354.504516409, coingeckoId: "solana" });
    const syms = out.slice(1).map((b) => [b.symbol, b.coingeckoId]);
    expect(syms).toContainEqual(["USDC", "usd-coin"]);
    expect(syms).toContainEqual(["PYUSD", "paypal-usd"]);
    expect(syms).toContainEqual(["4UAK…NbUT", null]);
  });

  it("Hedera: HBAR + HTS catalogados por id de cuenta; una dirección sin cuenta tiene saldo 0", async () => {
    const calls = mockFetch((url) => {
      if (url.includes("/accounts/0.0.7290960?")) {
        return { json: { balance: { balance: 7911677920, tokens: [{ token_id: "0.0.456858", balance: 2500000 }, { token_id: "0.0.7893707", balance: 9 }] } } };
      }
    });
    const out = await getAdapter("hedera")!.fetchBalances("0.0.7290960");
    expect(out.map((b) => [b.symbol, b.amount, b.coingeckoId])).toEqual([
      ["HBAR", 79.1167792, "hedera-hashgraph"],
      ["USDC", 2.5, "usd-coin"],
    ]);
    expect(await getAdapter("hedera")!.fetchBalances(VITALIK)).toMatchObject([{ symbol: "HBAR", amount: 0 }]);
    expect(calls).toHaveLength(2);
  });

  it("Hedera: con la lista de tokens llena pide los del catálogo uno a uno", async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({ token_id: `0.0.${9_000_000 + i}`, balance: 1 }));
    mockFetch((url) => {
      if (url.includes("/tokens?token.id=0.0.456858&")) return { json: { tokens: [{ token_id: "0.0.456858", balance: 1000000 }] } };
      if (url.includes("/tokens?")) return { json: { tokens: [] } };
      return { json: { balance: { balance: 100000000, tokens: full } } };
    });
    const out = await getAdapter("hedera")!.fetchBalances("0.0.5");
    expect(out.map((b) => [b.symbol, b.amount])).toEqual([["HBAR", 1], ["USDC", 1]]);
  });

  it("Celo: el contrato que refleja CELO no se cuenta dos veces", async () => {
    mockFetch((url) => {
      if (url.endsWith("/token-balances")) {
        const token = (address_hash: string, symbol: string, decimals: string) => ({ value: "1000000000000000000", token: { address_hash, symbol, name: symbol, decimals, type: "ERC-20" } });
        return { json: [token("0x471EcE3750Da237f93B8E339c536989b8978a438", "CELO", "18"), token("0xD221812de1BD094f35587EE8E174B07B6167D9Af", "WETH", "18")] };
      }
      if (url.includes("celo-rpc")) return { json: { jsonrpc: "2.0", id: 1, result: "0xde0b6b3a7640000" } };
    });
    const out = await getAdapter("celo")!.fetchBalances(VITALIK);
    expect(out.map((b) => [b.symbol, b.amount])).toEqual([["CELO", 1], ["WETH", 1]]);
  });

  it("Ronin: su nodo no admite lotes, los tokens se piden de uno en uno", async () => {
    const calls = mockFetch((_url, body) => {
      if (Array.isArray(body)) return { status: 400, json: {} };
      const b = body as { method: string; params: [{ to: string }] };
      const axs = b.method === "eth_call" && b.params[0].to === "0x97a9107C1793BC407d6F527b77e7fff4D812bece";
      return { json: { jsonrpc: "2.0", id: 1, result: axs ? "0x1bc16d674ec80000" : "0x0" } };
    });
    const out = await getAdapter("ronin")!.fetchBalances(VITALIK);
    expect(out.map((b) => [b.symbol, b.amount])).toEqual([["RON", 0], ["AXS", 2]]);
    expect(calls.some((c) => Array.isArray(c.body))).toBe(false);
  });

  it("Dogecoin: BlockCypher limitado → Blockchair", async () => {
    mockFetch((url) => {
      if (url.includes("blockcypher")) return { status: 429, text: "limit" };
      if (url.includes("blockchair")) return { json: { data: { DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L: { address: { balance: 6223538467666 } } } } };
    });
    const [doge] = await getAdapter("dogecoin")!.fetchBalances("DH5yaieqoZN36fDVciNyRueRGvGLR3mr7L");
    expect(doge).toMatchObject({ symbol: "DOGE", amount: 62235.38467666, coingeckoId: "dogecoin" });
  });

  it("XRP: respaldo entre servidores públicos", async () => {
    const calls = mockFetch((url) => {
      if (url.includes("xrplcluster")) return { status: 502, text: "bad gateway" };
      return { json: { result: { account_data: { Balance: "1000000" }, status: "success" } } };
    });
    const [xrp] = await getAdapter("xrp")!.fetchBalances("rEb8TK3gBgk5auZkwc6sHnwrGVJH8DuaLh");
    expect(xrp.amount).toBe(1);
    expect(calls).toHaveLength(2);
  });

  it("QA: no sigue redirecciones y descarta respuestas enormes (pasa al respaldo)", async () => {
    const redirects: (RequestRedirect | undefined)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL, init?: RequestInit) => {
        redirects.push(init?.redirect);
        const url = String(input);
        if (url.startsWith("https://mempool.space")) return new Response("x".repeat(MAX_RESPONSE_BYTES + 10), { status: 200 });
        if (url.startsWith("https://blockstream.info")) return new Response(null, { status: 302, headers: { Location: "http://169.254.169.254/" } });
        return new Response("{}", { status: 404 });
      }),
    );
    await expect(getAdapter("bitcoin")!.fetchBalances("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).rejects.toThrow(/mempool\.space/);
    expect(redirects.every((r) => r === "manual")).toBe(true);
  });

  it("QA: las URLs de UTXO solo llevan la dirección validada y codificada, en hosts fijos", async () => {
    const calls = mockFetch(() => ({ json: { chain_stats: { funded_txo_sum: 0, spent_txo_sum: 0, tx_count: 0 }, mempool_stats: {} } }));
    await expect(getAdapter("bitcoin")!.fetchBalances("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa/../../evil?x=")).rejects.toThrow();
    await expect(getAdapter("litecoin")!.fetchBalances("@evil.example/LQTpS3VaYTjCr4s9Y1t5zbeY26zevf7Fb3")).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it("rechaza una dirección inválida sin hacer peticiones", async () => {
    const calls = mockFetch(() => ({ json: {} }));
    await expect(getAdapter("ethereum")!.fetchBalances("0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAeD")).rejects.toThrow(/EIP-55/);
    expect(calls).toHaveLength(0);
  });
});
