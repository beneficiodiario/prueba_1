import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CHART_COLORS } from "@/components/charts/palette";
import { saveAccount } from "@/features/accounts/service";
import { createInvite } from "@/features/accounts/sharing";
import { getSlotView, startPurchase } from "@/features/links/server";
import { addManualAsset } from "@/features/investments/service";
import { runPlanTasks } from "@/features/investor/daily";
import { saveTargets } from "@/features/investor/server";
import { buildExportJson } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import type { SessionUser } from "@/server/session";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { getPlanAccessById, plansOnSale, readPlanRecord } from "./access";
import { assertCanAddAsset, assertCanAddWallet, assertCsvAllowed, receiptPhotoLimit } from "./limits";
import { canRenew, findExpiringPlans, handlePlanEvent, startPlanPurchase } from "./server";
import { PLAN_USERS_KEY } from "./traces";

const { sendMail } = vi.hoisted(() => ({ sendMail: vi.fn() }));
vi.mock("@/server/mailer", async (original) => ({ ...(await original<object>()), sendMail }));

const EMAIL = "ana@example.test";
let ana: SessionUser;
/** Peticiones que habrían ido a Stripe. */
let stripe: { url: string; body: URLSearchParams }[];

const sell = () => {
  vi.stubEnv("PLANS_PAYMENTS", "on");
  vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_x");
  vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_x");
};
const paid = (over: { id?: string; intent?: string; kind?: string; year?: string; userId?: string; status?: string } = {}) => ({
  type: "checkout.session.completed",
  data: {
    object: {
      payment_status: over.status ?? "paid",
      payment_intent: over.intent ?? "pi_1",
      amount_total: 499,
      metadata: { kind: over.kind ?? "investor", purchaseId: over.id ?? "c1", userId: over.userId ?? ana.id, lang: "es", ...(over.year ? { year: over.year } : {}) },
    },
  },
});
const refunded = (intent: string, full = true) => ({ type: "charge.refunded", data: { object: { payment_intent: intent, refunded: full } } });

