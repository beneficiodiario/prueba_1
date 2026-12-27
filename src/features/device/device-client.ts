import { isNativeShell } from "@/components/pwa/hooks";
import { detectPlatform } from "@/components/pwa/platform";
import type { Lang } from "@/lib/i18n";
import { summaryTexts } from "./summary-text";
import type { DeviceState, DeviceSummary, SummaryTexts } from "./types";

/**
 * Bloqueo y widgets de la app móvil. La web se actualiza al instante y la app instalada no: aquí se mira siempre
 * antes si la parte nativa está.
 */

const PLUGIN = "VeloraDevice";

/** Segundos fuera de la app antes de volver a pedir la huella. Igual que en LockState.java. */
export const LOCK_DELAYS = [0, 60, 300] as const;
export type LockDelay = (typeof LOCK_DELAYS)[number];

/** Métodos de DevicePlugin.java (y del de iOS, cuando se añada: docs/movil.md). */
interface DevicePlugin {
  getState(): Promise<DeviceState>;
  setLanguage(options: { lang: Lang }): Promise<void>;
  setLock(options: { enabled: boolean }): Promise<void>;
  setLockDelay(options: { seconds: LockDelay }): Promise<void>;
  setWidgetAmounts(options: { account: string; show: boolean }): Promise<void>;
  saveSummary(options: { account: string } & Partial<SummaryTexts>): Promise<void>;
  clearSummary(): Promise<void>;
}

/**
 * - `ready`: la app instalada tiene la parte nativa.
 * - `update-app`: app de Android anterior al bloqueo y los widgets.
 * - `none`: navegador, PWA o app de iPhone sin la parte nativa. No se enseña nada.
 */
export type DeviceSupport = "ready" | "update-app" | "none";

let loading: Promise<DevicePlugin | null> | null = null;

async function loadPlugin(): Promise<DevicePlugin | null> {
  // El navegador ni siquiera descarga Capacitor.
  if (!isNativeShell()) return null;
  const { Capacitor, registerPlugin } = await import("@capacitor/core");
  if (!Capacitor.isPluginAvailable(PLUGIN)) return null;
  const plugin = registerPlugin<DevicePlugin>(PLUGIN);
  // No se devuelve tal cual: es un Proxy y `await` lo tomaría por una promesa.
  return {
    getState: () => plugin.getState(),
    setLanguage: (options) => plugin.setLanguage(options),
    setLock: (options) => plugin.setLock(options),
    setLockDelay: (options) => plugin.setLockDelay(options),
    setWidgetAmounts: (options) => plugin.setWidgetAmounts(options),
    saveSummary: (options) => plugin.saveSummary(options),
    clearSummary: () => plugin.clearSummary(),
  };
}

function devicePlugin(): Promise<DevicePlugin | null> {
  loading ??= loadPlugin().catch((error: unknown) => {
    // Sin conexión no se descargó el código: se vuelve a intentar la próxima vez.
    loading = null;
    throw error;
  });
  return loading;
}

export async function detectDevice(): Promise<DeviceSupport> {
  if (!isNativeShell()) return "none";
  if (await devicePlugin()) return "ready";
  return detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0).android ? "update-app" : "none";
}

export async function readDevice(): Promise<DeviceState | null> {
  const plugin = await devicePlugin();
  return plugin ? plugin.getState() : null;
}

// ── Bloqueo ─────────────────────────────────────────────────────────────────

/** `cancelled`: no confirmó quién es. `no-screen-lock`: el móvil no tiene PIN, patrón ni contraseña. */
export type LockProblem = "cancelled" | "no-screen-lock" | "failed";

export async function setAppLock(enabled: boolean): Promise<LockProblem | null> {
  try {
    const plugin = await devicePlugin();
    if (!plugin) return "failed";
    await plugin.setLock({ enabled });
    return null;
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    return code === "cancelled" || code === "no-screen-lock" ? code : "failed";
  }
}

export async function setLockDelay(seconds: LockDelay): Promise<void> {
  await (await devicePlugin())?.setLockDelay({ seconds });
}

// ── Widget de resumen ───────────────────────────────────────────────────────

/** Sube al vaciar el widget: un resumen que se pidió antes de cerrar sesión ya no se guarda. */
let epoch = 0;

/** Al cerrar sesión, darse de baja o entrar con otra cuenta. Nunca impide seguir. */
export async function releaseDevice(): Promise<void> {
  epoch += 1;
  try {
    await (await devicePlugin())?.clearSummary();
  } catch {
    // Sin la parte nativa no hay nada que vaciar.
  }
}

/**
 * Deja en el móvil lo que enseña el widget. Solo pide los importes al servidor si la persona ha elegido verlos y
 * hay un widget puesto; si no, no salen de la cuenta. Devuelve si el widget tiene los importes al día.
 */
export async function syncDevice(account: string, lang: Lang): Promise<boolean> {
  const plugin = await devicePlugin();
  if (!plugin) return false;
  const started = epoch;
  const { lang: savedLang, widget } = await plugin.getState();
  if (savedLang !== lang) await plugin.setLanguage({ lang });
  const sameAccount = widget.account === account;
  if (widget.account && !sameAccount) await plugin.clearSummary();
  if (!widget.installed) return false;
  if (!sameAccount) {
    if (epoch === started) await plugin.saveSummary({ account });
    return false;
  }
  if (!widget.showAmounts) return false;

  const response = await fetch("/api/device/summary", { headers: { Accept: "application/json" }, cache: "no-store" });
  if (response.status === 401) {
    // La sesión se cerró desde otro sitio.
    await releaseDevice();
    return false;
  }
  if (!response.ok) return false;
  const summary = (await response.json()) as DeviceSummary;
  if (epoch !== started) return false;
  await plugin.saveSummary({ account, ...summaryTexts(summary, lang) });
  return true;
}

/** Los importes van ocultos hasta que se elige verlos; al ocultarlos, el móvil los borra en el momento. */
export async function setWidgetAmounts(account: string, show: boolean): Promise<void> {
  await (await devicePlugin())?.setWidgetAmounts({ account, show });
}
