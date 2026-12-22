import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createCheckout, refundPayment, type StripeEvent } from "@/features/links/stripe";
import { kv, withUserLock } from "@/lib/db";
import type { PlanPayment, PlanRecord } from "@/lib/db/schema";
import { daysBetween, todayISO } from "@/lib/dates";
import type { Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { ApiError, describeError, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import { sendMail } from "@/server/mailer";
import type { SessionUser } from "@/server/session";
import { accessFrom, authUsers, getPlanAccess, plansOnSale, readPlanRecord, writePlanRecord } from "./access";
import { planBoughtMail, taxReportBoughtMail } from "./mail";
import { INVESTOR_YEAR_CENTS, TAX_REPORT_CENTS } from "./prices";
import { RENEWAL_NOTICE_DAYS, paidUntil } from "./rules";
import { PLAN_USERS_KEY, paymentKey, refundedKey } from "./traces";

/**
 * Compra de Investor (12 meses, un solo pago) y de los informes de la renta. No hay suscripción: al
 * acabar no se cobra nada, se avisa y se vuelve a pagar si se quiere.
 *
 * Todo lo necesario para aplicar un pago viaja en los metadatos del Checkout, que solo escribe este
 * servidor y vuelven firmados en el webhook: no hay compras pendientes que guardar ni que caduquen.
 *
 * Claves: `u:<userId>:plan` (pagos), `plans:users` (quién ha pagado alguna vez, para la revisión
 * diaria), `plans:payment:<cobro>` (cobro → persona, para reconocer una devolución) y
 * `plans:refunded:<cobro>` (cobro devuelto).
 */

/** Una devolución puede llegar meses después: se recuerda algo más que lo que dura el plan. */
const PAYMENT_TTL_SECONDS = 500 * 24 * 60 * 60;

/** Marca en los metadatos que distingue estas compras de las del hueco de links. */
const PLAN_KINDS = ["investor", "taxReport"] as const;

/** Primer ejercicio del que se puede pedir el informe. */
export const FIRST_TAX_YEAR = 2015;

const purchaseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("investor") }),
  z.object({
    kind: z.literal("taxReport"),
    year: z
      .number()
      .int()
      .min(FIRST_TAX_YEAR)
      .refine((year) => year <= Number(todayISO().slice(0, 4)), { error: () => tr("Ese ejercicio aún no ha empezado.", "That tax year hasn’t started yet.") }),
  }),
]);

/** ¿Se puede pagar ya otro año? Solo cerca del final: así nadie paga dos veces por despiste. */
export function canRenew(until: string | null, today = todayISO()): boolean {
  return until === null || daysBetween(today, until) <= RENEWAL_NOTICE_DAYS;
}

/** Abre la página de pago de Stripe. Devuelve su dirección. */
export async function startPlanPurchase(user: SessionUser, input: unknown): Promise<{ url: string }> {
  const data = parseOrThrow(purchaseSchema, input);
  if (!plansOnSale()) throw new ApiError(404, tr("Los planes de pago aún no están a la venta.", "Paid plans aren’t on sale yet."));
  const access = await getPlanAccess(user);

  let product: { amountCents: number; name: string; description: string; back: string };
  if (data.kind === "investor") {
    if (!canRenew(access.until)) throw new ApiError(409, tr("Ya tienes Investor. Podrás renovarlo cuando se acerque el final.", "You already have Investor. You’ll be able to renew it near the end."));
    product = {
      amountCents: INVESTOR_YEAR_CENTS,
      name: tr("Velora Investor, 12 meses", "Velora Investor, 12 months"),
      description: tr("Pago único. No se renueva solo.", "One-off payment. It doesn’t renew itself."),
      back: routes.plan,
    };
  } else {
    if (access.plan !== "investor") throw new ApiError(403, tr("El informe de la renta es del plan Investor.", "The tax report is part of Investor."));
    if (access.taxYears.includes(data.year)) throw new ApiError(409, tr(`Ya tienes el informe de ${data.year}.`, `You already have the ${data.year} report.`));
    product = {
      amountCents: TAX_REPORT_CENTS,
      name: tr(`Informe de la renta ${data.year}`, `Tax report ${data.year}`),
      description: tr("Ganancias y pérdidas de tus ventas de ese año, por FIFO.", "Gains and losses on that year’s sales, using FIFO."),
      back: `${routes.investor}?ver=impuestos&ejercicio=${data.year}`,
    };
  }

  const back = `${site.url}${product.back}${product.back.includes("?") ? "&" : "?"}`;
  const session = await createCheckout({
    purchaseId: randomUUID(),
    amountCents: product.amountCents,
    productName: product.name,
    description: product.description,
    successUrl: `${back}pago=ok`,
    cancelUrl: `${back}pago=cancelado`,
    email: user.email,
    metadata: { kind: data.kind, userId: user.id, lang: currentLang(), ...(data.kind === "taxReport" ? { year: String(data.year) } : {}) },
  });
  return { url: session.url };
}

