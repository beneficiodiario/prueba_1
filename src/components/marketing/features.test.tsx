import { renderToStaticMarkup } from "react-dom/server";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";
import FeaturePage, { generateMetadata } from "@/app/(marketing)/funciones/[...funcion]/page";
import { GET, generateStaticParams } from "@/app/compartir/[imagen]/route";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { I18nProvider } from "@/components/i18n/provider";
import { hasScreen } from "@/features/demo/location";
import { MAX_IMPORT_ROWS } from "@/features/transactions/import/limits";
import { SUPPORTED_CURRENCIES } from "@/lib/money";
import { DIVIDENDS_PATH, FEATURE_PATHS, featureImage, featureSlug, IMPORT_PATH } from "@/lib/public-features";
import { routes, site } from "@/lib/site";
import { AllFeatures } from "./all-features";
import { featureAt, featureGroups, featuresFor, FEATURES_UPDATED } from "./features";
import { guidesFor } from "./guides";
import { buildLlmsFullTxt, buildLlmsTxt } from "./llms";
import { softwareApplicationJsonLd } from "./structured-data";

/** Resúmenes públicos de las pantallas de la aplicación: `/app/…` sin sesión. */

const request = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));
vi.mock("@/server/i18n", async () => {
  const { i18nFor } = await import("@/lib/i18n");
  return { getI18n: async () => i18nFor(request.lang) };
});

const LANGS = ["es", "en"] as const;
const propsOf = (path: string) => ({ params: Promise.resolve({ funcion: featureSlug(path).split("/") }) });

async function render(path: string, lang: "es" | "en") {
  request.lang = lang;
  return renderToStaticMarkup(<I18nProvider lang={lang}>{await FeaturePage(propsOf(path))}</I18nProvider>);
}

describe("textos", () => {
  it("cada función tiene título y descripción propios que caben en el buscador", () => {
    for (const lang of LANGS) {
      const all = [...featuresFor(lang), ...guidesFor(lang)];
      for (const key of ["title", "description", "heading"] as const) expect(new Set(all.map((page) => page[key])).size, key).toBe(all.length);
      for (const { title, description, summary, path } of featuresFor(lang)) {
        expect(title.length, title).toBeLessThanOrEqual(65);
        expect(title.endsWith(` · ${site.name}`), title).toBe(true);
        expect(description.length, `${path} ${lang}`).toBeGreaterThanOrEqual(110);
        expect(description.length, `${path} ${lang}`).toBeLessThanOrEqual(165);
        expect(summary.length, summary).toBeLessThanOrEqual(65);
      }
    }
  });

  it("en inglés dicen lo mismo: misma estructura y mismas cifras", () => {
    const shape = (lang: "es" | "en") => featuresFor(lang).map((f) => [f.path, f.can.length, f.example.rows.length, Boolean(f.example.total)]);
    expect(shape("en")).toEqual(shape("es"));
    const digits = (text: string) => text.replace(/\D/g, "");
    for (const path of FEATURE_PATHS) {
      const [es, en] = LANGS.map((lang) => featureAt(path, lang).example);
      expect(en.rows.map((row) => digits(row.value)), path).toEqual(es.rows.map((row) => digits(row.value)));
      expect(digits(en.total?.value ?? ""), path).toBe(digits(es.total?.value ?? ""));
    }
  });

  it("las cifras salen de los límites de la aplicación", () => {
    expect(JSON.stringify(featureAt(routes.transactions, "es"))).toContain(`${SUPPORTED_CURRENCIES.length} divisas`);
    expect(JSON.stringify(featureAt(routes.transactions, "en"))).toContain(`${SUPPORTED_CURRENCIES.length} currencies`);
    expect(JSON.stringify(featureAt(IMPORT_PATH, "es"))).toContain(MAX_IMPORT_ROWS.toLocaleString("de"));
  });

  it("no prometen resultados, no nombran planes de pago ni dicen que no haya anuncios", () => {
    for (const lang of LANGS) {
      const text = JSON.stringify(featuresFor(lang));
      expect(text).not.toMatch(/Investor|Autónomo|Premium|garantiza|guarantee|rentable|líder|mejor app|best app/i);
      expect(text).not.toMatch(/sin (anuncios|publicidad)|ad-free|no ads/i);
      expect(text).not.toMatch(/recomendamos|we recommend/i);
    }
    expect(featureAt(routes.links, "es").limit).toMatch(/BeneficioDiario puede recibir una comisión sin coste para ti.*No es asesoramiento/);
    expect(featureAt(routes.connections, "es").limit).toMatch(/nunca compra, vende ni mueve dinero/);
    expect(featureAt(routes.profile, "es").limit).toMatch(/sin cifras/);
    expect(featureAt(DIVIDENDS_PATH, "es").limit).toMatch(/no una declaración de impuestos/);
  });

  it("los temas de la portada las reparten todas, una vez cada una", () => {
    expect(featureGroups.flatMap((group) => group.paths).toSorted()).toEqual([...FEATURE_PATHS].toSorted());
    for (const { path, related } of featuresFor("es")) {
      expect(related.length, path).toBeGreaterThan(1);
      expect(related, path).not.toContain(path);
    }
  });

  it("solo llevan a la demo las que están en ella", () => {
    for (const { path, inDemo } of featuresFor("es")) expect(hasScreen(path), path).toBe(inDemo);
  });
});

