import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import BanksPage, { generateMetadata as banksMetadata } from "@/app/(marketing)/bancos/page";
import BankPage, { generateMetadata as bankMetadata } from "@/app/(marketing)/bancos/[banco]/page";
import ComparisonsPage, { generateMetadata as comparisonsMetadata } from "@/app/(marketing)/comparativas/page";
import ComparisonPage, { generateMetadata as comparisonMetadata } from "@/app/(marketing)/comparativas/[comparativa]/page";
import Form720Page, { generateMetadata as form720Metadata } from "@/app/(marketing)/modelo-720/page";
import Form721Page, { generateMetadata as form721Metadata } from "@/app/(marketing)/modelo-721/page";
import { I18nProvider } from "@/components/i18n/provider";
import { bankFormatOf, RECOGNISED_BANKS } from "@/features/transactions/import/banks";
import { MAX_IMPORT_ROWS } from "@/features/transactions/import/limits";
import type { Lang } from "@/lib/i18n";
import { routes, site } from "@/lib/site";
import { MAX_TRANSACTIONS_PER_USER } from "@/server/transactions";
import { articleLinks } from "./article-links";
import { articleUrls, ARTICLES_CONSULTED } from "./article-sources";
import type { Article, ArticleIndexText } from "./article-types";
import { bankArticlesFor, bankEntries, bankIndex, bankNotesEs, findBankArticle } from "./banks";
import { bankNotesEn } from "./banks-en";
import { calculatorIndex, calculatorsFor } from "./calculators";
import { comparisonIndex, comparisonsFor, findComparison } from "./comparisons";
import { guidesFor } from "./guides";
import { buildLlmsFullTxt, buildLlmsTxt } from "./llms";
import { articlesFor, readMore, relatedPages } from "./public-pages";
import { taxGuideAt, taxGuidesFor } from "./tax-guides";

/** Bancos compatibles, comparativas y guías de los modelos 720 y 721. */

const request = vi.hoisted(() => ({ lang: "es" as "es" | "en" }));
vi.mock("@/server/i18n", async () => {
  const { i18nFor } = await import("@/lib/i18n");
  return { getI18n: async () => i18nFor(request.lang) };
});

const LANGS = ["es", "en"] as const;
const indexes = (lang: Lang): (ArticleIndexText & { path: string })[] => [
  { ...bankIndex[lang], path: routes.banks },
  { ...comparisonIndex[lang], path: routes.comparisons.index },
];
const last = (path: string) => path.split("/").at(-1) ?? "";

/** Cada dirección con su página y sus metadatos, como las sirve Next. */
const pages: Record<string, { render: () => Promise<ReactElement>; metadata: () => ReturnType<typeof banksMetadata> }> = {
  [routes.banks]: { render: BanksPage, metadata: banksMetadata },
  [routes.comparisons.index]: { render: ComparisonsPage, metadata: comparisonsMetadata },
  [routes.taxGuides.form720]: { render: Form720Page, metadata: form720Metadata },
  [routes.taxGuides.form721]: { render: Form721Page, metadata: form721Metadata },
  ...Object.fromEntries(
    bankArticlesFor("es").map(({ path }) => {
      const props = { params: Promise.resolve({ banco: last(path) }) };
      return [path, { render: () => BankPage(props), metadata: () => bankMetadata(props) }];
    }),
  ),
  ...Object.fromEntries(
    comparisonsFor("es").map(({ path }) => {
      const props = { params: Promise.resolve({ comparativa: last(path) }) };
      return [path, { render: () => ComparisonPage(props), metadata: () => comparisonMetadata(props) }];
    }),
  ),
};

async function markup(path: string, lang: Lang): Promise<string> {
  request.lang = lang;
  return renderToStaticMarkup(<I18nProvider lang={lang}>{await pages[path].render()}</I18nProvider>);
}

const known = new Set<string>([
  routes.home,
  routes.register,
  routes.login,
  routes.demo,
  ...Object.values(routes.guides),
  ...Object.values(routes.calculators),
  ...Object.keys(pages),
]);

