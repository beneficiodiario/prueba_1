import { expect, test } from "@playwright/test";
import { freshUser } from "./fixtures";
import { apiSignUp, dismissCookieNotice, fakeAds } from "./helpers";

// Visitante sin sesión.
test.use({ storageState: { cookies: [], origins: [] } });

test("la portada explica el producto y lleva al registro", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/gastos/i);
  await expect(page.getByRole("link", { name: "Crear cuenta gratis" }).first()).toHaveAttribute("href", "/registro");
  // Sin desbordes horizontales en el ancho del dispositivo.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("la intro de Velora sale al llegar desde beneficiodiario.com y se quita sola", async ({ page }) => {
  const intro = page.locator(".velora-intro");
  await page.goto("/", { referer: "https://beneficiodiario.com/", waitUntil: "commit" });
  await expect(intro).toBeVisible();
  await expect(intro).toContainText("By BeneficioDiario");
  await expect(intro).toBeHidden({ timeout: 5_000 });
  // Al recargar no se repite, y entrando directamente no aparece.
  await page.reload();
  await expect(page.locator("html")).not.toHaveAttribute("data-velora-intro");
  await page.goto("/", { referer: "https://otra-web.com/" });
  await expect(intro).toBeHidden();
});

test("el aviso de cookies informa y se puede cerrar", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Entendido" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Política de cookies" }).first()).toBeVisible();
  await dismissCookieNotice(page);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entendido" })).toBeHidden();
});

for (const [path, title] of [
  ["/legal/aviso-legal", /aviso legal/i],
  ["/legal/privacidad", /privacidad/i],
  ["/legal/cookies", /cookies/i],
  ["/legal/terminos", /t[eé]rminos/i],
] as const) {
  test(`página legal ${path}`, async ({ page }) => {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(title);
  });
}

for (const path of ["/control-de-gastos", "/escanear-tickets", "/seguimiento-de-inversiones", "/dividir-gastos"]) {
  test(`página de función ${path}`, async ({ page }) => {
    await fakeAds(page, "unfilled");
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`${path}$`));
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(1);
  });
}

test("una dirección que no existe muestra la página 404 propia", async ({ page }) => {
  const response = await page.goto("/esta-pagina-no-existe");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/cauce/i);
  await expect(page.getByRole("link", { name: /inicio/i }).first()).toBeVisible();
  // Sale dentro del layout público, que ya trae cabecera y pie: no se repiten.
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("footer")).toHaveCount(1);
});

test("dentro de la app, algo que no existe da la 404 sin salir del menú", async ({ page }) => {
  await apiSignUp(page.request, "perdida");
  await page.goto("/app/cuentas/no-existe");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/cauce/i);
  await expect(page.locator("main")).toHaveCount(1);
  await expect(page.locator("footer")).toHaveCount(0);
});

test("robots, sitemap, llms.txt y manifest están publicados", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  const robotsText = await robots.text();
  expect(robotsText).toMatch(/Sitemap:/i);
  expect(robotsText).toMatch(/Disallow: \/app$/m);
  expect(robotsText).toMatch(/Allow: \/app\/asistentes$/m);
  expect(robotsText).toMatch(/GPTBot|ClaudeBot/);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const sitemapText = await sitemap.text();
  expect(sitemapText).toContain("<urlset");
  expect(sitemapText).toContain("/legal/privacidad");
  // Se miran las rutas, no el texto: el propio dominio (https://app.…) ya contiene "/app".
  const paths = [...sitemapText.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, loc]) => new URL(loc ?? "").pathname);
  expect(paths).toContain("/");
  expect(paths.filter((path) => /^\/(api|dev|funciones)(\/|$)/.test(path))).toEqual([]);
  // De la zona privada, solo las pantallas que sin sesión enseñan su resumen (`resumenes.spec.ts`).
  expect(paths.filter((path) => /^\/app(\/|$)/.test(path)).length).toBeGreaterThan(15);
  expect(paths).not.toContain("/app/ajustes");

  const llms = await request.get("/llms.txt");
  expect(llms.status()).toBe(200);
  expect(await llms.text()).toMatch(/^# /);

  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  const manifestJson = (await manifest.json()) as { display?: string; icons?: unknown[] };
  expect(manifestJson.display).toBe("standalone");
  expect(manifestJson.icons?.length ?? 0).toBeGreaterThan(1);
});

test("las respuestas llevan cabeceras de seguridad", async ({ request }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

test("la zona privada y la API exigen sesión", async ({ page, request }) => {
  await page.goto("/app/ajustes");
  await expect(page).toHaveURL(/\/login/);
  for (const path of ["/api/wallets", "/api/receipts", "/api/export?format=json", "/api/investments/summary"]) {
    expect((await request.get(path)).status(), path).toBe(401);
  }
});

test("un código incorrecto se explica y no inicia sesión", async ({ page }) => {
  const { email } = freshUser("codigo");
  await page.goto("/login");
  await dismissCookieNotice(page);
  await page.getByPlaceholder("nombre@correo.com").fill(email);
  await page.getByRole("button", { name: "Enviar código", exact: true }).click();
  const field = page.getByLabel("Código de 6 cifras");
  await expect(field).toBeVisible();

  // El buzón de demostración guarda el código real: se escribe uno distinto.
  const outbox = await page.request.post("/api/dev/outbox", { data: { email } });
  expect(outbox.status()).toBe(200);
  const real = ((await outbox.json()) as { code: string }).code;
  expect(real).toMatch(/^\d{6}$/);
  await field.fill(real === "000000" ? "111111" : "000000");

  await expect(page.getByText(/El código no es correcto/).first()).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login/);
});

test("una contraseña incorrecta se explica y no inicia sesión", async ({ page }) => {
  await page.goto("/login");
  await dismissCookieNotice(page);
  await page.getByRole("button", { name: "Entrar con contraseña" }).click();
  await page.getByPlaceholder("nombre@correo.com").fill("nadie@caudal.test");
  await page.getByLabel("Contraseña", { exact: true }).fill("no-es-la-clave-1234");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await expect(page.getByText(/El correo o la contraseña no son correctos/)).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});
