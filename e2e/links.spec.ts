import { expect, test } from "@playwright/test";

test("ficha de un enlace sin invitación: no promete premio, abre la web oficial y cuenta el clic", async ({ page, context }) => {
  await context.route("https://shop.ledger.com/**", (route) => route.fulfill({ contentType: "text/html", body: "<title>Ledger</title>" }));
  await page.goto("/app/links/ledger");
  const main = page.locator("main");
  await expect(main.getByText("Enlace a la web oficial, sin invitación")).toBeVisible();
  await expect(main.getByRole("heading", { name: "Qué ganas con nuestro enlace" })).toHaveCount(0);

  const counted = page.waitForResponse((response) => response.url().endsWith("/api/links/click"));
  const opened = page.waitForEvent("popup");
  await main.getByRole("link", { name: "Ir a Ledger" }).click();
  expect((await counted).status()).toBe(200);
  await expect(await opened).toHaveTitle("Ledger");
});

test("compartir un link: desde el inicio, pujar, pagar en simulado y verlo en su hueco", async ({ page }) => {
  const title = `Mi canal ${Date.now().toString(36)}`;
  const main = page.locator("main");
  await page.goto("/app");
  const links = main.getByRole("region", { name: "Links de interés" });
  await expect(links.getByRole("link", { name: /Bitvavo.*Compra tus primeras criptos/ })).toBeVisible();
  // La sesión se comparte entre proyectos: el hueco puede estar libre o tener ya el link de la pasada anterior.
  await links.locator('a[href="/app/links#comparte"]').click();

  const slot = main.getByRole("region", { name: "Comparte tus links" });
  await slot.getByRole("button", { name: /^(Pujar|Subir mi puja) desde/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Enlace").fill("http://ejemplo.com");
  await sheet.getByLabel("Título").fill(title);
  await sheet.getByRole("button", { name: /^Pujar/ }).click();
  await expect(sheet.getByText("Tiene que ser una dirección https:// completa.")).toBeVisible();

  await sheet.getByLabel("Enlace").fill("https://ejemplo.com/canal");
  await sheet.getByRole("button", { name: /^Pujar/ }).click();
  await expect(sheet.getByText("Ahora no se cobra nada")).toBeVisible();
  await sheet.getByRole("button", { name: /^Simular pago de/ }).click();
  await expect(sheet.getByRole("heading", { name: "Tu link ya está puesto" })).toBeVisible();
  await sheet.getByRole("button", { name: /^(Listo|Dejarlo sin proteger)$/ }).click();

  await expect(slot.getByRole("link", { name: new RegExp(title) })).toHaveAttribute("href", "https://ejemplo.com/canal");
  // Los mandos de prueba no se enseñan en producción.
  await expect(slot.getByRole("button", { name: "Otro usuario puja" })).toHaveCount(0);
  await page.goto("/app");
  await expect(links.getByRole("link", { name: new RegExp(title) })).toBeVisible();
});
