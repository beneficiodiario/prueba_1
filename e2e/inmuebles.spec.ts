import { expect, test, type Page } from "@playwright/test";
import { apiSignUp } from "./helpers";

// Cuenta propia: la cifra del inicio tiene que salir solo de lo que apunta esta prueba.
test.use({ storageState: { cookies: [], origins: [] } });

const DAY = 24 * 60 * 60_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString().slice(0, 10);

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test("un inmueble a medias con su hipoteca: ficha, patrimonio neto y vuelta atrás", async ({ page, isMobile }) => {
  await apiSignUp(page.request, "inmuebles");
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");

  // Una cuenta con 1.000 €. Sin inmuebles ni deudas, el inicio es el de siempre.
  await page.goto("/app/cuentas");
  await page.getByRole("button", { name: "Crear la primera" }).click();
  await dialog.getByLabel("Nombre").fill("Banco");
  await dialog.getByLabel("Saldo actual").fill("1000");
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/app");
  await expect(main.getByText("Todo tu dinero, hoy")).toBeVisible();
  await expect(main.getByText("Lo que debes")).toHaveCount(0);

  // La hipoteca, en Recurrentes: ya resta, y el inicio pide la casa.
  await page.goto("/app/recurrentes");
  await main.getByRole("button", { name: /Añadir/ }).first().click();
  await dialog.getByLabel("Nombre").fill("Hipoteca del banco");
  await dialog.getByLabel(/^(Cuota mensual|Importe)/).fill("500");
  await dialog.getByLabel("Saldo pendiente").fill("80000");
  await dialog.getByLabel("Interés anual (%)").fill("3");
  await dialog.getByRole("button", { name: /^(Guardar|Añadir)/ }).click();
  await expect(dialog).toBeHidden();
  await page.goto("/app");
  await expect(main.getByText("Tu patrimonio neto, hoy")).toBeVisible();
  await main.getByRole("link", { name: /Añade el inmueble/ }).first().click();

  // Alta: el aviso lleva directo al formulario. Los errores salen en su campo.
  await expect(dialog.getByRole("heading", { name: "Nuevo inmueble" })).toBeVisible();
  await dialog.getByRole("button", { name: "Añadir inmueble" }).click();
  await expect(dialog.getByText("Ponle un nombre.")).toBeVisible();
  await dialog.getByLabel("Nombre").fill("Piso de prueba");
  await dialog.getByLabel("Comunidad autónoma").selectOption({ label: "Comunidad de Madrid" });
  await dialog.getByLabel("Precio de compra").fill("150000");
  await dialog.getByLabel("Fecha de compra").fill("2018-05-10");
  await dialog.getByLabel("Gastos de compra (opcional)").fill("15000");
  await dialog.getByLabel("Qué parte es tuya (%)").fill("50");
  await expectNoOverflow(page);
  await dialog.getByRole("button", { name: "Añadir inmueble" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Piso de prueba" })).toBeVisible();

  // La estimación cita la fuente; si el INE no responde, lo dice y no inventa nada.
  await expect(main.getByText(/no una tasación|no podemos consultar el índice del INE/)).toBeVisible();

  // Con un valor propio de hoy, la cifra ya no depende del INE.
  await main.getByRole("button", { name: "Poner un valor" }).click();
  await dialog.getByLabel("Valor", { exact: true }).fill("200000");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByText("Tu parte (50 %)")).toBeVisible();

  // Vincular la hipoteca, que es de los dos: solo cuenta la mitad.
  await main.getByRole("button", { name: "Vincular la hipoteca" }).click();
  await dialog.getByRole("switch", { name: /todos los propietarios/ }).click();
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByText("Lo que ya es tuyo")).toBeVisible();
  // 200.000 × 50 % − 80.000 × 50 % = 60.000
  await expect(main.getByText(/^60\.000\s€$/)).toBeVisible();
  await expect(main.getByText("Intereses de la próxima cuota")).toBeVisible();
  await expect(main.getByText("Termina", { exact: false }).first()).toBeVisible();
  await expectNoOverflow(page);

  // Inicio: 1.000 + 100.000 − 40.000, y el desglose cuadra.
  await page.goto("/app");
  await expect(main.getByText(/^61\.000,00\s€$/).first()).toBeVisible();
  const detail = main.locator("details").filter({ visible: true });
  await detail.locator("summary").click();
  await expect(detail.getByRole("link", { name: /Inmuebles, tu parte/ })).toContainText(/100\.000\s€/);
  await expect(detail.getByRole("link", { name: /Hipotecas/ })).toContainText(/40\.000\s€/);
  await expect(detail.getByText("Patrimonio neto")).toContainText(/61\.000\s€/);
  await expectNoOverflow(page);
  if (isMobile) {
    await page.getByRole("navigation", { name: "Vistas del inicio" }).getByRole("button", { name: "Patrimonio total" }).click();
    const panel = page.locator('[data-view="net-worth"]');
    await expect(panel).toContainText(/61\.000,00/);
    await expect(panel.getByRole("group", { name: "Evolución de tu patrimonio" })).toBeVisible();
    await expect(panel).toContainText("Cada inmueble sigue sus valoraciones");
  }

  // Quitar el inmueble no toca la hipoteca de Recurrentes: vuelve a restar entera.
  await page.goto("/app/inmuebles");
  await main.getByRole("link", { name: /Piso de prueba/ }).click();
  await main.getByRole("button", { name: "Editar", exact: true }).click();
  await dialog.getByRole("button", { name: "Eliminar inmueble" }).click();
  await page.getByRole("dialog", { name: "¿Eliminar este inmueble?" }).getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(main.getByText("Sin inmuebles todavía")).toBeVisible();
  await page.goto("/app");
  await expect(main.getByText(/^-79\.000,00\s€$/).first()).toBeVisible();
});

