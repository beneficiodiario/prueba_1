import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PRODUCTION_URL, routes } from "@/lib/site";

const read = (path: string) => readFileSync(path, "utf8");

// Si algo de esto no cuadra, Android no avisa: los enlaces vuelven a abrirse en el navegador.
describe("enlaces de invitación en la app de Android", () => {
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const filter = /<intent-filter android:autoVerify="true">[\s\S]*?<\/intent-filter>/.exec(manifest)?.[0] ?? "";
  const path = `${routes.accountInvite}/`;

  it("el manifiesto solo abre las invitaciones del dominio de producción", () => {
    expect(filter.match(/<data/g)).toHaveLength(1);
    expect(filter).toContain(`android:scheme="https"`);
    expect(filter).toContain(`android:host="${new URL(PRODUCTION_URL).host}"`);
    expect(filter).toContain(`android:pathPrefix="${path}"`);
  });

  it("la actividad reconoce la misma ruta", () => {
    expect(read("android/app/src/main/java/com/beneficiodiario/controldiario/InviteLink.java")).toContain(`PATH = "${path}"`);
  });

  it("assetlinks.json autoriza a la app que se compila", () => {
    const applicationId = /applicationId "([^"]+)"/.exec(read("android/app/build.gradle"))?.[1];
    const [statement, ...rest] = JSON.parse(read("public/.well-known/assetlinks.json"));
    expect(rest).toEqual([]);
    expect(statement.relation).toEqual(["delegate_permission/common.handle_all_urls"]);
    expect(statement.target).toMatchObject({ namespace: "android_app", package_name: applicationId });
    for (const print of statement.target.sha256_cert_fingerprints) expect(print).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
});
