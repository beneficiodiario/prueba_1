import { expect, test, type Browser, type Page } from "@playwright/test";
import { apiSignUp, dismissCookieNotice, STORAGE_WITHOUT_SESSION } from "./helpers";

/**
 * Bloqueo y widgets con una app móvil de mentira: la página ve el puente de Capacitor y los mismos métodos que
 * DevicePlugin.java, que guardan aquí lo que el móvil guardaría. La web y el servidor son los reales.
 */

const ANDROID_APP = "Mozilla/5.0 (Linux; Android 16) ControlDiarioApp";
const IPHONE_APP = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ControlDiarioApp";
const PHONE = "prueba:movil";

interface Phone {
  lang: string;
  lock: { enabled: boolean; delaySeconds: number; hasScreenLock: boolean };
  widget: { installed: boolean; showAmounts: boolean; account: string };
  figures: Record<string, string> | null;
}

const NEW_PHONE: Phone = {
  lang: "es",
  lock: { enabled: false, delaySeconds: 0, hasScreenLock: true },
  widget: { installed: true, showAmounts: false, account: "" },
  figures: null,
};

async function openApp(browser: Browser, baseURL: string | undefined, { userAgent = ANDROID_APP, plugin = true } = {}) {
  const context = await browser.newContext({ baseURL, storageState: STORAGE_WITHOUT_SESSION, userAgent, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.addInitScript(
    ({ key, initial, plugin }) => {
      const phone = (): Phone => JSON.parse(localStorage.getItem(key) ?? JSON.stringify(initial));
      const save = (next: Phone) => localStorage.setItem(key, JSON.stringify(next));
      const methods: Record<string, (options: Record<string, unknown>) => unknown> = {
        getState: () => ({ lang: phone().lang, lock: phone().lock, widget: phone().widget }),
        setLanguage: ({ lang }) => save({ ...phone(), lang: String(lang) }),
        setLock: ({ enabled }) => {
          if (localStorage.getItem("prueba:cancela")) throw Object.assign(new Error("cancelado"), { code: "cancelled" });
          save({ ...phone(), lock: { ...phone().lock, enabled: enabled === true } });
        },
        setLockDelay: ({ seconds }) => save({ ...phone(), lock: { ...phone().lock, delaySeconds: Number(seconds) } }),
        setWidgetAmounts: ({ account, show }) =>
          save({ ...phone(), widget: { ...phone().widget, account: String(account), showAmounts: show === true }, figures: show ? phone().figures : null }),
        saveSummary: ({ account, ...figures }) => {
          const { widget } = phone();
          const same = widget.account === account;
          const next = same ? widget : { ...widget, account: String(account), showAmounts: false };
          save({ ...phone(), widget: next, figures: next.showAmounts ? (figures as Record<string, string>) : null });
        },
        clearSummary: () => save({ ...phone(), widget: { ...phone().widget, account: "", showAmounts: false }, figures: null }),
      };
      Object.assign(window, {
        androidBridge: {},
        Capacitor: {
          PluginHeaders: plugin ? [{ name: "VeloraDevice", methods: Object.keys(methods).map((name) => ({ name, rtype: "promise" })) }] : [],
          nativePromise: async (_plugin: string, method: string, options: Record<string, unknown>) => methods[method]!(options ?? {}),
        },
      });
    },
    { key: PHONE, initial: NEW_PHONE, plugin },
  );
  await apiSignUp(context.request, "movil");
  return { context, page };
}

const phoneOf = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null") as Phone | null, PHONE);
const changePhone = (page: Page, change: Partial<Phone>) =>
  page.evaluate(([key, next]) => localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), ...next })), [PHONE, change] as const);
const lock = (page: Page) => page.getByRole("switch", { name: "Pedir huella o cara al abrir" });
const amounts = (page: Page) => page.getByRole("switch", { name: "Ver importes en el widget" });

test("bloqueo: se activa y se desactiva confirmando quién eres, y se elige cuándo vuelve a pedirse", async ({ browser, baseURL }) => {
  const { context, page } = await openApp(browser, baseURL);
  await page.goto("/app/ajustes");
  await dismissCookieNotice(page);
  await expect(lock(page)).toHaveAttribute("aria-checked", "false");
  await expect(page.getByRole("radiogroup", { name: "Volver a pedirla al salir de Velora" })).toBeHidden();

  // Si no confirma quién es, todo sigue igual.
  await page.evaluate(() => localStorage.setItem("prueba:cancela", "1"));
  await lock(page).click();
  await expect(lock(page)).toBeEnabled();
  await expect(lock(page)).toHaveAttribute("aria-checked", "false");
  await page.evaluate(() => localStorage.removeItem("prueba:cancela"));

  await lock(page).click();
  await expect(lock(page)).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "5 minutos" }).click();
  await expect.poll(async () => (await phoneOf(page))?.lock).toMatchObject({ enabled: true, delaySeconds: 300 });
  await page.reload();
  await expect(page.getByRole("radio", { name: "5 minutos" })).toHaveAttribute("aria-checked", "true");

  // Se queda sin PIN: lo explica y no deja a nadie fuera.
  await changePhone(page, { lock: { enabled: true, delaySeconds: 300, hasScreenLock: false } });
  await page.reload();
  await expect(page.getByText(/En pausa: el móvil ya no tiene bloqueo de pantalla/)).toBeVisible();
  await expect(lock(page)).toBeDisabled();

  await changePhone(page, { lock: { enabled: true, delaySeconds: 300, hasScreenLock: true } });
  await page.reload();
  await lock(page).click();
  await expect(lock(page)).toHaveAttribute("aria-checked", "false");
  await context.close();
});

