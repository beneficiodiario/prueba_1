import { expect, type APIRequestContext, type Page } from "@playwright/test";
import { freshUser } from "./fixtures";

export const RECEIPT_PHOTO = "e2e/fixtures/ticket.jpg";

/** Crea una cuenta por la API; el contexto que hace la petición queda con la sesión iniciada. */
export async function apiSignUp(request: APIRequestContext, tag: string) {
  const user = freshUser(tag);
  const res = await request.post("/api/auth/sign-up/email", {
    data: { name: user.name, email: user.email, password: user.password },
  });
  expect(res.ok(), `alta de usuario (${res.status()})`).toBeTruthy();
  return user;
}

/**
 * Con el correo ya escrito: pide el código, lo lee del buzón de demostración («Ver mi código»,
 * que solo existe sin correo real y nunca en producción) y entra. El código se comprueba solo
 * al rellenarse la sexta cifra.
 */
export async function sendCodeAndEnter(page: Page, email: string): Promise<void> {
  await page.getByRole("button", { name: "Enviar código", exact: true }).click();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByLabel("Código de 6 cifras")).toBeVisible();
  await page.getByRole("button", { name: "Ver mi código" }).click();
}

/** Cierra el aviso de cookies si aparece (tapa botones en pantallas pequeñas). */
export async function dismissCookieNotice(page: Page): Promise<void> {
  const button = page.getByRole("button", { name: "Entendido" });
  try {
    await button.waitFor({ state: "visible", timeout: 6_000 });
    await button.click();
    await button.waitFor({ state: "hidden", timeout: 5_000 });
  } catch {
    // Ya estaba aceptado en este navegador.
  }
}

export interface ReceiptSummary {
  id: string;
  transactionId: string | null;
}

export async function listReceipts(request: APIRequestContext): Promise<ReceiptSummary[]> {
  const res = await request.get("/api/receipts");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { receipts?: ReceiptSummary[] };
  return body.receipts ?? [];
}

/** Flujo completo del escáner: foto → lectura en el dispositivo → guardar el gasto. */
export async function scanAndSaveReceipt(page: Page): Promise<void> {
  await page.goto("/app/escanear");
  await page.locator('input[type="file"]:not([capture])').setInputFiles(RECEIPT_PHOTO);
  const save = page.getByRole("button", { name: "Guardar gasto" });
  await expect(save).toBeVisible({ timeout: 100_000 });
  await save.click();
  await expect(page.getByRole("heading", { name: "Gasto guardado" })).toBeVisible({ timeout: 40_000 });
}
