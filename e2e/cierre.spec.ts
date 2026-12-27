import { expect, test, type Page } from "@playwright/test";
import { STORAGE_WITHOUT_SESSION, apiSignUp, dismissCookieNotice } from "./helpers";

test.use({ storageState: STORAGE_WITHOUT_SESSION });

// Extracto inventado. Los meses se cuentan desde el que hay en curso en Madrid.
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid" }).format(new Date());
/** "YYYY-MM" de hace `ago` meses. */
function month(ago: number): string {
  const [y, m] = today().split("-").map(Number);
  const index = y * 12 + m - 1 - ago;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}
const on = (ago: number, day: string) => `${day}/${month(ago).slice(5)}/${month(ago).slice(0, 4)}`;
const nameOf = (ago: number) => new Intl.DateTimeFormat("es-ES", { month: "long", timeZone: "UTC" }).format(new Date(`${month(ago)}-01T00:00:00Z`));

/** Nada puede salirse por los lados. */
async function expectNoSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("el cierre compara el mes, explica el cambio y abre los movimientos ya filtrados", async ({ page }) => {
  await apiSignUp(page.request, "cierre");
  const main = page.locator("main");

  // Sin nada apuntado explica qué falta, sin cifras.
  await page.goto("/app/cierre");
  await dismissCookieNotice(page);
  await expect(main.getByText(`Nada apuntado en ${nameOf(1)}`)).toBeVisible();
  await expect(main.getByText("%")).toHaveCount(0);

  const csv = [
    "Fecha;Concepto;Importe",
    ...[4, 3, 2].flatMap((ago) => [`${on(ago, "01")};SUELDO INVENTADO;1500,00`, `${on(ago, "05")};GIMNASIO RIBERA;-35,00`, `${on(ago, "08")};ACADEMIA LINDE;-20,00`]),
    `${on(2, "20")};HOTEL MIRAMAR;-200,00`,
    `${on(1, "01")};SUELDO INVENTADO;1500,00`,
    `${on(1, "05")};GIMNASIO RIBERA;-39,00`,
    `${on(1, "08")};ACADEMIA LINDE;-20,00`,
    `${on(1, "10")};ACADEMIA LINDE;-20,00`,
    `${on(1, "12")};TALLER ARCE;-420,00`,
  ];
  await page.goto("/app/movimientos/importar");
  const input = page.getByLabel("Archivo del banco");
  await expect(async () => {
    await input.setInputFiles({ name: "movimientos.csv", mimeType: "text/csv", buffer: Buffer.from(csv.join("\r\n")) });
    // La página vacía el campo al leerlo: si sigue lleno, aún no estaba lista.
    expect(await input.evaluateAll((inputs) => inputs.every((i) => !(i as HTMLInputElement).value))).toBe(true);
  }).toPass();
  await main.getByRole("button", { name: `Importar ${csv.length - 1} movimientos` }).click();
  await expect(main.getByText(`Importado: ${csv.length - 1} movimientos`)).toBeVisible();

  // Desde Movimientos, el último mes terminado.
  await page.goto("/app/movimientos");
  await main.getByRole("link", { name: new RegExp(`^Cierre de ${nameOf(1)}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cierre del mes" })).toBeVisible();
  const totals = main.getByRole("region", { name: `Totales de ${nameOf(1)}` });
  await expect(totals).toContainText(/499,00/);
  await expect(totals).toContainText(new RegExp(`244,00\\s€ más que en ${nameOf(2)}`));
  await expect(totals).toContainText("La media es de los 3 meses anteriores completos con movimientos.");
  await expect(main.getByText("Sin terminar")).toHaveCount(0);
  await expectNoSideScroll(page);

  // La cuota fija que ha subido y la que se ha cobrado dos veces.
  const fees = main.getByRole("region", { name: "Suscripciones y cuotas fijas" });
  await expect(fees.getByRole("link", { name: /GIMNASIO RIBERA/i })).toContainText(/Antes 35,00\s€, ahora 39,00\s€.*\+48,00\s€.*al año/);
  await expect(fees.getByRole("link", { name: /ACADEMIA LINDE/i })).toContainText(/20,00\s€.*cada una/);

  // El gasto que explica el cambio abre Movimientos con solo ese.
  const changes = main.getByRole("region", { name: "Qué ha cambiado" });
  await changes.getByRole("link", { name: /TALLER ARCE/i }).click();
  await expect(page).toHaveURL(new RegExp(`/app/movimientos\\?.*mes=${month(1)}`));
  await expect(main.getByRole("button", { name: /TALLER ARCE/i })).toHaveCount(1);
  await expect(main.getByRole("button", { name: /GIMNASIO RIBERA/i })).toHaveCount(0);
  await page.goBack();

  // El mes en curso se enseña como sin terminar y no se compara.
  await main.getByRole("button", { name: "Mes siguiente" }).click();
  await expect(main.getByText("Sin terminar")).toBeVisible();
  await expect(main.getByText(/más que en|menos que en/)).toHaveCount(0);
  await expect(main.getByRole("button", { name: "Mes siguiente" })).toBeDisabled();

  // El primero no tiene con qué compararse, y lo dice.
  await page.goto(`/app/cierre?mes=${month(4)}`);
  await expect(main.getByText(/no hay meses anteriores con los que comparar/)).toBeVisible();
  await expect(main.getByText("%")).toHaveCount(0);

  // El inicio invita a repasarlo solo los primeros días del mes.
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(main.getByRole("link", { name: new RegExp(`^Ya puedes repasar ${nameOf(1)}`) })).toHaveCount(Number(today().slice(8)) <= 7 ? 1 : 0);
});
