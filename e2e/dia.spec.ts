import { expect, test } from "@playwright/test";
import { DAILY_ENABLED } from "../src/lib/site";
import { apiSignUp, dismissCookieNotice, STORAGE_WITHOUT_SESSION } from "./helpers";

/** Metas diarias. Cerrar un día ya empezado depende de la fecha: se prueba en service.server.test.ts. */
test.use({ storageState: STORAGE_WITHOUT_SESSION });

test("metas diarias ocultas: ni en el inicio con gastos ni en los marcos del perfil", async ({ page }) => {
  test.skip(DAILY_ENABLED, "Las metas diarias se enseñan.");
  await apiSignUp(page.request, "dia");
  await page.goto("/app/movimientos?nuevo=gasto");
  await dismissCookieNotice(page);
  const form = page.getByRole("dialog");
  await form.getByLabel("Importe").fill("4,50");
  await form.getByRole("radio", { name: /Restaurantes/ }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();

  await page.goto("/app");
  await expect(page.getByText(/4,50/).first()).toBeVisible();
  await expect(page.getByRole("region", { name: "Tu día" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Dos metas cada día" })).toHaveCount(0);
  await expect(page.getByText(/\bXP\b/)).toHaveCount(0);

  await page.goto("/app/perfil");
  await expect(page.getByRole("heading", { name: "Marcos", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gratis" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Por nivel" })).toHaveCount(0);
});

test("metas diarias: empezar, cambiar la de Velora una vez y elegir la propia", async ({ page }) => {
  test.skip(!DAILY_ENABLED, "Las metas diarias están ocultas.");
  await apiSignUp(page.request, "dia");
  await page.goto("/app");
  await dismissCookieNotice(page);
  await expect(page.getByRole("heading", { name: "Por dónde empezar" })).toBeVisible();
  // Sin nada apuntado no hay qué mirar.
  await expect(page.getByRole("heading", { name: "Dos metas cada día" })).toHaveCount(0);

  await page.goto("/app/movimientos?nuevo=gasto");
  const form = page.getByRole("dialog");
  await form.getByLabel("Importe").fill("4,50");
  await form.getByRole("radio", { name: /Restaurantes/ }).click();
  await form.getByRole("button", { name: "Guardar gasto" }).click();
  await expect(form).toBeHidden();

  await page.goto("/app");
  await page.getByRole("button", { name: "Empezar +10 XP" }).click();
  const card = page.getByRole("region", { name: "Tu día" });
  await expect(card.getByText("Racha de 1 día")).toBeVisible();
  await expect(card.getByText("Te faltan 50 XP para el nivel 2")).toBeVisible();
  await expect(card.getByRole("heading", { name: "Meta de Velora" })).toBeVisible();

  const goals = card.getByRole("list").filter({ hasNot: page.getByText(/lunes/) }).first();
  const before = await goals.innerText();
  await card.getByRole("button", { name: "Cambiar la meta de Velora por otra" }).click();
  await expect(card.getByRole("button", { name: "Cambiar la meta de Velora por otra" })).toHaveCount(0);
  expect(await goals.innerText()).not.toBe(before);

  await card.getByRole("button", { name: "Elegir" }).click();
  const picker = page.getByRole("dialog");
  await picker.getByRole("searchbox", { name: "Buscar una meta" }).fill("xyz");
  await expect(picker.getByText(/Ninguna con esas palabras/)).toBeVisible();
  // Encuentra «café» sin la tilde.
  await picker.getByRole("searchbox", { name: "Buscar una meta" }).fill("cafe fuera");
  await picker.getByRole("button", { name: "Un solo café fuera, como mucho" }).click();
  await picker.getByRole("button", { name: "domingo" }).click();
  await expect(picker.getByRole("button", { name: "domingo" })).toHaveAttribute("aria-pressed", "false");
  await picker.getByRole("button", { name: "Guardar", exact: true }).click();
  await expect(picker).toBeHidden();

  await page.reload();
  await expect(card.getByText(/Un solo café fuera/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Empezar +10 XP" })).toHaveCount(0);
  // Cabe a lo ancho.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
