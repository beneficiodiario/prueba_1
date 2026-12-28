import { readFileSync } from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HomePage from "@/app/(marketing)/page";
import AvisoLegalPage from "@/app/legal/aviso-legal/page";
import CookiesPage from "@/app/legal/cookies/page";
import EliminarCuentaPage from "@/app/legal/eliminar-cuenta/page";
import PrivacidadPage from "@/app/legal/privacidad/page";
import TerminosPage from "@/app/legal/terminos/page";
import { faq, heroCopy, pillars, privacyPoints, steps } from "@/components/marketing/content";
import { buildLlmsFullTxt, buildLlmsTxt } from "@/components/marketing/llms";
import { INTEREST_LINKS } from "@/features/links/catalog";
import { legal, routes, site } from "@/lib/site";
import { adCookies, cookieInventory } from "./legal-data";
import { SiteFooter } from "./site-footer";

/**
 * Candados sobre todo el texto público: lo que se ve en la landing y en los
 * textos legales, y lo que leen buscadores e IA. Nada pendiente, nada inventado.
 */

const pages: Record<string, () => ReactElement | Promise<ReactElement>> = {
  landing: () => HomePage(),
  "aviso legal": () => AvisoLegalPage(),
  privacidad: () => PrivacidadPage(),
  cookies: () => CookiesPage(),
  términos: () => TerminosPage(),
  "eliminar cuenta": () => EliminarCuentaPage(),
  pie: () => <SiteFooter />,
};

const html = Object.fromEntries(
  await Promise.all(Object.entries(pages).map(async ([name, render]) => [name, renderToStaticMarkup(await render())] as const)),
);

/** Texto visible: sin scripts, estilos ni etiquetas (las clases de Tailwind llevan corchetes). */
function visibleText(markup: string): string {
  return markup
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
}

const copyModules = [
  heroCopy.title,
  heroCopy.lead,
  ...pillars.flatMap((p) => [p.title, p.summary]),
  ...steps.flatMap((s) => [s.title, s.body]),
  ...privacyPoints.flatMap((p) => [p.title, p.body]),
  ...faq.flatMap((f) => [f.question, f.answer]),
].join("\n");

const llms = { "llms.txt": buildLlmsTxt(), "llms-full.txt": buildLlmsFullTxt() };

const publicTexts: Record<string, string> = {
  ...Object.fromEntries(Object.entries(html).map(([name, markup]) => [name, visibleText(markup)])),
  "textos de la landing": copyModules,
  ...llms,
};

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;

describe("texto público", () => {
  it("se renderiza y no está vacío", () => {
    for (const [name, text] of Object.entries(publicTexts)) expect(text.length, name).toBeGreaterThan(200);
  });

  it.each(Object.keys(publicTexts))("%s: nada pendiente ni datos de entidad que no existen", (name) => {
    const text = publicTexts[name];
    // Con límite de palabra: «independiente» sí puede aparecer.
    expect(text).not.toMatch(/\bpendientes?\b/i);
    expect(text).not.toMatch(/por (completar|confirmar|configurar)/i);
    expect(text).not.toMatch(/\bNIF\b/);
    expect(text).not.toMatch(/\bCIF\b/);
    expect(text).not.toMatch(/domicilio/i);
    expect(text).not.toMatch(/tel[eé]fono/i);
    expect(text).not.toMatch(/datos registrales|registro mercantil/i);
    expect(text).not.toContain("example.com");
    // Corchetes solo como enlaces de Markdown en llms.txt: nunca un marcador "[…]".
    expect(text).not.toMatch(/\[[^\]]*\](?!\()/);
  });

  it.each(Object.keys(publicTexts))("%s: no ofrece inicio de sesión con Google ni con X", (name) => {
    const text = publicTexts[name];
    expect(text).not.toMatch(/(entra\w*|acced\w*|contin\w*|sesión|cuenta) (con|de|en) Google|con Google o/i);
    // Google solo aparece donde se explican los anuncios de las guías, y Google Wallet donde se cuentan los pagos con el móvil.
    if (name !== "privacidad" && name !== "cookies") expect(text).not.toMatch(/Google(?! Wallet)/);
    expect(text).not.toMatch(/X \(Twitter\)|Twitter|Continuar con X|con X\b|Google o X/);
  });

  it("el aviso de cookies tampoco menciona Google ni X", () => {
    const banner = readFileSync(path.resolve(process.cwd(), "src/components/legal/cookie-consent.tsx"), "utf8");
    expect(banner).not.toMatch(/Google|Twitter|con X\b|o X\b/);
  });

  it("el único correo publicado es el de contacto", () => {
    const found = new Set<string>();
    for (const markup of Object.values(html)) for (const m of markup.match(EMAIL_RE) ?? []) found.add(m);
    for (const text of Object.values(llms)) for (const m of text.match(EMAIL_RE) ?? []) found.add(m);
    for (const m of copyModules.match(EMAIL_RE) ?? []) found.add(m);
    expect([...found]).toEqual([legal.email]);
    const security = readFileSync(path.resolve(process.cwd(), "public/.well-known/security.txt"), "utf8");
    expect(security.match(EMAIL_RE)).toEqual([legal.email]);
  });
});

