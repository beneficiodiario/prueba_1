import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { kv } from "@/lib/db";
import { routes, site } from "@/lib/site";
import { ApiError, describeError, parseOrThrow } from "@/server/api";
import { currentLang, tr } from "@/server/i18n";
import type { SessionUser } from "@/server/session";
import {
  PROTECTION_CENTS,
  SlotConflictError,
  applyPurchase,
  checkPurchase,
  currentSlot,
  isProtected,
  normalizeLinkUrl,
  protectionEnd,
  seasonEnd,
  takePrice,
  type PurchaseKind,
  type SlotState,
} from "./slot";
import { createCheckout, refundPayment, stripeConfigured } from "./stripe";

/**
 * Hueco de pago "Añade tu link". Claves globales:
 *   links:slot              estado del hueco (SlotState)
 *   links:purchase:<id>     compra pendiente de cobro (2 h)
 *   links:done:<id>         compra ya procesada (idempotencia del webhook, 30 días)
 *   lock:links:slot         cerrojo global al aplicar una compra
 */

const SLOT_KEY = "links:slot";
const purchaseKey = (id: string) => `links:purchase:${id}`;
const doneKey = (id: string) => `links:done:${id}`;
const LOCK_KEY = "lock:links:slot";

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

/** Modo de cobro: Stripe real, simulado (solo fuera de producción) o no disponible. */
export function paymentMode(): "stripe" | "demo" | "off" {
  if (stripeConfigured()) return "stripe";
  return process.env.NODE_ENV === "production" ? "off" : "demo";
}

export async function readSlot(now = Date.now()): Promise<SlotState> {
  return currentSlot(await kv.get<SlotState>(SLOT_KEY), now);
}

/** Estado listo para pintar. Del dueño solo se expone si eres tú (nunca su id). */
export interface SlotView {
  season: number;
  seasonEndsAt: number;
  holder: { title: string; description: string; url: string; since: number; mine: boolean } | null;
  takePriceCents: number;
  protectedUntil: number | null;
  protectionCents: number;
  protectionWouldEnd: number | null;
  takeovers: number;
  paymentMode: "stripe" | "demo" | "off";
}

export async function getSlotView(userId: string, now = Date.now()): Promise<SlotView> {
  const slot = await readSlot(now);
  const mine = slot.holder?.userId === userId;
  return {
    season: slot.season,
    // Último instante de la temporada (31 de diciembre, 23:59:59 en Madrid) para que la fecha que se pinta sea el 31.
    seasonEndsAt: seasonEnd(slot.season) - 1000,
    holder: slot.holder ? { title: slot.holder.title, description: slot.holder.description, url: slot.holder.url, since: slot.holder.since, mine } : null,
    takePriceCents: takePrice(slot),
    protectedUntil: isProtected(slot, now) ? slot.protectedUntil : null,
    protectionCents: PROTECTION_CENTS,
    protectionWouldEnd: mine ? protectionEnd(slot, now) : null,
    takeovers: slot.takeovers,
    paymentMode: paymentMode(),
  };
}

const takeSchema = z.object({
  kind: z.literal("take"),
  title: z.string().trim().min(3, { error: () => tr("El título es muy corto.", "The title is too short.") }).max(60, { error: () => tr("Máximo 60 caracteres.", "No more than 60 characters.") }),
  description: z.string().trim().max(160, { error: () => tr("Máximo 160 caracteres.", "No more than 160 characters.") }).default(""),
  url: z.string().trim().max(300),
  expectedCents: z.number().int().positive(),
});
const protectSchema = z.object({ kind: z.literal("protect"), expectedCents: z.number().int().positive() });
const purchaseSchema = z.discriminatedUnion("kind", [takeSchema, protectSchema]);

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

/**
 * Empieza una compra. Con Stripe devuelve la URL de pago; en modo demo la aplica al momento.
 * `expectedCents` es el precio que vio la persona: si ha cambiado, se le avisa en vez de cobrarle otro.
 */
