import { afterEach, describe, expect, it, vi } from "vitest";
import { PartialReadError, getAdapter, type TokenBalance } from "./index";
import { resetCircuitBreakers } from "./http";
import { readHyperCore } from "./hypercore";
import { EVM_TOKENS } from "./tokens";

/** Dirección inventada: ninguna de estas pruebas sale a la red. */
const USER = "0x1111111111111111111111111111111111111111";

const MARKET = [
  {
    tokens: [
      { index: 0, name: "USDC", evmContract: { address: "0x6b9e773128f453f5c2c60935ee2de2cbc5390a24" } },
      { index: 119, name: "STHYPE", evmContract: { address: "0x94e8396e0869c9f2200760af0621afd240e1cf38" } },
      { index: 150, name: "HYPE", evmContract: null },
      { index: 197, name: "UBTC", evmContract: { address: "0x9fdbda0a5e284c32744d2f17ee5c74b284993463" } },
      { index: 512, name: "TREAD", evmContract: null },
      { index: 734, name: "MAX", evmContract: null },
    ],
    universe: [
      { name: "@107", tokens: [150, 0] },
      { name: "@142", tokens: [197, 0] },
      { name: "@512", tokens: [512, 0] },
      { name: "@734", tokens: [734, 0] },
    ],
  },
  // Como en la API real: en otro orden que los pares y con mercados que no están en la lista.
  [
    { coin: "@999", markPx: "123", dayNtlVlm: "9000000" },
    { coin: "@734", markPx: "0.0000001", dayNtlVlm: "0.0" },
    { coin: "@512", markPx: "1.5", dayNtlVlm: "268000" },
    { coin: "@142", markPx: "45000", dayNtlVlm: "25000000" },
    { coin: "@107", markPx: "65", dayNtlVlm: "28000000" },
  ],
];

type InfoBody = { type: string; dex?: string };

/** API `info` de una cuenta en modo normal; cada test cambia lo que necesita. */
function account(over: Record<string, unknown> = {}) {
  const replies: Record<string, unknown> = {
    userAbstraction: "default",
    spotClearinghouseState: { balances: [] },
    spotMetaAndAssetCtxs: MARKET,
    userVaultEquities: [],
    delegatorSummary: { delegated: "0.0", undelegated: "0.0", totalPendingWithdrawal: "0.0", nPendingWithdrawals: 0 },
    perpDexs: [null, { name: "xyz" }, { name: "flx" }],
    ...over,
  };
  const perps: Record<string, string> = { "": "0.0", xyz: "0.0", flx: "0.0", ...(over.perps as Record<string, string> | undefined) };
  return ({ type, dex }: InfoBody): unknown => (type === "clearinghouseState" ? { marginSummary: { accountValue: perps[dex ?? ""] } } : replies[type]);
}

/** Sustituye fetch: la API de HyperCore y, para el lector completo, el nodo de HyperEVM. */
function mockHyperliquid(info: (body: InfoBody) => unknown, evmBalances: Record<string, string> = {}) {
  const infoCalls: InfoBody[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as unknown;
      if (String(input) === "https://api.hyperliquid.xyz/info") {
        infoCalls.push(body as InfoBody);
        const json = info(body as InfoBody);
        return json === undefined ? new Response("down", { status: 503 }) : new Response(JSON.stringify(json));
      }
      const one = (c: { id: number; method: string; params: [{ to: string }] }) => ({
        jsonrpc: "2.0",
        id: c.id,
        result: c.method === "eth_getBalance" ? "0x1bc16d674ec80000" : (evmBalances[c.params[0].to] ?? "0x0"),
      });
      return new Response(JSON.stringify(Array.isArray(body) ? body.map(one) : one(body as Parameters<typeof one>[0])));
    }),
  );
  return infoCalls;
}

const brief = (balances: TokenBalance[]) => balances.map((b) => [b.symbol, b.name, b.amount]);

afterEach(() => {
  vi.unstubAllGlobals();
  resetCircuitBreakers();
});

