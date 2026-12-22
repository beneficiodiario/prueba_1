import "server-only";
import { formatDate, type ISODate } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { formatMoney } from "@/lib/money";
import { routes, site } from "@/lib/site";
import { actionContent, mailHtml, mailSignatureText } from "@/server/mail-template";
import type { Mail } from "@/server/mailer";

/** Correos sobre lo que se ha comprado y sobre el final del plan. */

function mail(to: string, lang: Lang, parts: { subject: string; intro: string; label: string; path: string; note: string }): Mail {
  const url = `${site.url}${parts.path}`;
  return {
    to,
    subject: parts.subject,
    text: [parts.intro, "", `${parts.label}: ${url}`, "", parts.note, "", mailSignatureText(lang)].join("\n"),
    html: mailHtml(parts.intro, actionContent(parts.intro, parts.label, url, parts.note, lang), lang),
  };
}

const day = (date: ISODate, lang: Lang) => formatDate(date, "long", LOCALES[lang]);
const price = (cents: number, lang: Lang) => formatMoney(cents, "EUR", { locale: LOCALES[lang] });

export function planBoughtMail(to: string, amountCents: number, until: ISODate, lang: Lang): Mail {
  const t = translator(lang);
  return mail(to, lang, {
    subject: t("Ya tienes Velora Investor", "You now have Velora Investor"),
    intro: t(
      `Hemos recibido tu pago de ${price(amountCents, lang)}, IVA incluido. Tienes Investor hasta el ${day(until, lang)}.`,
      `We’ve received your payment of ${price(amountCents, lang)}, VAT included. You have Investor until ${day(until, lang)}.`,
    ),
    label: t("Abrir Investor", "Open Investor"),
    path: routes.investor,
    note: t(
      `Es un pago único: no se renueva solo ni volveremos a cobrarte. Te avisaremos antes de que acabe. Las condiciones están en ${site.url}${routes.legal.terms}.`,
      `It’s a one-off payment: it doesn’t renew itself and we won’t charge you again. We’ll let you know before it ends. The terms are at ${site.url}${routes.legal.terms}.`,
    ),
  });
}

export function taxReportBoughtMail(to: string, amountCents: number, year: number, lang: Lang): Mail {
  const t = translator(lang);
  return mail(to, lang, {
    subject: t(`Tu informe de la renta ${year}`, `Your ${year} tax report`),
    intro: t(
      `Hemos recibido tu pago de ${price(amountCents, lang)}, IVA incluido. Ya puedes ver y descargar el informe de ${year}.`,
      `We’ve received your payment of ${price(amountCents, lang)}, VAT included. You can now view and download the ${year} report.`,
    ),
    label: t("Ver el informe", "View the report"),
    path: `${routes.investor}?ver=impuestos&ejercicio=${year}`,
    note: t(
      "El informe se calcula con lo que tienes apuntado: si corriges una operación, cambia solo.",
      "The report is worked out from what you’ve recorded: if you correct a transaction, it updates by itself.",
    ),
  });
}

export function planEndingMail(to: string, until: ISODate, lang: Lang): Mail {
  const t = translator(lang);
  return mail(to, lang, {
    subject: t(`Tu plan Investor acaba el ${day(until, lang)}`, `Your Investor plan ends on ${day(until, lang)}`),
    intro: t(
      `Tienes Investor hasta el ${day(until, lang)}. No se renueva solo: si quieres seguir otros 12 meses, puedes pagarlo ya y no pierdes los días que te quedan.`,
      `You have Investor until ${day(until, lang)}. It doesn’t renew itself: if you’d like another 12 months, you can pay now and you won’t lose the days you have left.`,
    ),
    label: t("Renovar Investor", "Renew Investor"),
    path: routes.plan,
    note: t(
      "Si no haces nada, pasas al plan gratis. No borramos nada de lo que tienes guardado.",
      "If you do nothing, you move to the free plan. We don’t delete anything you’ve saved.",
    ),
  });
}
