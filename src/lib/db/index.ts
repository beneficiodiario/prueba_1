import "server-only";
import { randomUUID } from "node:crypto";
import { kv, type KVOp } from "@/lib/kv";
import type {
  AccountInvite,
  AccountMember,
  AccountSplit,
  Asset,
  AssistantGrant,
  Budget,
  CaptureDevice,
  CapturedPayment,
  CollectionCard,
  Connection,
  ConnectionState,
  CustomCategory,
  DividendPayment,
  MoneyAccount,
  MoneyTransfer,
  PriceAlert,
  Property,
  PushDevice,
  RecurringExpense,
  SavingsGoal,
  SharedAccountLink,
  SplitExpense,
  Tag,
  InvestmentOp,
  Receipt,
  Transaction,
  TransactionRule,
  Wallet,
  WalletBalance,
} from "./schema";

/**
 * Base de datos de la aplicación sobre Upstash Redis.
 *
 * Los datos de cada usuario viven en sus propias claves, así que una consulta
 * nunca puede tocar los de otra persona. La única excepción son las cuentas compartidas:
 * quien se une lee y escribe en los datos del titular, siempre a través de
 * `src/features/accounts/sharing.ts`, que comprueba la membresía y se limita a esa cuenta.
 *
 *   u:<userId>:tx        hash  id → movimiento          (tables.transactions)
 *   u:<userId>:cat       hash  id → categoría propia     (tables.categories)
 *   u:<userId>:bud       hash  id → presupuesto          (tables.budgets)
 *   u:<userId>:rcp       hash  id → ticket               (tables.receipts)
 *   u:<userId>:ast       hash  id → activo               (tables.assets)
 *   u:<userId>:ops       hash  id → operación            (tables.investmentOps)
 *   u:<userId>:wal       hash  id → wallet               (tables.wallets)
 *   u:<userId>:wbal      hash  id → saldo de wallet      (tables.walletBalances)
 *   u:<userId>:rec       hash  id → gasto recurrente     (tables.recurring)
 *   u:<userId>:spl       hash  id → gasto compartido     (tables.splits)
 *   u:<userId>:push      hash  id → dispositivo con avisos (tables.pushDevices)
 *   u:<userId>:crd       hash  id → carta de colección   (tables.cards)
 *   u:<userId>:acc       hash  id → cuenta de dinero     (tables.accounts)
 *   u:<userId>:trf       hash  id → traspaso             (tables.transfers)
 *   u:<userId>:mbr       hash  id → persona con acceso a una cuenta suya  (tables.accountMembers)
 *   u:<userId>:inv       hash  id → invitación pendiente a una cuenta     (tables.accountInvites)
 *   u:<userId>:asp       hash  id → reparto de una cuenta compartida suya (tables.accountSplits)
 *   u:<userId>:shm       hash  id → cuenta ajena a la que se ha unido     (tables.sharedWithMe)
 *   u:<userId>:alr       hash  id → alerta de precio     (tables.priceAlerts)
 *   u:<userId>:tag       hash  id → etiqueta             (tables.tags)
 *   u:<userId>:rul       hash  id → regla de movimientos (tables.rules)
 *   u:<userId>:gol       hash  id → objetivo de ahorro   (tables.goals)
 *   u:<userId>:prp       hash  id → inmueble             (tables.properties)
 *   u:<userId>:div       hash  id → dividendo cobrado    (tables.dividends)
 *   u:<userId>:con       hash  id → conexión con un bróker, con sus claves cifradas (tables.connections)
 *   u:<userId>:cst       hash  id → qué se ha leído ya de cada conexión (tables.connectionStates)
 *   u:<userId>:cdv       hash  id → móvil que apunta pagos (tables.captureDevices)
 *   u:<userId>:cpt       hash  id → pago llegado del móvil (tables.capturedPayments)
 *   u:<userId>:asg       hash  id → permiso de un asistente (tables.assistantGrants)
 *   u:<userId>:settings  valor     preferencias          (src/server/settings.ts)
 *   u:<userId>:imp       valor     última importación de un CSV, para deshacerla (src/features/transactions/import)
 *   u:<userId>:impbrk    valor     última importación de un bróker, para deshacerla (src/features/connections)
 *   u:<userId>:rulrun    hash      última regla aplicada a movimientos ya apuntados, para deshacerla (src/features/rules)
 *   u:<userId>:img:<f>   valor     foto de ticket (base64), una clave por foto (src/server/storage.ts)
 *   u:<userId>:imgs      hash      fichero → bytes que ocupa la foto guardada (base64)
 *   u:<userId>:profile   valor     perfil (nombre público, dirección, marco, marcos conseguidos…)
 *   u:<userId>:avatar    valor     foto de perfil (WebP 256×256 en base64)
 *   u:<userId>:refs      hash      persona invitada → 0 (aún sin movimientos) | 1 (ya cuenta)
 *   u:<userId>:invitedBy valor     quién le invitó (src/features/profile/server)
 *   u:<userId>:blocks    hash      personas a las que ha bloqueado (src/features/profile/server/blocks.ts)
 *   u:<userId>:blockedBy hash      quién le ha bloqueado, para borrar su rastro con la cuenta
 *   u:<userId>:plan      valor     lo que ha pagado: plan e informes (src/features/plans)
 *   u:<userId>:investor  valor     ajustes de las herramientas de Investor (src/features/investor)
 *   u:<userId>:daily     valor     experiencia, racha y metas de «Tu día» (src/features/daily)
 *   u:<userId>:recst     valor     huso y propuestas descartadas de los recurrentes (src/features/recurring)
 *
 * Claves globales: `ba:*` (cuentas y sesiones), `pc:*` (caché de precios),
 * `rl:*` (límites de uso), `lock:*` (cerrojos), `outbox:*` (correo en modo demo),
 * `stats:img:bytes` (bytes de fotos guardadas en toda la instalación),
 * `stats:avatar:bytes` (bytes de fotos de perfil), `stats:goals` (cuántas veces sale y se consigue
 * cada meta diaria, sin decir a quién), `profile:handle:<dirección>` y
 * `profile:ref:<código>` (dirección pública y código de invitación → id; se sueltan al
 * cambiarlos y al borrar la cuenta), y `share:<hash>` (enlace de invitación a una cuenta → titular
 * e invitación; caduca solo), `splitlink:<hash>` (enlace público de un gasto dividido → quien lo creó
 * y reparto; caduca solo), `capture:<hash>` (código de un móvil que apunta pagos → persona y móvil; se
 * suelta al retirarlo y al borrar la cuenta), `plans:users` (quién ha pagado alguna vez, para la revisión diaria),
 * `plans:payment:<cobro>` (cobro de Stripe → persona, para las devoluciones; caduca solo),
 * `recurring:auto` (quién tiene recurrentes que se apuntan solos, para la tarea diaria),
 * `connections:users` (quién tiene conexiones con brókers → cuándo se revisaron, para la misma tarea) y `mcp:*`
 * (programas, códigos y tokens de los asistentes conectados, solo como hash; ver src/features/assistants/oauth-store.ts).
 *
 * No hay SQL: cada tabla se lee entera (`all`) y se filtra, ordena y agrega en
 * memoria. Un usuario tiene como mucho unos miles de filas, así que es una sola
 * orden a Redis. Carga cada tabla UNA vez por petición y calcula a partir de ahí.
 */

