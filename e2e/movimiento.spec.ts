import { expect, test, type Page } from "@playwright/test";

/** Errores de la página y de la consola: un desajuste de hidratación llega como «Minified React error #418». */
function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

test.describe("con «reducir movimiento»", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" }, colorScheme: "dark" });

  test("la portada hidrata sin errores, conserva el tema oscuro y enseña las demos ya terminadas", async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    // La demo del ticket pasa a su último paso en cuanto la página está hidratada.
    await expect(page.getByText("Gasto guardado", { exact: true })).toBeVisible();
    await expect(page.locator("html")).toHaveClass(/(^| )dark( |$)/);
    expect(errors).toEqual([]);
  });

  for (const path of ["/app/inversiones", "/app/escanear"]) {
    test(`${path} hidrata sin errores`, async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto(path, { waitUntil: "networkidle" });
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("html")).toHaveClass(/(^| )dark( |$)/);
      expect(errors).toEqual([]);
    });
  }
});

test("la portada no se desborda al estrechar la ventana sin recargar", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 860 });
  await page.goto("/");
  // Los gráficos miden su caja después de hidratar.
  await expect(page.locator("#funciones [role=group] > svg")).toBeAttached();
  for (const width of [700, 430, 390, 320]) {
    await page.setViewportSize({ width, height: 860 });
    // En el proyecto móvil la página desbordada amplía la ventana: se mide contra el ancho pedido.
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth), { message: `${width} px` }).toBeLessThanOrEqual(width + 1);
  }
});
