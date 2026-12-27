import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/public/pagos/route";
import { buildExportJson } from "@/features/settings/export";
import { collectUserData } from "@/features/settings/export-data";
import { existingEntries, findRepeated } from "@/features/transactions/import/match";
import { purgeUserData } from "@/server/purge";
import { updateUserSettings } from "@/server/settings";
import { createTransaction } from "@/server/transactions";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { createCaptureDevice, removeAllCaptureDevices, removeCaptureDevice } from "./devices";
import { confirmPayments, countPending, discardPayments, loadCapturePage, restorePayments } from "./inbox";
import { MAX_CAPTURE_DEVICES, MAX_PENDING_PAYMENTS } from "./limits";
import { proposedMovement, type PendingPayment } from "./types";

vi.mock("@/server/market", () => ({
  getFxRate: vi.fn(async () => {
    throw new Error("market.getFxRate: sin implementar");
  }),
}));

const NOW = Date.parse("2026-12-27T10:30:00Z");
const MINUTE = 60_000;

beforeAll(async () => {
  await setupTestDb();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const at = (ms: number) => vi.useFakeTimers({ now: ms, toFake: ["Date"] });

const send = (token: string | null, body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request("https://velora.test/api/public/pagos", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token === null ? {} : { authorization: `Bearer ${token}` }), ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    undefined,
  );

/** Una persona con un móvil conectado. */
async function phone(input: object = {}) {
  const userId = await createTestUser();
  const { device, token } = await createCaptureDevice(userId, { name: "Móvil de prueba", platform: "android", timeZone: "Europe/Madrid", ...input });
  return {
    userId,
    device,
    token,
    pay: (body: object) => send(token, { amount: "12,50 €", merchant: "Café Inventado", ...body }),
    inbox: async () => (await loadCapturePage(userId)).payments,
    rows: () => tables.capturedPayments.all(userId),
  };
}

/** Lo que manda la pantalla al confirmar un pago tal como se propone. */
const asProposed = (p: PendingPayment, over: object = {}) => ({ id: p.id, notices: p.notices, data: { ...proposedMovement(p), ...over } });

describe("código de cada móvil", () => {
  it("tiene 256 bits, solo se guarda su hash y no sale al leer los móviles", async () => {
    const { userId, token, device } = await phone();
    expect(token).toMatch(/^[\w-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
    const stored = JSON.stringify([await tables.captureDevices.all(userId), await kv.keys("capture:*")]);
    expect(stored).not.toContain(token);
    expect(device).toEqual({ id: device.id, name: "Móvil de prueba", platform: "android", createdAt: device.createdAt, lastUsedAt: null });
    expect(JSON.stringify((await loadCapturePage(userId)).devices)).not.toMatch(/tokenHash|userId/);
  });

  it("sin código, mal escrito, inventado o retirado, la respuesta es idéntica y no se lee el cuerpo", async () => {
    const { userId, token, device } = await phone();
    await removeCaptureDevice(userId, device.id);
    const answers = await Promise.all([
      send(null, "{"),
      send("", "{"),
      send("corto", "{"),
      send("A".repeat(43), "{"),
      send(token, "{"),
      send(null, "{", { authorization: `Basic ${token}` }),
    ]);
    const bodies = await Promise.all(answers.map((r) => r.text()));
    expect(answers.map((r) => r.status)).toEqual([401, 401, 401, 401, 401, 401]);
    expect(new Set(bodies).size).toBe(1);
  });

  it("un puntero suelto no abre nada: manda la fila del móvil", async () => {
    const { userId, token, device } = await phone();
    await tables.captureDevices.delete(userId, device.id);
    expect((await send(token, { amount: 1 })).status).toBe(401);
  });

  it("nadie puede retirar el móvil de otra persona ni ver o tocar sus pagos", async () => {
    const [ana, luis] = [await phone(), await phone()];
    await ana.pay({});
    const [payment] = await ana.inbox();
    await removeCaptureDevice(luis.userId, ana.device.id);
    expect((await ana.pay({ merchant: "Pan" })).status).toBe(202);

    expect(await luis.inbox()).toEqual([]);
    await expect(confirmPayments(luis.userId, [asProposed(payment)])).rejects.toMatchObject({ status: 409 });
    await expect(discardPayments(luis.userId, [payment.id])).rejects.toMatchObject({ status: 409 });
    expect(await tables.transactions.count(luis.userId)).toBe(0);
    expect(await countPending(ana.userId)).toBe(2);
  });

  it("hay un tope de móviles, y el nombre y el tipo se validan", async () => {
    const userId = await createTestUser();
    for (let i = 0; i < MAX_CAPTURE_DEVICES; i++) await createCaptureDevice(userId, { name: `Móvil ${i}`, platform: "iphone" });
    await expect(createCaptureDevice(userId, { name: "Otro", platform: "iphone" })).rejects.toMatchObject({ status: 409 });
    await expect(createCaptureDevice(userId, { name: "  ", platform: "iphone" })).rejects.toMatchObject({ status: 400 });
    await expect(createCaptureDevice(userId, { name: "Otro", platform: "windows" })).rejects.toMatchObject({ status: 400 });
  });
});

describe("recibir un pago", () => {
  it("lo deja en la bandeja sin apuntar nada, y dice cuándo se usó el móvil", async () => {
    at(NOW);
    const { userId, pay, inbox } = await phone();
    const response = await pay({});
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ ok: true });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await tables.transactions.count(userId)).toBe(0);
    expect(await inbox()).toEqual([
      expect.objectContaining({ amountCents: 1250, currency: "EUR", merchant: "Café Inventado", date: "2026-12-27", time: "11:30", source: "card", notices: 1, deviceName: "Móvil de prueba" }),
    ]);
    expect((await loadCapturePage(userId)).devices[0].lastUsedAt).toBe(NOW);
  });

  it("sin fecha es ahora en el huso del móvil; con fecha, la de su reloj", async () => {
    at(Date.parse("2026-12-27T23:30:00Z"));
    const tokyo = await phone({ timeZone: "Asia/Tokyo" });
    await tokyo.pay({});
    expect(await tokyo.rows()).toEqual([expect.objectContaining({ date: "2026-12-28", time: "08:30" })]);
    await tokyo.pay({ merchant: "Museo", at: "2026-12-26T22:05:09-03:00" });
    expect(await tokyo.rows()).toContainEqual(expect.objectContaining({ merchant: "Museo", date: "2026-12-26", time: "22:05" }));
  });

  it("un gasto dictado no dice cómo se pagó", async () => {
    const { userId, token } = await phone({ platform: "iphone" });
    expect((await send(token, { amount: 3.2, concept: "pan" })).status).toBe(202);
    const { payments } = await loadCapturePage(userId);
    expect(payments[0]).toMatchObject({ source: "voice", merchant: "pan", amountCents: 320 });
    const [tx] = await confirmPayments(userId, [asProposed(payments[0])]);
    expect(tx).toMatchObject({ paymentMethod: null, merchant: "pan" });
  });

  it.each([
    ["devolución", { amount: "-12,50 €" }, 422],
    ["pago rechazado, que Atajos manda a cero", { amount: "0,00 €" }, 422],
    ["importe vacío", { amount: "" }, 422],
    ["moneda desconocida", { amount: "12 créditos" }, 422],
    ["sin importe", { amount: undefined }, 400],
    ["campo de más", { userId: "otra" }, 400],
    ["comercio que no es texto", { merchant: { a: 1 } }, 400],
    ["comercio y concepto a la vez", { concept: "pan" }, 400],
    ["fecha sin huso", { at: "2026-12-27T10:00:00" }, 400],
    ["fecha imposible", { at: "2026-02-31T10:00:00Z" }, 400],
    ["fecha futura", { at: "2027-03-01T10:00:00Z" }, 422],
    ["fecha muy antigua", { at: "2026-01-01T10:00:00Z" }, 422],
    ["id con otra forma", { id: "a b" }, 400],
  ])("rechaza %s", async (_name, body, status) => {
    at(NOW);
    const { pay, rows } = await phone();
    expect((await pay(body)).status).toBe(status);
    expect(await rows()).toEqual([]);
  });

  it("no acepta otra cosa que JSON pequeño", async () => {
    const { token, pay } = await phone();
    expect((await send(token, "amount=3")).status).toBe(400);
    expect((await pay({ merchant: "x".repeat(3000) })).status).toBe(413);
  });

  it("limita los envíos de cada móvil", async () => {
    at(NOW);
    const { pay } = await phone();
    const statuses: number[] = [];
    for (let i = 0; i < 61; i++) statuses.push((await pay({ id: "mismo" })).status);
    expect(statuses.filter((s) => s === 202)).toHaveLength(60);
    expect(statuses.at(-1)).toBe(429);
  });

  it("con la bandeja llena no entra nada más hasta que se vacía", async () => {
    const { userId, pay, device } = await phone();
    const row = (i: number) => ({
      id: `p${i}`, userId, deviceId: device.id, source: "card" as const, status: "pending" as const, amountCents: 100 + i, currency: "EUR", merchant: null,
      date: "2026-12-20", time: "10:00", paidAt: NOW - i * MINUTE, noticeIds: [], notices: 1, createdAt: NOW, updatedAt: NOW,
    });
    await tables.capturedPayments.putMany(userId, Array.from({ length: MAX_PENDING_PAYMENTS }, (_, i) => row(i)));
    expect((await pay({})).status).toBe(429);
    await discardPayments(userId, ["p0"]);
    expect((await pay({})).status).toBe(202);
    expect(await countPending(userId)).toBe(MAX_PENDING_PAYMENTS);
  });

  it("los registros no llevan el código, el importe ni el comercio", async () => {
    const lines: unknown[] = [];
    for (const method of ["log", "info", "warn", "error"] as const) vi.spyOn(console, method).mockImplementation((...args) => void lines.push(...args));
    const { token, pay } = await phone();
    await pay({ amount: "987,65 €" });
    await pay({ amount: "-987,65 €" });
    vi.spyOn(tables.capturedPayments, "all").mockRejectedValueOnce(new Error("sin conexión"));
    expect((await pay({ amount: "987,65 €" })).status).toBe(500);
    expect(JSON.stringify(lines)).not.toMatch(new RegExp(`${token}|987|Inventado`));
  });
});

describe("avisos repetidos", () => {
  it("un reintento con el mismo id no crea otro pago, ni aunque lleguen a la vez", async () => {
    const { pay, rows } = await phone();
    await Promise.all([pay({ id: "n1" }), pay({ id: "n1" }), pay({ id: "n1" })]);
    expect(await rows()).toEqual([expect.objectContaining({ notices: 1, noticeIds: ["n1"] })]);
  });

  it("el mismo id en otro móvil es otro pago", async () => {
    const { userId, pay, rows } = await phone();
    const other = await createCaptureDevice(userId, { name: "Otro", platform: "android" });
    await pay({ id: "n1" });
    await send(other.token, { amount: "3,00 €", merchant: "Pan", id: "n1" });
    expect(await rows()).toHaveLength(2);
  });

  it("dos avisos del mismo pago son uno, y el segundo completa el comercio", async () => {
    at(NOW);
    const { pay, rows, inbox } = await phone();
    await pay({ id: "n1", merchant: "", at: "2026-12-27T11:29:00+01:00" });
    await pay({ id: "n2", at: "2026-12-27T11:30:00+01:00" });
    expect(await rows()).toHaveLength(1);
    expect(await inbox()).toEqual([expect.objectContaining({ merchant: "Café Inventado", time: "11:29", notices: 2 })]);
  });

  it("una segunda compra igual no se pierde aunque la primera ya esté confirmada, y avisa del parecido", async () => {
    at(NOW);
    const { userId, pay, inbox } = await phone();
    await pay({ id: "n1" });
    const [first] = await inbox();
    await confirmPayments(userId, [asProposed(first)]);
    at(NOW + MINUTE);
    await pay({ id: "n2" });
    const [second] = await inbox();
    expect(second).toMatchObject({ amountCents: 1250, repeatedOn: "2026-12-27" });
    await confirmPayments(userId, [asProposed(second)]);
    expect(await tables.transactions.count(userId)).toBe(2);
  });

  it("si llega otro aviso igual con la bandeja abierta, no se confirma sin verlo", async () => {
    at(NOW);
    const { userId, pay, inbox } = await phone();
    await pay({ id: "n1" });
    const [seen] = await inbox();
    await pay({ id: "n2" });
    await expect(confirmPayments(userId, [asProposed(seen)])).rejects.toMatchObject({ status: 409 });
    expect(await tables.transactions.count(userId)).toBe(0);
    const [now] = await inbox();
    expect(now.notices).toBe(2);
    await confirmPayments(userId, [asProposed(now)]);
    expect(await tables.transactions.count(userId)).toBe(1);
  });

  it("otro importe, otro comercio, otra moneda o más tarde es otro pago", async () => {
    at(NOW);
    const { pay, rows } = await phone();
    await pay({ at: "2026-12-27T11:00:00+01:00" });
    await pay({ at: "2026-12-27T11:00:00+01:00", amount: "12,51 €" });
    await pay({ at: "2026-12-27T11:00:00+01:00", amount: "£12.50" });
    await pay({ at: "2026-12-27T11:00:00+01:00", merchant: "Kiosco" });
    await pay({ at: "2026-12-27T11:03:00+01:00" });
    expect(await rows()).toHaveLength(5);
  });

  it("un pago confirmado o descartado no vuelve si su aviso se repite, y pasado un tiempo se olvida", async () => {
    at(NOW);
    const { userId, pay, inbox, rows } = await phone();
    await pay({ id: "n1" });
    await pay({ id: "n2", merchant: "Pan" });
    const [a, b] = await inbox();
    await confirmPayments(userId, [asProposed(a)]);
    await discardPayments(userId, [b.id]);
    await pay({ id: "n1" });
    await pay({ id: "n2", merchant: "Pan" });
    expect(await inbox()).toEqual([]);
    expect(await rows()).toHaveLength(2);

    at(NOW + 31 * 24 * 60 * MINUTE);
    expect(await inbox()).toEqual([]);
    expect(await rows()).toEqual([]);
    expect(await tables.transactions.count(userId)).toBe(1);
  });
});

describe("la bandeja", () => {
  it("propone la categoría, las etiquetas y el nombre de las reglas; si no, la del historial; si no, otros", async () => {
    const { userId, pay, inbox } = await phone();
    await tables.tags.put(userId, { id: "viaje", userId, name: "Viaje", color: "#0ea5e9", createdAt: 1, updatedAt: 1 });
    await tables.rules.put(userId, {
      id: "r1", userId, name: "", enabled: true, position: 0, match: "all", createdAt: 1, updatedAt: 1,
      conditions: [{ field: "merchant", operator: "contains", value: "inventado" }],
      actions: { categoryId: "ocio", categoryKind: "expense", tagIds: ["viaje"], merchant: "Café del barrio" },
    });
    await createTransaction(userId, { kind: "expense", amountCents: 300, date: "2026-12-01", categoryId: "restaurantes", merchant: "Kiosco" });
    await pay({});
    await pay({ merchant: "KIOSCO" });
    await pay({ merchant: "Desconocido" });
    const byMerchant = new Map((await inbox()).map((p) => [p.merchant, p]));
    expect(byMerchant.get("Café del barrio")).toMatchObject({ categoryId: "ocio", suggestedBy: "rule", tagIds: ["viaje"] });
    expect(byMerchant.get("KIOSCO")).toMatchObject({ categoryId: "restaurantes", suggestedBy: "history" });
    expect(byMerchant.get("Desconocido")).toMatchObject({ categoryId: "otros-gastos", suggestedBy: null });
  });

  it("propone una cuenta en la moneda del pago", async () => {
    const { userId, pay, inbox } = await phone();
    const account = (id: string, currency: string, createdAt: number) => tables.accounts.put(userId, {
      id, userId, name: id, kind: "bank", currency, openingCents: 0, color: "#0ea5e9", isDefault: false, createdAt, updatedAt: createdAt,
    });
    await account("euros", "EUR", 1);
    await account("dolares", "USD", 2);
    await pay({});
    await pay({ amount: "US$5" });
    await pay({ amount: "£5" });
    expect((await inbox()).map((p) => [p.currency, p.accountId]).sort()).toEqual([["EUR", "euros"], ["GBP", null], ["USD", "dolares"]]);
  });

  it("confirma varios a la vez, con las correcciones de la persona", async () => {
    const { userId, pay, inbox } = await phone();
    await pay({});
    await pay({ merchant: "Pan", amount: "2,00 €" });
    const payments = await inbox();
    const pan = payments.find((p) => p.merchant === "Pan")!;
    const cafe = payments.find((p) => p.merchant !== "Pan")!;
    const created = await confirmPayments(userId, [asProposed(cafe), asProposed(pan, { amountCents: 210, categoryId: "supermercado", note: "con propina" })]);
    expect(created).toHaveLength(2);
    expect(await inbox()).toEqual([]);
    const saved = await tables.transactions.all(userId);
    expect(saved.find((tx) => tx.merchant === "Pan")).toMatchObject({ amountCents: 210, categoryId: "supermercado", note: "con propina", paymentMethod: "card" });
    expect(saved.find((tx) => tx.merchant !== "Pan")).toMatchObject({ kind: "expense", amountCents: 1250, merchant: "Café Inventado", receiptId: null });
  });

  it("confirmar dos veces a la vez crea un solo movimiento", async () => {
    const { userId, pay, inbox } = await phone();
    await pay({});
    const [payment] = await inbox();
    const results = await Promise.allSettled([confirmPayments(userId, [asProposed(payment)]), confirmPayments(userId, [asProposed(payment)])]);
    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await tables.transactions.count(userId)).toBe(1);
  });

  it("si algo no vale, no se confirma ninguno", async () => {
    const { userId, pay, inbox } = await phone();
    await pay({});
    await pay({ merchant: "Pan" });
    const [a, b] = await inbox();
    for (const over of [{ categoryId: "no-existe" }, { categoryId: "nomina" }, { accountId: "ajena" }, { amountCents: 0 }, { taxCents: 999_999 }]) {
      await expect(confirmPayments(userId, [asProposed(a), asProposed(b, over)])).rejects.toMatchObject({ status: 400 });
    }
    await expect(confirmPayments(userId, [asProposed(a), asProposed(a)])).rejects.toMatchObject({ status: 400 });
    expect(await tables.transactions.count(userId)).toBe(0);
    expect(await countPending(userId)).toBe(2);
  });

  it("un descarte se puede deshacer; lo confirmado no vuelve a la bandeja", async () => {
    const { userId, pay, inbox } = await phone();
    await pay({});
    const [payment] = await inbox();
    expect(await discardPayments(userId, [payment.id])).toBe(1);
    await expect(confirmPayments(userId, [asProposed(payment)])).rejects.toMatchObject({ status: 409 });
    expect(await restorePayments(userId, [payment.id])).toBe(1);
    await confirmPayments(userId, [asProposed((await inbox())[0])]);
    await expect(restorePayments(userId, [payment.id])).rejects.toMatchObject({ status: 409 });
    expect(await countPending(userId)).toBe(0);
  });

  it("avisa si ya hay un movimiento igual, pero no por otro pago de la bandeja", async () => {
    at(NOW);
    const { userId, pay, inbox } = await phone();
    await createTransaction(userId, { kind: "expense", amountCents: 1250, date: "2026-12-27", categoryId: "otros-gastos", merchant: "Café inventado" });
    await pay({ at: "2026-12-27T09:00:00+01:00" });
    const [first] = await inbox();
    expect(first.repeatedOn).toBe("2026-12-27");
    await discardPayments(userId, [first.id]);

    await pay({ merchant: "Metro", amount: "1,50 €", at: "2026-12-27T08:00:00+01:00" });
    await confirmPayments(userId, [asProposed((await inbox())[0])]);
    await pay({ merchant: "Metro", amount: "1,50 €", at: "2026-12-27T10:00:00+01:00" });
    expect((await inbox())[0].repeatedOn).toBeNull();
  });

  it("al restablecer la contraseña dejan de valer los códigos, y los pagos siguen en la bandeja", async () => {
    const { userId, token, pay, inbox } = await phone();
    const other = await phone();
    await pay({ id: "n1" });
    await removeAllCaptureDevices(userId);
    expect((await send(token, { amount: "1 €" })).status).toBe(401);
    expect(await tables.captureDevices.all(userId)).toEqual([]);
    expect(await inbox()).toHaveLength(1);
    expect((await other.pay({ id: "n1" })).ok).toBe(true);
  });

  it("un móvil retirado deja sus pagos en la bandeja", async () => {
    const { userId, device, pay, inbox } = await phone();
    await pay({});
    await removeCaptureDevice(userId, device.id);
    expect(await inbox()).toEqual([expect.objectContaining({ deviceName: null })]);
  });
});

