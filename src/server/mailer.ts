import "server-only";
import { createHash } from "node:crypto";
import { MAIL_LIMIT_CODES } from "@/features/auth/errors";
import { translator, type Lang } from "@/lib/i18n";
import { kv, resolveDriver } from "@/lib/kv";
import { site } from "@/lib/site";
import { actionContent, codeContent, mailHtml, mailSignatureText } from "./mail-template";

export interface Mail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export type MailTransport = "brevo" | "smtp" | "log";

/**
 * Correo transaccional (códigos de acceso y restablecer contraseña).
 *
 *  - brevo: API de Brevo (plan gratuito, sin dominio propio: vale un Gmail verificado como
 *           remitente). Solo hace falta BREVO_API_KEY. Es el método recomendado.
 *  - smtp:  cualquier servidor SMTP (SMTP_URL).
 *  - log:   no se envía nada; el mensaje se escribe en la consola del servidor (desarrollo).
 *
 * Se elige con MAIL_TRANSPORT o, si no está, según las claves que haya.
 */
export function mailTransport(env: NodeJS.ProcessEnv = process.env): MailTransport {
  const forced = env.MAIL_TRANSPORT?.trim().toLowerCase();
  if (forced === "brevo" || forced === "smtp" || forced === "log") return forced;
  if (env.BREVO_API_KEY?.trim()) return "brevo";
  if (env.SMTP_URL?.trim()) return "smtp";
  return "log";
}

/** ¿Llega el correo de verdad a las personas? */
export function isMailConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const transport = mailTransport(env);
  return (transport === "brevo" && Boolean(env.BREVO_API_KEY?.trim())) || (transport === "smtp" && Boolean(env.SMTP_URL?.trim()));
}

/** ¿La dirección apunta a este mismo equipo (localhost, 127.x.x.x, [::1], *.localhost)? */
export function isLoopbackUrl(raw: string | undefined): boolean {
  const value = raw?.trim();
  if (!value) return false;
  let host: string;
  try {
    host = new URL(value).hostname.toLowerCase();
  } catch {
    return false;
  }
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "[::1]" ||
    host === "::1" ||
    /^127(\.\d{1,3}){3}$/.test(host)
  );
}

/**
 * Modo demo: los correos quedan guardados 15 minutos para poder leer el código de
 * acceso desde la propia pantalla (sin buzón real). Cualquiera puede leer el código de
 * cualquier correo, así que solo se activa donde nadie de fuera puede entrar:
 *  1. Nunca en Vercel (ni producción ni vistas previas).
 *  2. Nunca si hay correo real configurado (Brevo o SMTP).
 *  3. DEMO_OUTBOX=0 lo apaga siempre.
 *  4. Con NODE_ENV=production (next start), solo con DEMO_OUTBOX=1, si la dirección de la
 *     app es local (localhost…) Y el almacén no es la base de datos en la nube: así las
 *     pruebas e2e (almacén en fichero) funcionan, y un servidor público propio sigue a salvo
 *     aunque alguien copie DEMO_OUTBOX=1 o un .env.local de desarrollo.
 *  5. En desarrollo y en tests, sin correo, encendido. Con cualquier otro NODE_ENV (o sin
 *     él), apagado.
 */
export function isDemoOutboxEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VERCEL?.trim() || env.VERCEL_ENV?.trim()) return false;
  if (isMailConfigured(env)) return false;
  const flag = env.DEMO_OUTBOX?.trim();
  if (flag === "0") return false;
  if (env.NODE_ENV === "production") {
    return (
      flag === "1" &&
      isLoopbackUrl(env.BETTER_AUTH_URL?.trim() || env.NEXT_PUBLIC_APP_URL) &&
      resolveDriver(env) !== "upstash"
    );
  }
  return env.NODE_ENV === "development" || env.NODE_ENV === "test";
}

const outboxKey = (email: string) => `outbox:${normalizeEmail(email)}`;

/** Correo normalizado (sin espacios y en minúsculas). */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Huella del correo para las claves de los contadores: nunca se guarda la dirección en claro. */
export function emailHash(email: string): string {
  return createHash("sha256").update(`caudal-mail:${normalizeEmail(email)}`).digest("hex").slice(0, 32);
}

// ── Topes de envío ────────────────────────────────────────────────────────────

