import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { apiSignUp } from "./helpers";

/** Etiquetas y reglas: etiquetar, filtrar, crear una regla, aplicarla a lo antiguo y deshacer. */

const NO_SESSION = { cookies: [], origins: [] };

async function expectNoOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

async function addExpense(page: Page, amount: string, merchant: string, category: string) {
  await page.goto("/app/movimientos?nuevo=gasto");
  const form = page.getByRole("dialog");
  await form.getByLabel("Importe").fill(amount);
  await form.getByLabel("Comercio").fill(merchant);
  await form.getByRole("radio", { name: category }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();
}

const row = (page: Page, name: string | RegExp) => page.locator("main").getByRole("button", { name });
const ruleItem = (page: Page, title: string) => page.getByRole("region", { name: "Reglas" }).getByRole("listitem").filter({ hasText: title });

test.describe.serial("etiquetas y reglas", () => {
  let session: Awaited<ReturnType<BrowserContext["storageState"]>>;

  test.beforeAll(async ({ browser }) => {
    const context = await browser.newContext({ storageState: NO_SESSION });
    await apiSignUp(context.request, "reglas");
    session = await context.storageState();
    await context.close();
  });

  test.use({ storageState: async ({}, provide) => provide(session) });

  test("etiquetar varios movimientos a la vez, filtrar y sumar por etiqueta", async ({ page }) => {
    await addExpense(page, "30", "Hotel Sol", "Otros gastos");
    await addExpense(page, "12,50", "MERCADONA 1234", "Otros gastos");
    await addExpense(page, "7,50", "Mercadona Centro", "Otros gastos");

    // Los tres a la vez, con una etiqueta creada sobre la marcha.
    await page.getByRole("button", { name: "Seleccionar" }).click();
    const bar = page.getByRole("toolbar", { name: "Movimientos seleccionados" });
    await expect(bar.getByRole("button", { name: "Etiquetar" })).toBeDisabled();
    await row(page, /Hotel Sol/).click();
    await expect(row(page, /Hotel Sol/)).toHaveAttribute("aria-pressed", "true");
    await expect(bar.getByText("1 elegido")).toBeVisible();
    await bar.getByRole("button", { name: "Todos" }).click();
    await expect(bar.getByText("3 elegidos")).toBeVisible();
    await expectNoOverflow(page);
    await bar.getByRole("button", { name: "Etiquetar" }).click();
    let sheet = page.getByRole("dialog", { name: "Etiquetar movimientos" });
    await sheet.getByLabel("Nombre de la nueva etiqueta").fill("Diciembre");
    await sheet.getByRole("button", { name: "Crear etiqueta" }).click();
    await expect(sheet.getByRole("checkbox", { name: "Diciembre" })).toBeChecked();
    await sheet.getByRole("button", { name: "Guardar" }).click();
    await expect(sheet).toBeHidden();
    await expect(bar).toBeHidden();
    await expect(row(page, /etiquetas: Diciembre/)).toHaveCount(3);

    // Una más, solo al hotel y desde su formulario.
    await row(page, /Hotel Sol/).click();
    sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Nueva etiqueta" }).click();
    await sheet.getByLabel("Nombre de la nueva etiqueta").fill("Viaje");
    await sheet.getByLabel("Nombre de la nueva etiqueta").press("Enter");
    await expect(sheet.getByRole("button", { name: "Viaje" })).toHaveAttribute("aria-pressed", "true");
    await sheet.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(sheet).toBeHidden();
    await expect(row(page, /Hotel Sol.*etiquetas: Diciembre, Viaje/)).toBeVisible();

    await page.getByLabel("Filtrar por etiqueta").selectOption({ label: "Viaje" });
    await expect(page).toHaveURL(/etiqueta=/);
    await expect(row(page, /Mercadona/i)).toHaveCount(0);
    await expect(row(page, /Hotel Sol/)).toBeVisible();
    // Las sumas del periodo siguen enseñando todas, para poder cambiar de una a otra.
    await expect(page.getByRole("button", { name: /^Diciembre 3 movimientos.*50,00/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Viaje 1 movimiento.*30,00/ })).toHaveAttribute("aria-pressed", "true");
    await expectNoOverflow(page);
  });

  test("al cambiar una categoría se ofrece la regla, que se aplica a lo antiguo y se deshace", async ({ page }) => {
    await page.goto("/app/movimientos");
    await row(page, /Mercadona Centro/).click();
    const form = page.getByRole("dialog");
    await form.getByRole("radio", { name: "Supermercado" }).click();
    await form.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(form).toBeHidden();
    await page.getByRole("button", { name: "Crear regla" }).click();

    // Llega con la condición y la categoría puestas; se acorta para que valga con cualquier tienda.
    await expect(page).toHaveURL(/\/app\/reglas\?movimiento=/);
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: "Nueva regla" })).toBeVisible();
    await expect(sheet.getByLabel("Texto")).toHaveValue("Mercadona Centro");
    await expect(sheet.getByLabel("Categoría")).toHaveValue("supermercado");
    await sheet.getByLabel("Texto").fill("mercadona");
    await sheet.getByLabel("Nombre del comercio").fill("Mercadona");
    await sheet.getByRole("button", { name: "Crear regla" }).click();

    await expect(sheet.getByRole("heading", { name: "¿Y los que ya tienes?" })).toBeVisible();
    await expect(sheet.getByText("También cambiaría 2 movimientos que ya tienes")).toBeVisible();
    await sheet.getByRole("button", { name: "Cambiar los 2" }).click();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/\/app\/reglas$/);
    const undoCard = page.locator("main").getByText("cambió 2 movimientos que ya tenías");
    await expect(undoCard).toBeVisible();
    await expectNoOverflow(page);

    await page.goto("/app/movimientos");
    await expect(row(page, /· Mercadona · Supermercado/)).toHaveCount(2);

    await page.goto("/app/reglas");
    await page.locator("main").getByRole("button", { name: "Deshacer" }).click();
    await expect(undoCard).toBeHidden();
    await page.goto("/app/movimientos");
    await expect(row(page, /MERCADONA 1234.*Otros gastos/)).toBeVisible();
    await expect(row(page, /Mercadona Centro.*Supermercado/)).toBeVisible();
  });

  test("la regla propone la categoría en lo nuevo, sin pisar lo que se elija, y se puede pausar", async ({ page }) => {
    await page.goto("/app/movimientos?nuevo=gasto");
    const form = page.getByRole("dialog");
    await form.getByLabel("Importe").fill("20");
    await form.getByLabel("Comercio").fill("Mercadona Playa");
    await expect(form.getByRole("radio", { name: "Supermercado" })).toBeChecked();
    await expect(form.getByText(/Puesta por tu regla/)).toBeVisible();
    await form.getByRole("radio", { name: "Ocio y cultura" }).click();
    await expect(form.getByText(/Puesta por tu regla/)).toBeHidden();
    await form.getByRole("button", { name: "Guardar gasto" }).click();
    await expect(form).toBeHidden();
    await expect(row(page, /Mercadona Playa.*Ocio y cultura/)).toBeVisible();

    // En pausa ya no propone nada.
    await page.goto("/app/ajustes");
    await page.getByRole("link", { name: /Reglas y etiquetas/ }).click();
    const active = page.getByRole("switch", { name: /^Activa: / });
    await expect(active).toBeChecked();
    await active.click();
    await expect(active).not.toBeChecked();
    await expect(active).toBeEnabled();
    await page.goto("/app/movimientos?nuevo=gasto");
    await form.getByLabel("Comercio").fill("Mercadona Playa");
    await expect(form.getByRole("radio", { name: "Supermercado" })).not.toBeChecked();
  });

  test("gestionar: orden de las reglas, juntar y borrar etiquetas", async ({ page, isMobile }) => {
    await page.goto("/app/reglas");
    await page.getByRole("button", { name: "Nueva regla" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("button", { name: "Crear regla" }).click();
    await expect(sheet.getByText("Escribe al menos una letra o un número.")).toBeVisible();
    await sheet.getByLabel("Texto").fill("hotel");
    await sheet.getByRole("button", { name: "Añadir condición" }).click();
    await sheet.getByLabel("Qué se mira en la condición 2").selectOption("amount");
    await sheet.getByLabel("Desde").fill("100");
    await sheet.getByRole("button", { name: "Viaje" }).click();
    await sheet.getByLabel("Nombre de la regla (opcional)").fill("Hoteles caros");
    await sheet.getByRole("button", { name: "Crear regla" }).click();
    await expect(sheet).toBeHidden();

    // La nueva va arriba; se baja con el menú.
    const items = page.getByRole("region", { name: "Reglas" }).getByRole("listitem");
    await expect(items).toHaveCount(2);
    await expect(items.first()).toContainText("Hoteles caros");
    await expect(items.first()).toContainText("Si el comercio contiene «hotel» y el importe es desde 100,00");
    await page.getByRole("button", { name: "Opciones de Hoteles caros" }).click();
    await page.getByRole("menuitem", { name: "Bajar" }).click();
    await expect(items.last()).toContainText("Hoteles caros");
    await expectNoOverflow(page);

    // Juntar «Viaje» con «Diciembre»: el hotel llevaba las dos y se queda con una.
    if (isMobile) await page.getByRole("radio", { name: "Etiquetas" }).click();
    const tags = page.getByRole("region", { name: "Etiquetas" });
    await tags.getByRole("button", { name: /Viaje/ }).click();
    await sheet.getByLabel("Juntarla con otra").selectOption({ label: "Diciembre" });
    await sheet.getByRole("button", { name: "Juntar", exact: true }).click();
    await page.getByRole("dialog", { name: /¿Juntar/ }).getByRole("button", { name: "Juntar", exact: true }).click();
    await expect(tags.getByRole("listitem")).toHaveCount(1);
    await expectNoOverflow(page);

    // Borrar la que queda no borra los movimientos.
    await tags.getByRole("button", { name: /Diciembre/ }).click();
    await sheet.getByRole("button", { name: "Eliminar etiqueta" }).click();
    await page.getByRole("dialog", { name: /¿Eliminar «Diciembre»/ }).getByRole("button", { name: "Eliminar", exact: true }).click();
    await expect(tags.getByText("Aún no tienes etiquetas")).toBeVisible();
    if (isMobile) await page.getByRole("radio", { name: "Reglas" }).click();
    // La regla que solo ponía esa etiqueta se queda en pausa y lo dice.
    await expect(ruleItem(page, "Hoteles caros").getByRole("switch")).not.toBeChecked();
    await page.goto("/app/movimientos");
    await expect(row(page, /Hotel Sol/)).toBeVisible();
    await expect(row(page, /etiquetas:/)).toHaveCount(0);
  });
});