export { kv } from "@/lib/kv";
export type { KVOp } from "@/lib/kv";

/** Identificador nuevo para una fila. */
export function newId(): string {
  return randomUUID();
}

const USER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

/** Clave de un dato del usuario. Rechaza ids que no sean seguros para formar claves. */
export function userKey(userId: string, name: string): string {
  if (!USER_ID_RE.test(userId)) throw new Error("Identificador de usuario no válido.");
  return `u:${userId}:${name}`;
}

export interface UserTable<Row extends { id: string }> {
  /** Nombre corto de la tabla (sufijo de la clave). */
  readonly name: string;
  /** Todas las filas del usuario (una sola orden). El orden no está garantizado. */
  all(userId: string): Promise<Row[]>;
  get(userId: string, id: string): Promise<Row | null>;
  getMany(userId: string, ids: string[]): Promise<Row[]>;
  count(userId: string): Promise<number>;
  /** Crea o sustituye la fila completa. */
  put(userId: string, row: Row): Promise<void>;
  putMany(userId: string, rows: Row[]): Promise<void>;
  /** Crea la fila solo si no existe ya ese id. Devuelve true si la creó. */
  insertIfAbsent(userId: string, row: Row): Promise<boolean>;
  /**
   * Lee, mezcla el cambio y guarda solo si la fila sigue existiendo (HSET condicionado):
   * si otra petición la borró entretanto, devuelve null y NO la vuelve a crear. Dos
   * actualizaciones a la vez sobre la MISMA fila siguen pudiendo pisarse (gana la última);
   * si eso importa, envuélvelo en `withUserLock`.
   */
  update(userId: string, id: string, patch: Partial<Row>): Promise<Row | null>;
  /** Sustituye la fila completa solo si existe. Devuelve false si ya no estaba. */
  replaceIfExists(userId: string, row: Row): Promise<boolean>;
  delete(userId: string, id: string): Promise<boolean>;
  deleteMany(userId: string, ids: string[]): Promise<number>;
  /** Borra la tabla entera del usuario. */
  clear(userId: string): Promise<void>;
  /** Escrituras para agrupar con `kv.atomic([...])` (varias tablas, todo o nada). */
  putOp(userId: string, row: Row): KVOp;
  putManyOp(userId: string, rows: readonly Row[]): KVOp;
  deleteOp(userId: string, id: string): KVOp;
}

