import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getIP } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { emailOTP } from "better-auth/plugins";
import { z } from "zod";
import { resolveDriver, resolvePrefix, upstashCredentials } from "@/lib/kv";
import { LOCALES, langFromHeaders } from "@/lib/i18n";
import { site } from "@/lib/site";
import {
  MailLimitError,
  accessCodeMail,
  isDemoOutboxEnabled,
  reserveMailSend,
  resetPasswordMail,
  sendFailureOf,
  sendMail,
  takeSendFailure,
  type SendFailure,
} from "@/server/mailer";
import { cutOffAssistants } from "@/features/assistants/purge";
import { removeAllCaptureDevices } from "@/features/captures/devices";
import { removeAllDevices } from "@/features/notifications/devices";
import { purgeUserData, sweepUserData } from "@/server/purge";
import { updateUserSettings } from "@/server/settings";
import { createKvRateLimitStorage, kvAuthAdapter, kvSecondaryStorage } from "./auth-kv-adapter";
import { AUTH_COOKIE_PREFIX } from "./auth-shared";

/**
 * Secreto derivado del token de Upstash. Incluye el prefijo de claves (KV_PREFIX): dos
 * entornos que comparten la base (producción, vistas previas, local) firman con secretos
 * distintos y una sesión de uno no vale en otro.
 */
export function derivedAuthSecret(token: string, prefix: string = resolvePrefix()): string {
  return createHash("sha256").update(`caudal-auth-secret:v1:${prefix}:${token}`).digest("hex");
}

/**
 * Secreto para firmar sesiones.
 *  1. BETTER_AUTH_SECRET si está definido (recomendado).
 *  2. Con Upstash Redis y sin esa variable, se deriva del token de la base de datos y del
 *     prefijo de claves: así el despliegue en Vercel funciona sin configurar nada más. Quien
 *     tiene ese token ya puede leer y escribir todos los datos, así que derivar de él no abre
 *     nada nuevo. Efecto secundario: al rotar el token, se cierran todas las sesiones abiertas.
 *  3. En local sin base remota, se genera uno y se guarda en ./data/.auth-secret.
 */