test("widget: los importes van ocultos, se enseñan al elegirlo y se borran al cerrar sesión", async ({ browser, baseURL }) => {
  const { context, page } = await openApp(browser, baseURL);
  const asked: string[] = [];
  page.on("request", (request) => request.url().includes("/api/device/summary") && asked.push(request.url()));
  await page.goto("/app/ajustes");
  await dismissCookieNotice(page);

  // Al abrir la app, el widget sabe que hay cuenta, pero nada más.
  await expect.poll(async () => (await phoneOf(page))?.widget.account).toMatch(/^[0-9a-f]{12}$/);
  expect(await phoneOf(page)).toMatchObject({ widget: { showAmounts: false }, figures: null });
  expect(asked).toHaveLength(0);

  await expect(amounts(page)).toHaveAttribute("aria-checked", "false");
  await amounts(page).click();
  await expect(amounts(page)).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await phoneOf(page))?.figures).toMatchObject({ spentLabel: expect.stringMatching(/^Gastos de /), spent: expect.stringMatching(/^0,00\s€$/) });

  // Ocultarlos los borra del móvil en el momento.
  await amounts(page).click();
  await expect(amounts(page)).toHaveAttribute("aria-checked", "false");
  expect((await phoneOf(page))?.figures).toBeNull();

  await amounts(page).click();
  await expect(amounts(page)).toHaveAttribute("aria-checked", "true");
  await expect.poll(async () => (await phoneOf(page))?.figures).not.toBeNull();
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await page.waitForURL("**/login");
  await expect.poll(() => phoneOf(page)).toMatchObject({ widget: { account: "", showAmounts: false }, figures: null });
  await context.close();
});

test("widget: si la sesión se cierra desde otro sitio, también se vacía", async ({ browser, baseURL }) => {
  const { context, page } = await openApp(browser, baseURL);
  await page.goto("/app/ajustes");
  await dismissCookieNotice(page);
  await amounts(page).click();
  await expect.poll(async () => (await phoneOf(page))?.figures).not.toBeNull();
  await context.clearCookies();
  await page.goto("/app");
  await page.waitForURL("**/login**");
  await expect.poll(() => phoneOf(page)).toMatchObject({ widget: { account: "", showAmounts: false }, figures: null });
  await context.close();
});

test("widget: sin ponerlo en la pantalla de inicio, explica cómo", async ({ browser, baseURL }) => {
  const { context, page } = await openApp(browser, baseURL);
  await page.goto("/app/ajustes");
  await dismissCookieNotice(page);
  await expect(amounts(page)).toBeEnabled();
  const phone = (await phoneOf(page)) ?? NEW_PHONE;
  await changePhone(page, { widget: { ...phone.widget, installed: false } });
  await page.reload();
  await expect(page.getByText(/mantén pulsada la pantalla de inicio/)).toBeVisible();
  await expect(amounts(page)).toBeDisabled();
  await context.close();
});

test("una app antigua explica que hay que actualizarla; en iPhone y en el navegador no sale nada", async ({ browser, baseURL, page }) => {
  const section = (target: Page) => target.getByRole("region", { name: "Bloqueo y widgets" });
  const old = await openApp(browser, baseURL, { plugin: false });
  await old.page.goto("/app/ajustes");
  await dismissCookieNotice(old.page);
  await expect(section(old.page).getByRole("link", { name: "Abrir Google Play" })).toHaveAttribute("href", /^https:\/\/play\.google\.com\//);
  await expect(section(old.page).getByRole("switch")).toHaveCount(0);

  // La misma cuenta, en la app de iPhone: sin la parte nativa no se enseña un ajuste que no va.
  const iphone = await browser.newContext({ baseURL, storageState: await old.context.storageState(), userAgent: IPHONE_APP });
  const iphonePage = await iphone.newPage();
  await iphonePage.goto("/app/ajustes");
  await expect(iphonePage.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  await iphonePage.waitForLoadState("networkidle");
  await expect(section(iphonePage)).toHaveCount(0);

  await page.goto("/app/ajustes");
  await expect(page.getByRole("button", { name: "Cerrar sesión" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await expect(section(page)).toHaveCount(0);
  await iphone.close();
  await old.context.close();
});
