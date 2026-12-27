import { expect, test, type Page } from "@playwright/test";
import { STORAGE_WITHOUT_SESSION, apiSignUp, dismissCookieNotice } from "./helpers";

test.use({ storageState: STORAGE_WITHOUT_SESSION });

// Fechas de la persona (Madrid), en hora local del navegador.
const iso = (date: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(date);
const today = () => iso(new Date());

async function addRecurring(page: Page, { name, amount, income = false, auto = false, account }: { name: string; amount: string; income?: boolean; auto?: boolean; account?: string }) {
  await page.getByRole("button", { name: /^(Añadir el primero|Nuevo)$/ }).click();
  const form = page.getByRole("dialog");
  if (income) await form.getByRole("radio", { name: "Ingreso" }).click();
  await form.getByLabel("Nombre").fill(name);
  await form.getByLabel("Se repite").selectOption({ label: "Cada semana" });
  await form.getByLabel("Importe de cada vez").fill(amount);
  await expect(form.getByLabel("Primera vez")).toHaveValue(today());
  await expect(form.getByText(/^Próximas:/)).toBeVisible();
  if (auto) await form.getByText("Apuntar solo", { exact: true }).click();
  if (account) await form.getByLabel(income ? "Cuenta en la que entra" : "Cuenta de cargo").selectOption({ label: account });
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();
}

/** Nada puede salirse por los lados. */
async function expectNoSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("un recurrente se apunta solo, otro se confirma, se deshace y se salta, y la agenda lo cuenta", async ({ page }) => {
  await apiSignUp(page.request, "recurrentes");
  await page.goto("/app/cuentas");
  await dismissCookieNotice(page);
  await page.getByRole("button", { name: "Crear la primera" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill("Banco");
  await dialog.getByLabel("Saldo actual").fill("1000");
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();

  // Uno que se apunta solo y toca hoy: entra al guardarlo.
  await page.goto("/app/recurrentes");
  await addRecurring(page, { name: "Piscina", amount: "20", auto: true, account: "Banco" });
  await expect(page.getByText("Tocaba hoy: ya está apuntado en Movimientos.", { exact: true })).toBeVisible();
  const main = page.locator("main");
  await expect(main.getByRole("button", { name: /Piscina/ }).first()).toContainText("Automático");
  await expectNoSideScroll(page);

  // Volver a abrir la aplicación no lo repite.
  const synced = page.waitForResponse((r) => r.url().endsWith("/api/recurring/sync"));
  await page.goto("/app/movimientos");
  expect((await synced).ok()).toBeTruthy();
  await page.reload();
  await expect(main.getByRole("button", { name: /Piscina/ })).toHaveCount(1);

  // Uno que pide confirmación: se cambia el importe solo de esa vez.
  await page.goto("/app/recurrentes");
  await addRecurring(page, { name: "Clases", amount: "150", income: true, account: "Banco" });
  await expect(main.getByText(/^Por confirmar: /)).toBeVisible();
  await main.getByRole("button", { name: "Apuntar cobro" }).click();
  const sheet = page.getByRole("dialog", { name: "¿Ha llegado Clases?" });
  await expect(sheet.getByLabel("Día del cobro")).toHaveValue(today());
  await sheet.getByLabel("Importe de esta vez").fill("175,50");
  await sheet.getByRole("button", { name: "Apuntar", exact: true }).click();
  await expect(sheet).toBeHidden();
  await expect(main.getByText(/^Por confirmar: /)).toHaveCount(0);

  // La agenda enseña los dos apuntados y el saldo de hoy.
  await page.goto("/app/agenda");
  const classes = main.getByRole("button", { name: /Clases/ });
  await expect(classes.filter({ hasText: "Apuntado" })).toContainText("+175,50");
  await expect(main.getByRole("button", { name: /Piscina/ }).filter({ hasText: "Apuntado" })).toContainText("20,00");
  const forecast = main.getByRole("region", { name: /Saldo previsto/ });
  await expect(forecast).toContainText(/Hoy: 1\.?155,50/);
  await expectNoSideScroll(page);

  // Deshacer lo deja otra vez pendiente, y saltarlo no mueve dinero.
  await classes.filter({ hasText: "Apuntado" }).click();
  await page.getByRole("dialog", { name: "Clases" }).getByRole("button", { name: "Deshacer" }).click();
  const pending = main.getByRole("region", { name: "Por confirmar" }).getByRole("button", { name: /Clases/ });
  await expect(pending).toBeVisible();
  await expect(forecast).toContainText(/Hoy: 980,00/);
  await pending.click();
  await sheet.getByRole("button", { name: "Saltar esta vez" }).click();
  await expect(sheet).toBeHidden();
  await expect(classes.filter({ hasText: "Saltado" })).toBeVisible();
  await expect(pending).toHaveCount(0);

  await page.goto("/app/movimientos");
  await expect(main.getByRole("button", { name: /Piscina/ })).toHaveCount(1);
  await expect(main.getByRole("button", { name: /Clases/ })).toHaveCount(0);
});

test("la agenda por meses se recorre con el teclado y enseña los meses que vienen", async ({ page }) => {
  await apiSignUp(page.request, "agenda");
  await page.goto("/app/agenda");
  await dismissCookieNotice(page);
  const main = page.locator("main");
  await expect(main.getByText(/^Nada en /).first()).toBeVisible();
  await main.getByRole("link", { name: "Ir a Recurrentes" }).click();
  await addRecurring(page, { name: "Revista", amount: "3" });

  await page.goto("/app/agenda?vista=mes");
  const grid = main.getByRole("table", { name: "Días del mes" });
  const current = grid.locator(`[data-day="${today()}"]`);
  await expect(current).toHaveAttribute("aria-pressed", "true");
  await expect(current).toHaveAccessibleName(/hoy.*Revista.*1 por confirmar/);
  await expectNoSideScroll(page);
  await current.focus();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  const focused = grid.locator("button:focus");
  await expect(focused).toHaveAttribute("aria-pressed", "true");
  await expect(focused).toHaveAttribute("tabindex", "0");

  await main.getByRole("button", { name: /^Mes siguiente/ }).click();
  await expect(page).toHaveURL(/mes=\d{4}-\d{2}/);
  // Cada semana, así que en cualquier mes sale al menos cuatro veces.
  await expect.poll(() => grid.getByRole("button", { name: /Revista/ }).count()).toBeGreaterThanOrEqual(4);
  await main.getByRole("button", { name: "Ir a hoy" }).click();
  await expect(current).toBeVisible();
});
