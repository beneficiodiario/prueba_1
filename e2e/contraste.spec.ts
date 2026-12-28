import { expect, test, type Page } from "@playwright/test";
import { STORAGE_WITHOUT_SESSION, dismissCookieNotice } from "./helpers";

const contrastSwitch = (page: Page) => page.getByRole("switch", { name: "Alto contraste" });
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("contrast"));

test.describe("visitante", () => {
  test.use({ storageState: STORAGE_WITHOUT_SESSION });

  test("se activa en el registro, sin borrar lo escrito, y sigue puesto al cambiar de página", async ({ page }) => {
    await page.goto("/registro");
    await dismissCookieNotice(page);
    const html = page.locator("html");
    const name = page.getByPlaceholder("Cómo quieres que te llamemos");
    await name.fill("Ana");
    await expect(html).not.toHaveAttribute("data-contrast");
    const income = page.locator("main .text-income");
    const before = await income.evaluate((el) => getComputedStyle(el).color);

    await contrastSwitch(page).click();
    await expect(contrastSwitch(page)).toBeChecked();
    await expect(html).toHaveAttribute("data-contrast", "high");
    expect(await income.evaluate((el) => getComputedStyle(el).color)).not.toBe(before);
    await expect(name).toHaveValue("Ana");

    await page.goto("/login");
    await expect(html).toHaveAttribute("data-contrast", "high");
  });
});

test("en Ajustes se activa, aguanta la recarga y al apagarlo no deja nada guardado", async ({ page }) => {
  await page.goto("/app/ajustes");
  await dismissCookieNotice(page);
  await contrastSwitch(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await page.reload();
  await expect(contrastSwitch(page)).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");

  await contrastSwitch(page).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-contrast");
  expect(await stored(page)).toBeNull();
});
