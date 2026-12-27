import type { PluginListenerHandle } from "@capacitor/core";
import type { PushNotificationsPlugin } from "@capacitor/push-notifications";
import { isDismissalActive } from "@/components/pwa/dismissal";
import { isNativeShell } from "@/components/pwa/hooks";
import { detectPlatform } from "@/components/pwa/platform";
import type { Lang } from "@/lib/i18n";
import { registerDeviceAction, releaseDeviceAction, removeDeviceAction, removeOtherDevicesAction } from "./actions";
import { PUSH_ANSWER_KEY, PUSH_LATER_DAYS, PUSH_STORAGE_KEY, type DeviceTarget, type PushChannels } from "./catalog";

/**
 * Avisos en el dispositivo: pedir permiso, conseguir la dirección de envío y mantenerla al día.
 * En la web, con la API Push del navegador; en la app de Android, con el plugin de Capacitor.
 */

/**
 * - `web` / `android`: se pueden activar aquí.
 * - `ios-install`: iPhone o iPad en el navegador. Apple solo los permite con la app en la pantalla de inicio.
 * - `update-app`: app de Android anterior a los avisos.
 * - `none`: este navegador no los admite.
 */
export type PushSupport = "web" | "android" | "ios-install" | "update-app" | "none";

export type PushProblem = "denied" | "brave" | "failed";
export type EnableResult = { ok: true; id: string } | { ok: false; problem: PushProblem; message?: string };

/** Igual que en AndroidManifest.xml y en fcm.ts. */
const ANDROID_CHANNEL = "avisos";
const TIMEOUT_MS = 15_000;

interface LocalRecord {
  id: string;
  /** Huella de la cuenta (`accountTagOf`): si no coincide, ha entrado otra persona. */
  account: string;
  lang: Lang;
}

export function readRecord(): LocalRecord | null {
  try {
    const value = JSON.parse(localStorage.getItem(PUSH_STORAGE_KEY) ?? "null") as Partial<LocalRecord> | null;
    return value?.id && value.account && value.lang ? { id: value.id, account: value.account, lang: value.lang } : null;
  } catch {
    return null;
  }
}

function writeRecord(record: LocalRecord | null) {
  try {
    if (record) localStorage.setItem(PUSH_STORAGE_KEY, JSON.stringify(record));
    else localStorage.removeItem(PUSH_STORAGE_KEY);
  } catch {
    // Sin almacenamiento, los avisos funcionan igual; solo no se detecta un cambio de cuenta o de idioma.
  }
}

/** `on`: los activó. `off`: los apagó en Ajustes. `later`: «Ahora no». */
type Answer = "on" | "off" | "later";

type Answers = Record<string, { answer: Answer; at: number } | undefined>;

/** Una por cuenta: en un dispositivo compartido, lo que diga una persona no borra lo que dijo otra. */
function readAnswers(): Answers {
  try {
    return (JSON.parse(localStorage.getItem(PUSH_ANSWER_KEY) ?? "null") as Answers | null) ?? {};
  } catch {
    return {};
  }
}

function readAnswer(account: string): Answer | null {
  const saved = readAnswers()[account];
  if (saved?.answer === "later" && !isDismissalActive(String(saved.at), Date.now(), PUSH_LATER_DAYS)) return null;
  return saved?.answer ?? null;
}

function writeAnswer(account: string, answer: Answer) {
  try {
    localStorage.setItem(PUSH_ANSWER_KEY, JSON.stringify({ ...readAnswers(), [account]: { answer, at: Date.now() } } satisfies Answers));
  } catch {
    // Sin almacenamiento no se recuerda: se volverán a proponer en la próxima visita.
  }
}

function withTimeout<T>(promise: Promise<T>, ms = TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const limit = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("timeout")), ms)));
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer));
}

