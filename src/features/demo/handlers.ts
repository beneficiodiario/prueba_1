import { CHART_COLORS } from "@/components/charts/palette";
import { TITULAR, calculateBalance, canUndo } from "@/features/accounts/balance-view";
import { OWNER } from "@/features/accounts/shares";
import { buildGoalViews, contributedCents } from "@/features/goals/calc";
import { SAMPLE_CURRENCY } from "@/features/onboarding/sample-book";
import { afterCharge, afterUndo, chargeMovement, pausePatch, recurringRow, type Charge, type RecurringData } from "@/features/recurring/build";
import { dueAmount, isAutomatic, isOpen, occurrenceTxId, overdueCharges, withEntry } from "@/features/recurring/calc";
import { addTags } from "@/features/rules/apply";
import { MAX_TAGS_PER_TRANSACTION } from "@/features/rules/limits";
import { buildParticipants, expenseMovement, movementChanges, paymentMovement, type SplitPeople } from "@/features/splits/build";
import { toSplitView, type SplitView } from "@/features/splits/calc";
import { sortTransactions } from "@/features/transactions/filter";
import { toTransactionDTO, type TransactionDTO } from "@/features/transactions/types";
import type { AccountSplit, MoneyTransfer, Property, PropertyValuation, RecurringExpense, SavingsGoal, SplitExpense, Tag, Transaction } from "@/lib/db/schema";
import { isISODate, type ISODate } from "@/lib/dates";
import { foldText } from "@/lib/fold";
import { formatMoney } from "@/lib/money";
import { DemoError, liveSplits, put, without, type DemoContext, type DemoState, type Handler } from "./state";

/**
 * Lo que hace la aplicación al guardar, en la memoria de la página: las reglas son las de sus servicios
 * (`features/<nombre>/service.ts`), con las mismas funciones donde se puede. Un test hace lo mismo en los
 * dos sitios y compara. Los datos vienen de los formularios de la aplicación, que ya los revisan.
 */

type Input<T> = T & Record<string, unknown>;

/** Un dato mal puesto: el motivo va en su campo del formulario. */
const invalid = ({ t }: DemoContext, field: string, message: string) => new DemoError(t("Revisa los datos introducidos.", "Check the details you entered."), { [field]: message });

/** Un dato que está bien puesto pero no encaja con lo demás. */
const wrong = (field: string, message: string) => new DemoError(message, { [field]: message });

function checkAmount(ctx: DemoContext, amountCents: unknown, field = "amountCents"): void {
  if (typeof amountCents !== "number" || !Number.isInteger(amountCents)) throw invalid(ctx, field, ctx.t("Introduce un importe.", "Enter an amount."));
  if (amountCents <= 0) throw invalid(ctx, field, ctx.t("El importe debe ser mayor que cero.", "The amount must be greater than zero."));
}

function checkDate(ctx: DemoContext, date: unknown, field = "date"): void {
  if (typeof date !== "string" || !isISODate(date)) throw invalid(ctx, field, ctx.t("La fecha no es válida.", "That date isn't valid."));
}

/** Sin tipos de cambio, las sumas de la demo solo salen en una moneda. */
function checkCurrency({ t }: DemoContext, currency: string | undefined): void {
  if (currency && currency.toUpperCase() !== SAMPLE_CURRENCY) throw wrong("currency", t("La demo solo lleva euros. En tu cuenta puedes usar otras monedas.", "The demo only uses euros. Your own account supports other currencies."));
}

const orNull = (text: string | null | undefined): string | null => text?.trim() || null;

// ───────────────────────── Movimientos ─────────────────────────

export type MovementInput = Partial<Omit<Transaction, "id" | "userId" | "createdAt" | "updatedAt">>;

const missingMovement = ({ t }: DemoContext) => new DemoError(t("No encontramos ese movimiento.", "We couldn't find that transaction."));

const withMovements = (state: DemoState, transactions: Transaction[]): DemoState => ({ ...state, transactions: sortTransactions(transactions) });

