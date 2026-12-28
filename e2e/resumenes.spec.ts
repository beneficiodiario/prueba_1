import { expect, test, type Page } from "@playwright/test";
import { apiSignUp, dismissCookieNotice, STORAGE_WITHOUT_SESSION } from "./helpers";

/** `/app/…` sin sesión: el resumen público de esa pantalla, con su ficha para buscadores y para compartir. */

const attribute = (page: Page, selector: string, name = "content") => page.locator(selector).first().getAttribute(name);

test.describe("sin sesión", () => {
  test.use({ storageState: STORAGE_WITHOUT_SESSION });

  /** Las direcciones de la aplicación, tal como las anuncia el sitemap. */
  async function sharedPaths(page: Page): Promise<string[]> {
    const xml = await (await page.request.get("/sitemap.xml")).text();
    return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname).filter((path) => path.startsWith("/app/"));
  }

  test("cada enlace tiene su título, su descripción, su canónica y su imagen", async ({ page, context, baseURL }) => {
    test.slow();
    const paths = await sharedPaths(page);
    expect(paths).toEqual(expect.arrayContaining(["/app/asistentes", "/app/conexiones", "/app/movimientos/importar"]));
    for (const lang of ["es", "en"]) {
      await context.addCookies([{ name: "velora-lang", value: lang, url: baseURL }]);
      const seen = { titles: new Set<string>(), descriptions: new Set<string>(), images: new Set<string>() };
      for (const path of paths) {
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        expect(new URL(page.url()).pathname).toBe(path);
        const title = await page.title();
        const description = (await attribute(page, 'meta[name="description"]')) ?? "";
        const image = new URL((await attribute(page, 'meta[property="og:image"]')) ?? "").pathname;
        expect(await attribute(page, 'meta[property="og:title"]')).toBe(title);
        expect(await attribute(page, 'meta[property="og:description"]')).toBe(description);
        expect(new URL((await attribute(page, 'meta[property="og:url"]')) ?? "").pathname).toBe(path);
        expect(new URL((await attribute(page, 'link[rel="canonical"]', "href")) ?? "").pathname).toBe(path);
        expect(await attribute(page, 'meta[name="robots"]')).not.toContain("noindex");
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        // Nada se sale por la derecha.
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} (${lang})`).toBe(0);
        const picture = await page.request.get(image);
        expect(picture.headers()).toMatchObject({ "content-type": "image/jpeg", "cross-origin-resource-policy": "cross-origin" });
        seen.titles.add(title);
        seen.descriptions.add(description);
        seen.images.add(image);
      }
      for (const values of Object.values(seen)) expect(values.size, lang).toBe(paths.length);
    }
  });

  test("al compartirlo, quien lee la ficha no necesita ejecutar nada ni acaba en el acceso", async ({ request }) => {
    const response = await request.get("/app/asistentes?utm_source=whatsapp", { headers: { "user-agent": "WhatsApp/2.24" }, maxRedirects: 0 });
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toMatch(/<title>Pregunta por tus gastos a Claude o ChatGPT/);
    expect(html).toMatch(/property="og:image" content="[^"]*\/compartir\/asistentes-es\.jpg"/);
    expect((await request.get("/funciones/asistentes", { maxRedirects: 0 })).headers().location).toMatch(/\/app\/asistentes$/);
    // El acceso y el registro también llevan su propia ficha.
    for (const [to, title] of [["/login", "Entrar · Velora"], ["/registro", "Crear cuenta · Velora"]]) {
      const page = await (await request.get(to)).text();
      expect(page).toContain(`<title>${title}</title>`);
      expect(page).toContain(`<meta property="og:title" content="${title}"/>`);
    }
  });

  test("de la portada a una función, y de ahí a la cuenta con la pantalla abierta", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto("/");
    await dismissCookieNotice(page);
    await page.getByRole("region", { name: "Todo lo que puedes hacer" }).getByRole("link", { name: /^Objetivos/ }).click();
    await expect(page).toHaveURL(/\/app\/objetivos$/);
    await expect(page.getByRole("heading", { level: 1, name: "Ahorra para algo concreto y mira cuándo llegas" })).toBeVisible();
    const example = page.getByRole("region", { name: "Dos objetivos" });
    await expect(example.getByText("Ejemplo", { exact: true })).toBeVisible();

    // La demo abre esa misma pantalla.
    await page.getByRole("link", { name: "Verlo en la demo, sin cuenta" }).click();
    await expect(page).toHaveURL(/\/demo#\/objetivos$/);
    await expect(page.getByRole("heading", { level: 1, name: "Objetivos" })).toBeVisible();
    await page.goto("/app/objetivos");

    await page.getByRole("main").getByRole("link", { name: "Ya tengo cuenta" }).first().click();
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fobjetivos$/);
    const visitor = await page.context().browser()?.newContext({ storageState: STORAGE_WITHOUT_SESSION });
    const user = await apiSignUp(visitor!.request, "resumen");
    await visitor!.close();
    await page.getByRole("button", { name: "Entrar con contraseña" }).click();
    await page.getByPlaceholder("nombre@correo.com").fill(user.email);
    await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();

    // La misma dirección, ahora con su pantalla de verdad.
    await page.waitForURL("**/app/objetivos");
    await expect(page.getByRole("heading", { level: 1, name: "Objetivos" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ahorra para algo concreto y mira cuándo llegas" })).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("la invitación no se pierde por el camino, y el aviso de cookies sale como en el resto de lo público", async ({ page }) => {
    await page.goto("/app/conexiones?ref=abcd2345");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tus operaciones llegan solas, sin copiarlas a mano");
    await expect(page.getByRole("region", { name: "Solo cookies necesarias" })).toBeVisible();
    await dismissCookieNotice(page);
    const main = page.getByRole("main");
    await expect(main.getByRole("link", { name: "Crear cuenta gratis" }).first()).toHaveAttribute("href", "/registro?next=%2Fapp%2Fconexiones&ref=abcd2345");
    await main.getByRole("navigation", { name: "Se usa junto con" }).getByRole("link", { name: /^Carteras/ }).click();
    await expect(page).toHaveURL(/\/app\/carteras\?ref=abcd2345$/);
  });

  test("lo que no se puede compartir sigue pidiendo entrar", async ({ page }) => {
    for (const to of ["/app", "/app/ajustes", "/app/links/wise", "/app/movimientos?nuevo=gasto"]) {
      await page.goto(to);
      await expect(page, to).toHaveURL(/\/login/);
    }
  });
});

test("con la sesión iniciada, el mismo enlace abre la pantalla", async ({ page }) => {
  await page.goto("/app/asistentes");
  await expect(page.getByRole("heading", { level: 1, name: "Asistentes" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Crear cuenta gratis" })).toHaveCount(0);
  // Y desde la portada también.
  await page.goto("/");
  await page.getByRole("region", { name: "Todo lo que puedes hacer" }).getByRole("link", { name: /^Cuentas/ }).click();
  await expect(page).toHaveURL(/\/app\/cuentas$/);
  await expect(page.getByRole("heading", { level: 1, name: "Cuentas" })).toBeVisible();
});
