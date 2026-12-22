"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useI18n } from "@/components/i18n/provider";
import { PLAY_STORE_URL } from "../catalog";
import { onNotificationTap, syncPush } from "../push-client";

/** Mantiene al día los avisos de este dispositivo y, en la app de Android, abre la pantalla del aviso que se toca. */
export function PushSync({ account }: { account: string }) {
  const { lang } = useI18n();
  const router = useRouter();

  useEffect(() => {
    // Sin conexión no pasa nada: se vuelve a mirar la próxima vez que se abra.
    syncPush(account, lang).catch(() => undefined);
  }, [account, lang]);

  useEffect(() => {
    let stop: (() => void) | null = null;
    let active = true;
    void onNotificationTap((url) => {
      if (url === PLAY_STORE_URL) window.location.assign(url);
      else if (/^\/app(\/|\?|$)/.test(url)) router.push(url);
    })
      .then((remove) => {
        if (active) stop = remove;
        else remove();
      })
      .catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, [router]);

  return null;
}
