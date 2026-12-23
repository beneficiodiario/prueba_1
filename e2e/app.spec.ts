import { expect, test } from "@playwright/test";
import { listReceipts, scanAndSaveReceipt } from "./helpers";

/** Flujos principales de la zona privada con el usuario creado en auth.setup.ts. */

test("el panel de inicio carga y da acceso a las secciones", async ({ page }) => {
  await page.goto("/app");
  await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();
  await expect(page.getByRole("link", { name: "Escanear ticket" }).first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("añadir, editar y borrar un gasto", async ({ page }) => {
  const merchant = `Prueba ${Date.now().toString(36)}`;

  await page.goto("/app/movimientos?nuevo=gasto");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.locator('input[inputmode="decimal"]').first().fill("12,34");
  await dialog.getByRole("radio", { name: /Supermercado/ }).click();
  await dialog.getByPlaceholder("Ej.: Mercadona").fill(merchant);
  // La hora de ahora solo se propone si la compra es de hoy; la que se pone a mano se respeta.
  const time = dialog.getByLabel("Hora de la compra");
  await expect(time).toHaveValue(/^\d{2}:\d{2}$/);
  await dialog.getByRole("button", { name: "Ayer", exact: true }).click();
  await expect(time).toHaveValue("");
  await time.fill("11:20");
  await dialog.getByRole("button", { name: "Hoy", exact: true }).click();
  await expect(time).toHaveValue("11:20");
  await dialog.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(dialog).toBeHidden();

  const row = page.getByRole("button", { name: new RegExp(merchant) }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(/12,34/);

  // Editar el importe
  await row.click();
  await expect(dialog).toBeVisible();
  await expect(time).toHaveValue("11:20");
  await dialog.locator('input[inputmode="decimal"]').first().fill("20");
  await dialog.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: new RegExp(merchant) }).first()).toContainText(/20,00/);

  // Borrar
  await page.getByRole("button", { name: new RegExp(merchant) }).first().click();
  await page.getByRole("button", { name: "Eliminar movimiento" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByRole("button", { name: new RegExp(merchant) })).toHaveCount(0);
});

test("escanear un ticket rellena el gasto y lo guarda con su foto", async ({ page }) => {
  await page.goto("/app/escanear");
  await page.locator('input[type="file"]:not([capture])').setInputFiles("e2e/fixtures/ticket.jpg");

  const save = page.getByRole("button", { name: "Guardar gasto" });
  await expect(save).toBeVisible({ timeout: 100_000 });
  // Lo leído en el dispositivo: importe, comercio y fecha del ticket de prueba.
  await expect(page.locator('main input[inputmode="decimal"]').first()).toHaveValue("24,67");
  await expect(page.locator('main input[type="date"]').first()).toHaveValue("2026-12-01");
  await expect(page.getByLabel("Hora de la compra")).toHaveValue("19:42");
  await expect(page.locator("main").getByLabel("Comercio")).toHaveValue(/carrefour/i);

  await save.click();
  await expect(page.getByRole("heading", { name: "Gasto guardado" })).toBeVisible({ timeout: 40_000 });

  const receipts = await listReceipts(page.request);
  expect(receipts.length).toBeGreaterThan(0);
  expect(receipts[0].transactionId).toBeTruthy();
  const image = await page.request.get(`/api/receipts/${receipts[0].id}/image`);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/jpeg");
  expect(image.headers()["cache-control"]).toContain("private");

  // La hora del ticket queda en el gasto.
  await page.goto(`/app/movimientos?editar=${receipts[0].transactionId}`);
  await expect(page.getByRole("dialog").getByLabel("Hora de la compra")).toHaveValue("19:42");
});

test("añadir una inversión en Bitcoin calcula las unidades con el precio de ese día", async ({ page }) => {
  const probe = await page.request.get("/api/market/search?q=bitcoin&kind=crypto");
  const reachable = probe.ok() && JSON.stringify(await probe.json()).toLowerCase().includes("bitcoin");
  test.skip(!reachable, "Sin conexión con los proveedores de precios");

  await page.goto("/app/inversiones?nueva=1");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("searchbox").fill("bitcoin");
  await dialog.getByRole("button", { name: /Bitcoin/ }).first().click();
  await dialog.locator('input[inputmode="decimal"]').first().fill("100");
  await dialog.locator('input[type="date"]').fill("2025-12-02");
  await expect(dialog.getByText(/Recibiste/)).toBeVisible({ timeout: 45_000 });
  await dialog.getByRole("button", { name: "Guardar inversión" }).click();
  await expect(dialog).toBeHidden({ timeout: 45_000 });

  await expect(page.getByText("Valor de tu cartera")).toBeVisible();
  await expect(page.getByRole("link", { name: /Bitcoin/ }).first()).toBeVisible();
});

test("un ETF de nombre largo no ensancha la pantalla de inversiones", async ({ page }) => {
  const probe = await page.request.get("/api/market/search?q=VWCE&kind=etf");
  const reachable = probe.ok() && JSON.stringify(await probe.json()).includes("VWCE.DE");
  test.skip(!reachable, "Sin conexión con los proveedores de precios");

  await page.goto("/app/inversiones?nueva=1");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("radio", { name: "ETF y fondos" }).click();
  await dialog.getByRole("searchbox").fill("VWCE");
  await dialog.getByRole("button", { name: /VWCE\.DE/ }).first().click();
  await dialog.locator('input[inputmode="decimal"]').first().fill("500");
  await expect(dialog.getByText(/Recibiste/)).toBeVisible({ timeout: 45_000 });
  await dialog.getByRole("button", { name: "Guardar inversión" }).click();
  await expect(dialog).toBeHidden({ timeout: 45_000 });

  const row = page.getByRole("link", { name: /VWCE\.DE/ }).first();
  await expect(row).toBeVisible();
  // Con la página desbordada, el móvil amplía el ancho de la ventana: se mide contra la pantalla.
  const screen = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(screen + 1);
  const box = (await row.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(screen);
});

test("una frase semilla se bloquea en el navegador y no se envía", async ({ page }) => {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET" && request.url().includes("/api/wallets")) sent.push(request.url());
  });

  await page.goto("/app/carteras?nueva=1");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole("textbox").first();
  await field.fill("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
  await expect(dialog.getByText(/frase semilla/i).first()).toBeVisible();
  await expect(field).toHaveValue("");
  expect(sent).toEqual([]);
});

test("conectar una dirección pública de Bitcoin muestra su saldo en modo lectura", async ({ page }) => {
  const address = "1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa";
  const existing = await page.request.get("/api/wallets");
  const already = JSON.stringify(await existing.json()).includes(address);

  if (!already) {
    await page.goto("/app/carteras?nueva=1");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("textbox").first().fill(address);
    await dialog.getByRole("button", { name: "Conectar en modo lectura" }).click();
    // Depende de servicios públicos de la cadena: si no responden, la prueba se omite.
    const connected = await dialog
      .getByRole("heading", { name: "Wallet conectada" })
      .waitFor({ state: "visible", timeout: 60_000 })
      .then(
        () => true,
        () => false,
      );
    test.skip(!connected, "El explorador público de Bitcoin no ha respondido");
    await expect(dialog.getByText(/BTC/).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Listo" }).click();
    await expect(dialog).toBeHidden();
  }

  await page.goto("/app/carteras");
  await expect(page.getByText("Solo lectura").first()).toBeVisible();
  await expect(page.getByText(/1A1zP1/).first()).toBeVisible();
});

test("el escáner deja el gasto visible en movimientos", async ({ page }) => {
  const before = await listReceipts(page.request);
  if (before.length === 0) await scanAndSaveReceipt(page);
  await page.goto("/app/movimientos");
  await expect(page.getByRole("button", { name: /Carrefour/ }).first()).toBeVisible();
});