/**
 * Topes de correo (para no agotar el cupo diario de Brevo ni bombardear un buzón ajeno):
 *  - por destinatario y conexión (IP): 5 cada 15 minutos y 12 cada 24 horas. Es el tope que
 *    nota quien pide códigos. Si no se conoce la IP, se aplica por destinatario a secas;
 *  - por destinatario sumando todas las conexiones: 10 cada 15 minutos y 30 cada 24 horas.
 *    Así, quien quiera dejar a otra persona sin códigos no lo consigue desde una sola
 *    conexión (solo gasta su propia parte), y aun así nadie recibe una avalancha;
 *  - por conexión: 30 correos reales al día, para que una sola IP no pueda agotar el cupo
 *    de todos pidiendo códigos para direcciones distintas;
 *  - global: MAIL_DAILY_LIMIT envíos reales (Brevo/SMTP) por día UTC (280 por defecto,
 *    por debajo de los 300 diarios del plan gratuito de Brevo).
 * Cuentan igual exista o no la cuenta: así el tope no revela qué correos están registrados.
 * En las claves van huellas (hash), nunca el correo ni la IP.
 */
export const MAIL_RECIPIENT_LIMITS = {
  short: { max: 5, seconds: 15 * 60 },
  day: { max: 12, seconds: 24 * 60 * 60 },
} as const;

/** Tope por destinatario sumando todas las conexiones (solo cuando se conoce la IP). */
export const MAIL_RECIPIENT_TOTAL_LIMITS = {
  short: { max: 10, seconds: 15 * 60 },
  day: { max: 30, seconds: 24 * 60 * 60 },
} as const;

/** Correos reales que puede provocar una misma conexión (IP) en 24 horas. */
export const MAIL_IP_DAILY_LIMIT = 30;

export const DEFAULT_MAIL_DAILY_LIMIT = 280;

