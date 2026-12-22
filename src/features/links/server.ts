import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { kv, userKey, withUserLock } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { routes, site } from "@/lib/site";
import { ApiError, describeError, parseOrThrow } from "@/server/api";
import { currentLang, currentLocale, tr } from "@/server/i18n";
import type { SessionUser } from "@/server/session";
import {
  MAX_OVERBID_CENTS,
  PROTECTION_CENTS,
  SlotConflictError,
  applyPurchase,
  checkPurchase,
  currentSlot,
  isProtected,
  minBid,
  nextMonthStart,
  normalizeLinkUrl,
  protectionEnd,
  seasonEnd,
  type PurchaseKind,
  type SlotState,
} from "./slot";
import { getPlanAccessById } from "@/features/plans/access";
import { INVESTOR_PROTECTION_CENTS } from "@/features/plans/prices";
import { createCheckout, refundPayment, stripeConfigured, type StripeEvent } from "./stripe";

/**
 * Hueco de pujas "Comparte tus links". Una compra siempre sigue los mismos pasos:
 * empezar (`startPurchase`) → pagar → aplicar (`completePurchase`). Solo cambia quién confirma el pago:
 *  - "stripe" (LINKS_PAYMENTS=on y claves puestas): el webhook. El hueco es global y lo ve todo el mundo.
 *  - "demo" (vista previa): un botón. No se cobra nada, así que cada persona tiene su propio hueco,
 *    que nadie más ve: si no, cualquiera podría publicar gratis para todos.
 *
 * Claves globales:
 *   links:slot              estado del hueco (SlotState)
 *   links:purchase:<id>     compra pendiente de cobro (2 h)
 *   links:done:<id>         compra ya procesada (idempotencia, 30 días)
 *   lock:links:slot         cerrojo global al aplicar una compra
 * Por persona (se borra con su cuenta):
 *   u:<userId>:links-demo   hueco de la vista previa (DemoState, 30 días)
 */

const SLOT_KEY = "links:slot";
const purchaseKey = (id: string) => `links:purchase:${id}`;
const doneKey = (id: string) => `links:done:${id}`;
const LOCK_KEY = "lock:links:slot";
const demoKey = (userId: string) => userKey(userId, "links-demo");
const DEMO_TTL_SECONDS = 30 * 24 * 60 * 60;

export type LinksMode = "stripe" | "demo";

interface PendingPurchase {
  id: string;
  kind: PurchaseKind;
  userId: string;
  amountCents: number;
  title?: string;
  description?: string;
  url?: string;
  createdAt: number;
}

interface DemoState {
  slot: SlotState | null;
  /** Cuánto se ha adelantado el reloj para probar vencimientos y el reinicio. */
  offsetMs: number;
  /** Pujas del rival ficticio que lleva. */
  rivalBids: number;
}

/** Cobrar es una decisión aparte de tener las claves: hace falta encenderlo con LINKS_PAYMENTS=on. */
export function linksMode(): LinksMode {
  return process.env.LINKS_PAYMENTS?.trim() === "on" && stripeConfigured() ? "stripe" : "demo";
}

async function readDemo(userId: string): Promise<DemoState> {
  return (await kv.get<DemoState>(demoKey(userId))) ?? { slot: null, offsetMs: 0, rivalBids: 0 };
}

/** Hueco vigente para esta persona, con la hora que le corresponde. */
async function readSlot(userId: string): Promise<{ slot: SlotState; now: number }> {
  if (linksMode() === "stripe") {
    const now = Date.now();
    return { slot: currentSlot(await kv.get<SlotState>(SLOT_KEY), now), now };
  }
  const demo = await readDemo(userId);
  const now = Date.now() + demo.offsetMs;
  return { slot: currentSlot(demo.slot, now), now };
}

/** Cambia el hueco bajo cerrojo, leyéndolo de nuevo dentro. */
async function updateSlot(userId: string, change: (slot: SlotState, now: number) => SlotState): Promise<void> {
  if (linksMode() === "demo") return updateDemo(userId, (demo, now) => ({ ...demo, slot: change(currentSlot(demo.slot, now), now) }));
  await withSlotLock(async () => {
    const { slot, now } = await readSlot(userId);
    const next = change(slot, now);
    await kv.set(SLOT_KEY, next, { ex: Math.ceil((seasonEnd(next.season) - now) / 1000) + 7 * 24 * 60 * 60 });
  });
}

async function updateDemo(userId: string, change: (demo: DemoState, now: number) => DemoState): Promise<void> {
  await withUserLock(userId, "herramientas", async () => {
    const demo = await readDemo(userId);
    await kv.set(demoKey(userId), change(demo, Date.now() + demo.offsetMs), { ex: DEMO_TTL_SECONDS });
  });
}

