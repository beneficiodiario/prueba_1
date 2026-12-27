import type { FileRecord } from "@/features/transactions/import/csv";
import { readFlexRows, type FlexRow, type FlexRows } from "../flex";
import { isinOf } from "../model";
import { numbered, title, type FileReader } from "./table";

/**
 * Los CSV de Interactive Brokers: el de una Flex Query, con las columnas que elija cada uno, y el extracto de actividad, en
 * español o en inglés. Las columnas salen de https://www.ibkrguides.com/reportingreference/reportguide/tradesfq.htm, de los
 * archivos de prueba de https://github.com/portfolio-performance/portfolio (datatransfer/ibflex) y, los del extracto, de
 * https://github.com/vaijira/burocratin (src/parsers/testdata/ib_test_es.csv) y https://github.com/bes-shutok/tax-reporting.
 */

const squash = (text: string) => title(text).replace(/[^a-z]/g, "");

/** Nombres de campo del XML; en el CSV cambian las mayúsculas y unos pocos nombres. */
const FIELDS = ["accountId", "symbol", "isin", "conid", "currency", "assetCategory", "description", "tradeID", "transactionID", "ibExecID", "ibOrderID", "tradeDate", "dateTime", "quantity", "tradePrice", "multiplier", "ibCommission", "ibCommissionCurrency", "taxes", "netCash", "buySell", "type", "amount", "settleDate", "reportDate", "costBasisPrice", "markPrice", "levelOfDetail"] as const;
const FIELD_OF = new Map<string, string>([...FIELDS.map((f) => [f.toLowerCase(), f] as const), ["clientaccountid", "accountId"], ["currencyprimary", "currency"], ["assetclass", "assetCategory"]]);

function sectionOf(fields: readonly (string | undefined)[]): keyof FlexRows | null {
  const has = (field: string) => fields.includes(field);
  if (!has("currency")) return null;
  if (has("tradePrice") && has("quantity")) return "Trade";
  if (has("type") && has("amount")) return "CashTransaction";
  return has("markPrice") && has("quantity") ? "OpenPosition" : null;
}

/** Cada sección trae su cabecera: al encontrar una, las filas que siguen son suyas. */
export const flexCsvFile: FileReader = (records) => {
  const rows: FlexRows = { Trade: [], CashTransaction: [], OpenPosition: [] };
  const unique = numbered();
  let section: keyof FlexRows | null = null;
  let fields: (string | undefined)[] = [];
  let found = false;
  for (const { cells } of records) {
    const names = cells.map((c) => FIELD_OF.get(squash(c)));
    // Una cabecera de otra sección también acaba con la que había.
    if (names.filter(Boolean).length >= 4 || squash(cells[0] ?? "") === "clientaccountid") {
      fields = names;
      section = sectionOf(names);
      found ||= section !== null;
      continue;
    }
    // "BOF", "BOS", "EOS"…: marcas del informe, con menos celdas que las filas.
    if (!section || /^[BE]O[FAS]$/.test(cells[0] ?? "")) continue;
    const row: FlexRow = Object.fromEntries(fields.flatMap((field, i) => (field && cells[i] ? [[field, cells[i]]] : [])));
    if (section === "Trade" && !row.tradeID && !row.transactionID && !row.ibExecID && !row.ibOrderID) {
      row.ibExecID = unique([row.accountId, row.isin ?? row.conid ?? row.symbol, row.dateTime ?? row.tradeDate, row.quantity, row.tradePrice].join(":"));
    }
    rows[section].push(row);
  }
  return found ? { broker: "ibkr", source: "ibkr", reading: { ...readFlexRows(rows), holdings: null } } : null;
};

type Section = "trades" | "dividends" | "tax" | "interest" | "instruments";
const SECTIONS: Record<string, Section> = {
  trades: "trades",
  operaciones: "trades",
  dividends: "dividends",
  dividendos: "dividends",
  "withholding tax": "tax",
  "retencion de impuestos": "tax",
  interest: "interest",
  interes: "interest",
  "financial instrument information": "instruments",
  "informacion de instrumento financiero": "instruments",
};