/** Si `change` devuelve lo mismo que recibe, no escribe nada. */
const updateRecord = (userId: string, change: (record: PlanRecord) => PlanRecord | Promise<PlanRecord>) =>
  withUserLock(userId, "herramientas", async () => {
    const record = await readPlanRecord(userId);
    const next = await change(record);
    if (next !== record) await writePlanRecord(userId, next);
  });

const isRefunded = (paymentIntent: string) => kv.exists(refundedKey(paymentIntent));
const markRefunded = (paymentIntent: string) => kv.set(refundedKey(paymentIntent), 1, { ex: PAYMENT_TTL_SECONDS });

/** Devuelve un cobro que no da derecho a nada. Repetirlo es inofensivo. */
async function giveBack(paymentIntent: string | null): Promise<void> {
  if (!paymentIntent || (await isRefunded(paymentIntent))) return;
  await refundPayment(paymentIntent);
  await markRefunded(paymentIntent);
}

const metadataSchema = z.object({
  kind: z.enum(PLAN_KINDS),
  userId: z.string().min(1),
  purchaseId: z.string().min(1),
  year: z.coerce.number().int().optional(),
  lang: z.enum(["es", "en"]).catch("es"),
});
type PurchaseMetadata = z.infer<typeof metadataSchema>;

/**
 * Apunta un pago. Devuelve lo que queda guardado; «repeated» si ese ejercicio ya estaba pagado (dos
 * pestañas de pago abiertas a la vez), o null si no hay nada que hacer: Stripe puede mandar el mismo
 * evento varias veces, y también después de la devolución.
 */
async function applyPayment({ kind, userId, year, lang }: PurchaseMetadata, payment: PlanPayment): Promise<PlanRecord | "repeated" | null> {
  const { paymentIntent } = payment;
  let result: PlanRecord | "repeated" | null = null;
  // Antes de mirar si está devuelto: una devolución que llegue justo ahora encuentra a quién quitárselo.
  if (paymentIntent) await kv.set(paymentKey(paymentIntent), userId, { ex: PAYMENT_TTL_SECONDS });
  await kv.sadd(PLAN_USERS_KEY, userId);
  await updateRecord(userId, async (record) => {
    if ([...record.payments, ...record.taxReports].some((p) => p.id === payment.id)) return record;
    if (paymentIntent && (await isRefunded(paymentIntent))) {
      await kv.del(paymentKey(paymentIntent));
      return record;
    }
    if (kind === "investor") return (result = { ...record, lang, payments: [...record.payments, payment] });
    if (year === undefined) return record;
    if (record.taxReports.some((r) => r.year === year)) {
      result = "repeated";
      return record;
    }
    return (result = { ...record, lang, taxReports: [...record.taxReports, { ...payment, year }] });
  });
  return result;
}

/** Quita lo que daba un pago devuelto. Devuelve false si no era de un plan. */
async function removePayment(paymentIntent: string): Promise<boolean> {
  await markRefunded(paymentIntent);
  const userId = await kv.get<string>(paymentKey(paymentIntent));
  if (!userId) return false;
  const others = <P extends PlanPayment>(list: P[]) => list.filter((p) => p.paymentIntent !== paymentIntent);
  await updateRecord(userId, (record) => {
    const next = { ...record, payments: others(record.payments), taxReports: others(record.taxReports) };
    return next.payments.length + next.taxReports.length < record.payments.length + record.taxReports.length ? next : record;
  });
  await kv.del(paymentKey(paymentIntent));
  return true;
}

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);

