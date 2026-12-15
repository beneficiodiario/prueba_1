import { expect, test } from "@playwright/test";
import { freshUser } from "./fixtures";

test.describe("visitante", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("el interruptor de la cabecera cambia la portada y se recuerda", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await page.getByRole("button", { name: "Switch to English" }).first().click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/expenses/i);
    await page.goto("/legal/privacidad");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/privacy/i);
    await page.goto("/control-de-gastos");
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/track your expenses/i);
  });

  test("/en y /es entran con el idioma ya puesto", async ({ page }) => {
    await page.goto("/en");
    await expect(page).toHaveURL(/\/$/);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await page.goto("/es");
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
  });

  test("el registro empieza eligiendo idioma y la cuenta nace en inglés", async ({ page, browser }) => {
    const user = freshUser("idioma");
    await page.goto("/registro");
    await page.getByPlaceholder("Cómo quieres que te llamemos").fill(user.name);
    await page.getByRole("radiogroup", { name: "Idioma / Language" }).getByText("English").click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Create your account");
    // Cambiar de idioma no borra lo escrito.
    await expect(page.locator("input[autocomplete=name]")).toHaveValue(user.name);

    const gotIt = page.getByRole("button", { name: "Got it" });
    if (await gotIt.isVisible()) await gotIt.click();
    await page.getByPlaceholder("name@email.com").fill(user.email);
    for (const box of await page.getByRole("checkbox").all()) await box.check();
    await page.getByRole("button", { name: "Send code", exact: true }).click();
    await page.getByRole("button", { name: "Show my code" }).click();
    await page.waitForURL("**/app");
    await expect(page.locator("html")).toHaveAttribute("lang", "en");

    // En otro dispositivo (sin la cookie de idioma) la cuenta sigue en inglés.
    const { cookies, origins } = await page.context().storageState();
    const other = await browser.newContext({
      locale: "es-ES",
      storageState: { cookies: cookies.filter((c) => c.name !== "velora-lang"), origins },
    });
    const otherPage = await other.newPage();
    await otherPage.goto("/app/ajustes");
    await expect(otherPage.getByRole("heading", { level: 1 })).toHaveText("Settings");
    await other.close();
  });
});

test("en Ajustes se cambia a inglés y se vuelve al español", async ({ page }) => {
  await page.goto("/app/ajustes");
  const language = page.getByRole("radiogroup", { name: "Idioma / Language" });
  await language.getByText("English").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Settings");
  await language.getByText("Español").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ajustes");
});