beforeEach(async () => {
  await setupTestDb();
  vi.useFakeTimers({ toFake: ["Date"], now: Date.UTC(2027, 0, 15, 12) });
  sendMail.mockReset().mockResolvedValue({ delivered: true });
  const id = await createTestUser({ name: "Ana", email: EMAIL });
  ana = { id, name: "Ana", email: EMAIL, image: null, emailVerified: true };
  stripe = [];
  vi.stubGlobal("fetch", async (url: string, init: { body: URLSearchParams }) => {
    stripe.push({ url, body: new URLSearchParams(init.body) });
    return Response.json({ id: "cs_1", url: "https://checkout.stripe.com/c/1" });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("quién tiene Investor", () => {
  it("por defecto nadie, y no hay límites ni venta", async () => {
    expect(plansOnSale()).toBe(false);
    expect(await getPlanAccessById(ana.id)).toMatchObject({ plan: "free", source: "free" });
    await expect(startPlanPurchase(ana, { kind: "investor" })).rejects.toMatchObject({ status: 404 });
    await expect(assertCsvAllowed(ana.id)).resolves.toBeUndefined();
    // Sin las claves de Stripe, el interruptor solo no vende ni limita.
    vi.stubEnv("PLANS_PAYMENTS", "on");
    expect(plansOnSale()).toBe(false);
  });

  it("los correos de prueba, solo si están verificados", async () => {
    vi.stubEnv("PLANS_PREVIEW_EMAILS", ` otra@example.test, ${EMAIL.toUpperCase()} `);
    expect(await getPlanAccessById(ana.id)).toMatchObject({ plan: "investor", source: "preview", until: null });
    const other = await createTestUser({ email: "leo@example.test" });
    expect((await getPlanAccessById(other)).plan).toBe("free");
  });
});

describe("cobro", () => {
  it("un pago da 12 meses, una sola vez, y manda la confirmación", async () => {
    sell();
    expect(await startPlanPurchase(ana, { kind: "investor" })).toEqual({ url: "https://checkout.stripe.com/c/1" });
    expect(Object.fromEntries(stripe[0].body)).toMatchObject({ "metadata[kind]": "investor", "metadata[userId]": ana.id, "line_items[0][price_data][unit_amount]": "499", mode: "payment" });
    expect(await handlePlanEvent(paid())).toBe(true);
    expect(await handlePlanEvent(paid())).toBe(true);
    expect(await getPlanAccessById(ana.id)).toMatchObject({ plan: "investor", source: "paid", until: "2028-01-14" });
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0]).toMatchObject({ to: EMAIL, text: expect.stringContaining("14 de enero de 2028") });
    await expect(startPlanPurchase(ana, { kind: "investor" })).rejects.toMatchObject({ status: 409 });
  });

  it("no da nada si el dinero no ha llegado, y sí cuando llega", async () => {
    expect(await handlePlanEvent(paid({ status: "unpaid" }))).toBe(true);
    expect((await getPlanAccessById(ana.id)).plan).toBe("free");
    expect(await handlePlanEvent({ ...paid(), type: "checkout.session.async_payment_succeeded" })).toBe(true);
    expect((await getPlanAccessById(ana.id)).plan).toBe("investor");
  });

  it("aunque falle el correo, el plan queda dado", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    sendMail.mockRejectedValueOnce(new Error("caído"));
    expect(await handlePlanEvent(paid())).toBe(true);
    expect((await getPlanAccessById(ana.id)).plan).toBe("investor");
  });

  it("una devolución completa lo quita; una parcial o de otra compra, no", async () => {
    await handlePlanEvent(paid());
    expect(await handlePlanEvent(refunded("pi_1", false))).toBe(false);
    expect(await handlePlanEvent(refunded("pi_de_otra_cosa"))).toBe(false);
    expect((await getPlanAccessById(ana.id)).plan).toBe("investor");
    expect(await handlePlanEvent(refunded("pi_1"))).toBe(true);
    expect(await getPlanAccessById(ana.id)).toMatchObject({ plan: "free", until: null });
  });

  it("un aviso de pago que llega después de la devolución no vuelve a dar el plan", async () => {
    await handlePlanEvent(paid());
    await handlePlanEvent(refunded("pi_1"));
    expect(await handlePlanEvent(paid())).toBe(true);
    expect((await getPlanAccessById(ana.id)).plan).toBe("free");
    // Desordenados: la devolución llega cuando aún no se conocía el cobro.
    expect(await handlePlanEvent(refunded("pi_2"))).toBe(false);
    expect(await handlePlanEvent(paid({ id: "c2", intent: "pi_2" }))).toBe(true);
    expect((await getPlanAccessById(ana.id)).plan).toBe("free");
    expect(sendMail).toHaveBeenCalledTimes(1);
  });

  it("una disputa perdida lo quita; una abierta o ganada, no", async () => {
    const dispute = (type: string, status: string) => ({ type, data: { object: { payment_intent: "pi_1", status } } });
    await handlePlanEvent(paid());
    await handlePlanEvent(dispute("charge.dispute.created", "needs_response"));
    await handlePlanEvent(dispute("charge.dispute.closed", "won"));
    expect((await getPlanAccessById(ana.id)).plan).toBe("investor");
    expect(await handlePlanEvent(dispute("charge.dispute.closed", "lost"))).toBe(true);
    expect((await getPlanAccessById(ana.id)).plan).toBe("free");
  });

  it("si paga dos veces el informe del mismo ejercicio, devuelve el segundo una sola vez", async () => {
    sell();
    await handlePlanEvent(paid());
    await handlePlanEvent(paid({ id: "c2", intent: "pi_2", kind: "taxReport", year: "2026" }));
    stripe = [];
    const again = paid({ id: "c3", intent: "pi_3", kind: "taxReport", year: "2026" });
    await handlePlanEvent(again);
    await handlePlanEvent(again);
    expect(stripe).toHaveLength(1);
    expect(stripe[0].body.get("payment_intent")).toBe("pi_3");
    expect((await readPlanRecord(ana.id)).taxReports).toMatchObject([{ id: "c2" }]);
  });

  it("deja las compras de links a quien le tocan", async () => {
    const event = paid();
    expect(await handlePlanEvent({ ...event, data: { object: { ...event.data.object, metadata: { purchaseId: "x" } } } })).toBe(false);
  });

  it("si la cuenta ya no existe, devuelve el dinero", async () => {
    sell();
    expect(await handlePlanEvent(paid({ userId: "nadie" }))).toBe(true);
    expect(stripe).toMatchObject([{ url: expect.stringContaining("/refunds") }]);
    expect(await kv.smembers(PLAN_USERS_KEY)).toEqual([]);
  });

  it("el informe de la renta es de Investor y se compra por ejercicio", async () => {
    sell();
    await expect(startPlanPurchase(ana, { kind: "taxReport", year: 2026 })).rejects.toMatchObject({ status: 403 });
    await handlePlanEvent(paid());
    await expect(startPlanPurchase(ana, { kind: "taxReport", year: 2028 })).rejects.toMatchObject({ status: 400 });
    await startPlanPurchase(ana, { kind: "taxReport", year: 2026 });
    expect(stripe.at(-1)?.body.get("metadata[year]")).toBe("2026");
    await handlePlanEvent(paid({ id: "c2", intent: "pi_2", kind: "taxReport", year: "2026" }));
    expect(await getPlanAccessById(ana.id)).toMatchObject({ until: "2028-01-14", taxYears: [2026] });
    await expect(startPlanPurchase(ana, { kind: "taxReport", year: 2026 })).rejects.toMatchObject({ status: 409 });
  });

  it("borrar la cuenta borra lo pagado", async () => {
    await handlePlanEvent(paid());
    await purgeUserData(ana.id);
    expect((await readPlanRecord(ana.id)).payments).toEqual([]);
    expect(await findExpiringPlans()).toEqual([]);
    expect(await kv.smembers(PLAN_USERS_KEY)).toEqual([]);
    expect(await kv.get("plans:payment:pi_1")).toBeNull();
  });

  it("borrar la cuenta después de una devolución tampoco deja rastro suyo", async () => {
    await handlePlanEvent(paid());
    await handlePlanEvent(refunded("pi_1"));
    await purgeUserData(ana.id);
    await handlePlanEvent(refunded("pi_1"));
    expect(await kv.keys(`u:${ana.id}:*`)).toEqual([]);
    expect(await kv.keys("plans:*")).toEqual(["plans:refunded:pi_1"]);
  });

  it("la copia de los datos lleva lo comprado, las alertas y los ajustes de Investor", async () => {
    await handlePlanEvent(paid());
    await handlePlanEvent(paid({ id: "c2", intent: "pi_2", kind: "taxReport", year: "2026" }));
    await saveTargets(ana.id, { targets: { crypto: 40, etf: 60 }, bandPoints: 5 });
    const now = Date.now();
    await tables.priceAlerts.put(ana.id, {
      id: "a1", userId: ana.id, provider: "yahoo", providerId: "AAPL", kind: "stock", symbol: "AAPL", name: "Apple", logoUrl: null,
      direction: "above", price: 200, currency: "USD", triggeredAt: null, triggeredPrice: null, createdAt: now, updatedAt: now,
    });
    const json = buildExportJson(await collectUserData(ana.id), { generatedAt: new Date(), baseUrl: "http://localhost:3000", appName: "Velora" });
    expect(json.purchases).toMatchObject({ plan: [{ id: "c1", amountCents: 499, paidAt: "2027-01-15T12:00:00.000Z" }], taxReports: [{ id: "c2", year: 2026 }] });
    expect(json.investor).toMatchObject({ settings: { targets: { crypto: 40, etf: 60 } }, alerts: [{ symbol: "AAPL", price: 200, triggeredAt: null }] });
    expect(json.investor.alerts[0]).not.toHaveProperty("userId");
  });
});

describe("fin del plan", () => {
  it("avisa una vez, 15 días antes, y entonces deja renovar sin perder días", async () => {
    await handlePlanEvent(paid());
    sendMail.mockClear();
    expect(canRenew("2028-01-14", "2027-12-29")).toBe(false);
    await runPlanTasks("2027-12-29");
    expect(sendMail).not.toHaveBeenCalled();
    await runPlanTasks("2027-12-30");
    await runPlanTasks("2027-12-31");
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(sendMail.mock.calls[0][0].subject).toContain("14 de enero de 2028");
    vi.setSystemTime(Date.UTC(2027, 11, 31, 12));
    await handlePlanEvent(paid({ id: "c2", intent: "pi_2" }));
    expect((await getPlanAccessById(ana.id)).until).toBe("2029-01-14");
  });

  it("si el correo falla, lo intenta al día siguiente", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await handlePlanEvent(paid());
    sendMail.mockReset().mockRejectedValueOnce(new Error("caído")).mockResolvedValue({ delivered: true });
    await runPlanTasks("2028-01-01");
    await runPlanTasks("2028-01-02");
    await runPlanTasks("2028-01-03");
    expect(sendMail).toHaveBeenCalledTimes(2);
  });

  it("al acabar, vuelve a gratis", async () => {
    await handlePlanEvent(paid());
    vi.setSystemTime(Date.UTC(2028, 0, 15, 12));
    expect(await getPlanAccessById(ana.id)).toMatchObject({ plan: "free", until: null });
  });
});

