"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ExternalLink, FlaskConical, Gavel, Link2, Lock, ShieldCheck } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { Badge, Button, Card, toast } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import type { ActionResult } from "@/lib/result";
import { removeSlotAction, runDemoStepAction } from "../actions";
import type { DemoStep, SlotView } from "../server";
import { BASE_PRICE_CENTS, SHARE_ANCHOR, STEP_CENTS } from "../slot";
import { BidSheet, beginPurchase, type BidSheetProps } from "./bid-sheet";

interface SlotCardProps {
  slot: SlotView;
  /** Mandos de prueba de la vista previa (otro usuario puja, pasa el mes). */
  canSimulate: boolean;
  /** Retirar el link por moderación. */
  canRemove: boolean;
}

/** Hueco de pujas: el link de un usuario, lo que cuesta quitarlo, la protección y las reglas. */
export function SlotCard({ slot, canSimulate, canRemove }: SlotCardProps) {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [sheet, setSheet] = useState<{ open: boolean; key: number; start: BidSheetProps["start"] }>({ open: false, key: 0, start: { kind: "take" } });
  const [pending, startTransition] = useTransition();

  const money = (cents: number) => formatMoney(cents, "EUR", { locale, trimZeros: true });
  const dayFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", timeZone: "Europe/Madrid" });
  const dateFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Madrid" });
  const minBid = money(slot.minBidCents);
  const protection = money(slot.protectionCents);
  const resetDay = dayFmt.format(slot.seasonEndsAt);
  const mine = slot.holder?.mine ?? false;
  const lockedByOther = slot.protectedUntil !== null && !mine;

  let protectionNote: string;
  if (slot.protectionWouldEnd !== null) {
    const until = dayFmt.format(slot.protectionWouldEnd);
    protectionNote = slot.protectedUntil
      ? t(`Con un mes más, es tuyo hasta el ${until}, incluido.`, `With one more month, it’s yours until the end of ${until}.`)
      : t(`Si lo proteges ahora, es tuyo hasta el ${until}, incluido.`, `Protect it now and it’s yours until the end of ${until}.`);
  } else {
    protectionNote = slot.protectedUntil
      ? t(`La protección ya no se puede alargar: no cabe otro mes completo antes del reinicio del ${resetDay}.`, `Protection can’t be extended: there isn’t another full month before the reset on ${resetDay}.`)
      : t(`Ahora no se puede proteger: ya no cabe un mes completo antes del reinicio del ${resetDay}.`, `Protection isn’t available now: there isn’t a full month left before the reset on ${resetDay}.`);
  }

  const openSheet = (start: BidSheetProps["start"]) => setSheet((s) => ({ open: true, key: s.key + 1, start }));

  function protect() {
    startTransition(async () => {
      const { purchase, error } = await beginPurchase("protect", {});
      if (purchase) openSheet({ kind: "protect", purchase });
      else if (error) {
        toast.error(error.error);
        router.refresh();
      }
    });
  }

  function run(action: () => Promise<ActionResult<{ message: string } | void>>) {
    startTransition(async () => {
      const result = await action();
      if (!result.ok) toast.error(result.error);
      else if (result.data) toast.info(result.data.message);
    });
  }

  const simulate = (step: DemoStep) => run(() => runDemoStepAction(step));

  const rules = [
    { icon: <Link2 />, text: t(`Pon tu link desde ${money(BASE_PRICE_CENTS)}.`, `Add your link from ${money(BASE_PRICE_CENTS)}.`) },
    { icon: <Gavel />, text: t(`Quien puje al menos ${money(STEP_CENTS)} más que la puja actual se queda el hueco.`, `Whoever bids at least ${money(STEP_CENTS)} more than the current bid takes the spot.`) },
    {
      icon: <ShieldCheck />,
      text: t(
        `Por ${protection}, nadie puede quitártelo en un mes natural completo, del día 1 al último. Lo que quede del mes en curso va incluido.`,
        `For ${protection}, no one can replace it for a full calendar month, from the 1st to the last day. The rest of the current month is included.`,
      ),
    },
    { icon: <CalendarClock />, text: t(`El ${resetDay} a las 23:59 se borran los links de usuarios y se vuelve a empezar desde ${money(BASE_PRICE_CENTS)}.`, `On ${resetDay} at 23:59 users’ links are cleared and bidding starts again from ${money(BASE_PRICE_CENTS)}.`) },
  ];

  return (
    <Card as="section" id={SHARE_ANCHOR} radius="blob" padding="none" className="scroll-mt-24 overflow-hidden" aria-labelledby="comparte-titulo">
      <div className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="comparte-titulo" className="font-display text-xl font-bold text-fg">
              {t("Comparte tus links", "Share your links")}
            </h2>
            <p className="mt-1 text-sm text-fg-muted">{t("Un solo hueco. Se lo queda quien más puja.", "Just one spot. The highest bidder gets it.")}</p>
          </div>
          <Badge size="sm">{slot.mode === "demo" ? t("Vista previa", "Preview") : t("Publicidad", "Ad")}</Badge>
        </div>

        {slot.outbid && (
          <p role="status" className="rounded-card bg-warning/14 px-4 py-3 text-sm font-medium text-warning-fg">
            {lockedByOther
              ? t(`Han pujado más que tú por «${slot.outbid.title}».`, `Someone outbid “${slot.outbid.title}”.`)
              : t(`Han pujado más que tú por «${slot.outbid.title}». Recupera el hueco desde ${minBid}.`, `Someone outbid “${slot.outbid.title}”. Get the spot back from ${minBid}.`)}
          </p>
        )}

        {slot.holder ? (
          <a
            href={slot.holder.url}
            target="_blank"
            rel="sponsored ugc nofollow noopener noreferrer"
            className="group flex items-start gap-3 rounded-card border border-line bg-surface-sunken p-4 transition-colors hover:border-brand-500/40"
          >
            <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-brand-500/12 font-display text-lg font-bold text-brand-fg">
              {slot.holder.title.slice(0, 1).toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-semibold text-fg group-hover:text-brand-fg">
                <span className="truncate">{slot.holder.title}</span>
                <ExternalLink aria-hidden className="size-4 shrink-0 opacity-60" />
              </span>
              {slot.holder.description && <span className="mt-0.5 block text-sm text-fg-muted [overflow-wrap:anywhere]">{slot.holder.description}</span>}
              <span className="mt-1 block truncate text-xs text-fg-subtle">{new URL(slot.holder.url).hostname}</span>
            </span>
          </a>
        ) : (
          <p className="rounded-card border border-dashed border-line-strong p-5 text-center text-sm text-fg-muted">
            {t(`El hueco está libre. Es tuyo por ${minBid}.`, `The spot is free. It’s yours for ${minBid}.`)}
          </p>
        )}

        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <Fact label={t("Puja actual", "Current bid")}>{slot.holder ? money(slot.priceCents) : t("Ninguna", "None")}</Fact>
          <Fact label={t("Protección", "Protection")}>{slot.protectedUntil ? t(`Hasta el ${dayFmt.format(slot.protectedUntil)}`, `Until ${dayFmt.format(slot.protectedUntil)}`) : t("Sin proteger", "Not protected")}</Fact>
          <Fact label={t("Se reinicia", "Resets")} className="max-sm:col-span-2">{t(`El ${resetDay}, 23:59`, `${resetDay}, 23:59`)}</Fact>
        </dl>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Button leftIcon={lockedByOther ? <Lock /> : <Gavel />} disabled={lockedByOther || pending} onClick={() => openSheet({ kind: "take" })}>
              {mine ? t(`Subir mi puja desde ${minBid}`, `Raise my bid from ${minBid}`) : t(`Pujar desde ${minBid}`, `Bid from ${minBid}`)}
            </Button>
            {mine && (
              <Button variant="secondary" leftIcon={<ShieldCheck />} disabled={slot.protectionWouldEnd === null || pending} onClick={protect}>
                {slot.protectedUntil ? t(`Un mes más por ${protection}`, `One more month for ${protection}`) : t(`Proteger por ${protection}`, `Protect for ${protection}`)}
              </Button>
            )}
            {canRemove && slot.holder && (
              <Button variant="ghost" className="text-danger-fg" disabled={pending} onClick={() => run(removeSlotAction)}>
                {t("Retirar (moderación)", "Remove (moderation)")}
              </Button>
            )}
          </div>
          {mine && (
            <p className="text-sm text-fg-muted">
              {protectionNote}
            </p>
          )}
        </div>

        <ul className="grid gap-3 border-t border-line pt-5 text-sm text-fg-muted sm:grid-cols-2">
          {rules.map(({ icon, text }) => (
            <li key={text} className="flex items-start gap-2.5 [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-brand-fg">
              {icon}
              <span>{text}</span>
            </li>
          ))}
        </ul>

        <p className="text-xs text-fg-subtle">
          {slot.mode === "demo"
            ? t("Vista previa: no se cobra nada y el link que pongas solo lo ves tú.", "Preview: nothing is charged and only you can see the link you add.")
            : t(
                "Pago seguro con Stripe. Si alguien puja más mientras pagas, te devolvemos el dinero. Retiramos los enlaces engañosos o ilegales.",
                "Secure payment with Stripe. If someone bids more while you’re paying, we’ll refund you. We remove misleading or illegal links.",
              )}
        </p>
      </div>

      {canSimulate && (
        <div className="flex flex-col gap-3 border-t border-line bg-surface-sunken p-5 sm:px-6">
          <p className="flex items-center gap-2 text-sm font-semibold text-fg">
            <FlaskConical aria-hidden className="size-4 text-fg-subtle" />
            {t("Probar el proceso", "Try the process")}
            {slot.simulatedNow && <span className="font-normal text-fg-muted">{t(`Hoy es ${dateFmt.format(slot.simulatedNow)}`, `Today is ${dateFmt.format(slot.simulatedNow)}`)}</span>}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => simulate("rival")}>
              {t("Otro usuario puja", "Another user bids")}
            </Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => simulate("month")}>
              {t("Pasar al mes siguiente", "Skip to next month")}
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => simulate("restart")}>
              {t("Empezar de cero", "Start over")}
            </Button>
          </div>
        </div>
      )}

      <BidSheet key={sheet.key} open={sheet.open} slot={slot} start={sheet.start} onClose={() => setSheet((s) => ({ ...s, open: false }))} />
    </Card>
  );
}

function Fact({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={`rounded-field bg-surface-sunken px-3 py-2 ${className ?? ""}`}>
      <dt className="text-fg-subtle">{label}</dt>
      <dd className="money font-semibold text-fg">{children}</dd>
    </div>
  );
}
