import { describe, expect, it } from "vitest";
import type { Income, Trade } from "../model";
import { joinFiles, readBrokerText } from "./read-file";
import type { BrokerFile } from "./table";

/** Archivos inventados con las cabeceras y los formatos de los de verdad (en cada lector está de dónde salen). */

const read = (lines: string[]) => {
  const file = readBrokerText(lines.join("\r\n"));
  if (!file) throw new Error("No se reconoce el archivo");
  return file;
};
const trades = ({ reading }: BrokerFile) => reading.entries.filter((e): e is Trade => e.type === "trade").map((t) => [t.key, t.side, t.date, t.units, t.price, Number(t.amount?.toFixed(4)), Number(t.fee.toFixed(4)), t.currency]);
const incomes = ({ reading }: BrokerFile) => reading.entries.filter((e): e is Income => e.type === "income").map((i) => [i.key, i.kind, i.date, Number(i.gross.toFixed(4)), Number(i.originTax.toFixed(4)), Number(i.spainTax.toFixed(4)), i.currency]);
const refs = ({ reading }: BrokerFile) => reading.entries.map((e) => e.ref);

const UUID = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

describe("Trading 212", () => {
  const recent = [
    "\ufeffAction,Time (UTC),ISIN,Ticker,Name,Notes,ID,No. of shares,Price / share,Currency (Price / share),Exchange rate,Result,Currency (Result),Total,Currency (Total),Withholding tax,Currency (Withholding tax),Currency conversion fee,Currency (Currency conversion fee)",
    'Market buy,2026-03-10 23:30:03+00:00,US0000000019,ACME,"Acme, Inc",,EOF1,2.0000000000,100.0000000000,USD,1.10000,,,182.09,"EUR",,,0.27,"EUR"',
    'Limit sell,2026-04-12 15:01:22.100,US0000000019,ACME,"Acme, Inc",,EOF2,1.0000000000,110.0000000000,USD,1.10000,8.80,"EUR",99.85,"EUR",,,0.15,"EUR"',
    'Dividend (Ordinary),2026-05-15 09:00:00,US0000000019,ACME,"Acme, Inc",,,1.0000000000,0.850000,USD,Not available,,,0.77,"EUR",0.15,USD,,',
    'Interest on cash,2026-05-16 01:00:00+00:00,,,,Interest on cash,i1,,,,,,,0.12,"EUR",,,,',
    'Deposit,2026-01-02 08:00:00+00:00,,,,Bank Transfer,x1,,,,,,,500.00,"EUR",,,,',
    'Spin off,2026-06-02 08:00:00+00:00,US0000000027,HIJA,Hija,,s1,1,10,USD,1.1,,,9.09,"EUR",,,,',
  ];

  it("lee compras, ventas, dividendos e intereses", () => {
    const file = read(recent);
    expect(file).toMatchObject({ broker: "trading212", source: "file-trading212" });
    expect(trades(file)).toEqual([
      ["US0000000019.USD", "buy", "2026-03-11", 2, 100, 182.09, 0.27, "EUR"],
      ["US0000000019.USD", "sell", "2026-04-12", 1, 110, 99.85, 0.15, "EUR"],
    ]);
    // Lo retenido va en dólares: 0,15 al cambio de lo que se cobró.
    expect(incomes(file)).toEqual([["US0000000019.USD", "dividend", "2026-05-15", 0.9059, 0.1359, 0, "EUR"], ["cash", "interest", "2026-05-16", 0.12, 0, 0, "EUR"]]);
    expect(file.reading.skipped).toBe(1);
  });

  it("también los archivos antiguos, con la moneda en la cabecera y en peniques", () => {
    const file = read([
      "Action,Time,ISIN,Ticker,Name,No. of shares,Price / share,Currency (Price / share),Exchange rate,Result (EUR),Total (EUR),Withholding tax,Currency (Withholding tax),Stamp duty reserve tax (EUR),Notes,ID",
      "Market buy,2021-03-10 14:30:03,GB0000000014,LON,Londres plc,100,250.00,GBX,0.85,,295.59,,,1.47,,EOF9",
    ]);
    expect(trades(file)).toEqual([["GB0000000014.GBX", "buy", "2021-03-10", 100, 250, 295.59, 1.47, "EUR"]]);
  });

  it("junta varios años sin repetir los que se pisan", () => {
    const joined = joinFiles([read(recent), read(recent)])!;
    expect(new Set(refs(joined)).size).toBe(4);
    expect(joinFiles([read(recent), { ...read(recent), source: "file-degiro" }])).toBeNull();
  });
});

