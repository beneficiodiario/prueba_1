/**
 * Regala un marco a una cuenta:   node scripts/grant-reward.mjs <correo> <marco> [--dry-run] [--prefix caudal]
 *
 *   node scripts/grant-reward.mjs ana@example.com fundador --dry-run   (solo enseña lo que haría)
 *   node scripts/grant-reward.mjs ana@example.com fundador
 *
 * - Lee las credenciales de .env.local (ver scripts/lib/kv-admin.mjs) y nunca las imprime.
 * - Solo acepta marcos del catálogo (src/features/profile/catalog.ts) de los grupos "regalo",
 *   "evento" o "hito". Rechaza ids desconocidos, los gratuitos (ya los tiene todo el mundo) y
 *   los de la tienda (aún no está abierta).
 * - Añade el marco a los conseguidos del perfil (`u:<id>:profile`, campo `unlocked`) bajo el
 *   mismo cerrojo que usa la app. Nunca quita nada. Si la persona aún no ha abierto su perfil,
 *   deja uno mínimo con el marco y la app completa el resto la primera vez que entre.
 */
import { connect, fail, findUserIdByEmail, loadEnv, parseArgs, readFrameCatalog } from "./lib/kv-admin.mjs";

const GRANTABLE_GROUPS = new Set(["regalo", "evento", "hito"]);

const { positional, flags, options } = parseArgs(process.argv.slice(2));
const [email, frameId] = positional;
const dryRun = flags.has("--dry-run");
const unknownFlags = [...flags].filter((f) => f !== "--dry-run");
if (!email || !frameId || positional.length > 2 || unknownFlags.length > 0) {
  fail("Uso: node scripts/grant-reward.mjs <correo> <marco> [--dry-run] [--prefix caudal]");
}

const frames = readFrameCatalog();
const frame = frames.get(frameId);
if (!frame) fail(`El marco "${frameId}" no existe. Marcos que se pueden regalar: ${[...frames.values()].filter((f) => GRANTABLE_GROUPS.has(f.group)).map((f) => f.id).join(", ")}.`);
if (frame.group === "gratis") fail(`"${frameId}" es gratuito: ya lo tiene todo el mundo.`);
if (!GRANTABLE_GROUPS.has(frame.group)) fail(`"${frameId}" es de la tienda, que aún no está abierta: no se regala.`);

const db = connect(loadEnv(), options.prefix);
console.log(`Base de datos con el prefijo "${db.prefix}"${dryRun ? " (simulación: no se escribe nada)" : ""}.`);

const userId = await findUserIdByEmail(db, email);
if (!userId) fail("No hay ninguna cuenta con ese correo (con este prefijo).");

await db.withProfileLock(userId, async () => {
  const profile = (await db.get(`u:${userId}:profile`)) ?? {};
  if (typeof profile !== "object" || Array.isArray(profile)) fail("El perfil guardado no tiene el formato esperado; no se toca.");
  const unlocked = Array.isArray(profile.unlocked) ? profile.unlocked.filter((id) => typeof id === "string") : [];
  if (unlocked.includes(frame.id)) {
    console.log(`La cuenta ya tenía el marco «${frame.name}». No hay nada que hacer.`);
    return;
  }
  const next = { ...profile, unlocked: [...unlocked, frame.id], updatedAt: Date.now() };
  if (dryRun) {
    console.log(`Se añadiría el marco «${frame.name}» (${frame.id}). Marcos tras el cambio: ${next.unlocked.join(", ")}.`);
    return;
  }
  await db.run("SET", db.key(`u:${userId}:profile`), JSON.stringify(next));
  console.log(`Hecho: la cuenta ya tiene el marco «${frame.name}». Lo verá en su perfil como disponible.`);
});
