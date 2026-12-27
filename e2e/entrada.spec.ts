import { expect, test } from "@playwright/test";
import { freshUser } from "./fixtures";
import { STORAGE_WITHOUT_SESSION, apiSignUp, dismissCookieNotice, sendCodeAndEnter } from "./helpers";

/** Entrar en la app: los accesos de la portada, el nombre de quien entra solo con un código y la moneda. */

test.use({ storageState: STORAGE_WITHOUT_SESSION });

test("los accesos están a la vista en la portada, sin abrir el menú ni bajar", async ({ page }) => {
  await page.goto("/");
  await dismissCookieNotice(page);
  const hero = page.locator("section[aria-labelledby=hero-title]");
  const signIn = hero.getByRole("link", { name: "Entrar", exact: true });
  await expect(signIn).toHaveAttribute("href", "/login");
  for (const link of [signIn, hero.getByRole("link", { name: "Crear cuenta gratis" }), hero.getByRole("link", { name: "Ver cómo funciona" })]) {
    await expect(link).toBeInViewport({ ratio: 1 });
  }

  await apiSignUp(page.request, "portada");
  await page.reload();
  await expect(hero.getByRole("link", { name: "Abrir Velora" })).toHaveAttribute("href", "/app");
  await expect(signIn).toHaveCount(0);
});

test("el aviso de cookies no tapa los accesos en un móvil pequeño", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/");
  const gotIt = page.getByRole("button", { name: "Entendido" });
  await expect(gotIt).toBeInViewport({ ratio: 1 });
  const hero = page.locator("section[aria-labelledby=hero-title]");
  const notice = page.getByRole("region", { name: "Solo cookies necesarias" });
  // El aviso entra deslizándose: se mide cuando ya está quieto.
  for (const name of ["Crear cuenta gratis", "Entrar"]) {
    await expect
      .poll(async () => {
        const [link, box] = await Promise.all([hero.getByRole("link", { name, exact: true }).boundingBox(), notice.boundingBox()]);
        return link && box ? box.y - (link.y + link.height) : -1;
      }, { message: `«${name}» queda por encima del aviso` })
      .toBeGreaterThanOrEqual(0);
  }
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test("al cambiar de pantalla el título no queda debajo de la cabecera", async ({ page }) => {
  await apiSignUp(page.request, "titulo");
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/app");
  const title = page.locator("main h1");
  const nav = page.getByRole("navigation", { name: "Principal" });
  for (const [name, path] of [["Inversiones", "/app/inversiones"], ["Inicio", "/app"]] as const) {
    await page.evaluate(() => scrollTo({ top: 400, behavior: "instant" }));
    // Una pantalla vacía da para bajar poco, pero ya basta para tapar el título.
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(50);
    await nav.getByRole("link", { name }).filter({ visible: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(title).toBeVisible();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);
  }
});

test("en la app del móvil, con sesión no se pasa por la portada", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: STORAGE_WITHOUT_SESSION, userAgent: "Mozilla/5.0 (Linux; Android 16) ControlDiarioApp" });
  const page = await context.newPage();
  await page.goto("/");
  await expect(page).toHaveURL(/\/$/);
  await apiSignUp(context.request, "nativa");
  await page.goto("/");
  await expect(page).toHaveURL(/\/app$/);
  await context.close();
});

// Un código por proyecto (los envíos están limitados por minuto): en móvil, por el inicio; en escritorio, por Mi perfil.
test("quien entra solo con un código dice su nombre en el inicio, y también vale el de Mi perfil", async ({ page, isMobile }) => {
  const user = freshUser("sin-nombre");
  const greeting = page.getByRole("heading", { level: 1 });
  const question = page.getByLabel("¿Cómo te llamas?");
  await page.goto("/login");
  await dismissCookieNotice(page);
  await page.getByPlaceholder("nombre@correo.com").fill(user.email);
  await sendCodeAndEnter(page, user.email);
  await page.waitForURL("**/app");
  await expect(greeting).toHaveText("Hola");
  await expect(question).toBeVisible();

  if (isMobile) {
    await question.fill("Lucía Prueba");
    await page.getByRole("button", { name: "Guardar", exact: true }).click();
  } else {
    await page.goto("/app/perfil");
    await page.getByLabel("Nombre público").fill("Lucía Prueba");
    await page.getByLabel("Nombre público").press("Enter");
    await expect(page.getByText("Perfil guardado").first()).toBeVisible();
    await page.goto("/app");
  }
  await expect(greeting).toHaveText("Hola, Lucía");
  await expect(question).toHaveCount(0);
});

test("el registro con código no sigue sin el nombre", async ({ page }) => {
  await page.goto("/registro");
  await dismissCookieNotice(page);
  await page.getByPlaceholder("nombre@correo.com").fill(freshUser("registro").email);
  for (const box of await page.getByRole("checkbox").all()) await box.check();
  await page.getByRole("button", { name: "Enviar código", exact: true }).click();
  await expect(page.getByText("Escribe tu nombre.")).toBeVisible();
  await expect(page.getByLabel("Código de 6 cifras")).toHaveCount(0);
});

test("la moneda se cambia desde el inicio y lo ya apuntado conserva la suya", async ({ page }) => {
  await apiSignUp(page.request, "moneda");
  await page.goto("/app/recurrentes");
  await dismissCookieNotice(page);
  await page.getByRole("button", { name: "Añadir el primero" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Nombre").fill("Gimnasio");
  await form.getByLabel("Cuota mensual").fill("100");
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();

  await page.goto("/app");
  const currency = page.getByLabel("Moneda principal");
  await expect(currency).toHaveValue("EUR");
  await currency.selectOption("JPY");
  await expect(page.getByText("Moneda principal: Yen japonés").first()).toBeVisible();
  await page.reload();
  await expect(currency).toHaveValue("JPY");

  // Se vuelve a guardar sin tocar nada: siguen siendo 100 €, no 100 ¥.
  await page.goto("/app/recurrentes");
  const row = page.getByRole("button", { name: /Gimnasio/ });
  await expect(row).toContainText(/100,00\s€/);
  await expect(page.locator("dl")).toContainText("JPY");
  await row.click();
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();
  await page.reload();
  await expect(row).toContainText(/100,00\s€/);
});

test("cambiar la moneda de un importe ya escrito no lo multiplica por cien", async ({ page }) => {
  await apiSignUp(page.request, "yenes");
  await page.goto("/app/movimientos?nuevo=gasto");
  await dismissCookieNotice(page);
  const form = page.getByRole("dialog");
  const amount = form.locator("input[inputmode=decimal]").first();
  await amount.fill("12,50");
  await form.getByRole("button", { name: /Más opciones/ }).click();
  await form.getByLabel("Moneda").selectOption("JPY");
  await expect(amount).toHaveValue("13");
  await form.getByLabel("Moneda").selectOption("USD");
  await expect(amount).toHaveValue("13");
  await form.getByLabel("Moneda").selectOption("JPY");
  await form.getByRole("radio", { name: "Supermercado" }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();
  await expect(page.locator("main").getByRole("button", { name: /Gasto de 13\sJPY/ })).toBeVisible();
});
