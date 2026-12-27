"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { Fingerprint, LayoutGrid } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { IconTile, ListGroup, SegmentedControl, Switch, buttonClasses, toast } from "@/components/ui";
import { PLAY_STORE_URL } from "@/features/notifications/catalog";
import { cn } from "@/lib/cn";
import {
  detectDevice,
  LOCK_DELAYS,
  readDevice,
  setAppLock,
  setLockDelay,
  setWidgetAmounts,
  syncDevice,
  type DeviceSupport,
  type LockDelay,
} from "../device-client";
import type { DeviceState } from "../types";

interface Device {
  support: DeviceSupport;
  state: DeviceState | null;
}

async function readAll(): Promise<Device> {
  const [support, state] = await Promise.all([detectDevice(), readDevice()]);
  return { support, state };
}

/** Ajustes que se guardan en este móvil y no en la cuenta. Fuera de la app móvil no se enseña. */
export function DeviceSection({ account }: { account: string }) {
  const { t, lang } = useI18n();
  const lockId = useId();
  const widgetId = useId();
  const [{ support, state }, setDevice] = useState<Device>({ support: "none", state: null });
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(
    () =>
      readAll().then(setDevice, () => {
        // Sin conexión no se ha podido cargar: se vuelve a mirar al volver a la pantalla.
      }),
    [],
  );

  useEffect(() => {
    void refresh();
    // Se sale de la app para poner un PIN o un widget: al volver, la pantalla ya lo sabe.
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [refresh]);

  if (support === "none" || (support === "ready" && !state)) return null;

  async function toggleLock(enabled: boolean) {
    setBusy(true);
    const problem = await setAppLock(enabled);
    await refresh();
    setBusy(false);
    if (problem === "failed") {
      toast.error(t("No se ha podido comprobar que eres tú. Inténtalo de nuevo.", "We couldn’t confirm it’s you. Please try again."));
    } else if (!problem) {
      toast.success(enabled ? t("Bloqueo activado en este móvil", "Lock turned on for this phone") : t("Bloqueo desactivado en este móvil", "Lock turned off for this phone"));
    }
  }

  async function changeDelay(seconds: LockDelay) {
    try {
      await setLockDelay(seconds);
    } catch {
      toast.error(t("No se ha podido cambiar. Inténtalo de nuevo.", "It couldn’t be changed. Please try again."));
    }
    await refresh();
  }

  async function toggleAmounts(show: boolean) {
    setBusy(true);
    try {
      await setWidgetAmounts(account, show);
      const updated = show && (await syncDevice(account, lang).catch(() => false));
      if (!show) toast.success(t("Importes ocultos en el widget", "Amounts hidden in the widget"));
      else if (updated) toast.success(t("Los importes ya se ven en el widget", "Amounts now show in the widget"));
      else toast.info(t("Los importes saldrán en el widget cuando vuelvas a abrir Velora con conexión", "Amounts will show in the widget next time you open Velora online"));
    } catch {
      toast.error(t("No se ha podido cambiar. Inténtalo de nuevo.", "It couldn’t be changed. Please try again."));
    }
    await refresh();
    setBusy(false);
  }

  const lock = state?.lock;
  const widget = state?.widget;
  const delayLabels: Record<LockDelay, string> = {
    0: t("Al momento", "Right away"),
    60: t("1 minuto", "1 minute"),
    300: t("5 minutos", "5 minutes"),
  };

  return (
    <section aria-labelledby="ajustes-movil" className="flex flex-col gap-3">
      <h2 id="ajustes-movil" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Bloqueo y widgets", "Lock and widgets")}
      </h2>
      <ListGroup>
        {!lock || !widget ? (
          <div className="flex items-start gap-3 px-4 py-4">
            <IconTile icon={Fingerprint} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-medium text-fg">{t("Actualiza la app de Velora", "Update the Velora app")}</p>
              <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                {t(
                  "Con la última versión puedes pedir la huella o la cara al abrirla y poner widgets en la pantalla de inicio.",
                  "With the latest version you can ask for your fingerprint or face when you open it, and add widgets to your home screen.",
                )}
              </p>
              <a href={PLAY_STORE_URL} className={cn(buttonClasses({ variant: "secondary", size: "sm" }), "mt-3")}>
                {t("Abrir Google Play", "Open Google Play")}
              </a>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-start gap-3 px-4 py-4">
              <IconTile icon={Fingerprint} size="sm" />
              <div className="min-w-0 flex-1">
                <p id={lockId} className="text-[15px] font-medium text-fg">
                  {t("Pedir huella o cara al abrir", "Ask for fingerprint or face to open")}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                  {lock.hasScreenLock
                    ? t(
                        "También vale el código con el que desbloqueas el móvil. Tapa lo que se ve en la pantalla; no cifra tus datos.",
                        "The code you unlock your phone with works too. It covers what’s on the screen; it doesn’t encrypt your data.",
                      )
                    : lock.enabled
                      ? t(
                          "En pausa: el móvil ya no tiene bloqueo de pantalla. Vuelve a ponerle un PIN, un patrón o una contraseña en sus ajustes y Velora lo pedirá otra vez.",
                          "Paused: your phone no longer has a screen lock. Set a PIN, pattern or password again in its settings and Velora will ask for it again.",
                        )
                      : t(
                          "Antes ponle un PIN, un patrón o una contraseña al móvil, en sus ajustes. Luego vuelve aquí para activarlo.",
                          "First set a PIN, pattern or password on your phone, in its settings. Then come back here to turn it on.",
                        )}
                </p>
              </div>
              <Switch
                checked={lock.enabled}
                onCheckedChange={(next) => void toggleLock(next)}
                disabled={busy || !lock.hasScreenLock}
                aria-labelledby={lockId}
                className="mt-0.5"
              />
            </div>
            {lock.enabled && lock.hasScreenLock && (
              <div className="flex flex-col gap-2.5 px-4 py-4">
                <p className="text-[15px] font-medium text-fg">
                  {t("Volver a pedirla al salir de Velora", "Ask again after leaving Velora")}
                </p>
                <SegmentedControl
                  fullWidth
                  ariaLabel={t("Volver a pedirla al salir de Velora", "Ask again after leaving Velora")}
                  options={LOCK_DELAYS.map((seconds) => ({ value: String(seconds), label: delayLabels[seconds] }))}
                  value={String(lock.delaySeconds)}
                  onChange={(value) => void changeDelay(Number(value) as LockDelay)}
                />
                <p className="text-sm leading-relaxed text-fg-muted">
                  {t("Con «Al momento» también la pide al volver de la cámara.", "“Right away” also asks when you come back from the camera.")}
                </p>
              </div>
            )}
            <div className="flex items-start gap-3 px-4 py-4">
              <IconTile icon={LayoutGrid} size="sm" />
              <div className="min-w-0 flex-1">
                <p id={widgetId} className="text-[15px] font-medium text-fg">
                  {t("Ver importes en el widget", "Show amounts in the widget")}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-fg-muted">
                  {widget.installed
                    ? t(
                        "Lo que has gastado este mes y el dinero que tienes se verán en tu pantalla de inicio, sin desbloquear Velora.",
                        "What you’ve spent this month and the money you have will show on your home screen, without unlocking Velora.",
                      )
                    : t(
                        "Primero añade el widget «Resumen del mes»: mantén pulsada la pantalla de inicio, toca Widgets y busca Velora. Hay otro para apuntar gastos e ingresos o escanear un ticket.",
                        "First add the “Month summary” widget: touch and hold your home screen, tap Widgets and look for Velora. There’s another one to add expenses and income or scan a receipt.",
                      )}
                </p>
              </div>
              <Switch
                checked={widget.showAmounts && widget.account === account}
                onCheckedChange={(next) => void toggleAmounts(next)}
                disabled={busy || !widget.installed}
                aria-labelledby={widgetId}
                className="mt-0.5"
              />
            </div>
          </>
        )}
      </ListGroup>
    </section>
  );
}