describe("Bitvavo", () => {
  it("lee compras, ventas y recompensas, con la comisión ya dentro del importe", () => {
    const file = read([
      "Timezone,Date,Time,Type,Currency,Amount,Quote Currency,Quote Price,Received / Paid Currency,Received / Paid Amount,Fee currency,Fee amount,Status,Transaction ID,Address",
      `Europe/Amsterdam,2026-01-10,09:00:00,deposit,EUR,500,,,,,,,Completed,${UUID(1)},`,
      `Europe/Amsterdam,2026-01-10,11:36:46.620,buy,ETH,0.1,EUR,2000,EUR,-200.5,EUR,0.5,Completed,${UUID(2)},`,
      `Europe/Amsterdam,2026-02-10,23:59:01.004,sell,ETH,-0.05,EUR,2200,EUR,109.72,EUR,0.28,Completed,${UUID(3)},`,
      `Europe/Amsterdam,2026-02-11,03:00:00,staking,ETH,1e-05,,,,,,,Distributed,${UUID(4)},`,
      `Europe/Amsterdam,2026-02-12,03:00:00,buy,ETH,0.1,EUR,2000,EUR,-200.5,EUR,0.5,Canceled,${UUID(5)},`,
      `UTC,2026-02-12,23:30:00,buy,ETH,1,USDC,2500,USDC,-2505,USDC,5,Completed,${UUID(6)},`,
    ]);
    expect(trades(file)).toEqual([
      ["ETH", "buy", "2026-01-10", 0.1, 2000, 200.5, 0.5, "EUR"],
      ["ETH", "sell", "2026-02-10", 0.05, 2200, 109.72, 0.28, "EUR"],
      ["ETH", "buy", "2026-02-11", 0.00001, null, NaN, 0, "EUR"],
      // Pagar con USDC es vender USDC y comprar ETH.
      ["USDC", "sell", "2026-02-13", 2505, null, 2505, 0, "USD"],
      ["ETH", "buy", "2026-02-13", 1, null, 2505, 5, "USD"],
    ]);
  });
});

