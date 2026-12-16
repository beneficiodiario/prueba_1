import { expect, test } from "@playwright/test";

test("dividir un gasto lo apunta en Movimientos, y cada pago entra como ingreso", async ({ page }) => {
  const title = `Cena ${Date.now().toString(36)}`;
  const main = page.locator("main");
  await page.goto("/app/dividir");
  await main.getByRole("button", { name: /^(Nuevo|Dividir un gasto)$/ }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Concepto").fill(title);
  await form.getByLabel("Total").fill("100");
  await form.getByLabel("Categoría del gasto").selectOption({ label: "Restaurantes y bares" });
  await form.getByRole("button", { name: "Añadir persona" }).click();
  for (const [i, name] of ["Ana", "Luis", "Eva"].entries()) await form.getByLabel(`Nombre de la persona ${i + 1}`).fill(name);
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();

  const card = main.getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });
  await expect(card.getByText("Este gasto no está en Movimientos.")).toHaveCount(0);
  await card.getByRole("checkbox", { name: /Ana/ }).click();
  await expect(card.getByRole("checkbox", { name: /Ana/ })).toBeChecked();

  await page.goto(`/app/movimientos?q=${encodeURIComponent(title)}`);
  await expect(main.getByRole("button", { name: new RegExp(`Gasto de 100,00.*${title}`) })).toBeVisible();
  await expect(main.getByRole("button", { name: /Ingreso de 25,00.*Ana/ })).toBeVisible();

  await page.goto("/app/dividir");
  await card.getByRole("checkbox", { name: /Ana/ }).click();
  await expect(card.getByRole("checkbox", { name: /Ana/ })).not.toBeChecked();
  await card.getByRole("button", { name: `Editar ${title}` }).click();
  await form.getByRole("button", { name: "Eliminar reparto" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(card).toHaveCount(0);
  await page.goto(`/app/movimientos?q=${encodeURIComponent(title)}`);
  await expect(main.getByRole("button", { name: new RegExp(title) })).toHaveCount(0);
});
