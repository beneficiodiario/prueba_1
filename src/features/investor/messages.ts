import type { PushMessage } from "@/features/notifications/messages";
import type { PriceAlert } from "@/lib/db/schema";
import type { ISODate } from "@/lib/dates";
import { LOCALES, translator, type Lang } from "@/lib/i18n";
import { routes } from "@/lib/site";
import { toolUrl } from "./tools";

/** Avisos de Investor. Como todos, sin importes: se ven con la pantalla bloqueada. */

const dayAndMonth = (date: ISODate, lang: Lang) => new Intl.DateTimeFormat(LOCALES[lang], { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

export function alertsMessage(alerts: readonly Pick<PriceAlert, "name" | "direction">[], lang: Lang): PushMessage {
  const t = translator(lang);
  const common = { url: toolUrl("alertas"), tag: "alerts" };
  const [first] = alerts;
  if (alerts.length > 1) {
    const names = new Intl.ListFormat(LOCALES[lang], { type: "conjunction" }).format([...new Set(alerts.map((a) => a.name))]);
    return { ...common, title: t(`Han saltado ${alerts.length} alertas de precio`, `${alerts.length} price alerts have been triggered`), body: `${names}.` };
  }
  return {
    ...common,
    title: first.direction === "above" ? t(`${first.name} ha subido hasta tu precio`, `${first.name} has risen to your price`) : t(`${first.name} ha bajado hasta tu precio`, `${first.name} has fallen to your price`),
    body: t("Es la alerta que pusiste en Velora.", "It’s the alert you set in Velora."),
  };
}

export function driftMessage(lang: Lang): PushMessage {
  const t = translator(lang);
  return {
    title: t("Tu cartera se ha salido de tu reparto", "Your portfolio has drifted from your allocation"),
    body: t("Algún tipo de inversión pesa más o menos de lo que marcaste.", "A type of investment weighs more or less than you set."),
    url: toolUrl("reparto"),
    tag: "drift",
  };
}

export function model721Message(year: number, deadline: ISODate, lang: Lang): PushMessage {
  const t = translator(lang);
  return {
    title: t(`Modelo 721: el plazo acaba el ${dayAndMonth(deadline, lang)}`, `Modelo 721: the deadline is ${dayAndMonth(deadline, lang)}`),
    body: t(`Con lo que tienes apuntado, te toca presentar el de ${year}, sobre criptomonedas en el extranjero.`, `Based on what you’ve recorded, you need to file the ${year} one, about crypto held abroad.`),
    url: toolUrl("impuestos"),
    tag: "model721",
  };
}

export function planEndingMessage(until: ISODate, lang: Lang): PushMessage {
  const t = translator(lang);
  return {
    title: t(`Tu plan Investor acaba el ${dayAndMonth(until, lang)}`, `Your Investor plan ends on ${dayAndMonth(until, lang)}`),
    body: t("No se renueva solo. Si quieres seguir, puedes renovarlo ya sin perder días.", "It doesn’t renew itself. If you want to keep it, you can renew now without losing any days."),
    url: routes.plan,
    tag: "plan",
  };
}

