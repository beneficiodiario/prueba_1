import { expect, test as setup } from "@playwright/test";
import { STORAGE_STATE } from "../playwright.config";
import { freshUser } from "./fixtures";
import { dismissCookieNotice, sendCodeAndEnter } from "./helpers";

/**
 * Registra al usuario principal por la interfaz con el método principal (código de 6 cifras
 * por correo: así se prueba el alta real) y guarda su sesión para el resto de pruebas.
 */
setup("crear una cuenta con el código que llega por correo", async ({ page }) => {
  const user = freshUser("principal");
  await page.goto("/registro");
  await dismissCookieNotice(page);

  await page.getByPlaceholder("Cómo quieres que te llamemos").fill(user.name);
  await page.getByPlaceholder("nombre@correo.com").fill(user.email);
  await page.getByRole("checkbox", { name: /He leído y acepto/ }).check();
  await page.getByRole("checkbox", { name: /14 años/ }).check();
  await sendCodeAndEnter(page, user.email);

  await page.waitForURL("**/app");
  await expect(page.getByRole("heading", { level: 1, name: /Hola/ })).toBeVisible();
  await page.context().storageState({ path: STORAGE_STATE });
});