describe("Trade Republic", () => {
  it("suma la comisión, junta las correcciones y no mira lo que no es inversión", () => {
    const row = (cells: string[]) => cells.map((c) => `"${c}"`).join(",");
    const file = read([
      row(["datetime", "date", "account_type", "category", "type", "asset_class", "name", "symbol", "shares", "price", "amount", "fee", "tax", "currency", "original_amount", "original_currency", "fx_rate", "description", "transaction_id", "counterparty_name", "counterparty_iban", "payment_reference", "mcc_code"]),
      row(["2026-03-06T10:20:05.865123Z", "2026-03-06", "DEFAULT", "TRADING", "BUY", "STOCK", "Acme", "US0000000019", "2.0", "25.5", "-51.00", "-1.00", "", "EUR", "", "", "", "Buy trade", UUID(1), "", "", "", ""]),
      row(["2026-03-20T09:10:11.120Z", "2026-03-20", "DEFAULT", "TRADING", "SELL", "STOCK", "Acme", "US0000000019", "-1.0", "30.0", "30.00", "-1.00", "-0.80", "EUR", "", "", "", "Sell trade", UUID(2), "", "", "", ""]),
      row(["2026-03-21T09:10:11.120Z", "2026-03-21", "DEFAULT", "TRADING", "BUY", "CRYPTO", "Bitcoin", "BTC", "0.001", "60000", "-60.00", "-1.00", "", "EUR", "", "", "", "Buy trade", UUID(3), "", "", "", ""]),
      row(["2026-03-28T12:43:11.375Z", "2026-03-28", "DEFAULT", "CASH", "DIVIDEND", "STOCK", "Acme", "US0000000019", "1.0", "", "8.80", "", "-1.32", "EUR", "10.00", "USD", "0.88", "Cash Dividend", UUID(4), "", "", "", ""]),
      row(["2026-03-28T13:43:11.375Z", "2026-03-28", "DEFAULT", "CASH", "DIVIDEND", "STOCK", "Acme", "US0000000019", "1.0", "", "-0.80", "", "0.12", "EUR", "", "", "", "Correction", UUID(5), "", "", "", ""]),
      row(["2026-04-01T08:00:00.000Z", "2026-04-01", "DEFAULT", "CASH", "INTEREST_PAYMENT", "", "", "", "", "", "2.50", "", "", "EUR", "", "", "", "Interest", UUID(6), "", "", "", ""]),
      row(["2026-04-01T09:00:00.000Z", "2026-04-01", "DEFAULT", "CASH", "CUSTOMER_INPAYMENT", "", "", "", "", "", "50.50", "-0.50", "", "EUR", "", "", "", "Card top up", UUID(7), "", "", "", ""]),
      row(["2026-04-02T09:00:00.000Z", "2026-04-02", "DEFAULT", "TRADING", "BUY", "DERIVATIVE", "Turbo", "DE0000000019", "1", "5", "-5", "-1", "", "EUR", "", "", "", "Buy trade", UUID(8), "", "", "", ""]),
      row(["2026-04-03T09:00:00.000Z", "2026-04-03", "DEFAULT", "CORPORATE_ACTION", "SPLIT", "STOCK", "Acme", "US0000000019", "9", "", "", "", "", "EUR", "", "", "", "Split", UUID(9), "", "", "", ""]),
    ]);
    expect(trades(file)).toEqual([
      ["US0000000019.EUR", "buy", "2026-03-06", 2, 25.5, 52, 1, "EUR"],
      ["US0000000019.EUR", "sell", "2026-03-20", 1, 30, 29, 1, "EUR"],
      ["BTC", "buy", "2026-03-21", 0.001, 60000, 61, 1, "EUR"],
    ]);
    expect(incomes(file)).toEqual([["US0000000019.EUR", "dividend", "2026-03-28", 8, 1.2, 0, "EUR"], ["cash", "interest", "2026-04-01", 2.5, 0, 0, "EUR"]]);
    expect(file.reading.skipped).toBe(1);
  });
});

