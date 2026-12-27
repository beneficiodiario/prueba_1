import "server-only";
import { createHash } from "node:crypto";
import { APIError } from "better-auth/api";
import { createAdapterFactory, type CleanedWhere } from "better-auth/adapters";
import { find as findAuthRows, kvSecondaryStorage, matches, type AuthRow } from "@/lib/auth-kv-adapter";
import { tables, withUserLock } from "@/lib/db";
import type { AssistantGrant } from "@/lib/db/schema";
import { kv, type KVOp } from "@/lib/kv";

/**
 * Almacén de la autorización de los asistentes (OAuth), sobre Redis. Va aparte del acceso a la
 * aplicación (`auth-kv-adapter.ts`): aquí las cuentas y las sesiones solo se leen.
 *
 *   mcp:client:<client_id>      programa registrado; caduca si nadie lo usa
 *   mcp:client-used:<client_id>   marca de que alguien lo tiene conectado: alarga lo anterior
 *   mcp:code:<hash>             código de autorización, de un solo uso y unos minutos
 *   mcp:at:<hash>  mcp:rt:<hash>   tokens de acceso y de renovación
 *   mcp:consent:<persona>:<client_id>   lo que se acaba de aceptar (minutos)
 *   mcp:assertion:<id>          firma de un programa ya usada, para no aceptarla dos veces
 *   mcp:session:<id>            sesión con la que se autorizó, mientras se canjea el código
 *   mcp:user:<persona>          hash con los tokens de una persona: { "rt:<hash>": { exp, grantId } }
 *   mcp:by-code:<hash>  mcp:by-refresh:<hash>   tokens salidos de un código o de una renovación
 *
 * De códigos y tokens solo se guarda su hash, que además es el id del registro: buscarlos es una
 * lectura directa y no hacen falta índices ni claves únicas aparte.
 *
 * Cada token lleva el id del permiso (`AssistantGrant`) con el que nació. Si ese permiso ya no
 * existe, el token es como si no existiera: retirar el acceso es borrar una fila.
 */

type Row = AuthRow;

const HOUR = 3600;
const DAY = 24 * HOUR;

/** Un programa recién registrado con el que nadie termina de conectarse. */
const NEW_CLIENT_TTL = DAY;
/** Un programa en uso: se aplaza cada vez que renueva un token (y esos duran 30 días). */
const USED_CLIENT_TTL = 90 * DAY;
const CONSENT_TTL = 10 * 60;
const INDEX_TTL = 60 * DAY;
/** Tiempo de sobra para que termine una renovación que ya ha empezado. */
const ROTATION_CLAIM_TTL = 60;

type Kind = "client" | "code" | "at" | "rt" | "consent" | "assertion";

const KINDS: Record<string, Kind> = {
  oauthClient: "client",
  verification: "code",
  oauthAccessToken: "at",
  oauthRefreshToken: "rt",
  oauthConsent: "consent",
  oauthClientAssertion: "assertion",
};

/** Campo que identifica cada registro, además de `id`. */
const NATURAL_KEY: Partial<Record<Kind, string>> = { client: "clientId", code: "identifier", at: "token", rt: "token" };

const recordKey = (kind: Kind, id: string) => `mcp:${kind}:${id}`;
const usedClientKey = (clientId: string) => `mcp:client-used:${clientId}`;
const sessionKey = (id: string) => `mcp:session:${id}`;
const userTokensKey = (userId: string) => `mcp:user:${userId}`;
const byCodeKey = (codeId: string) => `mcp:by-code:${codeId}`;
const byRefreshKey = (refreshId: string) => `mcp:by-refresh:${refreshId}`;

const isToken = (kind: Kind): kind is "at" | "rt" => kind === "at" || kind === "rt";
const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

/** Hash con el que se guardan y se buscan códigos y tokens. El tipo entra en él: uno no vale por otro. */
export function hashSecret(value: string, type: string): string {
  return createHash("sha256").update(`${type}:${value}`).digest("base64url");
}

/** Entrada del índice de tokens de una persona. */
interface TokenEntry {
  /** Caducidad, en segundos. */
  exp: number;
  grantId: string;
}

export interface AccessTokenRow {
  userId: string;
  clientId: string;
  grantId: string;
  scopes: string[];
  resources: string[];
  expiresAt: string;
}

function secondsUntil(value: unknown): number {
  const at = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(at) ? Math.ceil((at - Date.now()) / 1000) : 0;
}

