"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { BellRing, Megaphone } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Button, IconTile, ListGroup, ListRow, Switch, toast } from "@/components/ui";
import type { Translate } from "@/lib/i18n";
import { NEWS_PATH, type PushChannels } from "../catalog";
import { removeOtherDevicesAction, sendTestAction } from "../actions";
import { currentDeviceId, detectSupport, disablePush, enablePush, type PushSupport } from "../push-client";
import { problemText } from "./problem-text";

export interface NotificationsSectionProps {
  channels: PushChannels;
  /** Ids de los dispositivos de la cuenta con avisos. */
  devices: string[];
  account: string;
  isAdmin: boolean;
}

function supportText(support: PushSupport | null, t: Translate): string {
  switch (support) {
    case "ios-install":
      return t(
        "En iPhone y iPad, Apple solo los permite con la app instalada: en Safari pulsa Compartir, «Añadir a pantalla de inicio», abre Velora desde ahí y vuelve a esta pantalla.",
        "On iPhone and iPad, Apple only allows them once the app is installed: in Safari tap Share, “Add to Home Screen”, open Velora from there and come back to this screen.",
      );
    case "update-app":
      return t("Actualiza la app de Velora para poder recibirlos.", "Update the Velora app to receive them.");
    case "none":
      return t("Este navegador no los admite.", "This browser doesn’t support them.");
    default:
      return t(
        "Cargos, cuentas compartidas, gastos divididos, presupuestos, resúmenes, recordatorios y novedades de Velora. Como se ven con la pantalla bloqueada, nunca llevan importes ni saldos.",
        "Payments, shared accounts, split bills, budgets, summaries, reminders and Velora news. As they show on your lock screen, they never include amounts or balances.",
      );
  }
}

export function NotificationsSection({ channels, devices, account, isAdmin }: NotificationsSectionProps) {
  const { t, lang } = useI18n();
  const titleId = useId();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let active = true;
    void Promise.all([detectSupport(channels), currentDeviceId()])
      .catch((): [PushSupport, null] => ["none", null])
      .then(([kind, id]) => {
        if (!active) return;
        setSupport(kind);
        setDeviceId(id);
      });
    return () => {
      active = false;
    };
    // `devices` cambia también cuando se activan fuera de aquí, al abrir la app.
  }, [channels, devices]);

  const usable = support === "web" || support === "android";
  const on = deviceId !== null && devices.includes(deviceId);
  const others = devices.filter((id) => id !== deviceId).length;

  async function toggleDevice(next: boolean) {
    if (!usable) return;
    setSwitching(true);
    setProblem(null);
    if (next) {
      const result = await enablePush({ support, publicKey: channels.web, account, lang, channelName: t("Avisos", "Notifications") });
      if (result.ok) {
        setDeviceId(result.id);
        toast.success(t("Avisos activados en este dispositivo", "Notifications turned on for this device"));
      } else setProblem(result.message ?? problemText(result.problem, support, t));
    } else if (deviceId) {
      const result = await disablePush(deviceId, account);
      if (result.ok) {
        setDeviceId(null);
        toast.success(t("Avisos desactivados en este dispositivo", "Notifications turned off for this device"));
      } else toast.error(result.message);
    }
    setSwitching(false);
  }

  function run(action: () => ReturnType<typeof sendTestAction>, done: string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(done);
      else toast.error(result.error);
    });
  }

  return (
    <section aria-labelledby="ajustes-avisos" className="flex flex-col gap-3">
      <h2 id="ajustes-avisos" className="px-1 text-sm font-semibold text-fg-muted">
        {t("Avisos", "Notifications")}
      </h2>
      <ListGroup>
        <div className="flex items-start gap-3 px-4 py-4">
          <IconTile icon={BellRing} size="sm" />
          <div className="min-w-0 flex-1">
            <p id={titleId} className="text-[15px] font-medium text-fg">
              {t("Avisos en este dispositivo", "Notifications on this device")}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-fg-muted">{supportText(support, t)}</p>
            <p role="status" className="text-sm leading-relaxed text-danger-fg [&:not(:empty)]:mt-2">
              {problem}
            </p>
          </div>
          {(support === null || usable) && (
            <Switch checked={on} onCheckedChange={(next) => void toggleDevice(next)} disabled={!usable || switching} aria-labelledby={titleId} className="mt-0.5" />
          )}
        </div>
        {isAdmin && (
          <ListRow
            leading={<IconTile icon={Megaphone} size="sm" />}
            title={t("Panel de administrador", "Admin panel")}
            subtitle={t("Solo lo ven los administradores", "Only administrators see this")}
            href={NEWS_PATH}
            chevron
          />
        )}
      </ListGroup>
      {(on || others > 0) && (
        <div className="flex flex-wrap gap-2">
          {on && (
            <Button variant="secondary" disabled={pending} onClick={() => run(() => sendTestAction(deviceId), t("Aviso de prueba enviado", "Test notification sent"))}>
              {t("Enviar un aviso de prueba", "Send a test notification")}
            </Button>
          )}
          {others > 0 && (
            <Button
              variant="secondary"
              disabled={pending}
              onClick={() => run(() => removeOtherDevicesAction(on ? deviceId : null), t("Tus otros dispositivos ya no recibirán avisos", "Your other devices will no longer get notifications"))}
            >
              {t("Quitarlos de mis otros dispositivos", "Turn them off on my other devices")} ({others})
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
