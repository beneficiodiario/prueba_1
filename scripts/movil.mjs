/**
 * Sirve la app compilada en la red Wi-Fi para probarla desde un móvil:  npm run movil
 *
 * - Escucha SOLO en la dirección de la Wi-Fi de este equipo (no en las demás redes).
 * - Es la app de producción: se entra con correo y contraseña («Crear cuenta»). Sin correo
 *   real no hay código por correo, y el modo demo está apagado (nadie de la red ve códigos).
 * - Usa los datos de .env.local (base de datos y KV_PREFIX).
 * - Es http, sin cifrar: úsalo solo en tu red, para probar, con datos que no sean reales.
 * - Otra dirección: MOVIL_IP=… ; otro puerto: MOVIL_PORT=…
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");

function wifiAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list ?? []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => ({ name, ip: a.address })),
  );
  return (
    all.find((a) => /wi-?fi|wlan|inal[aá]mbric/i.test(a.name)) ??
    all.find((a) => /^(192\.168|10|172\.(1[6-9]|2\d|3[01]))\./.test(a.ip))
  )?.ip;
}

const ip = process.env.MOVIL_IP?.trim() || wifiAddress();
if (!ip) {
  console.error("No encuentro la dirección Wi-Fi de este equipo. Indícala con la variable MOVIL_IP.");
  process.exit(1);
}
const port = process.env.MOVIL_PORT?.trim() || "3000";
const url = `http://${ip}:${port}`;
const env = { ...process.env, NODE_ENV: "production", BETTER_AUTH_URL: url, NEXT_PUBLIC_APP_URL: url, DEMO_OUTBOX: "0" };

if (!existsSync(".next/BUILD_ID")) {
  console.log("No hay compilación: compilando…");
  const build = spawnSync("npm", ["run", "build"], { stdio: "inherit", shell: true });
  if (build.status !== 0) process.exit(build.status ?? 1);
}

console.log(`\n  Abre en el móvil (misma Wi-Fi):  ${url}\n`);
const server = spawn(process.execPath, [nextBin, "start", "-H", ip, "-p", port], { stdio: "inherit", env });
server.on("exit", (code) => process.exit(code ?? 0));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => server.kill(signal));
