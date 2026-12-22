import { randomBytes } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { withUserLock } from "@/lib/db";
import { purgeUserData } from "@/server/purge";
import { createTestUser, kv, setupTestDb, tables } from "@/test/db";
import { MAX_DEVICES, deviceIdOf, isPushEndpoint, registerDevice, releaseTarget, removeAllDevices, removeDevices, usersWithDevices } from "./devices";

const details = { lang: "es", label: "Edge en Windows" } as const;
const web = (name: string) => ({
  channel: "web" as const,
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  p256dh: randomBytes(65).toString("base64url"),
  auth: randomBytes(16).toString("base64url"),
});
const android = (name: string) => ({ channel: "android" as const, token: `${name}:APA91b${"x".repeat(60)}` });

let ana: string;
let luis: string;
beforeEach(async () => {
  await setupTestDb();
  [ana, luis] = await Promise.all([createTestUser(), createTestUser()]);
});

describe("a qué direcciones se puede llamar", () => {
  it("solo a los servicios de avisos de los navegadores, por https", () => {
    for (const ok of [
      "https://fcm.googleapis.com/fcm/send/abc",
      "https://jmt17.google.com/fcm/send/abc",
      "https://updates.push.services.mozilla.com/wpush/v2/abc",
      "https://web.push.apple.com/abc",
      "https://wns2-par02p.notify.windows.com/w/?token=abc",
    ]) expect(isPushEndpoint(ok), ok).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://fcm.googleapis.com.malo.com/x",
      "https://malofcm.googleapis.com/x",
      "https://push.apple.com.malo.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://yo@fcm.googleapis.com/x",
      "https://127.0.0.1/x",
      "https://169.254.169.254/latest",
      "nada",
    ]) expect(isPushEndpoint(bad), bad).toBe(false);
  });

  it("rechaza suscripciones con otra dirección o con claves que no lo son", async () => {
    await expect(registerDevice(ana, { ...web("a"), endpoint: "https://malo.com/x" }, details)).rejects.toMatchObject({ status: 400 });
    await expect(registerDevice(ana, { ...web("a"), auth: "corta" }, details)).rejects.toMatchObject({ status: 400 });
    await expect(registerDevice(ana, { channel: "android", token: "corto" }, details)).rejects.toMatchObject({ status: 400 });
    expect(await usersWithDevices()).toEqual([]);
  });
});

describe("dispositivos de una cuenta", () => {
  it("se registran una vez, se ponen al día y se quitan sin dejar rastro", async () => {
    const target = web("a");
    const first = await registerDevice(ana, target, details);
    await tables.pushDevices.update(ana, first.id, { createdAt: 5 });
    await registerDevice(ana, target, { ...details, lang: "en" });
    // Sigue contando desde que se activó: cambiar de idioma no reinicia los recordatorios.
    expect(await tables.pushDevices.all(ana)).toMatchObject([{ id: first.id, lang: "en", channel: "web", createdAt: 5 }]);
    expect(first.id).toBe(deviceIdOf(target));
    expect(await usersWithDevices()).toEqual([ana]);
    await removeDevices(ana, [first.id]);
    expect(await usersWithDevices()).toEqual([]);
    expect(await kv.keys("push:*")).toEqual([]);
  });

  it("un dispositivo solo avisa a una cuenta: la última que lo activa", async () => {
    const target = android("movil");
    await registerDevice(ana, target, details);
    await registerDevice(luis, target, details);
    expect(await tables.pushDevices.count(ana)).toBe(0);
    expect(await tables.pushDevices.count(luis)).toBe(1);
    expect(await usersWithDevices()).toEqual([luis]);
    await releaseTarget(target);
    expect(await tables.pushDevices.count(luis)).toBe(0);
  });

  it("con demasiados se retira el más antiguo", async () => {
    const devices = [];
    for (let i = 0; i <= MAX_DEVICES; i++) {
      const device = await registerDevice(ana, web(`d${i}`), details);
      // Todos nacen en el mismo milisegundo: se separan para que el orden sea el real.
      await tables.pushDevices.update(ana, device.id, { createdAt: i });
      devices.push(device.id);
    }
    const left = (await tables.pushDevices.all(ana)).map((d) => d.id);
    expect(left).toHaveLength(MAX_DEVICES);
    expect(left).not.toContain(devices[0]);
    expect(await kv.get(`push:dev:${devices[0]}`)).toBeNull();
  });

  it("al restablecer la contraseña se olvidan todos sin esperar a otra operación en curso", async () => {
    await registerDevice(ana, web("a"), details);
    await withUserLock(ana, "herramientas", () => removeAllDevices(ana));
    expect(await tables.pushDevices.count(ana)).toBe(0);
    expect(await kv.keys("push:*")).toEqual([]);
  });

  it("quitar uno no toca los demás, y borrar la cuenta los quita todos", async () => {
    const a = await registerDevice(ana, web("a"), details);
    const b = await registerDevice(ana, android("b"), details);
    await removeDevices(ana, (d) => d.id !== b.id);
    expect((await tables.pushDevices.all(ana)).map((d) => d.id)).toEqual([b.id]);
    expect(await kv.get(`push:dev:${a.id}`)).toBeNull();
    await registerDevice(luis, web("c"), details);
    await purgeUserData(ana);
    expect(await usersWithDevices()).toEqual([luis]);
    expect(await kv.get(`push:dev:${b.id}`)).toBeNull();
    expect(await tables.pushDevices.count(ana)).toBe(0);
  });
});
