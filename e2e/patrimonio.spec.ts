import { expect, test, type Page } from "@playwright/test";
import { apiSignUp } from "./helpers";

/** Desliza con un dedo de verdad (eventos táctiles del navegador, no de ratón). */
async function swipe(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const cdp = await page.context().newCDPSession(page);
  const steps = 12;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [from] });
  for (let i = 1; i <= steps; i++) {
    const point = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [point] });
    await page.waitForTimeout(16);
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await cdp.detach();
}

test.use({ storageState: { cookies: [], origins: [] } });

test("deslizar el inicio enseña el patrimonio total y vuelve al panel", async ({ page, isMobile }) => {
  await apiSignUp(page.request, "patrimonio");
  await page.goto("/app/cuentas");
  await page.getByRole("button", { name: "Crear la primera" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill("Banco");
  await dialog.getByLabel("Saldo actual").fill("1790");
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/app");
  const home = page.getByRole("heading", { level: 1, name: /Hola/ });
  const netWorth = page.getByRole("heading", { level: 1, name: "Patrimonio total" });
  const dots = page.getByRole("navigation", { name: "Vistas del inicio" });
  await expect(home).toBeVisible();

  if (!isMobile) {
    await expect(dots).toBeHidden();
    return;
  }

  // Dedo hacia la derecha: patrimonio. Hacia la izquierda: de vuelta.
  await swipe(page, { x: 90, y: 330 }, { x: 350, y: 335 });
  await expect(netWorth).toBeVisible();
  await expect(home).toBeHidden();
  await expect(page.locator('[data-view="net-worth"]')).toContainText(/1\.?790,00/);
  await expect(page.getByRole("group", { name: "Evolución de tu patrimonio" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await swipe(page, { x: 330, y: 330 }, { x: 60, y: 330 });
  await expect(home).toBeVisible();
  await expect(netWorth).toBeHidden();

  // El otro sentido también vale, aunque se haya bajado por la página.
  await swipe(page, { x: 200, y: 600 }, { x: 203, y: 250 });
  await expect(home).toBeAttached();
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await swipe(page, { x: 330, y: 330 }, { x: 60, y: 330 });
  await expect(netWorth).toBeInViewport();

  // Un gesto corto no cambia de vista, y los puntos hacen lo mismo sin deslizar.
  await swipe(page, { x: 200, y: 330 }, { x: 160, y: 330 });
  await page.waitForTimeout(600);
  await expect(netWorth).toBeVisible();
  await dots.getByRole("button", { name: "Resumen" }).click();
  await expect(home).toBeVisible();

  // Las acciones rápidas siguen teniendo su propio desplazamiento.
  const actions = page.getByRole("navigation", { name: "Acciones rápidas" });
  // La vista vecina también es "visible" mientras entra: se espera a que se asiente.
  await expect(page.locator('[data-view="net-worth"]')).toBeHidden();
  await actions.scrollIntoViewIfNeeded();
  const box = await actions.boundingBox();
  const y = (box?.y ?? 0) + (box?.height ?? 0) / 2;
  await swipe(page, { x: 330, y }, { x: 80, y });
  await expect.poll(() => actions.evaluate((el) => el.scrollLeft)).toBeGreaterThan(50);
  await expect(home).toBeVisible();
});
