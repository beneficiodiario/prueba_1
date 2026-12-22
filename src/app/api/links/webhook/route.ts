import { NextResponse } from "next/server";
import { handleStripeEvent } from "@/features/links/server";
import { verifyWebhook, type StripeEvent } from "@/features/links/stripe";
import { handlePlanEvent } from "@/features/plans/server";
import { describeError } from "@/server/api";

/**
 * Webhook de Stripe: planes y hueco "Añade tu link". Stripe llama sin cookies ni Origin:
 * la autenticidad la da la firma. Responde 500 si falla algo para que Stripe reintente.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 256 * 1024) return NextResponse.json({ error: "demasiado grande" }, { status: 413 });
  if (!verifyWebhook(raw, request.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "firma no válida" }, { status: 400 });
  }
  try {
    const event = JSON.parse(raw) as StripeEvent;
    // El hueco de links devuelve el dinero de lo que no reconoce: los planes se miran antes.
    if (!(await handlePlanEvent(event))) await handleStripeEvent(event);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[stripe:webhook]", describeError(error));
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
}
