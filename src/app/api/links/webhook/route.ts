import { NextResponse } from "next/server";
import { handleStripeEvent } from "@/features/links/server";
import { verifyWebhook } from "@/features/links/stripe";
import { describeError } from "@/server/api";

/**
 * Webhook de Stripe para el hueco "Añade tu link". Stripe llama sin cookies ni Origin:
 * la autenticidad la da la firma. Responde 500 si falla algo para que Stripe reintente.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > 256 * 1024) return NextResponse.json({ error: "demasiado grande" }, { status: 413 });
  if (!verifyWebhook(raw, request.headers.get("stripe-signature"))) {
    return NextResponse.json({ error: "firma no válida" }, { status: 400 });
  }
  try {
    await handleStripeEvent(JSON.parse(raw) as Parameters<typeof handleStripeEvent>[0]);
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("[links:webhook]", describeError(error));
    return NextResponse.json({ error: "error" }, { status: 500 });
  }
}