describe("la página", () => {
  it("lleva sus metadatos, con la dirección de la pantalla y su propia imagen", async () => {
    for (const lang of LANGS) {
      request.lang = lang;
      for (const feature of featuresFor(lang)) {
        const { path, title, description, heading } = feature;
        const metadata = await generateMetadata(propsOf(path));
        const image = { url: featureImage(path, lang), alt: heading, width: 1200, height: 630 };
        expect(metadata).toMatchObject({
          title: { absolute: title },
          description,
          alternates: { canonical: path, languages: { es: path, en: path, "x-default": path } },
          openGraph: { title, description, url: path, siteName: site.name, images: [image] },
          twitter: { card: "summary_large_image", title, description, images: [image] },
        });
        expect(metadata.robots, path).toBeUndefined();
      }
    }
  });

  it("resume la función, enseña un ejemplo marcado como tal y al entrar vuelve a la pantalla", async () => {
    for (const lang of LANGS) {
      for (const { path, heading, can, example } of featuresFor(lang)) {
        const html = await render(path, lang);
        expect(html.match(/<h1[ >]/g), path).toHaveLength(1);
        for (const text of [heading, ...can, example.title]) expect(html, path).toContain(text.replaceAll("&", "&amp;"));
        expect(html).toContain(lang === "es" ? ">Ejemplo<" : ">Sample<");
        const next = `?next=${encodeURIComponent(path)}`;
        for (const to of [routes.register, routes.login]) expect(html, path).toContain(`href="${to}${next}"`);
        const blocks = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ?? "[]") as { "@type": string; url?: string; dateModified?: string }[];
        expect(blocks.map((block) => block["@type"])).toEqual(["WebPage", "Organization", "BreadcrumbList"]);
        expect(blocks[0]).toMatchObject({ url: `${site.url}${path}`, dateModified: FEATURES_UPDATED });
      }
    }
  });

  it("una función que no existe da la 404", async () => {
    await expect(FeaturePage(propsOf("/app/ajustes"))).rejects.toThrow(/404|NOT_FOUND/);
    expect(await generateMetadata(propsOf("/app/ajustes"))).toEqual({});
  });
});

describe("imagen para compartir", () => {
  const names = generateStaticParams().map((params) => params.imagen);

  it("hay una por función e idioma", () => {
    expect(names).toEqual(FEATURE_PATHS.flatMap((path) => LANGS.map((lang) => featureImage(path, lang).replace("/compartir/", ""))));
    expect(new Set(names).size).toBe(names.length);
  });

  // La del título más largo y la de más texto en el ejemplo.
  it("es un JPEG de 1200×630 que cabe en WhatsApp", async () => {
    for (const imagen of ["links-es.jpg", "asistentes-en.jpg"]) {
      const response = await GET(new Request(`${site.url}/compartir/${imagen}`), { params: Promise.resolve({ imagen }) });
      expect(response.headers.get("content-type")).toBe("image/jpeg");
      const bytes = Buffer.from(await response.arrayBuffer());
      expect(await sharp(bytes).metadata()).toMatchObject({ format: "jpeg", width: 1200, height: 630 });
      expect(bytes.length, imagen).toBeLessThan(200_000);
    }
  });
});

describe("dónde se anuncian", () => {
  it("la portada enlaza todas", () => {
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(<AllFeatures lang={lang} />);
      for (const { path, label } of featuresFor(lang)) {
        expect(html).toContain(`href="${path}"`);
        expect(html).toContain(label);
      }
    }
  });

  it("están en el sitemap y robots.txt deja leerlas, pero no el resto de la zona privada", () => {
    const urls = sitemap().map((entry) => entry.url);
    const { rules } = robots();
    expect(Array.isArray(rules)).toBe(true);
    for (const path of FEATURE_PATHS) {
      expect(urls).toContain(`${site.url}${path}`);
      for (const rule of [rules].flat()) expect(rule.allow, path).toContain(path);
    }
    for (const rule of [rules].flat()) expect(rule.disallow).toContain(routes.app);
  });

  it("y en los textos para modelos de lenguaje y los datos estructurados", () => {
    const [short, full, app] = [buildLlmsTxt(), buildLlmsFullTxt(), JSON.stringify(softwareApplicationJsonLd())];
    for (const { path, label, description, intro, can, limit, summary } of featuresFor("es")) {
      expect(short).toContain(`- [${label}](${site.url}${path}): ${description}`);
      expect(full).toContain(`${site.url}${path} `);
      for (const text of [intro, ...can, limit]) expect(full).toContain(text);
      expect(app).toContain(`${label}: ${summary}`);
    }
  });
});
