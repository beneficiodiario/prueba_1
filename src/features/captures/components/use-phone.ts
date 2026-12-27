"use client";

import { useCallback, useEffect, useState } from "react";
import { detectPhone, phonePlugin, type PhoneKind, type PhoneStatus } from "../phone-client";

export interface Phone {
  /** Null mientras se mira. */
  kind: PhoneKind | null;
  /** Solo en la app de Android con esta parte. Null también si el móvil no ha podido leerlo. */
  status: PhoneStatus | null;
  refresh: () => Promise<void>;
}

/** Desde dónde se abre la pantalla y, en la app de Android, cómo está la captura. Se vuelve a mirar al volver de los ajustes. */
export function usePhone(): Phone {
  const [phone, setPhone] = useState<Pick<Phone, "kind" | "status">>({ kind: null, status: null });

  const refresh = useCallback(async () => {
    const kind = await detectPhone();
    const status = kind === "app" ? await phonePlugin().then((plugin) => plugin?.status()).catch(() => null) : null;
    setPhone({ kind, status: status ?? null });
  }, []);

  useEffect(() => {
    const look = () => {
      if (document.visibilityState === "visible") void refresh().catch(() => setPhone((prev) => ({ ...prev, kind: prev.kind ?? "other" })));
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [refresh]);

  return { ...phone, refresh };
}
