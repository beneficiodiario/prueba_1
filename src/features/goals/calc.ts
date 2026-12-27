import type { MoneyAccount, MoneyTransfer, SavingsGoal, Transaction } from "@/lib/db/schema";
import { buildLedger, computeBalances } from "@/features/accounts/calc";
import { addDays, dateInTimeZone, daysBetween, type ISODate } from "@/lib/dates";

/** Cálculos puros de los objetivos de ahorro (sin servidor: se usan en páginas, formularios y tests). */

const DAYS_PER_MONTH = 365.25 / 12;
/** El ritmo real se mide con lo ocurrido en este tiempo, para que un cambio de costumbres se note. */
export const PACE_WINDOW_DAYS = 180;
/** Con menos historia, un ritmo mensual sería una invención. */
export const PACE_MIN_DAYS = 30;
/** Más allá, una fecha no dice nada. */
const MAX_FORECAST_DAYS = Math.round(50 * 365.25);

const sum = (list: readonly number[]): number => list.reduce((total, n) => total + n, 0);

/** Lo apartado a mano: aportaciones menos retiradas. */
export function contributedCents(goal: Pick<SavingsGoal, "contributions">): number {
  return sum(goal.contributions.map((c) => c.amountCents));
}

/** Porcentaje entero, redondeado hacia abajo: 99,9 % no es haber llegado. */
export function percentOf(savedCents: number, targetCents: number): number {
  return targetCents > 0 ? Math.max(0, Math.floor((savedCents * 100) / targetCents)) : 0;
}

// ───────────────────────── Reparto de una cuenta ─────────────────────────

type Turn = Pick<SavingsGoal, "id" | "deadline" | "targetCents" | "createdAt">;

/** Orden en el que se llenan los objetivos de una cuenta: antes la fecha más próxima; sin fecha, al final. */
export function byTurn(a: Turn, b: Turn): number {
  if (a.deadline !== b.deadline) return a.deadline === null ? 1 : b.deadline === null ? -1 : a.deadline.localeCompare(b.deadline);
  return a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}

export interface AccountShare {
  goalId: string;
  /** Parte del saldo que le toca. */
  savedCents: number;
  /** Lo que piden entre todos los que van antes. */
  aheadCents: number;
}

/**
 * Reparte el saldo de una cuenta entre sus objetivos: llena el primero, lo que sobra pasa al siguiente y
 * así. Cada céntimo cuenta en un solo objetivo. En negativo no hay nada que repartir.
 */
export function shareBalance(balanceCents: number, goals: readonly Turn[]): AccountShare[] {
  let left = Math.max(0, balanceCents);
  let aheadCents = 0;
  return [...goals].sort(byTurn).map((goal) => {
    const share = { goalId: goal.id, savedCents: Math.min(left, goal.targetCents), aheadCents };
    left -= share.savedCents;
    aheadCents += goal.targetCents;
    return share;
  });
}

// ───────────────────────── Ritmo y fechas ─────────────────────────

/** Entrada o salida de dinero en un día. */
export interface MoneyStep {
  date: ISODate;
  cents: number;
}

export type Pace =
  /** Poca historia: no se puede calcular. */
  | { known: false }
  | { known: true; changeCents: number; days: number; monthlyCents: number };

const perMonth = (cents: number, days: number): number => (cents / days) * DAYS_PER_MONTH;

/**
 * Lo que ha crecido el dinero desde el primer apunte (o en los últimos `PACE_WINDOW_DAYS` días). El
 * primer día solo es el punto de partida: lo que ya se tenía al empezar no es ritmo.
 */
export function measurePace(steps: readonly MoneyStep[], today: ISODate): Pace {
  const past = steps.filter((s) => s.date <= today);
  const dates = [...new Set(past.map((s) => s.date))].sort();
  if (dates.length < 2) return { known: false };
  const windowStart = addDays(today, -PACE_WINDOW_DAYS);
  const from = dates[0] > windowStart ? dates[0] : windowStart;
  const days = daysBetween(from, today);
  if (days < PACE_MIN_DAYS) return { known: false };
  const changeCents = sum(past.filter((s) => s.date > from).map((s) => s.cents));
  return { known: true, changeCents, days, monthlyCents: Math.round(perMonth(changeCents, days)) };
}

