import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import AvisoLegalPage from "@/app/legal/aviso-legal/page";
import CookiesPage from "@/app/legal/cookies/page";
import EliminarCuentaPage from "@/app/legal/eliminar-cuenta/page";
import PrivacidadPage from "@/app/legal/privacidad/page";
import TerminosPage from "@/app/legal/terminos/page";
import GuidePage from "@/app/(marketing)/[guia]/page";
import BankPage from "@/app/(marketing)/bancos/[banco]/page";
import BanksPage from "@/app/(marketing)/bancos/page";
import FifoPage from "@/app/(marketing)/calculadoras/ganancias-fifo/page";
import MortgagePage from "@/app/(marketing)/calculadoras/hipoteca/page";
import Form721Page from "@/app/(marketing)/calculadoras/modelo-721/page";
import CalculatorsPage from "@/app/(marketing)/calculadoras/page";
import ComparisonPage from "@/app/(marketing)/comparativas/[comparativa]/page";
import ComparisonsPage from "@/app/(marketing)/comparativas/page";
import Form720GuidePage from "@/app/(marketing)/modelo-720/page";
import Form721GuidePage from "@/app/(marketing)/modelo-721/page";
import HomePage from "@/app/(marketing)/page";
import { I18nProvider } from "@/components/i18n/provider";
import { articleAuthors } from "@/components/marketing/article-authors";
import { articleUrls } from "@/components/marketing/article-sources";
import { bankArticlesFor } from "@/components/marketing/banks";
import { comparisonsFor } from "@/components/marketing/comparisons";
import { landingContent } from "@/components/marketing/content-i18n";
import type { Lang } from "@/lib/i18n";
import { legal, routes } from "@/lib/site";
import { legalDataFor } from "./legal-data-i18n";
import { SiteFooter } from "./site-footer";

/** La versión inglesa dice lo mismo que la española: mismas secciones, listas y datos, sin español suelto. */

const request = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));
vi.mock("@/server/i18n", async () => {
  const { i18nFor } = await import("@/lib/i18n");
  return { getI18n: async () => i18nFor(request.lang) };
});

const pages: Record<string, () => ReactElement | Promise<ReactElement>> = {
  landing: () => HomePage(),
  "aviso legal": () => AvisoLegalPage(),
  privacidad: () => PrivacidadPage(),
  cookies: () => CookiesPage(),
  términos: () => TerminosPage(),
  "eliminar cuenta": () => EliminarCuentaPage(),
  pie: () => <SiteFooter />,
  calculadoras: () => CalculatorsPage(),
  hipoteca: () => MortgagePage(),
  "modelo 721": () => Form721Page(),
  "ganancias por FIFO": () => FifoPage(),
  ...Object.fromEntries(Object.values(routes.guides).map((path) => [path, () => GuidePage({ params: Promise.resolve({ guia: path.slice(1) }) })])),
  bancos: () => BanksPage(),
  ...Object.fromEntries(bankArticlesFor("en").map(({ path }) => [path, () => BankPage({ params: Promise.resolve({ banco: path.slice(`${routes.banks}/`.length) }) })])),
  comparativas: () => ComparisonsPage(),
  ...Object.fromEntries(comparisonsFor("en").map(({ path }) => [path, () => ComparisonPage({ params: Promise.resolve({ comparativa: path.slice(`${routes.comparisons.index}/`.length) }) })])),
  "guía del 720": () => Form720GuidePage(),
  "guía del 721": () => Form721GuidePage(),
};