describe("bancos compatibles", () => {
  it("salen del importador: cada entidad que reconoce está en el índice, con página o con una nota", () => {
    for (const lang of LANGS) {
      const entries = bankEntries(lang);
      expect(entries.map(({ name }) => name).sort()).toEqual(RECOGNISED_BANKS.map(({ name }) => name).sort());
      for (const { name, page, note } of entries) expect(Boolean(page) !== Boolean(note), name).toBe(true);
    }
  });

  it("ninguna página ni nota habla de una entidad que el importador no reconoce", () => {
    const names = RECOGNISED_BANKS.map(({ name }) => name);
    for (const lang of LANGS) {
      for (const page of bankArticlesFor(lang)) {
        expect(names).toContain(page.bank);
        expect(page.path).toBe(`${routes.banks}/${page.bank.toLowerCase()}`);
      }
    }
    for (const name of [...Object.keys(bankNotesEs), ...Object.keys(bankNotesEn)]) expect(names).toContain(name);
  });

  it("los títulos que se enseñan son los que el importador reconoce de verdad", () => {
    for (const { name, headers } of RECOGNISED_BANKS) {
      expect(headers.length).toBeGreaterThan(0);
      for (const titles of headers) {
        const found = bankFormatOf(titles, null) ?? bankFormatOf(titles, "Movimientos de tu cuenta");
        expect(found?.bank, titles.join(", ")).toBe(name);
      }
    }
  });

  it("todas avisan de que no se ha probado con extractos reales y de que no hay acuerdo con el banco", async () => {
    for (const { path, bank } of bankArticlesFor("es")) {
      const [es, en] = [await markup(path, "es"), await markup(path, "en")];
      expect(es).toContain(`No lo hemos probado con un extracto real de ${bank}`);
      expect(es).toContain(`no tiene relación ni acuerdo con ${bank}`);
      expect(en).toMatch(new RegExp(`haven(&#x27;|')t tested it with a real ${bank} statement`));
      expect(en).toContain(`has no relationship or agreement with ${bank}`);
      for (const html of [es, en]) expect(html).toContain(`href="${routes.banks}#si-no-se-lee"`);
    }
    expect(await markup(routes.banks, "es")).toContain('id="si-no-se-lee"');
  });

  it("no hay página para una dirección inventada", () => {
    expect(findBankArticle("sabadell", "es")).toBeUndefined();
    expect(findBankArticle("banco-inventado", "es")).toBeUndefined();
    expect(findComparison("otra", "es")).toBeUndefined();
    expect(() => taxGuideAt("/modelo-999", "es")).toThrow();
  });
});

