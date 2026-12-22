"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/i18n/provider";
import { toast } from "@/components/ui/toast";
import { InstallPrompt } from "./install-prompt";
import { shouldRegisterServiceWorker } from "./platform";

const SW_URL = "/sw.js";
const CACHE_PREFIX = "controldiario-";
/** Cada cuánto se comprueba si hay versión nueva al volver a la app. */
const UPDATE_CHECK_MS = 60 * 60 * 1000;
/** El aviso de actualización se queda visible un buen rato (máx. de setTimeout ≈ 24 días). */
const UPDATE_TOAST_MS = 10 * 60 * 1000;

/** En desarrollo: elimina cualquier service worker y sus cachés para que nada antiguo confunda. */
async function unregisterAll() {
  if (!("serviceWorker" in navigator)) return;
  const regs = await navigator.serviceWorker.getRegistrations();
  await Promise.all(regs.map((r) => r.unregister()));
  if ("caches" in window) {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX)).map((n) => caches.delete(n)));
  }
}

function useServiceWorker() {
  const { t } = useI18n();
  useEffect(() => {
    const enabled = shouldRegisterServiceWorker({
      nodeEnv: process.env.NODE_ENV,
      enableFlag: process.env.NEXT_PUBLIC_ENABLE_SW,
      supported: "serviceWorker" in navigator,
      secureContext: window.isSecureContext,
    });
    if (!enabled) {
      unregisterAll().catch(() => {});
      return;
    }

    let cancelled = false;
    let refreshing = false;
    let userAskedUpdate = false;
    let lastCheck = Date.now();
    let registration: ServiceWorkerRegistration | null = null;

    const promptUpdate = (worker: ServiceWorker) => {
      toast.info(t("Hay una versión nueva", "A new version is available"), {
        description: t("Actualiza para tener las últimas mejoras.", "Update to get the latest improvements."),
        duration: UPDATE_TOAST_MS,
        action: {
          label: t("Actualizar", "Update"),
          onClick: () => {
            // Al activar los avisos ya entra la versión nueva: solo falta recargar.
            if (worker.state !== "installed") {
              window.location.reload();
              return;
            }
            userAskedUpdate = true;
            worker.postMessage({ type: "SKIP_WAITING" });
          },
        },
      });
    };

    // Solo se recarga si el usuario pidió actualizar (la primera instalación también cambia de controlador).
    const onControllerChange = () => {
      if (!userAskedUpdate || refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    const onVisible = () => {
      if (document.visibilityState !== "visible" || !registration) return;
      if (Date.now() - lastCheck < UPDATE_CHECK_MS) return;
      lastCheck = Date.now();
      registration.update().catch(() => {});
    };

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("visibilitychange", onVisible);

    navigator.serviceWorker
      .register(SW_URL, { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        if (cancelled) return;
        registration = reg;
        if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const worker = reg.installing;
          if (!worker) return;
          worker.addEventListener("statechange", () => {
            if (worker.state === "installed" && navigator.serviceWorker.controller) promptUpdate(worker);
          });
        });
      })
      .catch(() => {
        // Sin service worker la app funciona igual (p. ej. WKWebView o modo privado).
      });

    return () => {
      cancelled = true;
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [t]);
}

function useConnectionStatus() {
  const { t } = useI18n();
  useEffect(() => {
    let offlineToast: number | null = null;

    const onOffline = () => {
      if (offlineToast !== null) return;
      offlineToast = toast.error(t("Sin conexión", "You're offline"), {
        description: t("No podrás guardar cambios hasta que vuelva la red.", "You won't be able to save changes until you're back online."),
        duration: UPDATE_TOAST_MS,
      });
    };
    const onOnline = () => {
      if (offlineToast === null) return;
      toast.dismiss(offlineToast);
      offlineToast = null;
      toast.success(t("Conexión recuperada", "Back online"));
    };

    if (navigator.onLine === false) onOffline();
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, [t]);
}

/**
 * Capa de app instalable: registra el service worker (solo en producción o con
 * NEXT_PUBLIC_ENABLE_SW=1), avisa de versiones nuevas y del estado de la conexión,
 * y muestra la invitación a instalar. Móntalo una vez en el layout raíz.
 */
export function PwaProvider() {
  useServiceWorker();
  useConnectionStatus();
  return <InstallPrompt />;
}
