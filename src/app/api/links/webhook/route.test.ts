import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { handlePlanEvent, handleStripeEvent } = vi.hoisted(() => ({ handlePlanEvent: vi.fn(), handleStripeEvent: vi.fn() }));
vi.mock("@/features/plans/server", () => ({ handlePlanEvent }));
vi.mock("@/features/links/server", () => ({ handleStripeEvent }));
const { POST } = await import("./route");

const SECRET = "whsec_prueba";
const body = JSON.stringify({ type: "checkout.session.completed", data: { object: {} } });
function send(raw = body, secret = SECRET) {
  const t = Math.floor(Date.now() / 1000);
  const v1 = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return POST(new Request("http://localhost:3000/api/links/webhook", { method: "POST", body: raw, headers: { "stripe-signature": `t=${t},v1=${v1}` } }));
}

beforeEach(() => {
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", SECRET);
  handlePlanEvent.mockReset().mockResolvedValue(false);
  handleStripeEvent.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("POST /api/links/webhook", () => {
  it("sin la firma de Stripe no se aplica nada", async () => {
    expect((await send(body, "whsec_otro")).status).toBe(400);
    expect(handlePlanEvent).not.toHaveBeenCalled();
  });

  it("lo que es de un plan no llega al hueco de links, que devolvería el dinero", async () => {
    handlePlanEvent.mockResolvedValueOnce(true);
    expect((await send()).status).toBe(200);
    expect(handleStripeEvent).not.toHaveBeenCalled();
    expect((await send()).status).toBe(200);
    expect(handleStripeEvent).toHaveBeenCalledTimes(1);
  });

  it("si algo falla responde 500 para que Stripe lo repita", async () => {
    vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    handlePlanEvent.mockRejectedValueOnce(new Error("base caída"));
    expect((await send()).status).toBe(500);
  });
});
