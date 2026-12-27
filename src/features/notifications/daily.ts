import "server-only";
import { PUSH_STATE_KEY, kv, tables, userKey } from "@/lib/db";
import type { DailyState, PushDevice, PushState, RecurringExpense, Transaction } from "@/lib/db/schema";
import { personalGoalOn } from "@/features/daily/pick";
import { readDailyState } from "@/features/daily/server/service";
import { isChargedOn, isIncome, overdueCharges } from "@/features/recurring/calc";
import { shiftMonth } from "@/features/transactions/period";
import { getBudgetsWithProgress, type BudgetWithProgress } from "@/features/transactions/queries";
import { categoryName } from "@/lib/categories";
import { APP_TIME_ZONE, addDays, dateInTimeZone, daysBetween, monthKey, todayISO, type ISODate } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { DAILY_ENABLED } from "@/lib/site";
import { getUserSettings } from "@/server/settings";
import { loadTransactions } from "@/server/transactions";
import { usersWithDevices } from "./devices";
import { forEachUser } from "./for-each-user";
import { budgetsMessage, chargesMessage, closeDayMessage, confirmMessage, reminderMessage, summaryMessage, type PushMessage } from "./messages";
import { sendToDevices, type SendTotals } from "./send";

/**
 * Revisión diaria: cargos de mañana, recurrentes por confirmar, presupuestos, resumen del mes, día de ayer por cerrar y recordatorio.
 *
 * Vercel puede saltarse una ejecución o repetirla. Por eso cada persona guarda el último día revisado
 * (repetir no duplica avisos) y los cargos y el resumen miran también los días que se perdieron. Lo
 * enviado se anota ANTES de enviarlo: si algo falla a mitad se pierde un aviso, no llega dos veces.
 */

const NEAR_LIMIT = 0.85;
const REMINDER_EVERY_DAYS = 7;
const MAX_REMINDERS = 2;
/** Avisos seguidos sin que entre a cerrar el día: después, silencio hasta que vuelva. */
const MAX_UNANSWERED_DAYS = 3;
/** Días perdidos que mira hacia atrás lo que hay por confirmar. */
const CONFIRM_LOOK_BACK = 3;
/** El resumen sale el día 1; si ese día falla la tarea, hasta el 3. */
const SUMMARY_LAST_DAY = 3;

type MessageFor = (lang: Lang) => PushMessage;

/** Segundos hasta la medianoche: «mañana se cobra» deja de ser verdad al día siguiente. */
export function secondsLeftToday(now = new Date()): number {
  const [h, m, s] = new Intl.DateTimeFormat("en-GB", { timeZone: APP_TIME_ZONE, timeStyle: "medium", hourCycle: "h23" }).format(now).split(":").map(Number);
  return 24 * 60 * 60 - (h * 60 * 60 + m * 60 + s);
}

/** Cargos de mañana. Los ingresos no: el aviso es para que haya saldo. */
export function dueCharges(rows: RecurringExpense[], today: ISODate, lastDay: ISODate | undefined): { name: string; date: ISODate }[] {
  const tomorrow = addDays(today, 1);
  // Si ayer no hubo revisión, nadie avisó de los de hoy.
  const missedToday = lastDay !== undefined && lastDay < addDays(today, -1);
  const expenses = rows.filter((r) => !isIncome(r));
  return (missedToday ? [today, tomorrow] : [tomorrow]).flatMap((date) => expenses.filter((r) => isChargedOn(r, date)).map((r) => ({ name: r.name, date })));
}

/** Los que piden confirmación y les ha tocado desde la última revisión: cada vez se avisa una sola vez. */
export function dueConfirmations(rows: RecurringExpense[], today: ISODate, lastDay: ISODate | undefined): string[] {
  const earliest = addDays(today, -CONFIRM_LOOK_BACK);
  const since = lastDay === undefined ? today : lastDay < earliest ? earliest : addDays(lastDay, 1);
  // Los de antes de poder elegirlo siguen como estaban: solo avisan la víspera.
  return rows.filter((r) => r.mode === "ask" && overdueCharges(r, today).some((c) => c.date >= since)).map((r) => r.name);
}

/** Categorías que han subido de nivel desde el último aviso, y los niveles que quedan anotados. */
export function budgetAlerts(progress: BudgetWithProgress[], month: string, previous: PushState["budgets"]) {
  const levels: Record<string, 1 | 2> = previous?.month === month ? { ...previous.levels } : {};
  const over: BudgetWithProgress[] = [];
  const near: BudgetWithProgress[] = [];
  for (const b of progress) {
    const level = b.ratio > 1 ? 2 : b.ratio >= NEAR_LIMIT ? 1 : 0;
    // Con un cambio de divisa sin confirmar podría ser una falsa alarma: mañana se vuelve a mirar.
    if (level === 0 || b.approximate || level <= (levels[b.budget.categoryId] ?? 0)) continue;
    levels[b.budget.categoryId] = level;
    (level === 2 ? over : near).push(b);
  }
  return { over, near, state: { month, levels } };
}

/**
 * Recordatorio que toca hoy, contando desde lo último que apuntó la persona (o desde que activó los avisos).
 * La cuenta solo vuelve a empezar al apuntar algo: ni borrar un movimiento ni cambiar de dispositivo la reinician.
 */
