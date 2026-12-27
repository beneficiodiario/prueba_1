import { expect, test, type APIRequestContext, type BrowserContext, type Page } from "@playwright/test";
import { apiSignUp } from "./helpers";

/** Pagos con el móvil: conectar un iPhone, recibir pagos por la dirección pública, corregir, confirmar, descartar y retirar. */

const NO_SESSION = { cookies: [], origins: [] };
const SCREEN = "/app/pagos-movil";

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

const pay = (request: APIRequestContext, header: string, data: object) => request.post("/api/public/pagos", { headers: { authorization: header }, data });
const row = (page: Page, name: string | RegExp) => page.getByRole("region", { name: "Por confirmar" }).getByRole("listitem").filter({ hasText: name });

test.describe.serial("pagos con el móvil", () => {
  let session: Awaited<ReturnType<BrowserContext["storageState"]>>;
  let header = "";

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: NO_SESSION });
    await apiSignUp(context.request, "pagos");
    session = await context.storageState();
    await context.close();
  });

  test.use({ storageState: async ({}, provide) => provide(session) });

  test("en un navegador, Android manda a la app y el iPhone da un código que solo se ve una vez", async ({ page }) => {
    await page.goto("/app/ajustes");
    await page.getByRole("link", { name: /Pagos con el móvil/ }).click();
    await expect(page.getByRole("heading", { name: "Pagos con el móvil", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Se activa en la app de Android" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Abrir Google Play" })).toHaveAttribute("href", /play\.google\.com/);
    await expectNoOverflow(page);

    await page.getByRole("radio", { name: "iPhone" }).click();
    await page.getByLabel("Nombre del móvil").fill("");
    await page.getByRole("button", { name: "Crear código" }).click();
    await expect(page.getByText("Ponle un nombre.")).toBeVisible();
    await page.getByLabel("Nombre del móvil").fill("iPhone de prueba");
    await page.getByRole("button", { name: "Crear código" }).click();
    const code = page.getByRole("textbox", { name: "Valor de la cabecera" });
    await expect(code).toHaveValue(/^Bearer [\w-]{43}$/);
    header = await code.inputValue();
    await page.getByRole("button", { name: "Copiar: Valor de la cabecera" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(header);
    await expect(page.getByRole("textbox", { name: "Dirección de Velora" })).toHaveValue(/\/api\/public\/pagos$/);
    await expect(page.getByText("iPhone de prueba")).toBeVisible();
    await page.getByRole("radio", { name: "Con Siri" }).click();
    await expect(page.getByText(/Solicitar entrada/).first()).toBeVisible();
    await expectNoOverflow(page);

    await page.reload();
    await page.getByRole("radio", { name: "iPhone" }).click();
    await expect(page.getByRole("button", { name: "Crear código" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(header.slice(7));
  });

  test("lo que llega espera en la bandeja: se corrige uno y se confirman los demás", async ({ page, playwright, baseURL }) => {
    // Sin sesión ni cookies: como lo manda el móvil.
    const phone = await playwright.request.newContext({ baseURL, storageState: NO_SESSION });
    expect((await pay(phone, "Bearer inventado", { amount: "3 €" })).status()).toBe(401);
    expect((await pay(phone, header, { amount: "0,00 €", merchant: "Rechazado" })).status()).toBe(422);
    const at = new Date().toISOString();
    for (const data of [
      { amount: "12,50 €", merchant: "Café Inventado", at, id: "a1" },
      { amount: "12,50 €", merchant: "Café Inventado", at, id: "a1" },
      { amount: "€1.234,00", merchant: "Muebles de Ejemplo con un nombre bastante largo SL" },
      { amount: 3.2, concept: "pan" },
    ]) {
      expect((await pay(phone, header, data)).status()).toBe(202);
    }
    await phone.dispose();

    await page.goto("/app/movimientos");
    await expect(page.getByText("Aún no tienes movimientos")).toBeVisible();
    await page.getByRole("link", { name: /3 pagos por confirmar/ }).click();
    await expect(row(page, /./)).toHaveCount(3);
    await expect(row(page, "pan").getByText("Por voz")).toBeVisible();
    await expect(page.getByText(/Último pago recibido el/)).toBeVisible();
    await expectNoOverflow(page);

    await row(page, "Café Inventado").getByRole("button", { name: /Cambiar categoría/ }).click();
    await page.getByRole("dialog").getByRole("radio", { name: "Restaurantes" }).click();
    await expect(row(page, "Café Inventado")).toContainText("Restaurantes");

    // Corregir abre el formulario de siempre, relleno.
    await row(page, "Muebles").getByRole("button", { name: /^Muebles/ }).click();
    const form = page.getByRole("dialog");
    await expect(form.getByLabel("Comercio")).toHaveValue(/^Muebles/);
    await form.getByLabel("Importe").fill("1.200");
    await form.getByLabel("Comercio").fill("Muebles de Ejemplo");
    await form.getByRole("button", { name: "Guardar gasto" }).click();
    await expect(form).toBeHidden();
    await expect(row(page, /./)).toHaveCount(2);

    await page.getByRole("button", { name: "Confirmar 2" }).click();
    await expect(page.getByText("2 gastos apuntados").first()).toBeVisible();
    await expect(page.getByText("Nada por confirmar")).toBeVisible();

    await page.goto("/app/movimientos");
    const list = page.locator("main");
    await expect(list.getByRole("button", { name: /Café Inventado/ })).toContainText("12,50");
    await expect(list.getByRole("button", { name: /Muebles de Ejemplo/ })).toContainText("1.200,00");
    await expect(list.getByRole("link", { name: /por confirmar/ })).toHaveCount(0);
    await expect(list.getByRole("link", { name: "Pagos con el móvil" })).toBeVisible();
    await expectNoOverflow(page);
  });

  test("descartar se puede deshacer y al retirar el móvil su código deja de valer", async ({ page, request }) => {
    expect((await pay(request, header, { amount: "9,99 €", merchant: "Kiosco" })).status()).toBe(202);
    await page.goto(SCREEN);
    await page.getByRole("button", { name: "Descartar" }).click();
    await expect(page.getByText("Nada por confirmar")).toBeVisible();
    await page.getByRole("button", { name: "Deshacer" }).click();
    await expect(row(page, "Kiosco")).toBeVisible();

    await page.getByRole("button", { name: "Quitar iPhone de prueba" }).click();
    await page.getByRole("alertdialog").or(page.getByRole("dialog")).getByRole("button", { name: "Quitar", exact: true }).click();
    await expect(page.getByText("Móvil retirado").first()).toBeVisible();
    await expect(page.getByRole("heading", { name: "Móviles conectados" })).toHaveCount(0);
    expect((await pay(request, header, { amount: "1 €", merchant: "Kiosco" })).status()).toBe(401);
    // Lo que ya había llegado sigue ahí.
    await expect(row(page, "Kiosco")).toBeVisible();
  });
});
