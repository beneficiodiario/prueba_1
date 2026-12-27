import { expect, test, type Page } from "@playwright/test";
import { apiSignUp, dismissCookieNotice } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });

/** Día civil a unos días de hoy, como lo quiere un campo de fecha. */
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

/** Los importes llevan espacio duro antes del euro. */
const text = (value: string) => new RegExp(value.replace(/[.+?]/g, "\\$&").replace(/ /g, "\\s"));

const sheet = (page: Page) => page.getByRole("dialog");
const holding = (page: Page) => page.getByRole("region", { name: "Tu posición" });

async function fill(page: Page, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) await sheet(page).getByLabel(label).fill(value);
}

/** Abre el alta en uno de los tipos de "Otro". */
async function startAdding(page: Page, kind: string) {
  await page.goto("/app/inversiones?nueva=1");
  await sheet(page).getByRole("radio", { name: "Otro", exact: true }).click();
  await sheet(page).getByRole("button", { name: kind, exact: true }).click();
}

/** Guarda la hoja abierta y espera a que se cierre. */
async function save(page: Page, button: string) {
  await sheet(page).getByRole("button", { name: button, exact: true }).click();
  await expect(sheet(page)).toBeHidden();
}

/** Guarda el alta y entra en la inversión. */
async function saveAndOpen(page: Page, name: string) {
  await save(page, "Guardar inversión");
  if (!/inversiones\/./.test(page.url())) await page.getByRole("link", { name: new RegExp(name) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test("opción vendida: resta, gana si baja la prima y vence sin valor", async ({ page }) => {
  await apiSignUp(page.request, "opciones");
  await page.goto("/app/inversiones");
  await dismissCookieNotice(page);
  await startAdding(page, "Opción");
  await sheet(page).getByRole("radio", { name: "Vendida" }).click();
  await sheet(page).getByRole("radio", { name: "Put" }).click();
  // Sin rellenar no se guarda, y dice qué falta.
  await sheet(page).getByRole("button", { name: "Guardar inversión" }).click();
  await expect(sheet(page).getByText("Indica el subyacente.")).toBeVisible();
  await expectNoOverflow(page);
  await fill(page, { Subyacente: "Prueba", "Precio de ejercicio": "50", "Vence el": day(-1), Contratos: "2", "Prima por unidad": "3", Fecha: day(-30) });
  await expect(sheet(page).getByText(text("600,00 €"))).toBeVisible();
  await saveAndOpen(page, "Prueba put 50");
  await expect(holding(page).getByText(text("-600,00 €"))).toBeVisible();

  await page.getByRole("button", { name: "Actualizar prima" }).click();
  await fill(page, { "Prima actual por unidad": "1" });
  await save(page, "Guardar valor");
  await expect(holding(page).getByText(text("-200,00 €"))).toBeVisible();
  await expect(holding(page).getByText(text("+400,00 €"))).toBeVisible();

  await page.getByRole("button", { name: "Cerrar posición" }).click();
  await sheet(page).getByLabel("Qué ha pasado").selectOption({ label: "Ha vencido sin valor" });
  await fill(page, { Fecha: day(-1) });
  await save(page, "Cerrar posición");
  await expect(page.getByText("Venció sin valor")).toBeVisible();
  await expect(holding(page).getByText(text("+600,00 €")).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Cerrar posición" })).toBeDisabled();
  await expectNoOverflow(page);
});

test("crowdfunding: capital, impago y cierre", async ({ page }) => {
  await apiSignUp(page.request, "crowd");
  await page.goto("/app/inversiones");
  await dismissCookieNotice(page);
  await startAdding(page, "Crowdfunding");
  await sheet(page).getByRole("radio", { name: "Préstamos" }).click();
  await fill(page, { "Proyecto o préstamo": "Préstamo norte", "Capital invertido": "1000", Fecha: day(-60), "Interés anual": "9", "Vencimiento (opcional)": day(300) });
  await expectNoOverflow(page);
  await saveAndOpen(page, "Préstamo norte");

  await page.getByRole("button", { name: "Editar condiciones" }).click();
  await sheet(page).getByLabel("Cómo va").selectOption({ label: "En impago" });
  await fill(page, { "Cuánto esperas recuperar": "250" });
  await save(page, "Guardar cambios");
  await expect(holding(page).getByText(text("250,00 €"), { exact: true })).toBeVisible();
  await expect(holding(page).getByText(text("-750,00 €"))).toBeVisible();

  await page.getByRole("button", { name: "Registrar devolución" }).click();
  await sheet(page).getByLabel("Qué ha pasado").selectOption({ label: "Impago: doy por perdido el resto" });
  await fill(page, { "Cuánto has recuperado": "200" });
  await save(page, "Registrar devolución");
  await expect(holding(page).getByText(text("-800,00 €")).first()).toBeVisible();
  await expect(page.getByText(/^Impago · /)).toBeVisible();
});

test("depósito con intereses en la cuenta: el ingreso sale una vez y borrarlo lo deshace", async ({ page }) => {
  await apiSignUp(page.request, "deposito");
  await page.goto("/app/cuentas");
  await dismissCookieNotice(page);
  await page.getByRole("button", { name: "Crear la primera" }).click();
  await fill(page, { Nombre: "Banco", "Saldo actual": "100" });
  await save(page, "Crear cuenta");

  await startAdding(page, "Depósito, letra o bono");
  await fill(page, { Nombre: "Depósito a un año", "Cuánto has metido": "1000", Fecha: day(-20), "Interés anual": "3" });
  await saveAndOpen(page, "Depósito a un año");

  await page.getByRole("button", { name: "Apuntar cobro" }).click();
  await fill(page, { "Importe bruto": "10", "Retención en España": "1,90" });
  await expect(sheet(page).getByText(text("8,10 €"))).toBeVisible();
  await sheet(page).getByLabel("Cuenta a la que llegó").selectOption({ label: "Banco" });
  await expectNoOverflow(page);
  await save(page, "Guardar cobro");
  await expect(holding(page).getByText(text("+8,10 €")).first()).toBeVisible();

  await page.goto("/app/inversiones");
  await page.getByRole("link", { name: /Dividendos e intereses/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Dividendos e intereses" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Totales" })).toContainText(text("8,10 €"));
  await expect(page.getByRole("region", { name: "Totales" })).toContainText(text("1,90 €"));
  await expectNoOverflow(page);

  await page.goto("/app/cuentas");
  await expect(page.getByText(text("108,10 €")).first()).toBeVisible();

  await page.goto("/app/inversiones/cobros");
  await page.getByRole("button", { name: /^Opciones del cobro/ }).click();
  await page.getByRole("menuitem", { name: "Borrar" }).click();
  await page.getByRole("button", { name: "Borrar cobro" }).click();
  await expect(page.getByText("Aún no has apuntado ningún cobro")).toBeVisible();
  await page.goto("/app/cuentas");
  await expect(page.getByText(text("108,10 €"))).toHaveCount(0);
  await expect(page.getByText(text("100,00 €")).first()).toBeVisible();

  // Vence y devuelve el capital.
  await page.goto("/app/inversiones");
  await page.getByRole("link", { name: /Depósito a un año/ }).first().click();
  await page.getByRole("button", { name: "Registrar devolución" }).click();
  await save(page, "Registrar devolución");
  await expect(page.getByText(/^Devolución · /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Registrar devolución" })).toBeDisabled();
});

test("plan de pensiones y metal: alta, valor y cierre", async ({ page }) => {
  await apiSignUp(page.request, "planmetal");
  await page.goto("/app/inversiones");
  await dismissCookieNotice(page);
  await startAdding(page, "Plan de pensiones");
  await fill(page, { "Nombre del plan": "Plan de prueba", "Cuánto has aportado": "1000", Fecha: day(-40), "Cuánto vale hoy": "1100" });
  await saveAndOpen(page, "Plan de prueba");
  await expect(holding(page).getByText(text("+100,00 €"))).toBeVisible();
  await page.getByRole("button", { name: "Actualizar valor" }).click();
  await fill(page, { "Valor actual total": "1200" });
  await save(page, "Guardar valor");
  await expect(holding(page).getByText(text("+200,00 €"))).toBeVisible();
  await page.getByRole("button", { name: "Registrar rescate" }).click();
  await sheet(page).getByRole("switch", { name: "Lo he rescatado todo" }).click();
  await fill(page, { "Cuánto has recibido": "1210" });
  await save(page, "Registrar rescate");
  await expect(holding(page).getByText(text("+210,00 €")).first()).toBeVisible();

  // El precio del metal sale de la red: aquí solo cuenta lo que se ha puesto.
  await startAdding(page, "Metal físico");
  await fill(page, { Pieza: "Moneda de prueba", "Peso total": "10", "Cuánto pagaste": "900", "Premium incluido": "50", Fecha: day(-10) });
  await expectNoOverflow(page);
  await saveAndOpen(page, "Moneda de prueba");
  await expect(holding(page).getByText(text("900,00 €")).first()).toBeVisible();
  await page.getByRole("button", { name: "Registrar venta" }).click();
  await fill(page, { "Peso en gramos": "10", "Cuánto has recibido": "950" });
  await save(page, "Registrar venta");
  await expect(holding(page).getByText(text("+50,00 €")).first()).toBeVisible();
});
