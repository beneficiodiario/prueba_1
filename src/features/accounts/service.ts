import "server-only";
import { z } from "zod";
import { CHART_COLORS } from "@/components/charts/palette";
import { createFxConverter } from "@/features/transactions/queries";
import { assertCanAddAccount } from "@/features/plans/limits";
import { stopSharingLooseMovements } from "@/features/profile/server/store";
import { kv, newId, tables, withUserLock, type KVOp } from "@/lib/db";
import type { MoneyAccount, MoneyTransfer, Transaction } from "@/lib/db/schema";
import { isISODate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { tr } from "@/server/i18n";
import { MOVEMENTS_LOCK_SCOPE, loadTransactions } from "@/server/transactions";
import { loadJoinedParts, loadMembers, membersOf, partOf, type JoinedPart } from "./access";
import { computeBalances, type AccountBalance } from "./calc";
import { OWNER, sharesOf, type Share } from "./shares";
import { revokeAccountOps } from "./sharing-store";

/**
 * Cuentas de dinero y traspasos. Todo lo que escribe va bajo el cerrojo de movimientos, el mismo
 * que usan los gastos que apuntan a una cuenta: así no se crea un gasto en una cuenta que se está
 * borrando ni se ajusta un saldo con movimientos a medio guardar.
 */

export const MAX_ACCOUNTS = 100;
export const MAX_TRANSFERS = 2_000;
const MAX_CENTS = 1_000_000_000_00;
/** Escrituras por petición atómica al borrar una cuenta (misma razón que al borrar una categoría). */
const DELETE_CHUNK = 500;

const CURRENCY_CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);

const idSchema = z.string().trim().min(1, { error: () => tr("Falta el identificador.", "The identifier is missing.") }).max(64);
const amountSchema = z
  .number({ error: () => tr("Introduce un importe.", "Enter an amount.") })
  .int({ error: () => tr("El importe no es válido.", "That amount isn't valid.") })
  .positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") })
  .max(MAX_CENTS, { error: () => tr("El importe es demasiado grande.", "That amount is too large.") });

const accountSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(40, { error: () => tr("Máximo 40 caracteres.", "40 characters maximum.") }),
  kind: z.enum(["bank", "savings", "cash", "card", "other"]),
  /** Solo se tiene en cuenta al crearla. */
  currency: z.string().refine((v) => CURRENCY_CODES.includes(v), { error: () => tr("Moneda no válida.", "That currency isn't valid.") }),
  /** Saldo a día de hoy. Al editar, si falta, el saldo no se toca. */
  balanceCents: z
    .number()
    .int({ error: () => tr("El saldo no es válido.", "That balance isn't valid.") })
    .min(-MAX_CENTS, { error: () => tr("El saldo es demasiado grande.", "That balance is too large.") })
    .max(MAX_CENTS, { error: () => tr("El saldo es demasiado grande.", "That balance is too large.") })
    .optional(),
  color: z.string().refine((v) => CHART_COLORS.includes(v), { error: () => tr("Elige uno de los colores disponibles.", "Choose one of the available colours.") }),
  isDefault: z.boolean().default(false),
});

const transferSchema = z
  .object({
    fromAccountId: idSchema,
    toAccountId: idSchema,
    amountCents: amountSchema,
    /** Obligatorio solo si las cuentas tienen monedas distintas. */
    receivedCents: amountSchema.nullish(),
    date: z.string().refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn't valid.") }),
    note: z.string().trim().max(300, { error: () => tr("Máximo 300 caracteres.", "300 characters maximum.") }).nullish(),
  })
  .refine((v) => v.fromAccountId !== v.toAccountId, { error: () => tr("Elige dos cuentas distintas.", "Choose two different accounts."), path: ["toAccountId"] });

/** Cuentas de la persona: la principal primero y después por orden de alta. */
export async function listAccounts(userId: string): Promise<MoneyAccount[]> {
  const rows = await tables.accounts.all(userId);
  return rows.sort(
    (a, b) => Number(b.isDefault) - Number(a.isDefault) || a.createdAt - b.createdAt || a.id.localeCompare(b.id),
  );
}

/**
 * Lanza 400 si la cuenta no es de la persona o si su moneda no es la del movimiento: con monedas
 * mezcladas el saldo dejaría de ser una suma exacta. Sin cuenta no hace nada (0 órdenes).
 */
export async function assertAccountForUser(userId: string, accountId: string | null | undefined, currency: string): Promise<void> {
  if (!accountId) return;
  const account = await tables.accounts.get(userId, accountId);
  const message = !account
    ? tr("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one.")
    : account.currency !== currency
      ? tr(
          `La cuenta «${account.name}» está en ${account.currency}: apunta el importe en esa moneda.`,
          `The “${account.name}” account is in ${account.currency}, so enter the amount in that currency.`,
        )
      : null;
  if (message) throw new ApiError(400, message, { accountId: message });
}

