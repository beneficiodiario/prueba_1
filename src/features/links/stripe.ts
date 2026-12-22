import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Lo mínimo de Stripe por su API REST (sin SDK): crear un Checkout, devolver un pago y
 * verificar la firma de los webhooks. Lo usan el hueco de links y los planes. Claves en STRIPE_SECRET_KEY y STRIPE_WEBHOOK_SECRET.
 * Nunca pasan por el navegador ni se registran.
 */

const API = "https://api.stripe.com/v1";

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY?.trim() && process.env.STRIPE_WEBHOOK_SECRET?.trim());
}

async function stripePost<T>(path: string, params: Record<string, string>, idempotencyKey?: string): Promise<T> {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new Error("Stripe no está configurado.");
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: new URLSearchParams(params).toString(),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => null)) as (T & { error?: { message?: string } }) | null;
  if (!res.ok || !json) throw new Error(`Stripe respondió ${res.status}${json?.error?.message ? `: ${json.error.message}` : ""}`);
  return json;
}

export async function createCheckout(opts: {
  purchaseId: string;
  amountCents: number;
  productName: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  email: string;
  /** Datos que vuelven en el webhook. `purchaseId` va siempre. */
  metadata?: Record<string, string>;
}): Promise<{ id: string; url: string }> {
  return stripePost<{ id: string; url: string }>(
    "/checkout/sessions",
    {
      mode: "payment",
      success_url: opts.successUrl,
      cancel_url: opts.cancelUrl,
      customer_email: opts.email,
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "eur",
      "line_items[0][price_data][unit_amount]": String(opts.amountCents),
      "line_items[0][price_data][product_data][name]": opts.productName,
      "line_items[0][price_data][product_data][description]": opts.description,
      ...Object.fromEntries(Object.entries({ ...opts.metadata, purchaseId: opts.purchaseId }).map(([k, v]) => [`metadata[${k}]`, v])),
      client_reference_id: opts.purchaseId,
      // El precio puede cambiar si otra persona puja: el enlace de pago caduca pronto (mínimo de Stripe: 30 min).
      expires_at: String(Math.floor(Date.now() / 1000) + 30 * 60),
    },
    `checkout:${opts.purchaseId}`,
  );
}

/** Evento de un webhook, con lo que miramos de él. */
export interface StripeEvent {
  type?: string;
  data?: { object?: Record<string, unknown> };
}

export async function refundPayment(paymentIntentId: string): Promise<void> {
  await stripePost("/refunds", { payment_intent: paymentIntentId }, `refund:${paymentIntentId}`);
}

/** Verifica la cabecera Stripe-Signature (HMAC-SHA256 de "t.cuerpo") con 5 minutos de margen. */
export function verifyWebhook(rawBody: string, header: string | null, now = Date.now()): boolean {
  const secret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  if (!secret || !header) return false;
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = parts.find(([k]) => k === "t")?.[1];
  const signatures = parts.filter(([k]) => k === "v1").map(([, v]) => v);
  if (!t || signatures.length === 0 || Math.abs(now / 1000 - Number(t)) > 300) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${t}.${rawBody}`).digest("hex"));
  return signatures.some((sig) => {
    const given = Buffer.from(sig);
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
