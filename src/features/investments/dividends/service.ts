import "server-only";
import { z } from "zod";
import { notifyOwnMovement } from "@/features/notifications/shared";
import { activateReferralOnFirstMovement } from "@/features/profile/server/activation";
import { deleteReceiptsForTransaction } from "@/features/receipts/server/service";
import { kv, tables, withUserLock, type KVOp } from "@/lib/db";
import type { Asset, DividendPayment, MoneyAccount, Transaction } from "@/lib/db/schema";
import { todayISO } from "@/lib/dates";
import { fromCents, toCents } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { getMarketData } from "@/server/market";
import { fxKey } from "@/server/market/types";
import { MAX_TRANSACTIONS_PER_USER, MOVEMENTS_LOCK_SCOPE } from "@/server/transactions";
import { paysIncome } from "../products";
import { baseCurrencyOf, cannotConvert, currencyCode, getOwnedAsset, isoDate, locked, money, notFoundAsset, rateOn } from "../store";
import { convertParts, incomeTotals, netCentsOf, yearOf, type PaymentView } from "./calc";
import type { IncomeSummary } from "./components/income-section";
import type { PayingAsset } from "./components/payment-form";

/**
 * Dividendos e intereses cobrados (`u:<userId>:div`). Si se dice a qué cuenta llegaron, se apunta allí el
 * ingreso: uno por cobro, con un id que sale del suyo, y siempre en la misma escritura atómica que el
 * cobro. Los dos cerrojos se toman en el mismo orden: inversiones y, dentro, movimientos.
 */

/** Los mismos que movimientos: de sobra para una persona y evita llenar la base común. */
export const MAX_PAYMENTS = 5_000;
const INCOME_CATEGORY = "rendimientos";
const incomeId = (paymentId: string) => `cobro-${paymentId}`;

const notFoundPayment = () => new ApiError(404, tr("No encontramos ese cobro.", "We couldn’t find that payment."));
const invalid = (field: string, message: string) => new ApiError(400, message, { [field]: message });

const withheld = z.number().int().min(0, { error: () => tr("La retención no puede ser negativa.", "Tax withheld can’t be negative.") }).max(1e13).default(0);

const paymentFields = z
  .object({
    assetId: z.string().min(1, { error: () => tr("Elige de qué inversión es.", "Choose which investment it’s from.") }).max(64),
    type: z.enum(["dividend", "interest"]),
    date: isoDate,
    grossCents: money,
    originTaxCents: withheld,
    spainTaxCents: withheld,
    currency: currencyCode,
    accountId: z.string().trim().max(64).nullish(),
    /** Lo que llegó a la cuenta, si está en otra moneda. Sin él, se convierte al cambio del día. */
    receivedCents: z.number().int().positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") }).max(1e13).nullish(),
    note: z.string().trim().max(200).nullish(),
  })
  .refine((p) => netCentsOf(p) >= 0, {
    error: () => tr("Las retenciones no pueden pasar del importe bruto.", "Tax withheld can’t be more than the gross amount."),
    path: ["spainTaxCents"],
  });

/** El id lo genera el navegador: repetir el envío de un mismo cobro no lo duplica. */
const paymentIdSchema = z.uuid();

export type PaymentInput = z.input<typeof paymentFields>;
type PaymentData = z.output<typeof paymentFields>;

// ───────────────────────── Escritura ─────────────────────────

/** Lo que entró en la cuenta, en su moneda. */
async function receivedIn(account: MoneyAccount, data: PaymentData): Promise<number> {
  const net = netCentsOf(data);
  if (net === 0) throw invalid("accountId", tr("No queda nada que ingresar en la cuenta: las retenciones se llevan todo.", "There’s nothing to add to the account: the tax withheld takes it all."));
  if (account.currency === data.currency) return net;
  if (data.receivedCents) return data.receivedCents;
  const rate = await rateOn(data.currency, account.currency, data.date);
  if (rate === null) throw cannotConvert(data.currency, account.currency);
  return toCents(fromCents(net, data.currency) * rate, account.currency);
}

interface Prepared {
  asset: Asset;
  fields: Omit<DividendPayment, "id" | "userId" | "transactionId" | "createdAt" | "updatedAt">;
}

/** Comprueba que el activo y la cuenta son suyos y convierte los importes. Con red: fuera del cerrojo. */
async function prepare(userId: string, data: PaymentData): Promise<Prepared> {
  const [asset, base, account] = await Promise.all([getOwnedAsset(userId, data.assetId), baseCurrencyOf(userId), data.accountId ? tables.accounts.get(userId, data.accountId) : null]);
  if (!paysIncome(asset.kind)) throw invalid("assetId", tr("Este tipo de inversión no paga dividendos ni intereses.", "This type of investment doesn’t pay dividends or interest."));
  if (data.accountId && !account) throw invalid("accountId", tr("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one."));
  const [baseRate, receivedCents] = await Promise.all([rateOn(data.currency, base, data.date), account ? receivedIn(account, data) : null]);
  if (baseRate === null) throw cannotConvert(data.currency, base);
  const { assetId, type, date, grossCents, originTaxCents, spainTaxCents, currency } = data;
  return {
    asset,
    fields: { assetId, type, date, grossCents, originTaxCents, spainTaxCents, currency, baseCurrency: base, baseRate, accountId: account?.id ?? null, receivedCents, note: data.note || null },
  };
}

