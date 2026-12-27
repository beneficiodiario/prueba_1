import "server-only";
import { gunzipSync, gzipSync } from "node:zlib";
import { z } from "zod";
import { baseCurrencyOf, isoDate, locked, money } from "@/features/investments/store";
import { kv, newId, tables, type KVOp } from "@/lib/db";
import { CONNECTION_PROVIDERS, type Asset, type Connection, type ConnectionHolding, type ConnectionProvider, type ConnectionState } from "@/lib/db/schema";
import { addDays, dateInTimeZone, todayISO } from "@/lib/dates";
import { fromCents } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { normalizeCurrency } from "@/server/market/yahoo";
import { emptyReading, mergeReading, type Reading, type Trade } from "../model";
import { emptyState, pendingRows, reconcile, rowReviews, type Rows } from "../plan";
import { ownPriceId, providerInfo } from "../providers";
import { needsNewKey, problemText } from "../text";
import type { ConnectionView, ReadStep } from "../types";
import { adapters, type Secrets } from "./adapters";
import { ConnectionError } from "./http";
import { loadBook, removeRows, saveRows, splitsIn, type Saved } from "./ledger";
import { linkInstruments } from "./listings";
import { prepareRows, rowId, splitsFor } from "./prepare";
import { CONNECTION_USERS_KEY } from "./traces";
import { connectionsEnabled, openSecret, sealSecret } from "./vault";
import { toConnectionView } from "./view";

/**
 * Conexiones de solo lectura. Leer va por pasos: cada uno pide páginas durante unos segundos y guarda por dónde va, así que
 * una cuenta con años de historial no choca con el tiempo máximo de una petición. Al acabar, lo leído se casa con los
 * activos de Velora y se apunta de una vez. La red va siempre fuera del cerrojo de inversiones; dentro solo se guarda.
 */

/** Lo que dura un paso leyendo. El último, además, apunta: por eso cada página que lo llama necesita `maxDuration` de 60 s. */
const STEP_MS = 20_000;
/** Lo que ocupa una lectura en marcha si se corta sin avisar. */
const BUSY_MS = 70_000;
/** Con menos tiempo por delante, apuntar se deja para el paso siguiente. */
const SAVE_MS = 10_000;
/** Más antigua, una lectura a medias se empieza de nuevo. */
const STAGED_MS = 48 * 60 * 60_000;
/** Cuánto se vuelve a leer hacia atrás: los brókers corrigen y liquidan con retraso. */
const OVERLAP_DAYS = 30;
const MAX_ENTRIES = 5_000;

const notFound = () => new ApiError(404, tr("Esa conexión ya no existe.", "That connection no longer exists."));
const changed = () => new ApiError(409, tr("La conexión ha cambiado mientras tanto. Recarga la página.", "The connection has changed in the meantime. Reload the page."));

function assertEnabled(): void {
  if (!connectionsEnabled()) throw new ApiError(404, tr("Las conexiones no están disponibles.", "Connections aren’t available."));
}

const nameOf = (provider: ConnectionProvider) => providerInfo(provider, tr).name;
const toApiError = (error: unknown, provider: ConnectionProvider): unknown =>
  error instanceof ConnectionError ? new ApiError(needsNewKey(error.problem) ? 400 : 503, problemText(error.problem, nameOf(provider), tr)) : error;

// ───────────────────────── Lectura a medias ─────────────────────────

interface Staged {
  cursor: string | null;
  finished: boolean;
  reading: Reading;
  since: string | null;
  startedAt: number;
}

const pack = (staged: Staged): string => gzipSync(JSON.stringify(staged)).toString("base64");

function unpack(text: string | null): Staged | null {
  if (!text) return null;
  try {
    const staged = JSON.parse(gunzipSync(Buffer.from(text, "base64")).toString("utf8")) as Staged;
    return Date.now() - staged.startedAt < STAGED_MS ? staged : null;
  } catch {
    return null;
  }
}

// ───────────────────────── Consultas ─────────────────────────

const stateOf = async (userId: string, id: string): Promise<ConnectionState> => (await tables.connectionStates.get(userId, id)) ?? emptyState(id);