function ttlFor(kind: Kind, record: Row): number {
  switch (kind) {
    case "client":
      return NEW_CLIENT_TTL;
    case "consent":
      return CONSENT_TTL;
    // Un token ya renovado se conserva hasta su fecha: si alguien lo vuelve a usar, hay que reconocerlo.
    default:
      return Math.max(60, secondsUntil(record.expiresAt) + 60);
  }
}

function equalTo(where: CleanedWhere[] | undefined, field: string): string | null {
  const clause = where?.find((c) => c.field === field && (c.operator === undefined || c.operator === "eq"));
  return clause ? text(clause.value) : null;
}

async function userTokenIds(userId: string, kind: "at" | "rt"): Promise<string[]> {
  const fields = await kv.hkeys(userTokensKey(userId));
  return fields.filter((field) => field.startsWith(`${kind}:`)).map((field) => field.slice(kind.length + 1));
}

async function linkedTokenIds(key: string, kind: "at" | "rt"): Promise<string[]> {
  const members = await kv.smembers(key);
  return members.filter((member) => member.startsWith(`${kind}:`)).map((member) => member.slice(kind.length + 1));
}

async function candidateIds(kind: Kind, where: CleanedWhere[] | undefined): Promise<string[]> {
  const natural = NATURAL_KEY[kind];
  const direct = equalTo(where, "id") ?? (natural ? equalTo(where, natural) : null);
  if (direct) return [direct];
  const userId = equalTo(where, "userId");
  if (kind === "consent") {
    const clientId = equalTo(where, "clientId");
    return userId && clientId ? [`${userId}:${clientId}`] : [];
  }
  if (isToken(kind)) {
    const refreshId = equalTo(where, "refreshId");
    if (refreshId) return linkedTokenIds(byRefreshKey(refreshId), kind);
    const codeId = equalTo(where, "authorizationCodeId");
    if (codeId) return linkedTokenIds(byCodeKey(codeId), kind);
    if (userId) return userTokenIds(userId, kind);
  }
  // Recorrer el almacén entero no hace falta en ningún paso: si una versión nueva de la biblioteca lo pide, que se note.
  throw new Error(`Consulta sin clave en ${kind}`);
}

/** Quita los tokens cuyo permiso se ha retirado. */
async function onlyGranted(rows: Row[]): Promise<Row[]> {
  const grants = new Map<string, Promise<AssistantGrant | null>>();
  const alive = await Promise.all(
    rows.map((row) => {
      const userId = String(row.userId);
      const grantId = String(row.grantId);
      const key = `${userId}:${grantId}`;
      const grant = grants.get(key) ?? tables.assistantGrants.get(userId, grantId);
      grants.set(key, grant);
      return grant.then((found) => found !== null && found.clientId === row.clientId);
    }),
  );
  return rows.filter((_, i) => alive[i]);
}

async function find(kind: Kind, where: CleanedWhere[] | undefined): Promise<Row[]> {
  const ids = await candidateIds(kind, where);
  if (ids.length === 0) return [];
  const records = await kv.mget<Row>(ids.map((id) => recordKey(kind, id)));
  const rows = records.filter((record): record is Row => record !== null && matches(record, where));
  return isToken(kind) ? onlyGranted(rows) : rows;
}

/** El registro ya existía. Con el código que better-auth reconoce como clave repetida. */
const duplicated = () => Object.assign(new Error("duplicate key"), { code: "23505" });

async function createRecord(kind: Kind, data: Row): Promise<Row> {
  const id =
    kind === "consent" ? `${String(data.userId)}:${String(data.clientId)}` : String(data[NATURAL_KEY[kind] ?? "id"] ?? data.id);
  const record: Row = { ...data, id };
  if (isToken(kind)) return createToken(kind, id, record);
  const created = await kv.set(recordKey(kind, id), record, { ex: ttlFor(kind, record), nx: kind !== "consent" });
  if (!created) throw duplicated();
  return record;
}

/**
 * Con el cerrojo de los permisos: así no se cruza con quien los está cambiando o retirando, y durante
 * la baja de la cuenta (que lo ocupa) no queda ningún token escrito después de la limpieza.
 */
const createToken = (kind: "at" | "rt", id: string, data: Row): Promise<Row> =>
  withUserLock(String(data.userId), "herramientas", () => writeToken(kind, id, data));

