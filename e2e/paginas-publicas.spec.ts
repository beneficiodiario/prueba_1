import { expect, test, type Page } from "@playwright/test";
import { dismissCookieNotice, STORAGE_WITHOUT_SESSION } from "./helpers";

/** Bancos compatibles, comparativas y guías de los modelos 720 y 721, sin sesión. */
test.use({ storageState: STORAGE_WITHOUT_SESSION });

const NEW_PAGES = /^\/(bancos|comparativas|modelo-72[01])(\/|$)/;

/** Las páginas nuevas, tal como las anuncia el sitemap. */
async function publicPaths(page: Page): Promise<string[]> {
  const xml = await (await page.request.get("/sitemap.xml")).text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname).filter((path) => NEW_PAGES.test(path));
}

test("cada una tiene un solo título, descripción, canónica, idiomas y datos estructurados", async ({ page, context, baseURL }) => {
  const paths = await publicPaths(page);
  expect(paths.length).toBeGreaterThan(15);
  const internal = new Set<string>();
  for (const lang of ["es", "en"]) {
    await context.addCookies([{ name: "velora-lang", value: lang, url: baseURL }]);
    const descriptions = new Set<string>();
    for (const path of paths) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(200);
      const seen = await page.evaluate(() => {
        const attribute = (selector: string, name: string) => document.querySelector(selector)?.getAttribute(name) ?? "";
        return {
          lang: document.documentElement.lang,
          h1: document.querySelectorAll("h1").length,
          description: attribute('meta[name="description"]', "content"),
          canonical: new URL(attribute('link[rel="canonical"]', "href")).pathname,
          languages: [...document.querySelectorAll('link[rel="alternate"][hreflang]')].map((link) => link.getAttribute("hreflang")),
          robots: attribute('meta[name="robots"]', "content"),
          types: [...document.querySelectorAll('script[type="application/ld+json"]')].flatMap((script) =>
            (JSON.parse(script.textContent ?? "[]") as { "@type": string }[]).map((block) => block["@type"]),
          ),
          links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].filter((a) => a.origin === location.origin).map((a) => a.pathname),
          // Nada se sale por la derecha, ni la página ni lo que contiene.
          wide: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          outside: [...document.querySelectorAll("main :is(p, li, td, th, dd, h1, h2)")].filter((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).display !== "inline").map((el) => el.outerHTML.slice(0, 90)),
        };
      });
      expect(seen.lang, path).toMatch(new RegExp(`^${lang}`));
      expect(seen.h1, path).toBe(1);
      expect(seen.canonical).toBe(path);
      expect(seen.languages.sort(), path).toEqual(["en", "es", "x-default"]);
      expect(seen.robots, path).not.toContain("noindex");
      expect(seen.types, path).toContain("BreadcrumbList");
      expect(seen.types.some((type) => type === "Article" || type === "CollectionPage"), path).toBe(true);
      expect(seen.wide, `${path} (${lang})`).toBe(false);
      expect(seen.outside, `${path} (${lang})`).toEqual([]);
      descriptions.add(seen.description);
      for (const link of seen.links) internal.add(link);
    }
    expect(descriptions.size).toBe(paths.length);
  }
  // Ningún enlace de esas páginas está roto.
  for (const link of internal) expect((await page.request.get(link)).status(), link).toBe(200);
});

test("se llega desde el pie, las guías y las calculadoras, y de ahí al registro", async ({ page }) => {
  await page.goto("/control-de-gastos");
  await dismissCookieNotice(page);
  await page.getByRole("navigation", { name: "Más funciones" }).getByRole("link", { name: "Bancos compatibles" }).click();
  await expect(page).toHaveURL(/\/bancos$/);
  // Las trece que reconoce el importador; dos no tienen página.
  const main = page.getByRole("main");
  for (const name of ["Abanca", "BBVA", "N26", "Wise"]) await expect(main.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  await expect(main.getByText("Sabadell", { exact: true })).toBeVisible();
  await expect(main.getByRole("link", { name: /^Sabadell/ })).toHaveCount(0);

  await main.getByRole("link", { name: /^ING/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Importa tus movimientos de ING" })).toBeVisible();
  await expect(page.getByRole("list", { name: "Títulos del archivo" })).toContainText("SUBCATEGORÍA");
  await page.getByRole("link", { name: "qué hacer si el archivo no se lee bien" }).click();
  await expect(page).toHaveURL(/\/bancos#si-no-se-lee$/);
  await expect(page.getByRole("heading", { name: "Qué hacer si el archivo no se lee bien" })).toBeInViewport();

  await page.goto("/calculadoras/modelo-721");
  await page.getByRole("navigation", { name: "Más calculadoras" }).getByRole("link", { name: "Guía del modelo 721" }).click();
  await expect(page.getByRole("note")).toContainText("no asesoramiento fiscal");
  await page.getByRole("link", { name: "Comprueba si te toca con la calculadora" }).click();
  await expect(page).toHaveURL(/\/calculadoras\/modelo-721$/);

  await page.getByRole("contentinfo").getByRole("link", { name: "Comparativas" }).click();
  await expect(page.getByRole("main").getByRole("listitem")).toHaveCount(3);
  await page.getByRole("link", { name: /^Hoja de cálculo o aplicación/ }).click();
  await expect(page.getByRole("table")).toContainText("Empezar");
  await page.getByRole("main").getByRole("link", { name: "Crear cuenta gratis" }).click();
  await expect(page).toHaveURL(/\/registro/);
});

test("la invitación no se pierde al pasear y una dirección inventada da la 404", async ({ page }) => {
  await page.goto("/bancos?ref=abcd2345");
  await dismissCookieNotice(page);
  await expect(page.getByRole("main").getByRole("link", { name: /^BBVA/ })).toHaveAttribute("href", /\/bancos\/bbva\?ref=abcd2345$/);
  for (const path of ["/bancos/banco-inventado", "/bancos/sabadell", "/comparativas/otra", "/modelo-999"]) {
    expect((await page.goto(path))?.status(), path).toBe(404);
  }
});

test.describe("sin JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("se lee todo: textos, tablas, títulos de los archivos y fuentes", async ({ page }) => {
    await page.goto("/bancos/caixabank");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("list", { name: "Archivo 2" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Dónde consultar el saldo/ })).toHaveAttribute("href", /^https:\/\/www\.caixabank\.es\//);
    await page.goto("/comparativas/conectar-el-banco-o-importar-el-extracto");
    await expect(page.getByRole("table")).toBeVisible();
    await page.goto("/modelo-720");
    for (const heading of ["Quién tiene que presentarlo", "Cuándo hay que repetirlo", "Preguntas frecuentes", "De dónde sale"]) {
      await expect(page.getByRole("heading", { level: 2, name: heading })).toBeVisible();
    }
    // Nada se queda tapado ni invisible a la espera de una animación.
    const hidden = await page.evaluate(() =>
      [...document.querySelectorAll("main article :is(h1, h2, p, li, dt, dd)")].filter((el) => {
        const box = el.getBoundingClientRect();
        return box.height === 0 || Number(getComputedStyle(el).opacity) < 1;
      }).length,
    );
    expect(hidden).toBe(0);
  });
});
