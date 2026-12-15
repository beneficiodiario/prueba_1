"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Lock, Megaphone, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, Field, Input, Sheet, Textarea, toast } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { removeSlotAction, startSlotPurchaseAction } from "../actions";
import type { SlotView } from "../server";

/** Hueco de pago: el link de un usuario, lo que cuesta quitarlo y la protección. */
export function SlotCard({ slot, isAdmin = false }: { slot: SlotView; isAdmin?: boolean }) {
  const { t, locale } = useI18n();
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Europe/Madrid" });
  const takePrice = formatMoney(slot.takePriceCents, "EUR", { locale });
  const protectionPrice = formatMoney(slot.protectionCents, "EUR", { locale });
  const router = useRouter();
  const [sheet, setSheet] = useState<{ open: boolean; key: number }>({ open: false, key: 0 });
  const [buying, startTransition] = useTransition();
  const protectedByOther = slot.protectedUntil !== null && !slot.holder?.mine;
  const off = slot.paymentMode === "off";

  function protect() {
    startTransition(async () => {
      const result = await startSlotPurchaseAction({ kind: "protect", expectedCents: slot.protectionCents });
      if (!result.ok) {
        toast.error(result.error);
        router.refresh();
        return;
      }
      if (result.data.checkoutUrl) window.location.assign(result.data.checkoutUrl);
      else {
        toast.success(t("Tu link está protegido", "Your link is protected"), { description: t("Modo de prueba: no se ha cobrado nada.", "Test mode: you haven’t been charged.") });
        router.refresh();
      }
    });
  }

  async function remove() {
    const result = await removeSlotAction();
    if (!result.ok) toast.error(result.error);
    else router.refresh();
  }

  return (
    <Card radius="blob" padding="none" className="overflow-hidden">
      <div className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-display text-xl font-bold text-fg">
              <Megaphone aria-hidden className="size-5 text-brand-fg" />
              {t("Añade tu link", "Add your link")}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">
              {t(
                `Pon aquí tu enlace por ${takePrice}. Cualquiera puede quitarlo pagando 1 € más que el anterior. Hasta el 31 de diciembre, cuando se reinicia.`,
                `Put your link here for ${takePrice}. Anyone can replace it by paying €1 more than the last person. It runs until 31 December, when it resets.`,
              )}
            </p>
          </div>
          <Badge tone="neutral" size="sm" className="shrink-0">
            {t("Publicidad", "Ad")}
          </Badge>
        </div>

        {slot.holder ? (
          <a
            href={slot.holder.url}
            target="_blank"
            rel="sponsored ugc nofollow noopener noreferrer"
            className="group flex items-start gap-3 rounded-card border border-line bg-surface-sunken p-4 transition-colors hover:border-brand-500/40"
          >
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-brand-500/12 font-display text-lg font-bold text-brand-fg">
              {slot.holder.title.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-semibold text-fg group-hover:text-brand-fg">
                <span className="truncate">{slot.holder.title}</span>
                <ExternalLink aria-hidden className="size-4 shrink-0 opacity-60" />
              </span>
              {slot.holder.description && <span className="mt-0.5 block text-sm text-fg-muted">{slot.holder.description}</span>}
              <span className="mt-1 block truncate font-mono text-xs text-fg-subtle">{new URL(slot.holder.url).hostname}</span>
            </span>
          </a>
        ) : (
          <div className="rounded-card border border-dashed border-line-strong p-5 text-center text-sm text-fg-muted">
            {t(`El hueco está libre. Sé el primero por solo ${takePrice}.`, `This spot is free. Be the first for just ${takePrice}.`)}
          </div>
        )}

        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-field bg-surface-sunken px-3 py-2">
            <dt className="text-fg-subtle">{t("Precio para quitarlo", "Price to replace it")}</dt>
            <dd className="money text-base font-bold text-fg">{takePrice}</dd>
          </div>
          <div className="rounded-field bg-surface-sunken px-3 py-2">
            <dt className="text-fg-subtle">{t("Protección", "Protection")}</dt>
            <dd className="font-semibold text-fg">{slot.protectedUntil ? `${t("Hasta el", "Until")} ${dateFmt.format(slot.protectedUntil)}` : t("Sin proteger", "Not protected")}</dd>
          </div>
          <div className="col-span-2 rounded-field bg-surface-sunken px-3 py-2 sm:col-span-1">
            <dt className="text-fg-subtle">{t("Se reinicia", "Resets")}</dt>
            <dd className="font-semibold text-fg">{t("El", "On")} {dateFmt.format(slot.seasonEndsAt)}</dd>
          </div>
        </dl>

        <div className="flex flex-wrap gap-2">
          <Button
            leftIcon={protectedByOther ? <Lock /> : <Megaphone />}
            disabled={protectedByOther || off}
            onClick={() => setSheet((s) => ({ open: true, key: s.key + 1 }))}
          >
            {slot.holder?.mine
              ? t("Cambiar mi link", "Change my link")
              : slot.holder
                ? t(`Quitarlo por ${takePrice}`, `Replace it for ${takePrice}`)
                : t(`Poner mi link por ${takePrice}`, `Add my link for ${takePrice}`)}
          </Button>
          {slot.holder?.mine && slot.protectionWouldEnd !== null && (
            <Button variant="secondary" leftIcon={<ShieldCheck />} loading={buying} disabled={off} onClick={protect}>
              {t(`Proteger 30 días por ${protectionPrice}`, `Protect for 30 days for ${protectionPrice}`)}
            </Button>
          )}
          {isAdmin && slot.holder && (
            <Button variant="ghost" className="text-danger-fg" onClick={remove}>
              {t("Retirar (moderación)", "Remove (moderation)")}
            </Button>
          )}
        </div>
        <p className="text-xs text-fg-subtle">
          {off
            ? t("Los pagos aún no están activados.", "Payments aren’t enabled yet.")
            : slot.paymentMode === "demo"
              ? t("Modo de prueba: no se cobra nada (en producción el pago va por Stripe).", "Test mode: nothing is charged (in production, payment goes through Stripe).")
              : t(
                "Pago seguro con Stripe. Si alguien paga antes que tú y el precio sube, te devolvemos el dinero.",
                "Secure payment with Stripe. If someone pays before you and the price goes up, we’ll refund you.",
              )}{" "}
          {t(
            `La protección (${protectionPrice} / 30 días) impide que te quiten el link. Nos reservamos retirar enlaces engañosos o ilegales.`,
            `Protection (${protectionPrice} / 30 days) stops anyone replacing your link. We reserve the right to remove misleading or illegal links.`,
          )}
        </p>
      </div>

      <BuySheet key={sheet.key} open={sheet.open} slot={slot} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </Card>
  );
}

function BuySheet({ open, slot, onClose }: { open: boolean; slot: SlotView; onClose: () => void }) {
  const { t, locale } = useI18n();
  const takePrice = formatMoney(slot.takePriceCents, "EUR", { locale });
  const router = useRouter();
  const formId = useId();
  const [title, setTitle] = useState(slot.holder?.mine ? slot.holder.title : "");
  const [description, setDescription] = useState(slot.holder?.mine ? slot.holder.description : "");
  const [url, setUrl] = useState(slot.holder?.mine ? slot.holder.url : "https://");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();

  function submit() {
    startTransition(async () => {
      const result = await startSlotPurchaseAction({ kind: "take", title, description, url, expectedCents: slot.takePriceCents });
      if (!result.ok) {
        setErrors(result.fieldErrors ?? {});
        toast.error(result.error);
        router.refresh();
        return;
      }
      if (result.data.checkoutUrl) {
        window.location.assign(result.data.checkoutUrl);
        return;
      }
      toast.success(t("Tu link ya está publicado", "Your link is now live"), { description: t("Modo de prueba: no se ha cobrado nada.", "Test mode: you haven’t been charged.") });
      onClose();
      router.refresh();
    });
  }

  return (
    <Sheet
      open={open}
      onClose={pending ? () => {} : onClose}
      title={t("Tu link destacado", "Your featured link")}
      description={t(
        `Pagas ${takePrice}. Se queda hasta que alguien pague 1 € más o hasta el 31 de diciembre.`,
        `You pay ${takePrice}. It stays until someone pays €1 more or until 31 December.`,
      )}
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
          {t("Pagar", "Pay")} {takePrice}
        </Button>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-5"
      >
        <Field label={t("Título", "Title")} hint={t("Máximo 60 caracteres.", "No more than 60 characters.")} error={errors.title}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder={t("Mi canal de inversión", "My investing channel")} />
        </Field>
        <Field label={t("Descripción (opcional)", "Description (optional)")} hint={t("Máximo 160 caracteres.", "No more than 160 characters.")} error={errors.description}>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={160} rows={2} />
        </Field>
        <Field label={t("Enlace", "Link")} hint={t("Solo https://. Se abrirá marcado como publicidad.", "https:// only. It will be labelled as an ad.")} error={errors.url}>
          <Input type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={300} />
        </Field>
      </form>
    </Sheet>
  );
}