export async function listConnections(userId: string): Promise<ConnectionView[]> {
  if (!connectionsEnabled()) return [];
  const connections = await tables.connections.all(userId);
  if (connections.length === 0) return [];
  const [states, book] = await Promise.all([tables.connectionStates.all(userId), loadBook(userId)]);
  return connections
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((c) => toConnectionView(c, states.find((s) => s.id === c.id) ?? emptyState(c.id), book));
}

async function viewOf(userId: string, connection: Connection): Promise<ConnectionView> {
  const [state, book] = await Promise.all([stateOf(userId, connection.id), loadBook(userId)]);
  return toConnectionView(connection, state, book);
}

// ───────────────────────── Conectar y cambiar la clave ─────────────────────────

const providerSchema = z.enum(CONNECTION_PROVIDERS);

function parseSecrets(provider: ConnectionProvider, raw: unknown): Secrets {
  const { fields, name } = providerInfo(provider, tr);
  const wrong = tr("No tiene el formato esperado. Cópialo otra vez.", "That isn’t the expected format. Copy it again.");
  const shape = Object.fromEntries(fields.map((f) => [f.name, z.string({ error: () => tr(`Falta este dato de ${name}.`, `This ${name} detail is missing.`) }).trim().regex(f.pattern, { error: wrong })]));
  return parseOrThrow(z.object(shape), raw) as Secrets;
}

async function check(provider: ConnectionProvider, secrets: Secrets): Promise<void> {
  try {
    await adapters[provider].check(secrets);
  } catch (error) {
    throw toApiError(error, provider);
  }
}

export async function connect(userId: string, rawProvider: unknown, rawSecrets: unknown): Promise<ConnectionView> {
  assertEnabled();
  const provider = parseOrThrow(providerSchema, rawProvider);
  const secrets = parseSecrets(provider, rawSecrets);
  const already = () => new ApiError(409, tr(`Ya tienes conectado ${nameOf(provider)}.`, `${nameOf(provider)} is already connected.`));
  if ((await tables.connections.all(userId)).some((c) => c.provider === provider)) throw already();
  await check(provider, secrets);

  const now = Date.now();
  const id = newId();
  const connection: Connection = {
    id,
    userId,
    provider,
    secret: sealSecret(secrets, { userId, connectionId: id }),
    lastReadAt: null,
    lastTryAt: null,
    problem: null,
    busyUntil: null,
    skipped: 0,
    createdAt: now,
    updatedAt: now,
  };
  await locked(userId, async () => {
    if ((await tables.connections.all(userId)).some((c) => c.provider === provider)) throw already();
    await kv.atomic([tables.connections.putOp(userId, connection), tables.connectionStates.putOp(userId, emptyState(id)), { op: "hset", key: CONNECTION_USERS_KEY, field: userId, value: now }]);
  });
  return viewOf(userId, connection);
}

export async function changeKey(userId: string, id: string, rawSecrets: unknown): Promise<ConnectionView> {
  assertEnabled();
  const { provider } = (await tables.connections.get(userId, id)) ?? raise(notFound());
  const secrets = parseSecrets(provider, rawSecrets);
  await check(provider, secrets);
  const saved = await locked(userId, async () => {
    const connection = (await tables.connections.get(userId, id)) ?? raise(notFound());
    const next: Connection = { ...connection, secret: sealSecret(secrets, { userId, connectionId: id }), problem: null, busyUntil: null, updatedAt: Date.now() };
    // Lo leído a medias iba con la clave anterior.
    await kv.atomic([tables.connections.putOp(userId, next), tables.connectionStates.putOp(userId, { ...(await stateOf(userId, id)), staged: null })]);
    return next;
  });
  return viewOf(userId, saved);
}

function raise(error: Error): never {
  throw error;
}

// ───────────────────────── Leer ─────────────────────────

/** Reserva la conexión para que no se lea dos veces a la vez. Null si ya se está leyendo. */
const claim = (userId: string, id: string): Promise<{ connection: Connection; state: ConnectionState } | null> =>
  locked(userId, async () => {
    const [connection, state] = await Promise.all([tables.connections.get(userId, id), stateOf(userId, id)]);
    if (!connection) throw notFound();
    const now = Date.now();
    if (connection.busyUntil && connection.busyUntil > now) return null;
    const busy: Connection = { ...connection, busyUntil: now + BUSY_MS, lastTryAt: now };
    await tables.connections.put(userId, busy);
    return { connection: busy, state };
  });