describe("DEGIRO", () => {
  const header = "Fecha,Hora,Producto,ISIN,Bolsa de referencia,Centro de ejecución,Número,Precio,,Valor local,,Valor EUR,Tipo de cambio,Comisión AutoFX,Costes de transacción y/o externos EUR,Total EUR,ID Orden,";

  it("lee las transacciones en español, con coma decimal", () => {
    const file = read([
      header,
      `16-03-2026,10:15,ACME SA,ES0000000018,MAD,XMAD,-10,"20,0000",EUR,"200,00",EUR,"200,00",,"0,00","-2,00","198,00",,${UUID(1)}`,
      `10-03-2026,15:31,ACME INC,US0000000019,NDQ,XNAS,1.000,"110,0000",USD,"-110000,00",USD,"-100000,00","1,1000","-250,00","-2,00","-100252,00",,${UUID(2)}`,
      // Dos partes iguales de la misma orden, en el mismo minuto.
      `09-03-2026,15:31,ACME INC,US0000000019,NDQ,XNAS,1,"110,0000",USD,"-110,00",USD,"-100,00","1,1000","-0,25",,"-100,25",,${UUID(3)}`,
      `09-03-2026,15:31,ACME INC,US0000000019,NDQ,XNAS,1,"110,0000",USD,"-110,00",USD,"-100,00","1,1000","-0,25",,"-100,25",,${UUID(3)}`,
      // No cuadra: fuera.
      `08-03-2026,15:31,ACME INC,US0000000019,NDQ,XNAS,2,"110,0000",USD,"-110,00",USD,"-100,00","1,1000","-0,25",,"-100,25",,${UUID(4)}`,
    ]);
    expect(file.part).toBe("trades");
    expect(trades(file)).toEqual([
      ["ES0000000018.EUR", "sell", "2026-03-16", 10, 20, 198, 2, "EUR"],
      ["US0000000019.USD", "buy", "2026-03-10", 1000, 110, 100252, 252, "EUR"],
      ["US0000000019.USD", "buy", "2026-03-09", 1, 110, 100.25, 0.25, "EUR"],
      ["US0000000019.USD", "buy", "2026-03-09", 1, 110, 100.25, 0.25, "EUR"],
    ]);
    expect(new Set(refs(file)).size).toBe(4);
    expect(file.reading.skipped).toBe(1);
  });

  it("y las antiguas y en inglés, con punto y la moneda aparte", () => {
    const old = read(["Fecha,Hora,Producto,ISIN,Bolsa de,Centro de ejecución,Número,Precio,,Valor local,,Valor,,Tipo de cambio,Costes de transacción,,Total,,ID Orden", `16-03-2024,10:15,ACME SA,ES0000000018,MAD,XMAD,10,20.0000,EUR,-200.00,EUR,-200.00,EUR,,-2.00,EUR,-202.00,EUR,${UUID(3)}`]);
    const english = read(["Date,Time,Product,ISIN,Reference exchange,Venue,Quantity,Price,,Local value,,Value EUR,Exchange rate,AutoFX Fee,Transaction and/or third party fees EUR,Total EUR,Order ID,", `16-03-2024,10:15,ACME SA,ES0000000018,MAD,XMAD,10,20.0000,EUR,-200.00,EUR,-200.00,,0.00,-2.00,-202.00,,${UUID(3)}`]);
    const expected = [["ES0000000018.EUR", "buy", "2024-03-16", 10, 20, 202, 2, "EUR"]];
    expect(trades(old)).toEqual(expected);
    expect(trades(english)).toEqual(expected);
    // La misma operación en los dos formatos es la misma.
    expect(refs(old)).toEqual(refs(english));
  });

  it("saca los dividendos y los intereses del estado de cuenta", () => {
    const file = read([
      "Fecha,Hora,Fecha valor,Producto,ISIN,Descripción,Tipo,Variación,,Saldo,,ID Orden",
      `16-03-2026,10:15,16-03-2026,ACME SA,ES0000000018,Venta 10 ACME SA@20 EUR (ES0000000018),,EUR,"200,00",EUR,"1198,00",${UUID(1)}`,
      '12-03-2026,07:30,11-03-2026,ACME INC,US0000000019,Dividendo,,USD,"1,50",USD,"1,27",',
      '12-03-2026,07:30,11-03-2026,ACME INC,US0000000019,Retención del dividendo,,USD,"-0,23",USD,"-0,23",',
      '13-03-2026,07:30,13-03-2026,ACME SA,ES0000000018,Dividendo,,EUR,"10,00",EUR,"11,27",',
      '13-03-2026,07:30,13-03-2026,ACME SA,ES0000000018,Retención del dividendo,,EUR,"-1,90",EUR,"9,37",',
      '01-04-2026,07:30,31-03-2026,,,Flatex Interest Income,,EUR,"0,35",EUR,"9,72",',
      '01-04-2026,07:30,31-03-2026,,,Degiro Cash Sweep Transfer,,EUR,"5,00",EUR,"9,72",',
    ]);
    expect(file.part).toBe("income");
    expect(trades(file)).toEqual([]);
    expect(incomes(file)).toEqual([
      ["US0000000019.USD", "dividend", "2026-03-12", 1.5, 0.23, 0, "USD"],
      ["ES0000000018.EUR", "dividend", "2026-03-13", 10, 0, 1.9, "EUR"],
      ["cash", "interest", "2026-04-01", 0.35, 0, 0, "EUR"],
    ]);
  });
});