describe("extracto, descarga y baja", () => {
  it("un pago confirmado se reconoce en el extracto aunque el banco lo cargue días después con otro nombre", async () => {
    at(NOW);
    const { userId, pay, inbox } = await phone();
    await pay({ at: "2026-12-23T18:00:00+01:00" });
    await confirmPayments(userId, (await inbox()).map((p) => asProposed(p)));
    const existing = existingEntries(await tables.transactions.all(userId), []);
    const row = (index: number, date: string, amountCents = 1250, kind: "expense" | "income" = "expense") => ({ index, date, kind, amountCents, currency: "EUR", merchant: "GRUPO HOSTELERO 0042 SL", repeated: false });
    expect([...findRepeated([row(0, "2026-12-28")], existing, null)]).toEqual([[0, "2026-12-23"]]);
    // Solo explica una fila; ni antes de pagar, ni mucho después, ni una devolución.
    expect([...findRepeated([row(0, "2026-12-26"), row(1, "2026-12-26")], existing, null).keys()]).toEqual([0]);
    expect(findRepeated([row(0, "2026-12-22")], existing, null).size).toBe(0);
    expect(findRepeated([row(0, "2026-12-29")], existing, null).size).toBe(0);
    expect(findRepeated([row(0, "2026-12-26", 1250, "income")], existing, null).size).toBe(0);
  });

  it("la descarga lleva los móviles y los pagos, sin el hash del código", async () => {
    const { userId, pay } = await phone();
    await pay({});
    const { captureDevices, ...rest } = await collectUserData(userId);
    const json = buildExportJson({ ...rest, captureDevices }, { generatedAt: new Date(NOW), baseUrl: "https://velora.test", appName: "Velora" });
    expect(json.phonePayments.devices).toEqual([expect.objectContaining({ name: "Móvil de prueba", platform: "android" })]);
    expect(json.phonePayments.payments).toEqual([expect.objectContaining({ amountCents: 1250, status: "pending", merchant: "Café Inventado" })]);
    expect(JSON.stringify(json)).not.toContain(captureDevices![0].tokenHash);
    expect(JSON.stringify(json.phonePayments)).not.toMatch(/userId|noticeIds|tokenHash/);
  });

  it("al dar de baja la cuenta no queda nada, tampoco los códigos, y los demás siguen igual", async () => {
    const [ana, luis] = [await phone(), await phone()];
    await ana.pay({});
    await luis.pay({});
    const before = (await kv.keys("capture:*")).length;
    await purgeUserData(ana.userId);
    expect(await kv.keys(`u:${ana.userId}:*`)).toEqual([]);
    expect(await kv.keys("capture:*")).toHaveLength(before - 1);
    expect((await ana.pay({})).status).toBe(401);
    expect((await luis.pay({ merchant: "Pan" })).status).toBe(202);
  });

  it("un importe sin moneda va en la moneda principal", async () => {
    const { userId, pay, rows } = await phone();
    await updateUserSettings(userId, { baseCurrency: "USD" });
    await pay({ amount: 4 });
    expect(await rows()).toEqual([expect.objectContaining({ amountCents: 400, currency: "USD" })]);
  });
});
