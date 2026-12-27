import "server-only";
import { z } from "zod";
import { CHART_COLORS } from "@/components/charts/palette";
import { toAccountOption, type AccountOption } from "@/features/accounts/calc";
import { assertAccountForUser, listAccounts } from "@/features/accounts/service";
import { createFxConverter } from "@/features/transactions/queries";
import { newId, tables, withUserLock } from "@/lib/db";
import type { GoalContribution, SavingsGoal } from "@/lib/db/schema";
import { isISODate, todayISO } from "@/lib/dates";
import { SUPPORTED_CURRENCIES, formatMoney } from "@/lib/money";
import { ApiError, parseOrThrow } from "@/server/api";
import { currentLocale, tr } from "@/server/i18n";
import { loadTransactions } from "@/server/transactions";
import { buildGoalViews, byNearest, byTurn, contributedCents, type GoalView, type MoneyData } from "./calc";
import { GOAL_ICONS } from "./icons";

/**
 * Objetivos de ahorro. Cada persona solo lee y escribe los suyos (`u:<userId>:gol`), y solo puede
 * vincular cuentas propias. Lo que lee y escribe a la vez va bajo el cerrojo de herramientas.
 */

export const MAX_GOALS = 200;
export const MAX_CONTRIBUTIONS = 1_000;
const MAX_CENTS = 1_000_000_000_00;

const CURRENCY_CODES: readonly string[] = SUPPORTED_CURRENCIES.map((c) => c.code);

const idSchema = z.string().trim().min(1, { error: () => tr("Falta el identificador.", "The identifier is missing.") }).max(64);
const isoDate = z.string().refine(isISODate, { error: () => tr("La fecha no es válida.", "That date isn't valid.") });
const amountSchema = z
  .number({ error: () => tr("Introduce un importe.", "Enter an amount.") })
  .int({ error: () => tr("El importe no es válido.", "That amount isn't valid.") })
  .positive({ error: () => tr("El importe debe ser mayor que cero.", "The amount must be greater than zero.") })
  .max(MAX_CENTS, { error: () => tr("El importe es demasiado grande.", "That amount is too large.") });

const goalSchema = z.object({
  name: z.string().trim().min(1, { error: () => tr("Ponle un nombre.", "Give it a name.") }).max(40, { error: () => tr("Máximo 40 caracteres.", "40 characters maximum.") }),
  icon: z.string().refine((v) => GOAL_ICONS.some((i) => i.key === v), { error: () => tr("Elige uno de los iconos disponibles.", "Choose one of the available icons.") }),
  color: z.string().refine((v) => CHART_COLORS.includes(v), { error: () => tr("Elige uno de los colores disponibles.", "Choose one of the available colours.") }),
  targetCents: amountSchema,
  currency: z.string().refine((v) => CURRENCY_CODES.includes(v), { error: () => tr("Moneda no válida.", "That currency isn't valid.") }),
  deadline: isoDate.nullable().default(null),
  accountId: idSchema.nullable().default(null),
});

const contributionSchema = z.object({
  kind: z.enum(["add", "withdraw"]),
  amountCents: amountSchema,
  date: isoDate.refine((v) => v <= todayISO(), { error: () => tr("Elige una fecha que ya haya llegado.", "Choose a date that isn't in the future.") }),
  note: z.string().trim().max(120, { error: () => tr("Máximo 120 caracteres.", "120 characters maximum.") }).nullish(),
});

const notFound = () => new ApiError(404, tr("Ese objetivo ya no existe.", "That goal no longer exists."));

/** Lee el objetivo, aplica el cambio y lo guarda, sin que otra petición a la vez se pise con esta. */
async function editGoal(userId: string, id: unknown, change: (goal: SavingsGoal) => Partial<SavingsGoal> | Promise<Partial<SavingsGoal>>): Promise<SavingsGoal> {
  const goalId = parseOrThrow(idSchema, id);
  return withUserLock(userId, "herramientas", async () => {
    const goal = await tables.goals.get(userId, goalId);
    if (!goal) throw notFound();
    const next: SavingsGoal = { ...goal, ...(await change(goal)), updatedAt: Date.now() };
    if (!(await tables.goals.replaceIfExists(userId, next))) throw notFound();
    return next;
  });
}

function assertNotArchived(goal: SavingsGoal): void {
  if (goal.archived) throw new ApiError(409, tr("Este objetivo está archivado. Recupéralo para cambiarlo.", "This goal is archived. Restore it to change it."));
}

