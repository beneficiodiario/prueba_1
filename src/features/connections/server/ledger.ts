import "server-only";
import { MAX_PAYMENTS, removePayments } from "@/features/investments/dividends/service";
import { assertValidSequence, loadOps, opsOfAsset, sameListing } from "@/features/investments/service";
import { assertCanAddAsset } from "@/features/plans/limits";
import { kv, tables, type KVOp } from "@/lib/db";
import type { Asset, InvestmentOp } from "@/lib/db/schema";
import { ApiError } from "@/server/api";
import { tr } from "@/server/i18n";
import type { SplitEvent } from "@/server/market";
import { planRows, type Book, type Plan, type Rows, type SplitsOf } from "../plan";
import { ConnectionError } from "./http";

/** Guardar y quitar de Inversiones lo que viene de un bróker, por conexión o por archivo. Todo, dentro de su cerrojo. */

/** Como los movimientos y los cobros: de sobra para una persona y evita llenar la base común. */
const MAX_OPS = 5_000;
/** Una tanda cabe de sobra en una petición a la base. */
const ROWS_AT_ONCE = 500;

export async function loadBook(userId: string): Promise<Book> {
  const [assets, ops, payments] = await Promise.all([tables.assets.all(userId), loadOps(userId), tables.dividends.all(userId)]);
  return { assets, ops, payments };
}

export const splitsIn = (splits: ReadonlyMap<string, SplitEvent[]>): SplitsOf => (assetId) => splits.get(assetId) ?? [];

function fits(asset: Asset | undefined, rows: InvestmentOp[], splits: readonly SplitEvent[]): boolean {
  if (!asset) return false;
  try {
    assertValidSequence(asset, rows, [...splits]);
    return true;
  } catch (error) {
    if (error instanceof ApiError) return false;
    throw error;
  }
}

export interface Saved {
  plan: Plan;
  /** Cómo queda todo. */
  book: Book;
  /** Activos por crear que resultaron ser uno que ya estaba: id de antes → el bueno. */
  renamed: Map<string, string>;
}

export interface SaveInput {
  userId: string;
  /** De dónde salen las filas: el prefijo de sus ids. */
  source: string;
  fresh: Rows;
  /** Activos que pueden no existir aún: solo se crean los que se usen. */
  drafts: readonly Asset[];
  splits: ReadonlyMap<string, SplitEvent[]>;
  confirmed?: ReadonlySet<string>;
  seen?: ReadonlySet<string>;
  taken?: ReadonlySet<string>;
  /** No guarda nada: solo dice qué pasaría. */
  dryRun?: boolean;
}

/** Un mismo bróker se lee por conexión ("bitvavo") o por archivo ("file-bitvavo"). */
const FILE_PREFIX = "file-";
const otherChannel = (source: string) => (source.startsWith(FILE_PREFIX) ? source.slice(FILE_PREFIX.length) : `${FILE_PREFIX}${source}`);

/** Apunta lo que se puede y devuelve lo que hay que preguntar. */
export async function saveRows({ userId, source, fresh, drafts, splits, confirmed, seen, taken, dryRun = false }: SaveInput): Promise<Saved> {
  const book = await loadBook(userId);
  // Entre leer y guardar, la persona ha podido añadir ese mismo activo.
  const renamed = new Map(
    drafts.flatMap((draft): [string, string][] => {
      const same = book.assets.find((a) => a.id !== draft.id && sameListing(a, draft));
      return same ? [[draft.id, same.id]] : [];
    }),
  );
  const move = <T extends { assetId: string }>(row: T): T => (renamed.has(row.assetId) ? { ...row, assetId: renamed.get(row.assetId)! } : row);
  const assets = new Map([...drafts.filter((d) => !renamed.has(d.id)), ...book.assets].map((a) => [a.id, a]));
  const splitsOf = splitsIn(new Map([...splits].map(([id, list]) => [renamed.get(id) ?? id, list])));
  // Si se ha borrado el activo mientras tanto, lo que era suyo se queda fuera.
  const alive = <T extends { assetId: string }>(rows: readonly T[]) => rows.map(move).filter((r) => assets.has(r.assetId));
  const plan = planRows({
    fresh: { ops: alive(fresh.ops), payments: alive(fresh.payments) },
    confirmed,
    seen,
    taken,
    isTwin: (id) => id.startsWith(`${otherChannel(source)}-`),
    book,
    splitsOf,
    isValid: (assetId, rows) => fits(assets.get(assetId), rows, splitsOf(assetId)),
  });
  if (book.ops.length + plan.ops.length > MAX_OPS || book.payments.length + plan.payments.length > MAX_PAYMENTS) throw new ConnectionError("full");

  const stored = new Set(book.assets.map((a) => a.id));
  const created = [...new Set([...plan.ops, ...plan.payments].map((r) => r.assetId))].filter((id) => !stored.has(id)).map((id) => assets.get(id)!);
  if (!dryRun) {
    for (const asset of created) await assertCanAddAsset(userId, asset.kind);
    await write(userId, created, plan);
  }
  return { plan, renamed, book: { assets: [...book.assets, ...created], ops: [...book.ops, ...plan.ops], payments: [...book.payments, ...plan.payments] } };
}

