import type { ReactNode } from "react";
import Link from "next/link";
import { CircleCheck, CircleHelp, Clock3, Link2Off, ReceiptText } from "lucide-react";
import { Avatar, Card, EmptyState, IconTile } from "@/components/ui";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/dates";
import type { I18n, Translate } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { routes, site } from "@/lib/site";
import type { PublicSplit, ShareStatus } from "../share";
import { ClaimButton } from "./claim-button";
import { LinkPending } from "./link-pending";

/** Con qué nombre se elige a alguien: `/reparto/<código>?quien=<id>`. */
export const PERSON_PARAM = "quien";

const quietLink = "inline-flex min-h-11 items-center self-center px-3 text-sm font-medium text-fg-muted underline-offset-4 hover:text-fg hover:underline";

/** Lo que ve quien abre el enlace de un gasto dividido: primero su nombre y después su parte. */
export function PublicSplitView({ split, token, i18n }: { split: PublicSplit; token: string; i18n: I18n }) {
  const { t, locale } = i18n;
  const { title, date, payerName, people, person } = split;
  const path = `${routes.sharedSplit}/${encodeURIComponent(token)}`;
  return (
    <Card as="article" radius="blob" padding="none" className="overflow-hidden">
      <header className="flex flex-col items-center px-5 pb-5 pt-7 text-center">
        <IconTile icon={<ReceiptText />} size="lg" />
        <h1 className="mt-4 max-w-full font-display text-2xl font-extrabold leading-tight tracking-[-0.03em] text-fg [overflow-wrap:anywhere] sm:text-[28px]">{title}</h1>
        <p className="mt-1.5 text-[15px] text-fg-muted [overflow-wrap:anywhere]">
          {formatDate(date, "medium", locale)}
          {payerName && ` · ${t(`Lo pagó ${payerName}`, `Paid by ${payerName}`)}`}
        </p>
      </header>
      <div className="border-t border-line p-5">
        {person ? (
          <div className="flex flex-col gap-4">
            <PersonShare split={split} person={person} token={token} i18n={i18n} />
            {people.length > 1 && (
              <Link href={path} prefetch={false} className={quietLink}>
                {t(`No soy ${person.name}`, `I'm not ${person.name}`)}
              </Link>
            )}
          </div>
        ) : (
          <nav aria-labelledby="quien-eres">
            <h2 id="quien-eres" className="text-center font-display text-lg font-bold text-fg">
              {t("¿Quién eres?", "Who are you?")}
            </h2>
            <p className="mt-1 text-center text-sm text-fg-muted">{t("Elige tu nombre para ver tu parte.", "Choose your name to see your share.")}</p>
            <ul className="mt-4 divide-y divide-line overflow-hidden rounded-card border border-line">
              {people.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`${path}?${PERSON_PARAM}=${encodeURIComponent(p.id)}`}
                    prefetch={false}
                    className="flex min-h-[60px] items-center gap-3 px-4 py-2.5 transition-colors duration-200 hover:bg-surface-sunken/70 active:bg-surface-sunken focus-visible:-outline-offset-2"
                  >
                    <Avatar name={p.name} size="sm" decorative />
                    <span className="min-w-0 flex-1 text-[15px] font-medium text-fg [overflow-wrap:anywhere]">{p.name}</span>
                    <LinkPending />
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}
      </div>
    </Card>
  );
}

function PersonShare({ split, person, token, i18n: { t, locale } }: { split: PublicSplit; person: NonNullable<PublicSplit["person"]>; token: string; i18n: I18n }) {
  const { note } = split;
  const { status } = person;
  const who = split.payerName || t("quien lo pagó", "whoever paid");
  const nothingToPay = person.shareCents === 0;
  const canClaim = !nothingToPay && (status === "owed" || status === "rejected");
  return (
    <>
      <div className="text-center">
        <h2 className="text-[15px] font-medium text-fg-muted [overflow-wrap:anywhere]">{t(`Parte de ${person.name}`, `${person.name}'s share`)}</h2>
        <p className="money mt-1 text-[40px] font-extrabold leading-tight text-fg">{formatMoney(person.shareCents, person.currency, { locale })}</p>
      </div>
      {/* Siempre está: así un lector de pantalla anuncia el cambio después de avisar. */}
      <div role="status">{nothingToPay ? <StatusNote status="paid" text={t("No te toca pagar nada.", "You don't have to pay anything.")} /> : <ShareStatusNote status={status} who={who} t={t} />}</div>
      {canClaim && (
        <>
          {note && (
            <section aria-labelledby="como-pagar" className="rounded-card bg-surface-sunken px-4 py-3">
              <h3 id="como-pagar" className="text-sm font-semibold text-fg">
                {t("Cómo pagar", "How to pay")}
              </h3>
              <p className="mt-1 whitespace-pre-line text-[15px] text-fg [overflow-wrap:anywhere]">{note}</p>
            </section>
          )}
          <ClaimButton token={token} personId={person.id} again={status === "rejected"} />
          <p className="text-center text-sm text-fg-muted">
            {t(`Avisaremos a ${who} para que lo confirme.`, `We'll let ${who} know so they can confirm it.`)}{" "}
            {t(
              `${site.name} no mueve dinero ni comprueba estos datos: si no reconoces el gasto, no pagues.`,
              `${site.name} doesn't move money or check these details: if you don't recognise the bill, don't pay.`,
            )}
          </p>
        </>
      )}
    </>
  );
}

function ShareStatusNote({ status, who, t }: { status: ShareStatus; who: string; t: Translate }) {
  switch (status) {
    case "owed":
      return null;
    case "claimed":
      return <StatusNote status={status} title={t("Aviso enviado", "Notice sent")} text={t(`Falta que ${who} confirme que lo ha recibido.`, `Waiting for ${who} to confirm they've received it.`)} />;
    case "rejected":
      return (
        <StatusNote
          status={status}
          title={t("Pago sin confirmar", "Payment not confirmed")}
          text={t(`Avisaste, pero ${who} dice que no le ha llegado. Compruébalo y vuelve a avisar.`, `You said you'd paid, but ${who} hasn't received it. Check it and tell them again.`)}
        />
      );
    case "paid":
      return <StatusNote status={status} title={t("Pagado", "Paid")} text={t(`Confirmado por ${who}. No tienes que hacer nada más.`, `Confirmed by ${who}. There's nothing else to do.`)} />;
  }
}

const NOTES: Record<Exclude<ShareStatus, "owed">, { icon: ReactNode; className: string }> = {
  claimed: { icon: <Clock3 />, className: "bg-info/10 [&_svg]:text-info-fg" },
  rejected: { icon: <CircleHelp />, className: "bg-warning/12 [&_svg]:text-warning-fg" },
  paid: { icon: <CircleCheck />, className: "bg-success/10 [&_svg]:text-success-fg" },
};

function StatusNote({ status, title, text }: { status: keyof typeof NOTES; title?: string; text: string }) {
  const { icon, className } = NOTES[status];
  return (
    <div className={cn("flex items-start gap-3 rounded-card px-4 py-3 [&_svg]:mt-0.5 [&_svg]:size-5 [&_svg]:shrink-0", className)}>
      {icon}
      <div className="min-w-0 text-[15px] [overflow-wrap:anywhere]">
        {title && <p className="font-semibold text-fg">{title}</p>}
        <p className={title ? "text-sm text-fg-muted" : "text-fg"}>{text}</p>
      </div>
    </div>
  );
}

/** Lo mismo para un enlace caducado, anulado o inventado: no se dice cuál de los tres es. */
export function SplitLinkGone({ t }: { t: Translate }) {
  return (
    <EmptyState
      icon={<Link2Off />}
      title={t("Este enlace ya no vale", "This link is no longer valid")}
      description={t("Puede haber caducado o haberse anulado. Pide uno nuevo a quien te lo envió.", "It may have expired or been cancelled. Ask whoever sent it to you for a new one.")}
      className="py-16"
    />
  );
}
