import { expect, test } from "@playwright/test";
import { RECEIPT_PHOTO, apiSignUp, dismissCookieNotice } from "./helpers";

test.describe("perfil: foto, marco, perfil público e invitación", () => {
  // Usuario aparte: el perfil público y la dirección no deben chocar con el usuario principal.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("personalizar el perfil, hacerlo público y compartirlo", async ({ page, browser }) => {
    const user = await apiSignUp(page.request, "perfil");
    const handle = `e2e${Date.now().toString(36)}`.slice(0, 20);
    const publicName = "Ana Perfil E2E";

    await page.goto("/app/perfil");
    await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();
    await dismissCookieNotice(page);
    const main = page.locator("main");

    // Foto: se reduce en el navegador y el servidor la recodifica.
    await page.getByTestId("perfil-foto-input").setInputFiles(RECEIPT_PHOTO);
    await expect(page.getByText("Foto actualizada").first()).toBeVisible({ timeout: 40_000 });
    await expect(main.locator('img[src*="/api/profile/avatar?v="]').first()).toBeVisible();
    await expect(main.getByRole("button", { name: "Quitar foto" })).toBeVisible();

    // Un marco gratuito.
    const ocean = main.locator('[data-frame-option="oceano"]');
    await ocean.click();
    await expect(ocean).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Marco «Océano» puesto").first()).toBeVisible();

    // Nombre y dirección pública (validación en vivo).
    await main.getByLabel("Nombre público").fill(publicName);
    const address = main.getByLabel("Dirección pública");
    await address.fill("a b");
    await expect(main.getByText(/Sin espacios/)).toBeVisible();
    await address.fill(handle);
    await expect(main.getByText(`/u/${handle}`)).toBeVisible();
    await main.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByText("Perfil guardado").first()).toBeVisible();

    // Recién guardada, la dirección aún no lleva a ninguna parte: se avisa y se ofrece hacerlo público.
    await expect(main.getByText("Tu perfil es privado: ese enlace aún no se abre para nadie.")).toBeVisible();
    await expect(main.getByRole("button", { name: "Hacer público" })).toBeVisible();

    // Público: apagado por defecto.
    const publicSwitch = main.getByRole("switch", { name: "Perfil público" });
    await expect(publicSwitch).toHaveAttribute("aria-checked", "false");
    await publicSwitch.click();
    await expect(publicSwitch).toHaveAttribute("aria-checked", "true");
    await expect(main.getByRole("textbox", { name: "Enlace de tu perfil" })).toHaveValue(new RegExp(`/u/${handle}$`));

    const inviteLink = await main.getByRole("textbox", { name: "Tu enlace de invitación" }).inputValue();
    const invitePath = new URL(inviteLink).pathname;
    expect(invitePath).toBe(`/r/${handle}`);
    await expect(main.getByText(`Quien lo abra verá «${publicName} te invita a Velora».`)).toBeVisible();
    await expect(main.getByRole("button", { name: "Hacer público" })).toHaveCount(0);

    // Sin sesión: el perfil público solo enseña lo público.
    const guest = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const visitor = await guest.newPage();
      const res = await visitor.goto(`/u/${handle}`);
      expect(res?.status()).toBe(200);
      await expect(visitor.getByRole("heading", { level: 1, name: publicName })).toBeVisible();
      await expect(visitor.getByText(`@${handle}`)).toBeVisible();
      await expect(visitor.locator(`img[src*="/api/public/avatar/${handle}"]`)).toBeVisible();
      const html = await visitor.content();
      expect(html).not.toContain(user.email);
      expect(html).not.toContain("@caudal.test");
      expect(html).toContain('name="robots" content="noindex, nofollow"');
      await expect(visitor.getByRole("link", { name: "Denunciar este perfil" })).toHaveAttribute("href", /^mailto:/);

      await dismissCookieNotice(visitor);
      await visitor.getByRole("link", { name: "Crear mi cuenta" }).click();
      await visitor.waitForURL(/\/registro\?ref=[a-z2-9]{8}$/);
      const registerUrl = visitor.url();

      // La invitación lleva al registro con el código.
      await visitor.goto(invitePath);
      await expect(visitor.getByRole("heading", { level: 1, name: new RegExp(`${publicName} te invita a Velora`) })).toBeVisible();
      await expect(visitor.getByRole("link", { name: `Ver el perfil de ${publicName}` })).toHaveAttribute("href", `/u/${handle}`);
      await visitor.getByRole("link", { name: "Crear mi cuenta gratis" }).click();
      await visitor.waitForURL(registerUrl);
      await expect(visitor.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();

      // Quien antes se da una vuelta por la portada no pierde la invitación.
      await visitor.goto(invitePath);
      await visitor.getByRole("banner").getByRole("link", { name: "Velora, inicio" }).click();
      await expect(visitor.getByRole("heading", { level: 1 })).not.toContainText("te invita");
      await visitor.locator("main").getByRole("link", { name: "Crear cuenta gratis" }).first().click();
      await visitor.waitForURL(registerUrl);

      // Un enlace que no es de nadie lo dice, y deja registrarse.
      await visitor.goto("/r/no-existe-nunca");
      await expect(visitor.getByText(/Este enlace no es de nadie/)).toBeVisible();

      // Un perfil que no existe da 404 (igual que uno privado).
      expect((await visitor.goto("/u/no-existe-nunca-e2e"))?.status()).toBe(404);
    } finally {
      await guest.close();
    }

    // Al volver a privado deja de verse.
    await publicSwitch.click();
    await expect(publicSwitch).toHaveAttribute("aria-checked", "false");
    const after = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      expect((await (await after.newPage()).goto(`/u/${handle}`))?.status()).toBe(404);
    } finally {
      await after.close();
    }
  });

  test("compartir datos: sin cuenta, solo nombres; con cuenta, los números en solo lectura", async ({ page, browser }) => {
    test.setTimeout(180_000);
    await apiSignUp(page.request, "comparte");
    const handle = `num${Date.now().toString(36)}`.slice(0, 20);
    const bank = "Banco Compartido";
    const main = page.locator("main");

    await page.goto("/app/cuentas");
    await dismissCookieNotice(page);
    await page.getByRole("button", { name: "Crear la primera" }).click();
    const account = page.getByRole("dialog");
    await account.getByLabel("Nombre").fill(bank);
    await account.getByLabel("Saldo actual").fill("3456,78");
    await account.getByRole("button", { name: "Crear cuenta" }).click();
    await expect(account).toBeHidden();

    await page.goto("/app/movimientos?nuevo=gasto");
    const form = page.getByRole("dialog");
    await form.getByLabel("Importe").fill("21,43");
    await form.getByRole("radio", { name: "Supermercado" }).click();
    await form.getByLabel(/^Comercio/).fill("Tienda Secreta");
    await form.getByRole("button", { name: "Guardar gasto" }).click();
    await expect(form).toBeHidden();

    await page.goto("/app/perfil");
    await main.getByLabel("Nombre público").fill("Lola Números");
    await main.getByLabel("Dirección pública").fill(handle);
    await main.getByRole("button", { name: "Guardar cambios" }).click();
    await main.getByRole("button", { name: "Hacer público" }).click();
    const accountSwitch = main.getByRole("switch", { name: bank });
    await expect(accountSwitch).toHaveAttribute("aria-checked", "false");
    await accountSwitch.click();
    await expect(accountSwitch).toHaveAttribute("aria-checked", "true");
    await expect(main.getByRole("switch", { name: "Con el comercio o concepto" })).toBeEnabled();

    const guestContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    const memberContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      // Sin cuenta: el nombre de la cuenta y ni una cifra, tampoco en el código de la página.
      const guest = await guestContext.newPage();
      const response = await guest.goto(`/u/${handle}`);
      const html = (await response?.text()) ?? "";
      expect(html).toContain(bank);
      for (const secret of ["3435", "3.435", "3456", "2143", "21,43", "Tienda Secreta"]) expect(html, secret).not.toContain(secret);
      await expect(guest.getByRole("heading", { name: "Crea tu cuenta para ver los números de Lola Números" })).toBeVisible();
      await expect(guest.getByText(/no los comprueba, y nada de esto es una recomendación/)).toBeVisible();
      await expect(guest.locator("main").getByRole("link", { name: "Crear mi cuenta" })).toHaveAttribute(
        "href",
        new RegExp(`^/registro\\?next=${encodeURIComponent(`/u/${handle}`)}&ref=[a-z2-9]{8}$`),
      );

      // Con cuenta: saldo y movimientos, sin comercio y sin nada que tocar.
      const member = await memberContext.newPage();
      await apiSignUp(memberContext.request, "mira");
      await member.goto(`/u/${handle}`);
      const seen = member.locator("main");
      await expect(seen.getByText(/3\.?435,35/).first()).toBeVisible();
      await dismissCookieNotice(member);
      await seen.getByRole("link", { name: /Ver sus movimientos/ }).click();
      await expect(member.getByRole("heading", { level: 1, name: bank })).toBeVisible();
      await expect(seen.getByText("Supermercado").first()).toBeVisible();
      await expect(seen.getByText("Tienda Secreta")).toHaveCount(0);
      await expect(seen.getByRole("button")).toHaveCount(0);
      await expect(seen.getByRole("textbox")).toHaveCount(0);
      await expect(seen.locator('a[href^="/app"]')).toHaveCount(0);
      const detail = member.url();

      // La página de la cuenta, sin sesión, devuelve al perfil.
      await guest.goto(detail);
      expect(new URL(guest.url()).pathname).toBe(`/u/${handle}`);

      // Con el comercio encendido sí se lee; al apagar la cuenta deja de verse.
      const concepts = main.getByRole("switch", { name: "Con el comercio o concepto" });
      await concepts.click();
      await expect(concepts).toBeEnabled();
      await member.goto(detail);
      await expect(seen.getByText("Tienda Secreta")).toBeVisible();
      await accountSwitch.click();
      await expect(accountSwitch).toHaveAttribute("aria-checked", "false");
      await expect(accountSwitch).toBeEnabled();
      expect((await member.goto(detail))?.status()).toBe(404);
      await member.goto(`/u/${handle}`);
      await expect(seen.getByText(bank)).toHaveCount(0);
    } finally {
      await guestContext.close();
      await memberContext.close();
    }
  });
});