export function dueReminder(transactions: readonly Transaction[], devices: PushDevice[], today: ISODate, previous: PushState["reminders"]): PushState["reminders"] | null {
  const lastEntry = dateInTimeZone(new Date(transactions.reduce((last, tx) => (tx.createdBy ? last : Math.max(last, tx.createdAt)), 0)));
  const enabledOn = dateInTimeZone(new Date(Math.min(...devices.map((d) => d.createdAt))));
  const since = lastEntry > enabledOn ? lastEntry : enabledOn;
  const count = previous && lastEntry <= previous.since ? previous.count : 0;
  if (count >= MAX_REMINDERS || daysBetween(since, today) < REMINDER_EVERY_DAYS * (count + 1)) return null;
  if (previous && daysBetween(previous.sentOn, today) < REMINDER_EVERY_DAYS) return null;
  return { since, count: count + 1, sentOn: today };
}

/** Metas que le esperan hoy a quien aún no ha cerrado el día de ayer, o null si no toca avisar. */
export function pendingGoals(daily: DailyState | null, today: ISODate): 1 | 2 | null {
  if (!daily || daily.lastDay >= today || daysBetween(daily.lastDay, today) > MAX_UNANSWERED_DAYS) return null;
  return personalGoalOn(daily.personal, today) ? 2 : 1;
}

async function reviewUser(userId: string, today: ISODate): Promise<SendTotals> {
  const stateKey = userKey(userId, PUSH_STATE_KEY);
  const [devices, settings, stored] = await Promise.all([tables.pushDevices.all(userId), getUserSettings(userId), kv.get<PushState>(stateKey)]);
  if (devices.length === 0 || stored?.lastDay === today) return { sent: 0, failed: 0 };
  const month = monthKey(today);
  const lastMonth = shiftMonth(month, -1);
  const summaryDue = Number(today.slice(8)) <= SUMMARY_LAST_DAY && stored?.summaryMonth !== lastMonth;

  const [recurring, budgets, customCategories, transactions, daily] = await Promise.all([
    tables.recurring.all(userId),
    tables.budgets.all(userId),
    tables.categories.all(userId),
    loadTransactions(userId),
    DAILY_ENABLED ? readDailyState(userId) : null,
  ]);

  const next: PushState = { ...stored, lastDay: today };
  const messages: MessageFor[] = [];

  const charges = dueCharges(recurring, today, stored?.lastDay);
  if (charges.length > 0) messages.push((lang) => ({ ...chargesMessage(charges, today, lang), ttl: secondsLeftToday() }));

  const toConfirm = dueConfirmations(recurring, today, stored?.lastDay);
  if (toConfirm.length > 0) messages.push((lang) => confirmMessage(toConfirm, lang));

  if (budgets.length > 0) {
    const progress = await getBudgetsWithProgress(userId, month, settings.baseCurrency, { transactions, customCategories, budgets, fxCache: new Map() });
    const { over, near, state } = budgetAlerts(progress, month, stored?.budgets);
    const names = (list: BudgetWithProgress[], lang: Lang) => list.map((b) => categoryName(b.category, lang));
    if (over.length + near.length > 0) messages.push((lang) => budgetsMessage(names(over, lang), names(near, lang), lang));
    next.budgets = state;
  }

  if (summaryDue) {
    const movements = transactions.filter((tx) => monthKey(tx.date) === lastMonth).length;
    if (movements > 0) messages.push((lang) => summaryMessage(lastMonth, movements, lang));
    next.summaryMonth = lastMonth;
  }

  const goals = pendingGoals(daily, today);
  if (goals) messages.push((lang) => ({ ...closeDayMessage(goals, lang), ttl: secondsLeftToday() }));

  const reminder = dueReminder(transactions, devices, today, stored?.reminders);
  // Quien está en la cuenta de otra persona apunta allí: aquí no se vería, y el recordatorio sobraría.
  if (reminder && (await tables.sharedWithMe.count(userId)) === 0) {
    messages.push((lang) => reminderMessage(reminder.since, lang));
    next.reminders = reminder;
  }

  await kv.set(stateKey, next);
  // A la vez: de uno en uno, con un servicio lento, una sola cuenta podría pasarse del tiempo de la tarea.
  const results = await Promise.all(messages.map((messageFor) => sendToDevices(userId, devices, messageFor)));
  return { sent: results.reduce((n, r) => n + r.sent, 0), failed: results.reduce((n, r) => n + r.failed, 0) };
}

export interface DailyReport {
  users: number;
  sent: number;
  failed: number;
  /** Cuentas que se quedaron sin revisar, por tiempo o por un error. */
  pending: number;
}

/** Revisa todas las cuentas con dispositivos. */
export async function runDailyNotifications(today: ISODate = todayISO(), budgetMs = 240_000): Promise<DailyReport> {
  const users = await usersWithDevices();
  const totals = { sent: 0, failed: 0 };
  const { pending } = await forEachUser(users, budgetMs, async (userId) => {
    const { sent, failed } = await reviewUser(userId, today);
    totals.sent += sent;
    totals.failed += failed;
  });
  return { users: users.length, ...totals, pending };
}
