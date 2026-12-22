import "server-only";
import { previewUserIds, authUsers } from "@/features/plans/access";
import { planEndingMail } from "@/features/plans/mail";
import { findExpiringPlans, markPlanReminded, paidInvestorIds, type ExpiringPlan } from "@/features/plans/server";
import { pushEnabled } from "@/features/notifications/config";
import { forEachUser } from "@/features/notifications/for-each-user";
import { notifyUser } from "@/features/notifications/send";
import { todayISO, type ISODate } from "@/lib/dates";
import { describeError } from "@/server/api";
import { sendMail } from "@/server/mailer";
import { getUserSettings } from "@/server/settings";
import { alertsMessage, driftMessage, model721Message, planEndingMessage } from "./messages";
import { model721NoticesDue } from "./model721";
import { checkAlerts, getModel721View, getRebalanceView } from "./server";
import { readInvestorSettings, updateInvestorSettings } from "./settings";

/**
 * Revisión de cada mañana de los planes: quién está a punto de quedarse sin Investor y, para quien lo
 * tiene, alertas de precio, reparto y plazo del modelo 721. Va antes que los avisos generales y con poco
 * tiempo: son pocas personas y nada de esto puede dejar sin tiempo a los demás.
 */
const BUDGET_MS = 40_000;

async function remindEnding({ userId, until, lang }: ExpiringPlan): Promise<void> {
  const account = await (await authUsers()).findUserById(userId);
  if (!account) return;
  await sendMail(planEndingMail(account.email, until, lang));
  // Después de enviarlo: si el correo falla, mañana se vuelve a intentar.
  await markPlanReminded(userId, until);
  await notifyUser(userId, "investor", (l) => planEndingMessage(until, l));
}

/** Avisa al salirse del margen y no vuelve a hacerlo hasta que haya vuelto dentro. */
async function reviewDrift(userId: string): Promise<void> {
  const settings = await readInvestorSettings(userId);
  if (!settings.targets) return;
  const { baseCurrency } = await getUserSettings(userId);
  const { result, stale } = await getRebalanceView(userId, baseCurrency, settings);
  // Con precios sin confirmar podría ser una falsa alarma: mañana se vuelve a mirar.
  if (!result || stale || result.drifted === settings.driftNotified) return;
  await updateInvestorSettings(userId, { driftNotified: result.drifted });
  if (result.drifted) await notifyUser(userId, "investor", driftMessage);
}

async function reviewModel721(userId: string, today: ISODate): Promise<void> {
  const due = model721NoticesDue(today);
  if (due === 0) return;
  const settings = await readInvestorSettings(userId);
  if (settings.foreignAssetIds.length === 0 && settings.lastDeclared721Cents === null) return;
  const year = Number(today.slice(0, 4)) - 1;
  const sent = settings.notified721?.year === year ? settings.notified721.count : 0;
  if (sent >= due) return;
  const view = await getModel721View(userId, settings, today);
  if (view.status !== "file" && view.status !== "gone") return;
  await updateInvestorSettings(userId, { notified721: { year, count: due } });
  await notifyUser(userId, "investor", (lang) => model721Message(view.year, view.deadline, lang));
}

async function reviewInvestor(userId: string, today: ISODate): Promise<void> {
  const reached = await checkAlerts(userId);
  if (reached.length > 0) await notifyUser(userId, "investor", (lang) => alertsMessage(reached, lang));
  await reviewDrift(userId);
  await reviewModel721(userId, today);
}

export interface PlansReport {
  investors: number;
  ending: number;
  pending: number;
}

export async function runPlanTasks(today: ISODate = todayISO()): Promise<PlansReport> {
  const ending = await findExpiringPlans(today);
  for (const plan of ending) {
    await remindEnding(plan).catch((error: unknown) => console.error("[planes] no ha salido el aviso de fin de plan:", describeError(error)));
  }
  // Sin claves no sale ningún aviso: darlos por enviados haría que no llegaran nunca.
  if (!pushEnabled()) return { investors: 0, ending: ending.length, pending: 0 };
  const investors = [...new Set([...(await previewUserIds()), ...(await paidInvestorIds(today))])];
  const { pending } = await forEachUser(investors, BUDGET_MS, (userId) => reviewInvestor(userId, today));
  return { investors: investors.length, ending: ending.length, pending };
}
