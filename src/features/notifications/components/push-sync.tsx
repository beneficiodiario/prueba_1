"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/i18n/provider";
import { PLAY_STORE_URL, type PushChannels } from "../catalog";
import { onNotificationTap, pushToOffer, syncPush } from "../push-client";
import { PushOffer } from "./push-offer";

/** Mantiene al día los avisos de este dispositivo, propone activarlos y, en la app de Android, abre la pantalla del aviso que se toca. */
export function PushSync({ account, channels }: { account: string; channels: PushChannels }) {
  const { lang, t } = useI18n();
  const router = useRouter();
  const [offer, setOffer] = useState<"web" | "android" | null>(null);

  useEffect(() => {
    let active = true;
    // Sin conexión no pasa nada: se vuelve a mirar la próxima vez que se abra.
    void syncPush(account, lang)
      .then(() => pushToOffer(channels, { account, lang, channelName: t("Avisos", "Notifications") }))
      .then((support) => {
        // Sin quitarla cuando ya no hace falta: la hoja se cierra ella misma, con su animación.
        if (active && support) setOffer(support);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [account, channels, lang, t]);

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

  return offer && <PushOffer support={offer} channels={channels} account={account} />;
}
