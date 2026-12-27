import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { baseCurrencyOf, isoDate, locked, positive } from "@/features/investments/store";
import { kv, LAST_BROKER_IMPORT_KEY, tables, userKey } from "@/lib/db";
import type { BrokerImport } from "@/lib/db/schema";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { rowReviews } from "../plan";
import { FILE_SOURCES, MAX_FILE_ENTRIES, MAX_FILE_INSTRUMENTS, type ImportPreview, type ImportSummary } from "../types";
import { ConnectionError } from "./http";
import { removeRows, saveRows, type Saved } from "./ledger";
import { linkInstruments } from "./listings";
import { prepareRows, splitsFor } from "./prepare";
import { toReviewViews } from "./view";

/**
 * Operaciones del archivo de un bróker. El archivo se lee en el dispositivo; aquí llegan ya entendidas, se validan una a una
 * y siguen el mismo camino que las de una conexión: casar valores, convertir y comparar con lo que hay. La vista previa
 * hace todo menos guardar.
 */

const text = (max: number) => z.string().trim().min(1).max(max);
const currency = z.string().regex(/^[A-Z]{3}$/i);
const amount = z.number().finite().min(0).max(1e11);

const instrumentSchema = z.object({
  key: text(60),
  kind: z.enum(["security", "fund", "pension", "crypto", "cash"]),
  symbol: z.string().trim().max(40),
  isin: z.string().regex(/^[A-Z]{2}[A-Z0-9]{9}\d$/).nullable(),
  name: text(300),
  currency,
});
const tradeSchema = z
  .object({
    type: z.literal("trade"),
    ref: text(300),
    key: text(60),
    side: z.enum(["buy", "sell"]),
    date: isoDate,
    at: z.number().int().optional(),
    units: positive,
    price: positive.or(z.literal(0)).nullable(),
    amount: amount.nullable(),
    fee: amount,
    currency,
  })
  .refine((t) => t.amount === null || t.side === "sell" || t.fee <= t.amount);
const incomeSchema = z
  .object({ type: z.literal("income"), ref: text(300), key: text(60), kind: z.enum(["dividend", "interest"]), date: isoDate, gross: amount, originTax: amount, spainTax: amount, currency })
  .refine((i) => i.originTax + i.spainTax <= i.gross * 1.0001);

const fileSchema = z.object({
  source: z.enum(FILE_SOURCES),
  instruments: z.array(instrumentSchema).max(MAX_FILE_INSTRUMENTS, { error: () => tooManyInstruments() }),
  entries: z
    .array(z.discriminatedUnion("type", [tradeSchema, incomeSchema]))
    .min(1, { error: () => tr("No hay nada que importar en el archivo.", "There’s nothing to import in the file.") })
    .max(MAX_FILE_ENTRIES, { error: () => tooMany() }),
});
const importSchema = z.object({
  /** Lo genera el navegador: repetir el envío no lo duplica. */
  id: z.uuid(),
  /** La última importación cuando se abrió la pantalla: si ya hay otra, lo que se revisó está anticuado. */
  previousId: z.uuid().nullable(),
  file: fileSchema,
  /** De las que se parecen a algo ya apuntado, las que la persona dice que son otras. */
  add: z.array(text(80)).max(MAX_FILE_ENTRIES),
});

const tooMany = () =>
  tr(`Puedes importar hasta ${MAX_FILE_ENTRIES} operaciones de una vez. Descarga un periodo más corto.`, `You can import up to ${MAX_FILE_ENTRIES} transactions at a time. Download a shorter period.`);

const tooManyInstruments = () =>
  tr(`Puedes importar hasta ${MAX_FILE_INSTRUMENTS} valores distintos de una vez. Descarga un periodo más corto.`, `You can import up to ${MAX_FILE_INSTRUMENTS} different holdings at a time. Download a shorter period.`);

type FileInput = z.output<typeof fileSchema>;

const lastImportKey = (userId: string) => userKey(userId, LAST_BROKER_IMPORT_KEY);

/** La última, si aún se puede deshacer. */
export async function getLastBrokerImport(userId: string): Promise<ImportSummary | null> {
  const last = await kv.get<BrokerImport>(lastImportKey(userId));
  return last && !last.undone ? toSummary(last) : null;
}

const toSummary = ({ id, broker, opIds, paymentIds, createdAt }: BrokerImport): ImportSummary => ({ id, broker, operations: opIds.length, payments: paymentIds.length, createdAt });

/** Todo lo que necesita red, antes del cerrojo. */
async function prepareFile(userId: string, file: FileInput) {
  const [known, base] = await Promise.all([tables.assets.all(userId), baseCurrencyOf(userId)]);
  const linked = await linkInstruments({ userId, source: file.source, reading: { ...file, holdings: null }, links: {}, known });
  const rows = linked.incomplete ? null : await prepareRows({ userId, source: file.source, entries: file.entries, instruments: file.instruments, assets: linked.assets, base });
  if (!rows || rows.incomplete) {
    throw new ApiError(503, tr("No hemos podido consultar los precios y cambios de divisa que hacen falta. Inténtalo en unos minutos.", "We couldn’t get the prices and exchange rates we need. Try again in a few minutes."));
  }
  const drafts = [...new Map([...linked.assets.values()].filter((a) => !known.some((k) => k.id === a.id)).map((a) => [a.id, a])).values()];
  return { rows, drafts, splits: await splitsFor([...new Set(linked.assets.values())]) };
}