/** Guarda cómo queda la conexión, si nadie la ha quitado ni le ha cambiado la clave mientras se leía. */
const release = (userId: string, claimed: Connection, patch: Partial<Connection>, statePatch: Partial<ConnectionState> = {}): Promise<Connection> =>
  locked(userId, async () => {
    const [current, state] = await Promise.all([tables.connections.get(userId, claimed.id), stateOf(userId, claimed.id)]);
    if (!current) throw notFound();
    if (current.secret !== claimed.secret) throw changed();
    const next: Connection = { ...current, busyUntil: null, updatedAt: Date.now(), ...patch };
    await kv.atomic([tables.connections.putOp(userId, next), tables.connectionStates.putOp(userId, { ...state, ...statePatch })]);
    return next;
  });

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Pide páginas hasta acabar o hasta que se agote el tiempo. Devuelve lo que pide esperar el proveedor. */
async function readPages(provider: ConnectionProvider, secrets: Secrets, staged: Staged, deadline: number): Promise<number> {
  while (!staged.finished && Date.now() < deadline) {
    try {
      const { cursor, ...page } = await adapters[provider].next(secrets, staged.cursor, staged.since);
      staged.reading = mergeReading(staged.reading, page);
      staged.cursor = cursor;
      staged.finished = cursor === null;
      if (staged.reading.entries.length > MAX_ENTRIES) throw new ConnectionError("full");
    } catch (error) {
      if (!(error instanceof ConnectionError) || error.problem !== "busy") throw error;
      const wait = Math.max(1_000, error.waitMs);
      if (Date.now() + wait >= deadline) return wait;
      await pause(wait);
    }
  }
  return 0;
}

/** Un paso de la lectura. Repetirlo hasta que `done`: los problemas del proveedor también acaban la lectura. */
export async function readStep(userId: string, id: string, stepMs = STEP_MS): Promise<ReadStep> {
  assertEnabled();
  const started = Date.now();
  const claimed = await claim(userId, id);
  if (!claimed) {
    const connection = (await tables.connections.get(userId, id)) ?? raise(notFound());
    return { done: false, waitMs: 5_000, read: 0, connection: await viewOf(userId, connection) };
  }
  const { connection, state } = claimed;
  const { provider } = connection;
  const today = todayISO();
  const staged: Staged = unpack(state.staged) ?? {
    cursor: null,
    finished: false,
    reading: emptyReading(),
    since: connection.lastReadAt ? addDays(dateInTimeZone(new Date(connection.lastReadAt)), -OVERLAP_DAYS) : null,
    startedAt: started,
  };
  const step = async (saved: Connection, done: boolean, waitMs = 0): Promise<ReadStep> => ({ done, waitMs, read: staged.reading.entries.length, connection: await viewOf(userId, saved) });

  try {
    const opened = openSecret(connection.secret, { userId, connectionId: id });
    if (!opened) throw new ConnectionError("key");
    const waitMs = await readPages(provider, opened.secrets, staged, started + stepMs);
    const resealed = opened.outdated ? { secret: sealSecret(opened.secrets, { userId, connectionId: id }) } : {};
    // Apuntar también lleva su tiempo: si queda poco, en el paso siguiente.
    if (!staged.finished || Date.now() > started + Math.max(SAVE_MS, stepMs / 2)) {
      return await step(await release(userId, connection, resealed, { staged: pack(staged) }), false, waitMs);
    }
    const saved = await ingest(userId, connection, state, staged.reading, today);
    return await step(opened.outdated ? await release(userId, saved, resealed) : saved, true);
  } catch (error) {
    const problem = error instanceof ConnectionError ? error.problem : null;
    // Lo leído vale para el siguiente intento si lo que falla se arregla solo.
    const keep = problem === "market" || problem === "down" || problem === "busy";
    const saved = await release(userId, connection, { problem: problem ?? "format" }, { staged: keep ? pack(staged) : null }).catch(() => null);
    if (!problem || !saved) throw error;
    return step(saved, true);
  }
}