/**
 * Por tandas: miles de filas no caben en una petición. Van en orden de fecha y con ids fijos, así que si se corta a la mitad
 * lo guardado es válido y la siguiente lectura sigue por donde se quedó.
 */
async function write(userId: string, assets: readonly Asset[], { ops, payments }: Rows): Promise<void> {
  if (assets.length > 0) await kv.atomic([tables.assets.putManyOp(userId, assets)]);
  for (let i = 0; i < ops.length; i += ROWS_AT_ONCE) await kv.atomic([tables.investmentOps.putManyOp(userId, ops.slice(i, i + ROWS_AT_ONCE))]);
  for (let i = 0; i < payments.length; i += ROWS_AT_ONCE) await kv.atomic([tables.dividends.putManyOp(userId, payments.slice(i, i + ROWS_AT_ONCE))]);
}

/**
 * Quita operaciones y cobros, y los activos que se queden sin nada. Si la persona apuntó después ventas que dependen de esas
 * compras, no se puede: se dice de qué activos. Devuelve cuántas ha quitado.
 */
export async function removeRows(userId: string, ids: ReadonlySet<string>, splits: ReadonlyMap<string, SplitEvent[]>, extra: KVOp[] = []): Promise<number> {
  const book = await loadBook(userId);
  const ops = book.ops.filter((o) => ids.has(o.id));
  const payments = book.payments.filter((p) => ids.has(p.id));
  const touched = new Set([...ops, ...payments].map((r) => r.assetId));
  const left = book.ops.filter((o) => !ids.has(o.id));
  const paid = new Set(book.payments.filter((p) => !ids.has(p.id)).map((p) => p.assetId));
  const affected = book.assets.filter((a) => touched.has(a.id));
  const broken = affected.filter((a) => !fits(a, opsOfAsset(left, a.id), splitsIn(splits)(a.id)));
  if (broken.length > 0) {
    const names = broken.map((a) => a.name).join(", ");
    throw new ApiError(
      409,
      tr(
        `No se pueden quitar: has apuntado a mano ventas que dependen de estas compras (${names}). Borra antes esas ventas.`,
        `They can’t be removed: you’ve added sales yourself that depend on these purchases (${names}). Delete those sales first.`,
      ),
    );
  }
  const empty = affected.filter((a) => !paid.has(a.id) && opsOfAsset(left, a.id).length === 0);
  // Miles de borrados no van en una sola petición. De la más reciente a la más antigua: si se corta, lo que queda es válido, y
  // `extra` va al final para que repetirlo termine el trabajo.
  await tables.investmentOps.deleteMany(userId, ops.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt)).map((o) => o.id));
  await tables.dividends.deleteMany(userId, payments.filter((p) => !p.transactionId).map((p) => p.id));
  await removePayments(userId, payments.filter((p) => p.transactionId), [...empty.map((a) => tables.assets.deleteOp(userId, a.id)), ...extra]);
  return ops.length + payments.length;
}
