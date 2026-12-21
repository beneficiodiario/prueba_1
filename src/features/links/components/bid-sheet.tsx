"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleCheck, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { AmountInput, Button, Chip, Field, Input, Sheet, Textarea, toast } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { simulatePaymentAction, startSlotPurchaseAction } from "../actions";
import type { SlotView, StartedPurchase } from "../server";
import type { PurchaseKind } from "../slot";

/** Compra a la espera del pago simulado. */
type Pending = Extract<StartedPurchase, { next: "simulate" }> & { kind: PurchaseKind };
type Step = { name: "form" } | { name: "pay"; purchase: Pending } | { name: "done"; kind: PurchaseKind };

/** Pujas rápidas por encima del mínimo. */
const QUICK_EXTRA_CENTS = [0, 200, 500];

export interface BidSheetProps {
  open: boolean;
  slot: SlotView;
  /** "take": poner o recuperar el link. "protect": va directa al pago de la protección, ya empezada. */
  start: { kind: "take" } | { kind: "protect"; purchase: Pending };
  onClose: () => void;
}

/** Empieza una compra: con Stripe se va a la página de pago; en la vista previa devuelve la compra para simularla. */
export async function beginPurchase(kind: PurchaseKind, input: Record<string, unknown>) {
  const result = await startSlotPurchaseAction({ kind, ...input });
  if (!result.ok) return { purchase: null, error: result };
  if (result.data.next === "redirect") {
    window.location.assign(result.data.url);
    return { purchase: null, error: null };
  }
  return { purchase: { ...result.data, kind }, error: null };
}

