import "server-only";
import { foldText } from "@/lib/fold";
import { isRecord, num, str } from "@/server/market/http";
import { dayOf, emptyReading, isinOf, securityKey, type Holding, type Instrument, type Trade } from "../../model";
import { ConnectionError, parseJson, problemOfStatus, providerGet } from "../http";
import type { Adapter, Page, Secrets } from "./types";

/**
 * Indexa Capital. Documentación oficial: https://indexacapital.com/es/api-rest-v1 y
 * https://support.indexacapital.com/es/esp/introduccion-api. La clave que se genera en la web es de solo lectura.
 * `/users/me` trae datos personales: de ahí solo se usan los números y el tipo de las cuentas.
 */

interface Account {
  number: string;
  pension: boolean;
}

async function get(secrets: Secrets, path: string): Promise<unknown> {
  const { status, body } = await providerGet("indexa", path, { "X-AUTH-TOKEN": secrets.token });
  if (status === 200) return parseJson(body);
  // Contesta 403 tanto si la clave no vale como si ha caducado.
  if (status === 403) throw new ConnectionError("auth");
  const problem = problemOfStatus(status);
  throw new ConnectionError(problem, problem === "busy" ? 30_000 : 0);
}

async function accountsOf(secrets: Secrets): Promise<Account[]> {
  const me = await get(secrets, "/users/me");
  if (!isRecord(me) || !Array.isArray(me.accounts)) throw new ConnectionError("format");
  // Las cuentas de otra persona que solo se pueden mirar no son su dinero.
  const own = new Set((Array.isArray(me.accounts_relations) ? me.accounts_relations : []).flatMap((r) => (isRecord(r) && r.relation === "owner" ? [str(r.account_number)] : [])));
  return me.accounts.flatMap((a): Account[] => {
    const number = isRecord(a) ? str(a.account_number) : null;
    return isRecord(a) && number && /^[A-Z0-9]{4,20}$/i.test(number) && (own.size === 0 || own.has(number)) ? [{ number, pension: a.type === "pension" }] : [];
  });
}

function toInstrument(raw: unknown, pension: boolean, currency = "EUR"): Instrument | null {
  if (!isRecord(raw)) return null;
  const isin = isinOf(str(raw.isin_code));
  const code = isin ?? str(raw.dgs_code) ?? str(raw.name);
  if (!code) return null;
  return { key: securityKey(code, currency), kind: pension ? "pension" : "fund", symbol: isin ?? str(raw.dgs_code) ?? "", isin, name: str(raw.name) ?? code, currency };
}

/**
 * De todos los tipos, la documentación solo explica la suscripción, los traspasos (llevan su sentido aparte) y las
 * comisiones, que no mueven participaciones. El reembolso se reconoce por su nombre; lo demás no se adivina.
 */
function sideOf(raw: Record<string, unknown>): { side: "buy" | "sell"; transfer: boolean } | null {
  const direction = isRecord(raw.transfer) ? raw.transfer.direction : null;
  if (direction === "incoming" || direction === "outgoing") return { side: direction === "incoming" ? "buy" : "sell", transfer: true };
  const text = foldText(str(raw.operation_type) ?? "").trim();
  if (text.startsWith("suscripcion")) return { side: "buy", transfer: false };
  return text.startsWith("reembolso") ? { side: "sell", transfer: false } : null;
}

function toTrade(raw: unknown, account: Account): { instrument: Instrument; entry: Trade } | "skipped" | null {
  if (!isRecord(raw)) return "skipped";
  const units = num(raw.titles);
  if (!units || raw.status === "cancelled") return null;
  const kind = sideOf(raw);
  const currency = str(raw.currency) ?? "EUR";
  const instrument = toInstrument(raw.instrument, account.pension, currency);
  const reference = str(raw.reference);
  const amount = num(raw.amount);
  // El precio es el del día del valor, que puede ser anterior al de la anotación.
  const date = dayOf(str(raw.value_date)?.slice(0, 10) ?? str(raw.date)?.slice(0, 10));
  if (!kind || !instrument || !reference || !amount || !date) return "skipped";
  return {
    instrument,
    entry: {
      type: "trade",
      ref: `${account.number}:${reference}:${instrument.key}:${kind.side}`,
      key: instrument.key,
      side: kind.side,
      date,
      units: Math.abs(units),
      price: num(raw.price),
      amount: Math.abs(amount),
      fee: 0,
      currency,
      ...(kind.transfer ? { transfer: true } : {}),
    },
  };
}

async function readPortfolio(secrets: Secrets, account: Account): Promise<{ instruments: Instrument[]; holdings: Holding[] }> {
  const json = await get(secrets, `/accounts/${account.number}/portfolio`);
  const groups = isRecord(json) && Array.isArray(json.instrument_accounts) ? json.instrument_accounts : [];
  const positions = groups.flatMap((g) => (isRecord(g) && Array.isArray(g.positions) ? g.positions : []));
  const read = positions.flatMap((raw: unknown) => {
    const instrument = isRecord(raw) ? toInstrument(raw.instrument, account.pension) : null;
    const units = isRecord(raw) ? num(raw.titles) : null;
    return isRecord(raw) && instrument && units ? [{ instrument, holding: { key: instrument.key, units, cost: null, price: num(raw.price) } }] : [];
  });
  return { instruments: read.map((r) => r.instrument), holdings: read.map((r) => r.holding) };
}

/** Cada cuenta es una página: su cartera y todas sus operaciones. */
async function readAccount(secrets: Secrets, account: Account, since: string | null): Promise<Omit<Page, "cursor">> {
  const portfolio = await readPortfolio(secrets, account);
  const query = since ? `?${new URLSearchParams({ from_date: `${since} 00:00:00`, include_from_date: "true" })}` : "";
  const json = await get(secrets, `/accounts/${account.number}/instrument-transactions${query}`);
  if (!Array.isArray(json)) throw new ConnectionError("format");
  const read = json.map((raw: unknown) => toTrade(raw, account));
  const found = read.flatMap((r) => (r && r !== "skipped" ? [r] : []));
  return {
    instruments: [...portfolio.instruments, ...found.map((r) => r.instrument)],
    entries: found.map((r) => r.entry),
    holdings: portfolio.holdings,
    skipped: read.filter((r) => r === "skipped").length,
  };
}

export const indexa: Adapter = {
  async check(secrets) {
    await accountsOf(secrets);
  },
  async next(secrets, cursor, since) {
    const accounts = cursor === null ? await accountsOf(secrets) : (JSON.parse(cursor) as Account[]);
    const [account, ...rest] = accounts;
    if (!account) return { ...emptyReading(), holdings: [], cursor: null };
    return { ...(await readAccount(secrets, account, since)), cursor: rest.length > 0 ? JSON.stringify(rest) : null };
  },
};