function defineUserTable<Row extends { id: string }>(name: string): UserTable<Row> {
  const key = (userId: string) => userKey(userId, name);
  return {
    name,
    all: (userId) => kv.hvals<Row>(key(userId)),
    get: (userId, id) => (id ? kv.hget<Row>(key(userId), id) : Promise.resolve(null)),
    async getMany(userId, ids) {
      if (ids.length === 0) return [];
      const rows = await kv.hmget<Row>(key(userId), ids);
      return rows.filter((row): row is Row => row !== null);
    },
    count: (userId) => kv.hlen(key(userId)),
    put: (userId, row) => kv.hset(key(userId), { [row.id]: row }),
    async putMany(userId, rows) {
      if (rows.length === 0) return;
      // Un solo HSET (o, si hay muchas filas, todas sus tandas en un único MULTI/EXEC): todo o nada.
      await kv.hset(key(userId), Object.fromEntries(rows.map((row) => [row.id, row])));
    },
    insertIfAbsent: (userId, row) => kv.hsetnx(key(userId), row.id, row),
    async update(userId, id, patch) {
      if (!id) return null;
      const current = await kv.hget<Row>(key(userId), id);
      if (!current) return null;
      const next = { ...current, ...patch, id: current.id } as Row;
      return (await kv.hsetIfExists(key(userId), id, next)) ? next : null;
    },
    replaceIfExists: (userId, row) => kv.hsetIfExists(key(userId), row.id, row),
    async delete(userId, id) {
      return (await kv.hdel(key(userId), id)) > 0;
    },
    deleteMany: (userId, ids) => (ids.length ? kv.hdel(key(userId), ...ids) : Promise.resolve(0)),
    async clear(userId) {
      await kv.del(key(userId));
    },
    putOp: (userId, row) => ({ op: "hset", key: key(userId), field: row.id, value: row }),
    putManyOp: (userId, rows) => ({ op: "hmset", key: key(userId), entries: Object.fromEntries(rows.map((row) => [row.id, row])) }),
    deleteOp: (userId, id) => ({ op: "hdel", key: key(userId), field: id }),
  };
}

/** Tablas por usuario. Si añades una, se borra sola al eliminar la cuenta (ver `USER_KEY_NAMES`). */
export const tables = {
  transactions: defineUserTable<Transaction>("tx"),
  categories: defineUserTable<CustomCategory>("cat"),
  budgets: defineUserTable<Budget>("bud"),
  receipts: defineUserTable<Receipt>("rcp"),
  assets: defineUserTable<Asset>("ast"),
  investmentOps: defineUserTable<InvestmentOp>("ops"),
  wallets: defineUserTable<Wallet>("wal"),
  walletBalances: defineUserTable<WalletBalance>("wbal"),
  recurring: defineUserTable<RecurringExpense>("rec"),
  splits: defineUserTable<SplitExpense>("spl"),
  cards: defineUserTable<CollectionCard>("crd"),
  accounts: defineUserTable<MoneyAccount>("acc"),
  transfers: defineUserTable<MoneyTransfer>("trf"),
  accountMembers: defineUserTable<AccountMember>("mbr"),
  accountInvites: defineUserTable<AccountInvite>("inv"),
  accountSplits: defineUserTable<AccountSplit>("asp"),
  sharedWithMe: defineUserTable<SharedAccountLink>("shm"),
  pushDevices: defineUserTable<PushDevice>("push"),
  priceAlerts: defineUserTable<PriceAlert>("alr"),
  tags: defineUserTable<Tag>("tag"),
  rules: defineUserTable<TransactionRule>("rul"),
  goals: defineUserTable<SavingsGoal>("gol"),
  properties: defineUserTable<Property>("prp"),
  dividends: defineUserTable<DividendPayment>("div"),
  connections: defineUserTable<Connection>("con"),
  connectionStates: defineUserTable<ConnectionState>("cst"),
  captureDevices: defineUserTable<CaptureDevice>("cdv"),
  capturedPayments: defineUserTable<CapturedPayment>("cpt"),
  assistantGrants: defineUserTable<AssistantGrant>("asg"),
} as const;