/** Lo que va en español a propósito: menús de los bancos entre comillas, títulos de sus archivos, firmas y fuentes. */
const withoutQuotedSpanish = (markup: string) =>
  [...Object.values(articleUrls).sort((a, b) => b.length - a.length), ...articleAuthors.map((author) => author.name)]
    .reduce((text, literal) => text.replaceAll(literal, ""), markup.replaceAll("&amp;", "&"))
    .replace(/<ul translate="no"[\s\S]*?<\/ul>/g, "")
    .replace(/“[^”]*”/g, "")
    .replace(/\/(?:bancos|comparativas)(?:\/[a-z0-9-]+)?|#si-no-se-lee/g, "");

async function render(name: string, lang: Lang): Promise<string> {
  request.lang = lang;
  return renderToStaticMarkup(<I18nProvider lang={lang}>{await pages[name]()}</I18nProvider>);
}

const count = (markup: string, re: RegExp) => (markup.match(re) ?? []).length;

describe("versión inglesa", () => {
  it.each(Object.keys(pages))("%s: no queda español a la vista ni en los atributos", async (name) => {
    const markup = withoutQuotedSpanish(await render(name, "en"))
      .replaceAll("Agencia Española de Protección de Datos", "")
      // Rutas y anclas: no se traducen.
      .replace(/\/(?:legal\/eliminar-cuenta|control-de-gastos|escanear-tickets|seguimiento-de-inversiones|dividir-gastos)/g, "")
      .replace(/\/calculadoras(?:\/[a-z0-9-]+)?/g, "")
      // Las fuentes oficiales de las calculadoras están en español y sus direcciones también.
      .replace(/https:\/\/[^\s"\\]+\.(?:gob\.es|bde\.es|boe\.es)\/[^\s"\\]*/g, "")
      .replace(/\b(?:href|id|aria-labelledby|aria-describedby)="[^"]*"/g, "");
    expect(markup).not.toMatch(/[áéíóúñ¿¡«»]/i);
    expect(markup).not.toMatch(/\b(?:el|los|las|del|una|para|con|sin|gastos|cuenta|datos|hoy|Cerrar|Entrar)\b/);
  });

  it.each(["aviso legal", "privacidad", "cookies", "términos", "eliminar cuenta"])("%s: misma estructura que el original", async (name) => {
    const [es, en] = [await render(name, "es"), await render(name, "en")];
    const ids = (markup: string) => [...markup.matchAll(/<section id="([^"]+)"/g)].map((m) => m[1]);
    expect(ids(en)).toEqual(ids(es));
    for (const tag of [/<li[ >]/g, /<tr[ >]/g, /<h3[ >]/g, /<strong>/g, /mailto:/g]) expect(count(en, tag), String(tag)).toBe(count(es, tag));
    expect(en).toContain("the Spanish version prevails");
    expect(es).not.toContain("the Spanish version prevails");
    expect(en).toContain(`dateTime="${legal.lastUpdated}"`);
  });

  it("los datos legales y los textos de la landing tienen las mismas entradas", () => {
    const [es, en] = [legalDataFor("es"), legalDataFor("en")];
    expect(en.infrastructureProviders.map((p) => [p.name, p.outsideEea])).toEqual(es.infrastructureProviders.map((p) => [p.name, p.outsideEea]));
    for (const key of ["cookieInventory", "adCookies"] as const) expect(en[key].map((c) => c.name)).toEqual(es[key].map((c) => c.name));
    for (const key of ["storedData", "marketDataSources", "walletNetworks", "chainDataSources"] as const) {
      expect(en[key], key).toHaveLength(es[key].length);
    }
    const [landingEs, landingEn] = [landingContent("es"), landingContent("en")];
    for (const key of ["pillars", "steps", "privacyPoints", "faq"] as const) expect(landingEn[key], key).toHaveLength(landingEs[key].length);
  });

  it("el JSON-LD de la portada va en el idioma que se ve", async () => {
    for (const lang of ["es", "en"] as const) {
      const markup = await render("landing", lang);
      const json = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/.exec(markup)?.[1] ?? "";
      const blocks = JSON.parse(json) as { "@type": string; inLanguage?: string; mainEntity?: { name: string }[] }[];
      expect(blocks.find((b) => b["@type"] === "WebSite")?.inLanguage).toBe(lang === "en" ? "en-GB" : "es-ES");
      expect(blocks.find((b) => b["@type"] === "FAQPage")?.mainEntity?.map((q) => q.name)).toEqual(landingContent(lang).faq.map((f) => f.question));
    }
  });
});