export async function startPurchase(user: SessionUser, input: unknown): Promise<{ checkoutUrl: string | null }> {
  const data = parseOrThrow(purchaseSchema, input);
  const mode = paymentMode();
  if (mode === "off") throw new ApiError(503, tr("Los pagos aún no están activados.", "Payments aren’t enabled yet."));

  const slot = await readSlot();
  const check = checkPurchase(slot, data.kind, user.id, Date.now(), currentLang());
  if (!check.ok) throw new ApiError(409, check.reason ?? tr("Ahora mismo no se puede.", "That isn’t possible right now."));
  if (check.amountCents !== data.expectedCents) throw new ApiError(409, tr("El precio acaba de cambiar: alguien ha pujado. Revisa el nuevo precio.", "The price has just changed: someone else paid. Check the new price."));

  const purchase: PendingPurchase = { id: randomUUID(), kind: data.kind, userId: user.id, amountCents: check.amountCents, createdAt: Date.now() };
  if (data.kind === "take") {
    const url = normalizeLinkUrl(data.url);
    if (!url) throw new ApiError(400, tr("Revisa el enlace.", "Check the link."), { url: tr("Tiene que ser una dirección https:// completa.", "It has to be a full https:// address.") });
    Object.assign(purchase, { title: data.title, description: data.description, url });
  }

  if (mode === "demo") {
    await completePurchase(purchase, { paidCents: purchase.amountCents, paymentIntent: null });
    return { checkoutUrl: null };
  }

  await kv.set(purchaseKey(purchase.id), purchase, { ex: 2 * 60 * 60 });
  const back = `${site.url}${routes.links}`;
  const session = await createCheckout({
    purchaseId: purchase.id,
    amountCents: purchase.amountCents,
    productName: data.kind === "take" ? tr("Link destacado en Velora", "Featured link on Velora") : tr("Protección de link (30 días)", "Link protection (30 days)"),
    description: data.kind === "take" ? tr(
      "Tu link en «Links de interés» hasta que alguien pague más o hasta el 31 de diciembre.",
      "Your link in “Useful links” until someone pays more or until 31 December.",
    ) : tr(
      "Nadie podrá quitar tu link durante 30 días (como mucho hasta el 31 de diciembre).",
      "No one can replace your link for 30 days (31 December at the latest).",
    ),
    successUrl: `${back}?pago=ok`,
    cancelUrl: `${back}?pago=cancelado`,
    email: user.email,
  });
  return { checkoutUrl: session.url };
}

/** Aplica una compra cobrada. Si ya no es válida (alguien pujó antes), devuelve el dinero. Idempotente. */
async function completePurchase(purchase: PendingPurchase, payment: { paidCents: number; paymentIntent: string | null }): Promise<"applied" | "refunded" | "duplicate"> {
  if (!(await kv.set(doneKey(purchase.id), 1, { nx: true, ex: 30 * 24 * 60 * 60 }))) return "duplicate";
  try {
    await withSlotLock(async () => {
      const next = applyPurchase(await readSlot(), { ...purchase, amountCents: payment.paidCents }, Date.now(), currentLang());
      await kv.set(SLOT_KEY, next, { ex: Math.ceil((seasonEnd(next.season) - Date.now()) / 1000) + 7 * 24 * 60 * 60 });
    });
    return "applied";
  } catch (error) {
    if (!(error instanceof SlotConflictError)) {
      // Fallo técnico: se suelta la marca para que el reintento del webhook vuelva a intentarlo.
      await kv.del(doneKey(purchase.id)).catch(() => 0);
      throw error;
    }
    if (payment.paymentIntent) await refundPayment(payment.paymentIntent);
    else throw new ApiError(409, error.message);
    console.warn("[links] compra devuelta:", error.message);
    return "refunded";
  }
}

/** Evento de Stripe ya verificado. */
export async function handleStripeEvent(event: { type?: string; data?: { object?: Record<string, unknown> } }): Promise<void> {
  if (event.type !== "checkout.session.completed") return;
  const session = event.data?.object ?? {};
  if (session.payment_status !== "paid") return;
  const purchaseId = typeof session.client_reference_id === "string" ? session.client_reference_id : null;
  if (!purchaseId) return;
  const purchase = await kv.get<PendingPurchase>(purchaseKey(purchaseId));
  const paymentIntent = typeof session.payment_intent === "string" ? session.payment_intent : null;
  if (!purchase) {
    // La compra caducó (más de 2 h): no hay con qué aplicarla, se devuelve el dinero.
    if (paymentIntent && !(await kv.get(doneKey(purchaseId)))) await refundPayment(paymentIntent);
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
  await withSlotLock(async () => {
    const slot = await readSlot();
    // Sin titular, el hueco vuelve a costar 1 €.
    await kv.set(SLOT_KEY, { ...slot, holder: null, protectedUntil: null });
  });
}
