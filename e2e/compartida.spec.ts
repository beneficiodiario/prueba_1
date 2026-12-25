import { expect, test, type Page } from "@playwright/test";
import { dismissCookieNotice, sendCodeAndEnter } from "./helpers";
import { freshUser } from "./fixtures";

async function createAccount(page: Page, name: string, balance: string) {
  await page.goto("/app/cuentas");
  await page.getByRole("button", { name: /^(Crear la primera|Nueva)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill(name);
  await dialog.getByLabel("Saldo actual").fill(balance);
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();
}

test("invitar a otra persona a una cuenta: se registra, la ve, apunta, y deja de verla al quitarla", async ({ page, browser, baseURL }) => {
  const tag = Date.now().toString(36);
  const home = `Casa ${tag}`;
  const secret = `Secreta ${tag}`;
  await createAccount(page, home, "1000");
  await createAccount(page, secret, "7777");

  // La persona titular crea el enlace.
  await page.getByRole("link", { name: new RegExp(home) }).click();
  await page.getByRole("button", { name: "Compartir", exact: true }).click();
  const share = page.getByRole("dialog");
  await share.getByRole("button", { name: "Crear enlace de invitación" }).click();
  const url = await share.getByLabel("Enlace de invitación", { exact: true }).inputValue();
  expect(url).toMatch(new RegExp(`^${baseURL}/unirse/[A-Za-z0-9_-]{32}$`));

  // Su pareja, en otro navegador y sin cuenta, la abre y se registra.
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL });
  const guest = await context.newPage();
  await guest.goto(url);
  await dismissCookieNotice(guest);
  await expect(guest.getByRole("heading", { level: 1, name: new RegExp(`comparte «${home}» contigo`) })).toBeVisible();
  const accept = new URL(url).pathname.replace("/unirse/", "/app/unirse/");
  await expect(guest.getByRole("link", { name: "Crear mi cuenta gratis y unirme" })).toHaveAttribute("href", `/registro?next=${encodeURIComponent(accept)}`);

  // Registro por la pantalla: al terminar vuelve solo a la invitación.
  const user = freshUser("pareja");
  await guest.getByRole("link", { name: "Crear mi cuenta gratis y unirme" }).click();
  await guest.getByPlaceholder("Cómo quieres que te llamemos").fill("Lucía");
  await guest.getByPlaceholder("nombre@correo.com").fill(user.email);
  await guest.getByRole("checkbox", { name: /He leído y acepto/ }).check();
  await guest.getByRole("checkbox", { name: /14 años/ }).check();
  await sendCodeAndEnter(guest, user.email);
  await guest.waitForURL(`**${accept}`);
  // Y con sesión, el enlace lleva directo a aceptar.
  await guest.goto(url);
  await expect(guest).toHaveURL(new RegExp("/app/unirse/"));
  await expect(guest.getByLabel("Tu nombre en la cuenta")).toHaveValue("Lucía");
  await guest.getByRole("button", { name: "Unirme a la cuenta" }).click();
  await expect(guest).toHaveURL(/\/app\/cuentas\/compartida\//);
  const sharedUrl = guest.url();

  // Apunta un gasto en la cuenta.
  await guest.getByRole("button", { name: "Gasto", exact: true }).click();
  const form = guest.getByRole("dialog");
  await form.getByLabel("Importe").fill("25");
  await form.getByRole("radio", { name: "Supermercado" }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();
  await expect(guest.locator("main").getByText("975,00").first()).toBeVisible();
  await expect(guest.locator("main").getByText(/^Tú · /)).toBeVisible();

  // Se puede denunciar a alguien de la cuenta sin salir de la app.
  await guest.getByRole("button", { name: "Denunciar a alguien" }).click();
  const report = guest.getByRole("dialog", { name: "Denunciar a alguien de esta cuenta" });
  await report.getByLabel("¿Qué ha pasado?").selectOption({ label: "Acoso, odio o amenazas" });
  await report.getByLabel("Detalles").fill("Prueba automática.");
  await report.getByRole("button", { name: "Enviar denuncia" }).click();
  await expect(guest.getByText("Denuncia enviada").first()).toBeVisible();
  await expect(report).toBeHidden();

  // Solo ve esa cuenta.
  await guest.goto("/app/cuentas");
  await expect(guest.getByRole("link", { name: new RegExp(home) })).toBeVisible();
  expect(await guest.content()).not.toContain(secret);

  // El enlace ya no vale para nadie más.
  const other = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL });
  const stranger = await other.newPage();
  await stranger.goto(url);
  await expect(stranger.getByText("Este enlace ya no vale")).toBeVisible();
  await other.close();

  // La titular ve el gasto, con quién lo apuntó, y le quita el acceso.
  await page.reload();
  await expect(page.locator("main").getByText(/^Lucía · /)).toBeVisible();
  await expect(page.locator("main").getByText("975,00").first()).toBeVisible();
  await page.getByRole("button", { name: "Compartir", exact: true }).click();
  await page.getByRole("button", { name: "Quitar a Lucía" }).click();
  await page.getByRole("button", { name: "Quitar", exact: true }).click();
  await expect(page.getByRole("status").filter({ hasText: "Lucía ya no ve esta cuenta" })).toBeVisible();
  await guest.goto(sharedUrl);
  expect(await guest.content()).not.toContain(home);
  await guest.goto("/app/cuentas");
  await expect(guest.getByRole("button", { name: "Crear la primera" })).toBeVisible();
  expect(await guest.content()).not.toContain(home);
  await expect(page.locator("main").getByText("Supermercado")).toBeVisible();
  await context.close();
});
