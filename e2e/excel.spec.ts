import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { read } from "@e965/xlsx";
import { STORAGE_WITHOUT_SESSION, apiSignUp, dismissCookieNotice } from "./helpers";

// Usuario aparte: el archivo entero tiene que llevar solo lo que apunta esta prueba.
test.use({ storageState: STORAGE_WITHOUT_SESSION });

/** Descarga con `click` y devuelve el libro leído de vuelta. */
async function downloadBook(page: Page, click: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent("download"), click()]);
  const book = read(readFileSync(await download.path()), { type: "buffer" });
  return { name: download.suggestedFilename(), sheets: book.SheetNames, column: (sheet: string, letter: string) => columnOf(book.Sheets[sheet], letter) };
}

const columnOf = (sheet: Record<string, { v?: unknown }>, letter: string) =>
  Object.entries(sheet).flatMap(([ref, cell]) => (new RegExp(`^${letter}([2-9]|\\d\\d+)$`).test(ref) ? [cell.v] : []));

const hasNoSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

test("descarga un Excel con lo que se ve en Movimientos y otro con todo desde Ajustes", async ({ page }) => {
  await apiSignUp(page.request, "excel");
  const main = page.locator("main");
  const year = new Date().getFullYear();

  // Datos: un archivo como el que exporta la app, con una etiqueta que esta persona no tiene.
  await page.goto("/app/movimientos/importar");
  await dismissCookieNotice(page);
  const csv = [
    "Fecha;Tipo;Importe;Moneda;Categoría;Comercio;Etiquetas",
    `05/01/${year};Gasto;12,50;EUR;Supermercado;'=Colmado;Viaje`,
    `06/01/${year};Ingreso;1500,00;EUR;Nómina;Empresa;`,
    `07/03/${year - 1};Gasto;30,00;EUR;Ocio;Cine;`,
  ].join("\r\n");
  const input = page.getByLabel("Archivo del banco");
  await expect(async () => {
    await input.setInputFiles({ name: "velora.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    expect(await input.evaluateAll((inputs) => inputs.every((i) => !(i as HTMLInputElement).value))).toBe(true);
  }).toPass();
  await expect(main.getByText(/etiquetas que no tienes: Viaje\./)).toBeVisible();
  await main.getByRole("button", { name: /^Importar 3/ }).click();
  await expect(main.getByText(/3 movimientos/).first()).toBeVisible();

  // Solo lo que cumple los filtros.
  await page.goto("/app/movimientos?periodo=todo&tipo=gastos");
  await expect(main.getByText("Cine").first()).toBeVisible();
  expect(await hasNoSideScroll(page)).toBe(true);
  const seen = await downloadBook(page, () => main.getByRole("button", { name: "Exportar a Excel" }).click());
  expect(seen.name).toMatch(/^velora-movimientos-.*\.xlsx$/);
  expect(seen.sheets).toEqual(["Resumen", "Movimientos"]);
  expect(seen.column("Movimientos", "F")).toEqual(["=Colmado", "Cine"]);
  expect(seen.column("Movimientos", "C")).toEqual([-12.5, -30]);

  // Todo, entre dos fechas.
  await page.goto("/app/ajustes");
  await main.getByRole("button", { name: /^Descargar en Excel/ }).click();
  const dialog = page.getByRole("dialog", { name: "Descargar en Excel" });
  await dialog.getByRole("radio", { name: "Entre fechas" }).click();
  await dialog.getByLabel("Desde").fill(`${year}-01-06`);
  await dialog.getByLabel("Hasta").fill(`${year}-01-05`);
  await dialog.getByRole("button", { name: "Descargar Excel" }).click();
  await expect(dialog.getByText("Tiene que ser igual o posterior a la primera.")).toBeVisible();
  expect(await hasNoSideScroll(page)).toBe(true);
  await dialog.getByLabel("Hasta").fill(`${year}-12-31`);
  const range = await downloadBook(page, () => dialog.getByRole("button", { name: "Descargar Excel" }).click());
  expect(range.name).toMatch(/^velora-datos-.*\.xlsx$/);
  expect(range.column("Movimientos", "F")).toEqual(["Empresa"]);
  await expect(dialog).toBeHidden();

  // Y un año entero.
  await main.getByRole("button", { name: /^Descargar en Excel/ }).click();
  await dialog.getByRole("radio", { name: "Un año" }).click();
  await dialog.getByLabel("Año").selectOption(String(year - 1));
  const before = await downloadBook(page, () => dialog.getByRole("button", { name: "Descargar Excel" }).click());
  expect(before.column("Movimientos", "F")).toEqual(["Cine"]);
});