/** Claves del usuario que no son tablas. */
export const SETTINGS_KEY = "settings";
/** Última importación de un CSV (`ImportBatch`). */
export const LAST_IMPORT_KEY = "imp";
/** Última importación desde un archivo de un bróker (`BrokerImport`). */
export const LAST_BROKER_IMPORT_KEY = "impbrk";
/** Última regla aplicada a movimientos ya apuntados (`RuleRun` y sus cambios). */
export const LAST_RULE_RUN_KEY = "rulrun";
/** Prefijo de las fotos (una clave por foto: `u:<userId>:img:<fichero>`). */
export const IMAGES_KEY = "img";
/** Índice (hash fichero → bytes guardados) de las fotos del usuario. */
export const IMAGE_INDEX_KEY = "imgs";
/** Perfil (src/features/profile/server). */
export const PROFILE_KEY = "profile";
/** Foto de perfil. */
export const AVATAR_KEY = "avatar";
/** Personas invitadas por el usuario. */
export const REFERRALS_KEY = "refs";
/** Quién invitó al usuario. */
export const INVITED_BY_KEY = "invitedBy";
/** Personas a las que ha bloqueado. */
export const BLOCKS_KEY = "blocks";
/** Quién ha bloqueado al usuario (solo para borrar su rastro con la cuenta). */
export const BLOCKED_BY_KEY = "blockedBy";
/** Avisos ya enviados (`PushState`). */
export const PUSH_STATE_KEY = "pushed";
/** Lo que ha pagado (`PlanRecord`). */
export const PLAN_KEY = "plan";
/** Ajustes de las herramientas de Investor (`InvestorSettings`). */
export const INVESTOR_KEY = "investor";
/** Experiencia, racha y metas de «Tu día» (`DailyState`). */
export const DAILY_KEY = "daily";
/** Huso y propuestas descartadas de los recurrentes (`RecurringState`). */
export const RECURRING_STATE_KEY = "recst";

/** Todos los sufijos de clave con datos de un usuario (para borrar la cuenta y para exportar). */
export const USER_KEY_NAMES: readonly string[] = [
  ...Object.values(tables).map((t) => t.name),
  SETTINGS_KEY,
  LAST_IMPORT_KEY,
  LAST_BROKER_IMPORT_KEY,
  LAST_RULE_RUN_KEY,
  IMAGES_KEY,
  IMAGE_INDEX_KEY,
  PROFILE_KEY,
  AVATAR_KEY,
  REFERRALS_KEY,
  INVITED_BY_KEY,
  BLOCKS_KEY,
  BLOCKED_BY_KEY,
  PUSH_STATE_KEY,
  PLAN_KEY,
  INVESTOR_KEY,
  DAILY_KEY,
  RECURRING_STATE_KEY,
];

/**
 * Todos los ámbitos de cerrojo por usuario que usa la aplicación. `withUserLock` solo acepta
 * estos, y la baja de la cuenta (`takeOverUserLocks`) los toma todos para frenar a quien
 * estuviera escribiendo. Si añades uno, añádelo aquí.
 */
export const USER_LOCK_SCOPES = ["movimientos", "carteras", "inversiones", "fotos", "perfil", "herramientas", "diario"] as const;
export type UserLockScope = (typeof USER_LOCK_SCOPES)[number];

/** Clave del cerrojo de un ámbito del usuario. */
function lockKey(userId: string, scope: UserLockScope): string {
  return `lock:${userKey(userId, scope)}`;
}

/** Reintentos como mucho al esperar un cerrojo ocupado (cada uno es una orden SET NX). */
const LOCK_MAX_ATTEMPTS = 12;

