import { afterEach, describe, expect, it, vi } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { serializeJsonLd } from "@/components/legal/json-ld";
import { cookieInventory, walletNetworks } from "@/components/legal/legal-data";
import { MAX_IMPORT_ROWS } from "@/features/transactions/import/limits";
import { FEATURE_PATHS } from "@/lib/public-features";
import { legal, PRODUCTION_URL, routes, site, social } from "@/lib/site";
import { bankArticlesFor } from "./banks";
import { calculatorLinks } from "./calculator-links";
import { CONSULTED } from "./calculator-sources";
import { calculatorAt, calculatorIndex, calculators, calculatorsFor } from "./calculators";
import { faq } from "./content";
import { guideLinks } from "./guide-links";
import { guides, guidesFor } from "./guides";
import { SAMPLE_ASSETS, formatUnits, simulateHolding } from "./invest-sample";
import { buildLlmsFullTxt, buildLlmsTxt } from "./llms";
import { AI_CRAWLERS } from "./seo";
import {
  breadcrumbJsonLd,
  calculatorIndexJsonLd,
  calculatorJsonLd,
  faqJsonLd,
  organizationJsonLd,
  softwareApplicationJsonLd,
  websiteJsonLd,
} from "./structured-data";

/** Bancos, comparativas y guías de los modelos, en el orden del sitemap (se comprueban en `articles.test.tsx`). */
const articlePaths = [routes.banks, ...bankArticlesFor("es").map((page) => page.path), ...Object.values(routes.comparisons), ...Object.values(routes.taxGuides)];

describe("robots", () => {
  const result = robots();
  const rules = Array.isArray(result.rules) ? result.rules : [result.rules];

  it("permite lo público y bloquea las zonas privadas para todos", () => {
    const all = rules.find((r) => r.userAgent === "*");
    expect(all?.allow).toEqual(["/", ...FEATURE_PATHS]);
    expect(all?.disallow).toEqual(expect.arrayContaining([routes.app, "/api/", "/dev/"]));
  });

  it("admite de forma explícita los rastreadores de IA con las mismas exclusiones", () => {
    const ai = rules.find((r) => Array.isArray(r.userAgent));
    expect(ai).toBeDefined();
    for (const bot of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "CCBot", "MistralAI-User"]) {
      expect(ai?.userAgent).toContain(bot);
    }
    expect(ai?.userAgent).toHaveLength(AI_CRAWLERS.length);
    expect(ai?.allow).toContain("/");
    expect(ai?.disallow).toEqual(expect.arrayContaining([routes.app, "/api/", "/dev/"]));
  });

  it("anuncia el sitemap y el host", () => {
    expect(result.sitemap).toBe(`${site.url}/sitemap.xml`);
    expect(result.host).toBe(site.url);
  });
});