export interface AccountWithBalance extends MoneyAccount, AccountBalance {
  /** Parte de cada persona si la cuenta se comparte con porcentajes; null = es entera del titular. */
  shares: Share[] | null;
  /** Lo que es suyo del saldo de hoy: el saldo entero si no hay porcentajes. */
  partCents: number;
}

export interface AccountsOverview {
  /** Cuentas propias, cada una con su saldo entero. */
  accounts: AccountWithBalance[];
  transfers: MoneyTransfer[];
  /** Cuentas de otras personas de las que ha decidido sumar su parte. */
  joined: JoinedPart[];
  /** Suma en la moneda base de lo que es suyo: su parte de las cuentas propias y de las de `joined`. */
  totalCents: number;
  /** Faltaba algún tipo de cambio: el total es aproximado. */
  approximate: boolean;
}

/** Cuentas con su saldo de hoy y el total. Pasa `transactions` si ya los has cargado. */
export async function getAccountsOverview(
  userId: string,
  baseCurrency: string,
  transactions?: readonly Transaction[],
): Promise<AccountsOverview> {
  const [rows, transfers, txs, members, joined] = await Promise.all([
    listAccounts(userId),
    tables.transfers.all(userId),
    transactions ?? loadTransactions(userId),
    loadMembers(userId),
    loadJoinedParts(userId),
  ]);
  const today = todayISO();
  const balances = computeBalances(rows, txs, transfers, today);
  const fx = createFxConverter(baseCurrency);
  const accounts: AccountWithBalance[] = [];
  let totalCents = 0;
  for (const row of rows) {
    const balance = balances.get(row.id) ?? { balanceCents: row.openingCents, upcomingCents: 0 };
    const shares = sharesOf(membersOf(members, row.id));
    const partCents = partOf(balance.balanceCents, shares, OWNER);
    accounts.push({ ...row, ...balance, shares, partCents });
    totalCents += await fx.convert(partCents, row.currency);
  }
  for (const part of joined) totalCents += await fx.convert(part.partOn(today), part.currency);
  return { accounts, transfers, joined, totalCents, approximate: fx.approximate };
}

/** Lo que era suyo en la moneda base en cada fecha (a los tipos de cambio y con los porcentajes de hoy). */
export async function getAccountsHistory(
  { accounts, transfers, joined }: Pick<AccountsOverview, "accounts" | "transfers" | "joined">,
  transactions: readonly Transaction[],
  baseCurrency: string,
  dates: readonly string[],
): Promise<{ date: string; valueCents: number }[]> {
  const fx = createFxConverter(baseCurrency);
  return Promise.all(
    dates.map(async (date) => {
      const balances = computeBalances(accounts, transactions, transfers, date);
      const converted = await Promise.all([
        ...accounts.map((a) => fx.convert(partOf(balances.get(a.id)?.balanceCents ?? 0, a.shares, OWNER), a.currency)),
        ...joined.map((j) => fx.convert(j.partOn(date), j.currency)),
      ]);
      return { date, valueCents: converted.reduce((sum, cents) => sum + cents, 0) };
    }),
  );
}

/** Saldo inicial con el que el saldo de hoy de la cuenta pasa a ser `targetCents` (cuadrar con el banco). */
async function openingForBalance(userId: string, account: MoneyAccount, targetCents: number): Promise<number> {
  const [transactions, transfers] = await Promise.all([loadTransactions(userId), tables.transfers.all(userId)]);
  const current = computeBalances([account], transactions, transfers, todayISO()).get(account.id)?.balanceCents ?? account.openingCents;
  return account.openingCents + targetCents - current;
}

export async function saveAccount(userId: string, id: string | null, input: unknown): Promise<MoneyAccount> {
  const data = parseOrThrow(accountSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const accounts = await tables.accounts.all(userId);
    const existing = id ? accounts.find((a) => a.id === id) : undefined;
    if (id && !existing) throw new ApiError(404, tr("Esa cuenta ya no existe.", "That account no longer exists."));
    if (!existing && accounts.length >= MAX_ACCOUNTS) throw new ApiError(400, tr(`Puedes tener hasta ${MAX_ACCOUNTS} cuentas.`, `You can have up to ${MAX_ACCOUNTS} accounts.`));
    if (!existing) await assertCanAddAccount(userId, accounts.length);

    const others = accounts.filter((a) => a.id !== existing?.id);
    const lower = data.name.toLocaleLowerCase("es");
    if (others.some((a) => a.name.toLocaleLowerCase("es") === lower)) {
      const message = tr("Ya tienes una cuenta con ese nombre.", "You already have an account with that name.");
      throw new ApiError(400, message, { name: message });
    }

    let openingCents = existing?.openingCents ?? data.balanceCents ?? 0;
    if (existing && data.balanceCents !== undefined) openingCents = await openingForBalance(userId, existing, data.balanceCents);

    const now = Date.now();
    // Siempre hay una principal: la primera lo es, y solo deja de serlo al elegir otra.
    const isDefault = data.isDefault || !others.some((a) => a.isDefault);
    const row: MoneyAccount = {
      id: existing?.id ?? newId(),
      userId,
      name: data.name,
      kind: data.kind,
      currency: existing?.currency ?? data.currency,
      openingCents,
      color: data.color,
      isDefault,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    const demoted = isDefault ? others.filter((a) => a.isDefault).map((a) => ({ ...a, isDefault: false, updatedAt: now })) : [];
    await tables.accounts.putMany(userId, [row, ...demoted]);
    return row;
  });
}

