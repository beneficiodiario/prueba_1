import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { INSTALL_DISMISS_KEY } from "@/components/pwa/dismissal";
import { faq } from "@/components/marketing/content";
import { PUSH_ANSWER_KEY, PUSH_STORAGE_KEY } from "@/features/notifications/catalog";
import { LANG_COOKIE, LANG_COOKIE_MAX_AGE } from "@/lib/i18n";
import { legal } from "@/lib/site";
import { CHAIN_IDS } from "@/server/chains/catalog";
import { CONSENT_STORAGE_KEY } from "./consent-store";
import * as legalData from "./legal-data";
import {
  aiProvider,
  brokerServices,
  cookieInventory,
  infrastructureProviders,
  marketDataSources,
  retention,
  storedData,
  walletNetworks,
} from "./legal-data";

const source = (file: string) => readFileSync(path.resolve(process.cwd(), file), "utf8");

describe("quién está detrás", () => {
  it("BeneficioDiario, con su web y un único canal de contacto: el correo", () => {
    expect(legal.ownerName).toBe("BeneficioDiario");
    expect(legal.ownerUrl).toBe("https://beneficiodiario.com");
    expect(legal.email).toBe("beneficiodiarioficial@gmail.com");
    expect(legal.ownerDescription).toMatch(/sin personalidad jurídica propia/);
    // Sin datos que no existen: ni NIF, ni domicilio, ni registro, ni teléfono.
    expect(Object.keys(legal).sort()).toEqual(["email", "lastUpdated", "ownerDescription", "ownerName", "ownerUrl"]);
  });

  it("ya no queda maquinaria de marcadores pendientes", () => {
    for (const gone of ["LEGAL_PENDING", "legalInfo", "configuredValue", "configuredEmail", "operatorCommitments", "hostingProvider"]) {
      expect(legalData).not.toHaveProperty(gone);
    }
  });
});

describe("plazos publicados frente al código", () => {
  const auth = source("src/lib/auth.ts");

  it("código de acceso, sesión y enlace de restablecimiento", () => {
    expect(auth).toContain(`ACCESS_CODE_MINUTES = ${retention.accessCodeMinutes};`);
    expect(auth).toContain(`expiresIn: 60 * 60 * 24 * ${retention.sessionDays},`);
    expect(retention.resetLinkHours).toBe(1);
    expect(auth).toContain("resetPasswordTokenExpiresIn: 60 * 60,");
  });

  it("los códigos se guardan como hash", () => {
    expect(auth).toMatch(/storeOTP:\s*"hashed"/);
    expect(storedData.join(" ")).toMatch(/códigos de acceso.*hash/);
  });
});

describe("dónde están los datos", () => {
  it("Vercel y Upstash (EE. UU., región de Fráncfort) y Brevo (Francia)", () => {
    const byName = Object.fromEntries(infrastructureProviders.map((p) => [p.name, p]));
    expect(Object.keys(byName)).toEqual(["Vercel", "Upstash", "Brevo"]);
    expect(byName.Vercel.entity).toBe("Vercel Inc., Estados Unidos");
    expect(byName.Upstash.entity).toBe("Upstash, Inc., Estados Unidos");
    expect(byName.Brevo.entity).toBe("Sendinblue SAS, Francia");
    expect(byName.Vercel.location).toMatch(/Fráncfort/);
    expect(byName.Upstash.location).toMatch(/Fráncfort/);
    expect(infrastructureProviders.filter((p) => p.outsideEea).map((p) => p.name)).toEqual(["Vercel", "Upstash"]);
    expect(aiProvider.name).toBe("Anthropic");
  });

  it("los servidores de brókers y exchanges publicados son los que se consultan, y nada más", () => {
    const hosts = [...source("src/features/connections/server/http.ts").matchAll(/^ {2}\w+: "https:\/\/([^"]+)",$/gm)].map((m) => m[1]);
    expect(brokerServices.map((s) => /\(([^)]+)\)$/.exec(s)?.[1])).toEqual(hosts);
    expect(hosts).toHaveLength(5);
    expect(storedData.join(" ")).toMatch(/clave de solo lectura cifrada/);
  });

  it("las fotos de los tickets están en la base de datos (no hay otro almacén por defecto)", () => {
    expect(source("src/server/storage.ts")).toMatch(/return env\.STORAGE_DRIVER\?\.trim\(\)\.toLowerCase\(\) === "disk" \? "disk" : "kv";/);
    expect(storedData.some((d) => d.includes("fotos de los tickets") && d.includes("EXIF"))).toBe(true);
  });

  it("el perfil, la foto de perfil y las invitaciones figuran entre lo guardado", () => {
    const text = storedData.join(" ");
    expect(text).toMatch(/tu perfil: nombre público, dirección pública/);
    expect(storedData.some((d) => d.includes("foto de perfil") && d.includes("EXIF"))).toBe(true);
    expect(text).toMatch(/invitaciones/);
    expect(source("src/features/profile/server/avatar.ts")).toContain("export const AVATAR_SIZE = 256;");
  });

  it("las cuentas compartidas figuran entre lo guardado, con el plazo real del enlace", () => {
    expect(storedData.some((d) => d.includes("cuentas que compartes"))).toBe(true);
    expect(source("src/features/accounts/sharing.ts")).toContain("export const INVITE_DAYS = 7;");
    expect(source("src/app/legal/privacidad/page.tsx")).toContain("caduca a los 7 días");
    expect(source("src/app/legal/privacidad/content-en.tsx")).toContain("expires after 7 days");
  });

  it("los gastos divididos y su enlace figuran entre lo guardado, con el plazo real", () => {
    expect(storedData.some((d) => d.includes("gastos que divides") && d.includes("hash"))).toBe(true);
    expect(source("src/features/splits/calc.ts")).toContain("export const SPLIT_LINK_DAYS = 30;");
    expect(source("src/app/legal/privacidad/page.tsx")).toMatch(/caduca a los 30 días/i);
    expect(source("src/app/legal/privacidad/content-en.tsx")).toMatch(/expires after 30 days/i);
  });

  it("los correos los envía Brevo cuando hay clave", () => {
    expect(source("src/server/mailer.ts")).toContain('if (env.BREVO_API_KEY?.trim()) return "brevo";');
  });
});