export type Forecast =
  | { kind: "reached" }
  /** Aún no hay datos para calcularlo. */
  | { kind: "unknown" }
  /** El dinero no crece: a este paso no se llega. */
  | { kind: "stalled"; monthlyCents: number; days: number }
  /** Se llegaría, pero dentro de más de 50 años. */
  | { kind: "far"; monthlyCents: number; days: number }
  /** `lateDays`: cuánto se pasa de la fecha límite (0 = a tiempo); null si no tiene. */
  | { kind: "date"; date: ISODate; monthlyCents: number; days: number; lateDays: number | null };

export function forecast(gapCents: number, pace: Pace, deadline: ISODate | null, today: ISODate): Forecast {
  if (gapCents <= 0) return { kind: "reached" };
  if (!pace.known) return { kind: "unknown" };
  const { changeCents, days, monthlyCents } = pace;
  if (changeCents <= 0) return { kind: "stalled", monthlyCents, days };
  const daysLeft = Math.ceil((gapCents * days) / changeCents);
  if (daysLeft > MAX_FORECAST_DAYS) return { kind: "far", monthlyCents, days };
  const date = addDays(today, daysLeft);
  return { kind: "date", date, monthlyCents, days, lateDays: deadline === null ? null : Math.max(0, daysBetween(deadline, date)) };
}

export type DeadlinePlan =
  | { kind: "none" }
  /** Hay que juntar `monthlyCents` cada mes para llegar. */
  | { kind: "monthly"; monthlyCents: number }
  /** Queda menos de un mes: hace falta todo ya. */
  | { kind: "soon"; daysLeft: number }
  | { kind: "past"; daysLate: number };

/** Ritmo necesario para juntar `gapCents` antes de la fecha límite. */
export function planDeadline(gapCents: number, deadline: ISODate | null, today: ISODate): DeadlinePlan {
  if (deadline === null) return { kind: "none" };
  const daysLeft = daysBetween(today, deadline);
  if (daysLeft < 0) return { kind: "past", daysLate: -daysLeft };
  if (daysLeft < DAYS_PER_MONTH) return { kind: "soon", daysLeft };
  // Hacia arriba: redondeando hacia abajo faltarían céntimos el último día.
  return { kind: "monthly", monthlyCents: Math.ceil(perMonth(Math.max(0, gapCents), daysLeft)) };
}

// ───────────────────────── Vista de cada objetivo ─────────────────────────

export interface GoalProgress {
  savedCents: number;
  missingCents: number;
  /** Lo que se ha pasado del importe (solo con aportaciones a mano: el saldo sobrante pasa al siguiente). */
  overCents: number;
  /** Entero, hacia abajo. Puede pasar de 100. */
  percent: number;
  reached: boolean;
  plan: DeadlinePlan;
  forecast: Forecast;
}

/** Cuenta vinculada, con lo que hace falta para explicar el reparto. */
export interface GoalAccount {
  id: string;
  name: string;
  kind: MoneyAccount["kind"];
  color: string;
  balanceCents: number;
  /** Lo que aún falta a los objetivos que van antes en el reparto. */
  aheadMissingCents: number;
}

export type GoalSource = { kind: "manual" } | { kind: "account"; account: GoalAccount } | { kind: "missing-account" };

export interface GoalView extends Pick<SavingsGoal, "id" | "name" | "icon" | "color" | "targetCents" | "currency" | "deadline" | "createdAt"> {
  source: GoalSource;
  /** null = su cuenta ya no existe: no se sabe cuánto hay. */
  progress: GoalProgress | null;
  /** Se ha conseguido y aún no se ha celebrado. */
  celebrate: boolean;
  archivedAt: number | null;
}

interface ProgressInput {
  savedCents: number;
  targetCents: number;
  /** Lo que tiene que crecer el dinero para completarlo. */
  gapCents: number;
  steps: readonly MoneyStep[];
  deadline: ISODate | null;
}

function progressOf({ savedCents, targetCents, gapCents, steps, deadline }: ProgressInput, today: ISODate): GoalProgress {
  const reached = savedCents >= targetCents;
  return {
    savedCents,
    missingCents: Math.max(0, targetCents - savedCents),
    overCents: Math.max(0, savedCents - targetCents),
    percent: percentOf(savedCents, targetCents),
    reached,
    plan: planDeadline(gapCents, deadline, today),
    forecast: reached ? { kind: "reached" } : forecast(gapCents, measurePace(steps, today), deadline, today),
  };
}

type AccountRow = Pick<MoneyAccount, "id" | "name" | "kind" | "color" | "openingCents" | "createdAt">;