test("alquiler con su rentabilidad e hipoteca apuntada en el inmueble", async ({ page }) => {
  await apiSignUp(page.request, "alquiler");
  const main = page.locator("main");
  const dialog = page.getByRole("dialog");
  await page.goto("/app/inmuebles");
  await main.getByRole("button", { name: "Añadir el primero" }).click();
  await dialog.getByLabel("Nombre").fill("Local de prueba");
  await dialog.getByLabel("Tipo").selectOption({ label: "Local" });
  await dialog.getByLabel("Precio de compra").fill("100000");
  await dialog.getByLabel("Fecha de compra").fill("2015-03-01");
  await dialog.getByLabel("Gastos de compra (opcional)").fill("10000");
  await dialog.getByLabel(/Cuánto crees que vale hoy/).fill("120000");
  await dialog.getByRole("button", { name: "Añadir inmueble" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Local de prueba" })).toBeVisible();
  await expect(main.getByText(/solo mide viviendas/)).toBeVisible();

  await main.getByRole("button", { name: "Añadir alquiler" }).click();
  await dialog.getByLabel("Alquiler al mes").fill("500");
  await dialog.getByLabel("Comunidad al mes").fill("50");
  await dialog.getByLabel("IBI al año").fill("300");
  await dialog.getByLabel("Seguro al año").fill("100");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toBeHidden();
  // Bruta: 6.000 ÷ 100.000. Neta: (6.000 − 1.000) ÷ 110.000.
  await expect(main.getByText(/^6,00\s%$/)).toBeVisible();
  await expect(main.getByText(/^4,55\s%$/)).toBeVisible();
  await expect(main.getByText(/\(6\.?000\s€ − 1\.?000\s€\) ÷ \(100\.000\s€ \+ 10\.000\s€\)/)).toBeVisible();

  await main.getByRole("button", { name: "Añadir hipoteca" }).click();
  await dialog.getByLabel("Cuánto queda por pagar").fill("20000");
  await dialog.getByLabel("En qué fecha").fill(daysAgo(3));
  await dialog.getByLabel("Cuota al mes (opcional)").fill("400");
  await dialog.getByLabel("Interés anual (%)").fill("2,4");
  await dialog.getByRole("button", { name: "Guardar" }).click();
  await expect(dialog).toBeHidden();
  await expect(main.getByText(/^100\.000\s€$/).first()).toBeVisible();
  await expect(main.getByText(/^360\s€$/)).toBeVisible();
  await expectNoOverflow(page);
});

test("el inmueble de otra persona no se puede abrir", async ({ page, browser }) => {
  await apiSignUp(page.request, "dueno");
  await page.goto("/app/inmuebles?nuevo=1");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill("Casa ajena");
  await dialog.getByLabel("Precio de compra").fill("100000");
  await dialog.getByLabel("Fecha de compra").fill("2015-03-01");
  await dialog.getByRole("button", { name: "Añadir inmueble" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Casa ajena" })).toBeVisible();
  const url = page.url();

  const other = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const stranger = await other.newPage();
  await apiSignUp(stranger.request, "curioso");
  await stranger.goto(url);
  await expect(stranger.getByText("Casa ajena")).toHaveCount(0);
  await expect(stranger.getByRole("heading", { level: 1, name: "Casa ajena" })).toHaveCount(0);
  await other.close();
});
