import { expect, test, type Page } from "@playwright/test";
import { PUSH_ADMIN_EMAIL } from "./fixtures";
import { apiSignUp, dismissCookieNotice, sendCodeAndEnter } from "./helpers";

/**
 * Avisos push con un navegador de mentira: el permiso y la suscripción se inventan en la página, así que
 * no se habla con ningún servicio de avisos. El registro en el servidor y las pantallas son los reales.
 */
async function fakePush(page: Page, permission: "granted" | "denied" = "granted") {
  await page.addInitScript((answer) => {
    const KEY = "prueba:suscripcion";
    const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const random = (size: number) => base64url(crypto.getRandomValues(new Uint8Array(size)));
    const subscription = (data: { endpoint: string }) => ({
      ...data,
      toJSON: () => data,
      unsubscribe: async () => (localStorage.removeItem(KEY), true),
    });
    const manager = {
      getSubscription: async () => {
        const saved = localStorage.getItem(KEY);
        return saved ? subscription(JSON.parse(saved)) : null;
      },
      subscribe: async () => {
        const data = { endpoint: `https://web.push.apple.com/${random(24)}`, keys: { p256dh: random(65), auth: random(16) } };
        localStorage.setItem(KEY, JSON.stringify(data));
        return subscription(data);
      },
    };
    Object.defineProperty(ServiceWorkerRegistration.prototype, "pushManager", { get: () => manager });
    Object.defineProperty(Notification, "permission", { get: () => (localStorage.getItem(KEY) ? "granted" : "default") });
    Notification.requestPermission = async () => answer;
  }, permission);
}

const device = (page: Page) => page.getByRole("switch", { name: "Avisos en este dispositivo" });

test.describe("avisos", () => {
  // Usuarios aparte: el principal no debe quedarse con dispositivos inventados.
  test.use({ storageState: { cookies: [], origins: [] } });

  test("activarlos, elegir cuáles, quitarlos al cerrar sesión y exportarlos", async ({ page }) => {
    const user = await apiSignUp(page.request, "avisos");
    await fakePush(page);
    await page.goto("/app/ajustes");
    await dismissCookieNotice(page);
    await expect(device(page)).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("switch", { name: "Presupuestos" })).toBeHidden();
    await expect(page.getByText("Enviar un aviso a todos")).toBeHidden();

    await device(page).click();
    await expect(device(page)).toHaveAttribute("aria-checked", "true");
    const budgets = page.getByRole("switch", { name: "Presupuestos" });
    await expect(budgets).toHaveAttribute("aria-checked", "true");
    await budgets.click();
    await expect(budgets).toHaveAttribute("aria-checked", "false");
    await expect(budgets).toBeEnabled();

    await page.reload();
    await expect(device(page)).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("switch", { name: "Presupuestos" })).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("switch", { name: "Cuentas compartidas" })).toHaveAttribute("aria-checked", "true");

    const exported = await (await page.request.get("/api/export?format=json")).text();
    expect(JSON.parse(exported)).toMatchObject({ settings: { mutedNotifications: ["budgets"] }, notificationDevices: [{ channel: "web", language: "es" }] });
    expect(exported).not.toContain("web.push.apple.com");

    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await page.waitForURL("**/login");
    // Con cookies en el navegador (el idioma), entrar exige decir desde qué web se pide.
    const signIn = await page.request.post("/api/auth/sign-in/email", {
      headers: { origin: new URL(page.url()).origin },
      data: { email: user.email, password: user.password },
    });
    expect(signIn.ok()).toBeTruthy();
    await page.goto("/app/ajustes");
    await expect(device(page)).toBeEnabled();
    await expect(device(page)).toHaveAttribute("aria-checked", "false");
    await expect(page.getByRole("switch", { name: "Presupuestos" })).toBeHidden();
  });

  test("solo un administrador ve la pantalla de enviar a todos, y no puede enviarla vacía", async ({ page, browser }, { project }) => {
    await page.goto("/registro");
    await dismissCookieNotice(page);
    await page.getByPlaceholder("Cómo quieres que te llamemos").fill("Administración");
    await page.getByPlaceholder("nombre@correo.com").fill(PUSH_ADMIN_EMAIL);
    await page.getByRole("checkbox", { name: /He leído y acepto/ }).check();
    await page.getByRole("checkbox", { name: /14 años/ }).check();
    await sendCodeAndEnter(page, PUSH_ADMIN_EMAIL);
    await page.waitForURL("**/app");
    await fakePush(page);
    await page.goto("/app/ajustes");
    await device(page).click();
    await expect(device(page)).toHaveAttribute("aria-checked", "true");
    await page.getByRole("link", { name: /Enviar un aviso a todos/ }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Enviar un aviso" })).toBeVisible();
    await page.getByRole("button", { name: "Enviar", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Enviar", exact: true }).click();
    await expect(page.getByText("Escribe este texto.")).toHaveCount(4);

    // El usuario principal, que no administra nada.
    const other = await browser.newContext({ storageState: project.use.storageState });
    const visitor = await other.newPage();
    await visitor.goto("/app/ajustes/avisos");
    await expect(visitor.getByRole("heading", { level: 1 })).toHaveText("El río se ha salido de su cauce");
    await expect(visitor.getByRole("button", { name: "Enviar", exact: true })).toBeHidden();
    await other.close();

    // Sin dispositivos inventados para la próxima vez.
    await page.goto("/app/ajustes");
    await device(page).click();
    await expect(device(page)).toHaveAttribute("aria-checked", "false");
  });

  test("la revisión diaria no la puede lanzar cualquiera", async ({ request }) => {
    expect((await request.get("/api/cron/avisos")).status()).toBe(401);
    expect((await request.get("/api/cron/avisos", { headers: { authorization: "Bearer " } })).status()).toBe(401);
  });
});

test("con el permiso bloqueado explica cómo darlo; si entra otra persona, el dispositivo deja de ser de la primera", async ({ page, context }) => {
  await fakePush(page);
  await page.goto("/app/ajustes");
  await device(page).click();
  await expect(device(page)).toHaveAttribute("aria-checked", "true");

  // Otra persona entra en el mismo navegador sin que la primera (el usuario principal) cierre sesión.
  await context.clearCookies();
  await apiSignUp(page.request, "avisos-b");
  await page.goto("/app");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("velora:avisos"))).toBeNull();
  expect(await page.evaluate(() => localStorage.getItem("prueba:suscripcion"))).toBeNull();

  const blocked = await context.newPage();
  await fakePush(blocked, "denied");
  await blocked.goto("/app/ajustes");
  await device(blocked).click();
  await expect(blocked.getByText(/Los tienes bloqueados para esta web/)).toBeVisible();
  await expect(device(blocked)).toHaveAttribute("aria-checked", "false");
});