export interface MoneyData {
  accounts: readonly AccountRow[];
  transactions: readonly Transaction[];
  transfers: readonly MoneyTransfer[];
}

/** Historia de una cuenta: el saldo inicial, el día del primer apunte o de su alta, y cada apunte. */
function accountSteps(account: AccountRow, { transactions, transfers }: MoneyData): MoneyStep[] {
  const entries = buildLedger(account, transactions, transfers).map(({ date, deltaCents }) => ({ date, cents: deltaCents }));
  const opened = entries.reduce((first, e) => (e.date < first ? e.date : first), dateInTimeZone(new Date(account.createdAt)));
  return [{ date: opened, cents: account.openingCents }, ...entries];
}

/** Todos los objetivos con su avance. Los archivados no reservan dinero: enseñan lo que tenían. */
export function buildGoalViews(goals: readonly SavingsGoal[], money: MoneyData, today: ISODate): GoalView[] {
  const balances = computeBalances(money.accounts, money.transactions, money.transfers, today);
  const linked = new Map<string, SavingsGoal[]>();
  for (const goal of goals) {
    if (goal.accountId && !goal.archived) linked.set(goal.accountId, [...(linked.get(goal.accountId) ?? []), goal]);
  }

  const fromAccounts = new Map<string, Pick<GoalView, "source" | "progress">>();
  for (const account of money.accounts) {
    const sharing = linked.get(account.id);
    if (!sharing) continue;
    const balanceCents = balances.get(account.id)?.balanceCents ?? account.openingCents;
    const steps = accountSteps(account, money);
    const byId = new Map(sharing.map((goal) => [goal.id, goal]));
    for (const share of shareBalance(balanceCents, sharing)) {
      const goal = byId.get(share.goalId);
      if (!goal) continue;
      // Para completarlo, la cuenta también tiene que cubrir a los de delante y salir de los números rojos.
      const gapCents = share.aheadCents + goal.targetCents - balanceCents;
      fromAccounts.set(goal.id, {
        source: {
          kind: "account",
          account: {
            id: account.id,
            name: account.name,
            kind: account.kind,
            color: account.color,
            balanceCents,
            aheadMissingCents: Math.max(0, share.aheadCents - Math.max(0, balanceCents)),
          },
        },
        progress: progressOf({ savedCents: share.savedCents, targetCents: goal.targetCents, gapCents, steps, deadline: goal.deadline }, today),
      });
    }
  }

  const live = (goal: SavingsGoal): Pick<GoalView, "source" | "progress"> => {
    if (goal.accountId && !goal.archived) return fromAccounts.get(goal.id) ?? { source: { kind: "missing-account" }, progress: null };
    const savedCents = goal.archived?.savedCents ?? contributedCents(goal);
    const steps = goal.contributions.map((c) => ({ date: c.date, cents: c.amountCents }));
    return {
      source: { kind: "manual" },
      progress: progressOf({ savedCents, targetCents: goal.targetCents, gapCents: goal.targetCents - savedCents, steps, deadline: goal.deadline }, today),
    };
  };

  return goals.map((goal) => {
    const { source, progress } = live(goal);
    return {
      id: goal.id,
      name: goal.name,
      icon: goal.icon,
      color: goal.color,
      targetCents: goal.targetCents,
      currency: goal.currency,
      deadline: goal.deadline,
      createdAt: goal.createdAt,
      source,
      progress,
      celebrate: !goal.archived && goal.celebratedAt === null && progress?.reached === true,
      archivedAt: goal.archived?.at ?? null,
    };
  });
}

/** Lo que más urge primero: con fecha, sin fecha, con la fecha pasada, sin cuenta y ya conseguidos. */
function urgency({ progress }: GoalView): number {
  if (!progress) return 3;
  if (progress.reached) return 4;
  if (progress.plan.kind === "past") return 2;
  return progress.plan.kind === "none" ? 1 : 0;
}

/** El objetivo más cercano, el primero: la fecha más próxima y, si no hay, el que menos le falta en proporción. */
export function byNearest(a: GoalView, b: GoalView): number {
  const rank = urgency(a) - urgency(b);
  if (rank !== 0) return rank;
  if (urgency(a) === 0 && a.deadline !== b.deadline) return (a.deadline ?? "").localeCompare(b.deadline ?? "");
  return (b.progress?.percent ?? 0) - (a.progress?.percent ?? 0) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);
}
