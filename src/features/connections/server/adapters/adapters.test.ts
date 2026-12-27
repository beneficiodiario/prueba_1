import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectionProvider } from "@/lib/db/schema";
import { emptyReading, mergeReading, type Income, type Reading, type Trade } from "../../model";
import { ConnectionError } from "../http";
import { signBit2me } from "./bit2me";
import { signBitvavo } from "./bitvavo";
import { adapters } from "./index";
import type { Secrets } from "./types";

/** Respuestas inventadas con el formato de la documentación oficial de cada proveedor. Ninguna clave es de verdad. */

type Reply = { status?: number; body: unknown; headers?: Record<string, string> };
type Route = Reply | ((url: URL, call: number) => Reply);

let calls: { url: URL; headers: Record<string, string> }[] = [];

function serve(routes: Record<string, Route>) {
  calls = [];
  const seen = new Map<string, number>();
  vi.stubGlobal("fetch", async (input: URL, init: RequestInit) => {
    calls.push({ url: input, headers: init.headers as Record<string, string> });
    const route = routes[input.pathname];
    const call = seen.get(input.pathname) ?? 0;
    seen.set(input.pathname, call + 1);
    if (!route) throw new Error(`Sin respuesta preparada para ${input.pathname}`);
    const { status = 200, body, headers } = typeof route === "function" ? route(input, call) : route;
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers });
  });
}

async function readAll(provider: ConnectionProvider, secrets: Secrets, since: string | null = null): Promise<Reading> {
  let reading = emptyReading();
  let cursor: string | null = null;
  for (let i = 0; i < 30; i++) {
    const page = await adapters[provider].next(secrets, cursor, since);
    reading = mergeReading(reading, page);
    if (!page.cursor) return reading;
    cursor = page.cursor;
  }
  throw new Error("La lectura no termina");
}

const trades = (reading: Reading) => reading.entries.filter((e): e is Trade => e.type === "trade");
const incomes = (reading: Reading) => reading.entries.filter((e): e is Income => e.type === "income");
const problemOf = (run: Promise<unknown>) => run.then(() => null, (e: unknown) => (e instanceof ConnectionError ? e.problem : e));