/**
 * Ejecuta `fn` con un cerrojo por usuario y ámbito (p. ej. "inversiones"), para que dos
 * peticiones simultáneas no lean el mismo estado y se pisen (vender dos veces lo mismo…).
 * Dentro no debe haber llamadas lentas a terceros: el cerrojo caduca solo a los `ttlMs`
 * (10 s por defecto; pasa uno mayor si la sección puede tardar más).
 * Mientras espera, reintenta con esperas crecientes: como mucho `LOCK_MAX_ATTEMPTS` órdenes
 * y nunca más allá de `waitMs`.
 */
export async function withUserLock<T>(
  userId: string,
  scope: UserLockScope,
  fn: () => Promise<T>,
  opts: { ttlMs?: number; waitMs?: number } = {},
): Promise<T> {
  const key = lockKey(userId, scope);
  const token = randomUUID();
  const ttlSeconds = Math.max(1, Math.ceil((opts.ttlMs ?? 10_000) / 1000));
  const deadline = Date.now() + (opts.waitMs ?? 8_000);
  for (let attempt = 1; ; attempt++) {
    if (await kv.set(key, token, { nx: true, ex: ttlSeconds })) break;
    const remaining = deadline - Date.now();
    if (attempt >= LOCK_MAX_ATTEMPTS || remaining <= 0) {
      throw new LockTimeoutError("Hay otra operación en curso. Inténtalo de nuevo en unos segundos.");
    }
    // 50, 100, 200, 400, 800, 1500, 1500… ms (con algo de azar), sin pasarse del plazo.
    const backoff = Math.min(50 * 2 ** (attempt - 1), 1500) * (0.8 + Math.random() * 0.4);
    await new Promise((resolve) => setTimeout(resolve, Math.min(backoff, remaining)));
  }
  try {
    return await fn();
  } finally {
    await kv.compareAndDelete(key, token).catch(() => false);
  }
}

/**
 * Baja de la cuenta: ocupa TODOS los cerrojos del usuario durante `ttlSeconds` y no los
 * suelta. Quien llegue después o siga esperando (p. ej. una sincronización de wallets lanzada
 * con `after()`) se queda sin cerrojo y falla en vez de escribir claves `u:<id>:*` que ya no
 * tendrían dueño. Si alguien tiene un cerrojo en ese momento, se le deja terminar (hasta
 * `waitMs`); si no lo suelta a tiempo, se le quita igualmente (su escritura, si llega antes
 * del barrido final de la baja, se borra con él).
 * Devuelve la ficha con la que quedan ocupados, para poder soltarlos (`releaseUserLocks`)
 * si la baja no llega a completarse.
 */
export async function takeOverUserLocks(userId: string, opts: { ttlSeconds?: number; waitMs?: number } = {}): Promise<string> {
  const ttlSeconds = opts.ttlSeconds ?? 90;
  const deadline = Date.now() + (opts.waitMs ?? 10_000);
  const token = `purge:${randomUUID()}`;
  let pending: UserLockScope[] = [...USER_LOCK_SCOPES];
  for (let attempt = 1; pending.length > 0; attempt++) {
    const taken = await Promise.all(pending.map((scope) => kv.set(lockKey(userId, scope), token, { nx: true, ex: ttlSeconds })));
    pending = pending.filter((_, i) => !taken[i]);
    if (pending.length === 0) break;
    const remaining = deadline - Date.now();
    if (attempt >= LOCK_MAX_ATTEMPTS || remaining <= 0) {
      await kv.atomic(pending.map((scope) => ({ op: "set" as const, key: lockKey(userId, scope), value: token, ex: ttlSeconds })));
      break;
    }
    const backoff = Math.min(50 * 2 ** (attempt - 1), 1500);
    await new Promise((resolve) => setTimeout(resolve, Math.min(backoff, remaining)));
  }
  return token;
}

/**
 * Suelta los cerrojos que ocupó `takeOverUserLocks` con esa ficha (y solo esos). Para cuando
 * la baja falla a mitad: la cuenta sigue existiendo y tiene que poder seguir escribiendo.
 */
export async function releaseUserLocks(userId: string, token: string): Promise<void> {
  await Promise.all(USER_LOCK_SCOPES.map((scope) => kv.compareAndDelete(lockKey(userId, scope), token).catch(() => false)));
}

export class LockTimeoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LockTimeoutError";
  }
}