/** Cómo se llama cada columna en los dos idiomas. */
const NAMES = {
  level: ["datadiscriminator"],
  category: ["asset category", "categoria de activo"],
  currency: ["currency", "divisa"],
  symbol: ["symbol", "simbolo"],
  moment: ["date/time", "fecha/hora"],
  date: ["date", "fecha"],
  quantity: ["quantity", "cantidad"],
  price: ["t. price", "precio trans."],
  proceeds: ["proceeds", "productos"],
  fee: ["comm/fee", "tarifa/com."],
  description: ["description", "descripcion"],
  amount: ["amount", "cantidad"],
  isin: ["security id", "id. de seguridad"],
} as const;
type Column = keyof typeof NAMES;

function categoryOf(text: string): string {
  const name = title(text);
  if (/^(stocks|acciones)/.test(name)) return "STK";
  if (/^(forex|divisas)/.test(name)) return "CASH";
  return /^(mutual funds|fondos)/.test(name) ? "FUND" : name || "-";
}

const plain = (text: string) => text.replaceAll(",", "");

/** El extracto junta muchas tablas: la primera celda dice de cuál es la fila, y la segunda, si es cabecera o dato. */
export const statementFile: FileReader = (records) => {
  const read: Record<Section, ((name: Column) => string)[]> = { trades: [], dividends: [], tax: [], interest: [], instruments: [] };
  let titles: string[] = [];
  let found = false;
  for (const { cells } of records as readonly FileRecord[]) {
    const section = SECTIONS[title(cells[0] ?? "")];
    if (!section) continue;
    if (cells[1] === "Header") {
      titles = cells.map(title);
      found = true;
    } else if (cells[1] === "Data") {
      const own = titles;
      read[section].push((name) => {
        const index = own.findIndex((t, i) => i > 1 && (NAMES[name] as readonly string[]).includes(t));
        return index >= 0 ? (cells[index] ?? "") : "";
      });
    }
  }
  if (!found) return null;

  /** Símbolo → ISIN y nombre: las operaciones solo llevan el símbolo. */
  const known = new Map(
    read.instruments.flatMap((get) =>
      get("symbol")
        .split(",")
        .map((symbol) => [symbol.trim(), { isin: isinOf(get("isin")), name: get("description") }] as const),
    ),
  );
  const unique = numbered();
  const base = (symbol: string, currency: string): FlexRow => ({ symbol, currency, isin: known.get(symbol)?.isin ?? "", description: known.get(symbol)?.name ?? symbol });
  const trades = read.trades
    .filter((get) => get("level") === "Order")
    .map((get): FlexRow => {
      const [quantity, price, proceeds, fee] = [plain(get("quantity")), plain(get("price")), plain(get("proceeds")), plain(get("fee"))];
      return {
        ...base(get("symbol"), get("currency")),
        assetCategory: categoryOf(get("category")),
        ibExecID: unique([get("symbol"), get("currency"), get("moment"), quantity, price].join(":")),
        dateTime: get("moment"),
        quantity,
        tradePrice: price,
        ibCommission: fee,
        netCash: proceeds ? String(Number(proceeds) + Number(fee || 0)) : "",
      };
    });
  const cash = (type: string) => (get: (name: Column) => string): FlexRow[] => {
    const date = get("date");
    // "Total" y "Total in EUR" son sumas.
    if (!/^[A-Z]{3}$/.test(get("currency")) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return [];
    const [, symbol = "", code = ""] = /^\s*([^()]+?)\s*\(([A-Z0-9]{12})\)/.exec(get("description")) ?? [];
    return [{ ...base(symbol, get("currency")), ...(isinOf(code) ? { isin: code } : {}), type, amount: plain(get("amount")), settleDate: date }];
  };
  const reading = readFlexRows({
    Trade: trades,
    CashTransaction: [...read.dividends.flatMap(cash("Dividends")), ...read.tax.flatMap(cash("Withholding Tax")), ...read.interest.flatMap(cash("Broker Interest Received"))],
    OpenPosition: [],
  });
  return { broker: "ibkr", source: "file-ibkr", reading: { ...reading, holdings: null } };
};