async function writeToken(kind: "at" | "rt", id: string, data: Row): Promise<Row> {
  const userId = String(data.userId);
  const clientId = String(data.clientId);
  const grant = (await tables.assistantGrants.all(userId)).find((g) => g.clientId === clientId);
  // La persona retiró el acceso entre que aceptó y que el programa pidió su token.
  if (!grant) throw new APIError("BAD_REQUEST", { error: "invalid_grant", error_description: "access was withdrawn" });

  const record: Row = { ...data, grantId: grant.id };
  const ttl = ttlFor(kind, record);
  const index = userTokensKey(userId);
  const entry: TokenEntry = { exp: Math.floor(Date.now() / 1000) + ttl, grantId: grant.id };
  const member = `${kind}:${id}`;
  const ops: KVOp[] = [
    { op: "set", key: recordKey(kind, id), value: record, ex: ttl },
    { op: "hset", key: index, field: member, value: entry },
    { op: "expire", key: index, seconds: INDEX_TTL },
  ];
  for (const key of [text(data.authorizationCodeId) && byCodeKey(String(data.authorizationCodeId)), text(data.refreshId) && byRefreshKey(String(data.refreshId))]) {
    if (key) ops.push({ op: "sadd", key, member }, { op: "expire", key, seconds: INDEX_TTL });
  }
  if (kind === "rt") {
    ops.push({ op: "expire", key: recordKey("client", clientId), seconds: USED_CLIENT_TTL }, { op: "set", key: usedClientKey(clientId), value: 1, ex: USED_CLIENT_TTL });
    for (const field of await expiredTokens(index)) ops.push({ op: "hdel", key: index, field });
  }
  await kv.atomic(ops);
  if (kind === "rt") await tables.assistantGrants.update(userId, grant.id, { expiresAt: Date.parse(String(data.expiresAt)) });
  return record;
}

async function expiredTokens(index: string): Promise<string[]> {
  const now = Date.now() / 1000;
  return Object.entries(await kv.hgetall<TokenEntry>(index))
    .filter(([, entry]) => entry.exp < now)
    .map(([field]) => field);
}

async function updateRecord(kind: Kind, current: Row, patch: Row): Promise<Row> {
  // La biblioteca querría guardar cifrada la última respuesta para repetirla si el programa reintenta.
  // Aquí no se conserva ningún token recuperable: quien reintente tarde vuelve a conectarse.
  const changes = { ...patch };
  delete changes.rotationReplayResponse;
  if (Object.keys(changes).length === 0) return current;
  const next: Row = { ...current, ...changes, id: current.id };
  // Que se vuelva a leer su ficha no alarga la vida de un programa que nadie ha llegado a conectar.
  const ttl = kind === "client" && (await kv.exists(usedClientKey(String(current.id)))) ? USED_CLIENT_TTL : ttlFor(kind, next);
  await kv.set(recordKey(kind, String(current.id)), next, { ex: ttl });
  return next;
}

async function deleteRecords(kind: Kind, rows: Row[]): Promise<number> {
  const ops = rows.flatMap((row): KVOp[] => {
    const id = String(row.id);
    return [
      { op: "del", key: recordKey(kind, id) },
      ...(isToken(kind) ? [{ op: "hdel", key: userTokensKey(String(row.userId)), field: `${kind}:${id}` } as const] : []),
    ];
  });
  if (ops.length) await kv.atomic(ops);
  return rows.length;
}

// ── Sesiones y cuentas de la aplicación: solo lectura ─────────────────────────

/** Guarda lo justo de la sesión para canjear el código que se está a punto de emitir, sin copiar su token. */
export async function rememberSession(session: { id: string; userId: string; createdAt: Date; expiresAt: Date }, seconds: number): Promise<void> {
  const { id, userId, createdAt, expiresAt } = session;
  await kv.set(sessionKey(id), { id, userId, createdAt, updatedAt: createdAt, expiresAt }, { ex: seconds });
}

async function findSessions(where: CleanedWhere[] | undefined): Promise<Row[]> {
  const token = equalTo(where, "token");
  if (token) {
    const stored: unknown = await kvSecondaryStorage.get(token);
    const parsed: unknown = typeof stored === "string" ? JSON.parse(stored) : stored;
    const session = parsed && typeof parsed === "object" && "session" in parsed ? (parsed.session as Row) : null;
    return session ? [session] : [];
  }
  const id = equalTo(where, "id");
  const session = id ? await kv.get<Row>(sessionKey(id)) : null;
  return session ? [session] : [];
}

/** Modelos que este almacén no guarda en Redis. */
function readOnly(model: string, where: CleanedWhere[] | undefined): Promise<Row[]> | null {
  if (model === "session") return findSessions(where);
  if (model === "user") return findAuthRows("user", where);
  return null;
}

/**
 * Adaptador de better-auth para la autorización de asistentes. El recurso protegido (`/mcp`) es
 * uno y sale de la configuración: vive en memoria, y el enlace entre él y cada programa no se guarda.
 */
