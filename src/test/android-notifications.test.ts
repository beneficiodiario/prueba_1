import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import capacitor from "../../capacitor.config";
import { PLAY_STORE_URL } from "@/features/notifications/catalog";

const read = (path: string) => readFileSync(path, "utf8");
const meta = (manifest: string, name: string) => new RegExp(`android:name="${name.replaceAll(".", "\\.")}"\\s+android:(?:value|resource)="([^"]+)"`).exec(manifest)?.[1];

// El nombre del canal, los iconos y la tarea diaria se repiten en sitios que nadie comprueba al compilar.
describe("avisos", () => {
  const manifest = read("android/app/src/main/AndroidManifest.xml");

  it("la app, la web y el servidor usan el mismo canal de Android", () => {
    const channel = meta(manifest, "com.google.firebase.messaging.default_notification_channel_id");
    expect(channel).toBe("avisos");
    expect(read("src/features/notifications/fcm.ts")).toContain(`ANDROID_CHANNEL = "${channel}"`);
    expect(read("src/features/notifications/push-client.ts")).toContain(`ANDROID_CHANNEL = "${channel}"`);
  });

  it("la app pide permiso, no se registra sola en Firebase y tiene su icono", () => {
    expect(manifest).toContain('<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />');
    expect(meta(manifest, "firebase_messaging_auto_init_enabled")).toBe("false");
    const icon = meta(manifest, "com.google.firebase.messaging.default_notification_icon")?.replace("@drawable/", "");
    for (const density of ["mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"]) {
      expect(existsSync(`android/app/src/main/res/drawable-${density}/${icon}.png`), density).toBe(true);
    }
    expect(read("android/app/src/main/res/values/colors.xml")).toContain('name="notification"');
  });

  it("solo la propia web entra en la app: a lo demás no llegan los plugins nativos", () => {
    expect(capacitor.server?.allowNavigation).toEqual([new URL(capacitor.server?.url ?? "").hostname]);
  });

  it("el plugin está sincronizado y enseña los avisos con la app abierta", () => {
    expect(read("android/app/capacitor.build.gradle")).toContain(":capacitor-push-notifications");
    expect(capacitor.plugins?.PushNotifications?.presentationOptions).toContain("alert");
  });

  it("la ficha de Google Play es la de esta app", () => {
    expect(new URL(PLAY_STORE_URL).searchParams.get("id")).toBe(capacitor.appId);
  });

  it("Vercel llama cada día a una ruta que existe", () => {
    const { crons } = JSON.parse(read("vercel.json")) as { crons: { path: string; schedule: string }[] };
    expect(crons).toEqual([{ path: "/api/cron/avisos", schedule: "0 8 * * *" }]);
    expect(existsSync(`src/app${crons[0].path}/route.ts`)).toBe(true);
  });
});