interface LinkDraft {
  title: string;
  description: string;
  url: string;
}

/** Estado listo para pintar. Del dueño solo se expone si eres tú (nunca su id). */
export interface SlotView {
  mode: LinksMode;
  /** Fecha simulada, si en la vista previa se ha adelantado el reloj. */
  simulatedNow: number | null;
  holder: (LinkDraft & { mine: boolean }) | null;
  /** Tu link, si te acaban de quitar el hueco. */
  outbid: LinkDraft | null;
  /** Lo que pagó quien lo tiene ahora (0 si está libre). */
  priceCents: number;
  minBidCents: number;
  /** Último instante protegido, o null si no lo está. */
  protectedUntil: number | null;
  protectionCents: number;
  /** Último día que cubriría la protección si la compras ahora; null si no es tuyo o no cabe un mes completo. */
  protectionWouldEnd: number | null;
  /** Último instante de la temporada (31 de diciembre, 23:59 en Madrid). */
  seasonEndsAt: number;
}

/** Con Investor, proteger el link cuesta menos. Solo se mira para quien lo tiene puesto: nadie más puede protegerlo. */
const protectionPrice = async (userId: string) => ((await getPlanAccessById(userId)).plan === "investor" ? INVESTOR_PROTECTION_CENTS : PROTECTION_CENTS);

export async function getSlotView(userId: string): Promise<SlotView> {
  const mode = linksMode();
  const { slot, now } = await readSlot(userId);
  const draft = ({ title, description, url }: LinkDraft): LinkDraft => ({ title, description, url });
  // Los límites son el primer instante en que ya no vale; se enseña el último en que sí, para que la fecha sea la del último día.
  const lastInstant = (limit: number | null) => (limit === null ? null : limit - 1000);
  const mine = slot.holder?.userId === userId;
  return {
    mode,
    simulatedNow: mode === "demo" && now - Date.now() > 60_000 ? now : null,
    holder: slot.holder ? { ...draft(slot.holder), mine } : null,
    outbid: !mine && slot.previous?.userId === userId ? draft(slot.previous) : null,
    priceCents: slot.priceCents,
    minBidCents: minBid(slot),
    protectedUntil: isProtected(slot, now) ? lastInstant(slot.protectedUntil) : null,
    protectionCents: mine ? await protectionPrice(userId) : PROTECTION_CENTS,
    protectionWouldEnd: mine ? lastInstant(protectionEnd(slot, now)) : null,
    seasonEndsAt: seasonEnd(slot.season) - 1000,
  };
}

const takeSchema = z.object({
  kind: z.literal("take"),
  title: z.string().trim().min(3, { error: () => tr("El título es muy corto.", "The title is too short.") }).max(60, { error: () => tr("Máximo 60 caracteres.", "No more than 60 characters.") }),
  description: z.string().trim().max(160, { error: () => tr("Máximo 160 caracteres.", "No more than 160 characters.") }).default(""),
  url: z
    .string()
    .refine((raw) => normalizeLinkUrl(raw) !== null, { error: () => tr("Tiene que ser una dirección https:// completa.", "It has to be a full https:// address.") })
    .transform((raw) => normalizeLinkUrl(raw) ?? raw),
  bidCents: z.number({ error: () => tr("Escribe tu puja.", "Enter your bid.") }).int().positive({ error: () => tr("Escribe tu puja.", "Enter your bid.") }),
});
const purchaseSchema = z.discriminatedUnion("kind", [takeSchema, z.object({ kind: z.literal("protect") })]);

async function withSlotLock<T>(fn: () => Promise<T>): Promise<T> {
  const token = randomUUID();
  for (let attempt = 0; attempt < 10; attempt++) {
    if (await kv.set(LOCK_KEY, token, { nx: true, ex: 10 })) {
      try {
        return await fn();
      } finally {
        await kv.compareAndDelete(LOCK_KEY, token).catch(() => false);
      }
    }
    await new Promise((r) => setTimeout(r, 100 * (attempt + 1)));
  }
  throw new ApiError(409, tr(
    "Hay otra compra en curso. Inténtalo en unos segundos.",
    "Another purchase is in progress. Try again in a few seconds.",
  ));
}

const money = (cents: number) => formatMoney(cents, "EUR", { locale: currentLocale(), trimZeros: true });

/** Siguiente paso tras empezar una compra: ir a la página de pago o, en la vista previa, simularlo. */
export type StartedPurchase = { next: "redirect"; url: string } | { next: "simulate"; purchaseId: string; amountCents: number };

