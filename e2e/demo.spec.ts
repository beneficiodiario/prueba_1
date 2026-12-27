import { expect, test, type Locator, type Page } from "@playwright/test";
import { STORAGE_WITHOUT_SESSION } from "./helpers";

/** La demo pública: la aplicación con datos inventados, sin sesión y sin que nada salga de la página. */

const amount = (page: Page): Locator => page.getByRole("dialog").locator('input[inputmode="decimal"]').first();
const heading = (page: Page): Locator => page.getByRole("main").getByRole("heading", { level: 1 });

/** Céntimos de un importe pintado («+534,56 €»). */
async function cents(locator: Locator): Promise<number> {
  const text = (await locator.innerText()).replace(/[^\d,-]/g, "");
  return Math.round(Number(text.replace(",", ".")) * 100);
}

/** Tarjeta del inicio que lleva a esa pantalla y enseña su importe. */
const figure = (page: Page, name: string): Locator =>
  page.getByRole("region", { name: "Patrimonio neto, hoy" }).getByRole("link").filter({ hasText: name }).getByText("€");

/** Lo que puede pedir: la propia página y los ficheros que la pintan. Cualquier otra petición se apunta. */
function forbiddenRequests(page: Page): string[] {
  const found: string[] = [];
  page.context().on("request", (request) => {
    const url = new URL(request.url());
    if (!url.protocol.startsWith("http")) return;
    // Al recargar, la página la trae el service worker.
    const isPage = url.pathname === "/demo" && (request.resourceType() === "document" || request.serviceWorker() !== null);
    const isAsset = /^\/(_next\/static|brand|icons|chains)\/|^\/(sw\.js|manifest\.webmanifest|offline\.html|favicon\.ico|icon\.png|apple-icon\.png)$/.test(url.pathname);
    const isLocal = url.hostname === "localhost" || url.origin === new URL(page.url()).origin;
    if (request.method() !== "GET" || !isLocal || !(isPage || isAsset)) found.push(`${request.method()} ${request.url()}`);
  });
  return found;
}

function pageErrors(page: Page): string[] {
  const found: string[] = [];
  page.on("pageerror", (error) => found.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") found.push(message.text());
  });
  return found;
}

const SCREENS = [
  ["", "Prueba Velora sin crear cuenta"],
  ["movimientos", "Movimientos"],
  ["movimientos?etiqueta=amigos&periodo=90d", "Movimientos"],
  ["recurrentes", "Recurrentes"],
  ["agenda", "Agenda"],
  ["agenda?vista=mes", "Agenda"],
  ["objetivos", "Objetivos"],
  ["objetivos/viaje", "Viaje de verano"],
  ["cuentas", "Cuentas"],
  ["cuentas/casa", "Casa"],
  ["inversiones", "Inversiones"],
  ["inversiones/world", "ETF MSCI World"],
  ["inversiones/cobros", "Dividendos e intereses"],
  ["inmuebles", "Inmuebles"],
  ["inmuebles/playa", "Piso en la playa"],
  ["dividir", "Dividir gastos"],
  ["carteras", "Carteras"],
] as const;