function resolveSecret(): string {
  const fromEnv = process.env.BETTER_AUTH_SECRET?.trim();
  if (fromEnv) return fromEnv;
  const credentials = upstashCredentials();
  if (credentials && resolveDriver() === "upstash") return derivedAuthSecret(credentials.token);
  // `next build` evalúa este módulo con NODE_ENV=production: ahí se permite el secreto local.
  const building = process.env.NEXT_PHASE === "phase-production-build";
  if (process.env.NODE_ENV === "production" && !building && process.env.ALLOW_LOCAL_SECRET !== "1") {
    throw new Error("Falta BETTER_AUTH_SECRET. Genera uno con: npx @better-auth/cli secret");
  }
  const file = path.join(/*turbopackIgnore: true*/ process.cwd(), "data", ".auth-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  mkdirSync(path.dirname(file), { recursive: true });
  const secret = randomBytes(32).toString("hex");
  writeFileSync(file, secret, { encoding: "utf8", mode: 0o600 });
  return secret;
}

const google = {
  clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
  clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
};
const x = {
  clientId: process.env.X_CLIENT_ID?.trim() ?? "",
  clientSecret: process.env.X_CLIENT_SECRET?.trim() ?? "",
};

/**
 * Métodos de acceso disponibles (para pintar la pantalla de acceso).
 * El principal es el código de 6 cifras por correo: no necesita claves de terceros.
 * Google y X solo aparecen si alguien configura sus claves.
 */
export const authProviders = {
  email: true,
  emailCode: true,
  google: Boolean(google.clientId && google.clientSecret),
  x: Boolean(x.clientId && x.clientSecret),
} as const;

export type AuthProviders = typeof authProviders;

const csvEnv = (name: string): string[] =>
  (process.env[name] ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);

/** Dirección de una vista previa de Vercel (cada rama tiene la suya). */
const vercelPreviewOrigin =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null;

/** Direcciones propias que Vercel asigna al proyecto (antes de conectar el dominio definitivo, o además de él). */
const vercelOrigins = [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]
  .filter((host): host is string => Boolean(host?.trim()))
  .map((host) => `https://${host.trim()}`);

const extraOrigins = [...new Set([...csvEnv("TRUSTED_ORIGINS"), ...vercelOrigins])];

/**
 * IP del cliente para el límite de intentos (y la lista de sesiones).
 * Por defecto better-auth solo se fía de una `X-Forwarded-For` de un único valor; detrás de
 * un proxy que AÑADE su IP a la cadena ("cliente, proxy") no sabría cuál es el cliente y
 * todos los usuarios compartirían el mismo contador. Con TRUSTED_PROXIES (IPs o CIDR de tus
 * proxies, separados por comas) se descartan esos saltos desde la derecha. IP_ADDRESS_HEADERS
 * permite usar otra cabecera que tu proxy fije. En Vercel se usa su cabecera propia, que el
 * cliente no puede falsificar.
 */
export const authIpAddressOptions = {
  ...(csvEnv("IP_ADDRESS_HEADERS").length > 0
    ? { ipAddressHeaders: csvEnv("IP_ADDRESS_HEADERS") }
    : process.env.VERCEL
      ? { ipAddressHeaders: ["x-vercel-forwarded-for", "x-real-ip"] }
      : {}),
  ...(csvEnv("TRUSTED_PROXIES").length > 0 ? { trustedProxies: csvEnv("TRUSTED_PROXIES") } : {}),
};

/** Minutos de validez del código de acceso. */
export const ACCESS_CODE_MINUTES = 10;

/**
 * Rutas de better-auth que envían un correo, y el campo del cuerpo con el destinatario.
 * (`/email-otp/request-email-change` no está: el cambio de correo por código está apagado;
 * si se activara, `sendMail` seguiría aplicando los topes, aunque sin mensaje propio.)
 */
const MAIL_SENDING_PATHS: Record<string, "email"> = {
  "/email-otp/send-verification-otp": "email",
  "/email-otp/request-password-reset": "email",
  "/forget-password/email-otp": "email",
  "/request-password-reset": "email",
};

const emailSchema = z.email();

/**
 * Topes de correo al RECIBIR la petición (antes de crear el código): better-auth ejecuta
 * `sendVerificationOTP` y `sendResetPassword` con `runInBackgroundOrAwait`, que se traga
 * cualquier error, así que un tope comprobado solo al enviar nunca llegaría a la pantalla.
 * Aquí se cuenta el correo y, si sobra, se responde 429 con un código propio que la
 * pantalla traduce. Cuenta igual exista o no la cuenta (no revela qué correos hay).
 */
const mailLimitHook = createAuthMiddleware(async (ctx) => {
  const field = ctx.path ? MAIL_SENDING_PATHS[ctx.path] : undefined;
  if (!field) return;
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  const raw = body[field];
  // Peticiones que el propio endpoint va a rechazar (correo no válido, tipo no permitido) no cuentan.
  if (typeof raw !== "string" || !emailSchema.safeParse(raw.toLowerCase()).success) return;
  if (ctx.path === "/email-otp/send-verification-otp" && body.type === "change-email") return;
  // La conexión que lo pide (la misma IP que usan los límites de intentos); null si no se conoce.
  const source = ctx.request ?? ctx.headers;
  const ip = source ? getIP(source, ctx.context.options) : null;
  try {
    await reserveMailSend(raw, ip);
  } catch (error) {
    if (error instanceof MailLimitError) {
      throw new APIError("TOO_MANY_REQUESTS", { code: error.code, message: error.message });
    }
    throw error;
  }
});

/** Código de error propio: el correo con el código no ha podido salir (ver `MAIL_SEND_FAILED` en la pantalla). */
export const MAIL_SEND_FAILED_CODE = "EMAIL_SEND_FAILED";

/** Envíos fallidos, por petición HTTP: los apunta `sendVerificationOTP` y los lee `mailFailureHook`. */
const requestMailFailures = new WeakMap<Request, SendFailure>();

/**
 * Si el correo con el código de acceso no ha salido (Brevo caído, clave mal copiada, sin
 * remitente verificado…), se responde con un error en vez de «código enviado»: better-auth
 * se traga el fallo del envío y la persona se quedaría esperando un correo que no llega.
 * Solo en el acceso con código (`type: "sign-in"`): ahí el correo se envía exista o no la
 * cuenta, así que avisar del fallo no revela qué correos están registrados.
 */
const mailFailureHook = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== "/email-otp/send-verification-otp") return;
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  if (body.type !== "sign-in" || typeof body.email !== "string") return;
  // Con petición HTTP el fallo va asociado a ella (no se mezcla con otra simultánea para el
  // mismo correo); sin petición (llamadas internas), se mira por destinatario.
  const failure = ctx.request ? requestMailFailures.get(ctx.request) : takeSendFailure(body.email);
  if (!failure) return;
  // Un tope alcanzado justo al enviar (carrera con otras peticiones) se cuenta como lo que es.
  if (failure.limitCode) {
    throw new APIError("TOO_MANY_REQUESTS", { code: failure.limitCode, message: "Se ha alcanzado un tope de envío de correo." });
  }
  throw new APIError("SERVICE_UNAVAILABLE", {
    code: MAIL_SEND_FAILED_CODE,
    message: "No hemos podido enviar el correo con el código.",
  });
});

