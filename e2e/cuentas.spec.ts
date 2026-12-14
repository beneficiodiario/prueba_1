import { expect, test, type Page } from "@playwright/test";

// Con el usuario principal (las altas por conexión están limitadas): nombres únicos en cada ejecución.
async function createAccount(page: Page, name: string, kind: string, balance: string) {
  await page.getByRole("button", { name: /^(Crear la primera|Nueva)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel("Tipo").selectOption({ label: kind });
  await dialog.getByLabel("Saldo actual").fill(balance);
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();
}

test("varias cuentas: cada gasto baja la suya, y un traspaso mueve saldo sin ser gasto", async ({ page }) => {
  const tag = Date.now().toString(36);
  const bank = `Banco ${tag}`;
  const cash = `Monedero ${tag}`;
  const main = page.locator("main");
  const card = (name: string) => main.getByRole("link", { name: new RegExp(name) });
  await page.goto("/app/cuentas");
  await createAccount(page, bank, "Banco", "1000");
  await createAccount(page, cash, "Efectivo", "50");
  await expect(card(bank)).toContainText(/1\.?000,00/);

  await page.goto("/app/movimientos?nuevo=gasto");
  const form = page.getByRole("dialog");
  // La cuenta principal viene elegida.
  await expect(form.getByLabel("Sale de")).not.toHaveValue("");
  await form.getByLabel("Sale de").selectOption({ label: cash });
  await form.getByLabel("Importe").fill("12,50");
  await form.getByRole("radio", { name: "Supermercado" }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();
  await expect(main.getByText(new RegExp(cash)).last()).toBeVisible();

  await page.goto("/app/cuentas");
  await expect(card(cash)).toContainText(/37,50/);
  await expect(card(bank)).toContainText(/1\.?000,00/);

  await main.getByRole("button", { name: "Traspaso" }).click();
  const transfer = page.getByRole("dialog");
  await transfer.getByLabel("Desde").selectOption({ label: bank });
  await transfer.getByLabel("Hacia").selectOption({ label: cash });
  await transfer.getByLabel("Importe").fill("100");
  await transfer.getByRole("button", { name: "Apuntar traspaso" }).click();
  await expect(transfer).toBeHidden();
  await expect(card(cash)).toContainText(/137,50/);

  await card(cash).click();
  await expect(page.getByRole("heading", { level: 1, name: cash })).toBeVisible();
  await expect(main.getByText(`Traspaso desde ${bank}`)).toBeVisible();
  await expect(main.getByText("Supermercado")).toBeVisible();

  // El traspaso no cuenta como gasto ni como ingreso.
  await main.getByRole("link", { name: "Ver resumen" }).click();
  await expect(page.getByLabel("Filtrar por cuenta").locator("option:checked")).toHaveText(cash);
  await expect(main.getByText("1 movimiento", { exact: true }).first()).toBeVisible();
});

test("la colección de cartas está oculta", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();
  await expect(page.locator('a[href="/app/coleccion"]')).toHaveCount(0);
  await expect(page.getByText(/pok[eé]mon/i)).toHaveCount(0);
  expect((await page.request.get("/api/collection/search?q=pikachu")).status()).toBe(404);
  await page.goto("/app/coleccion");
  await expect(page.getByText("Mi colección")).toHaveCount(0);
});
