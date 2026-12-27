import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { generateVAPIDKeys } from "web-push";
import { PUSH_ADMIN_EMAIL } from "./e2e/fixtures";

/**
 * Pruebas de extremo a extremo contra la aplicación REAL compilada (next start),
 * con su propio almacén local en fichero (./data/e2e) para no tocar la base de datos real.
 * Usa el Microsoft Edge instalado en el sistema: no hace falta descargar navegadores.
 *
 *   npm run e2e        → compila y ejecuta todo
 *   E2E_BASE_URL=https://staging.midominio.com npx playwright test   → contra un servidor ya desplegado
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;

/** Claves de usar y tirar: las pruebas activan los avisos con una suscripción inventada y no envían ninguno. */
const vapid = generateVAPIDKeys();

/** Sesión del usuario principal, creada por e2e/auth.setup.ts. */
export const STORAGE_STATE = "e2e/.auth/usuario.json";

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  outputDir: "test-results",
  use: {
    baseURL,
    channel: "msedge",
    locale: "es-ES",
    timezoneId: "Europe/Madrid",
    // Todo lo que no esté aquí queda denegado: sin esto, la hoja de «Activa los avisos» saldría en cualquier prueba.
    permissions: ["clipboard-read", "clipboard-write"],
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "preparacion", testMatch: /auth\.setup\.ts/ },
    {
      name: "movil",
      dependencies: ["preparacion"],
      testIgnore: /auth\.setup\.ts/,
      use: { ...devices["Pixel 7"], channel: "msedge", storageState: STORAGE_STATE },
    },
    {
      name: "escritorio",
      dependencies: ["preparacion"],
      testIgnore: /auth\.setup\.ts/,
      use: { viewport: { width: 1366, height: 860 }, channel: "msedge", storageState: STORAGE_STATE },
    },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `npx next start -p ${PORT}`,
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
        env: {
          // Almacén local en fichero: las pruebas nunca tocan la base de datos real (Upstash),
          // aunque .env.local tenga sus credenciales.
          KV_DRIVER: "file",
          KV_FILE: "./data/e2e/kv.json",
          KV_PREFIX: "e2e",
          // Sin correo real: los códigos de acceso se leen del buzón de demostración.
          MAIL_TRANSPORT: "log",
          DEMO_OUTBOX: "1",
          // Todas las pruebas suben fotos desde la misma IP y el almacén en fichero se conserva entre ejecuciones.
          AVATAR_UPLOADS_PER_IP_DAY: "500",
          NEXT_PUBLIC_APP_URL: baseURL,
          BETTER_AUTH_URL: baseURL,
          // Anuncios encendidos con un bloque inventado: el script de Google se sustituye en las pruebas.
          ADSENSE_SLOT: "1234567890",
          VAPID_PUBLIC_KEY: vapid.publicKey,
          VAPID_PRIVATE_KEY: vapid.privateKey,
          PUSH_ADMIN_EMAILS: PUSH_ADMIN_EMAIL,
          // Conexiones encendidas con una clave maestra de usar y tirar, y los brókers simulados dentro del servidor.
          CONNECTIONS_KEY: `e2e:${randomBytes(32).toString("base64")}`,
          NODE_OPTIONS: "--import ./e2e/fixtures/brokers.mjs",
          BETTER_AUTH_SECRET: "e2e-secret-e2e-secret-e2e-secret-0001",
        },
      },
});