/** Empieza una compra: la valida con el estado actual y la deja pendiente de pago. */
export async function startPurchase(user: SessionUser, input: unknown): Promise<StartedPurchase> {
  const data = parseOrThrow(purchaseSchema, input);
  const { slot, now } = await readSlot(user.id);
  const check = checkPurchase(slot, data.kind, user.id, now, currentLang());
  if (!check.ok) throw new ApiError(409, check.reason ?? tr("Ahora mismo no se puede.", "That isn’t possible right now."));

  const amountCents = data.kind === "protect" ? await protectionPrice(user.id) : check.amountCents;
  const purchase: PendingPurchase = { id: randomUUID(), kind: data.kind, userId: user.id, amountCents, createdAt: Date.now() };
  if (data.kind === "take") {
    const maxCents = check.amountCents + MAX_OVERBID_CENTS;
    if (data.bidCents < check.amountCents) {
      const text = tr(`La puja mínima ahora es ${money(check.amountCents)}.`, `The minimum bid is now ${money(check.amountCents)}.`);
      throw new ApiError(409, text, { bidCents: text });
    }
    if (data.bidCents > maxCents) {
      const text = tr(`La puja máxima ahora es ${money(maxCents)}.`, `The maximum bid is now ${money(maxCents)}.`);
      throw new ApiError(400, text, { bidCents: text });
    }
    Object.assign(purchase, { title: data.title, description: data.description, url: data.url, amountCents: data.bidCents });
  }
  await kv.set(purchaseKey(purchase.id), purchase, { ex: 2 * 60 * 60 });

  if (linksMode() === "demo") return { next: "simulate", purchaseId: purchase.id, amountCents: purchase.amountCents };

  const back = `${site.url}${routes.links}`;
  const session = await createCheckout({
    purchaseId: purchase.id,
    amountCents: purchase.amountCents,
    productName: data.kind === "take" ? tr("Tu link en Velora", "Your link on Velora") : tr("Protección de link (1 mes natural)", "Link protection (1 calendar month)"),
    description: data.kind === "take" ? tr(
      "Tu link en «Links de interés» hasta que alguien puje más o hasta el 31 de diciembre a las 23:59.",
      "Your link in “Useful links” until someone bids more or until 31 December at 23:59.",
    ) : tr(
      "Nadie podrá quitar tu link durante un mes natural completo.",
      "No one can replace your link for a full calendar month.",
    ),
    successUrl: `${back}?pago=ok`,
    cancelUrl: `${back}?pago=cancelado`,
    email: user.email,
  });
  return { next: "redirect", url: session.url };
}

/** Vista previa: hace de webhook de Stripe para una compra propia. No cobra nada. */
export async function simulatePayment(user: SessionUser, purchaseId: unknown): Promise<void> {
  if (linksMode() !== "demo") throw new ApiError(404, tr("No existe.", "Not found."));
  const purchase = typeof purchaseId === "string" ? await kv.get<PendingPurchase>(purchaseKey(purchaseId)) : null;
  if (!purchase || purchase.userId !== user.id) throw new ApiError(404, tr("Esta compra ha caducado. Vuelve a empezar.", "This purchase has expired. Please start again."));
  await completePurchase(purchase, { paidCents: purchase.amountCents, paymentIntent: null });
}

const DONE = 1;
/** Hay que devolver el dinero y aún no consta que se haya hecho. */
const REFUND_PENDING = "refund";
const DONE_TTL_SECONDS = 30 * 24 * 60 * 60;

/** Devuelve un cobro. Si Stripe falla, queda apuntado y el reintento del webhook lo vuelve a intentar. */
async function refund(purchaseId: string, paymentIntent: string): Promise<"refunded"> {
  await kv.set(doneKey(purchaseId), REFUND_PENDING, { ex: DONE_TTL_SECONDS });
  await refundPayment(paymentIntent);
  await kv.set(doneKey(purchaseId), DONE, { ex: DONE_TTL_SECONDS });
  return "refunded";
}

/** Aplica una compra pagada. Si ya no es válida (alguien pujó antes), devuelve el dinero. Idempotente. */
async function completePurchase(purchase: PendingPurchase, payment: { paidCents: number; paymentIntent: string | null }): Promise<"applied" | "refunded" | "duplicate"> {
  if (!(await kv.set(doneKey(purchase.id), DONE, { nx: true, ex: DONE_TTL_SECONDS }))) {
    if (payment.paymentIntent && (await kv.get(doneKey(purchase.id))) === REFUND_PENDING) return refund(purchase.id, payment.paymentIntent);
    return "duplicate";
  }
  try {
    await updateSlot(purchase.userId, (slot, now) => applyPurchase(slot, { ...purchase, amountCents: payment.paidCents }, now, currentLang()));
    return "applied";
  } catch (error) {
    if (!(error instanceof SlotConflictError)) {
      // Fallo técnico: se suelta la marca para que el reintento del webhook vuelva a intentarlo.
      await kv.del(doneKey(purchase.id)).catch(() => 0);
      throw error;
    }
    if (!payment.paymentIntent) throw new ApiError(409, error.message);
    console.warn("[links] compra devuelta:", error.message);
    return refund(purchase.id, payment.paymentIntent);
  }
}

