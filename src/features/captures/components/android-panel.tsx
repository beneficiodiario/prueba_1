"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Settings2, ShieldCheck, Smartphone } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, CardTitle, ErrorState, Sheet, Skeleton, buttonClasses, toast } from "@/components/ui";
import { PLAY_STORE_URL } from "@/features/notifications/catalog";
import { createCaptureDeviceAction, removeCaptureDeviceAction } from "../actions";
import { DEVICE_NAME_MAX } from "../limits";
import { androidModel, phonePlugin } from "../phone-client";
import type { CaptureDeviceDTO } from "../types";
import type { Phone } from "./use-phone";

/** Activar la lectura de los avisos de Google Wallet en este móvil. Solo se puede desde la app de Android. */
export function AndroidPanel({ phone, devices, account }: { phone: Phone; devices: CaptureDeviceDTO[]; account: string }) {
  const { t } = useI18n();
  const router = useRouter();
  const [explaining, setExplaining] = useState(false);
  const [busy, setBusy] = useState(false);
  const { kind, status } = phone;

  if (kind === null) return <Skeleton className="h-44 rounded-card" />;

  if (kind !== "app") {
    return (
      <Card as="section" className="flex flex-col items-start gap-4">
        <CardTitle>{kind === "update-app" ? t("Actualiza la app", "Update the app") : t("Se activa en la app de Android", "You turn it on in the Android app")}</CardTitle>
        <p className="text-[15px] text-fg-muted">
          {kind === "update-app"
            ? t(
                "La versión que tienes instalada aún no trae los pagos con el móvil. Si en Google Play no sale ninguna actualización, todavía no se ha publicado.",
                "The version you have installed doesn't include phone payments yet. If Google Play doesn't show an update, it hasn't been released.",
              )
            : t(
                "Un navegador no puede leer los avisos de Google Wallet. Instala Velora en tu móvil y abre allí esta pantalla. Si Google Play no la encuentra, todavía no está abierta a todo el mundo.",
                "A browser can't read Google Wallet notifications. Install Velora on your phone and open this screen there. If Google Play can't find it, it isn't open to everyone yet.",
              )}
        </p>
        <a href={PLAY_STORE_URL} target="_blank" rel="noreferrer" className={buttonClasses({ variant: "secondary" })}>
          <Download aria-hidden />
          {t("Abrir Google Play", "Open Google Play")}
        </a>
      </Card>
    );
  }

  if (status === null) {
    return (
      <Card as="section">
        <ErrorState description={t("No hemos podido ver cómo está este móvil.", "We couldn't check this phone.")} onRetry={() => void phone.refresh()} />
      </Card>
    );
  }

  const { access } = status;
  const connected = devices.some((d) => d.id === status.deviceId);

  async function openSettings() {
    try {
      await (await phonePlugin())?.openAccessSettings();
    } catch {
      toast.error(t("No hemos podido abrir los ajustes", "We couldn't open the settings"), {
        description: t("Búscalo en los ajustes de Android, en el acceso a las notificaciones.", "Look for notification access in the Android settings."),
      });
    }
  }

  async function activate() {
    setBusy(true);
    const plugin = await phonePlugin();
    const result = await createCaptureDeviceAction({
      name: (androidModel(navigator.userAgent) ?? "Android").slice(0, DEVICE_NAME_MAX),
      platform: "android",
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }).catch(() => null);
    if (!plugin || !result?.ok) {
      setBusy(false);
      toast.error(result?.ok === false ? result.error : t("No hemos podido activarlo. Comprueba tu conexión.", "We couldn't turn it on. Check your connection."));
      return;
    }
    const { device, token } = result.data;
    try {
      await plugin.enable({ token, deviceId: device.id, account });
    } catch {
      // El móvil no ha podido guardar el código: que no quede conectado uno que no va a mandar nada.
      await removeCaptureDeviceAction(device.id).catch(() => null);
      setBusy(false);
      toast.error(t("Tu móvil no ha podido guardar el código", "Your phone couldn't store the code"));
      return;
    }
    if (!access) await openSettings();
    await phone.refresh();
    setBusy(false);
    setExplaining(false);
    router.refresh();
  }

  return (
    <Card as="section" className="flex flex-col items-start gap-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <CardTitle>{t("Google Wallet en este móvil", "Google Wallet on this phone")}</CardTitle>
        {connected && (access ? <Badge tone="success">{t("Activado", "On")}</Badge> : <Badge tone="warning">{t("Falta el permiso", "Permission needed")}</Badge>)}
      </div>

      {!connected && (
        <>
          <p className="text-[15px] text-fg-muted">
            {t(
              "Al pagar con el móvil, Google Wallet te enseña un aviso con el comercio y el importe. Velora puede leerlo y dejarte el gasto listo para confirmar.",
              "When you pay with your phone, Google Wallet shows a notification with the merchant and amount. Velora can read it and leave the expense ready for you to confirm.",
            )}
          </p>
          <Button leftIcon={<Smartphone aria-hidden />} onClick={() => setExplaining(true)}>
            {t("Activar", "Turn on")}
          </Button>
        </>
      )}

      {connected && !access && (
        <>
          <p className="text-[15px] text-fg-muted">
            {t("Android todavía no deja a Velora leer notificaciones. Abre los ajustes y enciende Velora en la lista.", "Android isn't letting Velora read notifications yet. Open the settings and turn on Velora in the list.")}
          </p>
          <Button leftIcon={<Settings2 aria-hidden />} onClick={() => void openSettings()}>
            {t("Abrir ajustes", "Open settings")}
          </Button>
        </>
      )}

      {connected && access && (
        <div className="flex flex-col gap-2 text-[15px] text-fg-muted">
          <p>
            {t(
              "Lo que pagues con Google Wallet llegará a la bandeja en unos segundos. Las notificaciones de Google Wallet tienen que estar encendidas.",
              "What you pay with Google Wallet will reach your inbox in a few seconds. Google Wallet notifications must be on.",
            )}
          </p>
          {status.queued > 0 && (
            <p>
              {status.queued === 1
                ? t("1 pago espera a tener conexión para enviarse.", "1 payment is waiting for a connection.")
                : t(`${status.queued} pagos esperan a tener conexión para enviarse.`, `${status.queued} payments are waiting for a connection.`)}
            </p>
          )}
          {status.unread > 0 && (
            <p className="text-warning-fg">
              {status.unread === 1
                ? t("No hemos sabido leer 1 aviso de Google Wallet. Si era un pago, apúntalo a mano.", "We couldn't read 1 Google Wallet notification. If it was a payment, add it yourself.")
                : t(`No hemos sabido leer ${status.unread} avisos de Google Wallet. Si alguno era un pago, apúntalo a mano.`, `We couldn't read ${status.unread} Google Wallet notifications. If any was a payment, add it yourself.`)}
            </p>
          )}
        </div>
      )}

      {/* Explicación previa al permiso: qué se lee, qué sale del móvil y para qué. Google Play la exige justo antes de pedirlo. */}
      <Sheet
        open={explaining}
        onClose={busy ? () => undefined : () => setExplaining(false)}
        title={t("Velora leerá los avisos de Google Wallet", "Velora will read Google Wallet notifications")}
        footer={
          <div className="flex flex-col gap-2">
            <Button size="lg" fullWidth loading={busy} onClick={() => void activate()}>
              {t("Aceptar y dar el permiso", "Accept and give permission")}
            </Button>
            <Button variant="ghost" fullWidth disabled={busy} onClick={() => setExplaining(false)}>
              {t("Ahora no", "Not now")}
            </Button>
          </div>
        }
      >
        <dl className="flex flex-col gap-4 text-[15px] [&_dd]:mt-0.5 [&_dd]:text-fg-muted [&_dt]:font-semibold">
          <div>
            <dt>{t("Qué lee", "What it reads")}</dt>
            <dd>
              {t(
                "Los avisos de pago de Google Wallet, también con la app cerrada. El permiso de Android vale para todas las notificaciones, pero Velora no mira las de otras aplicaciones.",
                "Google Wallet payment notifications, even when the app is closed. The Android permission covers all notifications, but Velora doesn't look at those from other apps.",
              )}
            </dd>
          </div>
          <div>
            <dt>{t("Qué sale de tu móvil", "What leaves your phone")}</dt>
            <dd>
              {t(
                "El importe, la moneda, el comercio y la fecha de cada pago, y solo hacia tu cuenta de Velora. El texto del aviso no se guarda ni se envía.",
                "The amount, currency, merchant and date of each payment, and only to your Velora account. The notification text isn't stored or sent.",
              )}
            </dd>
          </div>
          <div>
            <dt>{t("Para qué", "What for")}</dt>
            <dd>{t("Para proponerte el gasto. No se apunta hasta que lo confirmas, y no se comparte con nadie ni se usa para publicidad.", "To suggest the expense. It isn't added until you confirm it, and it's never shared or used for advertising.")}</dd>
          </div>
          <div>
            <dt>{t("Cómo pararlo", "How to stop it")}</dt>
            <dd>{t("Quita este móvil en esta pantalla o retira el permiso en los ajustes de Android.", "Remove this phone on this screen or withdraw the permission in the Android settings.")}</dd>
          </div>
        </dl>
        <p className="mt-5 flex items-start gap-2 text-sm text-fg-muted">
          <ShieldCheck aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-fg" />
          {t("Ahora se abrirán los ajustes de Android: enciende Velora en la lista.", "Android settings will open now: turn on Velora in the list.")}
        </p>
      </Sheet>
    </Card>
  );
}
