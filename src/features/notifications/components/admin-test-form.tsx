"use client";

import { useState, useTransition } from "react";
import { useI18n } from "@/components/i18n/provider";
import { Button, Card, Field, Input, Select, Textarea, toast } from "@/components/ui";
import { formatTimeAgo } from "@/lib/dates";
import { sendAdminTestAction } from "../actions";
import { NEWS_BODY_MAX, NEWS_TITLE_MAX } from "../catalog";

export interface AdminDevice {
  id: string;
  label: string;
  createdAt: number;
}

const ALL = "";

/** Aviso de prueba con el texto que se quiera, a uno o a todos los dispositivos de quien administra. */
export function AdminTestForm({ devices }: { devices: AdminDevice[] }) {
  const { t, locale } = useI18n();
  const [deviceId, setDeviceId] = useState(ALL);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  if (devices.length === 0) {
    return (
      <Card>
        <p className="text-sm leading-relaxed text-fg-muted">
          {t("Para probar, activa antes los avisos en algún dispositivo tuyo, en Ajustes.", "To run a test, first turn on notifications on one of your devices, in Settings.")}
        </p>
      </Card>
    );
  }

  function send() {
    startTransition(async () => {
      const result = await sendAdminTestAction({ deviceId: deviceId === ALL ? null : deviceId, title, body });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        return;
      }
      setErrors({});
      const { sent, total } = result.data;
      if (sent === total) toast.success(sent === 1 ? t("Aviso enviado", "Notification sent") : t(`Aviso enviado a ${sent} dispositivos`, `Notification sent to ${sent} devices`));
      else {
        toast.error(t(`Enviado a ${sent} de ${total} dispositivos`, `Sent to ${sent} of ${total} devices`), {
          description: t("Vuelve a activar los avisos en el que falte, o mira los registros de Vercel.", "Turn notifications on again on the missing one, or check the Vercel logs."),
        });
      }
    });
  }

  return (
    <Card>
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <Field label={t("Dispositivo", "Device")}>
          <Select value={deviceId} onChange={(e) => setDeviceId(e.target.value)}>
            <option value={ALL}>{t(`Todos los míos (${devices.length})`, `All of mine (${devices.length})`)}</option>
            {devices.map((device) => (
              <option key={device.id} value={device.id}>
                {`${device.label} · ${t("activado", "turned on")} ${formatTimeAgo(device.createdAt, undefined, locale)}`}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("Título (opcional)", "Title (optional)")} error={errors.title}>
          <Input maxLength={NEWS_TITLE_MAX} autoComplete="off" placeholder="Velora" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t("Texto", "Text")} error={errors.body} hint={`${body.length}/${NEWS_BODY_MAX}`}>
          <Textarea maxLength={NEWS_BODY_MAX} value={body} onChange={(e) => setBody(e.target.value)} />
        </Field>
        <Button type="submit" loading={pending} className="sm:self-start">
          {t("Enviar prueba", "Send test")}
        </Button>
      </form>
    </Card>
  );
}
