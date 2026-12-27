import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCK_DELAYS } from "@/features/device/device-client";
import { newTransactionHref } from "@/features/transactions/paths";
import { routes } from "@/lib/site";

const ANDROID = "android/app/src/main";
const JAVA = `${ANDROID}/java/com/beneficiodiario/controldiario`;
const read = (path: string) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
/** Quita la cabecera y los comentarios, que sí pueden cambiar entre versiones de un mismo fichero. */
const withoutComments = (xml: string) => xml.replace(/<!--[\s\S]*?-->\s*/g, "");

// La app instalada no se actualiza con la web: si estos nombres y direcciones cambian en un lado, nadie avisa al compilar.
describe("bloqueo y widgets de Android", () => {
  const plugin = read(`${JAVA}/DevicePlugin.java`);
  const client = read("src/features/device/device-client.ts");

  it("los botones del widget abren pantallas que existen", () => {
    const actions = read(`${JAVA}/QuickAction.java`);
    for (const path of [newTransactionHref("expense"), newTransactionHref("income"), routes.scan]) expect(actions).toContain(`"${path}"`);
  });

  it("la web y la app se llaman igual: el puente, sus métodos y los tiempos", () => {
    const name = /@CapacitorPlugin\(name = "(\w+)"\)/.exec(plugin)?.[1];
    expect(client).toContain(`PLUGIN = "${name}"`);
    expect(read(`${JAVA}/MainActivity.java`)).toContain("registerPlugin(DevicePlugin.class)");
    const native = [...plugin.matchAll(/@PluginMethod\s+public void (\w+)\(/g)].map((match) => match[1]).sort();
    const used = [...client.matchAll(/=> plugin\.(\w+)\(/g)].map((match) => match[1]).sort();
    expect(native).toEqual(used);
    expect(read(`${JAVA}/LockState.java`)).toContain(`DELAYS = { ${LOCK_DELAYS.join(", ")} }`);
  });

  it("los widgets están en el manifiesto y no los puede llamar otra app", () => {
    const manifest = read(`${ANDROID}/AndroidManifest.xml`);
    for (const widget of ["QuickWidget", "SummaryWidget"]) {
      expect(new RegExp(`<receiver\\s+android:name="\\.${widget}"\\s+android:exported="false"`).test(manifest), widget).toBe(true);
    }
  });

  it("el resumen no sale en la pantalla de bloqueo y, por lo demás, es igual en todas las versiones", () => {
    const base = withoutComments(read(`${ANDROID}/res/xml/widget_summary.xml`));
    const recent = withoutComments(read(`${ANDROID}/res/xml-v36/widget_summary.xml`));
    expect(recent).toContain('android:widgetCategory="home_screen|not_keyguard"');
    expect(recent.replace("|not_keyguard", "")).toBe(base);
  });

  it("los textos están en los dos idiomas", () => {
    const names = (folder: string) =>
      [...read(`${ANDROID}/res/${folder}/device.xml`).matchAll(/<string name="(\w+)"(?! translatable="false")/g)].map((match) => match[1]).sort();
    expect(names("values-es")).toEqual(names("values"));
  });

  // Está sin compilar: al menos, que no se quede atrás.
  it("lo escrito para iOS usa los mismos nombres, tiempos y direcciones", () => {
    const IOS = "ios/App/Pendiente";
    const swift = read(`${IOS}/App/DevicePlugin.swift`);
    expect(client).toContain(`PLUGIN = "${/jsName = "(\w+)"/.exec(swift)?.[1]}"`);
    const methods = [...swift.matchAll(/CAPPluginMethod\(name: "(\w+)"/g)].map((match) => match[1]!);
    expect(methods.toSorted()).toEqual([...client.matchAll(/=> plugin\.(\w+)\(/g)].map((match) => match[1]).sort());
    for (const method of methods) expect(swift).toContain(`@objc func ${method}(_ call: CAPPluginCall)`);
    expect(read(`${IOS}/App/LockState.swift`)).toContain(`delays = [${LOCK_DELAYS.join(", ")}]`);
    const store = read(`${IOS}/Compartido/DeviceStore.swift`);
    for (const path of [newTransactionHref("expense"), newTransactionHref("income"), routes.scan]) expect(store).toContain(`"${path}"`);
  });

  it("el móvil no guarda la sesión ni llama al servidor", () => {
    // Los pagos con el móvil sí llaman: están aparte, en su carpeta, y tienen sus propias pruebas.
    const code = readdirSync(JAVA).filter((file) => file.endsWith(".java")).map((file) => read(`${JAVA}/${file}`)).join("\n");
    expect(code).not.toMatch(/CookieManager|HttpURLConnection|OkHttp|WorkManager|AlarmManager/);
  });
});
