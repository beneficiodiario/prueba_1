/**
 * Prepara las claves de los avisos:   npm run avisos:claves -- [--firebase <cuenta-de-servicio.json>] [--admin <correo>]
 *
 * Escribe `.env.avisos` (ignorado por git) para importarlo en Vercel. Nunca enseña su contenido.
 * Si el fichero ya existe conserva las claves que tenga y solo añade o cambia lo que se le pase: con
 * una clave VAPID nueva, quien ya recibe avisos en el navegador dejaría de recibirlos.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs, parseEnv } from "node:util";
import { generateVAPIDKeys } from "web-push";

const FILE = ".env.avisos";

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readOptions() {
  try {
    return parseArgs({ options: { firebase: { type: "string" }, admin: { type: "string" } } }).values;
  } catch {
    return fail("Uso: npm run avisos:claves -- [--firebase <cuenta-de-servicio.json>] [--admin <correo>]");
  }
}

/** El JSON va en base64: así ocupa una línea y Vercel no toca los saltos de línea de la clave. */
function readServiceAccount(path) {
  let account;
  try {
    account = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fail(`No se puede leer ${path} como JSON.`);
  }
  if (account.type !== "service_account" || !account.project_id || !account.client_email || !account.private_key) {
    return fail(
      account.project_info
        ? "Ese es google-services.json, que va en android/app/. Hace falta la clave de la cuenta de servicio (docs/notificaciones.md)."
        : "Ese fichero no es la clave de una cuenta de servicio de Firebase.",
    );
  }
  return Buffer.from(JSON.stringify(account)).toString("base64");
}

const { firebase, admin } = readOptions();
if (admin !== undefined && !/^[^\s@,"]+@[^\s@,"]+$/.test(admin)) fail("El correo de --admin no es válido.");

const values = existsSync(FILE) ? parseEnv(readFileSync(FILE, "utf8")) : {};
if (!values.VAPID_PUBLIC_KEY || !values.VAPID_PRIVATE_KEY) {
  const keys = generateVAPIDKeys();
  values.VAPID_PUBLIC_KEY = keys.publicKey;
  values.VAPID_PRIVATE_KEY = keys.privateKey;
}
values.CRON_SECRET ||= randomBytes(32).toString("base64url");
if (firebase) values.FIREBASE_SERVICE_ACCOUNT = readServiceAccount(firebase);
if (admin) values.PUSH_ADMIN_EMAILS = admin;

writeFileSync(FILE, Object.entries(values).map(([name, value]) => `${name}=${value}\n`).join(""), { mode: 0o600 });
console.log(`${FILE} listo con: ${Object.keys(values).join(", ")}.`);
console.log("Impórtalo en Vercel (proyecto beneficiodiario-app, Settings, Environment Variables, Import .env), solo en Production, vuelve a desplegar y guarda una copia en tu gestor de contraseñas.");
if (!values.FIREBASE_SERVICE_ACCOUNT) console.log("Sin Firebase todavía: habrá avisos en la web, no en la app de Android.");
if (!values.PUSH_ADMIN_EMAILS) console.log("Sin --admin, nadie podrá enviar avisos a todo el mundo.");
