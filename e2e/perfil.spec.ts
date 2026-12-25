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

    // Su plan se ve aquí y lleva a «Planes», que sabe volver. Mientras no se venda, no hay nada que comprar.
    await main.getByRole("region", { name: "Tu plan" }).getByRole("link", { name: /Gratis/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Planes" })).toBeVisible();
    await expect(main.getByText("Tienes el plan gratis.")).toBeVisible();
    await expect(main.getByRole("button", { name: /Comprar/ })).toHaveCount(0);
    await main.getByRole("link", { name: "Mi perfil" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Mi perfil" })).toBeVisible();

    // Foto: se reduce en el navegador y el servidor la recodifica.
    await page.getByTestId("perfil-foto-input").setInputFiles(RECEIPT_PHOTO);
    await expect(page.getByText("Foto actualizada").first()).toBeVisible({ timeout: 40_000 });
    await expect(main.locator('img[src*="/api/profile/avatar?v="]').first()).toBeVisible();
    await expect(main.getByRole("button", { name: "Quitar foto" })).toBeVisible();

    // La misma foto sale en la tarjeta «Perfil» de Ajustes (antes salía la inicial).
    await page.goto("/app/ajustes");
    await expect(main.getByRole("region", { name: "Perfil", exact: true }).locator('img[src*="/api/profile/avatar?v="]')).toBeVisible();
    await page.goto("/app/perfil");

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

      await dismissCookieNotice(visitor);
      // Se denuncia sin salir de la app y sin cuenta; para bloquear hace falta tenerla.
      await expect(visitor.getByRole("button", { name: "Bloquear" })).toHaveCount(0);
      await visitor.getByRole("button", { name: "Denunciar este perfil" }).click();
      const report = visitor.getByRole("dialog", { name: `Denunciar a @${handle}` });
      await report.getByRole("button", { name: "Enviar denuncia" }).click();
      await expect(report.getByText("Elige un motivo.")).toBeVisible();
      await report.getByLabel("¿Qué pasa con este perfil?").selectOption({ label: "Otro motivo" });
      await report.getByRole("button", { name: "Enviar denuncia" }).click();
      await expect(report.getByText("Cuéntanos qué pasa.")).toBeVisible();
      await report.getByLabel("Detalles").fill("Prueba automática.");
      await report.getByRole("button", { name: "Enviar denuncia" }).click();
      await expect(visitor.getByText("Denuncia enviada").first()).toBeVisible();
      await expect(report).toBeHidden();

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

  test("bloquear a una persona y desbloquearla", async ({ page, browser }) => {
    const stamp = Date.now().toString(36);
    const [ana, luis] = [`ana${stamp}`.slice(0, 20), `luis${stamp}`.slice(0, 20)];
    const makePublic = async (p: typeof page, prefix: string, handle: string) => {
      await apiSignUp(p.request, prefix);
      await p.goto("/app/perfil");
      await dismissCookieNotice(p);
      const main = p.locator("main");
      await main.getByLabel("Dirección pública").fill(handle);
      await main.getByRole("button", { name: "Guardar cambios" }).click();
      await expect(p.getByText("Perfil guardado").first()).toBeVisible();
      await main.getByRole("switch", { name: "Perfil público" }).click();
      await expect(main.getByRole("switch", { name: "Perfil público" })).toHaveAttribute("aria-checked", "true");
    };
    await makePublic(page, "bloquea", ana);
    const other = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const luisPage = await other.newPage();
      await makePublic(luisPage, "bloqueado", luis);
      expect((await luisPage.goto(`/u/${ana}`))?.status()).toBe(200);

      // En el propio perfil no hay a quién denunciar ni bloquear.
      await page.goto(`/u/${ana}`);
      await expect(page.getByText(`@${ana}`)).toBeVisible();
      await expect(page.getByRole("button", { name: /Denunciar|Bloquear/ })).toHaveCount(0);

      await page.goto(`/u/${luis}`);
      await page.getByRole("button", { name: "Bloquear" }).click();
      await page.getByRole("dialog", { name: `¿Bloquear a @${luis}?` }).getByRole("button", { name: "Bloquear" }).click();
      await expect(page.getByRole("heading", { level: 1, name: `Has bloqueado a @${luis}` })).toBeVisible();
      // Con su cuenta, para la otra persona es como si no existiera.
      expect((await luisPage.goto(`/u/${ana}`))?.status()).toBe(404);

      await page.goto("/app/perfil");
      const blocked = page.getByRole("region", { name: "Personas bloqueadas" });
      await expect(blocked.getByText(`@${luis}`)).toBeVisible();
      await blocked.getByRole("button", { name: `Desbloquear a @${luis}` }).click();
      await expect(blocked).toBeHidden();
      expect((await luisPage.goto(`/u/${ana}`))?.status()).toBe(200);
    } finally {
      await other.close();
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

  test("compartir solo un tipo de inversión, sin las cuentas", async ({ page, browser }) => {
    test.setTimeout(120_000);
    await apiSignUp(page.request, "portfolio");
    const handle = `inv${Date.now().toString(36)}`.slice(0, 20);
    const main = page.locator("main");

    await page.goto("/app/inversiones?nueva=1");
    await dismissCookieNotice(page);
    const form = page.getByRole("dialog");
    await form.getByRole("radio", { name: "Otro", exact: true }).click();
    await form.getByLabel("Nombre").fill("Piso de Cádiz");
    await form.getByLabel("Cuánto invertiste").fill("80000");
    await form.getByLabel("Cuánto vale hoy").fill("91234");
    await form.getByRole("button", { name: "Guardar activo" }).click();
    await expect(form).toBeHidden();

    await page.goto("/app/perfil");
    await main.getByLabel("Nombre público").fill("Lola Inversora");
    await main.getByLabel("Dirección pública").fill(handle);
    await main.getByRole("button", { name: "Guardar cambios" }).click();
    await main.getByRole("button", { name: "Hacer público" }).click();
    const investments = main.getByRole("group", { name: "Inversiones" });
    const kind = investments.getByRole("switch", { name: "Otros" });
    // Solo sale el tipo que tiene, y apagado.
    await expect(investments.getByRole("switch")).toHaveCount(1);
    await expect(kind).toHaveAttribute("aria-checked", "false");

    const memberContext = await browser.newContext({ storageState: { cookies: [], origins: [] } });
    try {
      const member = await memberContext.newPage();
      await apiSignUp(memberContext.request, "miraport");
      await member.goto(`/u/${handle}`);
      await expect(member.getByRole("heading", { level: 1, name: "Lola Inversora" })).toBeVisible();
      await expect(member.getByText("Piso de Cádiz")).toHaveCount(0);

      await kind.click();
      await expect(investments.getByRole("switch", { name: "Con tus compras y ventas" })).toBeEnabled();
      await member.goto(`/u/${handle}`);
      await expect(member.getByText("Piso de Cádiz")).toBeVisible();
      await expect(member.getByText(/91\.?234,00/).first()).toBeVisible();

      await kind.click();
      await expect(kind).toHaveAttribute("aria-checked", "false");
      await expect(kind).toBeEnabled();
      await member.goto(`/u/${handle}`);
      await expect(member.getByText("Piso de Cádiz")).toHaveCount(0);
    } finally {
      await memberContext.close();
    }
  });
});