describe("sitemap", () => {
  const entries = sitemap();
  const urls = entries.map((e) => e.url);

  it("incluye todas las páginas públicas y, de la zona privada, solo las que tienen resumen", () => {
    expect(urls).toEqual(
      expect.arrayContaining([`${site.url}/`, ...[...Object.values(routes.guides), ...Object.values(routes.calculators), ...articlePaths].map((p) => `${site.url}${p}`), ...Object.values(routes.legal).map((p) => `${site.url}${p}`)]),
    );
    const paths = urls.map((u) => new URL(u).pathname);
    expect(paths.filter((path) => /^\/app(\/|$)/.test(path))).toEqual([...FEATURE_PATHS]);
    expect(paths.some((path) => path.startsWith("/api") || path.startsWith("/funciones"))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("incluye la demo, y los textos para modelos de lenguaje también", () => {
    expect(urls).toContain(`${site.url}${routes.demo}`);
    for (const text of [buildLlmsTxt(), buildLlmsFullTxt()]) expect(text).toContain(`${site.url}${routes.demo}`);
  });

  it("no incluye los enlaces de los gastos divididos", () => {
    expect(urls.some((u) => u.includes(routes.sharedSplit))).toBe(false);
  });

  it("no incluye las pantallas de acceso, que son noindex", () => {
    for (const path of [routes.login, routes.register, routes.forgot, routes.reset]) {
      expect(urls).not.toContain(`${site.url}${path}`);
    }
  });

  it("cada entrada tiene fecha válida y prioridad entre 0 y 1", () => {
    for (const e of entries) {
      expect(e.lastModified).toBeInstanceOf(Date);
      expect(Number.isNaN((e.lastModified as Date).getTime())).toBe(false);
      expect(e.priority).toBeGreaterThan(0);
      expect(e.priority).toBeLessThanOrEqual(1);
    }
    expect(entries.find((e) => e.url === `${site.url}/`)?.priority).toBe(1);
  });
});

describe("páginas de funciones", () => {
  it("hay una por ruta, con título y descripción que caben en el buscador", () => {
    expect(guides.map((g) => g.path)).toEqual(Object.values(routes.guides));
    expect(new Set(guides.map((g) => g.title)).size).toBe(guides.length);
    for (const g of [...guides, ...guidesFor("en")]) {
      expect(g.title.length, g.title).toBeLessThanOrEqual(65);
      expect(g.description.length, g.path).toBeGreaterThanOrEqual(110);
      expect(g.description.length, g.path).toBeLessThanOrEqual(165);
      expect(g.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("en inglés tienen la misma estructura, y el pie usa las mismas etiquetas", () => {
    const shape = (lang: "es" | "en") =>
      guidesFor(lang).map((g) => [g.path, g.updated, g.faq.length, g.sections.map((s) => [s.paragraphs?.length, s.steps?.length, s.list?.length])]);
    expect(shape("en")).toEqual(shape("es"));
    for (const lang of ["es", "en"] as const) {
      expect(guideLinks.map((l) => [l.href, l.label[lang]])).toEqual(guidesFor(lang).map((g) => [g.path, g.label]));
    }
  });

  it("explican la importación de extractos sin prometer conexión con el banco, Norma 43 ni documentos escaneados", () => {
    for (const lang of ["es", "en"] as const) {
      const text = JSON.stringify(guidesFor(lang)[0]);
      expect(text).toMatch(lang === "es" ? /pulsa Importar movimientos/ : /press Import transactions/);
      expect(text).toContain(MAX_IMPORT_ROWS.toLocaleString(lang === "es" ? "de" : "en"));
      expect(text).toMatch(lang === "es" ? /no se conecta a tu banco/ : /doesn't connect to your bank/);
      expect(text).toMatch(lang === "es" ? /No lee Norma 43 ni documentos escaneados/ : /doesn't read Norma 43 files or scanned documents/);
      expect(text).not.toMatch(/ni lee archivos CSV|or read CSV files/);
    }
  });

  it("llms.txt las enlaza y llms-full.txt trae su contenido", () => {
    const short = buildLlmsTxt();
    const full = buildLlmsFullTxt();
    for (const g of guides) {
      expect(short).toContain(`](${site.url}${g.path})`);
      expect(full).toContain(g.intro);
      for (const s of g.sections) expect(full).toContain(`#### ${s.title}`);
    }
  });
});

describe("calculadoras", () => {
  const [index, ...paths] = Object.values(routes.calculators);

  it("hay una por ruta, con título y descripción propios que caben en el buscador", () => {
    expect(calculators.map((page) => page.path)).toEqual(paths);
    for (const lang of ["es", "en"] as const) {
      const all = [calculatorIndex[lang], ...calculatorsFor(lang), ...guidesFor(lang)];
      for (const key of ["title", "description", "heading"] as const) expect(new Set(all.map((page) => page[key])).size, key).toBe(all.length);
      for (const page of [calculatorIndex[lang], ...calculatorsFor(lang)]) {
        expect(page.title.length, page.title).toBeLessThanOrEqual(65);
        expect(page.description.length, page.title).toBeGreaterThanOrEqual(110);
        expect(page.description.length, page.title).toBeLessThanOrEqual(165);
      }
    }
    expect(() => calculatorAt("/calculadoras/otra", "es")).toThrow();
  });

  it("en inglés tienen la misma estructura y las mismas fuentes, y el pie las enlaza todas", () => {
    const shape = (lang: "es" | "en") =>
      calculatorsFor(lang).map((page) => [page.path, page.guide, page.updated, page.faq.length, page.sources.map((s) => s.url), page.sections.map((s) => [s.paragraphs?.length, s.steps?.length, s.list?.length])]);
    expect(shape("en")).toEqual(shape("es"));
    expect(calculatorLinks.map((link) => link.href)).toEqual([index, ...paths]);
  });

  it("citan fuentes oficiales con su fecha y están ligadas a una guía", () => {
    expect(CONSULTED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const page of calculators) {
      expect(Object.values(routes.guides)).toContain(page.guide);
      expect(page.sources.length).toBeGreaterThan(0);
      for (const source of page.sources) expect(new URL(source.url).hostname).toMatch(/(^|\.)(boe\.es|agenciatributaria\.gob\.es|bde\.es)$/);
    }
  });

  it("no nombran planes de pago ni prometen resultados", () => {
    for (const lang of ["es", "en"] as const) {
      const text = JSON.stringify([calculatorIndex[lang], calculatorsFor(lang)]);
      expect(text).not.toMatch(/Investor|Autónomo|Premium|\bPro\b|garantiza|guarantee/i);
    }
  });

  it("el JSON-LD describe la página y la herramienta gratuita con las mismas direcciones", () => {
    for (const page of calculators) {
      const [web, app] = calculatorJsonLd(page);
      expect(web).toMatchObject({ "@type": "WebPage", url: `${site.url}${page.path}`, dateModified: page.updated, mainEntity: { "@id": app["@id"] } });
      expect(app).toMatchObject({ "@type": "WebApplication", applicationCategory: "FinanceApplication", offers: { price: "0", priceCurrency: "EUR" } });
      expect(app).not.toHaveProperty("aggregateRating");
    }
    const list = calculatorIndexJsonLd(calculatorIndex.es, calculators, CONSULTED).mainEntity.itemListElement;
    expect(list.map((item) => [item.position, item.url])).toEqual(paths.map((path, i) => [i + 1, `${site.url}${path}`]));
  });

  it("llms.txt las enlaza y llms-full.txt trae su contenido", () => {
    const [short, full] = [buildLlmsTxt(), buildLlmsFullTxt()];
    for (const path of [index, ...paths]) expect(short).toContain(`](${site.url}${path})`);
    for (const page of calculators) {
      expect(full).toContain(page.intro);
      for (const source of page.sources) expect(full).toContain(source.label);
    }
  });
});

describe("llms.txt", () => {
  it("sigue la convención: H1, resumen en cita y secciones con enlaces", () => {
    const txt = buildLlmsTxt();
    const lines = txt.split("\n");
    expect(lines[0]).toBe(`# ${site.name}`);
    expect(lines[2].startsWith("> ")).toBe(true);
    for (const h of ["## Producto", "## Cómo funciona", "## Privacidad y seguridad", "## Legal"]) {
      expect(txt).toContain(h);
    }
    for (const path of Object.values(routes.legal)) expect(txt).toContain(`${site.url}${path}`);
    expect(txt).toContain(`${site.url}/llms-full.txt`);
  });

  it("la versión completa incluye funciones, precio, plataformas, datos y todas las preguntas", () => {
    const txt = buildLlmsFullTxt();
    for (const h of ["## Funciones", "## Precio", "## Plataformas", "## Datos y privacidad", "## Preguntas frecuentes", "## Legal"]) {
      expect(txt).toContain(h);
    }
    expect(txt).toContain("gratuito");
    expect(txt).toContain("Anthropic");
    expect(txt).toContain("CoinGecko");
    for (const item of faq) {
      expect(txt).toContain(item.question);
      expect(txt).toContain(item.answer);
    }
    expect(txt).toContain(cookieInventory[0].name);
    for (const network of walletNetworks) expect(txt).toContain(network);
    for (const source of ["Coinbase", "Binance", "Frankfurter", "Yahoo Finance"]) expect(txt).toContain(source);
    expect(txt).not.toContain("example.com");
    expect(txt).toContain(`Contacto: ${legal.email}`);
    expect(txt).toContain(legal.ownerName);
    expect(txt).toContain("Upstash");
    expect(txt).toContain("Brevo");
    expect(txt).toMatch(/código de 6 cifras/);
  });
});

describe("dominio de producción", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  /** Recarga los módulos con NODE_ENV=production y sin NEXT_PUBLIC_APP_URL. */
  async function loadForProduction() {
    vi.resetModules();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    const [siteMod, robotsMod, sitemapMod, llmsMod, ld] = await Promise.all([
      import("@/lib/site"),
      import("@/app/robots"),
      import("@/app/sitemap"),
      import("./llms"),
      import("./structured-data"),
    ]);
    return { site: siteMod.site, robots: robotsMod.default, sitemap: sitemapMod.default, llms: llmsMod, ld };
  }

  const urlsIn = (text: string) => text.match(/https?:\/\/[^\s)"'<>]+/g) ?? [];

  it("site.url es https://app.beneficiodiario.com", async () => {
    const prod = await loadForProduction();
    expect(PRODUCTION_URL).toBe("https://app.beneficiodiario.com");
    expect(prod.site.url).toBe(PRODUCTION_URL);
  });

  it("robots y sitemap usan URL absolutas del dominio definitivo", async () => {
    const prod = await loadForProduction();
    const r = prod.robots();
    expect(r.sitemap).toBe(`${PRODUCTION_URL}/sitemap.xml`);
    expect(r.host).toBe(PRODUCTION_URL);
    const urls = prod.sitemap().map((e) => e.url);
    expect(urls).toEqual([
      `${PRODUCTION_URL}/`,
      `${PRODUCTION_URL}${routes.demo}`,
      ...Object.values(routes.guides).map((p) => `${PRODUCTION_URL}${p}`),
      ...FEATURE_PATHS.map((p) => `${PRODUCTION_URL}${p}`),
      ...Object.values(routes.calculators).map((p) => `${PRODUCTION_URL}${p}`),
      ...articlePaths.map((p) => `${PRODUCTION_URL}${p}`),
      ...[routes.legal.privacy, routes.legal.terms, routes.legal.cookies, routes.legal.notice, routes.legal.deleteAccount].map((p) => `${PRODUCTION_URL}${p}`),
    ]);
  });

  it("llms.txt y llms-full.txt solo enlazan al dominio definitivo (y a la web de BeneficioDiario)", async () => {
    const prod = await loadForProduction();
    for (const txt of [prod.llms.buildLlmsTxt(), prod.llms.buildLlmsFullTxt()]) {
      const urls = urlsIn(txt);
      expect(urls.length).toBeGreaterThan(3);
      for (const u of urls) expect(u === legal.ownerUrl || u.startsWith(`${PRODUCTION_URL}/`) || u === PRODUCTION_URL).toBe(true);
      expect(txt).not.toContain("localhost");
    }
  });

  it("el JSON-LD usa el dominio definitivo", async () => {
    const prod = await loadForProduction();
    const json = JSON.stringify([
      prod.ld.websiteJsonLd(),
      prod.ld.organizationJsonLd(),
      prod.ld.softwareApplicationJsonLd(),
      prod.ld.breadcrumbJsonLd([{ name: "Inicio", path: routes.home }, { name: "Aviso legal", path: routes.legal.notice }]),
    ]);
    const urls = urlsIn(json).filter((u) => !u.startsWith("https://schema.org"));
    expect(urls.length).toBeGreaterThan(3);
    const channels: string[] = [social.telegram, social.instagram, social.youtube];
    for (const u of urls) expect(u.startsWith(PRODUCTION_URL) || u.startsWith(legal.ownerUrl) || channels.includes(u)).toBe(true);
    expect(json).toContain(`"url":"${PRODUCTION_URL}/"`);
    expect(json).not.toContain("localhost");
  });

  it("los canónicos de las páginas son rutas relativas que Next resuelve contra site.url", async () => {
    const pages = await Promise.all([
      import("@/app/(marketing)/page"),
      import("@/app/legal/aviso-legal/page"),
      import("@/app/legal/privacidad/page"),
      import("@/app/legal/cookies/page"),
      import("@/app/legal/terminos/page"),
      import("@/app/legal/eliminar-cuenta/page"),
      import("@/app/(marketing)/calculadoras/page"),
      import("@/app/(marketing)/calculadoras/hipoteca/page"),
      import("@/app/(marketing)/calculadoras/modelo-721/page"),
      import("@/app/(marketing)/calculadoras/ganancias-fifo/page"),
    ]);
    const canonicals = (await Promise.all(pages.map((p) => p.generateMetadata()))).map((m) => m.alternates?.canonical);
    expect(canonicals).toEqual([routes.home, routes.legal.notice, routes.legal.privacy, routes.legal.cookies, routes.legal.terms, routes.legal.deleteAccount, ...Object.values(routes.calculators)]);
  });
});

describe("JSON-LD", () => {
  it("escapa < para no poder cerrar la etiqueta script", () => {
    const out = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ name: "</script><script>alert(1)</script>" });
  });

  it("FAQPage refleja exactamente las preguntas visibles", () => {
    const data = faqJsonLd(faq);
    expect(data["@type"]).toBe("FAQPage");
    expect(data.mainEntity).toHaveLength(faq.length);
    data.mainEntity.forEach((q, i) => {
      expect(q.name).toBe(faq[i].question);
      expect(q.acceptedAnswer.text).toBe(faq[i].answer);
    });
  });

  it("Organization es BeneficioDiario, con su web y su correo de contacto", () => {
    const org = organizationJsonLd();
    expect(org).toMatchObject({
      "@type": "Organization",
      name: "BeneficioDiario",
      url: legal.ownerUrl,
      email: legal.email,
      contactPoint: { "@type": "ContactPoint", email: legal.email },
    });
    const json = JSON.stringify(org);
    for (const absent of ["example.com", "taxID", "vatID", "address", "telephone", "legalName"]) expect(json).not.toContain(absent);
  });

  it("SoftwareApplication Velora lo publica BeneficioDiario, es gratis y no inventa valoraciones", () => {
    const app = softwareApplicationJsonLd();
    expect(app.name).toBe(site.name);
    expect(app.publisher).toEqual({ "@id": organizationJsonLd()["@id"] });
    expect(websiteJsonLd().publisher).toEqual({ "@id": organizationJsonLd()["@id"] });
    expect(app.applicationCategory).toBe("FinanceApplication");
    expect(app.operatingSystem).toBe("iOS, Android, Web");
    expect(app.offers).toEqual({ "@type": "Offer", price: "0", priceCurrency: "EUR" });
    expect(app).not.toHaveProperty("aggregateRating");
    expect(app).not.toHaveProperty("review");
  });

  it("BreadcrumbList numera desde 1 con URL absolutas", () => {
    const data = breadcrumbJsonLd([
      { name: "Inicio", path: routes.home },
      { name: "Política de privacidad", path: routes.legal.privacy },
    ]);
    expect(data.itemListElement.map((i) => i.position)).toEqual([1, 2]);
    expect(data.itemListElement[0].item).toBe(`${site.url}/`);
    expect(data.itemListElement[1].item).toBe(`${site.url}${routes.legal.privacy}`);
  });
});

describe("ejemplo de inversión", () => {
  it("calcula unidades, valor y ganancia con precios de ejemplo", () => {
    const r = simulateHolding(10_000, { buyPriceCents: 4_000_000, nowPriceCents: 7_400_000 });
    expect(r.units).toBeCloseTo(0.0025, 10);
    expect(r.valueCents).toBe(18_500);
    expect(r.gainCents).toBe(8_500);
    expect(r.ratio).toBeCloseTo(0.85, 10);
  });

  it("muestra también pérdidas", () => {
    const r = simulateHolding(10_000, { buyPriceCents: 320_000, nowPriceCents: 288_000 });
    expect(r.valueCents).toBe(9_000);
    expect(r.gainCents).toBe(-1_000);
    expect(r.ratio).toBeCloseTo(-0.1, 10);
  });

  it("devuelve ceros con importes no válidos", () => {
    for (const v of [0, -100, Number.NaN]) {
      expect(simulateHolding(v, SAMPLE_ASSETS[0])).toEqual({ units: 0, valueCents: 0, gainCents: 0, ratio: 0 });
    }
  });

  it("la curva de ejemplo termina en el precio de hoy de cada activo", () => {
    for (const a of SAMPLE_ASSETS) {
      expect(a.path[0]).toBe(1);
      expect(a.path[a.path.length - 1]).toBeCloseTo(a.nowPriceCents / a.buyPriceCents, 6);
    }
  });

  it("formatea unidades en es-ES", () => {
    expect(formatUnits(0.0025, "BTC")).toBe("0,0025 BTC");
    expect(formatUnits(1.25, "IWDA")).toBe("1,25 IWDA");
  });
});
