import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { apiSignUp } from "./helpers";

/** Primer uso: de la cuenta recién creada al primer gasto, la vista de ejemplo y las pantallas vacías. */

const NO_SESSION = { cookies: [], origins: [] };

const guide = (page: Page): Locator => page.getByRole("region", { name: "Por dónde empezar" });

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

/**
 * Una sola cuenta para todo el recorrido, en orden y con el gasto al final: el alta está limitada a
 * 5 por minuto e IP, y las demás pruebas también crean las suyas.
 */
test.describe.serial("cuenta recién creada", () => {
  let session: Awaited<ReturnType<BrowserContext["storageState"]>>;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: NO_SESSION });
    await apiSignUp(context.request, "primeruso");
    session = await context.storageState();
    await context.close();
  });

  test.use({ storageState: async ({}, provide) => provide(session) });

  test("la vista de ejemplo enseña la app con datos y no escribe nada", async ({ page }) => {
    await page.goto("/app");
    const writes: string[] = [];
    page.on("request", (request) => {
      if (request.method() !== "GET") writes.push(`${request.method()} ${request.url()}`);
    });

    await guide(page).getByRole("link", { name: "Ver un ejemplo" }).click();
    await expect(page).toHaveURL(/\/app\/ejemplo$/);
    const label = page.getByRole("note").filter({ hasText: "Datos de ejemplo: no se guardan en tu cuenta" });
    await expect(label).toBeInViewport();
    const main = page.getByRole("main");
    for (const name of ["Ingresos y gastos", "Movimientos", "Inversiones", "Wallets, en solo lectura"]) {
      await expect(main.getByRole("heading", { name, exact: true })).toBeVisible();
    }
    await expect(main.getByRole("group", { name: /Compra de la semana/ })).toBeVisible();
    await expectNoOverflow(page);

    // El rótulo sigue a la vista al final de la página, junto al botón para empezar.
    const add = main.getByRole("link", { name: "Apuntar un gasto" });
    await add.scrollIntoViewIfNeeded();
    await expect(label).toBeInViewport();
    expect(writes).toEqual([]);

    await add.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goto("/app/movimientos");
    await expect(page.getByRole("heading", { name: "Aún no tienes movimientos" })).toBeVisible();

    // Traer el CSV del banco también vale para empezar.
    await main.getByRole("link", { name: "Importar movimientos" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Importar movimientos" })).toBeVisible();
  });

  test("las pantallas vacías ofrecen una sola acción y abre lo que promete", async ({ page }) => {
    const screens = [
      { path: "/app/movimientos", action: "Apuntar un gasto", others: ["Añadir", "Escanear ticket"] },
      { path: "/app/inversiones", action: "Añadir inversión", others: [] },
      { path: "/app/carteras", action: "Conectar wallet", others: ["Añadir wallet"] },
    ];
    for (const { path, action, others } of screens) {
      await page.goto(path);
      const main = page.getByRole("main");
      await expect(main.getByRole("button")).toHaveCount(1);
      const button = main.getByRole("button", { name: action, exact: true });
      await expect(button).toBeInViewport();
      for (const other of others) {
        await expect(main.getByRole("button", { name: other, exact: true })).toHaveCount(0);
        await expect(main.getByRole("link", { name: other, exact: true })).toHaveCount(0);
      }
      await expectNoOverflow(page);
      await button.click();
      await expect(page.getByRole("dialog")).toBeVisible();
    }
  });

  test("la guía, el ejemplo y las pantallas vacías también están en inglés", async ({ page, baseURL }) => {
    await page.context().addCookies([{ name: "velora-lang", value: "en", url: baseURL! }]);
    await page.goto("/app");
    const start = page.getByRole("region", { name: "Where to start" });
    await expect(start.getByRole("link", { name: "Add an expense" })).toBeInViewport();
    await start.getByRole("link", { name: "See an example" }).click();
    await expect(page.getByRole("note").filter({ hasText: "Sample data: nothing is saved to your account" })).toBeVisible();
    await expect(page.getByRole("group", { name: /Weekly shop/ })).toBeVisible();
    await page.goto("/app/movimientos");
    await expect(page.getByRole("main").getByRole("button", { name: "Add an expense" })).toBeVisible();
    await page.goto("/app/carteras");
    await expect(page.getByRole("main").getByRole("button", { name: "Connect wallet" })).toBeVisible();
  });

  test("una cuenta nueva apunta su primer gasto desde la guía y la oculta para siempre", async ({ page }) => {
    await page.goto("/app");

    // Lo primero tras el saludo, a la vista sin bajar, y sin cifras a cero ni accesos que compitan.
    const main = page.getByRole("main");
    const add = guide(page).getByRole("link", { name: "Apuntar un gasto" });
    await expect(add).toBeInViewport();
    await expect(main.getByRole("heading").nth(1)).toHaveText("Por dónde empezar");
    await expect(main.getByText(/0,00/)).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Acciones rápidas" })).toHaveCount(0);
    await expect(main.getByRole("heading", { name: "Últimos movimientos" })).toHaveCount(0);
    await expect(main.getByRole("heading", { name: "Herramientas" })).toBeVisible();
    await expectNoOverflow(page);

    // Abrir, importe, categoría y guardar.
    await add.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.locator('input[inputmode="decimal"]').first()).toBeFocused();
    await page.keyboard.type("12,50");
    await dialog.getByRole("radio", { name: /Supermercado/ }).click();
    await dialog.getByRole("button", { name: "Guardar gasto" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("button", { name: /12,50/ }).first()).toBeVisible();

    // De vuelta en el inicio: el gasto marcado, lo demás como opcional y el panel de siempre.
    await page.goto("/app");
    await expect(guide(page).getByText("Primer gasto apuntado")).toBeVisible();
    await expect(guide(page).getByRole("link", { name: "Apuntar un gasto" })).toHaveCount(0);
    await expect(guide(page).getByRole("link", { name: /Añadir una inversión/ })).toBeVisible();
    await expect(guide(page).getByRole("link", { name: /Conectar una wallet/ })).toBeVisible();
    await expect(main.getByRole("heading", { name: "Últimos movimientos" })).toBeVisible();
    await expectNoOverflow(page);

    await guide(page).getByRole("button", { name: "Ocultar la guía" }).click();
    await expect(guide(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
  });
});

test.describe("sin querer guía", () => {
  test.use({ storageState: NO_SESSION });

  test("ocultar la guía en una cuenta vacía deja el inicio normal", async ({ page }) => {
    await apiSignUp(page.request, "ocultar");
    await page.goto("/app");
    await guide(page).getByRole("button", { name: "Ocultar la guía" }).click();
    await expect(guide(page)).toHaveCount(0);
    await expect(page.getByRole("navigation", { name: "Acciones rápidas" })).toBeVisible();
  });
});
