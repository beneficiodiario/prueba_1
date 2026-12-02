"use client";

import { useCallback, useSyncExternalStore } from "react";
import { detectPlatform, NATIVE_UA_MARKER, type PlatformInfo } from "./platform";

/** Evento `beforeinstallprompt` de Chromium (no está en lib.dom). */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
}

// ── Almacén global del evento de instalación ────────────────────────────────
// Se escucha al cargar el módulo para no perder el evento si llega antes de montar React.

interface InstallState {
  deferred: BeforeInstallPromptEvent | null;
  installed: boolean;
}

const SERVER_STATE: InstallState = { deferred: null, installed: false };
let state: InstallState = SERVER_STATE;
const listeners = new Set<() => void>();

function setState(next: Partial<InstallState>) {
  state = { ...state, ...next };
  for (const l of listeners) l();
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    // Evita el mini-banner por defecto: ControlDiario lo ofrece en el momento adecuado.
    e.preventDefault();
    setState({ deferred: e as BeforeInstallPromptEvent });
  });
  window.addEventListener("appinstalled", () => setState({ deferred: null, installed: true }));
}

function subscribeInstall(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

// ── Plataforma ──────────────────────────────────────────────────────────────

let platformCache: PlatformInfo | null = null;
const SERVER_PLATFORM: PlatformInfo = {
  ios: false,
  android: false,
  iosSafari: false,
  inAppBrowser: false,
  nativeShell: false,
  mobile: false,
};

function getPlatform(): PlatformInfo {
  platformCache ??= detectPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
  return platformCache;
}

const noopSubscribe = () => () => {};

/** Información de plataforma (en el servidor y antes de hidratar: todo `false`). */
export function usePlatform(): PlatformInfo {
  return useSyncExternalStore(noopSubscribe, getPlatform, () => SERVER_PLATFORM);
}

/** ¿Estamos dentro de la app nativa (Capacitor)? Seguro de llamar en el servidor (devuelve `false`). */
export function isNativeShell(): boolean {
  if (typeof window === "undefined") return false;
  const cap = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
  if (cap?.isNativePlatform?.()) return true;
  return navigator.userAgent.includes(NATIVE_UA_MARKER);
}

// ── Modo standalone (app instalada) ─────────────────────────────────────────

const STANDALONE_QUERY = "(display-mode: standalone)";

function readStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return iosStandalone || window.matchMedia(STANDALONE_QUERY).matches || isNativeShell();
}

function subscribeStandalone(cb: () => void) {
  const m = window.matchMedia(STANDALONE_QUERY);
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}

/** `true` si ControlDiario se está usando como app (PWA instalada o carcasa nativa). */
export function useStandalone(): boolean {
  return useSyncExternalStore(subscribeStandalone, readStandalone, () => false);
}

// ── Instalación ─────────────────────────────────────────────────────────────

export type InstallKind = "prompt" | "ios";
export type InstallOutcome = "accepted" | "dismissed" | "unavailable";

export interface InstallPromptApi {
  /**
   * Cómo se puede instalar aquí:
   * - `"prompt"`: Chromium (Android/escritorio) → `install()` abre el diálogo del sistema.
   * - `"ios"`: Safari de iOS → hay que mostrar los pasos (`<IosInstallSheet />`).
   * - `null`: ya instalada, app nativa o navegador sin soporte.
   */
  kind: InstallKind | null;
  /** Ya se usa como app (o se acaba de instalar). */
  installed: boolean;
  platform: PlatformInfo;
  install: () => Promise<InstallOutcome>;
}

/** Instalar la app desde cualquier pantalla (p. ej. Ajustes → "Instalar la app"). */
export function useInstallPrompt(): InstallPromptApi {
  const install = useSyncExternalStore(subscribeInstall, () => state, () => SERVER_STATE);
  const standalone = useStandalone();
  const platform = usePlatform();

  const installed = standalone || install.installed || platform.nativeShell;
  const kind: InstallKind | null = installed
    ? null
    : install.deferred
      ? "prompt"
      : platform.iosSafari
        ? "ios"
        : null;

  const run = useCallback(async (): Promise<InstallOutcome> => {
    const event = state.deferred;
    if (!event) return "unavailable";
    // El evento solo se puede usar una vez.
    setState({ deferred: null });
    try {
      await event.prompt();
      const choice = await event.userChoice;
      if (choice.outcome === "accepted") setState({ installed: true });
      return choice.outcome;
    } catch {
      return "unavailable";
    }
  }, []);

  return { kind, installed, platform, install: run };
}