/** Solo dentro de la app: el navegador ni siquiera descarga este código. */
async function nativePlugin(): Promise<PushNotificationsPlugin | null> {
  if (!isNativeShell()) return null;
  const { Capacitor } = await import("@capacitor/core");
  if (Capacitor.getPlatform() !== "android" || !Capacitor.isPluginAvailable("PushNotifications")) return null;
  // No se devuelve el plugin tal cual: es un Proxy y `await` lo tomaría por una promesa.
  const { PushNotifications: plugin } = await import("@capacitor/push-notifications");
  return {
    register: () => plugin.register(),
    unregister: () => plugin.unregister(),
    checkPermissions: () => plugin.checkPermissions(),
    requestPermissions: () => plugin.requestPermissions(),
    createChannel: (channel) => plugin.createChannel(channel),
    addListener: plugin.addListener.bind(plugin),
  } as PushNotificationsPlugin;
}

export async function detectSupport(channels: PushChannels): Promise<PushSupport> {
  const platform = detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  if (isNativeShell()) {
    if (!platform.android || !channels.android) return "none";
    return (await nativePlugin()) ? "android" : "update-app";
  }
  if (!channels.web) return "none";
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return "web";
  return platform.ios && !platform.inAppBrowser ? "ios-install" : "none";
}

// ── Dirección de envío ──────────────────────────────────────────────────────

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker?.getRegistration("/");
  return (await registration?.pushManager?.getSubscription()) ?? null;
}

function webTarget(subscription: PushSubscription): DeviceTarget {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error("Suscripción incompleta");
  return { channel: "web", endpoint, p256dh: keys.p256dh, auth: keys.auth };
}

/** Token de Firebase. El plugin lo entrega por un evento, no como respuesta de `register()`. */
async function androidTarget(plugin: PushNotificationsPlugin): Promise<DeviceTarget> {
  const handles: PluginListenerHandle[] = [];
  try {
    let resolve!: (token: string) => void;
    let reject!: (error: Error) => void;
    const token = new Promise<string>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    let asked = false;
    handles.push(await plugin.addListener("registration", ({ value }) => asked && resolve(value)));
    handles.push(await plugin.addListener("registrationError", ({ error }) => asked && reject(new Error(error))));
    // Capacitor guarda los eventos que nadie escuchaba y los entrega ahora: un token de antes puede estar ya
    // borrado. Con una ida y vuelta al plugin se dejan pasar, y solo vale lo que llegue tras pedir el registro.
    await plugin.checkPermissions();
    asked = true;
    await plugin.register();
    return { channel: "android", token: await withTimeout(token) };
  } finally {
    for (const handle of handles) void handle.remove();
  }
}

/** Dirección actual sin pedir permiso ni crear una nueva. */
async function currentTarget(): Promise<DeviceTarget | null> {
  const plugin = await nativePlugin();
  if (plugin) {
    if (!readRecord() || (await plugin.checkPermissions()).receive !== "granted") return null;
    return androidTarget(plugin);
  }
  const subscription = await currentSubscription();
  return subscription && Notification.permission === "granted" ? webTarget(subscription) : null;
}

