import { expect, test, type Page } from "@playwright/test";
import { apiSignUp, dismissCookieNotice } from "./helpers";

// Los brókers los hace e2e/fixtures/brokers.mjs dentro del servidor de las pruebas: contra uno desplegado no hay nada que simular.
test.skip(Boolean(process.env.E2E_BASE_URL), "necesita los brókers simulados");
test.use({ storageState: { cookies: [], origins: [] }, actionTimeout: 20_000 });

const KEY = "clave-inventada-indexa";
const day = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
const sheet = (page: Page) => page.getByRole("dialog");

async function expectNoOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

test("conecta en solo lectura, trae las operaciones, pregunta lo que no cuadra y se desconecta", async ({ page }) => {
  await apiSignUp(page.request, "conexiones");
  await page.goto("/app/ajustes");
  await dismissCookieNotice(page);
  await expect(page.getByRole("link", { name: /Conexiones/ })).toBeVisible();
  await page.goto("/app/inversiones");
  await page.getByRole("link", { name: /Conectar brókers y exchanges/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Conexiones" })).toBeVisible();
  await expectNoOverflow(page);

  // Una clave que puede operar se rechaza.
  await page.getByRole("button", { name: /Bitvavo/ }).click();
  await sheet(page).getByRole("button", { name: "Conectar", exact: true }).click();
  await expect(sheet(page).getByText("Falta este dato.")).toHaveCount(2);
  await sheet(page).getByLabel("Clave (API key)").fill("clave-inventada-0001");
  await sheet(page).getByLabel("Secreto (API secret)").fill("secreto-inventado-0001");
  await expectNoOverflow(page);
  await sheet(page).getByRole("button", { name: "Conectar", exact: true }).click();
  await expect(sheet(page).getByRole("alert")).toContainText("permite operar");
  await page.keyboard.press("Escape");
  await expect(sheet(page)).toBeHidden();

  await page.getByRole("button", { name: /Indexa Capital/ }).click();
  const field = sheet(page).getByLabel("Clave (token)");
  await expect(field).toHaveAttribute("type", "password");
  await field.fill("otra-clave-inventada");
  await sheet(page).getByRole("button", { name: "Conectar", exact: true }).click();
  await expect(sheet(page).getByRole("alert")).toContainText("no reconoce la clave");
  await field.fill(KEY);
  await sheet(page).getByRole("button", { name: "Conectar", exact: true }).click();
  await expect(sheet(page)).toBeHidden();

  const card = page.getByRole("article", { name: "Indexa Capital" });
  await expect(card.getByText("2 operaciones", { exact: true })).toBeVisible({ timeout: 40_000 });
  await expect(card.getByText("Faltan 5 unidades")).toBeVisible();
  await expectNoOverflow(page);
  const [outside, inside] = await Promise.all([card.boundingBox(), card.getByLabel("Cuándo las compraste").boundingBox()]);
  expect(inside!.x + inside!.width).toBeLessThan(outside!.x + outside!.width);

  // Las que faltan se apuntan como una compra, y ya cuadra.
  await card.getByLabel("Cuándo las compraste").fill(day(300));
  await card.getByLabel("Lo que te costaron en total").fill("90");
  await card.getByRole("button", { name: "Apuntar la compra" }).click();
  await expect(card.getByText("3 operaciones", { exact: true })).toBeVisible();
  await expect(card.getByText("Faltan unidades")).toBeHidden();

  // Volver a leer no duplica nada.
  await card.getByRole("button", { name: "Actualizar" }).click();
  await expect(page.getByText("Lectura terminada").last()).toBeVisible({ timeout: 40_000 });
  await expect(card.getByText("3 operaciones", { exact: true })).toBeVisible();

  // La clave no vuelve al navegador ni sale en la exportación, que sí dice que la conexión existe.
  expect(await page.content()).not.toContain(KEY);
  const exported = await page.request.get("/api/export?format=json");
  expect(exported.ok()).toBeTruthy();
  const text = await exported.text();
  expect(text).toContain('"provider": "indexa"');
  expect(text).not.toContain(KEY);
  expect(text).not.toContain('"secret"');

  await page.goto("/app/inversiones");
  const position = page.getByRole("link", { name: /Fondo Inventado Mundial/ }).first();
  await expect(position).toContainText(/500,00/);
  await expect(position).toContainText("Precio de Indexa Capital");

  // Al desconectar se elige qué pasa con lo traído.
  await page.goto("/app/conexiones");
  await card.getByRole("button", { name: "Opciones de Indexa Capital" }).click();
  await page.getByRole("menuitem", { name: "Desconectar" }).click();
  await expect(sheet(page).getByText(/Ha traído 3 operaciones/)).toBeVisible();
  await sheet(page).getByRole("button", { name: "Desconectar y quitarlo de Velora" }).click();
  await expect(card).toBeHidden();
  await expect(page.getByRole("button", { name: /Indexa Capital/ })).toBeVisible();
  await page.goto("/app/inversiones");
  await expect(page.getByText("Sigue tus inversiones en vivo")).toBeVisible();
});

const HEADER = "datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,original_amount,original_currency,fx_rate,description,transaction_id";
const row = (n: number, daysAgo: number, type: string, shares: string, price: string, amount: string, fee = "") =>
  `${day(daysAgo)}T10:20:05.865Z,${day(daysAgo)},DEFAULT,${type === "DIVIDEND" ? "CASH" : "TRADING"},${type},STOCK,Acme Inventada,US0000000019,${shares},${price},${amount},${fee},,EUR,,,,x,00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;

async function chooseFile(page: Page, name: string, content: string) {
  const input = page.getByLabel("Archivo del bróker");
  await expect(async () => {
    await input.setInputFiles({ name, mimeType: "text/csv", buffer: Buffer.from(content) });
    // La página vacía el campo al leerlo: si sigue lleno, aún no estaba lista.
    expect(await input.evaluateAll((inputs) => inputs.every((i) => !(i as HTMLInputElement).value))).toBe(true);
  }).toPass();
}

test("importa el archivo de un bróker, avisa de lo repetido y se deshace entero", async ({ page }) => {
  await apiSignUp(page.request, "importbroker");
  await page.goto("/app/inversiones");
  await dismissCookieNotice(page);
  await page.getByRole("link", { name: /Importar un archivo de tu bróker/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Importar operaciones" })).toBeVisible();
  await expectNoOverflow(page);

  await chooseFile(page, "gastos.csv", "fecha,concepto,importe\n2026-01-01,Café,-1.20\n");
  await expect(page.getByRole("main").getByRole("alert")).toContainText("No reconocemos este archivo");

  const first = [HEADER, row(1, 90, "BUY", "10", "20", "-200.00", "-1.00"), row(2, 60, "BUY", "5", "22", "-110.00", "-1.00"), row(3, 30, "DIVIDEND", "15", "", "7.50")].join("\n");
  await chooseFile(page, "2026.csv", first);
  const review = page.getByRole("region", { name: "2 operaciones y 1 cobro" });
  await expect(review.getByText("Trade Republic")).toBeVisible();
  await expect(review.getByText("Acme Inventada")).toBeVisible();
  await expect(review.getByText("Nueva")).toBeVisible();
  await expectNoOverflow(page);
  await page.getByRole("button", { name: "Importar 3" }).click();
  await expect(page.getByRole("heading", { name: "Importado: 2 operaciones y 1 cobro" })).toBeVisible();

  // Una compra apuntada a mano que también viene en el siguiente archivo.
  await page.getByRole("link", { name: "Ver inversiones" }).click();
  await expect(page.getByRole("link", { name: /Acme Inventada/ }).first()).toContainText(/330,00/);
  await page.getByRole("link", { name: /Acme Inventada/ }).first().click();
  await page.getByRole("button", { name: "Añadir aportación" }).click();
  await sheet(page).getByLabel("Fecha").fill(day(11));
  // A 22 €, el último precio conocido, son 3 unidades.
  await sheet(page).getByLabel("¿Cuánto has invertido?").fill("66");
  await sheet(page).getByRole("button", { name: /^Guardar/ }).click();
  await expect(sheet(page)).toBeHidden();

  await page.goto("/app/conexiones/importar");
  await expect(page.getByRole("heading", { name: "Última importación" })).toBeVisible();
  await chooseFile(page, "2026-bis.csv", [first, row(4, 10, "BUY", "3", "22", "-66.00"), row(5, 5, "SELL", "-2", "26", "52.00")].join("\n"));
  await expect(page.getByRole("heading", { name: "1 operación", exact: true })).toBeVisible();
  await expect(page.getByText("Ya estaban en Velora y no se repiten: 3.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Puede que ya las tuvieras" })).toBeVisible();
  await page.getByLabel("Es otra: apuntarla también").check();
  await page.getByRole("button", { name: "Importar 2" }).click();
  await expect(page.getByRole("heading", { name: "Importado: 2 operaciones" })).toBeVisible();

  // Se deshace la última, y la anterior se queda.
  await page.getByRole("button", { name: "Deshacer importación" }).click();
  await page.getByRole("button", { name: "Deshacer", exact: true }).click();
  await expect(page.getByText("Importación deshecha").last()).toBeVisible();
  await chooseFile(page, "2026.csv", first);
  await expect(page.getByRole("heading", { name: "Nada nuevo que apuntar" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Importar \d/ })).toHaveCount(0);
});
