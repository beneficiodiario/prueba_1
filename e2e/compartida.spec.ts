import { expect, test, type Page } from "@playwright/test";
import { apiSignUp, dismissCookieNotice, sendCodeAndEnter, submitReport } from "./helpers";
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
  await submitReport(guest, report);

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

async function addExpense(page: Page, amount: string) {
  const form = page.getByRole("dialog");
  await form.getByLabel("Importe").fill(amount);
  await form.getByRole("radio", { name: "Supermercado" }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();
}

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "scroll horizontal").toBeLessThanOrEqual(0);

test("permiso y porcentaje: se ofrecen al invitar, se cambian, se liquida lo que se debe y se sale", async ({ page, browser, baseURL }) => {
  const home = `Piso ${Date.now().toString(36)}`;
  await createAccount(page, home, "1000");
  await page.getByRole("link", { name: new RegExp(home) }).click();
  await expect(page).toHaveURL(/\/app\/cuentas\/[^/]+$/);
  const ownerUrl = page.url();
  const main = page.locator("main");

  // Un porcentaje imposible no crea el enlace; uno bueno, sí, y dice lo que ofrece.
  await page.getByRole("button", { name: "Compartir", exact: true }).click();
  const share = page.getByRole("dialog");
  await share.getByRole("radio", { name: "Solo ver" }).click();
  await share.getByLabel(/^Su parte de la cuenta/).fill("140");
  await share.getByRole("button", { name: "Crear enlace de invitación" }).click();
  await expect(share.getByText("Escribe un porcentaje entre 0,01 y 100.")).toBeVisible();
  await share.getByLabel(/^Su parte de la cuenta/).fill("40");
  await expect(share.getByText(/Tu total contará solo tu parte de esta cuenta: 60\s%/)).toBeVisible();
  await share.getByRole("button", { name: "Crear enlace de invitación" }).click();
  await expect(share.getByText(/Ofrece: Solo ver · 40\s%/)).toBeVisible();
  const url = await share.getByLabel("Enlace de invitación", { exact: true }).inputValue();

  // Luis ve qué permiso y qué parte le ofrecen antes de aceptar.
  const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor } = test.info().project.use;
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] }, baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor });
  await apiSignUp(context.request, "luis");
  const guest = await context.newPage();
  const his = guest.locator("main");
  await guest.goto(url);
  await dismissCookieNotice(guest);
  await expect(his.getByText("Solo ver", { exact: true })).toBeVisible();
  await expect(his.getByText(/^40\s%$/)).toBeVisible();
  await guest.getByLabel("Tu nombre en la cuenta").fill("Luis");
  await noSideScroll(guest);
  await guest.getByRole("button", { name: "Unirme a la cuenta" }).click();
  await expect(guest).toHaveURL(/\/app\/cuentas\/compartida\//);
  const sharedUrl = guest.url();

  // Solo puede ver: saldo entero y su parte, sin botones para apuntar.
  await expect(his.getByText("1.000,00").first()).toBeVisible();
  await expect(his.getByText(/Tu parte \(40\s%\): 400,00/)).toBeVisible();
  await expect(guest.getByRole("button", { name: "Gasto", exact: true })).toHaveCount(0);

  // Suma su parte en su total, y solo su parte.
  await guest.getByRole("switch", { name: "Sumar mi parte en mi total" }).click();
  await expect(guest.getByRole("status").filter({ hasText: "Tu parte ya suma en tu total" })).toBeVisible();
  await guest.goto("/app/cuentas");
  await expect(his.getByText("Total en tus cuentas").locator("..")).toContainText("400,00");
  await noSideScroll(guest);

  // La titular apunta un gasto de 100: su parte baja y el balance dice quién le debe.
  await page.goto(ownerUrl);
  await main.getByRole("link", { name: "Movimiento", exact: true }).click();
  await addExpense(page, "100");
  await page.goto(ownerUrl);
  await expect(main.getByText("900,00").first()).toBeVisible();
  await expect(main.getByText(/Tu parte \(60\s%\): 540,00/)).toBeVisible();
  await expect(main.getByText(/^Luis te debe 40,00/)).toBeVisible();
  await noSideScroll(page);

  // Le deja apuntar y sube su parte al 50 %.
  await page.getByRole("button", { name: "Compartir", exact: true }).click();
  await page.getByRole("button", { name: "Cambiar permiso y parte de Luis" }).click();
  const terms = page.getByRole("dialog", { name: "Luis" });
  await terms.getByRole("radio", { name: "Ver y apuntar" }).click();
  await terms.getByLabel(/^Su parte de la cuenta/).fill("50");
  await terms.getByRole("button", { name: "Guardar" }).click();
  await expect(terms).toBeHidden();
  await expect(page.getByRole("dialog").getByText(/Ver y apuntar · 50\s%/)).toBeVisible();

  // Luis ya puede apuntar, pero no cambiar lo de la titular.
  await guest.goto(sharedUrl);
  await expect(his.getByText(/^Debes 50,00/)).toBeVisible();
  await his.getByRole("button", { name: /Supermercado/ }).click();
  const detail = guest.getByRole("dialog");
  await expect(detail.getByText("Con tu permiso puedes verlo, pero no cambiarlo.")).toBeVisible();
  await expect(detail.getByRole("button", { name: /Guardar|Eliminar/ })).toHaveCount(0);
  await guest.keyboard.press("Escape");
  await expect(detail).toBeHidden();
  await guest.getByRole("button", { name: "Gasto", exact: true }).click();
  await addExpense(guest, "20");
  await expect(his.getByText("880,00").first()).toBeVisible();

  // Pagó 20 de los 60 que le tocan: debe 40. Lo marca y el saldo no cambia.
  await expect(his.getByText(/^Debes 40,00/)).toBeVisible();
  await noSideScroll(guest);
  await his.getByRole("button", { name: "Marcar pagado" }).click();
  await guest.getByRole("dialog").getByRole("button", { name: "Marcar pagado" }).click();
  await expect(his.getByText("Estáis en paz: nadie debe nada.")).toBeVisible();
  await expect(his.getByText("880,00").first()).toBeVisible();

  // La titular lo ve, lo deshace y lo vuelve a marcar.
  await page.goto(ownerUrl);
  await expect(main.getByText("Estáis en paz: nadie debe nada.")).toBeVisible();
  await main.getByText("Pagos marcados (1)").click();
  await main.getByRole("button", { name: /^Deshacer: Luis te pagó 40,00/ }).click();
  await expect(main.getByText(/^Luis te debe 40,00/)).toBeVisible();
  await main.getByRole("button", { name: "Marcar pagado" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Marcar pagado" }).click();
  await expect(main.getByText("Estáis en paz: nadie debe nada.")).toBeVisible();
  await expect(main.getByText("880,00").first()).toBeVisible();

  // Luis sale: deja de verla y la cuenta vuelve a contar entera para la titular.
  await guest.goto(sharedUrl);
  await guest.getByRole("button", { name: "Salir de esta cuenta" }).click();
  await guest.getByRole("dialog").getByRole("button", { name: "Salir", exact: true }).click();
  await expect(guest).toHaveURL(/\/app\/cuentas$/);
  // Al navegar sin recargar, el documento conserva lo que trajo la carga anterior: se pide de nuevo al servidor.
  for (const url of ["/app/cuentas", sharedUrl, "/app"]) {
    await guest.goto(url);
    expect(await guest.content(), url).not.toContain(home);
  }
  await page.goto(ownerUrl);
  await expect(main.getByText("880,00").first()).toBeVisible();
  await expect(main.getByText(/Tu parte \(/)).toHaveCount(0);
  await context.close();
});