describe("inventario de cookies y almacenamiento", () => {
  it("es exactamente lo que guarda la app en el navegador y en el móvil", () => {
    expect(cookieInventory.map((c) => c.name)).toEqual([
      "controldiario.session_token",
      LANG_COOKIE,
      "theme",
      "contrast",
      CONSENT_STORAGE_KEY,
      INSTALL_DISMISS_KEY,
      PUSH_STORAGE_KEY,
      PUSH_ANSWER_KEY,
      "controldiario-static-*, controldiario-ocr-*, controldiario-shell-*",
      "velora_device",
    ]);
    expect(source("android/app/src/main/java/com/beneficiodiario/controldiario/DeviceStore.java")).toContain('FILE = "velora_device"');
    const layout = source("src/app/layout.tsx");
    expect(layout).toContain('localStorage.getItem("theme")');
    expect(layout).toContain('localStorage.getItem("contrast")');
    expect(cookieInventory[0].duration).toMatch(/^30 días/);
  });

  it("solo hay dos cookies, la de sesión y la del idioma; sin analítica ni publicidad", () => {
    const cookies = cookieInventory.filter((c) => c.type.startsWith("Cookie"));
    expect(cookies.map((c) => c.name)).toEqual(["controldiario.session_token", LANG_COOKIE]);
    expect(LANG_COOKIE_MAX_AGE).toBe(60 * 60 * 24 * 365);
    expect(cookies[1].duration).toMatch(/^1 año/);
    for (const c of cookieInventory) expect(`${c.purpose} ${c.type}`).not.toMatch(/anal[ií]tic|publicidad|terceros/i);
  });

  it("no anuncia la caché de sesión en cookie, que está desactivada", () => {
    expect(source("src/lib/auth.ts")).toMatch(/cookieCache:\s*\{\s*enabled:\s*false\s*\}/);
    expect(cookieInventory.some((c) => c.name.includes("session_data"))).toBe(false);
  });

  it("la cookie de estado de OAuth no figura porque el acceso con terceros solo existe si se configuran sus claves", () => {
    const auth = source("src/lib/auth.ts");
    expect(auth).toContain("google: Boolean(google.clientId && google.clientSecret)");
    expect(auth).toContain("x: Boolean(x.clientId && x.clientSecret)");
    expect(auth).toContain("...(authProviders.google ? {");
    expect(cookieInventory.some((c) => c.name.endsWith(".state"))).toBe(false);
  });
});

describe("afirmaciones públicas frente al código", () => {
  it("las redes de wallets coinciden con las que valida el servidor", () => {
    expect(walletNetworks).toHaveLength(CHAIN_IDS.length);
    expect(walletNetworks[0]).toBe("Bitcoin (dirección o xpub)");
    for (const name of ["Ethereum", "Avalanche C-Chain", "Hedera", "Solana"]) expect(walletNetworks).toContain(name);
  });

  it("las fuentes de precios citadas incluyen los respaldos de cripto que usa el servidor", () => {
    const crypto = source("src/server/market/crypto.ts");
    expect(crypto).toContain("coinbaseQuote");
    expect(crypto).toContain("binanceQuote");
    const text = marketDataSources.join(" ");
    for (const s of ["CoinGecko", "Yahoo Finance", "Frankfurter", "Coinbase", "Binance"]) expect(text).toContain(s);
  });

  it("las preguntas frecuentes no dicen que la foto nunca sale del dispositivo", () => {
    const answers = faq.map((f) => f.answer).join(" ");
    expect(answers).not.toMatch(/sin enviar la imagen a nadie/);
    expect(answers).toContain("Coinbase");
    expect(faq.some((f) => f.answer.includes("Tron") && f.answer.includes("Dogecoin"))).toBe(true);
  });

  it("las preguntas frecuentes explican el acceso por código y dónde se guardan los datos", () => {
    const password = faq.find((f) => f.question === "¿Necesito contraseña?");
    expect(password?.answer).toMatch(/^No\. .*código de 6 cifras/);
    const where = faq.find((f) => f.question === "¿Dónde se guardan mis datos?");
    expect(where?.answer).toMatch(/Upstash Redis/);
    expect(where?.answer).toMatch(/Fráncfort/);
    expect(where?.answer).toMatch(/Vercel/);
  });
});
