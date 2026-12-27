import "server-only";
import { addDays, daysBetween, todayISO } from "@/lib/dates";
import { parseFlex, xmlText } from "../../flex";
import { emptyReading } from "../../model";
import { ConnectionError, problemOfStatus, providerGet } from "../http";
import type { Adapter, Page, Secrets } from "./types";

/**
 * Interactive Brokers, Flex Web Service v3. Documentación oficial:
 * https://www.interactivebrokers.com/docs/web-api/api-reference/send-request,
 * https://www.interactivebrokers.com/docs/web-api/api-reference/get-statement y los errores en
 * https://www.ibkrguides.com/clientportal/performanceandstatements/flex3error.htm
 * El código solo sirve para descargar los informes que la persona ha preparado: no permite operar. Se pide un informe y se
 * recoge cuando está listo. Cada uno abarca 365 días como mucho, así que la primera vez se piden varios hacia atrás.
 */

const PATH = "/AccountManagement/FlexWebService";
const MAX_DAYS = 365;
/** Hasta diez años atrás, o hasta el primer año sin nada. */
const MAX_WINDOWS = 10;
/** Una petición por segundo y diez por minuto. */
const POLL_MS = 6_000;

interface Cursor {
  /** Cuántos periodos de 365 días hacia atrás. */
  back: number;
  /** Informe pedido y aún sin recoger. */
  reference: string | null;
}

/** Códigos que se arreglan esperando: el informe se está preparando o el servicio está ocupado. */
const RETRY = new Set(["1001", "1004", "1005", "1006", "1007", "1008", "1009", "1018", "1019", "1021"]);
const NOT_AVAILABLE = "1003";
const PROBLEMS: Record<string, "auth" | "expired" | "ip" | "setup"> = { "1011": "auth", "1012": "expired", "1013": "ip", "1014": "setup", "1015": "auth", "1016": "auth", "1010": "setup" };

/** El informe o la respuesta de aceptación. "none": no hay nada de esas fechas. */
async function call(path: string, params: Record<string, string>): Promise<string | "none"> {
  const { status, body } = await providerGet("ibkr", `${PATH}${path}?${new URLSearchParams({ ...params, v: "3" })}`);
  if (status !== 200) {
    const problem = problemOfStatus(status);
    throw new ConnectionError(problem, problem === "busy" ? 60_000 : 0);
  }
  const code = xmlText(body, "ErrorCode");
  if (!code) return body;
  if (code === NOT_AVAILABLE) return "none";
  if (RETRY.has(code)) throw new ConnectionError("busy", code === "1018" ? 60_000 : POLL_MS);
  throw new ConnectionError(PROBLEMS[code] ?? "format");
}

/** Pide el informe de un periodo. */
async function send(secrets: Secrets, back: number, since: string | null): Promise<string | null> {
  const last = addDays(todayISO(), -MAX_DAYS * back - 1);
  const days = since ? Math.min(MAX_DAYS, Math.max(1, daysBetween(since, todayISO()))) : MAX_DAYS;
  const compact = (iso: string) => iso.replaceAll("-", "");
  const period: Record<string, string> = back === 0 ? { p: String(days) } : { fd: compact(addDays(last, 1 - MAX_DAYS)), td: compact(last) };
  const body = await call("/SendRequest", { t: secrets.token, q: secrets.query, ...period });
  if (body === "none") return null;
  // También devuelve la dirección en la que recogerlo: no se usa, siempre es la de aquí.
  const reference = xmlText(body, "ReferenceCode");
  if (xmlText(body, "Status") !== "Success" || !reference || !/^\d{1,20}$/.test(reference)) throw new ConnectionError("format");
  return reference;
}

const pack = (cursor: Cursor) => JSON.stringify(cursor);

async function collect(secrets: Secrets, { back, reference }: Cursor & { reference: string }, since: string | null): Promise<Page> {
  const body = await call("/GetStatement", { t: secrets.token, q: reference });
  const reading = body === "none" ? emptyReading() : parseFlex(body);
  // Un informe en CSV o sin las secciones que hacen falta: hay que corregir la plantilla.
  if (!reading) throw new ConnectionError("setup");
  // Lo que se tiene hoy solo lo dice el informe más reciente.
  const holdings = back === 0 ? reading.holdings : null;
  const older = since === null && back + 1 < MAX_WINDOWS && (back === 0 || reading.entries.length > 0);
  return { ...reading, holdings, cursor: older ? pack({ back: back + 1, reference: null }) : null };
}

export const ibkr: Adapter = {
  /** Con pedir el informe basta: si el código o la consulta no valen, lo dice ya. Se recoge al leer. */
  async check(secrets) {
    await send(secrets, 0, todayISO()).catch((error: unknown) => {
      if (!(error instanceof ConnectionError) || error.problem !== "busy") throw error;
    });
  },
  async next(secrets, sealed, since) {
    const cursor: Cursor = sealed === null ? { back: 0, reference: null } : (JSON.parse(sealed) as Cursor);
    if (cursor.reference) return collect(secrets, { ...cursor, reference: cursor.reference }, since);
    const reference = await send(secrets, cursor.back, since);
    return { ...emptyReading(), cursor: reference && pack({ ...cursor, reference }) };
  },
};
