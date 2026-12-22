import { expect, test, type Page } from "@playwright/test";
import { fakeAds, STORAGE_WITHOUT_SESSION } from "./helpers";

/** Anuncios de las guías: solo ahí, solo sin sesión y sin dejar rastro al salir. */

const GUIDE = "/control-de-gastos";
const unit = (page: Page) => page.getByRole("complementary", { name: "Anuncios" });

/** Avisos del navegador sobre la política de seguridad. */
function cspErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (/Content.Security.Policy|Refused to/i.test(message.text())) errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

test.describe("sin sesión", () => {
  test.use({ storageState: STORAGE_WITHOUT_SESSION });

  test("la guía muestra un bloque rotulado y no duplica el aviso de cookies", async ({ page }) => {
    const errors = cspErrors(page);
    const requests = await fakeAds(page);
    await page.goto(GUIDE);
    await expect(unit(page)).toBeVisible();
    await expect(unit(page).getByTitle("Anuncio de prueba")).toBeVisible();
    expect(requests).toHaveLength(1);
    expect(requests[0]).toContain("client=ca-pub-9078026717479448");
    // El aviso propio sale a los 0,8 s en las demás páginas; aquí pregunta el mensaje de los anuncios.
    await page.waitForTimeout(1_500);
    await expect(page.getByRole("button", { name: "Entendido" })).toBeHidden();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test("sin anuncio que mostrar, el hueco desaparece", async ({ page }) => {
    await fakeAds(page, "unfilled");
    await page.goto(GUIDE);
    await expect(page.locator('ins[data-ad-status="unfilled"]')).toBeAttached();
    await expect(page.locator(".guide-unit")).toBeHidden();
  });

  test("con un bloqueador de anuncios tampoco queda una caja vacía", async ({ page }) => {
    await page.route(/googlesyndication\.com/, (route) => route.abort("blockedbyclient"));
    await page.goto(GUIDE);
    await expect(page.locator(".guide-unit")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });

  test("la elección sobre los anuncios se cambia desde el pie", async ({ page }) => {
    await fakeAds(page);
    await page.goto(GUIDE);
    await expect(unit(page)).toBeVisible();
    await page.getByRole("button", { name: "Preferencias de cookies" }).click();
    await page.getByRole("button", { name: "Cambiar mi elección" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-ad-choices", "open");
  });

  test("al salir de la guía el script no sigue vivo, y al entrar desde otra página sí carga", async ({ page }) => {
    const errors = cspErrors(page);
    const requests = await fakeAds(page);
    await page.goto("/");
    expect(requests).toEqual([]);
    await page.getByRole("contentinfo").getByRole("link", { name: "Control de gastos" }).click();
    await expect(page).toHaveURL(new RegExp(`${GUIDE}$`));
    await expect(unit(page).getByTitle("Anuncio de prueba")).toBeVisible();

    await page.getByRole("contentinfo").getByRole("link", { name: "Entrar", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByPlaceholder("nombre@correo.com")).toBeVisible();
    expect(await page.evaluate(() => "adsbygoogle" in window)).toBe(false);
    expect(requests).toHaveLength(1);
    expect(errors).toEqual([]);
  });

  test("ninguna otra página pública pide nada a la red de anuncios", async ({ page }) => {
    const requests = await fakeAds(page);
    for (const path of ["/", "/login", "/registro", "/legal/cookies", "/legal/privacidad"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
    }
    expect(requests).toEqual([]);
  });
});

test("con la sesión iniciada no se carga ningún anuncio, ni en la guía ni en la app", async ({ page }) => {
  const requests = await fakeAds(page);
  for (const path of [GUIDE, "/app"]) {
    const response = await page.goto(path);
    expect(response?.headers()["content-security-policy"]).toContain("default-src 'self'");
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    await expect(page.locator("ins.adsbygoogle")).toHaveCount(0);
  }
  expect(requests).toEqual([]);
});
