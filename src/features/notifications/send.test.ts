import { createVerify, generateKeyPairSync, randomBytes } from "node:crypto";
import { generateVAPIDKeys } from "web-push";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { updateUserSettings } from "@/server/settings";
import { createTestUser, setupTestDb, tables } from "@/test/db";
import { firebaseAccount, isPushAdmin, pushChannels, vapidKeys } from "./config";
import { registerDevice } from "./devices";
import { testMessage } from "./messages";
import { notifyUser, sendToDevices } from "./send";

const { sendNotification } = vi.hoisted(() => ({ sendNotification: vi.fn() }));
vi.mock("web-push", async (original) => ({ ...(await original<typeof import("web-push")>()), sendNotification }));
const { WebPushError } = await import("web-push");

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
const account = { project_id: "velora-prueba", client_email: "avisos@velora-prueba.iam.gserviceaccount.com", private_key: privateKey };
const TOKEN = `movil:APA91b${"x".repeat(60)}`;

let ana: string;
let fcm: (request: { url: string; init: RequestInit }) => Response;
const requests: { url: string; init: RequestInit }[] = [];

beforeAll(() => {
  const keys = generateVAPIDKeys();
  vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey);
  vi.stubEnv("FIREBASE_SERVICE_ACCOUNT", Buffer.from(JSON.stringify(account)).toString("base64"));
});

