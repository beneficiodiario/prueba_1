import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { purgeUserData } from "@/server/purge";
import type { SessionUser } from "@/server/session";
import { kv, setupTestDb } from "@/test/db";
import { canSimulate, getSlotView, handleStripeEvent, runDemoStep, simulatePayment, startPurchase } from "./server";

const person = (id: string): SessionUser => ({ id, name: id, email: `${id}@example.test`, image: null, emailVerified: true });
const ana = person("ana");
const bea = person("bea");
const link = (bidCents: number, title = "Mi canal") => ({ kind: "take", title, description: "", url: "https://ejemplo.com/", bidCents });

async function start(user: SessionUser, input: unknown) {
  const started = await startPurchase(user, input);
  if (started.next !== "simulate") throw new Error("Se esperaba la vista previa.");
  return started;
}
const buy = async (user: SessionUser, input: unknown) => simulatePayment(user, (await start(user, input)).purchaseId);

beforeEach(async () => {
  await setupTestDb();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2026, 5, 10, 12) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("vista previa", () => {
  it("nada cambia hasta pagar, y el link solo lo ve quien lo pone", async () => {
    const { purchaseId, amountCents } = await start(ana, link(300));
    expect(amountCents).toBe(300);
    expect((await getSlotView(ana.id)).holder).toBeNull();
    await simulatePayment(ana, purchaseId);
    expect(await getSlotView(ana.id)).toMatchObject({ mode: "demo", holder: { title: "Mi canal", mine: true }, priceCents: 300, minBidCents: 400 });
    expect((await getSlotView(bea.id)).holder).toBeNull();
    expect(await kv.get("links:slot")).toBeNull();
  });

  it("nadie puede dar por pagada la compra de otra persona", async () => {
    const { purchaseId } = await start(ana, link(100));
    await expect(simulatePayment(bea, purchaseId)).rejects.toMatchObject({ status: 404 });
    await expect(simulatePayment(ana, { $ne: null })).rejects.toMatchObject({ status: 404 });
  });

  it("rechaza pujas por debajo del mínimo o desorbitadas, señalando el campo", async () => {
    await buy(ana, link(500));
    await expect(startPurchase(ana, link(500))).rejects.toMatchObject({ status: 409, fieldErrors: { bidCents: expect.stringContaining("6") } });
    await expect(startPurchase(ana, link(1_000_000))).rejects.toMatchObject({ status: 400, fieldErrors: { bidCents: expect.any(String) } });
    await expect(startPurchase(ana, { ...link(0, ""), url: "http://ejemplo.com" })).rejects.toMatchObject({
      status: 400,
      fieldErrors: { title: expect.any(String), url: expect.any(String), bidCents: expect.any(String) },
    });
  });

  it("recorre el proceso: te quitan el link, lo recuperas, lo proteges y el año nuevo lo borra", async () => {
    await buy(ana, link(100));
    await runDemoStep(ana, "rival");
    expect(await getSlotView(ana.id)).toMatchObject({ holder: { mine: false }, outbid: { title: "Mi canal" }, minBidCents: 300 });

    await buy(ana, link(300));
    await buy(ana, { kind: "protect" });
    const view = await getSlotView(ana.id);
    expect(view).toMatchObject({ holder: { mine: true }, outbid: null, protectedUntil: Date.UTC(2026, 6, 31, 21, 59, 59) });
    await runDemoStep(ana, "rival");
    expect((await getSlotView(ana.id)).holder?.mine).toBe(true);

    // 1 de julio, protegido; 1 de agosto, ya no.
    await runDemoStep(ana, "month");
    expect((await getSlotView(ana.id)).protectedUntil).not.toBeNull();
    await runDemoStep(ana, "month");
    expect((await getSlotView(ana.id)).protectedUntil).toBeNull();

    for (let i = 0; i < 5; i++) await runDemoStep(ana, "month");
    expect(await getSlotView(ana.id)).toMatchObject({ holder: null, outbid: null, minBidCents: 100 });
  });

  it("si pujan más mientras pagas, la compra no se aplica", async () => {
    const { purchaseId } = await start(ana, link(100));
    await runDemoStep(ana, "rival");
    await expect(simulatePayment(ana, purchaseId)).rejects.toMatchObject({ status: 409 });
    expect((await getSlotView(ana.id)).holder?.mine).toBe(false);
  });

  it("los mandos de prueba no salen en producción salvo para quien modera, y la baja borra el rastro", async () => {
    await buy(ana, link(100));
    vi.stubEnv("NODE_ENV", "production");
    expect(canSimulate(ana.email)).toBe(false);
    await expect(runDemoStep(ana, "rival")).rejects.toMatchObject({ status: 403 });
    vi.stubEnv("LINKS_ADMIN_EMAILS", "ANA@example.test");
    expect(canSimulate(ana.email)).toBe(true);
    await purgeUserData(ana.id);
    expect(await kv.keys("u:ana:*")).toEqual([]);
  });
});

describe("con Stripe", () => {
  let refunds: number;
  let refundFails: boolean;
  const checkouts: string[] = [];

  beforeEach(() => {
    refunds = 0;
    refundFails = false;
    checkouts.length = 0;
    vi.stubEnv("LINKS_PAYMENTS", "on");
    vi.stubEnv("STRIPE_SECRET_KEY", "clave-de-prueba");
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "firma-de-prueba");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
      if (url.endsWith("/refunds")) {
        if (refundFails) return Response.json({ error: { message: "caído" } }, { status: 500 });
        refunds++;
        return Response.json({ id: "re_1" });
      }
      checkouts.push(new URLSearchParams(init.body).get("client_reference_id") ?? "");
      return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/1" });
    });
  });

  const paid = (purchaseId: string, amount: number) =>
    handleStripeEvent({
      type: "checkout.session.completed",
      data: { object: { payment_status: "paid", client_reference_id: purchaseId, payment_intent: `pi_${purchaseId}`, amount_total: amount } },
    });

  it("el mismo flujo publica para todos y no admite pagos simulados", async () => {
    expect(await startPurchase(ana, link(200))).toEqual({ next: "redirect", url: "https://checkout.stripe.com/c/1" });
    await expect(simulatePayment(ana, checkouts[0])).rejects.toMatchObject({ status: 404 });
    expect((await getSlotView(bea.id)).holder).toBeNull();
    await paid(checkouts[0], 200);
    expect(await getSlotView(bea.id)).toMatchObject({ mode: "stripe", holder: { mine: false }, minBidCents: 300 });
    expect(canSimulate(ana.email)).toBe(false);
  });

  it("con las claves pero sin encender los cobros sigue en vista previa, y un pago rezagado se devuelve", async () => {
    await startPurchase(ana, link(100));
    vi.stubEnv("LINKS_PAYMENTS", "");
    expect((await getSlotView(ana.id)).mode).toBe("demo");
    await paid(checkouts[0], 100);
    expect(refunds).toBe(1);
    expect((await getSlotView(ana.id)).holder).toBeNull();
  });

  it("a quien paga tarde se le devuelve una sola vez, aunque la devolución falle al principio", async () => {
    await startPurchase(ana, link(100));
    await startPurchase(bea, link(100));
    await paid(checkouts[0], 100);
    refundFails = true;
    await expect(paid(checkouts[1], 100)).rejects.toThrow();
    refundFails = false;
    await paid(checkouts[1], 100);
    await paid(checkouts[1], 100);
    expect(refunds).toBe(1);
    expect((await getSlotView(ana.id)).holder?.mine).toBe(true);
  });
});