/**
 * Evento de Stripe ya verificado. Devuelve true si era de un plan (y entonces nadie más lo mira).
 * El pago se aplica aunque entretanto se hayan apagado las ventas: quien pagó recibe lo que compró.
 */
export async function handlePlanEvent(event: StripeEvent): Promise<boolean> {
  const object = event.data?.object ?? {};
  if (event.type === "charge.refunded") {
    const paymentIntent = text(object.payment_intent);
    // `refunded` solo es true si se ha devuelto todo; una devolución parcial no quita el plan.
    return object.refunded === true && paymentIntent !== null ? removePayment(paymentIntent) : false;
  }
  if (event.type === "charge.dispute.closed") {
    // Disputa perdida: el banco ha devuelto el dinero a quien compró. Si se gana, no cambia nada.
    const paymentIntent = text(object.payment_intent);
    return object.status === "lost" && paymentIntent !== null ? removePayment(paymentIntent) : false;
  }
  if (event.type !== "checkout.session.completed" && event.type !== "checkout.session.async_payment_succeeded") return false;
  const parsed = metadataSchema.safeParse(object.metadata);
  if (!parsed.success) return false;
  // Con algunos métodos de pago el dinero llega después: entonces avisa `async_payment_succeeded`.
  if (object.payment_status !== "paid") return true;

  const paymentIntent = text(object.payment_intent);
  const account = await (await authUsers()).findUserById(parsed.data.userId);
  if (!account) {
    // Borró su cuenta mientras pagaba: no hay a quién darle el plan.
    await giveBack(paymentIntent);
    return true;
  }
  const payment = {
    id: parsed.data.purchaseId,
    paymentIntent,
    amountCents: typeof object.amount_total === "number" ? object.amount_total : 0,
    paidAt: Date.now(),
  };
  const record = await applyPayment(parsed.data, payment);
  if (record === "repeated") await giveBack(paymentIntent);
  else if (record) {
    // Lo comprado ya está guardado: si el correo falla, Stripe no tiene que repetir nada.
    const { lang, year } = parsed.data;
    const mail = parsed.data.kind === "investor"
      ? planBoughtMail(account.email, payment.amountCents, paidUntil(record.payments) ?? todayISO(), lang)
      : taxReportBoughtMail(account.email, payment.amountCents, year ?? 0, lang);
    await sendMail(mail).catch((error: unknown) => console.error("[planes] no ha salido el correo de confirmación:", describeError(error)));
  }
  return true;
}

export interface ExpiringPlan {
  userId: string;
  until: string;
  lang: Lang;
}

/**
 * Personas a las que se les acaba el plan en los próximos días y no se les ha avisado. De paso olvida
 * a quien ya no tiene nada guardado (borró la cuenta).
 */
export async function findExpiringPlans(today = todayISO()): Promise<ExpiringPlan[]> {
  const out: ExpiringPlan[] = [];
  for (const userId of await kv.smembers(PLAN_USERS_KEY)) {
    const record = await readPlanRecord(userId);
    if (record.payments.length === 0 && record.taxReports.length === 0) {
      await kv.srem(PLAN_USERS_KEY, userId);
      continue;
    }
    const { source, until } = accessFrom(record, false, today);
    if (source === "paid" && until !== null && canRenew(until, today) && record.remindedFor !== until) out.push({ userId, until, lang: record.lang ?? "es" });
  }
  return out;
}

export const markPlanReminded = (userId: string, until: string) => updateRecord(userId, (record) => ({ ...record, remindedFor: until }));

/** Quien puede usar Investor hoy por haberlo pagado. */
export async function paidInvestorIds(today = todayISO()): Promise<string[]> {
  const ids = await kv.smembers(PLAN_USERS_KEY);
  const records = await Promise.all(ids.map(readPlanRecord));
  return ids.filter((_, i) => accessFrom(records[i], false, today).plan === "investor");
}
