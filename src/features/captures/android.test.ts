import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAPTURE_PATH } from "./limits";

const JAVA = "android/app/src/main/java/com/beneficiodiario/controldiario";
const read = (path: string) => readFileSync(path, "utf8");

// Nada de esto lo comprueba el compilador: la web, el manifiesto y Java se escriben por separado.
describe("pagos con el móvil en la app de Android", () => {
  const service = /<service\s[^>]*PaymentListener[\s\S]*?<\/service>/.exec(read("android/app/src/main/AndroidManifest.xml"))?.[0] ?? "";
  const listener = read(`${JAVA}/payments/PaymentListener.java`);

  it("el servicio viene apagado y solo lo puede usar Android", () => {
    expect(service).toContain('android:enabled="false"');
    expect(service).toContain('android:exported="false"');
    expect(service).toContain('android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"');
    expect(service).toContain('<action android:name="android.service.notification.NotificationListenerService" />');
  });

  it("solo lee los avisos de Google Wallet, y lo primero que mira es de qué aplicación son", () => {
    expect(/WALLETS = (.+);/.exec(listener)?.[1]).toBe('Collections.singleton("com.google.android.apps.walletnfcrel")');
    const body = listener.slice(listener.indexOf("void onNotificationPosted"));
    expect(body.indexOf("WALLETS.contains(posted.getPackageName())")).toBeGreaterThan(0);
    expect(body.indexOf("WALLETS.contains")).toBeLessThan(body.indexOf("getNotification()"));
  });

  it("no escribe nada en los registros del móvil", () => {
    for (const name of ["PaymentCapture", "PaymentListener", "PaymentNotice", "PaymentSender", "PaymentStore", "PhonePaymentsPlugin"]) {
      expect(read(`${JAVA}/payments/${name}.java`), name).not.toMatch(/\bLog\.|Logger|System\.(?:out|err)|printStackTrace/);
    }
  });

  it("envía los pagos a la dirección de la web", () => {
    expect(read(`${JAVA}/payments/PaymentSender.java`)).toContain(`PATH = "${CAPTURE_PATH}"`);
  });

  it("la web y la app llaman igual al plugin y a lo que hace", () => {
    const plugin = read(`${JAVA}/payments/PhonePaymentsPlugin.java`);
    const client = read("src/features/captures/phone-client.ts");
    const name = /PLUGIN = "(\w+)"/.exec(client)?.[1];
    expect(plugin).toContain(`@CapacitorPlugin(name = "${name}")`);
    expect(read(`${JAVA}/MainActivity.java`)).toContain("registerPlugin(PhonePaymentsPlugin.class);");
    const methods = [...plugin.matchAll(/@PluginMethod\s+public void (\w+)/g)].map((m) => m[1]).sort();
    expect(methods).toEqual([...client.matchAll(/plugin\.(\w+)\((?:options)?\),/g)].map((m) => m[1]).sort());
    expect(methods).toEqual(["disable", "enable", "openAccessSettings", "status"]);
    for (const field of ["deviceId", "account", "access", "queued", "unread"]) expect(plugin).toContain(`result.put("${field}"`);
  });
});