/** Unidades por activo, sumando las cuentas y las monedas en las que el bróker las tiene repartidas. */
function holdingsOf(reading: Reading, assets: ReadonlyMap<string, Asset>): ConnectionHolding[] | null {
  if (!reading.holdings) return null;
  const currencyOf = new Map(reading.instruments.map((i) => [i.key, i.currency]));
  const held = new Map<string, ConnectionHolding>();
  for (const h of reading.holdings) {
    const asset = assets.get(h.key);
    if (!asset || !(h.units > 0)) continue;
    const { currency, divisor } = normalizeCurrency(currencyOf.get(h.key));
    const cost = h.cost === null ? null : h.cost / divisor;
    const before = held.get(asset.id);
    const units = (before?.units ?? 0) + h.units;
    const mean = !before ? cost : before.cost === null || cost === null || before.currency !== currency ? null : (before.cost * before.units + cost * h.units) / units;
    held.set(asset.id, { assetId: asset.id, units, cost: mean, currency });
  }
  return [...held.values()];
}

/** El precio de lo que no cotiza lo pone el bróker en cada lectura. */
function ownPrices(connection: Connection, reading: Reading, assets: readonly Asset[]): Asset[] {
  const byProviderId = new Map(assets.filter((a) => a.provider === "manual").map((a) => [a.providerId, a]));
  const currencyOf = new Map(reading.instruments.map((i) => [i.key, i.currency]));
  return (reading.holdings ?? []).flatMap((h) => {
    const asset = byProviderId.get(ownPriceId(connection.provider, h.key));
    const { currency, divisor } = normalizeCurrency(currencyOf.get(h.key));
    return asset && h.price && currency === asset.quoteCurrency && asset.manualPrice !== h.price / divisor ? [{ ...asset, manualPrice: h.price / divisor }] : [];
  });
}

/** El estado que queda después de guardar: qué falta por decidir y si las unidades cuadran. */
function nextState(state: ConnectionState, { plan, book, renamed }: Saved, fresh: Rows, drafts: readonly Asset[], splits: Parameters<typeof splitsIn>[0], today: string): ConnectionState {
  const move = (id: string) => renamed.get(id) ?? id;
  const written = new Set([...book.ops, ...book.payments].map((r) => r.id));
  const holdings = state.holdings?.map((h) => ({ ...h, assetId: move(h.assetId) })) ?? null;
  // También lo que ya estaba de una conexión anterior o de un archivo: con el mismo id, es la misma operación.
  const seen = new Set([...state.seen, ...[...fresh.ops, ...fresh.payments].flatMap((r) => (written.has(r.id) || plan.twins.has(r.id) ? [r.id] : []))]);
  const matched = { ...state.matched, ...Object.fromEntries(plan.twins) };
  const reviews = rowReviews(plan);
  const known = new Map([...drafts, ...book.assets].map((a) => [a.id, a]));
  const own = new Set([...seen, ...Object.values(matched), ...plan.duplicates.matches.values()]);
  const splitsOf = splitsIn(new Map([...splits].map(([id, list]) => [move(id), list])));
  const accepted = Object.fromEntries(Object.entries(state.accepted).map(([id, units]) => [move(id), units]));
  const isCrypto = (assetId: string) => known.get(assetId)?.kind === "crypto";
  const differences = holdings ? reconcile({ holdings, ops: book.ops, uncovered: plan.uncovered, own, accepted, isCrypto, splitsOf, today }) : [];
  const all = [...reviews, ...differences];
  const needed = new Set([...(holdings ?? []).map((h) => h.assetId), ...pendingRows(reviews).ops.map((o) => o.assetId), ...pendingRows(reviews).payments.map((p) => p.assetId)]);
  const stored = new Set(book.assets.map((a) => a.id));
  return {
    ...state,
    seen: [...seen],
    matched,
    holdings,
    accepted,
    links: Object.fromEntries(Object.entries(state.links).map(([key, id]) => [key, move(id)])),
    drafts: drafts.filter((d) => needed.has(d.id) && !stored.has(d.id)),
    reviews: all,
  };
}