beforeEach(() => vi.useFakeTimers({ now: new Date("2026-12-20T10:00:00Z"), toFake: ["Date"] }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Trading 212", () => {
  const secrets = { key: "clave", secret: "secreto" };
  const instrument = { ticker: "ACME_US_EQ", name: "Acme Inc", isin: "US0000000019", currency: "USD" };
  const fill = (id: number, quantity: number, price: number, walletImpact: object, type = "TRADE") => ({
    order: { id, side: quantity < 0 ? "SELL" : "BUY", ticker: "ACME_US_EQ", instrument, currency: "EUR" },
    fill: { id, type, quantity, price, filledAt: "2026-03-02T15:00:00Z", walletImpact },
  });
  const base = "/api/v0/equity";

  it("lee posiciones, operaciones, dividendos e intereses", async () => {
    serve({
      [`${base}/positions`]: { body: [{ instrument, quantity: 7, averagePricePaid: 101, currentPrice: 120 }] },
      [`${base}/history/orders`]: (url) =>
        url.searchParams.get("cursor")
          ? { body: { items: [fill(3, 4, 0, {}, "STOCK_SPLIT")], nextPagePath: null } }
          : {
              body: {
                items: [
                  fill(1, 10, 100, { currency: "EUR", netValue: 921.38, fxRate: 1.0869565, taxes: [{ name: "CURRENCY_CONVERSION_FEE", quantity: -1.38, currency: "EUR" }] }),
                  fill(2, -3, 110, { currency: "EUR", netValue: 303.6, fxRate: 0.92, taxes: [] }),
                ],
                // La dirección apunta a otro servidor: solo se usa el cursor.
                nextPagePath: "https://otro.example/api/v0/equity/history/orders?limit=50&cursor=ABC",
              },
            },
      [`${base}/history/dividends`]: { body: { items: [{ reference: "d1", ticker: "ACME_US_EQ", instrument, quantity: 7, amount: 5.1, currency: "EUR", grossAmountPerShare: 1, paidOn: "2026-06-01T08:00:00Z", type: "ORDINARY" }], nextPagePath: null } },
      [`${base}/history/transactions`]: { body: { items: [{ reference: "i1", type: "INTEREST_ON_FREE_CASH", amount: 0.4, currency: "EUR", dateTime: "2026-06-02T00:00:00Z" }, { reference: "x", type: "DEPOSIT", amount: 500, currency: "EUR", dateTime: "2026-01-02T00:00:00Z" }], nextPagePath: null } },
    });
    const reading = await readAll("trading212", secrets);
    expect(trades(reading)).toEqual([
      expect.objectContaining({ ref: "fill:1", side: "buy", units: 10, price: 100, amount: 921.38, fee: 1.38, currency: "EUR", key: "US0000000019.USD" }),
      expect.objectContaining({ ref: "fill:2", side: "sell", units: 3, amount: 303.6, fee: 0 }),
    ]);
    expect(incomes(reading).map((i) => [i.ref, i.kind, i.gross])).toEqual([["dividend:d1", "dividend", 5.1], ["interest:i1", "interest", 0.4]]);
    expect(reading.holdings).toEqual([{ key: "US0000000019.USD", units: 7, cost: 101, price: 120 }]);
    expect(reading.skipped).toBe(1);
    expect(calls.every((c) => c.url.origin === "https://live.trading212.com")).toBe(true);
    expect(calls[0].headers.Authorization).toBe(`Basic ${btoa("clave:secreto")}`);
  });

  it("explica los errores y cuánto hay que esperar", async () => {
    serve({ [`${base}/account/summary`]: { status: 401, body: "" } });
    expect(await problemOf(adapters.trading212.check(secrets))).toBe("auth");
    serve({ [`${base}/positions`]: { status: 429, body: "", headers: { "x-ratelimit-reset": String(Date.now() / 1000 + 5) } } });
    await expect(adapters.trading212.next(secrets, null, null)).rejects.toMatchObject({ problem: "busy", waitMs: 5000 });
  });
});