describe("HyperCore", () => {
  it("modo normal: spot, perpetuos de todos los dex, vaults y staking, cada uno con su etiqueta", async () => {
    mockHyperliquid(
      account({
        spotClearinghouseState: { balances: [{ coin: "USDC", token: 0, total: "100.5", hold: "40.0" }, { coin: "HYPE", token: 150, total: "2.0", hold: "0.0" }] },
        perps: { "": "1000.25", xyz: "300.0", flx: "0.5" },
        userVaultEquities: [{ vaultAddress: USER, equity: "50.0" }, { vaultAddress: USER, equity: "25.0" }],
        delegatorSummary: { delegated: "100.0", undelegated: "20.0", totalPendingWithdrawal: "1.5", nPendingWithdrawals: 1 },
      }),
    );
    const out = (await readHyperCore(USER)).balances;
    expect(brief(out)).toEqual([
      ["USDC", "En el exchange (HyperCore)", 100.5],
      ["HYPE", "En el exchange (HyperCore)", 2],
      ["USDC", "En perpetuos (HyperCore)", 1300.75],
      ["USDC", "En vaults (HyperCore)", 75],
      ["HYPE", "En staking (HyperCore)", 121.5],
    ]);
    expect(out.map((b) => b.coingeckoId)).toEqual(["usd-coin", "hyperliquid", "usd-coin", "usd-coin", "hyperliquid"]);
    // Cada apartado es una fila propia y ninguna se confunde con la moneda nativa (contract null).
    expect(new Set(out.map((b) => b.contract)).size).toBe(out.length);
    expect(out.every((b) => b.contract?.startsWith("hypercore:"))).toBe(true);
  });

  it.each(["unifiedAccount", "portfolioMargin"])("%s: el margen de perpetuos ya está en el saldo spot y no se suma otra vez", async (mode) => {
    const calls = mockHyperliquid(
      account({ userAbstraction: mode, spotClearinghouseState: { balances: [{ coin: "USDC", token: 0, total: "176778.0" }] }, perps: { "": "176778.0" } }),
    );
    expect(brief((await readHyperCore(USER)).balances)).toEqual([["USDC", "En el exchange (HyperCore)", 176_778]]);
    expect(calls.some((c) => c.type === "clearinghouseState")).toBe(false);
  });

  it("portfolio margin: un préstamo es un saldo negativo con su propia etiqueta", async () => {
    mockHyperliquid(
      account({
        userAbstraction: "portfolioMargin",
        spotClearinghouseState: { balances: [{ coin: "UBTC", token: 197, total: "5.0" }, { coin: "USDC", token: 0, total: "-181996.45" }] },
      }),
    );
    expect(brief((await readHyperCore(USER)).balances)).toEqual([
      ["UBTC", "En el exchange (HyperCore)", 5],
      ["USDC", "Préstamo (HyperCore)", -181_996.45],
    ]);
  });

  it("precios: id de CoinGecko por contrato oficial, el del exchange si no hay id y nada si apenas se negocia", async () => {
    const balances = ["UBTC:197", "STHYPE:119", "TREAD:512", "MAX:734", "NUEVO:9999"].map((x) => ({ coin: x.split(":")[0], token: Number(x.split(":")[1]), total: "1.0" }));
    mockHyperliquid(account({ spotClearinghouseState: { balances } }));
    expect((await readHyperCore(USER)).balances.map((b) => [b.symbol, b.coingeckoId, b.usdPrice])).toEqual([
      ["UBTC", "unit-bitcoin", 45_000],
      ["STHYPE", "staked-hype-shares", null],
      ["TREAD", null, 1.5],
      ["MAX", null, null],
      ["NUEVO", null, null],
    ]);
  });

  it("falla antes que dar un total a medias: parte caída, dato ilegible o modo de cuenta desconocido", async () => {
    for (const over of [{ delegatorSummary: undefined }, { userVaultEquities: [{ equity: "?" }] }, { perps: { xyz: "" } }, { userAbstraction: "modoNuevo" }]) {
      mockHyperliquid(account(over));
      await expect(readHyperCore(USER), JSON.stringify(over)).rejects.toThrow();
    }
  });
});

describe("lector de HyperEVM", () => {
  const KHYPE = "0xfD739d4e423301CE9385c1fb8850539D657C296D";

  it("suma lo que hay en la EVM y en el exchange, sin mezclar el HYPE nativo con el de HyperCore", async () => {
    mockHyperliquid(account({ spotClearinghouseState: { balances: [{ coin: "HYPE", token: 150, total: "3.0" }] } }), { [KHYPE]: "0xde0b6b3a7640000" });
    const out = await getAdapter("hyperevm")!.fetchBalances(USER);
    expect(out.map((b) => [b.symbol, b.contract, b.amount])).toEqual([
      ["HYPE", null, 2],
      ["kHYPE", KHYPE, 1],
      ["HYPE", "hypercore:spot:150", 3],
    ]);
  });

  it("el precio del exchange respalda a los saldos de la EVM aunque la cuenta no tenga nada en HyperCore", async () => {
    mockHyperliquid(account(), { "0x9FDBdA0A5e284c32744D2f17Ee5c74B284993463": "0x5f5e100", [KHYPE]: "0xde0b6b3a7640000" });
    const out = await getAdapter("hyperevm")!.fetchBalances(USER);
    expect(out.map((b) => [b.symbol, b.amount, b.usdPrice])).toEqual([["HYPE", 2, 65], ["kHYPE", 1, null], ["UBTC", 1, 45_000]]);
  });

  it("si HyperCore no responde avisa de que la lectura es parcial y conserva lo leído en la EVM", async () => {
    mockHyperliquid(() => undefined);
    const error = await getAdapter("hyperevm")!.fetchBalances(USER).catch((e: unknown) => e);
    if (!(error instanceof PartialReadError)) throw new Error("se esperaba una lectura a medias");
    expect(error).toMatchObject({ message: expect.stringMatching(/^Hyperliquid no responde/), balances: [{ symbol: "HYPE", amount: 2 }] });
    // Solo queda sin leer lo del exchange: kHYPE está a cero de verdad.
    expect(["hypercore:spot:150", "hypercore:perps", "hypercore:vaults", "hypercore:staking", KHYPE].map(error.isUnread)).toEqual([true, true, true, true, false]);
  });

  it("wstHYPE no se lee: es el mismo saldo que stHYPE y se contaría dos veces", () => {
    const contracts = EVM_TOKENS.hyperevm.map((t) => t.contract.toLowerCase());
    expect(contracts).toContain("0xffaa4a3d97fe9107cef8a3f48c069f577ff76cc1");
    expect(contracts).not.toContain("0x94e8396e0869c9f2200760af0621afd240e1cf38");
  });
});