/** El ingreso que le toca a un cobro con cuenta. Al corregirlo se respetan la categoría y la nota que se le hayan puesto. */
function incomeFor(payment: DividendPayment, asset: Asset, account: MoneyAccount, existing: Transaction | null): Transaction {
  const now = Date.now();
  const amounts = { amountCents: payment.receivedCents ?? 0, currency: account.currency, date: payment.date, accountId: account.id, updatedAt: now };
  if (existing) return { ...existing, ...amounts };
  return {
    id: incomeId(payment.id),
    userId: payment.userId,
    kind: "income",
    ...amounts,
    time: null,
    categoryId: INCOME_CATEGORY,
    merchant: asset.name,
    note: payment.type === "dividend" ? tr("Dividendo", "Dividend") : tr("Intereses", "Interest"),
    paymentMethod: null,
    taxCents: null,
    receiptId: null,
    createdAt: now,
  };
}

interface IncomeChange {
  transactionId: string | null;
  ops: KVOp[];
  created: Transaction | null;
  /** Movimientos que había antes: el primero de una cuenta invitada activa la invitación. */
  firstEver: boolean;
}

/**
 * Qué hacer con el ingreso ligado al guardar un cobro. Va dentro del cerrojo de movimientos.
 * Si lo borraron a mano, no se vuelve a crear salvo que se elija otra cuenta; si lo que se borró fue la
 * cuenta, el ingreso sigue siendo suyo y se queda como está, sin cuenta.
 */
async function incomeChange(userId: string, payment: DividendPayment, asset: Asset, previous: DividendPayment | null): Promise<IncomeChange> {
  const [existing, account] = await Promise.all([
    previous?.transactionId ? tables.transactions.get(userId, previous.transactionId) : null,
    payment.accountId ? tables.accounts.get(userId, payment.accountId) : null,
  ]);
  if (payment.accountId && !account) throw invalid("accountId", tr("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one."));
  const none: IncomeChange = { transactionId: null, ops: [], created: null, firstEver: false };
  if (!account) {
    if (!existing) return none;
    if (existing.accountId) return { ...none, ops: [tables.transactions.deleteOp(userId, existing.id)] };
    const net = netCentsOf(payment);
    const kept = { ...existing, date: payment.date, amountCents: existing.currency === payment.currency && net > 0 ? net : existing.amountCents, updatedAt: Date.now() };
    return { ...none, transactionId: existing.id, ops: [tables.transactions.putOp(userId, kept)] };
  }
  const deletedByHand = !existing && Boolean(previous?.transactionId) && previous?.accountId === account.id;
  if (deletedByHand) return { ...none, transactionId: previous?.transactionId ?? null };
  const count = existing ? 1 : await tables.transactions.count(userId);
  if (count >= MAX_TRANSACTIONS_PER_USER) {
    throw new ApiError(409, tr("Has llegado al máximo de movimientos. Borra los que ya no necesites para añadir más.", "You've reached the maximum number of transactions. Delete any you no longer need to add more."));
  }
  const income = incomeFor(payment, asset, account, existing);
  return { transactionId: income.id, ops: [tables.transactions.putOp(userId, income)], created: existing ? null : income, firstEver: count === 0 };
}

/** Guarda el cobro y su ingreso a la vez. Con `id` de uno que ya existe y sin `editing`, devuelve el guardado. */
async function save(userId: string, id: string, data: PaymentData, editing: boolean): Promise<DividendPayment> {
  const { asset, fields } = await prepare(userId, data);
  let income: IncomeChange | null = null;
  const saved = await locked(userId, async () => {
    const [previous, current] = await Promise.all([tables.dividends.get(userId, id), tables.assets.get(userId, asset.id)]);
    if (!current) throw notFoundAsset();
    if (editing && !previous) throw notFoundPayment();
    if (!editing && previous) return previous;
    if (!editing && (await tables.dividends.count(userId)) >= MAX_PAYMENTS) {
      throw new ApiError(409, tr("Has llegado al máximo de cobros. Borra los que ya no necesites para añadir más.", "You've reached the maximum number of payments. Delete any you no longer need to add more."));
    }
    const now = Date.now();
    const payment: DividendPayment = { id, userId, ...fields, transactionId: null, createdAt: previous?.createdAt ?? now, updatedAt: now };
    if (!payment.accountId && !previous?.transactionId) {
      await tables.dividends.put(userId, payment);
      return payment;
    }
    return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
      income = await incomeChange(userId, payment, current, previous);
      const row = { ...payment, transactionId: income.transactionId };
      await kv.atomic([tables.dividends.putOp(userId, row), ...income.ops]);
      return row;
    });
  });
  await afterIncome(userId, income);
  return saved;
}