/** La misma huella que calcula el servidor (`deviceIdOf`). */
async function targetId(target: DeviceTarget): Promise<string> {
  const bytes = new TextEncoder().encode(target.channel === "web" ? target.endpoint : target.token);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest.slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Id de la dirección que haya en este dispositivo, sin salir a la red y aunque se haya retirado el permiso. */
async function localDeviceId(): Promise<string | null> {
  if (isNativeShell()) return readRecord()?.id ?? null;
  const subscription = await currentSubscription();
  return subscription ? targetId(webTarget(subscription)) : null;
}

/** Id de este dispositivo si aquí hay avisos activados. */
export async function currentDeviceId(): Promise<string | null> {
  return isNativeShell() || Notification.permission === "granted" ? localDeviceId() : null;
}

/** Borra la dirección en el dispositivo: aunque el servidor no se entere, ya no llega nada. */
export async function forgetTarget(): Promise<void> {
  writeRecord(null);
  const plugin = await nativePlugin();
  if (plugin) await plugin.unregister();
  else await (await currentSubscription())?.unsubscribe();
}

// ── Activar y desactivar ────────────────────────────────────────────────────

const isBrave = () => "brave" in navigator;

/** Sube al cerrar sesión: una activación que estuviera a medias no puede terminar después. */
let signOuts = 0;

/**
 * Una versión nueva del service worker espera a que se cierren todas las pestañas. La anterior puede no
 * saber qué hacer con un aviso, y se perdería sin enseñarse: aquí entra ya la nueva. No recarga la página.
 */
async function activateLatestWorker(registration: ServiceWorkerRegistration): Promise<void> {
  await registration.update().catch(() => undefined);
  const worker = registration.installing ?? registration.waiting;
  if (!worker) return;
  await new Promise<void>((resolve) => {
    const check = () => {
      if (worker.state === "installed") worker.postMessage({ type: "SKIP_WAITING" });
      if (worker.state === "activated" || worker.state === "redundant") resolve();
    };
    worker.addEventListener("statechange", check);
    check();
  });
}

async function createWebTarget(publicKey: string): Promise<DeviceTarget | PushProblem> {
  // Lo primero, antes de cualquier espera: Safari solo deja preguntar justo después de un toque.
  // Con el permiso ya dado no hay nada que preguntar, y así se pueden reactivar sin un toque.
  if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return "denied";
  const registration = await withTimeout(navigator.serviceWorker.ready);
  await withTimeout(activateLatestWorker(registration));
  // Si quedaba una de antes, el servidor ya no la conoce o usa otra clave: se empieza de cero.
  await (await registration.pushManager.getSubscription())?.unsubscribe();
  try {
    return webTarget(await withTimeout(registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })));
  } catch (error) {
    // Brave trae apagado el servicio de Google con el que Chrome entrega los avisos.
    return isBrave() && error instanceof DOMException && error.name === "AbortError" ? "brave" : "failed";
  }
}

async function createAndroidTarget(plugin: PushNotificationsPlugin, channelName: string): Promise<DeviceTarget | PushProblem> {
  if ((await plugin.requestPermissions()).receive !== "granted") return "denied";
  await plugin.createChannel({ id: ANDROID_CHANNEL, name: channelName, importance: 3 });
  return androidTarget(plugin);
}

export interface EnableOptions {
  support: "web" | "android";
  publicKey: string | null;
  account: string;
  lang: Lang;
  channelName: string;
}

export async function enablePush(options: EnableOptions): Promise<EnableResult> {
  const started = signOuts;
  try {
    let target: DeviceTarget | PushProblem = "failed";
    if (options.support === "web") {
      if (options.publicKey) target = await createWebTarget(options.publicKey);
    } else {
      const plugin = await nativePlugin();
      if (plugin) target = await createAndroidTarget(plugin, options.channelName);
    }
    if (typeof target === "string") return { ok: false, problem: target };
    // Se anota antes de contárselo al servidor: si se cierra sesión a la vez, hay que saber qué quitar.
    const id = await targetId(target);
    writeRecord({ id, account: options.account, lang: options.lang });
    const result = started === signOuts ? await registerDeviceAction(target) : null;
    if (result?.ok && started === signOuts) {
      writeAnswer(options.account, "on");
      return { ok: true, id };
    }
    await forgetTarget();
    return { ok: false, problem: "failed", message: result && !result.ok ? result.error : undefined };
  } catch {
    // Puede que el servidor lo registrara y se perdiera la respuesta: sin dirección en el dispositivo no llega nada.
    await forgetTarget().catch(() => undefined);
    return { ok: false, problem: "failed" };
  }
}

export async function disablePush(id: string, account: string): Promise<{ ok: true } | { ok: false; message: string }> {
  const result = await removeDeviceAction(id);
  if (!result.ok) return { ok: false, message: result.error };
  writeAnswer(account, "off");
  // El servidor ya no enviará nada; si falla la limpieza del navegador, no cambia el resultado.
  await forgetTarget().catch(() => undefined);
  return { ok: true };
}

// ── Activados de serie ──────────────────────────────────────────────────────

/** ¿Ya se sabe qué quiere esta cuenta en este dispositivo? */
export const pushSettled = (account: string): boolean => readRecord() !== null || readAnswer(account) !== null;

/** «Ahora no»: no se vuelven a proponer en `PUSH_LATER_DAYS` días. */
export const postponePush = (account: string): void => writeAnswer(account, "later");

