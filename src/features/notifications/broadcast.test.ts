import { randomBytes, randomUUID } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PushDevice } from "@/lib/db/schema";
import { updateUserSettings } from "@/server/settings";
import { createTestUser, setupTestDb } from "@/test/db";
import { NEWS_BODY_MAX } from "./catalog";
import { registerDevice, usersWithDevices } from "./devices";
import type { PushMessage } from "./messages";

const sent: { channel: string; message: PushMessage }[] = [];
vi.mock("./fcm", () => ({ sendAndroid: vi.fn(async (device: PushDevice, message: PushMessage) => (sent.push({ channel: device.channel, message }), "sent")) }));
vi.mock("web-push", () => ({
  WebPushError: class extends Error {},
  sendNotification: vi.fn(async (_: unknown, payload: string) => void sent.push({ channel: "web", message: JSON.parse(payload) as PushMessage })),
}));
vi.mock("./devices", async (original) => {
  const devices = await original<typeof import("./devices")>();
  return { ...devices, usersWithDevices: vi.fn(devices.usersWithDevices) };
});
vi.mock("./config", () => ({ vapidKeys: () => ({}), firebaseAccount: () => ({}), pushEnabled: () => true }));

import { countDevices, sendNews } from "./broadcast";

const news = (extra: object = {}) => ({
  id: randomUUID(), titleEs: "Versión nueva", bodyEs: "Ya puedes importar tu extracto.", titleEn: "New version", bodyEn: "You can now import your statement.",
  target: "movimientos", audience: "all", ...extra,
});
const web = (userId: string, lang: "es" | "en") =>
  registerDevice(userId, { channel: "web", endpoint: `https://web.push.apple.com/${randomUUID()}`, p256dh: randomBytes(65).toString("base64url"), auth: randomBytes(16).toString("base64url") }, { lang, label: "Safari" });
const android = (userId: string) => registerDevice(userId, { channel: "android", token: randomBytes(60).toString("hex") }, { lang: "es", label: "App" });

let ana: string;
let luis: string;
beforeEach(async () => {
  await setupTestDb();
  sent.length = 0;
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  [ana, luis] = [await createTestUser(), await createTestUser()];
  await web(ana, "es");
  await android(ana);
  await web(luis, "en");
});

describe("avisos de los administradores", () => {
  it("cuenta los dispositivos y llega a todos en su idioma", async () => {
    expect(await countDevices()).toEqual({ web: 2, android: 1 });
    expect(await sendNews(ana, news(), "send")).toEqual({ sent: 3, failed: 0, pending: 0 });
    expect(sent.map((s) => s.message.title).sort()).toEqual(["New version", "Versión nueva", "Versión nueva"]);
    expect(sent[0].message.url).toBe("/app/movimientos");
  });

  it("solo a la app de Android, y con destino Google Play", async () => {
    await sendNews(ana, news({ audience: "android", target: "play" }), "send");
    expect(sent).toMatchObject([{ channel: "android", message: { url: expect.stringMatching(/^https:\/\/play\.google\.com\//) } }]);
  });

  it("quien apagó las novedades no lo recibe", async () => {
    await updateUserSettings(ana, { mutedNotifications: ["news"] });
    expect(await sendNews(ana, news(), "send")).toMatchObject({ sent: 1 });
  });

  it("el mismo aviso no sale dos veces; la prueba solo llega a quien la pide y no lo gasta", async () => {
    const input = news();
    expect(await sendNews(luis, input, "test")).toMatchObject({ sent: 1 });
    expect(await sendNews(ana, input, "send")).toMatchObject({ sent: 3 });
    await expect(sendNews(ana, input, "send")).rejects.toMatchObject({ status: 409 });
    expect(sent).toHaveLength(4);
  });

  it("si falla la lectura de la lista de personas, se puede repetir", async () => {
    const input = news();
    vi.mocked(usersWithDevices).mockRejectedValueOnce(new Error("caída"));
    await expect(sendNews(ana, input, "send")).rejects.toThrow("caída");
    expect(sent).toEqual([]);
    expect(await sendNews(ana, input, "send")).toMatchObject({ sent: 3 });
  });

  it("rechaza textos vacíos o largos y destinos de fuera", async () => {
    await expect(sendNews(ana, news({ titleEs: " " }), "send")).rejects.toMatchObject({ status: 400, fieldErrors: { titleEs: expect.any(String) } });
    await expect(sendNews(ana, news({ bodyEn: "x".repeat(NEWS_BODY_MAX + 1) }), "send")).rejects.toMatchObject({ status: 400 });
    await expect(sendNews(ana, news({ target: "https://malo.com" }), "send")).rejects.toMatchObject({ status: 400 });
    expect(sent).toEqual([]);
  });
});