describe("Bitvavo", () => {
  const secrets = { key: "clave", secret: "secreto" };

  it("firma como el ejemplo de la documentación", () => {
    const body = '{"market":"BTC-EUR","side":"buy","price":"5000","amount":"1.23","orderType":"limit"}';
    expect(signBitvavo("bitvavo", 1548172481125, "/v2/order", "POST", body)).toBe("44d022723a20973a18f7ee97398b9fdd405d2d019c8d39e24b8cc0dcb39ca016");
  });

  it("solo acepta claves que no pueden operar", async () => {
    const balance = { body: [] };
    serve({ "/v2/balance": balance, "/v2/ordersOpen": { status: 403, body: { errorCode: 310, error: "No permission" } } });
    expect(await problemOf(adapters.bitvavo.check(secrets))).toBeNull();
    serve({ "/v2/balance": balance, "/v2/ordersOpen": { body: [] } });
    expect(await problemOf(adapters.bitvavo.check(secrets))).toBe("trading");
    // Si no se ha podido saber, no se da por buena.
    serve({ "/v2/balance": balance, "/v2/ordersOpen": { status: 500, body: "" } });
    expect(await problemOf(adapters.bitvavo.check(secrets))).toBe("down");
    serve({ "/v2/balance": { status: 403, body: { errorCode: 311 } } });
    expect(await problemOf(adapters.bitvavo.check(secrets))).toBe("permissions");
    serve({ "/v2/balance": { status: 403, body: { errorCode: 307 } } });
    expect(await problemOf(adapters.bitvavo.check(secrets))).toBe("ip");
  });

  it("lee compras, cambios, recompensas y saldos, y no los ingresos", async () => {
    const item = (transactionId: string, type: string, rest: object) => ({ transactionId, executedAt: "2026-05-01T23:30:00.000Z", type, ...rest });
    serve({
      "/v2/balance": { body: [{ symbol: "BTC", available: "0.5", inOrder: "0.1" }, { symbol: "EUR", available: "100", inOrder: "0" }] },
      "/v2/stakingBalance": { body: [{ symbol: "BTC", amount: "0.4" }] },
      "/v2/ticker/price": { body: [{ market: "BTC-EUR", price: "60000" }] },
      "/v2/account/history": (url) =>
        url.searchParams.get("page") === "1"
          ? {
              body: {
                currentPage: 1,
                totalPages: 2,
                items: [
                  item("a", "buy", { priceCurrency: "EUR", priceAmount: "50000", sentCurrency: "EUR", sentAmount: "500", receivedCurrency: "BTC", receivedAmount: "0.01", feesCurrency: "EUR", feesAmount: "1.25" }),
                  item("b", "deposit", { receivedCurrency: "EUR", receivedAmount: "500" }),
                  item("c", "staking", { receivedCurrency: "BTC", receivedAmount: "0.0001" }),
                ],
              },
            }
          : { body: { currentPage: 2, totalPages: 2, items: [item("d", "convert_sell", { sentCurrency: "BTC", sentAmount: "0.002", receivedCurrency: "ETH", receivedAmount: "0.03" }), item("e", "margin_loan_interest", { sentCurrency: "EUR", sentAmount: "1" })] } },
    });
    const reading = await readAll("bitvavo", secrets);
    expect(trades(reading).map((t) => [t.ref, t.side, t.key, t.units, t.amount, t.fee, t.date])).toEqual([
      ["a:buy", "buy", "BTC", 0.01, 501.25, 1.25, "2026-05-02"],
      ["c:buy", "buy", "BTC", 0.0001, null, 0, "2026-05-02"],
      ["d:sell", "sell", "BTC", 0.002, null, 0, "2026-05-02"],
      ["d:buy", "buy", "ETH", 0.03, null, 0, "2026-05-02"],
    ]);
    expect(reading.holdings).toEqual([{ key: "BTC", units: 1, cost: null, price: 60000 }]);
    expect(reading.skipped).toBe(1);
    const { url, headers } = calls.at(-1)!;
    expect(headers["Bitvavo-Access-Signature"]).toBe(signBitvavo("secreto", Date.now(), `${url.pathname}${url.search}`));
  });
});

