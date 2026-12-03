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

    // Público: apagado por defecto.
    const publicSwitch = main.getByRole("switch", { name: "Perfil público" });
    await expect(publicSwitch).toHaveAttribute("aria-checked", "false");
    await publicSwitch.click();
    await expect(publicSwitch).toHaveAttribute("aria-checked", "true");
    await expect(main.getByRole("textbox", { name: "Enlace de tu perfil" })).toHaveValue(new RegExp(`/u/${handle}$`));

    const inviteLink = await main.getByRole("textbox", { name: "Tu enlace de invitación" }).inputValue();
    const invitePath = new URL(inviteLink).pathname;
    const code = invitePath.split("/").pop() ?? "";
    expect(invitePath).toMatch(/^\/r\/[a-z2-9]{8}$/);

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
      await visitor.waitForURL(`**/registro?ref=${code}`);

      // La invitación lleva al registro con el código.
      await visitor.goto(invitePath);
      await expect(visitor.getByRole("heading", { level: 1, name: new RegExp(`${publicName} te invita a ControlDiario`) })).toBeVisible();
      await visitor.getByRole("link", { name: "Crear mi cuenta gratis" }).click();
      await visitor.waitForURL(`**/registro?ref=${code}`);
      await expect(visitor.getByRole("heading", { name: "Crea tu cuenta" })).toBeVisible();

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
});
