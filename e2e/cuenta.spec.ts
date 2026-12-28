import { expect, test } from "@playwright/test";
import { apiSignUp, dismissCookieNotice, listReceipts, scanAndSaveReceipt, sendCodeAndEnter } from "./helpers";

test.describe("cuenta propia: exportar, cerrar sesión y volver a entrar", () => {
  // Usuario aparte: cerrar sesión no debe invalidar la del usuario principal.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("exportar los datos, cerrar sesión y entrar de nuevo", async ({ page }) => {
    const user = await apiSignUp(page.request, "cuenta");

    await page.goto("/app/ajustes");
    await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
    await expect(page.locator("main").getByText(user.email).first()).toBeVisible();

    // Portabilidad (RGPD): el JSON contiene la cuenta y nunca la contraseña.
    const exported = await page.request.get("/api/export?format=json");
    expect(exported.status()).toBe(200);
    expect(exported.headers()["content-disposition"]).toContain("attachment");
    const text = await exported.text();
    expect(text).toContain(user.email);
    expect(text).not.toContain(user.password);
    const csv = await page.request.get("/api/export?format=csv");
    expect(csv.status()).toBe(200);
    expect(csv.headers()["content-disposition"]).toContain(".csv");

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.waitForURL("**/login");
    await page.goto("/app");
    await expect(page).toHaveURL(/\/login/);

    // Vuelve a entrar con su contraseña (método secundario).
    await dismissCookieNotice(page);
    await page.getByRole("button", { name: "Entrar con contraseña" }).click();
    await page.getByPlaceholder("nombre@correo.com").fill(user.email);
    await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page.waitForURL("**/app");
    await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();

    // Y, sobre la misma cuenta, con un código por correo (método principal).
    await page.goto("/app/ajustes");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.waitForURL("**/login");
    await page.getByPlaceholder("nombre@correo.com").fill(user.email);
    await sendCodeAndEnter(page, user.email);
    await page.waitForURL("**/app");
    await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();
    await page.goto("/app/ajustes");
    await expect(page.locator("main").getByText(user.email).first()).toBeVisible();
  });

  // Pasados cinco minutos el router vuelve a pedir las direcciones que ya conocía. Si lo hace sin sesión, guarda que
  // «/app» acaba en «/login», y al entrar la pantalla se quedaba en blanco.
  test("volver a entrar con la pestaña abierta desde hace rato", async ({ page }) => {
    const user = await apiSignUp(page.request, "pestana");
    await page.clock.install();
    const signIn = async () => {
      await page.getByRole("button", { name: "Entrar con contraseña" }).click();
      await page.getByPlaceholder("nombre@correo.com").fill(user.email);
      await page.getByLabel("Contraseña", { exact: true }).fill(user.password);
      await page.getByRole("button", { name: "Entrar", exact: true }).click();
    };

    await page.goto("/app/ajustes");
    await dismissCookieNotice(page);
    await page.clock.fastForward("06:00");
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.waitForURL("**/login");
    await signIn();
    await page.waitForURL("**/app");
    await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();

    // Lo mismo si la sesión se acaba sola: el enlace lleva a entrar y, al entrar, a donde iba.
    await page.clock.fastForward("06:00");
    await page.context().clearCookies({ name: /session/ });
    await page.getByRole("link", { name: "Movimientos" }).first().click();
    await page.waitForURL("**/login?next=**");
    await signIn();
    await page.waitForURL("**/app/movimientos");
    await expect(page.getByRole("heading", { level: 1, name: "Movimientos" })).toBeVisible();
  });
});

test("un usuario no puede ver ni borrar los datos de otro", async ({ page, browser }) => {
  // Datos del usuario principal: un ticket con su gasto.
  let receipts = await listReceipts(page.request);
  if (receipts.length === 0) {
    await scanAndSaveReceipt(page);
    receipts = await listReceipts(page.request);
  }
  const receipt = receipts[0];
  expect(receipt.transactionId).toBeTruthy();

  // Un segundo usuario, en un navegador limpio.
  const intruderContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  try {
    await apiSignUp(intruderContext.request, "intruso");

    expect((await intruderContext.request.get(`/api/receipts/${receipt.id}/image`)).status()).toBe(404);
    expect((await intruderContext.request.delete(`/api/receipts/${receipt.id}`)).status()).toBe(404);
    expect(await listReceipts(intruderContext.request)).toHaveLength(0);
    const theirExport = await (await intruderContext.request.get("/api/export?format=json")).text();
    expect(theirExport).not.toContain(receipt.id);

    // Tampoco puede abrir el gasto ajeno por su dirección.
    const intruderPage = await intruderContext.newPage();
    await intruderPage.goto(`/app/movimientos?editar=${receipt.transactionId}`);
    await expect(intruderPage.getByRole("heading", { level: 1, name: "Movimientos" })).toBeVisible();
    await expect(intruderPage.getByRole("dialog")).toHaveCount(0);
    await expect(intruderPage.getByText(/Carrefour/)).toHaveCount(0);
  } finally {
    await intruderContext.close();
  }

  // El dueño sigue viendo su ticket.
  expect((await page.request.get(`/api/receipts/${receipt.id}/image`)).status()).toBe(200);
});