describe("Bit2Me", () => {
  const secrets = { key: "clave", secret: "secreto" };
  const leg = (currency: string, amount: string, euros: string) => ({ currency, amount, class: "pocket", rate: { value: euros, pair: { base: currency, quote: "EUR" } } });

  it("firma como el ejemplo de la documentación", () => {
    expect(signBit2me("example_secret_do_not_use_in_production", 1687155308, "/v1/trading/wallet/balance")).toBe(
      "IgazRn9MPHcJjAfhrVHzI46U9iIDb7qbXYcTIN+9vrktJ6M4rET7WH+wasF+/8Thp9tzjkWaFCL8ASSzlY4D8g==",
    );
  });

  it("junta el monedero, Pro y Earn", async () => {
    const wallet = { purchase: [{ id: "p1", date: "2026-02-01T10:00:00Z", completedAt: "2026-02-01T10:00:05Z", origin: leg("EUR", "100.00", "1"), destination: leg("BTC", "0.00198", "50000") }], sell: [{ id: "s1", date: "2026-03-01T10:00:00Z", origin: leg("BTC", "0.001", "60000"), destination: leg("EUR", "59.4", "1") }], swap: [{ id: "w1", date: "2026-04-01T10:00:00Z", origin: leg("BTC", "0.0005", "60000"), destination: leg("ETH", "0.0099", "3000") }] };
    serve({
      "/v1/wallet/pocket": { body: [{ id: "1", currency: "BTC", balance: "0.00048", blockedBalance: "0" }, { id: "2", currency: "EUR", balance: "3", blockedBalance: "0" }] },
      "/v1/trading/wallet/balance": { body: [{ currency: "BTC", balance: 0.24, blockedBalance: 0 }] },
      "/v2/earn/wallets": { body: { data: [{ walletId: "e1", currency: "ETH", balance: "0.01" }], total: 1 } },
      "/v3/wallet/transaction": (url) => ({ body: { data: wallet[url.searchParams.get("operation") as keyof typeof wallet], pageInfo: { endCursor: "z", hasNextPage: false } } }),
      "/v1/trading/trade": { body: { data: [{ id: "t1", orderId: "o", side: "buy", symbol: "BTC/EUR", amount: "0.24", amountCurrency: "BTC", price: "65000", priceCurrency: "EUR", cost: "15600", costEuro: "15600", feeAmount: "15.6", feeCurrency: "EUR", createdAt: "2026-05-07T14:09:02.310Z" }], total: 1 } },
      "/v1/earn/wallets/e1/movements": { body: { data: [{ movementId: "m1", type: "reward", amount: { currency: "ETH", value: "0.0001" }, netAmount: { currency: "ETH", value: "0.000081" }, convertedAmount: { currency: "EUR", value: "0.3" }, createdAt: "2026-07-15T11:20:52Z" }, { movementId: "m2", type: "deposit", amount: { currency: "ETH", value: "0.0099" }, createdAt: "2026-07-14T11:20:52Z" }], total: 2 } },
    });
    const reading = await readAll("bit2me", secrets);
    const found = trades(reading).map((t) => [t.ref, t.side, t.key, t.units, Number(t.amount?.toFixed(2)), Number(t.fee.toFixed(2)), t.currency]);
    expect(found).toEqual([
      ["p1:buy", "buy", "BTC", 0.00198, 100, 1, "EUR"],
      ["s1:sell", "sell", "BTC", 0.001, 59.4, 0.6, "EUR"],
      ["w1:sell", "sell", "BTC", 0.0005, 29.7, 0, "EUR"],
      ["w1:buy", "buy", "ETH", 0.0099, 29.7, 0, "EUR"],
      ["pro:t1:buy", "buy", "BTC", 0.24, 15615.6, 15.6, "EUR"],
      ["earn:m1:buy", "buy", "ETH", 0.000081, 0.24, 0, "EUR"],
    ]);
    expect(reading.holdings).toEqual([{ key: "BTC", units: 0.24048, cost: null, price: null }, { key: "ETH", units: 0.01, cost: null, price: null }]);
    expect(calls.every((c) => c.url.origin === "https://gateway.bit2me.com")).toBe(true);
  });

  it("deja de pasar páginas al llegar a lo que ya se leyó", async () => {
    const row = (id: string, date: string) => ({ id, date, origin: leg("EUR", "10", "1"), destination: leg("BTC", "0.0002", "50000") });
    serve({ "/v3/wallet/transaction": { body: { data: [row("n", "2026-12-01T00:00:00Z"), row("v", "2026-10-01T00:00:00Z")], pageInfo: { endCursor: "z", hasNextPage: true } } } });
    const page = await adapters.bit2me.next(secrets, JSON.stringify({ step: "purchase", at: null, until: "2026-12-20T10:00:00Z" }), "2026-11-01");
    expect(JSON.parse(page.cursor!)).toMatchObject({ step: "sell", at: null });
  });
});