export async function saveGoal(userId: string, id: string | null, input: unknown): Promise<SavingsGoal> {
  const data = parseOrThrow(goalSchema, input);
  await assertAccountForUser(userId, data.accountId, data.currency);
  const assertDeadline = (current: string | null) => {
    // Un objetivo con la fecha ya pasada se puede seguir editando sin tocarla.
    if (data.deadline === null || data.deadline === current || data.deadline >= todayISO()) return;
    const message = tr("Elige una fecha de hoy en adelante.", "Choose today or a later date.");
    throw new ApiError(400, message, { deadline: message });
  };

  if (id !== null) {
    return editGoal(userId, id, (goal) => {
      assertNotArchived(goal);
      assertDeadline(goal.deadline);
      if (goal.contributions.length > 0 && data.currency !== goal.currency) {
        const message = tr(`Tiene aportaciones en ${goal.currency}: su moneda ya no se puede cambiar.`, `It has contributions in ${goal.currency}, so its currency can't be changed.`);
        throw new ApiError(400, message, { [data.accountId ? "accountId" : "currency"]: message });
      }
      // Con una meta más alta hay algo nuevo que celebrar.
      return { ...data, celebratedAt: data.targetCents > goal.targetCents ? null : goal.celebratedAt };
    });
  }

  assertDeadline(null);
  return withUserLock(userId, "herramientas", async () => {
    if ((await tables.goals.count(userId)) >= MAX_GOALS) throw new ApiError(400, tr(`Puedes tener hasta ${MAX_GOALS} objetivos.`, `You can have up to ${MAX_GOALS} goals.`));
    const now = Date.now();
    const goal: SavingsGoal = { id: newId(), userId, ...data, contributions: [], archived: null, celebratedAt: null, createdAt: now, updatedAt: now };
    await tables.goals.put(userId, goal);
    return goal;
  });
}

/** Aparta dinero o lo devuelve. No crea movimientos ni toca ninguna cuenta. */
export async function addContribution(userId: string, id: unknown, input: unknown): Promise<SavingsGoal> {
  const data = parseOrThrow(contributionSchema, input);
  return editGoal(userId, id, (goal) => {
    assertNotArchived(goal);
    if (goal.accountId) throw new ApiError(409, tr("Este objetivo avanza con el saldo de su cuenta: no lleva aportaciones a mano.", "This goal follows its account balance, so it doesn't take manual contributions."));
    if (goal.contributions.length >= MAX_CONTRIBUTIONS) throw new ApiError(409, tr("Este objetivo ha llegado al máximo de aportaciones.", "This goal has reached the maximum number of contributions."));
    const savedCents = contributedCents(goal);
    const amountCents = data.kind === "withdraw" ? -data.amountCents : data.amountCents;
    if (savedCents + amountCents < 0) {
      const available = formatMoney(savedCents, goal.currency, { locale: currentLocale() });
      const message = tr(`Solo hay ${available} apartados.`, `Only ${available} is set aside.`);
      throw new ApiError(400, message, { amountCents: message });
    }
    if (savedCents + amountCents > MAX_CENTS) {
      const message = tr("El importe es demasiado grande.", "That amount is too large.");
      throw new ApiError(400, message, { amountCents: message });
    }
    const contribution: GoalContribution = { id: newId(), amountCents, date: data.date, note: data.note || null, createdAt: Date.now() };
    return { contributions: [...goal.contributions, contribution] };
  });
}

/** Borra un apunte del historial (para corregir un error; lo normal es retirar). */
export async function deleteContribution(userId: string, id: unknown, contributionId: unknown): Promise<SavingsGoal> {
  const target = parseOrThrow(idSchema, contributionId);
  return editGoal(userId, id, (goal) => {
    assertNotArchived(goal);
    const contributions = goal.contributions.filter((c) => c.id !== target);
    if (contributions.length === goal.contributions.length) throw new ApiError(404, tr("Esa aportación ya no existe.", "That contribution no longer exists."));
    if (contributedCents({ contributions }) < 0) {
      throw new ApiError(400, tr("Ya has retirado parte de ese dinero. Borra antes la retirada.", "You've already withdrawn part of that money. Delete the withdrawal first."));
    }
    return { contributions };
  });
}

/** Lo archiva: deja de reservar dinero (y de ocupar sitio en el reparto de su cuenta) y guarda lo que tenía. */
export async function archiveGoal(userId: string, id: unknown): Promise<SavingsGoal> {
  return editGoal(userId, id, async (goal) => {
    if (goal.archived) return {};
    const views = goal.accountId ? await loadGoalViews(userId) : [];
    const savedCents = goal.accountId ? (views.find((v) => v.id === goal.id)?.progress?.savedCents ?? 0) : contributedCents(goal);
    return { archived: { at: Date.now(), savedCents } };
  });
}

export async function restoreGoal(userId: string, id: unknown): Promise<SavingsGoal> {
  return editGoal(userId, id, () => ({ archived: null }));
}