describe("Interactive Brokers", () => {
  const xml = `<FlexQueryResponse queryName="Velora" type="AF"><FlexStatements count="1"><FlexStatement accountId="U0000000">
    <Trades>
      <Trade accountId="U0000000" currency="USD" assetCategory="STK" symbol="ACME" description="ACME &amp; CO" conid="1" isin="US0000000019" tradeID="100001" dateTime="20260115;103000" tradeDate="20260115" quantity="3" tradePrice="100" taxes="0" ibCommission="-1" ibCommissionCurrency="USD" netCash="-301" buySell="BUY" levelOfDetail="EXECUTION" />
      <Trade accountId="U0000000" currency="USD" assetCategory="CASH" symbol="EUR.USD" conid="2" tradeID="100002" tradeDate="20260115" quantity="300" tradePrice="1.1" levelOfDetail="EXECUTION" />
    </Trades>
    <CashTransactions>
      <CashTransaction accountId="U0000000" currency="USD" assetCategory="STK" symbol="ACME" description="ACME(US0000000019) CASH DIVIDEND" conid="1" isin="US0000000019" settleDate="20260120" amount="1.5" type="Dividends" levelOfDetail="DETAIL" />
      <CashTransaction accountId="U0000000" currency="USD" assetCategory="STK" symbol="ACME" description="ACME(US0000000019) - US TAX" conid="1" isin="US0000000019" settleDate="20260120" amount="-0.23" type="Withholding Tax" levelOfDetail="DETAIL" />
    </CashTransactions></FlexStatement></FlexStatements></FlexQueryResponse>`;
  const csv = [
    '"ClientAccountID","CurrencyPrimary","FXRateToBase","AssetClass","Symbol","Description","Conid","ISIN","TradeID","DateTime","Put/Call","TradeDate","Quantity","TradePrice","Taxes","IBCommission","IBCommissionCurrency","NetCash","Buy/Sell","LevelOfDetail"',
    '"U0000000","USD","0.90","STK","ACME","ACME & CO","1","US0000000019","100001","20260115;103000","","20260115","3","100","0","-1","USD","-301","BUY","EXECUTION"',
    '"ClientAccountID","CurrencyPrimary","AssetClass","Symbol","Description","Conid","ISIN","Date/Time","SettleDate","Amount","Type","TransactionID","LevelOfDetail"',
    '"U0000000","USD","STK","ACME","ACME(US0000000019) CASH DIVIDEND","1","US0000000019","20260120;202000","20260120","1.5","Dividends","300002","DETAIL"',
    '"U0000000","USD","STK","ACME","ACME(US0000000019) - US TAX","1","US0000000019","20260120;202000","20260120","-0.23","Withholding Tax","300003","DETAIL"',
    '"ClientAccountID","CurrencyPrimary","OtraSeccion"',
    '"U0000000","USD","x"',
  ];

  it("el informe Flex dice lo mismo en XML y en CSV, con los ids de la conexión", () => {
    const [a, b] = [readBrokerText(xml)!, read(csv)];
    for (const file of [a, b]) {
      expect(file.source).toBe("ibkr");
      expect(trades(file)).toEqual([["US0000000019.USD", "buy", "2026-01-15", 3, 100, 301, 1, "USD"]]);
      expect(incomes(file)).toEqual([["US0000000019.USD", "dividend", "2026-01-20", 1.5, 0.23, 0, "USD"]]);
      expect(file.reading.skipped).toBe(0);
    }
    expect(refs(a)).toEqual(refs(b));
  });

  it("vale con pocas columnas", () => {
    const file = read(['"Buy/Sell","TradeDate","ISIN","Quantity","TradePrice","TradeMoney","CurrencyPrimary","IBCommission","IBCommissionCurrency"', '"SELL","2026-01-15","US0000000019","-3","100","-300","USD","-1","USD"', '"SELL","2026-01-15","US0000000019","-3","100","-300","USD","-1","USD"']);
    expect(trades(file)).toEqual([["US0000000019.USD", "sell", "2026-01-15", 3, 100, 299, 1, "USD"], ["US0000000019.USD", "sell", "2026-01-15", 3, 100, 299, 1, "USD"]]);
    expect(new Set(refs(file)).size).toBe(2);
  });

  it.each([
    ["en inglés", ["Trades", "DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code", "Stocks", "Dividends", "Currency,Date,Description,Amount", "Withholding Tax", "Financial Instrument Information", "Asset Category,Symbol,Description,Conid,Security ID,Listing Exch,Multiplier,Type,Code"]],
    ["en español", ["Operaciones", "DataDiscriminator,Categoría de activo,Divisa,Símbolo,Fecha/Hora,Cantidad,Precio trans.,Precio de cier.,Productos,Tarifa/com.,Básico,PyG realizadas,MTM P/G,Código", "Acciones", "Dividendos", "Divisa,Fecha,Descripción,Cantidad", "Retención de impuestos", "Información de instrumento financiero", "Categoría de activo,Símbolo,Descripción,Conid,Id. de seguridad,Merc. de cotización,Multiplicador,Tipo,Código"]],
  ])("lee el extracto de actividad %s", (_, [operations, columns, stocks, dividends, cash, tax, instruments, info]) => {
    const file = read([
      "Statement,Header,Field Name,Field Value",
      "Statement,Data,Title,Activity Statement",
      `${operations},Header,${columns}`,
      `${operations},Data,Order,${stocks},USD,ACME,"2026-01-15, 10:30:00","3,100",100,101,"-310,000",-1,0,0,0,O`,
      `${operations},Data,Order,Forex,USD,EUR.USD,"2026-01-15, 10:30:00",300,1.1,,-330,-2,,,0,`,
      `${operations},SubTotal,,${stocks},USD,ACME,,"3,100",,,-310000,-1,0,0,0,`,
      `${dividends},Header,${cash}`,
      `${dividends},Data,USD,2026-01-20,ACME(US0000000019) Cash Dividend USD 0.50 per Share (Ordinary Dividend),"1,550.00"`,
      `${dividends},Data,Total,,,1550`,
      `${tax},Header,${cash}`,
      `${tax},Data,USD,2026-01-20,ACME(US0000000019) Cash Dividend USD 0.50 per Share - US Tax,-232.5`,
      `${instruments},Header,${info}`,
      `${instruments},Data,${stocks},"ACME, ACME.OLD",ACME INC,1,US0000000019,NASDAQ,1,COMMON,`,
    ]);
    expect(file.source).toBe("file-ibkr");
    expect(trades(file)).toEqual([["US0000000019.USD", "buy", "2026-01-15", 3100, 100, 310001, 1, "USD"]]);
    expect(incomes(file)).toEqual([["US0000000019.USD", "dividend", "2026-01-20", 1550, 232.5, 0, "USD"]]);
    expect(file.reading.instruments[0]).toMatchObject({ isin: "US0000000019", name: "ACME INC" });
  });
});

it("lo que no es de ningún bróker no se reconoce", () => {
  expect(readBrokerText("Fecha;Concepto;Importe\n01/12/2026;Supermercado;-10,00")).toBeNull();
  expect(readBrokerText("<html><table><tr><td>hola</td></tr></table></html>")).toBeNull();
  expect(readBrokerText("")).toBeNull();
});