export const assistantsAuthAdapter = () => {
  const resources = new Map<string, Row>();

  const findAll = async (model: string, where: CleanedWhere[] | undefined): Promise<Row[]> => {
    if (model === "oauthResource") return [...resources.values()].filter((row) => matches(row, where));
    if (model === "oauthClientResource") return [];
    return readOnly(model, where) ?? find(kindOf(model), where);
  };
  const kindOf = (model: string): Kind => {
    const kind = KINDS[model];
    if (!kind) throw new Error(`Modelo de solo lectura o desconocido: ${model}`);
    return kind;
  };

  return createAdapterFactory({
    config: {
      adapterId: "velora-assistants",
      adapterName: "Velora KV (asistentes)",
      usePlural: false,
      supportsJSON: true,
      supportsDates: false,
      supportsBooleans: true,
      supportsNumericIds: false,
      transaction: false,
    },
    adapter: () => ({
      async create({ model, data }) {
        const row = data as Row;
        if (model === "oauthClientResource") return row as never;
        if (model === "oauthResource") {
          resources.set(String(row.identifier), row);
          return row as never;
        }
        return (await createRecord(kindOf(model), row)) as never;
      },
      async findOne({ model, where }) {
        return ((await findAll(model, where))[0] ?? null) as never;
      },
      async findMany({ model, where, limit }) {
        return (await findAll(model, where)).slice(0, limit) as never;
      },
      async count({ model, where }) {
        return (await findAll(model, where)).length;
      },
      async update({ model, where, update }) {
        const [current] = await findAll(model, where);
        return (current ? await updateRecord(kindOf(model), current, update as Row) : null) as never;
      },
      async updateMany({ model, where, update }) {
        const rows = await findAll(model, where);
        for (const row of rows) await updateRecord(kindOf(model), row, update as Row);
        return rows.length;
      },
      async delete({ model, where }) {
        // Una sesión caducada la limpia la propia aplicación.
        if (model === "session") return;
        await deleteRecords(kindOf(model), await findAll(model, where));
      },
      async deleteMany({ model, where }) {
        if (model === "session") return 0;
        return deleteRecords(kindOf(model), await findAll(model, where));
      },
      async consumeOne({ model, where }) {
        const [row] = await findAll(model, where);
        // GETDEL: aunque lleguen dos canjes a la vez, solo uno se lleva el código.
        return (row ? await kv.getdel<Row>(recordKey(kindOf(model), String(row.id))) : null) as never;
      },
      async incrementOne({ model, where, increment, set }) {
        if (Object.keys(increment).length > 0) throw new Error("Este almacén no lleva contadores");
        const kind = kindOf(model);
        const [row] = await findAll(model, where);
        if (!row) return null;
        // Dos renovaciones a la vez con el mismo token: solo la primera pasa.
        if (!(await kv.set(`mcp:rotation:${kind}:${String(row.id)}`, 1, { nx: true, ex: ROTATION_CLAIM_TTL }))) return null;
        return (await updateRecord(kind, row, (set ?? {}) as Row)) as never;
      },
    }),
  });
};

// ── Lo que usa el resto de la función ─────────────────────────────────────────

/** Token de acceso por su hash, tal cual está guardado: quien lo pide comprueba caducidad, destinatario y permiso. */
export function readAccessToken(hash: string): Promise<AccessTokenRow | null> {
  return kv.get<AccessTokenRow>(recordKey("at", hash));
}

/** Borra los tokens de una persona: todos, o solo los de unos permisos. */
export async function deleteTokens(userId: string, grantIds?: readonly string[]): Promise<void> {
  const index = userTokensKey(userId);
  const fields = Object.entries(await kv.hgetall<TokenEntry>(index))
    .filter(([, entry]) => !grantIds || grantIds.includes(entry.grantId))
    .map(([field]) => field);
  if (fields.length === 0) return;
  await kv.atomic(
    fields.flatMap((field): KVOp[] => [
      { op: "del", key: `mcp:${field}` },
      { op: "hdel", key: index, field },
    ]),
  );
}

/** Borra lo recién aceptado, que de todos modos caduca en minutos. */
export async function deleteConsents(userId: string, clientIds: readonly string[]): Promise<void> {
  if (clientIds.length) await kv.del(...clientIds.map((clientId) => recordKey("consent", `${userId}:${clientId}`)));
}

/** Ficha de un programa: el nombre que dice tener. null si no se ha registrado o ha caducado. */
export async function readClient(clientId: string): Promise<{ name: string | null } | null> {
  const client = await kv.get<Row>(recordKey("client", clientId));
  return client && { name: text(client.name) };
}