/** Evento de Stripe ya verificado. */
export async function handleStripeEvent(event: StripeEvent): Promise<void> {
  if (event.type !== "checkout.session.completed") return;
  const session = event.data?.object ?? {};
  if (session.payment_status !== "paid") return;
  const purchaseId = typeof session.client_reference_id === "string" ? session.client_reference_id : null;
  if (!purchaseId) return;
  const purchase = await kv.get<PendingPurchase>(purchaseKey(purchaseId));
  const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : null;
  if (!purchase || linksMode() !== "stripe") {
    // La compra caducó (más de 2 h) o se han apagado los cobros: no hay dónde aplicarla, se devuelve el dinero.
    if (paymentIntent && (await kv.get(doneKey(purchaseId))) !== DONE) await refund(purchaseId, paymentIntent);
    return;
  }
  const paidCents = typeof session.amount_total === "number" ? session.amount_total : 0;
  try {
    await completePurchase(purchase, { paidCents, paymentIntent });
  } catch (error) {
    console.error("[links] webhook", describeError(error));
    throw error;
  }
}

/** Retirada manual por moderación (correos en LINKS_ADMIN_EMAILS). No devuelve el dinero. */
export function isLinksAdmin(email: string): boolean {
  const list = (process.env.LINKS_ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export async function removeSlotHolder(user: SessionUser): Promise<void> {
  if (!isLinksAdmin(user.email)) throw new ApiError(403, tr("No tienes permiso para retirar enlaces.", "You don’t have permission to remove links."));
  // Sin titular, el hueco vuelve a costar 1 €. Tampoco se le ofrece recuperarlo.
  await updateSlot(user.id, (slot) => ({ ...slot, holder: null, previous: null, priceCents: 0, protectedUntil: null }));
}

/** Los mandos de la vista previa (rival, reloj) son para probar: fuera de producción o para quien modera. */
export function canSimulate(email: string): boolean {
  return linksMode() === "demo" && (process.env.NODE_ENV !== "production" || isLinksAdmin(email));
}

const RIVAL_ID = "rival-de-prueba";
/** Cuánto sube cada vez el rival por encima del mínimo. */
const RIVAL_EXTRA_CENTS = [0, 200, 400];

export type DemoStep = "rival" | "month" | "restart";

/** Mandos de la vista previa. Devuelve qué ha pasado, para contarlo. */
export async function runDemoStep(user: SessionUser, step: DemoStep): Promise<{ message: string }> {
  if (!canSimulate(user.email)) throw new ApiError(403, tr("No disponible.", "Not available."));
  const lang = currentLang();
  let message = "";
  if (step === "restart") {
    await kv.del(demoKey(user.id));
    return { message: tr("Vista previa reiniciada", "Preview restarted") };
  }
  await updateDemo(user.id, (demo, now) => {
    const slot = currentSlot(demo.slot, now);
    if (step === "month") {
      // Las 10:00 del día 1: evita quedarse justo en el cambio de mes.
      const next = nextMonthStart(now) + 10 * 60 * 60 * 1000;
      const date = new Intl.DateTimeFormat(currentLocale(), { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" }).format(next);
      message = slot.holder && currentSlot(slot, next).holder === null
        ? tr(`Es ${date}: los links de usuarios se han borrado`, `It’s ${date}: users’ links have been cleared`)
        : tr(`Ahora es ${date}`, `It’s now ${date}`);
      return { ...demo, offsetMs: next - Date.now() };
    }
    if (isProtected(slot, now)) {
      message = tr("Otro usuario ha intentado pujar, pero el link está protegido", "Another user tried to bid, but the link is protected");
      return demo;
    }
    const amountCents = minBid(slot) + RIVAL_EXTRA_CENTS[demo.rivalBids % RIVAL_EXTRA_CENTS.length];
    message = tr(`Otro usuario ha pujado ${money(amountCents)}`, `Another user has bid ${money(amountCents)}`);
    const rival = {
      kind: "take" as const,
      userId: RIVAL_ID,
      amountCents,
      title: tr("Canal de otro usuario", "Another user’s channel"),
      description: tr("Link de ejemplo para la vista previa.", "Sample link for the preview."),
      url: "https://example.com/",
    };
    return { ...demo, rivalBids: demo.rivalBids + 1, slot: applyPurchase(slot, rival, now, lang) };
  });
  return { message };
}