describe("contenido", () => {
  it("título, descripción y encabezado son propios de cada página y caben en el buscador", () => {
    for (const lang of LANGS) {
      const mine = [...indexes(lang), ...articlesFor(lang)];
      const all = [...mine, calculatorIndex[lang], ...calculatorsFor(lang), ...guidesFor(lang)];
      for (const key of ["title", "description", "heading"] as const) expect(new Set(all.map((page) => page[key])).size, key).toBe(all.length);
      for (const page of mine) {
        expect(page.title.length, page.title).toBeLessThanOrEqual(65);
        expect(page.description.length, page.title).toBeGreaterThanOrEqual(110);
        expect(page.description.length, page.title).toBeLessThanOrEqual(165);
        expect(page.updated).toBe(ARTICLES_CONSULTED);
      }
    }
    expect(ARTICLES_CONSULTED).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("en inglés tienen la misma estructura, los mismos enlaces y las mismas cifras", () => {
    const sections = (page: ArticleIndexText) =>
      page.sections.map((s) => [s.id, s.paragraphs?.length, s.steps?.length, s.list?.length, s.table?.rows.length, s.after?.length]);
    const shape = (lang: Lang) => [
      ...indexes(lang).map((page) => [page.path, page.faq.length, sections(page)]),
      ...articlesFor(lang).map((page) => [page.path, page.faq.length, sections(page), page.related, page.sources.map((s) => new URL(s.url).hostname.split(".").slice(-2))]),
    ];
    expect(shape("en")).toEqual(shape("es"));
    // Los importes de los modelos, sin contar el formato: 50.000 € y €50,000 son lo mismo.
    const figures = (page: Article) => (JSON.stringify([page.sections, page.faq]).match(/\d[\d.,]*/g) ?? []).map((n) => n.replace(/[.,]/g, "")).sort();
    for (const [i, page] of taxGuidesFor("es").entries()) expect(figures(taxGuidesFor("en")[i])).toEqual(figures(page));
  });

  it("los límites que se dicen son los del código", () => {
    for (const [lang, locale] of [["es", "de"], ["en", "en"]] as const) {
      expect(JSON.stringify(bankIndex[lang])).toContain(MAX_IMPORT_ROWS.toLocaleString(locale));
      const spreadsheet = JSON.stringify(comparisonsFor(lang)[0]);
      for (const limit of [MAX_TRANSACTIONS_PER_USER, MAX_IMPORT_ROWS]) expect(spreadsheet).toContain(limit.toLocaleString(locale));
    }
  });

  it("no nombran planes de pago, ni funciones que no existen, ni prometen resultados", () => {
    for (const lang of LANGS) {
      const text = JSON.stringify([indexes(lang), articlesFor(lang), bankNotesEs, bankNotesEn]);
      expect(text).not.toMatch(/Investor|Premium|\bPro\b|garantiza|guarantee|rentab|referente|\bel mejor\b|\bthe best\b|gana dinero|gratis para siempre|free forever/i);
      expect(text).not.toMatch(/\bMCP\b|widget|asistente|assistant|cierre del mes|month-end/i);
    }
  });

  it("los modelos citan la norma y la Agencia Tributaria, y cada banco, su propia ayuda", () => {
    for (const page of taxGuidesFor("es")) {
      const hosts = page.sources.map((source) => new URL(source.url).hostname);
      expect(hosts).toContain("www.boe.es");
      expect(hosts).toContain("sede.agenciatributaria.gob.es");
      for (const host of hosts) expect(host).toMatch(/(^|\.)(boe\.es|agenciatributaria\.gob\.es|curia\.europa\.eu)$/);
    }
    for (const { sources, bank } of bankArticlesFor("es")) {
      expect(sources.length).toBeGreaterThan(0);
      for (const source of sources) expect(new URL(source.url).hostname).toContain(bank.toLowerCase());
    }
    for (const page of [...articlesFor("es"), ...articlesFor("en")]) for (const source of page.sources) expect(Object.values(articleUrls)).toContain(source.url);
  });

  it("se enlazan entre sí, con las guías y con las calculadoras, y nunca consigo mismas", () => {
    for (const lang of LANGS) {
      for (const page of articlesFor(lang)) {
        expect(page.related).not.toContain(page.path);
        expect(new Set(page.related).size).toBe(page.related.length);
        expect(relatedPages(page.related, lang)).toHaveLength(page.related.length);
      }
      expect(readMore(routes.guides.expenses, lang).map(({ path }) => path)).toContain(routes.banks);
      expect(readMore(routes.calculators.form721, lang).map(({ path }) => path)).toContain(routes.taxGuides.form721);
      expect(readMore(routes.calculators.mortgage, lang)).toEqual([]);
      expect(articleLinks.map(({ href, label }) => ({ path: href, label: label[lang] }))).toEqual(relatedPages(articleLinks.map(({ href }) => href), lang));
    }
    expect(() => relatedPages(["/otra"], "es")).toThrow();
  });

  it("llms.txt las enlaza todas y llms-full.txt trae su contenido", () => {
    const [short, full] = [buildLlmsTxt(), buildLlmsFullTxt()];
    for (const path of Object.keys(pages)) expect(short).toContain(`](${site.url}${path})`);
    for (const page of articlesFor("es")) {
      expect(full).toContain(page.intro);
      for (const section of page.sections) expect(full).toContain(`#### ${section.title}`);
      for (const source of page.sources) expect(full).toContain(source.label);
    }
    for (const { name } of RECOGNISED_BANKS) for (const text of [short, full]) expect(text).toContain(name);
  });
});

describe.each(LANGS)("páginas (%s)", (lang) => {
  it.each(Object.keys(pages))("%s", async (path) => {
    const html = await markup(path, lang);
    const expected = [...indexes(lang), ...articlesFor(lang)].find((page) => page.path === path);

    // Un solo h1 y sin saltos de nivel.
    const levels = [...html.matchAll(/<h([1-6])[ >]/g)].map((m) => Number(m[1]));
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    levels.forEach((level, i) => expect(level - (levels[i - 1] ?? 0)).toBeLessThanOrEqual(1));
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);

    // Enlaces internos: solo a direcciones que existen.
    const links = [...html.matchAll(/ href="(\/[^"]*)"/g)].map((m) => m[1].split(/[?#]/)[0]);
    expect(links).toContain(routes.register);
    for (const link of links) expect(known, link).toContain(link);
    for (const [, href] of html.matchAll(/ href="(http[^"]+)"/g)) expect(Object.values(articleUrls)).toContain(href.replaceAll("&amp;", "&"));

    // Metadatos: descripción propia, canónica y los dos idiomas.
    const metadata = await pages[path].metadata();
    expect(metadata).toMatchObject({
      title: { absolute: expected?.title },
      description: expected?.description,
      alternates: { canonical: path, languages: { es: path, en: path, "x-default": path } },
      openGraph: { url: path, title: expected?.title },
    });

    // Datos estructurados: los mismos textos que se ven.
    const json = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    const blocks = JSON.parse(json) as Record<string, unknown>[];
    const types = blocks.map((block) => block["@type"]);
    expect(new Set(types).size).toBe(types.length);
    expect(types).toEqual(expect.arrayContaining(["Organization", "BreadcrumbList"]));
    const main = blocks.find((block) => block["@type"] === "Article" || block["@type"] === "CollectionPage");
    expect(main).toMatchObject({ url: `${site.url}${path}`, description: expected?.description, dateModified: ARTICLES_CONSULTED, inLanguage: lang === "en" ? "en-GB" : "es-ES" });
    if (main?.["@type"] === "Article") {
      expect(main.headline).toBe(expected?.heading);
      expect((main.author as { name: string }[]).map(({ name }) => name)).toEqual(["Sergio Olmo", "Javier Rodríguez"]);
    }
    const questions = blocks.find((block) => block["@type"] === "FAQPage")?.mainEntity as { name: string }[] | undefined;
    expect(questions?.map(({ name }) => name) ?? []).toEqual(expected?.faq.map((item) => item.question));
  });
});