/**
 * Elimina una cuenta. Sus movimientos se conservan sin cuenta, y los traspasos con otras cuentas
 * también (para no descuadrarlas), sin el lado eliminado. Si estaba compartida, quienes se
 * habían unido pierden el acceso y el enlace pendiente deja de valer. Si su perfil público enseñaba
 * los movimientos sin cuenta, deja de hacerlo (`stoppedSharing`): si no, saldrían también estos.
 * La cuenta se borra al final: si algo falla a medias, sigue existiendo y repetir el borrado termina
 * el trabajo.
 */
export async function deleteAccount(userId: string, id: unknown): Promise<{ unlinked: number; stoppedSharing: boolean }> {
  const accountId = parseOrThrow(idSchema, id);
  return withUserLock(
    userId,
    MOVEMENTS_LOCK_SCOPE,
    async () => {
      const [accounts, transactions, transfers] = await Promise.all([
        listAccounts(userId),
        loadTransactions(userId),
        tables.transfers.all(userId),
      ]);
      const account = accounts.find((a) => a.id === accountId);
      if (!account) throw new ApiError(404, tr("Esa cuenta ya no existe.", "That account no longer exists."));

      const now = Date.now();
      const linked = transactions.filter((tx) => tx.accountId === accountId);
      const stoppedSharing = linked.length > 0 && (await stopSharingLooseMovements(userId));
      const unlink = (side: string | null) => (side === accountId ? null : side);
      const ops: KVOp[] = [
        ...linked.map((tx) => tables.transactions.putOp(userId, { ...tx, accountId: null, updatedAt: now })),
        ...transfers
          .filter((t) => t.fromAccountId === accountId || t.toAccountId === accountId)
          .map((t) => ({ ...t, fromAccountId: unlink(t.fromAccountId), toAccountId: unlink(t.toAccountId), updatedAt: now }))
          .map((t) => (t.fromAccountId || t.toAccountId ? tables.transfers.putOp(userId, t) : tables.transfers.deleteOp(userId, t.id))),
      ];
      for (let i = 0; i < ops.length; i += DELETE_CHUNK) await kv.atomic(ops.slice(i, i + DELETE_CHUNK));

      const heir = account.isDefault ? accounts.find((a) => a.id !== accountId) : undefined;
      await kv.atomic([
        ...(await revokeAccountOps(userId, accountId)),
        ...(heir ? [tables.accounts.putOp(userId, { ...heir, isDefault: true, updatedAt: now })] : []),
        tables.accounts.deleteOp(userId, accountId),
      ]);
      return { unlinked: linked.length, stoppedSharing };
    },
    { ttlMs: 30_000 },
  );
}

export async function createTransfer(userId: string, input: unknown): Promise<MoneyTransfer> {
  const data = parseOrThrow(transferSchema, input);
  return withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    const [from, to, count] = await Promise.all([
      tables.accounts.get(userId, data.fromAccountId),
      tables.accounts.get(userId, data.toAccountId),
      tables.transfers.count(userId),
    ]);
    const missing = tr("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one.");
    if (!from) throw new ApiError(400, missing, { fromAccountId: missing });
    if (!to) throw new ApiError(400, missing, { toAccountId: missing });
    if (count >= MAX_TRANSFERS) throw new ApiError(409, tr("Has llegado al máximo de traspasos. Borra los que ya no necesites para añadir más.", "You've reached the maximum number of transfers. Delete any you no longer need to add more."));

    const receivedCents = from.currency === to.currency ? data.amountCents : data.receivedCents;
    if (!receivedCents) {
      const message = tr(`Indica cuánto llega en ${to.currency}.`, `Enter how much arrives in ${to.currency}.`);
      throw new ApiError(400, message, { receivedCents: message });
    }
    const now = Date.now();
    const row: MoneyTransfer = {
      id: newId(),
      userId,
      fromAccountId: from.id,
      toAccountId: to.id,
      amountCents: data.amountCents,
      currency: from.currency,
      receivedCents,
      receivedCurrency: to.currency,
      date: data.date,
      note: data.note || null,
      createdAt: now,
      updatedAt: now,
    };
    await tables.transfers.put(userId, row);
    return row;
  });
}

export async function deleteTransfer(userId: string, id: unknown): Promise<void> {
  const transferId = parseOrThrow(idSchema, id);
  await withUserLock(userId, MOVEMENTS_LOCK_SCOPE, async () => {
    if (!(await tables.transfers.delete(userId, transferId))) throw new ApiError(404, tr("Ese traspaso ya no existe.", "That transfer no longer exists."));
  });
}
