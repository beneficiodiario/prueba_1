import { expect, type APIRequestContext, type Locator, type Page } from "@playwright/test";
import { freshUser } from "./fixtures";

export const RECEIPT_PHOTO = "e2e/fixtures/ticket.jpg";

/** Visitante que no ha entrado en ninguna cuenta. */
export const STORAGE_WITHOUT_SESSION = { cookies: [], origins: [] };

/**
 * Crea una cuenta por la API; el contexto que hace la petición queda con la sesión iniciada.
 * Las altas están limitadas por minuto e IP: si otras pruebas las han agotado, espera lo que pide
 * el servidor y lo intenta una vez más.
 */
export async function apiSignUp(request: APIRequestContext, tag: string) {
  const user = freshUser(tag);
  const signUp = () =>
    request.post("/api/auth/sign-up/email", { data: { name: user.name, email: user.email, password: user.password } });
  let res = await signUp();
  if (res.status() === 429) {
    const seconds = Number(res.headers()["x-retry-after"]) || 60;
    await new Promise((resolve) => setTimeout(resolve, (seconds + 1) * 1000));
    res = await signUp();
  }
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

/**
 * Envía el formulario de denuncia, ya relleno. El almacén se conserva entre ejecuciones y las denuncias
 * tienen un tope al día: si se ha gastado, vale con que lo diga (los dos casos exactos se prueban en
 * `safety.server.test.ts`).
 */
export async function submitReport(page: Page, form: Locator): Promise<void> {
  await form.getByRole("button", { name: "Enviar denuncia" }).click();
  const capped = form.getByText(/Ahora mismo no podemos recoger tu denuncia/);
  await expect(page.getByText("Denuncia enviada").first().or(capped)).toBeVisible();
  if (await capped.isVisible()) await page.keyboard.press("Escape");
  await expect(form).toBeHidden();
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

/**
 * Sustituye el script de AdSense por uno de prueba: nada llega a Google. Imita lo que hace el real
 * con el bloque (rellenarlo o marcarlo vacío) y con el mensaje de consentimiento. Devuelve las
 * peticiones recibidas.
 */
export async function fakeAds(page: Page, status: "filled" | "unfilled" = "filled"): Promise<string[]> {
  const requests: string[] = [];
  await page.route(/googlesyndication\.com|doubleclick\.net|googleadservices\.com/, async (route) => {
    requests.push(route.request().url());
    await route.fulfill({
      contentType: "text/javascript",
      headers: { "Access-Control-Allow-Origin": "*" },
      body: `
        const unit = document.querySelector("ins.adsbygoogle");
        unit.dataset.adStatus = "${status}";
        if ("${status}" === "filled") {
          const frame = document.createElement("iframe");
          frame.title = "Anuncio de prueba";
          frame.srcdoc = "<body style='margin:0;display:grid;place-items:center;height:100vh;background:#cbd5e1;font:16px sans-serif'>Anuncio de prueba</body>";
          frame.style.cssText = "width:100%;height:280px;border:0";
          unit.append(frame);
        }
        const fc = (window.googlefc ??= {});
        fc.showRevocationMessage = () => { document.documentElement.dataset.adChoices = "open"; };
        const run = (item) => (typeof item === "function" ? item() : item.CONSENT_API_READY?.());
        const queue = fc.callbackQueue ?? [];
        fc.callbackQueue = { push: run };
        queue.forEach(run);
      `,
    });
  });
  return requests;
}