export function mailDailyLimit(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number.parseInt(env.MAIL_DAILY_LIMIT?.trim() ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAIL_DAILY_LIMIT;
}

export type MailLimitKind = keyof typeof MAIL_LIMIT_CODES;

/** Se ha alcanzado un tope de envío: el correo no se envía. */
export class MailLimitError extends Error {
  readonly code: string;
  constructor(readonly kind: MailLimitKind) {
    super(
      kind === "daily"
        ? "Hoy ya no podemos enviar más correos."
        : kind === "ip"
          ? "Desde esta conexión ya se han pedido demasiados correos hoy."
          : "Has pedido demasiados correos para esta dirección. Espera e inténtalo de nuevo.",
    );
    this.name = "MailLimitError";
    this.code = MAIL_LIMIT_CODES[kind];
  }
}

const utcDay = (at = Date.now()) => new Date(at).toISOString().slice(0, 10);
const dailyKey = (day: string) => `mail:day:${day}`;
const recipientKey = (window: "15m" | "24h", email: string) => `mail:to:${window}:${emailHash(email)}`;

/** Huella de la IP para las claves de los contadores. */
function ipHash(ip: string): string {
  return createHash("sha256").update(`caudal-ip:${ip.trim().toLowerCase()}`).digest("hex").slice(0, 24);
}
const pairKey = (window: "15m" | "24h", email: string, ip: string) => `mail:pair:${window}:${emailHash(email)}:${ipHash(ip)}`;
const ipDayKey = (ip: string) => `mail:ip:24h:${ipHash(ip)}`;

let warnedDay: string | null = null;
function warnDailyLimit(limit: number): void {
  const day = utcDay();
  if (warnedDay === day) return;
  warnedDay = day;
  console.warn(
    `[correo] AVISO: alcanzado el tope diario de ${limit} correos (MAIL_DAILY_LIMIT). Hasta mañana (UTC) no se envían más códigos ni enlaces; quien tenga contraseña puede seguir entrando con ella.`,
  );
}

/**
 * Reservas hechas al principio de una petición (ver `reserveMailSend`) que el envío de
 * esa misma petición consume, para no contar dos veces el mismo correo. Viven poco y
 * solo en esta instancia: la petición y su envío ocurren siempre en la misma.
 */
const RESERVATION_MS = 2 * 60_000;
const reservations = new Map<string, number[]>();

function pruneReservations(now: number): void {
  for (const [hash, list] of reservations) {
    const fresh = list.filter((at) => now - at < RESERVATION_MS);
    if (fresh.length) reservations.set(hash, fresh);
    else reservations.delete(hash);
  }
}

function takeReservation(email: string): boolean {
  const now = Date.now();
  pruneReservations(now);
  const hash = emailHash(email);
  const list = reservations.get(hash);
  if (!list?.length) return false;
  list.shift();
  if (!list.length) reservations.delete(hash);
  return true;
}

/**
 * Cuenta un correo para `email` contra los topes. Lanza `MailLimitError` si se ha superado
 * alguno (entonces no hay que enviarlo). `ip` es la conexión que lo pide, si se conoce.
 *
 * El orden importa: primero los topes propios de quien pide (destinatario + conexión, y
 * conexión), y solo si los pasa se toca el contador común del destinatario. Así, quien ya
 * está frenado no sigue gastando el cupo de la persona a la que apunta.
 */
async function countMailSend(email: string, ip?: string | null): Promise<void> {
  const real = isMailConfigured();
  if (real) {
    const limit = mailDailyLimit();
    const sent = (await kv.get<number>(dailyKey(utcDay()))) ?? 0;
    if (sent >= limit) {
      warnDailyLimit(limit);
      throw new MailLimitError("daily");
    }
  }
  const { short, day } = MAIL_RECIPIENT_LIMITS;
  if (!ip) {
    if ((await kv.incr(recipientKey("15m", email), { ex: short.seconds })) > short.max) throw new MailLimitError("recipient");
    if ((await kv.incr(recipientKey("24h", email), { ex: day.seconds })) > day.max) throw new MailLimitError("recipientDay");
    return;
  }
  if ((await kv.incr(pairKey("15m", email, ip), { ex: short.seconds })) > short.max) throw new MailLimitError("recipient");
  if ((await kv.incr(pairKey("24h", email, ip), { ex: day.seconds })) > day.max) throw new MailLimitError("recipientDay");
  // Solo con correo real: en modo demo no hay cupo que proteger (y todo llega desde la misma IP local).
  if (real && (await kv.incr(ipDayKey(ip), { ex: day.seconds })) > MAIL_IP_DAILY_LIMIT) throw new MailLimitError("ip");
  const total = MAIL_RECIPIENT_TOTAL_LIMITS;
  if ((await kv.incr(recipientKey("15m", email), { ex: total.short.seconds })) > total.short.max) throw new MailLimitError("recipient");
  if ((await kv.incr(recipientKey("24h", email), { ex: total.day.seconds })) > total.day.max) throw new MailLimitError("recipientDay");
}

/**
 * Cuenta un correo y lo deja reservado para el envío de esa misma petición (que así no lo
 * cuenta otra vez). Se llama al RECIBIR la petición, para poder responder con un error claro.
 */
export async function reserveMailSend(email: string, ip?: string | null): Promise<void> {
  await countMailSend(email, ip);
  const now = Date.now();
  pruneReservations(now);
  const hash = emailHash(email);
  reservations.set(hash, [...(reservations.get(hash) ?? []), now]);
}

/** Cuenta un envío real contra el tope global del día; lanza `MailLimitError` si ya no quedan. */
async function countRealSend(): Promise<void> {
  const limit = mailDailyLimit();
  const sent = await kv.incr(dailyKey(utcDay()), { ex: 2 * 24 * 60 * 60 });
  if (sent > limit) {
    warnDailyLimit(limit);
    throw new MailLimitError("daily");
  }
}

/**
 * Envíos que acaban de fallar, por destinatario (solo en memoria, de esta instancia).
 * better-auth se traga el error del envío y respondería «código enviado»; la petición que
 * lo provocó lo consulta al terminar (`takeSendFailure`) para poder avisar a la persona.
 */
const SEND_FAILURE_MS = 30_000;

/** Por qué no salió un correo: un tope (`limitCode`) o un fallo del envío (sin código). */
export interface SendFailure {
  limitCode?: string;
}

/** Convierte el error de un envío en lo que hay que contarle a la pantalla. */
export function sendFailureOf(error: unknown): SendFailure {
  return error instanceof MailLimitError ? { limitCode: error.code } : {};
}

const sendFailures = new Map<string, { at: number; failure: SendFailure }>();

function noteSendFailure(email: string, failure: SendFailure): void {
  const now = Date.now();
  for (const [hash, entry] of sendFailures) if (now - entry.at >= SEND_FAILURE_MS) sendFailures.delete(hash);
  sendFailures.set(emailHash(email), { at: now, failure });
}

/**
 * ¿Acaba de fallar el envío a este correo? Lo consume: solo responde una vez. Es el
 * respaldo para llamadas sin petición HTTP; con petición, el fallo se asocia a ella
 * (ver `mailFailureHook`), que no se confunde entre peticiones simultáneas.
 */
export function takeSendFailure(email: string): SendFailure | null {
  const hash = emailHash(email);
  const entry = sendFailures.get(hash);
  if (!entry) return null;
  sendFailures.delete(hash);
  return Date.now() - entry.at < SEND_FAILURE_MS ? entry.failure : null;
}

export interface OutboxEntry {
  subject: string;
  text: string;
  at: number;
}

/** Último correo "enviado" a una dirección en modo demo (null si no hay o el modo está apagado). */
export async function readDemoOutbox(email: string): Promise<OutboxEntry | null> {
  if (!isDemoOutboxEnabled()) return null;
  return kv.get<OutboxEntry>(outboxKey(email));
}

function parseFrom(raw: string | undefined): { name: string; email: string } | null {
  const value = raw?.trim();
  if (!value) return null;
  const match = /^(.*)<([^<>\s]+@[^<>\s]+)>$/.exec(value);
  if (match) return { name: match[1].trim().replace(/^"|"$/g, "") || site.name, email: match[2].trim() };
  return /^[^\s@]+@[^\s@]+$/.test(value) ? { name: site.name, email: value } : null;
}

const BREVO = "https://api.brevo.com/v3";

async function brevo(path: string, init: { method: "GET" | "POST"; body?: unknown }): Promise<unknown> {
  const key = process.env.BREVO_API_KEY?.trim();
  if (!key) throw new MailError("Falta BREVO_API_KEY.");
  let response: Response;
  try {
    response = await fetch(`${BREVO}${path}`, {
      method: init.method,
      headers: { "api-key": key, accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new MailError("No se pudo conectar con Brevo.");
  }
  const json = (await response.json().catch(() => null)) as { message?: string; code?: string } | null;
  if (!response.ok) {
    throw new MailError(`Brevo respondió ${response.status}${json?.code ? ` (${json.code})` : ""}${json?.message ? `: ${String(json.message).slice(0, 160)}` : ""}`);
  }
  return json;
}

export class MailError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MailError";
  }
}

export interface MailSender {
  name: string;
  email: string;
}

/** Lo que Brevo sabe de los remitentes. `null`: no se ha podido consultar. */
export interface BrevoSenders {
  /** Remitentes verificados, en el orden de la cuenta. */
  active: string[];
  /** Dominios autenticados (DKIM): sus correos salen firmados. `null`: no se sabe. */
  domains: string[] | null;
}

const domainOf = (email: string) => email.slice(email.lastIndexOf("@") + 1).toLowerCase();

/**
 * Elige el remitente. Brevo responde «aceptado» aunque después descarte el mensaje, así que
 * nunca se usa una dirección que la cuenta no tenga verificada: sería un código que no llega
 * sin que nadie se entere.
 *  1. MAIL_FROM, si está verificado o es de un dominio autenticado (o si no se puede consultar).
 *  2. Un remitente verificado de un dominio autenticado (llega mejor que uno de Gmail).
 *  3. El primer remitente verificado.
 */
export function pickSender(configured: MailSender | null, known: BrevoSenders | null): MailSender | null {
  if (!known) return configured;
  const signed = (email: string) => known.domains?.includes(domainOf(email)) ?? false;
  if (configured && (!known.domains || signed(configured.email) || known.active.includes(configured.email.toLowerCase()))) return configured;
  const email = known.active.find(signed) ?? known.active[0];
  return email ? { name: configured?.name ?? site.name, email } : null;
}

/** Remitentes verificados y dominios autenticados de la cuenta de Brevo. */
async function brevoSenders(): Promise<BrevoSenders> {
  const [senders, domains] = await Promise.all([
    brevo("/senders", { method: "GET" }) as Promise<{ senders?: { email?: string; active?: boolean }[] } | null>,
    // Si falla, se sigue sin ese dato (y MAIL_FROM se da por bueno).
    (brevo("/senders/domains", { method: "GET" }) as Promise<{ domains?: { domain_name?: string; authenticated?: boolean }[] } | null>).catch(() => null),
  ]);
  // Sin lista no se sabe qué hay verificado, que no es lo mismo que no haber ninguno.
  if (!senders?.senders) throw new MailError("Brevo no ha devuelto la lista de remitentes.");
  return {
    active: senders.senders.flatMap((s) => (s.active && s.email ? [s.email.toLowerCase()] : [])),
    domains: domains && (domains.domains ?? []).flatMap((d) => (d.authenticated && d.domain_name ? [d.domain_name.toLowerCase()] : [])),
  };
}

/** Se vuelve a preguntar de vez en cuando: así un remitente recién verificado vale sin redesplegar. */
const SENDER_CACHE_MS = 10 * 60_000;
let cachedSender: { sender: MailSender; at: number } | null = null;

async function brevoSender(): Promise<MailSender> {
  if (cachedSender && Date.now() - cachedSender.at < SENDER_CACHE_MS) return cachedSender.sender;
  const configured = parseFrom(process.env.MAIL_FROM);
  const known = await brevoSenders().catch((error: unknown) => {
    // Con MAIL_FROM se puede intentar igual; sin él no hay con qué enviar.
    if (configured) return null;
    throw error;
  });
  const sender = pickSender(configured, known);
  if (!sender) throw new MailError("La cuenta de Brevo no tiene ningún remitente verificado.");
  if (configured && sender.email !== configured.email) {
    console.warn(`[correo] AVISO: MAIL_FROM no está verificado en Brevo; se envía desde ${sender.email}.`);
  }
  if (known) cachedSender = { sender, at: Date.now() };
  return sender;
}

/**
 * Envía un correo. Todo correo de la app pasa por aquí, así que aquí se aplican los topes
 * (`MailLimitError` si se superan). El contenido solo se escribe en los registros con el
 * buzón de demostración encendido: un código o un enlace de acceso equivale a una credencial.
 */
export async function sendMail(mail: Mail): Promise<{ delivered: boolean; transport: MailTransport }> {
  sendFailures.delete(emailHash(mail.to));
  try {
    const result = await deliver(mail);
    // Sin transporte real y sin buzón de demostración el mensaje no llega a nadie: también es un fallo.
    if (!result.delivered && !isDemoOutboxEnabled()) noteSendFailure(mail.to, {});
    return result;
  } catch (error) {
    noteSendFailure(mail.to, sendFailureOf(error));
    throw error;
  }
}

async function deliver(mail: Mail): Promise<{ delivered: boolean; transport: MailTransport }> {
  // Si la petición ya reservó este envío (al llegar), no se cuenta dos veces. Si no, se cuenta
  // aquí (sin dejar reserva: no hay otro envío que vaya a usarla).
  if (!takeReservation(mail.to)) await countMailSend(mail.to);

  const transport = mailTransport();
  const outbox = isDemoOutboxEnabled();

  if (outbox) {
    await kv.set(outboxKey(mail.to), { subject: mail.subject, text: mail.text, at: Date.now() } satisfies OutboxEntry, { ex: 15 * 60 });
  }

  if (isMailConfigured()) await countRealSend();

  if (transport === "brevo") {
    const sender = await brevoSender();
    const accepted = (await brevo("/smtp/email", {
      method: "POST",
      body: {
        sender,
        to: [{ email: mail.to }],
        subject: mail.subject,
        textContent: mail.text,
        ...(mail.html ? { htmlContent: mail.html } : {}),
      },
    })) as { messageId?: string } | null;
    // Sin destinatario ni contenido: basta para encontrar el envío en los registros de Brevo.
    console.info(`[correo] aceptado por Brevo: ${accepted?.messageId ?? "sin identificador"}; remitente ${sender.email}`);
    return { delivered: true, transport };
  }

  if (transport === "smtp") {
    const smtpUrl = process.env.SMTP_URL?.trim();
    if (!smtpUrl) throw new MailError("Falta SMTP_URL.");
    const { createTransport } = await import("nodemailer");
    await createTransport(smtpUrl).sendMail({
      from: process.env.MAIL_FROM?.trim() || `${site.name} <no-reply@${new URL(site.url).hostname}>`,
      to: mail.to,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    return { delivered: true, transport };
  }

  if (outbox) {
    console.info(`\n[correo no enviado: modo local]\nPara: ${mail.to}\nAsunto: ${mail.subject}\n${mail.text}\n`);
  } else {
    // Sin buzón de demostración el contenido no se escribe nunca (ni el código ni el enlace).
    console.warn("[correo] No se ha enviado un mensaje: falta BREVO_API_KEY (o SMTP_URL). Sin correo no llegan los códigos de acceso.");
  }
  return { delivered: false, transport };
}

/** Comprobación al arrancar: deja una línea clara sobre si el correo funciona. */
export async function checkMailSetup(): Promise<string> {
  const transport = mailTransport();
  if (transport === "log") {
    return isDemoOutboxEnabled()
      ? "[correo] modo demo: los códigos se muestran en la pantalla de acceso y en esta consola (no se envían)."
      : "[correo] SIN CONFIGURAR: define BREVO_API_KEY para enviar los códigos de acceso.";
  }
  if (transport === "smtp") return `[correo] SMTP configurado; tope diario ${mailDailyLimit()} correos.`;
  try {
    const account = (await brevo("/account", { method: "GET" })) as { plan?: { type?: string; credits?: number }[]; email?: string } | null;
    const sender = await brevoSender();
    const plan = account?.plan?.[0];
    return `[correo] brevo: clave válida${plan?.type ? `; plan ${plan.type}${plan.credits !== undefined ? ` (${plan.credits} envíos)` : ""}` : ""}; remitente ${sender.email}; tope diario ${mailDailyLimit()} correos`;
  } catch (error) {
    return `[correo] brevo NO FUNCIONA: ${error instanceof Error ? error.message : "error desconocido"}`;
  }
}

/** Texto y HTML del correo con el código de acceso de 6 cifras. */
export function accessCodeMail(
  to: string,
  code: string,
  purpose: "sign-in" | "email-verification" | "forget-password" | "change-email",
  lang: Lang = "es",
): Mail {
  const t = translator(lang);
  const what =
    purpose === "forget-password"
      ? t("restablecer tu contraseña", "reset your password")
      : purpose === "email-verification"
        ? t("confirmar tu correo", "confirm your email")
        : purpose === "change-email"
          ? t("confirmar tu nuevo correo", "confirm your new email")
          : t("entrar", "sign in");
  const text = [
    t(`Tu código para ${what} en ${site.name} es:`, `Your ${site.name} code to ${what} is:`),
    "",
    `    ${code}`,
    "",
    t("Caduca en 10 minutos y solo sirve una vez.", "It expires in 10 minutes and works only once."),
    t(
      "Si no lo has pedido tú, ignora este mensaje: nadie puede entrar sin el código.",
      "If you didn't request it, ignore this message: nobody can sign in without the code.",
    ),
    "",
    mailSignatureText(lang),
  ].join("\n");
  const preheader = t(`Tu código es ${code}. Caduca en 10 minutos.`, `Your code is ${code}. It expires in 10 minutes.`);
  return {
    to,
    subject: t(`${code} es tu código de ${site.name}`, `${code} is your ${site.name} code`),
    text,
    html: mailHtml(preheader, codeContent(what, code, lang), lang),
  };
}

/** Correo con el enlace para elegir una contraseña nueva. */
export function resetPasswordMail(to: string, name: string, url: string, lang: Lang = "es"): Mail {
  const t = translator(lang);
  const hello = `${t("Hola", "Hi")} ${name}`.trim() + ",";
  const intro = t(
    `${hello} hemos recibido una solicitud para restablecer tu contraseña de ${site.name}.`,
    `${hello} we received a request to reset your ${site.name} password.`,
  );
  const note = t(
    "El enlace caduca en 1 hora. Si no lo has pedido tú, ignora este mensaje: tu contraseña no cambiará.",
    "The link expires in 1 hour. If you didn't request it, ignore this message: your password won't change.",
  );
  const open = t("Abre este enlace para elegir una nueva:", "Open this link to choose a new one:");
  const label = t("Elegir contraseña nueva", "Choose a new password");
  return {
    to,
    subject: t(`Restablece tu contraseña de ${site.name}`, `Reset your ${site.name} password`),
    text: [intro, "", open, url, "", note, "", mailSignatureText(lang)].join("\n"),
    html: mailHtml(t("Elige una contraseña nueva.", "Choose a new password."), actionContent(intro, label, url, note, lang), lang),
  };
}