const joinRows = (a: Rows, b: Rows): Rows => ({ ops: [...a.ops, ...b.ops], payments: [...a.payments, ...b.payments] });

/** Casa lo leído con los activos y lo apunta. */
async function ingest(userId: string, connection: Connection, state: ConnectionState, reading: Reading, today: string): Promise<Connection> {
  const { provider } = connection;
  const [stored, base] = await Promise.all([tables.assets.all(userId), baseCurrencyOf(userId)]);
  const linked = await linkInstruments({ userId, source: provider, reading, links: state.links, known: [...stored, ...state.drafts] });
  const links = { ...state.links, ...Object.fromEntries([...linked.assets].map(([key, asset]) => [key, asset.id])) };
  const ids = new Set(stored.map((a) => a.id));
  const drafts = [...new Map([...state.drafts, ...linked.assets.values()].filter((a) => !ids.has(a.id)).map((a) => [a.id, a])).values()];
  const prepared = linked.incomplete ? null : await prepareRows({ userId, source: provider, entries: reading.entries, instruments: reading.instruments, assets: linked.assets, base });
  if (!prepared || prepared.incomplete) {
    // Lo ya casado no se vuelve a buscar.
    await release(userId, connection, { busyUntil: connection.busyUntil }, { links, drafts });
    throw new ConnectionError("market");
  }
  const involved = new Set([...linked.assets.values(), ...drafts].map((a) => a.id));
  for (const row of [...pendingRows(state.reviews).ops, ...pendingRows(state.reviews).payments]) involved.add(row.assetId);
  const splits = await splitsFor([...new Map([...stored, ...drafts].filter((a) => involved.has(a.id)).map((a) => [a.id, a])).values()]);

  return locked(userId, async () => {
    const [current, before] = await Promise.all([tables.connections.get(userId, connection.id), stateOf(userId, connection.id)]);
    if (!current) throw notFound();
    if (current.secret !== connection.secret) throw changed();
    const fresh = joinRows(pendingRows(before.reviews), prepared);
    const saved = await saveRows({
      userId,
      source: provider,
      fresh,
      drafts,
      splits,
      seen: new Set(before.seen),
      taken: new Set(Object.values(before.matched)),
    });
    const next = nextState({ ...before, links, holdings: holdingsOf(reading, linked.assets), staged: null }, saved, fresh, drafts, splits, today);
    const now = Date.now();
    const done: Connection = { ...current, lastReadAt: now, problem: null, busyUntil: null, skipped: reading.skipped + prepared.skipped, updatedAt: now };
    const priced = ownPrices(connection, reading, saved.book.assets);
    await kv.atomic([
      ...(priced.length > 0 ? [tables.assets.putManyOp(userId, priced)] : []),
      tables.connections.putOp(userId, done),
      tables.connectionStates.putOp(userId, next),
    ]);
    return done;
  });
}

// ───────────────────────── Decidir ─────────────────────────

const decisionsSchema = z
  .array(
    z.discriminatedUnion("action", [
      z.object({ id: z.string().min(1).max(120), action: z.literal("keep") }),
      z.object({ id: z.string().min(1).max(120), action: z.literal("add") }),
      z.object({ id: z.string().min(1).max(120), action: z.literal("open"), date: isoDate, amountCents: money }),
    ]),
  )
  .min(1)
  .max(MAX_ENTRIES);

