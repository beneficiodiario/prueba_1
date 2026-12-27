"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Smartphone, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { ConfirmDialog, IconButton, IconTile, ListGroup, ListRow, PageHeader, SegmentedControl, toast } from "@/components/ui";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import type { CapturePlatform } from "@/lib/db/schema";
import { routes } from "@/lib/site";
import { removeCaptureDeviceAction } from "../actions";
import { forgetPhone } from "../phone-client";
import type { CaptureDeviceDTO } from "../types";
import { AndroidPanel } from "./android-panel";
import { Inbox, type InboxProps } from "./inbox";
import { IphonePanel } from "./iphone-panel";
import { usePhone, type Phone } from "./use-phone";

export interface CapturesViewProps extends InboxProps {
  devices: CaptureDeviceDTO[];
  /** Huella de la cuenta: con ella el móvil nota que ha entrado otra persona. */
  account: string;
  appUrl: string;
}

export function CapturesView({ devices, account, appUrl, ...inbox }: CapturesViewProps) {
  const { t } = useI18n();
  const phone = usePhone();
  const [chosen, setChosen] = useState<CapturePlatform | null>(null);
  const platform = chosen ?? (phone.kind === "iphone" ? "iphone" : "android");
  /** En la app de Android no hay nada que elegir: es este móvil. */
  const inApp = phone.kind === "app" || phone.kind === "update-app";
  const started = devices.length > 0 || inbox.payments.length > 0;

  return (
    <>
      <PageHeader
        title={t("Pagos con el móvil", "Phone payments")}
        subtitle={t("Paga con Google Wallet o Apple Pay y confirma aquí el gasto.", "Pay with Google Wallet or Apple Pay and confirm the expense here.")}
        back={{ href: routes.transactions, label: t("Movimientos", "Transactions") }}
      />
      <div className="flex flex-col gap-8 pb-4 lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        {started && (
          <section aria-labelledby="pagos-bandeja" className="flex min-w-0 flex-col gap-3">
            <h2 id="pagos-bandeja" className="px-1 font-display text-xl font-bold tracking-tight">
              {t("Por confirmar", "To confirm")}
            </h2>
            <Inbox {...inbox} />
          </section>
        )}
        <div className="flex min-w-0 flex-col gap-8">
          {devices.length > 0 && <Devices devices={devices} phone={phone} />}
          <section aria-labelledby="pagos-conectar" className="flex flex-col gap-4">
            <h2 id="pagos-conectar" className="px-1 font-display text-xl font-bold tracking-tight">
              {inApp ? t("Este móvil", "This phone") : devices.length > 0 ? t("Conectar otro móvil", "Connect another phone") : t("Conecta tu móvil", "Connect your phone")}
            </h2>
            {!inApp && (
              <SegmentedControl<CapturePlatform>
                ariaLabel={t("Tipo de móvil", "Type of phone")}
                fullWidth
                value={platform}
                onChange={setChosen}
                options={[
                  { value: "android", label: "Android" },
                  { value: "iphone", label: "iPhone" },
                ]}
              />
            )}
            {platform === "iphone" ? <IphonePanel appUrl={appUrl} onIphone={phone.kind === "iphone"} /> : <AndroidPanel phone={phone} devices={devices} account={account} />}
          </section>
        </div>
      </div>
    </>
  );
}

function Devices({ devices, phone }: { devices: CaptureDeviceDTO[]; phone: Phone }) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [removing, setRemoving] = useState<{ open: boolean; device: CaptureDeviceDTO | null }>({ open: false, device: null });
  const [busy, setBusy] = useState(false);
  const day = (ms: number) => formatDate(dateInTimeZone(new Date(ms)), "medium", locale);
  const thisPhone = phone.status?.deviceId ?? null;

  async function remove() {
    const device = removing.device;
    if (!device) return;
    setBusy(true);
    const result = await removeCaptureDeviceAction(device.id).catch(() => null);
    if (result?.ok && device.id === thisPhone) {
      await forgetPhone().catch(() => undefined);
      await phone.refresh().catch(() => undefined);
    }
    setBusy(false);
    if (!result?.ok) {
      toast.error(result?.error ?? t("No hemos podido quitarlo. Comprueba tu conexión.", "We couldn't remove it. Check your connection."));
      return;
    }
    setRemoving((s) => ({ ...s, open: false }));
    toast.success(t("Móvil retirado", "Phone removed"));
    router.refresh();
  }

  return (
    <section aria-labelledby="pagos-moviles" className="flex flex-col gap-3">
      <h2 id="pagos-moviles" className="px-1 font-display text-xl font-bold tracking-tight">
        {t("Móviles conectados", "Connected phones")}
      </h2>
      <ListGroup>
        {devices.map((device) => (
          <ListRow
            key={device.id}
            leading={<IconTile icon={<Smartphone />} size="sm" />}
            title={device.id === thisPhone ? `${device.name} (${t("este móvil", "this phone")})` : device.name}
            subtitle={
              device.lastUsedAt === null
                ? t(`Conectado el ${day(device.createdAt)}, sin pagos todavía`, `Connected on ${day(device.createdAt)}, no payments yet`)
                : t(`Último pago recibido el ${day(device.lastUsedAt)}`, `Last payment received on ${day(device.lastUsedAt)}`)
            }
            trailing={
              <IconButton aria-label={t(`Quitar ${device.name}`, `Remove ${device.name}`)} onClick={() => setRemoving({ open: true, device })}>
                <Trash2 aria-hidden />
              </IconButton>
            }
          />
        ))}
      </ListGroup>
      <ConfirmDialog
        open={removing.open}
        onClose={() => setRemoving((s) => ({ ...s, open: false }))}
        onConfirm={() => void remove()}
        loading={busy}
        title={t(`¿Quitar ${removing.device?.name ?? ""}?`, `Remove ${removing.device?.name ?? ""}?`)}
        description={
          removing.device?.platform === "iphone"
            ? t("Su código dejará de valer. Borra también la automatización y el atajo en la app Atajos. Lo que ya está en la bandeja se queda.", "Its code will stop working. Also delete the automation and the shortcut in the Shortcuts app. What's already in the inbox stays.")
            : t("Dejará de mandar pagos. Lo que ya está en la bandeja se queda.", "It will stop sending payments. What's already in the inbox stays.")
        }
        confirmLabel={t("Quitar", "Remove")}
      />
    </section>
  );
}