/** Flujo de puja: link e importe → pago → hecho (con la protección a mano). */
export function BidSheet({ open, slot, start, onClose }: BidSheetProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const formId = useId();
  const [step, setStep] = useState<Step>(start.kind === "protect" ? { name: "pay", purchase: start.purchase } : { name: "form" });
  const draft = slot.holder?.mine ? slot.holder : slot.outbid;
  const [title, setTitle] = useState(draft?.title ?? "");
  const [description, setDescription] = useState(draft?.description ?? "");
  const [url, setUrl] = useState(draft?.url ?? "https://");
  const [bidCents, setBidCents] = useState<number | null>(slot.minBidCents);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  // Tras un envío con errores, el foco va al primer campo que hay que corregir.
  useEffect(() => {
    if (Object.keys(errors).length > 0) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errors]);

  const money = (cents: number) => formatMoney(cents, "EUR", { locale, trimZeros: true });
  const day = (instant: number) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Europe/Madrid" }).format(instant);

  function begin(kind: PurchaseKind) {
    startTransition(async () => {
      const { purchase, error } = await beginPurchase(kind, kind === "take" ? { title, description, url, bidCents } : {});
      if (purchase) {
        setErrors({});
        setStep({ name: "pay", purchase });
      } else if (error) {
        setErrors(error.fieldErrors ?? {});
        // Con errores de campo ya se ve qué corregir; el aviso taparía el botón.
        if (!error.fieldErrors) toast.error(error.error);
        // El precio puede haber cambiado mientras se rellenaba el formulario.
        router.refresh();
      }
    });
  }

  function pay(purchase: Pending) {
    startTransition(async () => {
      const result = await simulatePaymentAction(purchase.purchaseId);
      if (result.ok) {
        setStep({ name: "done", kind: purchase.kind });
        return;
      }
      toast.error(result.error);
      router.refresh();
      if (purchase.kind === "take") setStep({ name: "form" });
      else onClose();
    });
  }

  const close = pending ? () => {} : onClose;

  if (step.name === "pay") {
    const { purchase } = step;
    const isBid = purchase.kind === "take";
    return (
      <Sheet
        open={open}
        onClose={close}
        title={t("Pago simulado", "Simulated payment")}
        description={t("Aquí se abrirá la página de pago de Stripe. Ahora no se cobra nada ni se pide ninguna tarjeta.", "Stripe’s payment page will open here. For now nothing is charged and no card is needed.")}
        footer={
          <div className="flex flex-col gap-2">
            <Button size="lg" fullWidth loading={pending} onClick={() => pay(purchase)} data-autofocus="">
              {t(`Simular pago de ${money(purchase.amountCents)}`, `Simulate ${money(purchase.amountCents)} payment`)}
            </Button>
            <Button variant="ghost" fullWidth disabled={pending} onClick={isBid ? () => setStep({ name: "form" }) : onClose}>
              {isBid ? t("Volver", "Back") : t("Ahora no", "Not now")}
            </Button>
          </div>
        }
      >
        <dl className="flex flex-col gap-3 rounded-card bg-surface-sunken p-4 text-[15px]">
          <Line label={t("Concepto", "Item")}>{isBid ? t("Tu link en Velora", "Your link on Velora") : t("Protección de un mes", "One-month protection")}</Line>
          {isBid && <Line label={t("Link", "Link")}>{title}</Line>}
          <Line label={t("Hasta", "Until")}>
            {isBid
              ? t(`que alguien puje más o el ${day(slot.seasonEndsAt)}`, `someone bids more or ${day(slot.seasonEndsAt)}`)
              : slot.protectionWouldEnd && t(`el ${day(slot.protectionWouldEnd)}, incluido`, `the end of ${day(slot.protectionWouldEnd)}`)}
          </Line>
          <Line label={t("Total", "Total")}>
            <span className="money text-xl font-bold">{money(purchase.amountCents)}</span>
          </Line>
        </dl>
      </Sheet>
    );
  }

  if (step.name === "done") {
    const canProtect = step.kind === "take" && slot.protectionWouldEnd !== null && slot.protectedUntil === null;
    return (
      <Sheet
        open={open}
        onClose={close}
        title={step.kind === "take" ? t("Tu link ya está puesto", "Your link is up") : t("Tu link está protegido", "Your link is protected")}
        footer={
          <div className="flex flex-col gap-2">
            {canProtect && (
              <Button size="lg" fullWidth leftIcon={<ShieldCheck />} loading={pending} onClick={() => begin("protect")}>
                {t(`Protegerlo por ${money(slot.protectionCents)}`, `Protect it for ${money(slot.protectionCents)}`)}
              </Button>
            )}
            <Button variant={canProtect ? "ghost" : "primary"} size={canProtect ? "md" : "lg"} fullWidth disabled={pending} onClick={onClose}>
              {canProtect ? t("Dejarlo sin proteger", "Leave it unprotected") : t("Listo", "Done")}
            </Button>
          </div>
        }
      >
        <div role="status" className="flex items-start gap-3 text-[15px] text-fg-muted">
          <CircleCheck aria-hidden className="mt-0.5 size-6 shrink-0 text-success-fg" />
          <p>
            {step.kind === "protect"
              ? slot.protectedUntil && t(`Nadie puede quitártelo hasta el ${day(slot.protectedUntil)}, incluido.`, `No one can replace it until the end of ${day(slot.protectedUntil)}.`)
              : canProtect && slot.protectionWouldEnd
                ? t(
                    `Quien puje ${money(slot.minBidCents)} o más te lo puede quitar. Si lo proteges ahora, es tuyo seguro hasta el ${day(slot.protectionWouldEnd)}.`,
                    `Anyone who bids ${money(slot.minBidCents)} or more can replace it. Protect it now and it’s safe until ${day(slot.protectionWouldEnd)}.`,
                  )
                : t(
                    `Se queda hasta que alguien puje ${money(slot.minBidCents)} o más, o hasta el ${day(slot.seasonEndsAt)} a las 23:59.`,
                    `It stays until someone bids ${money(slot.minBidCents)} or more, or until ${day(slot.seasonEndsAt)} at 23:59.`,
                  )}
          </p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={close}
      title={t("Comparte tu link", "Share your link")}
      description={
        slot.priceCents > 0
          ? t(`La puja actual es de ${money(slot.priceCents)}.`, `The current bid is ${money(slot.priceCents)}.`)
          : t("El hueco está libre.", "The spot is free.")
      }
      footer={
        <Button type="submit" form={formId} size="lg" fullWidth loading={pending}>
          {bidCents ? t(`Pujar ${money(bidCents)}`, `Bid ${money(bidCents)}`) : t("Pujar", "Bid")}
        </Button>
      }
    >
      <form
        ref={formRef}
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          begin("take");
        }}
        className="flex flex-col gap-5"
      >
        <Field label={t("Enlace", "Link")} hint={t("Una dirección https:// completa.", "A full https:// address.")} error={errors.url}>
          <Input type="url" inputMode="url" autoComplete="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={300} />
        </Field>
        <Field label={t("Título", "Title")} error={errors.title}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} placeholder={t("Mi canal de inversión", "My investing channel")} />
        </Field>
        <Field label={t("Descripción (opcional)", "Description (optional)")} error={errors.description}>
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={160} rows={2} />
        </Field>
        <div className="flex flex-col gap-3">
          <Field
            label={t("Tu puja", "Your bid")}
            hint={t(`Mínimo ${money(slot.minBidCents)}. Cuanto más pujes, más costará quitártelo.`, `Minimum ${money(slot.minBidCents)}. The more you bid, the more it costs to replace you.`)}
            error={errors.bidCents}
          >
            <AmountInput valueCents={bidCents} onChangeCents={setBidCents} />
          </Field>
          <div className="flex flex-wrap gap-2">
            {QUICK_EXTRA_CENTS.map((extra) => {
              const cents = slot.minBidCents + extra;
              return (
                <Chip key={extra} selected={bidCents === cents} onClick={() => setBidCents(cents)}>
                  {money(cents)}
                </Chip>
              );
            })}
          </div>
        </div>
      </form>
    </Sheet>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="shrink-0 text-fg-muted">{label}</dt>
      <dd className="min-w-0 text-right font-medium text-fg [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}
