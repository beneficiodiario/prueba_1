import { expect, test, type Page } from "@playwright/test";
import { addDays, todayISO } from "../src/lib/dates";

// Con el usuario principal (las altas por conexión están limitadas): nombres únicos en cada ejecución.
const today = todayISO();

interface NewGoal {
  name: string;
  target: string;
  deadline?: string;
  account?: string;
}

/** Desde la lista: crea el objetivo y acaba en su página. */
async function createGoal(page: Page, { name, target, deadline, account }: NewGoal) {
  await page.goto("/app/objetivos");
  await page.getByRole("button", { name: /^(Crear el primero|Crear un objetivo|Nuevo)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill(name);
  if (account) {
    await dialog.getByRole("radio", { name: "Con una cuenta" }).click();
    await dialog.getByLabel("Cuenta", { exact: true }).selectOption({ label: account });
  }
  await dialog.getByLabel("Quiero juntar").fill(target);
  if (deadline) await dialog.getByLabel("Fecha límite (opcional)").fill(deadline);
  await dialog.getByRole("button", { name: "Crear objetivo" }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

async function move(page: Page, kind: "Apartar" | "Retirar", amount: string) {
  await page.getByRole("button", { name: kind, exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Importe").fill(amount);
  await dialog.getByRole("button", { name: kind, exact: true }).click();
  return dialog;
}

async function deleteGoal(page: Page) {
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByRole("button", { name: "Eliminar objetivo" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Objetivos" })).toBeVisible();
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

const progress = (page: Page) => page.getByRole("progressbar", { name: "Avance", exact: true });

test("apartar a mano hasta conseguirlo: no es gasto, se celebra una vez y se archiva", async ({ page }, info) => {
  const name = `Viaje ${Date.now().toString(36)}`;
  const main = page.locator("main");

  // Se llega desde Herramientas, justo después de Cuentas.
  await page.goto("/app");
  if (info.project.name === "movil") await page.getByRole("button", { name: "Añadir movimiento o escanear ticket" }).click();
  const tools = page.getByRole("navigation", { name: "Herramientas" }).filter({ visible: true });
  await expect(tools.getByRole("link").nth(1)).toHaveText("Objetivos");
  await tools.getByRole("link", { name: "Objetivos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Objetivos" })).toBeVisible();

  await createGoal(page, { name, target: "1200", deadline: addDays(today, 180) });
  await expect(main.getByText(/al mes$/)).toBeVisible();
  await expect(main.getByText("Aún no se sabe")).toBeVisible();
  await expect(main.getByText(/no crea gastos/)).toBeVisible();

  await expect(await move(page, "Apartar", "300")).toBeHidden();
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "25");
  const tooMuch = await move(page, "Retirar", "300,01");
  await expect(tooMuch.getByText(/Solo hay 300,00/)).toBeVisible();
  await tooMuch.getByLabel("Importe").fill("60");
  await tooMuch.getByRole("button", { name: "Retirar", exact: true }).click();
  await expect(tooMuch).toBeHidden();
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "20");
  await expect(main.getByText("Retirada")).toBeVisible();
  await expectNoSidewaysScroll(page);

  // El más cercano sale en la tarjeta del inicio.
  await page.goto("/app");
  await expect(main.getByRole("link", { name: /Objetivos/ })).toContainText(`${name} · 20 %, faltan 960 €`);
  await expectNoSidewaysScroll(page);

  await page.goto("/app/objetivos");
  await main.getByRole("link", { name: new RegExp(name) }).click();
  await move(page, "Apartar", "1000");
  await expect(page.getByTestId("confeti")).toBeAttached();
  await expect(page.getByText("¡Objetivo conseguido!").first()).toBeVisible();
  await expect(main.getByText("Llevas 40,00 € de más.")).toBeVisible();
  await page.reload();
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "100");
  await expect(page.getByTestId("confeti")).toHaveCount(0);

  // Ni un movimiento, y todo en la descarga de datos.
  const data = (await (await page.request.get("/api/export?format=json")).json()) as {
    transactions: { merchant: string | null; note: string | null }[];
    goals: { name: string; contributions: { amountCents: number }[] }[];
  };
  expect(data.goals.find((g) => g.name === name)?.contributions.map((c) => c.amountCents)).toEqual([30_000, -6_000, 100_000]);
  expect(JSON.stringify(data.transactions)).not.toContain(name);

  await page.getByRole("button", { name: "Archivar" }).click();
  await expect(main.getByRole("heading", { name: "Archivados" })).toBeVisible();
  await main.getByRole("link", { name: new RegExp(name) }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Objetivos" })).toBeVisible();
  await expect(main.getByText(name)).toHaveCount(0);
});

test("con «reducir movimiento» se avisa sin confeti", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createGoal(page, { name: `Bici ${Date.now().toString(36)}`, target: "50" });
  await move(page, "Apartar", "50");
  await expect(page.getByText("¡Objetivo conseguido!").first()).toBeVisible();
  await expect(page.getByTestId("confeti")).toHaveCount(0);
  await deleteGoal(page);
});

test("dos objetivos en una cuenta se reparten el saldo, y al borrar la cuenta no se inventa el avance", async ({ page }) => {
  const tag = Date.now().toString(36);
  const account = `Ahorro ${tag}`;
  const main = page.locator("main");
  await page.goto("/app/cuentas");
  await page.getByRole("button", { name: /^(Crear la primera|Nueva)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nombre").fill(account);
  await dialog.getByLabel("Saldo actual").fill("1000");
  await dialog.getByRole("button", { name: "Crear cuenta" }).click();
  await expect(dialog).toBeHidden();

  await createGoal(page, { name: `Coche ${tag}`, target: "800", account });
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "100");
  // El que tiene fecha pasa delante: se queda 600 € y al otro le quedan 400 €.
  await createGoal(page, { name: `Curso ${tag}`, target: "600", deadline: addDays(today, 60), account });
  await expect(progress(page)).toHaveAttribute("aria-valuenow", "100");
  await expect(main.getByRole("heading", { name: "Reparto de la cuenta" })).toBeVisible();
  await expect(main.getByRole("listitem").filter({ hasText: `Coche ${tag}` })).toContainText("400 € de 800 €");
  await expectNoSidewaysScroll(page);

  await main.getByRole("link", { name: new RegExp(account) }).click();
  // La ficha del objetivo también tiene «Editar»: hay que estar ya en la de la cuenta.
  await expect(page.getByRole("heading", { level: 1, name: account })).toBeVisible();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByRole("button", { name: "Eliminar cuenta" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Cuentas" })).toBeVisible();

  for (const name of [`Coche ${tag}`, `Curso ${tag}`]) {
    await page.goto("/app/objetivos");
    await main.getByRole("link", { name: new RegExp(name) }).click();
    await expect(main.getByText(/La cuenta que hacía de avance ya no existe/)).toBeVisible();
    await deleteGoal(page);
  }
});

test("la vista de ejemplo enseña los objetivos", async ({ page }) => {
  await page.goto("/app/ejemplo");
  await expect(page.getByRole("heading", { name: "Objetivos" })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Avance de Viaje de verano" })).toHaveAttribute("aria-valuenow", "60");
  await expectNoSidewaysScroll(page);
});
