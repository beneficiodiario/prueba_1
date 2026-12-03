/**
 * Retira (o restaura) un perfil público abusivo:
 *
 *   node scripts/moderar-perfil.mjs <dirección> --ocultar   [--dry-run] [--prefix caudal]
 *   node scripts/moderar-perfil.mjs <dirección> --restaurar [--dry-run] [--prefix caudal]
 *
 * --ocultar: marca el perfil como RETIRADO (`moderated: true`), lo hace privado (/u/<dirección>
 * pasa a dar 404), borra su nombre público y su foto de perfil (y devuelve sus bytes al contador
 * global). Mientras esté retirado, la persona no puede volver a hacerlo público ni subir otra
 * foto (la app le pide que escriba al correo de contacto). No borra la cuenta ni ningún otro dato.
 * Las demás instancias del servidor lo olvidan en 45 s; la foto, en las cachés públicas, en 5 min.
 *
 * --restaurar: quita la marca. El perfil sigue PRIVADO: la persona decide si vuelve a publicarlo.
 *
 * Lee las credenciales de .env.local (ver scripts/lib/kv-admin.mjs) y nunca las imprime.
 * Para algo grave, los términos permiten suspender la cuenta.
 */
import { connect, fail, loadEnv, parseArgs } from "./lib/kv-admin.mjs";

const HANDLE_RE = /^[a-z0-9](?:[a-z0-9._-]{1,18}[a-z0-9])$/;
const USAGE = "Uso: node scripts/moderar-perfil.mjs <dirección> --ocultar|--restaurar [--dry-run] [--prefix caudal]";

const { positional, flags, options } = parseArgs(process.argv.slice(2));
const handle = positional[0]?.trim().replace(/^@+/, "").toLowerCase();
const dryRun = flags.has("--dry-run");
const hide = flags.has("--ocultar");
const restore = flags.has("--restaurar");
const unknownFlags = [...flags].filter((f) => f !== "--dry-run" && f !== "--ocultar" && f !== "--restaurar");
if (!handle || positional.length > 1 || hide === restore || unknownFlags.length > 0) fail(USAGE);
if (!HANDLE_RE.test(handle)) fail(`"${handle}" no es una dirección de perfil válida.`);

const db = connect(loadEnv(), options.prefix);
console.log(`Base de datos con el prefijo "${db.prefix}"${dryRun ? " (simulación: no se escribe nada)" : ""}.`);

const userId = await db.get(`profile:handle:${handle}`);
if (typeof userId !== "string" || !userId) fail(`No hay ningún perfil con la dirección "${handle}".`);

await db.withProfileLock(userId, async () => {
  const profile = await db.get(`u:${userId}:profile`);
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) fail("No se encuentra el perfil (¿se acaba de borrar la cuenta?).");
  if (profile.handle !== handle) fail("Esa dirección ya no corresponde a este perfil. No se toca nada.");
  const avatarBytes = Math.max(0, Math.trunc(Number(profile.avatarBytes) || 0));
  const hadPhoto = profile.avatarVersion !== null && profile.avatarVersion !== undefined;
  console.log(
    `Perfil /u/${handle}: ${profile.moderated === true ? "RETIRADO" : profile.isPublic ? "público" : "privado"}, ${hadPhoto ? "con foto" : "sin foto"}.`,
  );

  if (restore) {
    if (profile.moderated !== true) fail("Ese perfil no está retirado. No se toca nada.");
    if (dryRun) {
      console.log("Se quitaría la marca de retirado (seguiría privado).");
      return;
    }
    await db.multi([["SET", db.key(`u:${userId}:profile`), JSON.stringify({ ...profile, moderated: false, updatedAt: Date.now() })]]);
    console.log(`Hecho: /u/${handle} ya no está retirado. Sigue privado hasta que la persona lo publique.`);
    return;
  }

  if (dryRun) {
    console.log("Se marcaría como retirado, se haría privado y se borrarían su nombre público y su foto de perfil.");
    return;
  }
  const next = {
    ...profile,
    moderated: true,
    isPublic: false,
    displayName: null,
    avatarVersion: null,
    avatarBytes: 0,
    updatedAt: Date.now(),
  };
  // Todo en un bloque: la foto, su tamaño guardado y el contador cambian a la vez (repetirlo no descuenta dos veces).
  const commands = [
    ["SET", db.key(`u:${userId}:profile`), JSON.stringify(next)],
    ["DEL", db.key(`u:${userId}:avatar`)],
  ];
  if (avatarBytes > 0) commands.push(["DECRBY", db.key("stats:avatar:bytes"), avatarBytes]);
  await db.multi(commands);
  console.log(`Hecho: /u/${handle} está retirado (privado, sin nombre público ni foto) y no se puede volver a publicar.`);
});