/**
 * Cambiar la contraseña cerrando las demás sesiones es lo que hace quien sospecha que otra persona ha entrado: los
 * asistentes conectados, que seguirían leyendo la cuenta, tampoco se quedan. Aquí y no en la pantalla, para que no se
 * pueda saltar. La contraseña ya está cambiada: si esto falla se anota y no se le dice que no ha funcionado.
 */
const passwordChangeHook = createAuthMiddleware(async (ctx) => {
  // Solo hay sesión nueva si se ha cambiado de verdad y se han cerrado las demás.
  const { newSession } = ctx.context;
  if (ctx.path !== "/change-password" || !newSession) return;
  await cutOffAssistants(newSession.user.id).catch((error: unknown) => {
    console.error("[asistentes] no se pudieron desconectar:", error instanceof Error ? error.name : "error");
  });
});

const afterHook = createAuthMiddleware(async (ctx) => {
  await mailFailureHook(ctx);
  await passwordChangeHook(ctx);
});

export const auth = betterAuth({
  appName: site.name,
  baseURL: process.env.BETTER_AUTH_URL?.trim() || vercelPreviewOrigin || site.url,
  secret: resolveSecret(),
  // Cuentas y credenciales en Upstash Redis; sesiones y contadores, también, con caducidad propia.
  database: kvAuthAdapter(),
  secondaryStorage: kvSecondaryStorage,
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    autoSignIn: true,
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 60 * 60,
    revokeSessionsOnPasswordReset: true,
    // Restablecerla cierra todas las sesiones: esos dispositivos tampoco deben seguir recibiendo avisos, ni los
    // asistentes conectados seguir leyendo la cuenta, ni los móviles seguir mandando pagos (puede haberlos conectado
    // otra persona).
    // La contraseña ya está cambiada: si esto falla se anota, pero no se le dice a la persona que no ha funcionado.
    onPasswordReset: async ({ user }) => {
      const failed = (what: string) => (error: unknown) => console.error(what, error instanceof Error ? error.name : "error");
      await Promise.all([
        removeAllDevices(user.id).catch(failed("[avisos] no se pudieron quitar los dispositivos:")),
        cutOffAssistants(user.id).catch(failed("[asistentes] no se pudieron desconectar:")),
        removeAllCaptureDevices(user.id).catch(failed("[pagos] no se pudieron quitar los móviles:")),
      ]);
    },
    sendResetPassword: async ({ user, url }, request) => {
      await sendMail(resetPasswordMail(user.email, user.name || "", url, langFromHeaders(request?.headers)));
    },
  },
  socialProviders: {
    ...(authProviders.google ? { google: { ...google, prompt: "select_account" as const } } : {}),
    ...(authProviders.x ? { twitter: { ...x } } : {}),
  },
  account: {
    // Vincular Google a una cuenta existente con el mismo correo solo si ese correo local está
    // verificado (las cuentas de correo + contraseña no lo están): así nadie se apropia de una
    // cuenta registrando antes el correo de otra persona. X solo se vincula con su correo confirmado.
    accountLinking: { enabled: true, trustedProviders: ["google"], requireLocalEmailVerified: true },
  },
  databaseHooks: {
    user: {
      create: {
        // La cuenta nace con el idioma elegido al registrarse (el español es el valor por defecto:
        // no hace falta guardarlo). Si falla, la cuenta se crea igual.
        after: async (user, ctx) => {
          const lang = langFromHeaders(ctx?.request?.headers ?? ctx?.headers);
          if (lang === "es") return;
          await updateUserSettings(user.id, { locale: LOCALES[lang] }).catch((error) => {
            console.error("[registro] No se pudo guardar el idioma:", error instanceof Error ? error.name : "error");
          });
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
    // Sin caché en cookie: cada petición valida la sesión contra la base de datos,
    // así cerrar sesión, revocar dispositivos o borrar la cuenta surte efecto al instante.
    cookieCache: { enabled: false },
  },
  // Los fallos de OAuth (Google / X) vuelven a la pantalla de acceso con ?error=…
  onAPIError: { errorURL: "/login" },
  user: {
    deleteUser: {
      enabled: true,
      // RGPD, derecho de supresión: se borra todo lo que cuelga del usuario (incluidas las fotos de tickets).
      beforeDelete: async (user) => {
        await purgeUserData(user.id);
      },
      // Con la cuenta y sus sesiones ya borradas, un último barrido: recoge lo que alguna
      // petición que ya estaba en marcha haya podido escribir después de la limpieza.
      afterDelete: async (user) => {
        await sweepUserData(user.id).catch((error) => {
          console.error("[baja] No se pudo repetir el barrido final:", error instanceof Error ? error.name : "error");
        });
      },
    },
  },
  rateLimit: {
    enabled: process.env.NODE_ENV === "production",
    // Rutas sensibles en Redis (vale para todas las instancias sin servidor), con un freno
    // en memoria que evita gastar comandos en quien ya está bloqueado; el resto, solo en
    // memoria. Ver `createKvRateLimitStorage`.
    customStorage: createKvRateLimitStorage(),
    window: 60,
    max: 100,
    customRules: {
      // Cada visita a la portada pregunta por la sesión: sin límite, así no cuesta ningún
      // comando de Redis (sin cookie de sesión no se consulta nada).
      "/get-session": false,
      "/sign-in/email": { window: 60, max: 8 },
      "/sign-up/email": { window: 60, max: 5 },
      "/request-password-reset": { window: 300, max: 3 },
      // Pedir un código envía un correo: pocos por minuto. Comprobarlo, algo más holgado.
      "/email-otp/send-verification-otp": { window: 60, max: 4 },
      "/sign-in/email-otp": { window: 60, max: 10 },
      // Otras rutas que consumen un código: explícitas (el plugin ya pone 3/min; se mantiene).
      "/email-otp/check-verification-otp": { window: 60, max: 3 },
      "/email-otp/verify-email": { window: 60, max: 3 },
      "/email-otp/reset-password": { window: 60, max: 3 },
    },
  },
  hooks: { before: mailLimitHook, after: afterHook },
  advanced: {
    cookiePrefix: AUTH_COOKIE_PREFIX,
    ipAddress: authIpAddressOptions,
  },
  // Además del propio dominio (baseURL). La app nativa (Capacitor) carga la web desplegada
  // (`server.url`), así que sus peticiones ya salen del propio dominio: no hace falta confiar en
  // "https://localhost" ni "capacitor://localhost".
  trustedOrigins: extraOrigins,
  plugins: [
    // Acceso con un código de 6 cifras enviado por correo (el mismo método que el BE de WiXQ):
    // crea la cuenta la primera vez y deja el correo verificado. No hacen falta contraseñas.
    emailOTP({
      otpLength: 6,
      expiresIn: ACCESS_CODE_MINUTES * 60,
      allowedAttempts: 5,
      storeOTP: "hashed",
      async sendVerificationOTP({ email, otp, type }, ctx) {
        try {
          const { delivered } = await sendMail(accessCodeMail(email, otp, type, langFromHeaders(ctx?.request?.headers ?? ctx?.headers)));
          // Sin correo real ni buzón de demostración, el código no llega a nadie.
          if (!delivered && !isDemoOutboxEnabled() && ctx?.request) requestMailFailures.set(ctx.request, {});
        } catch (error) {
          if (ctx?.request) requestMailFailures.set(ctx.request, sendFailureOf(error));
          throw error;
        }
      },
    }),
    nextCookies(),
  ],
});

export type Session = typeof auth.$Infer.Session;
