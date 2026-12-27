"use client";

import { useEffect } from "react";
import { useI18n } from "@/components/i18n/provider";
import { isNativeShell } from "@/components/pwa/hooks";
import { syncDevice } from "../device-client";

/** Abrir y cerrar la app seguido no pide el resumen cada vez. */
const MIN_GAP_MS = 5_000;

/** Pone al día el widget al abrir la app y al salir de ella, que es cuando se va a mirar. Solo en la app móvil. */
export function DeviceSync({ account }: { account: string }) {
  const { lang } = useI18n();

  useEffect(() => {
    if (!isNativeShell()) return;
    let last = 0;
    const sync = () => {
      if (Date.now() - last < MIN_GAP_MS) return;
      last = Date.now();
      // Sin conexión el widget se queda con lo último, que lleva su fecha.
      void syncDevice(account, lang).catch(() => undefined);
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [account, lang]);

  return null;
}