describe("Indexa Capital", () => {
  const secrets = { token: "clave" };
  const instrument = { isin_code: "IE0000000014", name: "Fondo Inventado Mundial", identifier_name: "ISIN", dgs_code: "" };
  const row = (reference: string, operation_type: string, rest: object = {}) => ({ account_number: "ABCD1234", reference, date: "2026-02-04", value_date: "2026-02-03 00:00:00", currency: "EUR", titles: 10, price: 20, amount: 200, status: "closed", operation_type, instrument, transfer: [], ...rest });

  it("lee cada cuenta propia, con suscripciones, reembolsos y traspasos", async () => {
    serve({
      "/users/me": { body: { document: "dato personal", accounts: [{ account_number: "ABCD1234", status: "active", type: "mutual" }, { account_number: "OTRA9999", status: "active", type: "mutual" }], accounts_relations: [{ account_number: "ABCD1234", relation: "owner" }, { account_number: "OTRA9999", relation: "guest" }] } },
      "/accounts/ABCD1234/portfolio": { body: { instrument_accounts: [{ positions: [{ instrument, titles: 14, price: 21, amount: 294 }] }] } },
      "/accounts/ABCD1234/instrument-transactions": {
        body: [
          row("1", "SUSCRIPCIÓN FONDOS INVERSIÓN"),
          row("2", "REEMBOLSO FONDOS INVERSIÓN", { titles: -1, amount: -20 }),
          row("3", "CUALQUIER NOMBRE", { transfer: { direction: "incoming" }, titles: 5, amount: 100 }),
          row("4", "COMISIÓN TRASPASO FONDO", { titles: 0, amount: 1 }),
          row("5", "OPERACIÓN DESCONOCIDA"),
        ],
      },
    });
    const reading = await readAll("indexa", secrets);
    expect(trades(reading).map((t) => [t.ref, t.side, t.units, t.amount, t.transfer ?? false])).toEqual([
      ["ABCD1234:1:IE0000000014.EUR:buy", "buy", 10, 200, false],
      ["ABCD1234:2:IE0000000014.EUR:sell", "sell", 1, 20, false],
      ["ABCD1234:3:IE0000000014.EUR:buy", "buy", 5, 100, true],
    ]);
    expect(reading.skipped).toBe(1);
    expect(reading.holdings).toEqual([{ key: "IE0000000014.EUR", units: 14, cost: null, price: 21 }]);
    expect(calls.some((c) => c.url.pathname.includes("OTRA9999"))).toBe(false);
    expect(JSON.stringify(reading)).not.toContain("dato personal");
  });

  it("una clave que no vale", async () => {
    serve({ "/users/me": { status: 403, body: { code: 403, message: "Authentication error" } } });
    expect(await problemOf(adapters.indexa.check(secrets))).toBe("auth");
  });
});