function checkMovement(ctx: DemoContext, tx: Transaction): void {
  checkAmount(ctx, tx.amountCents);
  checkDate(ctx, tx.date);
  checkCurrency(ctx, tx.currency);
  if (!tx.categoryId) throw invalid(ctx, "categoryId", ctx.t("Elige una categoría.", "Choose a category."));
  if (tx.taxCents !== null && tx.taxCents > tx.amountCents) throw wrong("taxCents", ctx.t("El IVA no puede ser mayor que el importe.", "VAT can't be more than the amount."));
}

function addMovement(state: DemoState, ctx: DemoContext, input: MovementInput, id = ctx.newId()): readonly [DemoState, Transaction] {
  const tx: Transaction = {
    id,
    userId: "",
    kind: input.kind ?? "expense",
    amountCents: input.amountCents ?? 0,
    currency: SAMPLE_CURRENCY,
    date: input.date ?? ctx.today,
    time: input.time ?? null,
    categoryId: input.categoryId ?? "",
    merchant: orNull(input.merchant),
    note: orNull(input.note),
    paymentMethod: input.paymentMethod ?? null,
    taxCents: input.taxCents ?? null,
    receiptId: null,
    accountId: input.accountId || null,
    ...(input.createdBy ? { createdBy: input.createdBy } : {}),
    ...(input.tagIds?.length ? { tagIds: [...new Set(input.tagIds)] } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  checkCurrency(ctx, input.currency);
  checkMovement(ctx, tx);
  return [withMovements(state, [...state.transactions, tx]), tx];
}

function changeMovement(state: DemoState, ctx: DemoContext, id: string, input: MovementInput): readonly [DemoState, Transaction] {
  const current = state.transactions.find((tx) => tx.id === id);
  if (!current) throw missingMovement(ctx);
  const given = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as MovementInput;
  const next: Transaction = { ...current, ...given, id, userId: "", updatedAt: ctx.now };
  next.merchant = orNull(next.merchant);
  next.note = orNull(next.note);
  next.accountId = next.accountId || null;
  // Quien lo apuntó lo hizo en la otra cuenta: en la nueva es otra persona a efectos del balance.
  if (next.accountId !== (current.accountId ?? null) && current.createdBy) next.createdBy = null;
  if (next.tagIds?.length === 0) delete next.tagIds;
  checkMovement(ctx, next);
  return [withMovements(state, put(state.transactions, next)), next];
}

const dropMovement = (state: DemoState, id: string | null | undefined): DemoState => (id ? { ...state, transactions: without(state.transactions, id) } : state);

export const createTransaction: Handler<[input: unknown], TransactionDTO> = (state, ctx, input) => {
  const [next, tx] = addMovement(state, ctx, input as MovementInput);
  return [next, toTransactionDTO(tx)];
};

export const updateTransaction: Handler<[id: string, input: unknown], TransactionDTO> = (state, ctx, id, input) => {
  const [next, tx] = changeMovement(state, ctx, id, input as MovementInput);
  return [next, toTransactionDTO(tx)];
};

export const deleteTransaction: Handler<[id: string], TransactionDTO> = (state, ctx, id) => {
  const tx = state.transactions.find((row) => row.id === id);
  if (!tx) throw missingMovement(ctx);
  return [dropMovement(state, id), toTransactionDTO(tx)];
};

/** «Deshacer» un borrado: vuelve con su mismo id. */
export const restoreTransaction: Handler<[snapshot: TransactionDTO], TransactionDTO> = (state, ctx, snapshot) => {
  const existing = state.transactions.find((tx) => tx.id === snapshot.id);
  if (existing) return [state, toTransactionDTO(existing)];
  const [next, tx] = addMovement(state, ctx, snapshot, snapshot.id);
  return [next, toTransactionDTO(tx)];
};

// ───────────────────────── Etiquetas ─────────────────────────

export const createTag: Handler<[input: { name: string; color?: string }], Tag> = (state, ctx, { name, color }) => {
  const { t } = ctx;
  const clean = name.trim();
  if (!clean) throw invalid(ctx, "name", t("Ponle un nombre.", "Give it a name."));
  if (state.tags.some((tag) => foldText(tag.name) === foldText(clean))) throw wrong("name", t("Ya tienes una etiqueta con ese nombre.", "You already have a tag with that name."));
  const tag: Tag = { id: ctx.newId(), userId: "", name: clean, color: color ?? CHART_COLORS[state.tags.length % CHART_COLORS.length], createdAt: ctx.now, updatedAt: ctx.now };
  return [{ ...state, tags: [...state.tags, tag] }, tag];
};

export const tagTransactions: Handler<[input: { ids: string[]; add: string[]; remove: string[] }], { changed: number; full: number }> = (state, ctx, { ids, add, remove }) => {
  const chosen = new Set(ids);
  let changed = 0;
  let full = 0;
  const transactions = state.transactions.map((tx) => {
    if (!chosen.has(tx.id)) return tx;
    const had = tx.tagIds ?? [];
    const next = addTags(had.filter((id) => !remove.includes(id)), add);
    if (next.length === MAX_TAGS_PER_TRANSACTION && add.some((id) => !next.includes(id))) full++;
    if (next.length === had.length && next.every((id) => had.includes(id))) return tx;
    changed++;
    const tagged: Transaction = { ...tx, tagIds: next, updatedAt: ctx.now };
    if (next.length === 0) delete tagged.tagIds;
    return tagged;
  });
  return [{ ...state, transactions }, { changed, full }];
};

// ───────────────────────── Recurrentes ─────────────────────────

function findRecurring(state: DemoState, { t }: DemoContext, id: string): RecurringExpense {
  const row = state.recurring.find((r) => r.id === id);
  if (!row) throw new DemoError(t("Ese recurrente ya no existe.", "That recurring item no longer exists."));
  return row;
}

const withRecurring = (state: DemoState, ctx: DemoContext, row: RecurringExpense): DemoState => ({ ...state, recurring: put(state.recurring, { ...row, updatedAt: ctx.now }) });

/** Apunta una vez en Movimientos. Si ese movimiento ya estaba, no se repite. */
function post(state: DemoState, ctx: DemoContext, row: RecurringExpense, charge: Charge): DemoState {
  const id = occurrenceTxId(row.id, charge.date);
  const recorded = state.transactions.find((tx) => tx.id === id);
  const accountId = state.accounts.some((a) => a.id === row.accountId) ? row.accountId : null;
  const [next, tx] = recorded ? [state, recorded] : addMovement(state, ctx, { ...chargeMovement(row, charge, ctx.t), categoryId: row.categoryId, accountId }, id);
  return withRecurring(next, ctx, afterCharge(row, { ...charge, amountCents: tx.amountCents }, ctx.today));
}

/** Apunta lo que ya tocaba en uno que se apunta solo. */
function postAutomatic(state: DemoState, ctx: DemoContext, id: string): DemoState {
  const row = findRecurring(state, ctx, id);
  return overdueCharges(row, ctx.today)
    .filter((charge) => isAutomatic(row, charge.date))
    .reduce((next, { date }) => {
      const current = findRecurring(next, ctx, id);
      return post(next, ctx, current, { date, amountCents: dueAmount(current), auto: true });
    }, state);
}

export const saveRecurring: Handler<[id: string | null, input: unknown, timeZone?: string | null], RecurringExpense> = (state, ctx, id, input) => {
  const { t, today, now } = ctx;
  const data = input as Input<RecurringData>;
  if (!data.name?.trim()) throw invalid(ctx, "name", t("Ponle un nombre.", "Give it a name."));
  checkAmount(ctx, data.amountCents);
  checkDate(ctx, data.startDate, "startDate");
  checkCurrency(ctx, data.currency);
  if (data.endDate && data.endDate < data.startDate) throw invalid(ctx, "endDate", t("La fecha de fin no puede ser anterior al inicio.", "The end date can't be before the start date."));
  const before = id ? findRecurring(state, ctx, id) : null;
  const row = recurringRow(
    { ...data, name: data.name.trim(), currency: SAMPLE_CURRENCY, endDate: data.endDate ?? null, annualRate: data.annualRate ?? null, accountId: data.accountId ?? null, note: data.note?.trim() ?? null },
    { before, created: { id: ctx.newId(), userId: "" }, today, now },
  );
  const next = postAutomatic(withRecurring(state, ctx, row), ctx, row.id);
  return [next, findRecurring(next, ctx, row.id)];
};

export const deleteRecurring: Handler<[id: string], void> = (state, ctx, id) => {
  findRecurring(state, ctx, id);
  return [{ ...state, recurring: without(state.recurring, id) }, undefined];
};

export const pauseRecurring: Handler<[id: string, paused: boolean], void> = (state, ctx, id, paused) => {
  const row = findRecurring(state, ctx, id);
  if (Boolean(row.pausedOn) === paused) return [state, undefined];
  const next = withRecurring(state, ctx, { ...row, ...pausePatch(row, paused, ctx.today) });
  return [paused ? next : postAutomatic(next, ctx, id), undefined];
};

function openCharge(state: DemoState, ctx: DemoContext, id: string, date: ISODate): RecurringExpense {
  const row = findRecurring(state, ctx, id);
  if (!isOpen(row, date, ctx.today)) throw new DemoError(ctx.t("Eso ya estaba apuntado o ya no toca.", "That one was already recorded or is no longer due."));
  return row;
}

export const confirmCharge: Handler<[id: string, input: unknown], void> = (state, ctx, id, input) => {
  const { date, amountCents, paidOn } = input as Pick<Charge, "date" | "paidOn"> & { amountCents?: number };
  const row = openCharge(state, ctx, id, date);
  if (amountCents !== undefined) checkAmount(ctx, amountCents);
  if (paidOn !== undefined) checkDate(ctx, paidOn, "paidOn");
  return [post(state, ctx, row, { date, amountCents: amountCents ?? dueAmount(row), paidOn }), undefined];
};

export const skipCharge: Handler<[id: string, date: string], void> = (state, ctx, id, date) => {
  const row = openCharge(state, ctx, id, date);
  return [withRecurring(state, ctx, { ...row, log: withEntry(row.log, date, { date, status: "skipped" }, ctx.today) }), undefined];
};

export const undoCharge: Handler<[id: string, date: string], void> = (state, ctx, id, date) => {
  const row = findRecurring(state, ctx, id);
  const entry = row.log?.find((e) => e.date === date);
  if (!entry || entry.status === "reopened") throw new DemoError(ctx.t("Eso ya estaba deshecho.", "That was already undone."));
  const next = entry.status === "posted" ? dropMovement(state, occurrenceTxId(id, date)) : state;
  return [withRecurring(next, ctx, { ...row, ...afterUndo(row, entry, ctx.today) }), undefined];
};

export const dismissSuggestion: Handler<[key: string], void> = (state, _, key) => [{ ...state, dismissed: [...state.dismissed, key] }, undefined];

// ───────────────────────── Objetivos ─────────────────────────

function findGoal(state: DemoState, { t }: DemoContext, id: string): SavingsGoal {
  const goal = state.goals.find((g) => g.id === id);
  if (!goal) throw new DemoError(t("Ese objetivo ya no existe.", "That goal no longer exists."));
  return goal;
}

function assertNotArchived(goal: SavingsGoal, { t }: DemoContext): void {
  if (goal.archived) throw new DemoError(t("Este objetivo está archivado. Recupéralo para cambiarlo.", "This goal is archived. Restore it to change it."));
}

const withGoal = (state: DemoState, ctx: DemoContext, goal: SavingsGoal): DemoState => ({ ...state, goals: put(state.goals, { ...goal, updatedAt: ctx.now }) });

type GoalInput = Pick<SavingsGoal, "name" | "icon" | "color" | "targetCents" | "currency"> & Partial<Pick<SavingsGoal, "deadline" | "accountId">>;

export const saveGoal: Handler<[id: string | null, input: unknown], { id: string; name: string }> = (state, ctx, id, input) => {
  const { t, today, now } = ctx;
  const given = input as GoalInput;
  const data = { ...given, name: given.name.trim(), currency: SAMPLE_CURRENCY, deadline: given.deadline ?? null, accountId: given.accountId ?? null };
  if (!data.name) throw invalid(ctx, "name", t("Ponle un nombre.", "Give it a name."));
  checkAmount(ctx, data.targetCents, "targetCents");
  checkCurrency(ctx, given.currency);
  const before = id ? findGoal(state, ctx, id) : null;
  if (before) assertNotArchived(before, ctx);
  // Un objetivo con la fecha ya pasada se puede seguir editando sin tocarla.
  if (data.deadline !== null && data.deadline !== before?.deadline && data.deadline < today) throw wrong("deadline", t("Elige una fecha de hoy en adelante.", "Choose today or a later date."));
  const goal: SavingsGoal = before
    ? // Con una meta más alta hay algo nuevo que celebrar.
      { ...before, ...data, celebratedAt: data.targetCents > before.targetCents ? null : before.celebratedAt }
    : { id: ctx.newId(), userId: "", ...data, contributions: [], archived: null, celebratedAt: null, createdAt: now, updatedAt: now };
  return [withGoal(state, ctx, goal), { id: goal.id, name: goal.name }];
};

export const addContribution: Handler<[id: string, input: unknown], void> = (state, ctx, id, input) => {
  const { t, locale, today, now } = ctx;
  const { kind, amountCents, date, note } = input as { kind: "add" | "withdraw"; amountCents: number; date: ISODate; note?: string | null };
  const goal = findGoal(state, ctx, id);
  assertNotArchived(goal, ctx);
  checkAmount(ctx, amountCents);
  checkDate(ctx, date);
  if (date > today) throw invalid(ctx, "date", t("Elige una fecha que ya haya llegado.", "Choose a date that isn't in the future."));
  if (goal.accountId) throw new DemoError(t("Este objetivo avanza con el saldo de su cuenta: no lleva aportaciones a mano.", "This goal follows its account balance, so it doesn't take manual contributions."));
  const savedCents = contributedCents(goal);
  if (kind === "withdraw" && amountCents > savedCents) {
    const available = formatMoney(savedCents, goal.currency, { locale });
    throw wrong("amountCents", t(`Solo hay ${available} apartados.`, `Only ${available} is set aside.`));
  }
  const contribution = { id: ctx.newId(), amountCents: kind === "withdraw" ? -amountCents : amountCents, date, note: orNull(note), createdAt: now };
  return [withGoal(state, ctx, { ...goal, contributions: [...goal.contributions, contribution] }), undefined];
};

export const deleteContribution: Handler<[id: string, contributionId: string], void> = (state, ctx, id, contributionId) => {
  const { t } = ctx;
  const goal = findGoal(state, ctx, id);
  assertNotArchived(goal, ctx);
  const contributions = without(goal.contributions, contributionId);
  if (contributedCents({ contributions }) < 0) {
    throw new DemoError(t("Ya has retirado parte de ese dinero. Borra antes la retirada.", "You've already withdrawn part of that money. Delete the withdrawal first."));
  }
  return [withGoal(state, ctx, { ...goal, contributions }), undefined];
};

export const archiveGoal: Handler<[id: string], void> = (state, ctx, id) => {
  const goal = findGoal(state, ctx, id);
  if (goal.archived) return [state, undefined];
  const view = goal.accountId ? buildGoalViews(state.goals, state, ctx.today).find((v) => v.id === id) : null;
  const savedCents = goal.accountId ? (view?.progress?.savedCents ?? 0) : contributedCents(goal);
  return [withGoal(state, ctx, { ...goal, archived: { at: ctx.now, savedCents } }), undefined];
};

export const restoreGoal: Handler<[id: string], void> = (state, ctx, id) => [withGoal(state, ctx, { ...findGoal(state, ctx, id), archived: null }), undefined];

export const deleteGoal: Handler<[id: string], void> = (state, ctx, id) => {
  findGoal(state, ctx, id);
  return [{ ...state, goals: without(state.goals, id) }, undefined];
};

export const markGoalCelebrated: Handler<[id: string], void> = (state, ctx, id) => {
  const goal = findGoal(state, ctx, id);
  return [withGoal(state, ctx, { ...goal, celebratedAt: goal.celebratedAt ?? ctx.now }), undefined];
};

// ───────────────────────── Cuentas ─────────────────────────

type TransferInput = Pick<MoneyTransfer, "amountCents" | "date"> & { fromAccountId: string; toAccountId: string; note?: string | null };

export const createTransfer: Handler<[input: unknown], MoneyTransfer> = (state, ctx, input) => {
  const { t, now } = ctx;
  const { fromAccountId, toAccountId, amountCents, date, note } = input as TransferInput;
  checkAmount(ctx, amountCents);
  checkDate(ctx, date);
  if (fromAccountId === toAccountId) throw invalid(ctx, "toAccountId", t("Elige dos cuentas distintas.", "Choose two different accounts."));
  for (const [field, id] of Object.entries({ fromAccountId, toAccountId })) {
    if (!state.accounts.some((a) => a.id === id)) throw wrong(field, t("Esa cuenta no existe. Elige otra.", "That account doesn't exist. Choose another one."));
  }
  const transfer: MoneyTransfer = {
    id: ctx.newId(),
    userId: "",
    fromAccountId,
    toAccountId,
    amountCents,
    currency: SAMPLE_CURRENCY,
    receivedCents: amountCents,
    receivedCurrency: SAMPLE_CURRENCY,
    date,
    note: orNull(note),
    createdAt: now,
    updatedAt: now,
  };
  return [{ ...state, transfers: [...state.transfers, transfer] }, transfer];
};

export const deleteTransfer: Handler<[id: string], void> = (state, { t }, id) => {
  if (!state.transfers.some((row) => row.id === id)) throw new DemoError(t("Ese traspaso ya no existe.", "That transfer no longer exists."));
  return [{ ...state, transfers: without(state.transfers, id) }, undefined];
};

function findSplit(state: DemoState, { t }: DemoContext, accountId: string): AccountSplit {
  const split = state.accountSplits.find((s) => s.id === accountId);
  if (!split) throw new DemoError(t("Esta cuenta no tiene ningún reparto.", "This account isn't being split."));
  return split;
}

/** Marca como pagada una deuda del balance. Tiene que seguir estando en él, con el mismo importe. */
export const settleDebt: Handler<[accountId: string, debt: unknown], void> = (state, ctx, accountId, input) => {
  const { t, today, now } = ctx;
  const debt = input as { fromId: string; toId: string; amountCents: number };
  const split = findSplit(state, ctx, accountId);
  const { debts } = calculateBalance(split, state.transactions, state.members.filter((m) => m.accountId === accountId), today);
  if (!debts.some((d) => d.fromId === debt.fromId && d.toId === debt.toId && d.amountCents === debt.amountCents)) {
    throw new DemoError(t("El balance ha cambiado. Míralo otra vez antes de marcarlo.", "The balance has changed. Check it again before marking it."));
  }
  const stored = (id: string) => (id === OWNER ? null : id);
  const settlement = { id: ctx.newId(), fromId: stored(debt.fromId), toId: stored(debt.toId), amountCents: debt.amountCents, date: today, since: split.since, createdBy: null, createdAt: now };
  return [{ ...state, accountSplits: put(state.accountSplits, { ...split, settlements: [...split.settlements, settlement], updatedAt: now }) }, undefined];
};

export const undoSettlement: Handler<[accountId: string, settlementId: string], void> = (state, ctx, accountId, settlementId) => {
  const { t } = ctx;
  const split = findSplit(state, ctx, accountId);
  const found = split.settlements.find((s) => s.id === settlementId);
  if (!found) throw new DemoError(t("Ese pago ya no está marcado.", "That payment is no longer marked."));
  if (!canUndo(TITULAR, found.createdBy ?? OWNER)) throw new DemoError(t("Solo puedes deshacer los pagos que has marcado tú.", "You can only undo payments you marked yourself."));
  return [{ ...state, accountSplits: put(state.accountSplits, { ...split, settlements: without(split.settlements, settlementId), updatedAt: ctx.now }) }, undefined];
};

// ───────────────────────── Gastos divididos ─────────────────────────

function findBill(state: DemoState, { t }: DemoContext, id: string): SplitExpense {
  const split = liveSplits(state.splits, state.transactions).find((s) => s.id === id);
  if (!split) throw new DemoError(t("Ese gasto compartido ya no existe.", "That split bill no longer exists."));
  return split;
}

const withBill = (state: DemoState, ctx: DemoContext, split: SplitExpense): readonly [DemoState, SplitView] => {
  const row = { ...split, updatedAt: ctx.now };
  return [{ ...state, splits: put(state.splits, row) }, toSplitView(row)];
};

type Step = readonly [DemoState, SplitExpense];

function recordExpense(state: DemoState, ctx: DemoContext, split: SplitExpense): Step {
  const [next, tx] = addMovement(state, ctx, expenseMovement(split, ctx.t));
  return [next, { ...split, expenseTxId: tx.id }];
}

/** Apunta como ingreso lo que ha pagado una persona. Una parte de 0 € no mueve dinero. */
function recordPayment(state: DemoState, ctx: DemoContext, split: SplitExpense, personId: string): Step {
  const person = split.participants.find((p) => p.id === personId);
  if (!person || person.shareCents === 0) return [state, split];
  const [next, tx] = addMovement(state, ctx, { ...paymentMovement(split, person, ctx.t), ...(person.paidAt === ctx.now ? { date: ctx.today } : {}) });
  return [next, { ...split, participants: split.participants.map((p) => (p.id === personId ? { ...p, paymentTxId: tx.id } : p)) }];
}

type SplitInput = SplitPeople & Pick<SplitExpense, "title" | "date"> & { currency?: string; categoryId?: string; accountId?: string | null; note?: string | null };

export const saveSplit: Handler<[id: string | null, input: unknown], SplitView> = (state, ctx, id, input) => {
  const { t, now } = ctx;
  const data = input as SplitInput;
  if (!data.title?.trim()) throw invalid(ctx, "title", t("Ponle un nombre (Cena, Viaje a Lisboa…).", "Give it a name (Dinner, Trip to Lisbon…)."));
  if (!(data.totalCents > 0)) throw invalid(ctx, "totalCents", t("Introduce el total.", "Enter the total."));
  checkDate(ctx, data.date);
  checkCurrency(ctx, data.currency);
  if (data.people.length === 0) throw invalid(ctx, "people", t("Añade al menos a una persona.", "Add at least one person."));
  if (data.people.some((p) => !p.name.trim())) throw invalid(ctx, "people", t("Falta un nombre.", "A name is missing."));
  const current = id ? findBill(state, ctx, id) : null;
  const people = data.people.map((p) => ({ ...p, name: p.name.trim() }));
  const participants = buildParticipants({ ...data, includeMe: data.includeMe ?? true, people }, current?.participants ?? [], t, ctx.newId);
  if (!participants) throw new DemoError(t("Las partes no suman el total.", "The shares don't add up to the total."), { people: t("Las partes tienen que sumar el total.", "The shares must add up to the total.") });
  const base = { title: data.title.trim(), totalCents: data.totalCents, date: data.date, mode: data.mode, note: orNull(data.note), categoryId: data.categoryId ?? "otros-gastos", accountId: data.accountId ?? null };

  if (!current) {
    const [next, split] = recordExpense(state, ctx, { id: ctx.newId(), userId: "", ...base, currency: SAMPLE_CURRENCY, participants, link: null, createdAt: now, updatedAt: now });
    return withBill(next, ctx, split);
  }

  const split: SplitExpense = { ...current, ...base, participants };
  let next = state;
  const follow = (txId: string, before: MovementInput, after: MovementInput) => {
    const changes = movementChanges(before, after);
    if (changes) next = changeMovement(next, ctx, txId, changes)[0];
  };
  if (current.expenseTxId) follow(current.expenseTxId, expenseMovement(current, t), expenseMovement(split, t));
  for (const before of current.participants) {
    if (!before.paymentTxId) continue;
    const after = participants.find((p) => p.paymentTxId === before.paymentTxId);
    if (after) follow(before.paymentTxId, paymentMovement(current, before, t), paymentMovement(split, after, t));
    else next = dropMovement(next, before.paymentTxId);
  }
  return withBill(next, ctx, split);
};

/** Marca quién ha pagado: al marcar se apunta un ingreso por su parte y al desmarcar se borra. */
export const setPaid: Handler<[input: unknown], SplitView> = (state, ctx, input) => {
  const { splitId, participantId, paid } = input as { splitId: string; participantId: string; paid: boolean };
  const current = findBill(state, ctx, splitId);
  const person = current.participants.find((p) => p.id === participantId && !p.isMe);
  if (!person) throw new DemoError(ctx.t("Esa persona ya no está en el reparto.", "That person is no longer part of this split."));
  if (person.paid === paid) return [state, toSplitView(current)];
  const participants = current.participants.map((p) => (p.id === participantId ? { ...p, paid, paidAt: paid ? ctx.now : null, paymentTxId: null, claim: null } : p));
  let step: Step = [dropMovement(state, person.paymentTxId), { ...current, participants }];
  // Sin el gasto apuntado, el ingreso suelto descuadraría las cuentas: `recordSplit` añade los dos.
  if (paid && current.expenseTxId) step = recordPayment(step[0], ctx, step[1], participantId);
  return withBill(step[0], ctx, step[1]);
};

/** Apunta en Movimientos un reparto cuyo gasto se borró allí, con los ingresos de quien ya había pagado. */
export const recordSplit: Handler<[id: string], SplitView> = (state, ctx, id) => {
  const current = findBill(state, ctx, id);
  let step: Step = [state, current];
  for (const person of current.participants) {
    if (!person.isMe && person.paid && !person.paymentTxId) step = recordPayment(step[0], ctx, step[1], person.id);
  }
  if (!current.expenseTxId) step = recordExpense(step[0], ctx, step[1]);
  return withBill(step[0], ctx, step[1]);
};

/** Borra el reparto junto con el gasto y los ingresos que apuntó. */
export const deleteSplit: Handler<[id: string], void> = (state, ctx, id) => {
  const current = findBill(state, ctx, id);
  const next = [current.expenseTxId, ...current.participants.map((p) => p.paymentTxId)].reduce(dropMovement, state);
  return [{ ...next, splits: without(next.splits, id) }, undefined];
};

// ───────────────────────── Inmuebles ─────────────────────────

function findProperty(state: DemoState, { t }: DemoContext, id: string): Property {
  const property = state.properties.find((p) => p.id === id);
  if (!property) throw new DemoError(t("Ese inmueble ya no existe.", "That property no longer exists."));
  return property;
}

const withValuations = (state: DemoState, ctx: DemoContext, property: Property, valuations: PropertyValuation[]): readonly [DemoState, Property] => {
  const row = { ...property, valuations, updatedAt: ctx.now };
  return [{ ...state, properties: put(state.properties, row) }, row];
};

/** Apunta lo que vale el inmueble un día. Si ya había un valor de ese día, lo sustituye. */
export const saveValuation: Handler<[id: string, input: unknown], Property> = (state, ctx, id, input) => {
  const { t, today } = ctx;
  const { date, cents } = input as PropertyValuation;
  const property = findProperty(state, ctx, id);
  checkAmount(ctx, cents, "cents");
  checkDate(ctx, date);
  if (date > today) throw invalid(ctx, "date", t("La fecha no puede ser futura.", "The date can't be in the future."));
  if (date < property.purchaseDate) throw wrong("date", t("Ese día aún no lo habías comprado.", "You hadn't bought it yet on that date."));
  return withValuations(state, ctx, property, [...property.valuations.filter((v) => v.date !== date), { date, cents }].sort((a, b) => a.date.localeCompare(b.date)));
};

export const deleteValuation: Handler<[id: string, date: string], Property> = (state, ctx, id, date) => {
  const property = findProperty(state, ctx, id);
  return withValuations(state, ctx, property, property.valuations.filter((v) => v.date !== date));
};
