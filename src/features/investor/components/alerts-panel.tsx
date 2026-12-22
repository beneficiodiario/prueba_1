"use client";

import { useState, useTransition } from "react";
import { BellPlus, BellRing, RotateCcw, Trash2 } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, SegmentedControl, Select, Sheet, toast } from "@/components/ui";
import { AssetLogo } from "@/features/investments/components/bits";
import type { AlertDirection } from "@/lib/db/schema";
import { dateInTimeZone, formatDate } from "@/lib/dates";
import { formatPrice } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { createAlertAction, deleteAlertAction, rearmAlertAction } from "../actions";
import { MAX_ALERTS, parsePrice } from "../alerts";
import type { AlertsView } from "../server";
import { Notes } from "./bits";

type AlertItem = AlertsView["alerts"][number];

export function AlertsPanel({ view }: { view: AlertsView }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const canAdd = view.assets.length > 0 && view.alerts.length < MAX_ALERTS;
  const add = (
    <Button onClick={() => setOpen(true)} leftIcon={<BellPlus />}>
      {t("Nueva alerta", "New alert")}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      {view.alerts.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            icon={<BellRing />}
            title={view.assets.length > 0 ? t("Ninguna alerta puesta", "No alerts set") : t("Primero apunta una inversión", "Add an investment first")}
            description={
              view.assets.length > 0
                ? t("Elige una de tus inversiones y un precio. Te avisamos cuando lo alcance.", "Pick one of your investments and a price. We’ll let you know when it gets there.")
                : t("Las alertas se ponen sobre lo que ya tienes en Inversiones y cotiza.", "Alerts are set on what you already have in Investments and has a market price.")
            }
            action={view.assets.length > 0 ? add : undefined}
          />
        </Card>
      ) : (
        <>
          <ul className="divide-y divide-line/80 overflow-hidden rounded-card border border-line bg-surface shadow-e1">
            {view.alerts.map((alert) => (
              <AlertRow key={alert.id} alert={alert} />
            ))}
          </ul>
          {canAdd && <div>{add}</div>}
        </>
      )}
      <Notes>
        <p>
          {t(
            "Miramos los precios cada mañana y cada vez que abres esta pantalla, no al segundo: si toca tu precio y se da la vuelta el mismo día, puede que no lo veamos.",
            "We check prices every morning and each time you open this screen, not second by second: if it touches your price and turns back the same day, we may miss it.",
          )}
        </p>
        <p>{t("Cada alerta avisa una vez y se apaga. El aviso llega al móvil si lo tienes activado en Ajustes.", "Each alert fires once and switches off. It reaches your phone if you have notifications on in Settings.")}</p>
      </Notes>
      {open && <AlertSheet assets={view.assets} onClose={() => setOpen(false)} />}
    </div>
  );
}

function AlertRow({ alert }: { alert: AlertItem }) {
  const { t, locale } = useI18n();
  const [pending, startTransition] = useTransition();
  const price = (value: number) => formatPrice(value, alert.currency, locale);
  const run = (action: () => Promise<ActionResult<void>>, done: string) =>
    startTransition(async () => {
      const result = await action();
      if (result.ok) toast.success(done);
      else toast.error(result.error);
    });
  const goal = alert.direction === "above" ? t(`Sube a ${price(alert.price)}`, `Rises to ${price(alert.price)}`) : t(`Baja a ${price(alert.price)}`, `Falls to ${price(alert.price)}`);
  const status =
    alert.triggeredAt !== null
      ? t(`Alcanzado el ${formatDate(dateInTimeZone(new Date(alert.triggeredAt)), "medium", locale)}`, `Reached on ${formatDate(dateInTimeZone(new Date(alert.triggeredAt)), "medium", locale)}`)
      : alert.currentPrice !== null
        ? t(`Ahora a ${price(alert.currentPrice)}`, `Now at ${price(alert.currentPrice)}`)
        : t("Sin precio ahora mismo", "No price right now");

  return (
    <li className="flex min-h-[72px] items-center gap-3 px-4 py-3" aria-busy={pending}>
      <AssetLogo logoUrl={alert.logoUrl} kind={alert.kind} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <span className="truncate text-[15px] font-medium text-fg">{alert.name}</span>
          {alert.triggeredAt !== null && (
            <Badge tone="success" size="sm">
              {t("Saltó", "Fired")}
            </Badge>
          )}
        </p>
        <p className="mt-0.5 text-sm text-fg-muted">
          {goal} · {status}
        </p>
      </div>
      {alert.triggeredAt !== null && (
        <IconButton aria-label={t(`Volver a activar la alerta de ${alert.name}`, `Turn the ${alert.name} alert back on`)} disabled={pending} onClick={() => run(() => rearmAlertAction(alert.id), t("Alerta activada", "Alert on"))}>
          <RotateCcw />
        </IconButton>
      )}
      <IconButton aria-label={t(`Borrar la alerta de ${alert.name}`, `Delete the ${alert.name} alert`)} disabled={pending} onClick={() => run(() => deleteAlertAction(alert.id), t("Alerta borrada", "Alert deleted"))}>
        <Trash2 />
      </IconButton>
    </li>
  );
}

function AlertSheet({ assets, onClose }: { assets: AlertsView["assets"]; onClose: () => void }) {
  const { t, lang, locale } = useI18n();
  const [assetId, setAssetId] = useState(assets[0].assetId);
  const [direction, setDirection] = useState<AlertDirection>("above");
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<{ price?: string; form?: string }>({});
  const [pending, startTransition] = useTransition();
  const asset = assets.find((a) => a.assetId === assetId) ?? assets[0];

  const submit = () => {
    const price = parsePrice(text, lang);
    if (price === null) return setErrors({ price: t("Escribe un precio mayor que cero.", "Enter a price above zero.") });
    setErrors({});
    startTransition(async () => {
      const result = await createAlertAction({ assetId: asset.assetId, direction, price });
      if (!result.ok) return setErrors(result.fieldErrors?.price ? { price: result.fieldErrors.price } : { form: result.error });
      toast.success(t("Alerta creada", "Alert created"));
      onClose();
    });
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("Nueva alerta", "New alert")}
      footer={
        <Button type="submit" form="alert-form" size="lg" fullWidth loading={pending}>
          {t("Crear alerta", "Create alert")}
        </Button>
      }
    >
      <form
        id="alert-form"
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Field label={t("Inversión", "Investment")}>
          <Select value={asset.assetId} onChange={(e) => setAssetId(e.target.value)}>
            {assets.map((a) => (
              <option key={a.assetId} value={a.assetId}>
                {a.symbol ? `${a.name} (${a.symbol})` : a.name}
              </option>
            ))}
          </Select>
        </Field>
        <SegmentedControl
          fullWidth
          ariaLabel={t("Avisar cuando", "Notify me when it")}
          options={[
            { value: "above", label: t("Suba a", "Rises to") },
            { value: "below", label: t("Baje a", "Falls to") },
          ]}
          value={direction}
          onChange={setDirection}
        />
        <Field
          label={t(`Precio en ${asset.currency}`, `Price in ${asset.currency}`)}
          hint={asset.price !== null ? t(`Ahora está a ${formatPrice(asset.price, asset.currency, locale)}`, `It’s now at ${formatPrice(asset.price, asset.currency, locale)}`) : undefined}
          error={errors.price}
        >
          <Input inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder={lang === "en" ? "0.00" : "0,00"} />
        </Field>
        {errors.form && (
          <p role="alert" className="text-sm text-danger-fg">
            {errors.form}
          </p>
        )}
      </form>
    </Sheet>
  );
}
