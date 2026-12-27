import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { TestProvider } from "../src/test/assistant-provider";
import { STORAGE_WITHOUT_SESSION, apiSignUp, dismissCookieNotice, sendCodeAndEnter } from "./helpers";

/**
 * Conectar un asistente de principio a fin: el cliente oficial de MCP pide acceso al servidor real, la
 * persona decide en el navegador y el cliente vuelve a su dirección, en este mismo ordenador.
 */

/** La dirección de retorno de un asistente instalado en el ordenador. */
class Callback {
  private server: Server | undefined;
  private received: ((params: URLSearchParams) => void) | undefined;
  url = "";

  async open() {
    this.server = createServer((request, response) => {
      response.setHeader("content-type", "text/html; charset=utf-8");
      response.end("<h1>De vuelta en el asistente</h1>");
      const asked = new URL(request.url ?? "/", this.url);
      if (asked.pathname === "/callback") this.received?.(asked.searchParams);
    });
    await new Promise<void>((resolve) => this.server?.listen(0, "127.0.0.1", resolve));
    this.url = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/callback`;
  }
  next = () => new Promise<URLSearchParams>((resolve) => (this.received = resolve));
  close = () => this.server?.close();
}

const callback = new Callback();
test.beforeAll(() => callback.open());
test.afterAll(() => callback.close());
test.use({ storageState: STORAGE_WITHOUT_SESSION });

const transport = (baseURL: string, provider: TestProvider) => new StreamableHTTPClientTransport(new URL("/mcp", baseURL), { authProvider: provider });

/** El asistente intenta conectarse, el servidor le dice que se autorice y él prepara la dirección que se abre en el navegador. */
async function askForAccess(baseURL: string, scope?: string) {
  const provider = new TestProvider(callback.url, "Asistente de prueba");
  const pending = transport(baseURL, provider);
  await expect(new Client({ name: "e2e", version: "1.0.0" }).connect(pending)).rejects.toThrow();
  const url = provider.authorizationUrl;
  if (!url) throw new Error("el cliente no ha pedido autorización");
  if (scope) url.searchParams.set("scope", scope);
  return { provider, pending, url: url.toString() };
}

async function connected(baseURL: string, provider: TestProvider) {
  const client = new Client({ name: "e2e", version: "1.0.0" });
  await client.connect(transport(baseURL, provider));
  return client;
}

async function expectNoSidewaysScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
}

test("explica cómo conectarlo y da la dirección", async ({ page, baseURL }) => {
  await apiSignUp(page.request, "asistentes-guia");
  await page.goto("/app/ajustes");
  await page.getByRole("link", { name: /Conectar Claude, ChatGPT y otros/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Asistentes" })).toBeVisible();
  await expect(page.getByText("Ninguno por ahora")).toBeVisible();

  await expect(page.getByLabel("Dirección para tu asistente")).toHaveValue(`${baseURL}/mcp`);
  await page.getByRole("button", { name: "Copiar" }).click();
  await expect(page.getByText("Dirección copiada").first()).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(`${baseURL}/mcp`);

  await expect(page.getByRole("link", { name: "claude.ai/customize/connectors" })).toBeVisible();
  await page.getByRole("radio", { name: "ChatGPT" }).click();
  await expect(page.getByRole("link", { name: "chatgpt.com/plugins" })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

test("se conecta con los permisos marcados, consulta y se le quita el acceso", async ({ page, browser, baseURL }) => {
  if (!baseURL) throw new Error("sin dirección");
  // La cuenta existe, pero en este navegador nadie ha entrado: el permiso se pide después de entrar.
  const elsewhere = await browser.newContext({ baseURL, storageState: STORAGE_WITHOUT_SESSION });
  const user = await apiSignUp(elsewhere.request, "asistentes");
  await elsewhere.close();

  const { provider, pending, url } = await askForAccess(baseURL, "summary:read transactions:read transactions:write");
  await page.goto(url);
  await expect(page).toHaveURL(/\/login\?next=/);
  await dismissCookieNotice(page);
  await page.getByLabel("Correo electrónico").fill(user.email);
  await sendCodeAndEnter(page, user.email);

  await expect(page.getByRole("heading", { name: /¿Conectar un programa de este dispositivo con/ })).toBeVisible();
  await expect(page.getByText("no podemos comprobar cuál es")).toBeVisible();
  await expect(page.getByText("Asistente de prueba")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: user.email })).toBeVisible();
  await expectNoSidewaysScroll(page);

  // Nada viene marcado, y sin marcar nada no se puede seguir.
  const boxes = page.getByRole("checkbox");
  await expect(boxes).toHaveCount(3);
  for (const box of await boxes.all()) await expect(box).not.toBeChecked();
  await page.getByRole("button", { name: "Permitir lo marcado" }).click();
  await expect(page.getByText("Marca al menos un permiso.")).toBeVisible();

  await page.getByRole("checkbox", { name: "Ver tu patrimonio y tus saldos" }).check();
  await page.getByRole("checkbox", { name: "Ver tus movimientos" }).check();
  const back = callback.next();
  await page.getByRole("button", { name: "Permitir lo marcado" }).click();
  await pending.finishAuth(await back);
  await expect(page.getByRole("heading", { name: "De vuelta en el asistente" })).toBeVisible();

  const client = await connected(baseURL, provider);
  const overview = await client.callTool({ name: "get_overview", arguments: {} });
  expect(overview.structuredContent).toMatchObject({ netWorth: { currency: "EUR" } });
  expect((await client.callTool({ name: "list_transactions", arguments: {} })).structuredContent).toMatchObject({ matching: 0 });
  // Apuntar no se marcó.
  await expect(client.callTool({ name: "add_transaction", arguments: { kind: "expense", amount: 5, category: "ocio" } })).rejects.toThrow();

  await page.goto("/app/asistentes");
  const card = page.getByRole("group", { name: "Asistente de prueba" });
  await expect(card).toBeVisible();
  await expect(card.getByText(/Último uso/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await card.getByRole("button", { name: "Quitar el acceso a Asistente de prueba" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Quitar acceso" }).click();
  await expect(page.getByText("Asistente de prueba ya no puede entrar").first()).toBeVisible();
  await expect(page.getByText("Ninguno por ahora")).toBeVisible();
  provider.authorizationUrl = null;
  await expect(client.callTool({ name: "get_overview", arguments: {} })).rejects.toThrow();
  // Ni el token ni la renovación valen ya: tendría que volver a pedir permiso.
  expect(provider.authorizationUrl).not.toBeNull();
});

test("con permiso para apuntar, lo apuntado sale en la aplicación", async ({ page, baseURL }) => {
  if (!baseURL) throw new Error("sin dirección");
  await apiSignUp(page.request, "asistentes-apunta");
  const { provider, pending, url } = await askForAccess(baseURL, "transactions:write");
  await page.goto(url);
  await page.getByRole("checkbox").check();
  const back = callback.next();
  await page.getByRole("button", { name: "Permitir lo marcado" }).click();
  await pending.finishAuth(await back);
  await expect(page.getByRole("heading", { name: "De vuelta en el asistente" })).toBeVisible();

  const client = await connected(baseURL, provider);
  const result = await client.callTool({ name: "add_transaction", arguments: { kind: "expense", amount: 12.5, category: "restaurantes", description: "Bar inventado" } });
  expect(result.isError).toBeFalsy();
  await page.goto("/app/movimientos");
  await expect(page.getByText("Bar inventado").first()).toBeVisible();
});

test("al decir que no, el asistente se entera; una petición cambiada no se puede aceptar", async ({ page, baseURL }) => {
  if (!baseURL) throw new Error("sin dirección");
  await apiSignUp(page.request, "asistentes-no");
  const { provider, url } = await askForAccess(baseURL);
  await page.goto(url);
  await expect(page.getByRole("button", { name: "No permitir" })).toBeVisible();

  const signed = page.url();
  const changed = new URL(signed);
  changed.searchParams.set("scope", "transactions:write");
  await page.goto(changed.toString());
  await expect(page.getByText("No se puede conectar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Permitir lo marcado" })).toHaveCount(0);

  await page.goto(signed);
  const back = callback.next();
  await page.getByRole("button", { name: "No permitir" }).click();
  expect((await back).get("error")).toBe("access_denied");
  expect(provider.saved).toBeUndefined();
  await expect(page.getByRole("heading", { name: "De vuelta en el asistente" })).toBeVisible();
  await page.goto("/app/asistentes");
  await expect(page.getByText("Ninguno por ahora")).toBeVisible();
});