async function permissionState(support: "web" | "android"): Promise<"granted" | "denied" | "ask"> {
  const state = support === "web" ? Notification.permission : (await (await nativePlugin())?.checkPermissions())?.receive;
  return state === "granted" || state === "denied" ? state : "ask";
}

/**
 * Los avisos vienen activados de serie, pero el permiso solo lo puede dar cada persona, y con un toque.
 * Al abrir la app dice cómo pedírselo, o null si no hay que hacerlo: ya están, los apagó, dijo que ahora
 * no o están bloqueados. A quien los tenía y vuelve a entrar se le reactivan sin preguntar.
 */
export async function pushToOffer(channels: PushChannels, options: Omit<EnableOptions, "support" | "publicKey">): Promise<"web" | "android" | null> {
  if (readRecord()) return null;
  const answer = readAnswer(options.account);
  if (answer === "off" || answer === "later") return null;
  const support = await detectSupport(channels);
  if (support !== "web" && support !== "android") return null;
  const permission = await permissionState(support);
  // Al soltar este dispositivo para cerrar sesión, el servidor devuelve la pantalla al día y esto se vuelve a mirar.
  if (permission === "denied" || signOuts > 0) return null;
  if (answer === "on" && permission === "granted") {
    await enablePush({ ...options, support, publicKey: channels.web });
    return null;
  }
  return support;
}

// ── Mantenimiento ───────────────────────────────────────────────────────────

/**
 * Al abrir la app: si la dirección ha cambiado, si la persona usa otro idioma o si ha retirado el
 * permiso, se lo cuenta al servidor. Si ha entrado otra persona, este dispositivo deja de recibir los
 * avisos de la anterior; a la nueva se le proponen aparte (`pushToOffer`).
 */
export async function syncPush(account: string, lang: Lang): Promise<void> {
  const record = readRecord();
  // Sin anotación pero con dirección, alguien la dejó a medias: tampoco se sabe de quién es.
  if (!record && (isNativeShell() || !(await currentSubscription()))) return;
  const target = await currentTarget();
  if (record?.account !== account) {
    await Promise.allSettled([target && releaseDeviceAction(target), forgetTarget()]);
    return;
  }
  if (!target) {
    if ((await removeDeviceAction(record.id)).ok) writeRecord(null);
    return;
  }
  // Los activó antes de que se guardara la respuesta: que también se le reactiven al volver a entrar.
  if (!readAnswer(account)) writeAnswer(account, "on");
  const id = await targetId(target);
  if (id === record.id && lang === record.lang) return;
  const result = await registerDeviceAction(target);
  if (!result.ok) return;
  if (id !== record.id) await removeDeviceAction(record.id);
  writeRecord({ id, account, lang });
}

/** Antes de cerrar sesión: aquí ya no deben salir avisos de esta cuenta. Nunca impide salir ni lo retrasa mucho. */
export async function releasePush(): Promise<void> {
  signOuts++;
  const release = async () => {
    const id = readRecord()?.id ?? (await localDeviceId());
    if (id) await Promise.allSettled([removeDeviceAction(id), forgetTarget()]);
  };
  await withTimeout(release(), 4000).catch(() => undefined);
}

/** Al cerrar las demás sesiones: esos dispositivos tampoco siguen recibiendo avisos. `false` si no se ha podido. */
export async function releaseOtherDevices(): Promise<boolean> {
  const id = await currentDeviceId().catch(() => null);
  for (let attempt = 0; attempt < 2; attempt++) {
    if (await removeOtherDevicesAction(id).then((result) => result.ok, () => false)) return true;
  }
  return false;
}

/** App de Android: qué hacer al tocar un aviso. Si el toque abrió la app, llega en cuanto se escucha. */
export async function onNotificationTap(open: (url: string) => void): Promise<() => void> {
  const plugin = await nativePlugin();
  if (!plugin) return () => undefined;
  const handle = await plugin.addListener("pushNotificationActionPerformed", ({ notification }) => {
    const { url } = (notification.data ?? {}) as { url?: unknown };
    if (typeof url === "string") open(url);
  });
  return () => void handle.remove();
}