beforeEach(async () => {
  await setupTestDb();
  ana = await createTestUser();
  requests.length = 0;
  sendNotification.mockReset().mockResolvedValue({ statusCode: 201 });
  fcm = () => Response.json({ name: "projects/velora-prueba/messages/1" });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    requests.push({ url: input, init });
    if (input.includes("oauth2")) return Response.json({ access_token: "token-de-google", expires_in: 3600 });
    return fcm({ url: input, init });
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const addWeb = (name = "a", lang: "es" | "en" = "es") =>
  registerDevice(
    ana,
    { channel: "web", endpoint: `https://web.push.apple.com/${name}`, p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") },
    { lang, label: "Safari" },
  );
const addAndroid = () => registerDevice(ana, { channel: "android", token: TOKEN }, { lang: "es", label: "App" });

describe("envío", () => {
  it("cada dispositivo recibe el aviso en su idioma", async () => {
    await addWeb("a", "es");
    await addWeb("b", "en");
    expect(await notifyUser(ana, "shared", testMessage)).toEqual({ sent: 2, failed: 0 });
    const titles = sendNotification.mock.calls.map(([, payload]) => (JSON.parse(payload as string) as { title: string }).title);
    expect(titles.sort()).toEqual(["Los avisos funcionan", "Notifications are working"]);
    expect(sendNotification.mock.calls[0][2]).toMatchObject({ vapidDetails: vapidKeys(), TTL: 86_400 });
  });

  it("no envía los tipos apagados ni a quien no cumple el filtro", async () => {
    await addWeb();
    await updateUserSettings(ana, { mutedNotifications: ["budgets"] });
    expect(await notifyUser(ana, "budgets", testMessage)).toEqual({ sent: 0, failed: 0 });
    expect(await notifyUser(ana, "news", testMessage, (d) => d.channel === "android")).toEqual({ sent: 0, failed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });

  it("olvida el navegador que ya no existe y conserva el que falla por otra cosa", async () => {
    const gone = await addWeb("gone");
    const broken = await addWeb("broken");
    sendNotification.mockImplementation(({ endpoint }: { endpoint: string }) =>
      Promise.reject(new WebPushError("no", endpoint.endsWith("gone") ? 410 : 503, {}, "", endpoint)),
    );
    expect(await sendToDevices(ana, [gone, broken], testMessage)).toEqual({ sent: 0, failed: 1 });
    expect((await tables.pushDevices.all(ana)).map((d) => d.id)).toEqual([broken.id]);
  });

  it("Android: firma la petición con la cuenta de servicio y manda el texto y la pantalla", async () => {
    await addAndroid();
    expect(await notifyUser(ana, "shared", testMessage)).toEqual({ sent: 1, failed: 0 });
    await notifyUser(ana, "shared", testMessage);
    // El permiso de Google se pide una vez y se reutiliza.
    expect(requests.filter((r) => r.url.includes("oauth2"))).toHaveLength(1);

    const [header, claims, signature] = String((requests[0].init.body as URLSearchParams).get("assertion")).split(".");
    expect(createVerify("RSA-SHA256").update(`${header}.${claims}`).verify(publicKey, signature, "base64url")).toBe(true);
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toMatchObject({ iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging" });

    const { url, init } = requests[1];
    expect(url).toBe("https://fcm.googleapis.com/v1/projects/velora-prueba/messages:send");
    expect(init.headers).toMatchObject({ Authorization: "Bearer token-de-google" });
    expect(JSON.parse(init.body as string)).toEqual({
      message: {
        token: TOKEN,
        notification: { title: "Los avisos funcionan", body: "Así los verás en este dispositivo." },
        data: { url: "/app/ajustes" },
        android: { ttl: "86400s", notification: { channel_id: "avisos", tag: "test" } },
      },
    });
  });

  it("un aviso con caducidad la lleva al servicio, no al texto", async () => {
    await addWeb();
    await addAndroid();
    await notifyUser(ana, "recurring", (lang) => ({ ...testMessage(lang), ttl: 600 }));
    expect(sendNotification.mock.calls[0][2]).toMatchObject({ TTL: 600 });
    expect(JSON.parse(sendNotification.mock.calls[0][1] as string)).toEqual(testMessage("es"));
    expect(JSON.parse(requests.at(-1)!.init.body as string)).toMatchObject({ message: { android: { ttl: "600s" } } });
  });

  it("Android: olvida la app desinstalada, pero no borra a nadie si el proyecto está mal puesto", async () => {
    await addAndroid();
    fcm = () => Response.json({ error: { status: "NOT_FOUND" } }, { status: 404 });
    expect(await notifyUser(ana, "shared", testMessage)).toEqual({ sent: 0, failed: 1 });
    expect(await tables.pushDevices.count(ana)).toBe(1);
    fcm = () => Response.json({ error: { status: "NOT_FOUND", details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
    expect(await notifyUser(ana, "shared", testMessage)).toEqual({ sent: 0, failed: 0 });
    expect(await tables.pushDevices.count(ana)).toBe(0);
  });
});

describe("configuración", () => {
  it("sin claves o con claves que no lo son, el canal no existe", () => {
    expect(pushChannels()).toEqual({ web: vapidKeys()?.publicKey, android: true });
    expect(vapidKeys({})).toBeNull();
    expect(vapidKeys({ VAPID_PUBLIC_KEY: "corta", VAPID_PRIVATE_KEY: "corta" })).toBeNull();
    expect(firebaseAccount({})).toBeNull();
    expect(firebaseAccount({ FIREBASE_SERVICE_ACCOUNT: "{}" })).toBeNull();
    expect(firebaseAccount({ FIREBASE_SERVICE_ACCOUNT: JSON.stringify(account) })).toMatchObject({ project_id: "velora-prueba" });
  });

  it("administra quien esté en la lista y tenga el correo verificado", () => {
    vi.stubEnv("PUSH_ADMIN_EMAILS", "");
    expect(isPushAdmin({ email: "", emailVerified: true })).toBe(false);
    vi.stubEnv("PUSH_ADMIN_EMAILS", "Jefa@example.test, otro@example.test");
    expect(isPushAdmin({ email: "jefa@example.test", emailVerified: true })).toBe(true);
    expect(isPushAdmin({ email: "jefa@example.test", emailVerified: false })).toBe(false);
    expect(isPushAdmin({ email: "ana@example.test", emailVerified: true })).toBe(false);
  });
});