describe("límites, con los planes a la venta", () => {
  const account = (name: string) => ({ name, kind: "bank" as const, currency: "EUR", color: CHART_COLORS[0] });
  const addAccounts = async (count: number) => {
    const ids: string[] = [];
    for (let i = 0; i < count; i++) ids.push((await saveAccount(ana.id, null, account(`Cuenta ${i}`))).id);
    return ids;
  };

  it("sin vender no limitan; al vender, gratis tiene 10 cuentas y conserva las que ya tenía", async () => {
    await addAccounts(11);
    sell();
    await expect(saveAccount(ana.id, null, account("Otra"))).rejects.toMatchObject({ status: 403, message: expect.stringContaining("Con Investor puedes tener 15") });
    expect(await tables.accounts.count(ana.id)).toBe(11);
    await handlePlanEvent(paid());
    await expect(saveAccount(ana.id, null, account("Otra"))).resolves.toBeTruthy();
  });

  it("compartir es de Investor: dos cuentas, con los enlaces que se quiera en cada una", async () => {
    const [a, b, c] = await addAccounts(3);
    sell();
    await expect(createInvite(ana.id, "Ana", a)).rejects.toMatchObject({ status: 403 });
    await handlePlanEvent(paid());
    for (const id of [a, b, a]) await createInvite(ana.id, "Ana", id);
    await expect(createInvite(ana.id, "Ana", c)).rejects.toMatchObject({ status: 403 });
  });

  it("wallets e inversiones cuentan juntas, y una dirección en varias redes es una", async () => {
    const wallet = (id: string, address: string) => ({ id, userId: ana.id, address, chain: "eth", label: null }) as never;
    await tables.wallets.putMany(ana.id, [wallet("w1", "0xa"), wallet("w2", "0xa"), wallet("w3", "0xb")]);
    await tables.assets.putMany(ana.id, Array.from({ length: 7 }, (_, i) => ({ id: `a${i}`, userId: ana.id, kind: "stock" }) as never));
    sell();
    await expect(assertCanAddAsset(ana.id, "stock")).resolves.toBeUndefined();
    await tables.assets.put(ana.id, { id: "a9", userId: ana.id, kind: "etf" } as never);
    await expect(assertCanAddAsset(ana.id, "stock")).rejects.toMatchObject({ status: 403 });
    await expect(assertCanAddWallet(ana.id, "0xc")).rejects.toMatchObject({ status: 403 });
    await expect(assertCanAddWallet(ana.id, "0xb")).resolves.toBeUndefined();
  });

  it("añadir varias a la vez no se salta el tope", async () => {
    await tables.assets.putMany(ana.id, Array.from({ length: 9 }, (_, i) => ({ id: `a${i}`, userId: ana.id, kind: "stock" }) as never));
    sell();
    const piso = (i: number) => addManualAsset(ana.id, { name: `Piso ${i}`, investedCents: 100, currentValueCents: 100, currency: "EUR", date: "2027-01-10" });
    const results = await Promise.allSettled([1, 2, 3, 4].map(piso));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await tables.assets.count(ana.id)).toBe(10);
  });

  it("fotos de tickets por mes, y CSV solo en Investor", async () => {
    const receipt = (id: string, createdAt: number) => ({ id, userId: ana.id, createdAt }) as never;
    await tables.receipts.putMany(ana.id, [
      ...Array.from({ length: 35 }, (_, i) => receipt(`r${i}`, Date.now())),
      ...Array.from({ length: 35 }, (_, i) => receipt(`viejo${i}`, Date.UTC(2026, 11, 20))),
    ]);
    expect(await receiptPhotoLimit(ana.id, "nuevo")).toBeNull();
    sell();
    expect(await receiptPhotoLimit(ana.id, "nuevo")).toContain("35");
    expect(await receiptPhotoLimit(ana.id, "r0")).toBeNull();
    await expect(assertCsvAllowed(ana.id)).rejects.toMatchObject({ status: 403 });
    await handlePlanEvent(paid());
    expect(await receiptPhotoLimit(ana.id, "nuevo")).toBeNull();
    await expect(assertCsvAllowed(ana.id)).resolves.toBeUndefined();
  });
});

describe("proteger el link", () => {
  it("cuesta menos con Investor", async () => {
    const { simulatePayment } = await import("@/features/links/server");
    vi.setSystemTime(Date.UTC(2027, 5, 10, 12));
    const start = async (input: unknown) => {
      const started = await startPurchase(ana, input);
      if (started.next !== "simulate") throw new Error("Se esperaba la vista previa.");
      return started;
    };
    await simulatePayment(ana, (await start({ kind: "take", title: "Mi canal", description: "", url: "https://ejemplo.com/", bidCents: 100 })).purchaseId);
    expect((await getSlotView(ana.id)).protectionCents).toBe(499);
    vi.stubEnv("PLANS_PREVIEW_EMAILS", EMAIL);
    expect((await getSlotView(ana.id)).protectionCents).toBe(200);
    const protect = await start({ kind: "protect" });
    expect(protect.amountCents).toBe(200);
    await simulatePayment(ana, protect.purchaseId);
    expect((await getSlotView(ana.id)).protectedUntil).not.toBeNull();
  });
});
