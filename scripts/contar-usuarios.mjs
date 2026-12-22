/**
 * Cuenta las cuentas activas, qué funciones usan y los clics en los links de interés:
 *   node scripts/contar-usuarios.mjs [--prefix caudal]
 *
 * - SOLO LECTURA: usa SMEMBERS, MGET, TTL, HLEN y HGETALL. Si `.env.local` tiene
 *   BD_DB_KV_REST_API_READ_ONLY_TOKEN, usa ese token, con el que Upstash rechaza cualquier escritura.
 * - Solo imprime totales. De la ficha de cada cuenta usa la fecha de alta; de gastos, tickets,
 *   inversiones y wallets, cuántas filas hay, sin leerlas.
 * - Última visita: la lista de sesiones de una cuenta caduca SESSION_DAYS después de la última
 *   renovación, y la app la renueva como mucho una vez cada 24 h. De ahí el margen de un día.
 *   Quien cierra sesión no deja rastro: sale aparte, en «sin sesión abierta».
 * - Clics: la app solo guarda el total de cada enlace y día, sin quién pulsa. Incluyen los vuestros.
 * - Gasta unas 7 órdenes de Upstash por cuenta, y una para todos los clics.
 */
import { connect, fail, loadEnv, parseArgs } from "./lib/kv-admin.mjs";

/** `session.expiresIn` de src/lib/auth.ts. Si cambia allí, cámbialo aquí. */
const SESSION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const BATCH = 20;

/** Tablas de src/lib/db/index.ts: [sufijo de la clave, etiqueta, filas mínimas]. */
const FEATURES = [
  ["tx", "movimientos (1 o más)", 1],
  ["tx", "movimientos (10 o más)", 10],
  ["rcp", "tickets", 1],
  ["ops", "inversiones", 1],
  ["wal", "wallets", 1],
  ["rec", "gastos recurrentes", 1],
  ["spl", "gastos divididos", 1],
];
const TABLES = [...new Set(FEATURES.map(([table]) => table))];

const { positional, flags, options } = parseArgs(process.argv.slice(2));
if (positional.length > 0 || flags.size > 0) fail("Uso: node scripts/contar-usuarios.mjs [--prefix caudal]");

const env = loadEnv();
const readOnlyToken = env.BD_DB_KV_REST_API_READ_ONLY_TOKEN?.trim();
const db = connect(readOnlyToken ? { ...env, BD_DB_KV_REST_API_TOKEN: readOnlyToken } : env, options.prefix);
const now = Date.now();

async function readAccount(id, rawUser) {
  const [ttl, ...rows] = await Promise.all([
    db.run("TTL", db.key(`ba:ss:active-sessions-${id}`)),
    ...TABLES.map((table) => db.run("HLEN", db.key(`u:${id}:${table}`))),
  ]);
  return {
    createdAt: new Date(JSON.parse(rawUser).createdAt).getTime(),
    lastSeen: ttl > 0 ? now + ttl * 1000 - SESSION_DAYS * DAY_MS : null,
    rows: Object.fromEntries(TABLES.map((table, i) => [table, rows[i]])),
  };
}

const ids = await db.smembers("ba:user:ids");
const accounts = [];
for (let i = 0; i < ids.length; i += BATCH) {
  const batch = ids.slice(i, i + BATCH);
  const users = await db.run("MGET", ...batch.map((id) => db.key(`ba:user:${id}`)));
  // Sin ficha: la cuenta se ha borrado y el índice aún no se ha limpiado.
  accounts.push(...(await Promise.all(batch.flatMap((id, j) => (users[j] ? [readAccount(id, users[j])] : [])))));
}

/** Tabla de src/features/links/clicks.ts: campos «AAAA-MM-DD:enlace», con el día en hora de Madrid. */
const flatClicks = (await db.run("HGETALL", db.key("links:clicks"))) ?? [];
const madridDay = (ms) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });
const clicks = [];
for (let i = 0; i < flatClicks.length; i += 2) {
  const [day, link] = flatClicks[i].split(":");
  clicks.push({ day, link, total: Number(flatClicks[i + 1]) });
}

const count = (list, test) => list.filter(test).length;
const sum = (list) => list.reduce((total, c) => total + c.total, 0);
const createdWithin = (days) => (a) => now - a.createdAt < days * DAY_MS;
const seenWithin = (days) => (a) => a.lastSeen !== null && now - a.lastSeen < days * DAY_MS;
// Un minuto de margen: TTL redondea a segundos.
const cameBack = (a) => a.lastSeen !== null && a.lastSeen - a.createdAt >= DAY_MS - 60_000;
const line = (label, ...values) => console.log(`  ${label.padEnd(36)}${values.map((v) => String(v).padStart(12)).join("")}`);

const active = accounts.filter(seenWithin(7));

console.log(`\nVelora, base "${db.prefix}", ${new Date(now).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}`);
console.log(`Token ${readOnlyToken ? "de solo lectura" : "normal (el script solo lee)"}. Incluye vuestras cuentas y las de prueba.\n`);

console.log("Cuentas");
line("creadas", accounts.length);
line("creadas en los últimos 7 días", count(accounts, createdWithin(7)));
line("creadas en los últimos 30 días", count(accounts, createdWithin(30)));

console.log("\nUso (margen de 1 día)");
line("han entrado en los últimos 7 días", active.length);
line("han entrado en los últimos 30 días", count(accounts, seenWithin(30)));
line("han vuelto 24 h después del alta", count(accounts, cameBack));
line("sin sesión abierta", count(accounts, (a) => a.lastSeen === null));

console.log("\nHan guardado");
line("", "todas", "activas 7d");
for (const [table, label, min] of FEATURES) {
  const uses = (a) => a.rows[table] >= min;
  line(label, count(accounts, uses), count(active, uses));
}

console.log("\nClics en Links de interés");
line("", "todos", "últimos 7d", "últimos 30d");
const clicksSince = (list, days) => sum(list.filter((c) => c.day > madridDay(now - days * DAY_MS)));
const clicksLine = (label, list) => line(label, sum(list), clicksSince(list, 7), clicksSince(list, 30));
for (const link of [...new Set(clicks.map((c) => c.link))].sort()) clicksLine(link, clicks.filter((c) => c.link === link));
clicksLine("total", clicks);
console.log();