describe("textos legales", () => {
  it("identifican a BeneficioDiario tal como es, con su web y su correo", () => {
    for (const name of ["aviso legal", "privacidad", "términos"]) {
      expect(publicTexts[name], name).toContain(legal.ownerName);
      expect(publicTexts[name], name).toContain(legal.ownerDescription);
      expect(html[name], name).toContain(`href="${legal.ownerUrl}"`);
      expect(html[name], name).toContain(`href="mailto:${legal.email}"`);
    }
    for (const claim of [/\bS\.L\.|\bS\.A\.|sociedad limitada|aut[oó]nomo|asociaci[oó]n/i]) {
      expect(publicTexts["aviso legal"]).not.toMatch(claim);
    }
  });

  it("la privacidad dice dónde están los datos, quién los trata y cuánto duran", () => {
    const text = publicTexts.privacidad;
    for (const s of [
      "Upstash",
      "Fráncfort",
      "Vercel",
      "Brevo",
      "Sendinblue SAS",
      "Anthropic",
      "Marco de Privacidad de Datos UE-EE. UU.",
      "cláusulas contractuales tipo",
      "10 minutos",
      "30 días",
      "Agencia Española de Protección de Datos",
      "14 años",
      "Ajustes → Tus datos",
    ]) {
      expect(text).toContain(s);
    }
    expect(text).not.toMatch(/copias de seguridad se conservan/);
    expect(text).not.toMatch(/máximo de \d+ días/);
  });

  it("la política de cookies muestra exactamente el inventario", () => {
    const cookies = html.cookies;
    for (const c of [...cookieInventory, ...adCookies]) expect(cookies).toContain(c.name);
    expect(cookies).not.toContain("caudal.state");
    expect(cookies.match(/<tr class="align-top">/g)).toHaveLength(cookieInventory.length + adCookies.length);
  });

  it("los anuncios de las guías: qué exige Google que diga la privacidad y dónde no hay", () => {
    for (const name of ["privacidad", "cookies"]) {
      expect(publicTexts[name], name).toMatch(/Google y otros proveedores externos usan cookies para mostrar anuncios basados en tus visitas anteriores/);
      expect(html[name], name).toContain("https://myadcenter.google.com/");
      expect(html[name], name).toContain("https://policies.google.com/technologies/partner-sites");
    }
    expect(publicTexts["términos"]).toContain("puede mostrar publicidad, tanto en la aplicación como en las guías públicas");
    // El plan gratis lleva anuncios: «sin anuncios» solo se puede decir de los planes de pago.
    for (const [name, text] of Object.entries(publicTexts)) {
      expect(text, name).not.toMatch(/\b(app|aplicación|gratis|Velora)\b[^.]{0,40}\bsin (anuncios|publicidad)|no (muestra|tiene) (anuncios|publicidad)/i);
    }
  });

  it("los enlaces de invitación: los textos legales y la portada avisan de la comisión, y nada dice que los recomendemos", () => {
    for (const name of ["aviso legal", "términos"]) {
      expect(publicTexts[name], name).toMatch(/si te das de alta con ellos, BeneficioDiario puede recibir una comisión de esa empresa, sin coste para ti/);
    }
    expect(publicTexts["aviso legal"]).toMatch(/ni respaldo\. La única excepción es la relación con las empresas de los enlaces de invitación/);
    expect(publicTexts.privacidad).toMatch(/cuántas veces al día se pulsa cada enlace de «Links de interés»: solo el total, nunca quién lo ha pulsado/);
    expect(faq.find((f) => f.question === "¿Es asesoramiento financiero?")?.answer).toMatch(/enlace de invitación por el que BeneficioDiario puede recibir una comisión/);
    const linksPage = readFileSync(path.resolve(process.cwd(), "src/app/(app)/app/links/page.tsx"), "utf8");
    expect(`${linksPage} ${JSON.stringify(INTEREST_LINKS)}`).not.toMatch(/recomend|recommend/i);
  });

  // Lo que Google Play comprueba en el enlace de borrado: nombre de la app y de quien la publica, y una vía real para pedirlo.
  it("eliminar cuenta: nombra la app, deja pedirlo sin ella y no promete borrar lo que se conserva", () => {
    const text = publicTexts["eliminar cuenta"];
    expect(text).toContain(`tu cuenta de ${site.name}, la app de ${legal.ownerName}`);
    expect(text).toContain("No hace falta tener la app instalada");
    expect(html["eliminar cuenta"]).toContain(`href="mailto:${legal.email}"`);
    expect(html["eliminar cuenta"]).toContain(`href="${routes.login}?next=${encodeURIComponent(routes.settings)}"`);
    expect(text).toMatch(/Qué se conserva .*cuenta compartida de otra persona, sin tu nombre/);
  });

  it("los términos mantienen el aviso de que no es asesoramiento y la ley aplicable", () => {
    const text = publicTexts["términos"];
    expect(text).toMatch(/no presta asesoramiento financiero/);
    expect(text).toMatch(/ley española/);
    expect(text).toMatch(/lugar donde residas/);
    expect(text).toMatch(/código de 6 cifras/);
  });

  it("perfil: la privacidad explica qué enseña el perfil público, la foto y las invitaciones", () => {
    const text = publicTexts.privacidad;
    expect(text).toMatch(/privado por defecto/);
    expect(text).toMatch(/Tus números no se enseñan salvo que tú lo elijas/);
    expect(text).toMatch(/quien no haya iniciado sesión ve solo los nombres/);
    expect(text).toMatch(/Ningún importe, cantidad ni porcentaje/);
    expect(text).toMatch(/Nunca muestra tu correo, tus notas, las fotos de tus tickets, las direcciones ni los nombres de tus wallets/);
    expect(text).toMatch(/aunque tu perfil sea privado/);
    expect(text).toMatch(/256 × 256/);
    expect(text).toMatch(/nunca quiénes/);
    expect(text).toMatch(/no usamos cookies/);
    expect(text).toMatch(/se liberan tu dirección pública y tu código de invitación/);
    expect(text).toMatch(/Consentimiento \(art\. 6\.1\.a\), que retiras haciendo privado el perfil/);
  });

  it("perfil: los términos fijan normas de fotos y nombres, avisos, retirada, recompensas sin valor y tienda cerrada", () => {
    const text = publicTexts["términos"];
    expect(text).toMatch(/Fotos y nombres aceptables/);
    expect(text).toContain(`escríbenos a ${legal.email}`);
    expect(text).toMatch(/Podemos hacer privado un perfil, quitar su foto/);
    expect(text).toMatch(/no comprueba esos datos ni los avala/);
    expect(text).toMatch(/no es asesoramiento financiero ni una recomendación para\s+invertir/);
    expect(text).toMatch(/no tienen valor económico/);
    expect(text).toMatch(/pueden\s+cambiar o retirarse/);
    expect(text).toMatch(/la tienda aún no está abierta/);
  });
});

describe("landing", () => {
  it("el primer paso explica el acceso por código", () => {
    expect(steps[0].body).toMatch(/código de 6 cifras/);
    expect(steps[0].body).toMatch(/primera vez/);
    expect(publicTexts.landing).toContain(steps[0].body);
  });

  it("el pie presenta Velora como app de BeneficioDiario", () => {
    // El nombre va en dos tonos, como en el portal: "Beneficio" + "Diario".
    expect(publicTexts.pie).toMatch(/Una app de Beneficio ?Diario/);
    expect(html.pie).toContain(`href="${legal.ownerUrl}"`);
  });

  it("FAQPage en JSON-LD es idéntico a las preguntas visibles", () => {
    const blocks = [...html.landing.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) =>
      JSON.parse(m[1]) as unknown,
    );
    const all = blocks.flatMap((b) => (Array.isArray(b) ? b : [b])) as { "@type": string; mainEntity?: { name: string; acceptedAnswer: { text: string } }[] }[];
    const faqPage = all.find((b) => b["@type"] === "FAQPage");
    expect(faqPage?.mainEntity?.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(faq.map((f) => [f.question, f.answer]));
    for (const f of faq) expect(publicTexts.landing).toContain(f.question);
  });
});