const save = async (userId: string, source: string, { rows, drafts, splits }: Awaited<ReturnType<typeof prepareFile>>, options: { dryRun?: boolean; confirmed?: ReadonlySet<string> }): Promise<Saved> => {
  try {
    return await saveRows({ userId, source, fresh: rows, drafts, splits, ...options });
  } catch (error) {
    if (error instanceof ConnectionError) throw new ApiError(409, tr("No caben más operaciones: has llegado al máximo.", "There’s no room for more transactions: you’ve reached the maximum."));
    throw error;
  }
};

/** Qué pasaría al importarlo. No guarda nada. */
export async function previewBrokerFile(userId: string, input: unknown): Promise<ImportPreview> {
  const file = parseOrThrow(fileSchema, input);
  const prepared = await prepareFile(userId, file);
  const { plan, book, renamed } = await locked(userId, () => save(userId, file.source, prepared, { dryRun: true }));
  const total = prepared.rows.ops.length + prepared.rows.payments.length;
  const assets = new Map(book.assets.map((a) => [a.id, a]));
  const count = (rows: readonly { assetId: string }[], id: string) => rows.filter((r) => r.assetId === id).length;
  return {
    assets: [...new Set([...plan.ops, ...plan.payments].map((r) => r.assetId))].flatMap((id) => {
      const asset = assets.get(id);
      return asset ? [{ id, name: asset.name, symbol: asset.provider === "manual" ? "" : asset.symbol, isNew: prepared.drafts.some((d) => d.id === id && !renamed.has(id)), operations: count(plan.ops, id), payments: count(plan.payments, id) }] : [];
    }),
    operations: plan.ops.length,
    payments: plan.payments.length,
    reviews: toReviewViews(rowReviews(plan), prepared.drafts, book),
    already: total - plan.ops.length - plan.payments.length - plan.duplicates.matches.size - plan.uncovered.length,
    skipped: prepared.rows.skipped,
    from: [...plan.ops, ...plan.payments].reduce<string | null>((min, r) => (min === null || r.date < min ? r.date : min), null),
    to: [...plan.ops, ...plan.payments].reduce<string | null>((max, r) => (max === null || r.date > max ? r.date : max), null),
  };
}

export async function importBrokerFile(userId: string, input: unknown): Promise<ImportSummary> {
  const data = parseOrThrow(importSchema, input);
  const digest = createHash("sha256").update(JSON.stringify(data)).digest("base64url");
  const repeated = (last: BrokerImport | null) => (last?.id === data.id && last.digest === digest && !last.undone ? last : null);
  const done = repeated(await kv.get<BrokerImport>(lastImportKey(userId)));
  if (done) return toSummary(done);

  const prepared = await prepareFile(userId, data.file);
  return locked(userId, async () => {
    const last = await kv.get<BrokerImport>(lastImportKey(userId));
    const saved = repeated(last);
    if (saved) return toSummary(saved);
    if ((last && !last.undone ? last.id : null) !== data.previousId) {
      throw new ApiError(409, tr("Has importado otro archivo mientras tanto. Vuelve a elegir este para revisarlo de nuevo.", "You’ve imported another file in the meantime. Choose this one again to review it."));
    }
    const { plan } = await save(userId, data.file.source, prepared, { confirmed: new Set(data.add) });
    const batch: BrokerImport = { id: data.id, digest, broker: data.file.source.replace(/^file-/, ""), opIds: plan.ops.map((o) => o.id), paymentIds: plan.payments.map((p) => p.id), createdAt: Date.now() };
    if (batch.opIds.length + batch.paymentIds.length === 0) throw new ApiError(409, tr("No hay nada nuevo que importar: ya lo tenías todo.", "There’s nothing new to import: you already had it all."));
    await kv.set(lastImportKey(userId), batch);
    return toSummary(batch);
  });
}

/** Quita lo que trajo la última importación. Lo que después haya leído también una conexión se queda: es suyo. */
export async function undoBrokerImport(userId: string, rawId: unknown): Promise<{ removed: number }> {
  const id = parseOrThrow(z.uuid(), rawId);
  const stored = await tables.assets.all(userId);
  const splits = await splitsFor(stored);
  return locked(userId, async () => {
    const last = await kv.get<BrokerImport>(lastImportKey(userId));
    if (!last || last.undone || last.id !== id) {
      throw new ApiError(404, tr("Esa importación ya no se puede deshacer: solo se guarda la última.", "That import can’t be undone any more: only the latest one is kept."));
    }
    const kept = new Set((await tables.connectionStates.all(userId)).flatMap((s) => [...s.seen, ...Object.values(s.matched)]));
    const ids = new Set([...last.opIds, ...last.paymentIds].filter((row) => !kept.has(row)));
    const removed = await removeRows(userId, ids, splits, [{ op: "set", key: lastImportKey(userId), value: { ...last, undone: true } satisfies BrokerImport }]);
    return { removed };
  });
}