/** Aplica lo que la persona ha decidido y vuelve a repasar lo que queda: una compra que faltaba puede cubrir sus ventas. */
export async function decide(userId: string, id: string, raw: unknown): Promise<ConnectionView> {
  assertEnabled();
  const decisions = parseOrThrow(decisionsSchema, raw);
  const [connection, state, stored, base] = await Promise.all([tables.connections.get(userId, id), stateOf(userId, id), tables.assets.all(userId), baseCurrencyOf(userId)]);
  if (!connection) throw notFound();
  const known = new Map([...state.drafts, ...stored].map((a) => [a.id, a]));
  const reviews = new Map(state.reviews.map((r) => [r.id, r]));

  const seen = new Set<string>();
  const matched: Record<string, string> = {};
  const accepted: Record<string, number> = {};
  const confirmed = new Set<string>();
  const openings: Trade[] = [];
  const currencies = new Map<string, string>();
  for (const decision of decisions) {
    const review = reviews.get(decision.id);
    // Ya se había decidido en otra pestaña o en otro paso.
    if (!review) continue;
    if (decision.action === "add") {
      if (review.type === "duplicate" || review.type === "duplicatePayment") confirmed.add(review.id);
    } else if (decision.action === "open") {
      const asset = review.type === "missing" ? known.get(review.assetId) : undefined;
      if (review.type !== "missing" || !asset) continue;
      const currency = review.cost?.currency ?? asset.quoteCurrency;
      currencies.set(asset.id, asset.quoteCurrency);
      openings.push({ type: "trade", ref: `opening:${newId()}`, key: asset.id, side: "buy", date: decision.date, units: review.units, price: null, amount: fromCents(decision.amountCents, currency), fee: 0, currency });
    } else if (review.type === "missing") accepted[review.assetId] = review.units;
    else if (review.type === "surplus") accepted[review.assetId] = -review.units;
    else {
      seen.add(review.id);
      if (review.type !== "uncovered") matched[review.id] = review.matchId;
    }
  }

  const pending = pendingRows(state.reviews);
  const touched = new Set([...pending.ops, ...pending.payments, ...(state.holdings ?? [])].map((r) => r.assetId));
  const [opened, splits] = await Promise.all([
    prepareRows({
      userId,
      source: connection.provider,
      entries: openings,
      instruments: [],
      assets: new Map(openings.map((o) => [o.key, known.get(o.key)!])),
      base,
    }),
    splitsFor([...known.values()].filter((a) => touched.has(a.id))),
  ]);
  if (opened.incomplete) throw toApiError(new ConnectionError("market"), connection.provider);
  const openingIds = openings.map((o) => rowId(connection.provider, o.ref));

  const saved = await locked(userId, async () => {
    const [current, before] = await Promise.all([tables.connections.get(userId, id), stateOf(userId, id)]);
    if (!current) throw notFound();
    const now: ConnectionState = {
      ...before,
      seen: [...new Set([...before.seen, ...seen])],
      matched: { ...before.matched, ...matched },
      accepted: { ...before.accepted, ...accepted },
    };
    // Unas unidades que ya se apuntaron en otra pestaña no se apuntan otra vez.
    const still = new Set(before.reviews.filter((r) => r.type === "missing").map((r) => r.assetId));
    const fresh = joinRows(pendingRows(before.reviews), { ops: opened.ops.filter((o) => still.has(o.assetId)), payments: [] });
    const result = await saveRows({
      userId,
      source: connection.provider,
      fresh,
      drafts: before.drafts,
      splits,
      confirmed: new Set([...confirmed, ...openingIds]),
      seen: new Set(now.seen),
      taken: new Set(Object.values(now.matched)),
    }).catch((error: unknown) => raise(toApiError(error, connection.provider) as Error));
    await tables.connectionStates.put(userId, nextState(now, result, fresh, before.drafts, splits, todayISO()));
    return current;
  });
  return viewOf(userId, saved);
}

// ───────────────────────── Desconectar ─────────────────────────

/** Borra la clave y lo que se recordaba de la conexión. Lo traído se conserva o se quita, según se elija. */
export async function disconnect(userId: string, id: string, keep: boolean): Promise<void> {
  const state = await stateOf(userId, id);
  const mine = new Set(state.seen);
  const assets = keep ? [] : await tables.assets.all(userId);
  const splits = keep ? new Map() : await splitsFor(assets);
  await locked(userId, async () => {
    const connections = await tables.connections.all(userId);
    if (!connections.some((c) => c.id === id)) throw notFound();
    const wipe: KVOp[] = [tables.connections.deleteOp(userId, id), tables.connectionStates.deleteOp(userId, id)];
    if (connections.length === 1) wipe.push({ op: "hdel", key: CONNECTION_USERS_KEY, field: userId });
    if (keep) await kv.atomic(wipe);
    // Lo que se apuntó entre la lectura de antes y ahora también es suyo.
    else await removeRows(userId, new Set([...mine, ...(await stateOf(userId, id)).seen]), splits, wipe);
  });
}