async function afterIncome(userId: string, income: IncomeChange | null): Promise<void> {
  if (!income?.created) return;
  if (income.firstEver) await activateReferralOnFirstMovement(userId);
  notifyOwnMovement(userId, income.created);
}

export async function addPayment(userId: string, raw: { id: string; payment: PaymentInput }): Promise<DividendPayment> {
  // Por separado: los errores de cada campo llegan al formulario con su nombre.
  return save(userId, parseOrThrow(paymentIdSchema, raw.id), parseOrThrow(paymentFields, raw.payment), false);
}

export async function updatePayment(userId: string, id: string, raw: PaymentInput): Promise<DividendPayment> {
  return save(userId, id, parseOrThrow(paymentFields, raw), true);
}

/** Borra el cobro y el ingreso que creó, esté donde esté ahora. */
export async function deletePayment(userId: string, id: string): Promise<{ assetId: string }> {
  const payment = await locked(userId, async () => {
    const found = await tables.dividends.get(userId, id);
    if (!found) throw notFoundPayment();
    await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, () => kv.atomic(removalOps(userId, [found])));
    return found;
  });
  // La foto de un ticket enlazado a mano va con su movimiento.
  if (payment.transactionId) await deleteReceiptsForTransaction(userId, payment.transactionId);
  return { assetId: payment.assetId };
}

const removalOps = (userId: string, payments: readonly DividendPayment[]): KVOp[] =>
  payments.flatMap((p) => [tables.dividends.deleteOp(userId, p.id), ...(p.transactionId ? [tables.transactions.deleteOp(userId, p.transactionId)] : [])]);

/** Hace `ops` y quita a la vez esos cobros y sus ingresos. Dentro del cerrojo de inversiones. */
export async function removePayments(userId: string, payments: readonly DividendPayment[], ops: KVOp[]): Promise<void> {
  const write = () => kv.atomic([...ops, ...removalOps(userId, payments)]);
  await (payments.some((p) => p.transactionId) ? withUserLock(userId, MOVEMENTS_LOCK_SCOPE, write) : write());
}

/** Hace `ops` (el borrado de un activo) y quita a la vez sus cobros y sus ingresos. Dentro del cerrojo de inversiones. */
export async function removeWithPayments(userId: string, assetId: string, ops: KVOp[]): Promise<void> {
  await removePayments(userId, (await tables.dividends.all(userId)).filter((p) => p.assetId === assetId), ops);
}

// ───────────────────────── Lectura ─────────────────────────

/**
 * Cobros en la moneda base, del más reciente al más antiguo. Una orden y, solo si se cambió de moneda
 * base después de apuntar alguno, los tipos de cambio que falten en una lectura más.
 */
export async function listPayments(userId: string, baseCurrency: string, assetId?: string): Promise<PaymentView[]> {
  const base = baseCurrency.toUpperCase();
  const rows = (await tables.dividends.all(userId)).filter((p) => !assetId || p.assetId === assetId);
  const foreign = rows.filter((p) => p.currency !== base && p.baseCurrency !== base);
  const { fx } =
    foreign.length > 0
      ? await getMarketData({ fx: foreign.flatMap((p) => [{ from: p.currency, to: base, date: p.date }, { from: p.currency, to: base }]) }).catch(() => ({ fx: {} as Record<string, number | null> }))
      : { fx: {} as Record<string, number | null> };
  const rateOf = (p: DividendPayment): number | null => {
    if (p.currency === base) return 1;
    return p.baseCurrency === base ? p.baseRate : (fx[fxKey(p.currency, base, p.date)] ?? fx[fxKey(p.currency, base)] ?? null);
  };
  return rows
    .sort((a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.createdAt - a.createdAt))
    .map((p): PaymentView => {
      const rate = rateOf(p);
      const { id, type, date, grossCents, originTaxCents, spainTaxCents, currency, accountId, receivedCents, note } = p;
      return { id, assetId: p.assetId, type, date, grossCents, originTaxCents, spainTaxCents, currency, accountId, receivedCents, note, netCents: netCentsOf(p), base: rate === null ? null : convertParts(p, rate, base) };
    });
}

/** Lo cobrado este año y en total, para la pantalla de la cartera. */
export async function getIncomeSummary(userId: string, baseCurrency: string): Promise<IncomeSummary> {
  const payments = await listPayments(userId, baseCurrency);
  const year = todayISO().slice(0, 4);
  return { year, yearNetCents: incomeTotals(payments.filter((p) => yearOf(p) === year)).netCents, totalNetCents: incomeTotals(payments).netCents };
}

/** Inversiones de las que se puede apuntar un cobro, por nombre. También las cerradas: el último llega después. */
export async function listPayingAssets(userId: string): Promise<PayingAsset[]> {
  return (await tables.assets.all(userId))
    .filter((a) => paysIncome(a.kind))
    .map(({ id, name, kind, quoteCurrency }) => ({ id, name, kind, currency: quoteCurrency }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
