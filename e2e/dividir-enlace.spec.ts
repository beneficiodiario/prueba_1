import { expect, test, type Browser, type Locator, type Page } from "@playwright/test";
import { STORAGE_WITHOUT_SESSION, dismissCookieNotice } from "./helpers";

const card = (page: Page, title: string): Locator => page.locator("main").getByRole("listitem").filter({ has: page.getByRole("heading", { name: title }) });

/** 100 € entre quien paga y tres personas más: 25 € cada una. */
async function createSplit(page: Page, title: string, names: string[]) {
  await page.goto("/app/dividir");
  await page.locator("main").getByRole("button", { name: /^(Nuevo|Dividir un gasto)$/ }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Concepto").fill(title);
  await form.getByLabel("Total").fill("100");
  await form.getByLabel("Categoría del gasto").selectOption({ label: "Restaurantes y bares" });
  for (let i = 2; i < names.length; i++) await form.getByRole("button", { name: "Añadir persona" }).click();
  for (const [i, name] of names.entries()) await form.getByLabel(`Nombre de la persona ${i + 1}`).fill(name);
  await form.getByRole("button", { name: "Guardar" }).click();
  await expect(form).toBeHidden();
}

/** Abre la hoja del enlace de un reparto. */
async function openLinkSheet(page: Page, title: string): Promise<Locator> {
  await card(page, title).getByRole("button", { name: `Enlace de ${title}` }).click();
  return page.getByRole("dialog");
}

/** Alguien sin cuenta, en otro navegador y con la misma pantalla. */
async function openAsGuest(browser: Browser, page: Page, baseURL: string | undefined) {
  const context = await browser.newContext({ storageState: STORAGE_WITHOUT_SESSION, baseURL, locale: "es-ES", viewport: page.viewportSize() });
  return { context, guest: await context.newPage() };
}

const noSideScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

test("cada persona ve su parte con un enlace, avisa de que ha pagado y se confirma o se rechaza", async ({ page, browser, baseURL }) => {
  const title = `Cena ${Date.now().toString(36)}`;
  await page.addInitScript(() => {
    navigator.share = async (data) => {
      document.documentElement.dataset.shared = JSON.stringify(data);
    };
  });
  await createSplit(page, title, ["Ana", "Luis", "Eva"]);

  // Quien pagó crea el enlace y lo manda con el menú de compartir.
  const sheet = await openLinkSheet(page, title);
  await sheet.getByLabel("Tu nombre (opcional)").fill("Marta");
  await sheet.getByLabel("Cómo pagarte (opcional)").fill("Por Bizum, como siempre");
  await noSideScroll(page);
  await sheet.getByRole("button", { name: "Crear enlace", exact: true }).click();
  const url = await sheet.getByLabel("Enlace del reparto", { exact: true }).inputValue();
  expect(url).toMatch(new RegExp(`^${baseURL}/reparto/[A-Za-z0-9_-]{32}$`));
  await sheet.getByRole("button", { name: "Compartir enlace de reparto" }).click();
  const sent = JSON.parse((await page.locator("html").getAttribute("data-shared")) ?? "{}") as { url: string; text: string };
  expect(sent.url).toBe(url);
  expect(sent.text).not.toMatch(/\d|Marta|Cena/);
  await sheet.getByRole("button", { name: "Copiar enlace de reparto" }).click();
  await expect(page.getByText("Enlace copiado").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();

  // Se abre sin sesión. Ni la respuesta ni la vista previa enseñan de más, y el código no sale de la página.
  const { context, guest } = await openAsGuest(browser, page, baseURL);
  const requests: { url: string; referer: Promise<string | null> }[] = [];
  guest.on("request", (r) => requests.push({ url: r.url(), referer: r.headerValue("referer") }));
  const response = await guest.goto(url);
  expect(response?.headers()).toMatchObject({ "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" });
  await dismissCookieNotice(guest);
  await expect(guest.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await expect(guest.getByText(/Lo pagó Marta/)).toBeVisible();
  await expect(guest.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();
  const html = (await response?.text()) ?? "";
  expect(html).toContain(title);
  for (const secret of ["100,00", "25,00", "10000", "2500", "Restaurantes", "restaurantes"]) expect(html, secret).not.toContain(secret);
  expect(html).not.toMatch(/[\w.+-]+@[\w-]+\.\w+/);
  const head = guest.locator("head");
  await expect(guest).toHaveTitle("Te han enviado un gasto dividido");
  await expect(head.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(head.locator('meta[name="googlebot"], link[rel="canonical"], meta[property="og:url"]')).toHaveCount(0);
  for (const meta of await head.locator('meta[property^="og:"], meta[name^="twitter:"], meta[name="description"]').all()) {
    expect(await meta.getAttribute("content")).not.toMatch(new RegExp(`${title}|Marta|Ana|Luis|Eva|€|${new URL(url).pathname}`));
  }
  await noSideScroll(guest);

  // Ana ve solo lo suyo y avisa; repetirlo o recargar no cambia nada.
  await guest.getByRole("link", { name: "Ana" }).click();
  await expect(guest.getByRole("heading", { name: "Parte de Ana" })).toBeVisible();
  await expect(guest.getByText("25,00")).toBeVisible();
  await expect(guest.getByText("Por Bizum, como siempre")).toBeVisible();
  await noSideScroll(guest);
  await guest.getByRole("button", { name: "Ya he pagado" }).click();
  await expect(guest.getByRole("status").getByText("Aviso enviado")).toBeVisible();
  await guest.reload();
  await expect(guest.getByText("Aviso enviado")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Ya he pagado" })).toHaveCount(0);

  // Luis, desde el mismo móvil.
  await guest.getByRole("link", { name: "No soy Ana" }).click();
  await guest.getByRole("link", { name: "Luis" }).click();
  await guest.getByRole("button", { name: "Ya he pagado" }).click();
  await expect(guest.getByText("Aviso enviado")).toBeVisible();

  // Nada sale fuera ni lleva el código en `Referer`.
  expect(requests.filter((r) => !r.url.startsWith(`${baseURL}/`) && !r.url.startsWith("data:") && !r.url.startsWith("blob:")).map((r) => r.url)).toEqual([]);
  for (const referer of await Promise.all(requests.map((r) => r.referer))) expect(referer ?? "").not.toContain("/reparto/");

  // Hasta que se confirma, no hay ningún ingreso.
  const ana = card(page, title).getByRole("listitem").filter({ hasText: "Ana" });
  const luis = card(page, title).getByRole("listitem").filter({ hasText: "Luis" });
  const income = page.locator("main").getByRole("button", { name: /Ingreso de 25,00/ });
  await page.goto(`/app/movimientos?q=${encodeURIComponent(title)}`);
  await expect(page.locator("main").getByRole("button", { name: new RegExp(`Gasto de 100,00.*${title}`) })).toBeVisible();
  await expect(income).toHaveCount(0);
  await page.goto("/app/dividir");
  await expect(ana.getByText("Dice que ya ha pagado")).toBeVisible();
  await expect(luis.getByText("Dice que ya ha pagado")).toBeVisible();
  await noSideScroll(page);
  await ana.getByRole("button", { name: "Confirmar el pago de Ana" }).click();
  await expect(ana.getByRole("checkbox", { name: /Ana/ })).toBeChecked();
  await luis.getByRole("button", { name: "No me ha llegado el pago de Luis" }).click();
  await expect(luis.getByText("Rechazaste su aviso")).toBeVisible();
  await expect(luis.getByRole("checkbox", { name: /Luis/ })).not.toBeChecked();
  await page.goto(`/app/movimientos?q=${encodeURIComponent(title)}`);
  await expect(income).toHaveCount(1);

  // Luis lo ve, vuelve a avisar y esta vez se confirma; Ana ya consta pagada.
  await guest.reload();
  await expect(guest.getByText("Pago sin confirmar")).toBeVisible();
  await guest.getByRole("button", { name: "Volver a avisar" }).click();
  await expect(guest.getByText("Aviso enviado")).toBeVisible();
  await page.goto("/app/dividir");
  await luis.getByRole("button", { name: "Confirmar el pago de Luis" }).click();
  await expect(luis.getByRole("checkbox", { name: /Luis/ })).toBeChecked();
  await guest.getByRole("link", { name: "No soy Luis" }).click();
  await guest.getByRole("link", { name: "Ana" }).click();
  await expect(guest.getByText("Confirmado por Marta. No tienes que hacer nada más.")).toBeVisible();
  await context.close();
});

test("el enlace se puede anular y cambiar por otro, y deja de valer al borrar el reparto", async ({ page, browser, baseURL }) => {
  const title = `Regalo ${Date.now().toString(36)}`;
  await createSplit(page, title, ["Ana", "Luis"]);
  const { context, guest } = await openAsGuest(browser, page, baseURL);
  const gone = guest.getByRole("heading", { name: "Este enlace ya no vale" });
  const sheet = await openLinkSheet(page, title);
  const link = sheet.getByLabel("Enlace del reparto", { exact: true });

  await sheet.getByRole("button", { name: "Crear enlace", exact: true }).click();
  const first = await link.inputValue();
  await guest.goto(`${first}?quien=nadie`);
  await dismissCookieNotice(guest);
  await expect(guest.getByRole("heading", { name: "¿Quién eres?" })).toBeVisible();

  // Con la página ya abierta, anularlo impide avisar.
  await guest.getByRole("link", { name: "Ana" }).click();
  await expect(guest.getByRole("button", { name: "Ya he pagado" })).toBeVisible();
  await sheet.getByRole("button", { name: "Anular enlace" }).click();
  await expect(page.getByText("Enlace anulado").first()).toBeVisible();
  await guest.getByRole("button", { name: "Ya he pagado" }).click();
  await expect(gone).toBeVisible();
  await noSideScroll(guest);

  // Uno anulado y uno inventado son la misma página.
  const plain = async (address: string) => {
    await guest.goto(address);
    await expect(gone).toBeVisible();
    return guest.locator("main").innerText();
  };
  expect(await plain(first)).toBe(await plain(`/reparto/${"A".repeat(32)}`));

  // Crear otro: el nuevo vale. Al volver a la hoja se puede cambiar por un tercero, y el segundo cae.
  await sheet.getByRole("button", { name: "Crear enlace", exact: true }).click();
  const second = await link.inputValue();
  expect(second).not.toBe(first);
  await guest.goto(second);
  await expect(guest.getByRole("heading", { level: 1, name: title })).toBeVisible();
  await page.goto("/app/dividir");
  await openLinkSheet(page, title);
  await expect(sheet.getByText(/Hay un enlace activo hasta el/)).toBeVisible();
  await sheet.getByRole("button", { name: "Crear otro enlace" }).click();
  const third = await link.inputValue();
  await plain(second);
  await guest.goto(third);
  await expect(guest.getByRole("heading", { level: 1, name: title })).toBeVisible();

  await page.goto("/app/dividir");
  await card(page, title).getByRole("button", { name: `Editar ${title}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Eliminar reparto" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(card(page, title)).toHaveCount(0);
  await plain(third);
  await context.close();
});