test.describe("sin cuenta", () => {
  test.use({ storageState: STORAGE_WITHOUT_SESSION });

  test("se recorre entera sin pedir nada al servidor, sin cookies y con el aviso siempre a la vista", async ({ page, context }) => {
    const requests = forbiddenRequests(page);
    const errors = pageErrors(page);
    const response = await page.goto("/demo");
    expect(response?.status()).toBe(200);
    expect(response?.headers()["set-cookie"]).toBeUndefined();
    await expect(page).toHaveTitle("Demo de Velora: pruébala sin registrarte");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/demo$/);
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);

    const notice = page.getByRole("note").filter({ hasText: "Demo" });
    for (const [to, title] of SCREENS) {
      await page.goto(`/demo#/${to}`);
      await expect(heading(page), to).toHaveText(title);
      await expect(notice, to).toBeInViewport();
      await expect(notice.getByRole("link", { name: "Crear cuenta" }), to).toHaveAttribute("href", "/registro");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, to).toBeLessThanOrEqual(1);
    }
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(notice).toBeInViewport();
    expect(errors).toEqual([]);
    expect(requests).toEqual([]);
    expect(await context.cookies()).toEqual([]);
  });

  test("un gasto de prueba cambia los totales y al recargar vuelve todo al principio", async ({ page }) => {
    const requests = forbiddenRequests(page);
    await page.goto("/demo");
    const balance = await cents(figure(page, "Balance del mes"));
    const accounts = await cents(figure(page, "Cuentas"));

    await page.getByRole("main").getByRole("link", { name: "Apuntar un gasto" }).click();
    const dialog = page.getByRole("dialog");
    await amount(page).fill("12,34");
    await dialog.getByRole("radio", { name: /Supermercado/ }).click();
    await dialog.getByPlaceholder("Ej.: Mercadona").fill("Gasto de la prueba");
    await dialog.getByRole("button", { name: "Guardar gasto" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: /Gasto de la prueba/ }).first()).toContainText("12,34");

    await page.goto("/demo#/");
    await expect.poll(() => cents(figure(page, "Balance del mes"))).toBe(balance - 12_34);
    // El formulario propone la cuenta de siempre: también baja su saldo.
    await expect.poll(() => cents(figure(page, "Cuentas"))).toBe(accounts - 12_34);

    await page.reload();
    await expect.poll(() => cents(figure(page, "Balance del mes"))).toBe(balance);
    await page.goto("/demo#/movimientos");
    await expect(heading(page)).toHaveText("Movimientos");
    await expect(page.getByRole("button", { name: /Gasto de la prueba/ })).toHaveCount(0);
    expect(requests).toEqual([]);
  });

  test("se cambia de mes, se filtra y se vuelve atrás como en la aplicación", async ({ page }) => {
    await page.goto("/demo#/movimientos");
    await page.getByRole("button", { name: /mes anterior/i }).first().click();
    await expect(page).toHaveURL(/#\/movimientos\?mes=\d{4}-\d{2}$/);
    await page.goto("/demo#/cuentas");
    await page.getByRole("main").getByRole("link", { name: /Casa/ }).first().click();
    await expect(heading(page)).toHaveText("Casa");
    await page.goBack();
    await expect(heading(page)).toHaveText("Cuentas");
    await page.goBack();
    await expect(heading(page)).toHaveText("Movimientos");
    await expect(page).toHaveURL(/mes=/);
  });

  test("marcar pagado lo que deben cambia lo que falta por cobrar", async ({ page }) => {
    const requests = forbiddenRequests(page);
    await page.goto("/demo#/dividir");
    const unpaid = page.getByRole("main").getByRole("checkbox", { checked: false });
    await expect(unpaid.first()).toBeVisible();
    const before = await unpaid.count();
    expect(before).toBeGreaterThan(0);
    await unpaid.first().click();
    await expect(unpaid).toHaveCount(before - 1);
    expect(requests).toEqual([]);
  });

  test("confirmar un cargo pendiente lo apunta, baja su cuenta y sale en la agenda", async ({ page }) => {
    await page.goto("/demo");
    const accounts = await cents(figure(page, "Cuentas"));
    await page.goto("/demo#/recurrentes");
    await page.getByRole("main").getByRole("button", { name: "Apuntar cargo" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Importe de esta vez").fill("30");
    await sheet.getByRole("button", { name: "Apuntar", exact: true }).click();
    await expect(sheet).toBeHidden();
    await page.goto("/demo#/agenda");
    await expect(page.getByRole("main").getByRole("button", { name: /Gimnasio/ })).toContainText("Apuntado");
    await page.goto("/demo#/");
    await expect.poll(() => cents(figure(page, "Cuentas"))).toBe(accounts - 30_00);
  });

  test("lo que no se puede hacer lo dice con un texto, sin abrir formularios que no guardarían", async ({ page }) => {
    const requests = forbiddenRequests(page);
    for (const [to, name] of [
      ["cuentas", "Nueva"],
      ["inversiones", "Añadir inversión"],
      ["inversiones/cobros", "Apuntar cobro"],
      ["inmuebles", "Añadir"],
    ] as const) {
      await page.goto(`/demo#/${to}`);
      await page.getByRole("main").getByRole("button", { name, exact: true }).first().click();
      await expect(page.getByText("Esto no se puede hacer en la demo. En tu cuenta, sí.").first(), to).toBeVisible();
      await expect(page.getByRole("dialog"), to).toHaveCount(0);
      await page.reload();
    }
    expect(requests).toEqual([]);
  });

  test("se maneja con el teclado", async ({ page }) => {
    await page.goto("/demo");
    await expect(heading(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Saltar al contenido" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(heading(page)).toHaveText("Prueba Velora sin crear cuenta");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("main").getByRole("link", { name: "Apuntar un gasto" })).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog").getByRole("textbox", { name: "Importe" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(heading(page)).toHaveText("Movimientos");
  });

  test("en inglés, sin guardar el idioma", async ({ page, context }) => {
    const requests = forbiddenRequests(page);
    await page.goto("/demo");
    await page.getByRole("button", { name: "Switch to English" }).filter({ visible: true }).click();
    await expect(heading(page)).toHaveText("Try Velora without an account");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.goto("/demo#/movimientos");
    await expect(heading(page)).toHaveText("Transactions");
    await expect(page.getByRole("main").getByText("Weekly shop").first()).toBeVisible();
    expect(await context.cookies()).toEqual([]);
    expect(requests).toEqual([]);
  });

  test("la zona privada sigue pidiendo la sesión", async ({ page }) => {
    await page.goto("/demo");
    for (const to of ["/app", "/app/ejemplo", "/app/movimientos", "/app/cuentas/casa"]) {
      await page.goto(to);
      await expect(page, to).toHaveURL(/\/login/);
    }
  });

  test("la portada, las guías y el pie llevan a ella por detrás del registro", async ({ page }) => {
    await page.goto("/");
    const hero = page.getByRole("region", { name: /flujo/ });
    await expect(hero.getByRole("link", { name: "Crear cuenta gratis" })).toBeVisible();
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Demo sin registro" })).toHaveAttribute("href", "/demo");
    await hero.getByRole("link", { name: "Probar la demo sin crear cuenta" }).click();
    await expect(page).toHaveURL(/\/demo$/);
    await expect(heading(page)).toHaveText("Prueba Velora sin crear cuenta");
  });
});

test("con la sesión iniciada funciona igual y no toca sus datos", async ({ page, context }) => {
  const requests = forbiddenRequests(page);
  const cookies = await context.cookies();
  await page.goto("/demo#/movimientos?nuevo=gasto");
  const name = `Solo en la demo ${Date.now().toString(36)}`;
  const dialog = page.getByRole("dialog");
  await amount(page).fill("5");
  await dialog.getByRole("radio", { name: /Supermercado/ }).click();
  await dialog.getByPlaceholder("Ej.: Mercadona").fill(name);
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: new RegExp(name) }).first()).toBeVisible();
  // Nada de quien tiene la sesión sale en la página.
  await expect(page.getByText("Ana Prueba")).toHaveCount(0);
  expect(requests).toEqual([]);
  expect(await context.cookies()).toEqual(cookies);

  await page.goto(`/app/movimientos?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole("heading", { level: 1, name: "Movimientos" })).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(name) })).toHaveCount(0);
});