describe("Interactive Brokers", () => {
  const secrets = { token: "123456", query: "987" };
  const base = "/AccountManagement/FlexWebService";
  const accepted = { body: `<FlexStatementResponse timestamp="20 December, 2026"><Status>Success</Status><ReferenceCode>555</ReferenceCode><url>https://otro.example/recoger</url></FlexStatementResponse>` };
  const failed = (code: number) => ({ body: `<FlexStatementResponse timestamp="x"><Status>Fail</Status><ErrorCode>${code}</ErrorCode><ErrorMessage>texto</ErrorMessage></FlexStatementResponse>` });
  const report = (inside: string) => ({ body: `<FlexQueryResponse queryName="Velora" type="AF"><FlexStatements count="1"><FlexStatement accountId="U0000001">${inside}</FlexStatement></FlexStatements></FlexQueryResponse>` });
  const full = `<Trades>
    <Trade accountId="U0000001" currency="USD" assetCategory="STK" symbol="ACME" description="ACME &amp; CO" conid="1" isin="US0000000019" tradeID="11" tradeDate="20261105" quantity="10" tradePrice="100" multiplier="1" ibCommission="-1" ibCommissionCurrency="USD" netCash="-1001" buySell="BUY" levelOfDetail="EXECUTION" />
    <Trade accountId="U0000001" currency="USD" assetCategory="STK" symbol="ACME" conid="1" isin="US0000000019" tradeDate="20261105" quantity="10" tradePrice="100" buySell="BUY" levelOfDetail="ORDER" />
    <Trade currency="USD" assetCategory="STK" symbol="ACME" conid="1" isin="US0000000019" tradeID="12" tradeDate="20261110" quantity="-4" tradePrice="110" multiplier="1" ibCommission="-1" ibCommissionCurrency="USD" netCash="439" buySell="SELL" levelOfDetail="EXECUTION" />
    <Trade currency="USD" assetCategory="CASH" symbol="EUR.USD" tradeID="13" tradeDate="20261101" quantity="1000" tradePrice="1.1" buySell="BUY" levelOfDetail="EXECUTION" />
    <Trade currency="USD" assetCategory="OPT" symbol="ACME C" tradeID="14" tradeDate="20261101" quantity="1" tradePrice="2" buySell="BUY" levelOfDetail="EXECUTION" />
  </Trades><CashTransactions>
    <CashTransaction accountId="U0000001" currency="USD" symbol="ACME" conid="1" isin="US0000000019" settleDate="20261115" amount="10" type="Dividends" levelOfDetail="DETAIL" />
    <CashTransaction accountId="U0000001" currency="USD" symbol="ACME" conid="1" isin="US0000000019" settleDate="20261115" amount="-1.5" type="Withholding Tax" levelOfDetail="DETAIL" />
    <CashTransaction accountId="U0000001" currency="EUR" settleDate="20261103" amount="0.75" type="Broker Interest Received" levelOfDetail="DETAIL" />
    <CashTransaction accountId="U0000001" currency="EUR" settleDate="20261102" amount="1000" type="Deposits/Withdrawals" levelOfDetail="DETAIL" />
  </CashTransactions><OpenPositions><OpenPosition currency="USD" assetCategory="STK" symbol="ACME" conid="1" isin="US0000000019" position="6" markPrice="120" costBasisPrice="100.1" levelOfDetail="SUMMARY" /></OpenPositions>`;

  it("pide el informe, lo recoge y sigue hacia atrás hasta un año vacío", async () => {
    serve({ [`${base}/SendRequest`]: accepted, [`${base}/GetStatement`]: (_url, call) => (call === 0 ? report(full) : report("<Trades></Trades>")) });
    const reading = await readAll("ibkr", secrets);
    expect(trades(reading).map((t) => [t.ref, t.side, t.units, t.amount, t.fee, t.date])).toEqual([
      ["trade:11", "buy", 10, 1001, 1, "2026-11-05"],
      ["trade:12", "sell", 4, 439, 1, "2026-11-10"],
    ]);
    expect(incomes(reading).map((i) => [i.kind, i.gross, i.originTax, i.date])).toEqual([["dividend", 10, 1.5, "2026-11-15"], ["interest", 0.75, 0, "2026-11-03"]]);
    expect(reading.holdings).toEqual([{ key: "US0000000019.USD", units: 6, cost: 100.1, price: 120 }]);
    expect(reading.instruments[0].name).toBe("ACME & CO");
    expect(reading.skipped).toBe(1);
    expect(calls.map((c) => c.url.origin)).toEqual(Array(4).fill("https://ndcdyn.interactivebrokers.com"));
    expect(Object.fromEntries(calls[2].url.searchParams)).toMatchObject({ fd: "20241220", td: "20251219" });
  });

  it("traduce sus errores", async () => {
    for (const [code, problem] of [[1012, "expired"], [1013, "ip"], [1014, "setup"], [1015, "auth"]] as const) {
      serve({ [`${base}/SendRequest`]: failed(code) });
      expect(await problemOf(adapters.ibkr.check(secrets)), String(code)).toBe(problem);
    }
    serve({ [`${base}/GetStatement`]: failed(1019) });
    await expect(adapters.ibkr.next(secrets, JSON.stringify({ back: 0, reference: "555" }), null)).rejects.toMatchObject({ problem: "busy" });
    serve({ [`${base}/GetStatement`]: { body: '"ClientAccountID","CurrencyPrimary"\n' } });
    expect(await problemOf(adapters.ibkr.next(secrets, JSON.stringify({ back: 0, reference: "555" }), null))).toBe("setup");
  });
});