export async function deleteGoal(userId: string, id: unknown): Promise<void> {
  const goalId = parseOrThrow(idSchema, id);
  await withUserLock(userId, "herramientas", async () => {
    if (!(await tables.goals.delete(userId, goalId))) throw notFound();
  });
}

/** Anota que ya se ha celebrado, para no repetirlo en cada visita. */
export async function markGoalCelebrated(userId: string, id: unknown): Promise<void> {
  await editGoal(userId, id, (goal) => ({ celebratedAt: goal.celebratedAt ?? Date.now() }));
}

// ───────────────────────── Lectura ─────────────────────────

async function loadMoney(userId: string): Promise<MoneyData> {
  const [accounts, transactions, transfers] = await Promise.all([tables.accounts.all(userId), loadTransactions(userId), tables.transfers.all(userId)]);
  return { accounts, transactions, transfers };
}

/** Los objetivos con su avance. `money` solo se pide si alguno tiene cuenta: pásalo si ya la has cargado. */
export async function loadGoalViews(userId: string, money: () => Promise<MoneyData> = () => loadMoney(userId)): Promise<GoalView[]> {
  const goals = await tables.goals.all(userId);
  if (goals.length === 0) return [];
  const needsMoney = goals.some((g) => g.accountId && !g.archived);
  const data = needsMoney ? await money() : { accounts: [], transactions: [], transfers: [] };
  return buildGoalViews(goals, data, todayISO());
}

/** El más cercano de los que siguen en marcha, para el inicio. */
export async function getNearestGoal(userId: string, money?: () => Promise<MoneyData>): Promise<GoalView | null> {
  const active = (await loadGoalViews(userId, money)).filter((v) => v.archivedAt === null);
  return active.sort(byNearest)[0] ?? null;
}

export interface GoalsOverview {
  active: GoalView[];
  archived: GoalView[];
  /** Apartado y pedido entre los que siguen en marcha, en la moneda base. */
  savedCents: number;
  targetCents: number;
  /** Faltaba algún tipo de cambio. */
  approximate: boolean;
}

export async function getGoalsOverview(userId: string, baseCurrency: string): Promise<GoalsOverview> {
  const views = await loadGoalViews(userId);
  const active = views.filter((v) => v.archivedAt === null).sort(byNearest);
  const archived = views.filter((v) => v.archivedAt !== null).sort((a, b) => (b.archivedAt ?? 0) - (a.archivedAt ?? 0));
  const fx = createFxConverter(baseCurrency);
  let savedCents = 0;
  let targetCents = 0;
  for (const goal of active) {
    // Sin su cuenta no se sabe cuánto lleva: fuera del total, en vez de contar como cero.
    if (!goal.progress) continue;
    savedCents += await fx.convert(goal.progress.savedCents, goal.currency);
    targetCents += await fx.convert(goal.targetCents, goal.currency);
  }
  return { active, archived, savedCents, targetCents, approximate: fx.approximate };
}

export interface GoalDetail {
  goal: GoalView;
  accountId: string | null;
  /** Aportaciones a mano, de la más reciente a la más antigua. */
  contributions: GoalContribution[];
  /** Todos los objetivos de su cuenta, en el orden en el que se llenan. Vacío si no tiene cuenta. */
  queue: GoalView[];
}

export async function getGoalDetail(userId: string, id: string): Promise<GoalDetail | null> {
  const [row, views] = await Promise.all([tables.goals.get(userId, id), loadGoalViews(userId)]);
  const goal = views.find((v) => v.id === id);
  if (!row || !goal) return null;
  const accountOf = (view: GoalView) => (view.source.kind === "account" ? view.source.account.id : null);
  const accountId = accountOf(goal);
  return {
    goal,
    accountId: row.accountId,
    // Se guardan en el orden en el que se apuntan: del revés, el último del día sale primero.
    contributions: [...row.contributions].reverse().sort((a, b) => b.date.localeCompare(a.date)),
    queue: accountId ? views.filter((v) => accountOf(v) === accountId).sort(byTurn) : [],
  };
}

/** Cuenta para vincular, con los objetivos que ya la usan. */
export interface GoalAccountOption extends AccountOption {
  goals: { id: string; name: string }[];
}

export async function listGoalAccounts(userId: string): Promise<GoalAccountOption[]> {
  const [accounts, goals] = await Promise.all([listAccounts(userId), tables.goals.all(userId)]);
  const live = goals.filter((g) => !g.archived).sort(byTurn);
  return accounts.map((account) => ({
    ...toAccountOption(account),
    goals: live.filter((g) => g.accountId === account.id).map(({ id, name }) => ({ id, name })),
  }));
}
